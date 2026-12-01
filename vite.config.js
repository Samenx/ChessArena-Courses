import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Libraries that rarely change get their own long-cached files, apart from the app code.
const vendorChunks = {
  react: ['react', 'react-dom', 'scheduler'],
  chess: ['chess.js', 'react-chessboard', 'react-dnd', 'react-dnd-html5-backend', 'react-dnd-touch-backend', 'dnd-core'],
  icons: ['lucide-react'],
};

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          for (const [name, packages] of Object.entries(vendorChunks)) {
            if (packages.some(pkg => id.includes(`/node_modules/${pkg}/`))) return name;
          }
          return undefined;
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': process.env.API_PROXY_TARGET || 'http://127.0.0.1:3001',
      '/media': process.env.API_PROXY_TARGET || 'http://127.0.0.1:3001',
      '/engine': process.env.API_PROXY_TARGET || 'http://127.0.0.1:3001',
    },
  },
});
