import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    watch: {
      // API used to write data/roster.json; ignore so sheet syncs don't full-reload the app.
      ignored: ['**/data/**', '**/credentials/**'],
    },
    proxy: {
      '/api': 'http://localhost:8787',
      '/data': 'http://localhost:8787',
    },
  },
})
