import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The API serves the built app in production; in dev, proxy /api so cookies stay same-origin.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': process.env.API_URL ?? 'http://127.0.0.1:8000' } },
})
