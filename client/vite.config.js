import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In development Vite forwards API and WebSocket calls to the Node server,
// so the client uses the same relative URLs in development and production.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // The scoring rules are pure functions, so the browser runs the server's own copy.
    alias: { '@engine': fileURLToPath(new URL('../server/src/engine', import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/ws': { target: 'ws://localhost:4000', ws: true },
    },
  },
});
