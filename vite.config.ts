import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ['**/data/**', '**/raw/**', '**/backend/**', '**/ml/**', '**/.git/**'],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three-vendor';
          if (
            id.includes('node_modules/gsap/ScrollTrigger') ||
            id.includes('node_modules/gsap/Observer') ||
            id.includes('node_modules/lenis')
          ) {
            return 'about-motion';
          }
          if (id.includes('node_modules/gsap')) return 'gsap-core';
        },
      },
    },
  },
});
