import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { toolPages } from './prerender.js'

export default defineConfig({
  plugins: [vue(), toolPages()],
  worker: { format: 'es' },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true
      }
    }
  }
})
