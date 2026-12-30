import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

/** What a phone needs to treat the page as an app. `site/` holds the icons, the manifest and the offline copy's script. */
const HEAD = `<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="icon-180.png">
<meta name="description" content="Build crystals, nanotubes and molecules atom by atom, then heat, stretch and twist them. Free and open source.">
<meta name="theme-color" content="#ffffff">
<style>#root{padding:env(safe-area-inset-top) env(safe-area-inset-right) 0 env(safe-area-inset-left)}.suit aside{padding-bottom:env(safe-area-inset-bottom)}</style>
<script>navigator.serviceWorker?.register('sw.js').catch(console.warn)</script>
</head>`
const installable: Plugin = { name: 'installable', transformIndexHtml: { order: 'post', handler: h => h.replace('initial-scale=1"', 'initial-scale=1,viewport-fit=cover"').replace('</head>', () => HEAD) } }

// `--mode preview` packs everything into one page, for trying it in a browser without installing.
// `--mode site` is that same page as a website you can add to a phone's home screen.
export default defineConfig(({ mode }) => ({
  base: './', plugins: [react(), ...(mode === 'preview' || mode === 'site' ? [viteSingleFile()] : []), ...(mode === 'site' ? [installable] : [])],
  publicDir: mode === 'site' ? 'site' : false,
  build: { outDir: mode === 'preview' ? 'dist-preview' : mode === 'site' ? 'dist-site' : 'dist', chunkSizeWarningLimit: 1500 },
}))
