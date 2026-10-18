import fs from 'fs';
import type { IncomingMessage, ServerResponse } from 'http';
import { defineConfig, loadEnv, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { VitePWA } from 'vite-plugin-pwa';

const appPackage = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as {
  version?: string;
};

function marketingHomepage(): Plugin {
  const attach = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }

      const raw = req.url ?? '/';
      const q = raw.indexOf('?');
      const pathname = q === -1 ? raw : raw.slice(0, q);
      const search = q === -1 ? '' : raw.slice(q);

      if (pathname === '/schools') {
        res.statusCode = 301;
        res.setHeader('Location', `/schools/${search}`);
        res.end();
        return;
      }
      if (pathname === '/' || pathname === '') {
        req.url = `/marketing.html${search}`;
      } else if (pathname === '/schools/') {
        req.url = `/schools/index.html${search}`;
      } else if (pathname === '/curiosity-test' || pathname === '/curiosity-test/') {
        req.url = `/curiosity-test/index.html${search}`;
      }
      next();
    });
  };

  return {
    name: 'vedora-marketing-homepage',
    configureServer: attach,
    configurePreviewServer: attach,
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '');

  return {
  define: {
    __APP_VERSION__: JSON.stringify(appPackage.version ?? '0.0.0'),
  },
  plugins: [
    marketingHomepage(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      workbox: {
        // Required with injectRegister: false — otherwise new SW can sit in "waiting"
        // and Safari keeps serving a stale precached shell (Private Browsing has no SW).
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // Always fetch fresh HTML so new deploys are not hidden behind precache.
        globPatterns: ['**/*.{js,css,ico,svg,woff,woff2,ttf,webmanifest}'],
        globIgnores: [
          '**/matheo-logo.png',
          '**/auth-study-photo.png',
          'vendor/**',
          'fonts/**',
          'schools/**',
          'curiosity-test/**',
          'reports/**',
          'app.js',
          'board-practice.js',
          'board-practice-data.js',
          'board-practice.css',
          'fonts.css',
          'grading-preview-data.js',
          'journey-walkthrough.css',
          'mobile.css',
          'product-grading-preview.css',
          'real-answer-demo.css',
          'schools-entry.css',
          'schools-invitation.css',
          'schools.css',
          'schools.js',
          'styles.css',
          'vedora-motion.css',
          'vedora-motion.js',
        ],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api(?:\/|$)/, /^\/schools(?:\/|$)/, /^\/reports(?:\/|$)/, /^\/curiosity-test(?:\/|$)/],
        navigationPreload: true,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'vedora-pages',
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 4, maxAgeSeconds: 60 },
            },
          },
        ],
      },
      manifest: {
        id: '/app',
        name: 'Vedora',
        short_name: 'Vedora',
        description: 'Vedora is an AI classroom workspace for teachers and students.',
        theme_color: '#0f6353',
        background_color: '#faf7f0',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/app',
        scope: '/',
        icons: [
          {
            src: '/pwa-icon.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  server: {
    port: Number(env.VITE_DEV_PORT) || 5173,
    strictPort: true,
    host: true,
    allowedHosts: ['.trycloudflare.com', '.ngrok-free.app', '.ngrok.io'],
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        timeout: 600_000,
        proxyTimeout: 600_000,
        configure(proxy) {
          proxy.on('error', (_err, _req, res) => {
            const socket = res as { writeHead?: (code: number, headers: Record<string, string>) => void; headersSent?: boolean; end?: (body: string) => void };
            if (!socket.writeHead || socket.headersSent) return;
            socket.writeHead(502, { 'Content-Type': 'application/json' });
            socket.end(JSON.stringify({
              error: {
                message: 'Could not reach the worksheet API. Make sure the backend is running on port 4000, then retry.',
              },
            }));
          });
        },
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // 큰 의존성은 별도 chunk 로 분리 — 모바일 첫 진입 부담 완화 + 캐시 hit 향상.
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (/[\\/]node_modules[\\/](react|react-dom|react-router-dom)[\\/]/.test(id)) return 'vendor-react';
          if (id.includes('/node_modules/@tanstack/react-query/')) return 'vendor-query';
          if (id.includes('/node_modules/recharts/')) return 'vendor-charts';
          if (id.includes('/node_modules/lucide-react/')) return 'vendor-icons';
          if (id.includes('/node_modules/@sentry/react/')) return 'vendor-sentry';
        },
      },
    },
  },
};
});
