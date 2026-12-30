import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'happy-dom',
    clearMocks: true,
  },
  server: {
    proxy: {
      '/api/ws': { target: 'http://localhost:4000', ws: true },
      '/api': 'http://localhost:4000'
    }
  }
})
