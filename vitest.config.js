import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/unit/setup.ts'],
    include: ['tests/unit/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'tests/**',
        'node_modules/**',
        '*.config.js',
        '*.config.ts',
      ],
    },
  },
  resolve: {
    alias: [
      { find: '@/src', replacement: resolve(__dirname, './src') },
      { find: /^@\/src\//, replacement: resolve(__dirname, './src/') },
      { find: '@', replacement: resolve(__dirname, './src') },
    ],
  },
});
