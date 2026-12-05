import type { ManifestOptions } from 'vite-plugin-pwa'
import { PRODUCT_NAME } from '../product.ts'

// The web app manifest (decision 16). vite.config.ts hands it to VitePWA, which writes
// dist/manifest.webmanifest and links it from index.html. A manifest cannot read CSS variables, so
// the colours repeat --color-wn-lime of wn/wn.css; manifest.test.ts keeps them equal. The icons are
// the WhatsNext mark on lime, written to public/icons by `npm run icons` (shots/run/icons.ts),
// together with the favicons and the badge.
export const manifest: Partial<ManifestOptions> = {
  name: PRODUCT_NAME,
  short_name: PRODUCT_NAME,
  lang: 'en',
  dir: 'ltr',
  display: 'standalone',
  // start_url stays /today, which redirects to the main screen (/). The manifest has no id, so the
  // installed app is known by its start_url, and changing it would make an installed app a different
  // app (decision 13). The way to move it: first add id: '/today' in one release, and only in a later
  // release change start_url (W09).
  start_url: '/today',
  scope: '/',
  theme_color: '#C8F250',
  background_color: '#C8F250',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    // The shape stays inside the inner 80%, the part every platform's mask keeps.
    { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}
