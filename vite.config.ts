import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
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
