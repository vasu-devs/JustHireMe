import { webtestOffline } from "./scripts/webtest-offline.mjs";
import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { localApi } from "./scripts/local-api.mjs";
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    webtestOffline(),
    localApi(),
  ],
  build: {
    rollupOptions: {
      input: {
        jobs: resolve(import.meta.dirname, 'jobs/index.html'),
        webtest: resolve(import.meta.dirname, 'index.html'),
        main: resolve(import.meta.dirname, 'desktop/index.html'),
        ios: resolve(import.meta.dirname, 'ios/index.html'),
      },
    },
  },
  server: { 
    host: '127.0.0.1',
    port: 5175
  }
});
