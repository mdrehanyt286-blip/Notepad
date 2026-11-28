import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The dev server proxies every API call to the REHANVIP Node backend.
// Unknown paths fall back to index.html so client-side routes work on refresh.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: true,
    port: 4173,
  },
})
