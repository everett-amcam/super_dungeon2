import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths, so the build works from any GitHub Pages repository path.
  base: './',
  test: { include: ['tests/**/*.test.ts'] },
});
