import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Adds /sw.js to the build, with the list of files that the app needs offline. Their
// names change with every build, so the list cannot be written by hand.
function serviceWorker() {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      // Hindi letters are a big download, so they are kept only once they have been used.
      // The same goes for the 3D stadium.
      const needed = Object.keys(bundle).filter(
        (file) => /\.css$|anek-latin-latin-wght/.test(file) || bundle[file].isEntry,
      );
      const files = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', ...needed.map((file) => `/${file}`)];
      const source = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8');
      const version = createHash('sha256').update(source + files.join()).digest('hex').slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: source.replace('__VERSION__', version).replace("['__FILES__']", JSON.stringify(files)),
      });
    },
  };
}

// In development Vite forwards API and WebSocket calls to the Node server,
// so the client uses the same relative URLs in development and production.
export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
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
