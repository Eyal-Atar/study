import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { PRODUCT_NAME } from '../src/product.ts'
import { fillThemeBoot } from '../src/theme/themeBoot.ts'
import { SHOTS_PORT } from './port.ts'

// The build of the screenshot machine: the real routes and stylesheet (web/src) over fake auth, API and
// storage (shots/app). Not part of the product build: web/vite.config.ts never sees this folder.
const here = path.dirname(fileURLToPath(import.meta.url))
const web = path.dirname(here)
export const OUT_DIR = path.resolve(process.env.OUT_DIR ?? path.join(web, '.shots'))

// The product name and the real theme boot script, as web/vite.config.ts writes them (without the boot
// fallback, which the harness's index.html does not have). 'pre' runs before Vite's own %ENV% replacement.
function indexHtml(): Plugin {
  return {
    name: 'shots-index-html',
    transformIndexHtml: { order: 'pre', handler: (html) => fillThemeBoot(html.replaceAll('%PRODUCT_NAME%', PRODUCT_NAME)) },
  }
}

export default defineConfig({
  root: here,
  base: '/',
  // A production build: import.meta.env.DEV is false and /dev/components drops out, as in the product.
  mode: 'production',
  // A folder without a .env file: no real VITE_ variable reaches the harness bundle.
  envDir: path.join(here, 'app/stubs'),
  // The gallery of the new kit (/dev/gallery) is part of this build alone: the product build never
  // defines it, so there the route drops out with the dev pages (src/app/routes.tsx).
  define: { 'import.meta.env.VITE_GALLERY': JSON.stringify('1') },
  plugins: [react(), tailwindcss(), indexHtml()],
  resolve: {
    alias: [
      { find: /^vitest$/, replacement: path.join(here, 'app/stubs/vitest.ts') },
      { find: /^@testing-library\/react$/, replacement: path.join(here, 'app/stubs/rtl.ts') },
    ],
  },
  build: {
    outDir: path.join(OUT_DIR, 'build'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 5000,
  },
  preview: { host: '127.0.0.1', port: SHOTS_PORT, strictPort: true },
})
