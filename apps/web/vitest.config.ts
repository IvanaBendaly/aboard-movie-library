import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environmentOptions: { jsdom: { url: 'http://localhost:5173' } },
    testTimeout: 10000,
  },
});
