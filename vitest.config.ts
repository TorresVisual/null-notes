import { fileURLToPath, URL } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'
import { embedPlugins } from './vite.embed.config'

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test-setup.ts'],
    testTimeout: 15000,
    // ReviewSession tests flake under a loaded runner; see the follow-up issue.
    retry: process.env.CI ? 2 : 0,
    // The embed's tests resolve Tauri and the cut modules the way its bundle does.
    projects: [
      { extends: true, test: { name: 'app', exclude: [...configDefaults.exclude, 'src/embed/**'] } },
      {
        extends: true,
        plugins: [embedPlugins()],
        test: {
          name: 'embed',
          include: ['src/embed/**/*.test.{ts,tsx}'],
          exclude: [...configDefaults.exclude, 'src/embed/graph.test.ts'],
        },
      },
      // Runs a real bundle in Node, so it takes none of the DOM setup above.
      { extends: false, test: { name: 'embed-graph', include: ['src/embed/graph.test.ts'] } },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.{ts,tsx}'],
    },
  },
})
