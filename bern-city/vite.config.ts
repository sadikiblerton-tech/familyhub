import { defineConfig } from 'vite';

// Relative base so the build can be hosted in any folder.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5180, hmr: false, watch: { ignored: ['**/raw/**', '**/test-out/**', '**/tools/**', '**/public/**'] } },
  optimizeDeps: { include: ['three', '@dimforge/rapier3d-compat'] },
  build: {
    target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 3500,
    rollupOptions: { output: { manualChunks: { three: ['three'], rapier: ['@dimforge/rapier3d-compat'] } } },
  },
});
