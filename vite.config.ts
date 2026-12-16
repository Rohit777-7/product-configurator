import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// `base: './'` makes the build portable: it works from any sub-path
// (GitHub Pages, a CDN folder, or a Shopify app proxy) without rebuilding.
// three.js/R3F and jsPDF are reached only through dynamic imports, so they
// are split into lazy chunks automatically.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1400,
  },
})
