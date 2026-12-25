import path from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

import runtimeErrorOverlay from '@replit/vite-plugin-runtime-error-modal';

// The dev and preview servers need both; a build needs neither (the game is
// then served from the root of the site).
function serverPort(): number {
  const rawPort = process.env.PORT;
  if (!rawPort) {
    throw new Error('PORT environment variable is required but was not provided.');
  }
  const port = Number(rawPort);
  if (Number.isNaN(port) || port <= 0) {
    throw new Error(`Invalid PORT value: "${rawPort}"`);
  }
  return port;
}

function requiredBasePath(): string {
  if (!process.env.BASE_PATH) {
    throw new Error('BASE_PATH environment variable is required but was not provided.');
  }
  return process.env.BASE_PATH;
}

// The site's public addresses, when known at build time.
const replitDomains = (process.env.REPLIT_DOMAINS ?? '').split(',').map((d) => d.trim()).filter(Boolean);
const siteUrl = (process.env.SITE_URL ?? (replitDomains[0] ? `https://${replitDomains[0]}` : '')).replace(/\/+$/, '');

// What the built page may load, in case someone manages to inject something in
// it. Only in the build: the dev server needs inline scripts. Framing can't be
// limited from a <meta>, only by the host's headers.
function contentSecurityPolicy(): Plugin {
  // 'self' covers wss:// to this site, except in Safari before 15.4 (which
  // would fall back to polling): name the known addresses too.
  const sockets = [siteUrl.replace(/^https?:\/\//, '').split('/')[0], ...replitDomains]
    .filter((host) => /^[a-z0-9.:-]+$/i.test(host))
    .map((host) => `wss://${host}`);
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    // The toast and dialog libraries add <style> tags.
    "style-src 'self' 'unsafe-inline'",
    // Portraits: AniList, or any https address set on a character.
    "img-src 'self' data: https:",
    `connect-src ${[...new Set(["'self'", ...sockets])].join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
    ],
  };
}

// Link previews (Facebook, LinkedIn, X…) need absolute image URLs, and search
// engines want a canonical address. The site's public address comes from
// SITE_URL, or from Replit's deployment domain; without either, the relative
// image path is kept (fine for WhatsApp, Discord…) and no canonical is added.
function absoluteShareImage(basePath: string): Plugin {
  return {
    name: 'absolute-share-image',
    transformIndexHtml(html) {
      if (!siteUrl) return html;
      const prefix = siteUrl + basePath.replace(/\/+$/, '');
      return html
        .replace(
          /(<meta (?:property|name)="(?:og:image|twitter:image)" content=")\//g,
          `$1${prefix}/`,
        )
        .replace(
          '</head>',
          `    <link rel="canonical" href="${prefix}/" />\n    <meta property="og:url" content="${prefix}/" />\n  </head>`,
        );
    },
  };
}

// Libraries every screen needs: React, the socket client and the Radix
// primitives. (runtimeErrorOverlay below only applies to the dev server.)
const VENDOR_PACKAGES =
  /[\\/]node_modules[\\/](?:react|react-dom|scheduler|socket\.io-client|socket\.io-parser|engine\.io-client|engine\.io-parser|@socket\.io[\\/][^\\/]+|@radix-ui[\\/][^\\/]+)[\\/]/;

export default defineConfig(async ({ command, isPreview }) => {
  const serving = command === 'serve';
  const basePath = serving ? requiredBasePath() : process.env.BASE_PATH || '/';
  const port = serving || isPreview ? serverPort() : undefined;
  // Replit's own development plugins (they add inline scripts).
  const replitDev = process.env.NODE_ENV !== 'production' && process.env.REPL_ID !== undefined;

  return {
    base: basePath,
    plugins: [
      react(),
      tailwindcss(),
      runtimeErrorOverlay(),
      absoluteShareImage(basePath),
      ...(replitDev ? [] : [contentSecurityPolicy()]),
      ...(replitDev
        ? [
            await import('@replit/vite-plugin-cartographer').then((m) =>
              m.cartographer({
                root: path.resolve(import.meta.dirname, '..'),
              }),
            ),
            await import('@replit/vite-plugin-dev-banner').then((m) =>
              m.devBanner(),
            ),
          ]
        : []),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, 'src'),
        '@assets': path.resolve(
          import.meta.dirname,
          '..',
          '..',
          'attached_assets',
        ),
      },
      dedupe: ['react', 'react-dom'],
    },
    root: path.resolve(import.meta.dirname),
    build: {
      outDir: path.resolve(import.meta.dirname, 'dist/public'),
      emptyOutDir: true,
      rollupOptions: {
        output: {
          // Libraries change far less often than the app: keeping them in their
          // own file means a deploy doesn't make returning players download
          // them again.
          manualChunks(id) {
            return VENDOR_PACKAGES.test(id) ? 'vendor' : undefined;
          },
        },
      },
    },
    server: {
      port,
      strictPort: true,
      host: '0.0.0.0',
      allowedHosts: true,
      fs: {
        strict: true,
      },
    },
    preview: {
      port,
      host: '0.0.0.0',
      allowedHosts: true,
    },
  };
});
