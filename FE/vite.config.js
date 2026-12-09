import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Configured with relative base './' so the production build works seamlessly
// on GitHub Pages regardless of repository name (root or /repo-name/).
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false
  }
});
