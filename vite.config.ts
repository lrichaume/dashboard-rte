import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { API_PATH, DEV_BACKEND_PORT, DEV_WEB_PORT, WS_PATH } from './src/shared/protocol.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // local servers listen on 127.0.0.1 only
    host: '127.0.0.1',
    port: DEV_WEB_PORT,
    strictPort: true,
    proxy: {
      // Perspective virtual server (backend, see src/backend/cli.ts)
      [WS_PATH]: { target: `ws://127.0.0.1:${DEV_BACKEND_PORT}`, ws: true, changeOrigin: true },
      // control channel: data sources (src/backend/api.ts)
      [API_PATH]: { target: `ws://127.0.0.1:${DEV_BACKEND_PORT}`, ws: true, changeOrigin: true },
    },
  },
})
