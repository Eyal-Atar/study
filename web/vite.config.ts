import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'
import { findSecretKeys } from './src/config/env.ts'
import { buildHeaders, originOf } from './src/pwa/headers.ts'
import { manifest } from './src/pwa/manifest.ts'
import { fillBootTexts } from './src/pwa/bootTexts.ts'
import { PRODUCT_NAME } from './src/product.ts'
import { fillThemeBoot } from './src/theme/themeBoot.ts'

// Writes the product name into index.html, so it is written only in src/product.ts, the boot
// fallback's texts from en.ts (src/pwa/bootTexts.ts), and the theme boot script built from the
// constants of src/theme/theme.ts (src/theme/themeBoot.ts), which throws when %THEME_BOOT% is missing.
// 'pre' runs before Vite's own %ENV% replacement, which would warn about an unknown variable.
function productName(): Plugin {
  return {
    name: 'product-name',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => fillThemeBoot(fillBootTexts(html.replaceAll('%PRODUCT_NAME%', PRODUCT_NAME))),
    },
  }
}

// Writes dist/_headers for Cloudflare Pages: the CSP (with the hashes of the inline scripts of the
// built index.html), the security headers and the cache rules (src/pwa/headers.ts). Build only; it runs
// after the bundle is written, so it reads the final index.html. `vite preview` does not read _headers.
function securityHeaders(env: Record<string, string>): Plugin {
  let outDir = 'dist'
  return {
    name: 'security-headers',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    async closeBundle() {
      const html = await readFile(join(outDir, 'index.html'), 'utf8')
      const input = { apiUrl: env.VITE_API_URL, supabaseUrl: env.VITE_SUPABASE_URL, sentryDsn: env.VITE_SENTRY_DSN }
      for (const name of ['VITE_API_URL', 'VITE_SUPABASE_URL'] as const) {
        if (originOf(env[name]) === null) {
          this.warn(`${name} is missing or not a URL: dist/_headers lets the page connect to its own origin only`)
        }
      }
      await writeFile(join(outDir, '_headers'), await buildHeaders({ html, ...input }))
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Every VITE_ value is bundled into the browser code, so a Supabase secret key stops dev and build
  // before it can get there. loadEnv reads web/.env* and the VITE_ variables of the shell.
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const secretKeys = findSecretKeys(env)
  if (secretKeys.length > 0) {
    throw new Error(
      `${secretKeys.join(', ')}: a Supabase secret key (sb_secret_… or a legacy service_role JWT) must never reach the browser bundle. ` +
        'Delete it from web/.env (or the shell), and revoke it in Supabase (Project Settings → API Keys). ' +
        'The web app takes only the publishable key (sb_publishable_…).',
    )
  }

  // Source maps go to Sentry only in the deploy workflow, which is the one place SENTRY_AUTH_TOKEN exists.
  // A local build and the regular CI have no token: no maps are written and nothing is uploaded.
  const uploadSourceMaps = Boolean(process.env.SENTRY_AUTH_TOKEN)

  return {
    plugins: [
      react(),
      tailwindcss(),
      productName(),
      // The PWA (decisions 14-16): our own worker (src/sw.ts) with the build's file list injected,
      // and the manifest. src/pwa/register.ts registers the worker, in production builds only.
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        injectRegister: false,
        manifest,
        // <link rel="manifest" crossorigin="use-credentials">: a manifest request carries no cookies by
        // default, so behind a gate that relies on one (ngrok's warning page in the iPhone test) the
        // browser got HTML instead of the manifest and could not install the app.
        useCredentials: true,
        // The plugin precaches the manifest and its icons; this adds the notification badge and
        // the apple-touch-icon (duplicates are dropped), so every icon works offline.
        includeAssets: ['icons/*.png'],
        injectManifest: {
          // vite-plugin-pwa builds the worker in closeBundle, after the Sentry upload deleted the maps, and
          // would inherit build.sourcemap: no map for sw.js, so dist never holds a *.map.
          sourcemap: false,
          // One classic script: every browser runs it, including those without module workers.
          rollupFormat: 'iife',
          // The fonts and Archi's drawings (about 372KB) are needed so the calendar looks right without a network (S38).
          globPatterns: ['**/*.{js,css,html,woff2,svg,png,webmanifest}'],
        },
        devOptions: { enabled: false },
      }),
      securityHeaders(env),
      // Last, so the maps are complete. The plugin deletes them after the upload (dist/ is public).
      ...(uploadSourceMaps
        ? [
            sentryVitePlugin({
              authToken: process.env.SENTRY_AUTH_TOKEN,
              org: process.env.SENTRY_ORG,
              project: process.env.SENTRY_PROJECT,
              release: { name: env.VITE_RELEASE },
              sourcemaps: { filesToDeleteAfterUpload: ['dist/**/*.map'] },
              telemetry: false,
            }),
          ]
        : []),
    ],
    // Google, Supabase and CORS_ORIGINS allow exactly http://localhost:5173: fail rather than move to another port.
    server: { port: 5173, strictPort: true },
    build: {
      // 'hidden': maps are written without a sourceMappingURL comment, for the upload only.
      sourcemap: uploadSourceMaps ? 'hidden' : false,
      rolldownOptions: {
        output: {
          // Vendor code in chunks of its own, so no chunk passes Vite's 500 kB warning, and browsers keep
          // the vendor chunks cached across releases of the app. [\\/] matches the path separator on any OS.
          codeSplitting: {
            groups: [
              { name: 'supabase', test: /[\\/]node_modules[\\/]@supabase[\\/]/ },
              { name: 'sentry', test: /[\\/]node_modules[\\/]@sentry[\\/]/ },
              { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
              {
                name: 'react-aria',
                test: /[\\/]node_modules[\\/](react-aria-components|react-aria|react-stately|@react-aria|@react-stately|@react-types|@internationalized)[\\/]/,
              },
            ],
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      restoreMocks: true,
    },
  }
})
