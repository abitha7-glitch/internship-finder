import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development the API runs on its own port; Vite forwards /api to it.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:8787', changeOrigin: true },
    },
  },
})
