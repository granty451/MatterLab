import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `--mode preview` packs everything into one page, for trying it in a browser without installing.
export default defineConfig(({ mode }) => ({
  base: './', plugins: [react(), ...(mode === 'preview' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'preview' ? 'dist-preview' : 'dist', chunkSizeWarningLimit: 1500 },
}))
