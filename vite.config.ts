import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5188, strictPort: true, watch: { ignored: ['**/.shots/**', '**/dist/**'] } },
  build: { target: 'es2023', chunkSizeWarningLimit: 1200 },
});
