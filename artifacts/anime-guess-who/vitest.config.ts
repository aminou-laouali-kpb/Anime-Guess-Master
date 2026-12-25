import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts, which builds the site and brings its plugins.
export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
