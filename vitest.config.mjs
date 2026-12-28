import { defineConfig } from 'vitest/config';

// Unit tests only. Live-database checks are in tests/rls (npm run test:rls).
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: { setupFiles: ['src/testing/setup.js'], include: ['src/**/*.test.{js,ts,jsx,tsx}'] },
});
