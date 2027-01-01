import { defineConfig } from 'vite';
// The inline (empty) PostCSS config stops Vite from picking up the parent project's Tailwind config.
export default defineConfig({ base: './', css: { postcss: { plugins: [] } }, build: { chunkSizeWarningLimit: 2000 } });
