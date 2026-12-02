import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts: vitest 2 carries its own vite 5, and vite 6 plugins
// are not type-compatible with it. Tests do not need Tailwind, and esbuild builds JSX itself.
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    // Vitest blanks CSS by default; the contrast test reads the palette and token sheets as text.
    css: { include: [/\/src\/styles\.css/, /\/ui\/tokens\.css/] },
  },
});
