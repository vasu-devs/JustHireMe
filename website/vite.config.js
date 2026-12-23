import { webtestOffline } from "./scripts/webtest-offline.mjs";
import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';

// Dev-only stand-in for api/waitlist.js so the iPhone beta page can be exercised locally.
const devWaitlist = { ios: new Set(), cloud: new Set() };
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    webtestOffline(),
    {
      name: 'mock-api',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/api/openings' || req.url.startsWith('/api/openings?')) {
            // The dev board reads the same public snapshot. No request parameters are forwarded.
            if (req.method !== 'GET') { res.statusCode = 405; res.end(); return; }
            fetch('https://justhireme.ai/api/openings', { signal: AbortSignal.timeout(15000) })
              .then(async response => {
                res.statusCode = response.status;
                res.setHeader('Content-Type', 'application/json');
                for (const name of ["X-JHM-Preview", "ETag", "Cache-Control"]) {
                  const value = response.headers.get(name);
                  if (value) res.setHeader(name, value);
                }
                // Keep the production first screen usable in local development.
                if (!response.body) return res.end();
                const stream = Readable.fromWeb(response.body);
                res.on("close", () => stream.destroy());
                stream.on("error", error => res.destroy(error)).pipe(res);
              }).catch(next);
            return;
          }
          if (req.url === '/api/github') {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ 
              repo: 'vasu-devs/JustHireMe',
              stars: 483, 
              pullRequests: 19,
              openIssues: 10,
              forks: 92,
              url: 'https://github.com/vasu-devs/JustHireMe'
            }));
            return;
          }
          if (req.url.startsWith('/api/waitlist')) {
            const list = new URL(req.url, 'http://dev').searchParams.get('list') || 'cloud';
            res.setHeader('Content-Type', 'application/json');
            if (req.method === 'GET') {
              res.end(JSON.stringify({ count: (devWaitlist[list]?.size || 0) + 40, configured: true }));
              return;
            }
            let raw = '';
            req.on('data', (chunk) => { raw += chunk; });
            req.on('end', () => {
              const body = JSON.parse(raw || '{}');
              const store = devWaitlist[body.list || 'cloud'];
              const email = String(body.email || '').trim().toLowerCase();
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Enter a valid email address, like you@example.com.' }));
                return;
              }
              const already = store.has(email);
              store.add(email);
              res.end(JSON.stringify({ joined: true, already, count: store.size + 40 }));
            });
            return;
          }
          if (req.url === '/api/views') {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ total: 1250, configured: true }));
            return;
          }
          next();
        });
      }
    }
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
