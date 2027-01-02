import { defineConfig, type Plugin } from 'vite';

/** The physics engine carries its program as 4 MB of base64 text. In the build it becomes a file of its own: it goes into the
 *  compressed pack, and the browser has 4 MB less script to read. src/physics/physics.ts fetches it. */
function physicsFile(): Plugin {
  let wasm: Buffer | null = null;
  return {
    name: 'physics-file', apply: 'build', enforce: 'pre',
    transform(code, id) {
      if (!/rapier3d-compat.*rapier\.mjs/.test(id)) return null;
      const m = /[\w$]+\.toByteArray\("(AGFzbQ[\w+/=]+)"\)\.buffer/.exec(code); if (!m) { this.error('physics-file: Rapier sieht anders aus als erwartet'); }
      wasm = Buffer.from(m[1], 'base64'); return { code: code.replace(m[0], () => 'globalThis.__rapierWasm'), map: null };
    },
    generateBundle() { if (wasm) this.emitFile({ type: 'asset', fileName: 'engine/rapier.wasm', source: wasm }); },
  };
}

// Relative base so the build can be hosted in any folder.
export default defineConfig({
  base: './',
  plugins: [physicsFile()],
  server: { host: '127.0.0.1', port: 5180, hmr: false, watch: { ignored: ['**/raw/**', '**/test-out/**', '**/tools/**', '**/public/**'] } },
  optimizeDeps: { include: ['three', '@dimforge/rapier3d-compat'] },
  build: {
    target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 3500,
    rollupOptions: { output: { manualChunks: { three: ['three'], rapier: ['@dimforge/rapier3d-compat'] } } },
  },
});
