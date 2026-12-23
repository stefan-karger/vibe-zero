import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5188, strictPort: true, watch: { ignored: ['**/.shots/**', '**/dist/**'] } },
  // iPhones ab iOS 16.4, Android mit Chrome ab 111
  build: { target: ['es2022', 'safari16.4', 'chrome111', 'firefox114'], chunkSizeWarningLimit: 1200 },
});
