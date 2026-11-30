import { defineConfig } from 'vite';
import { resolve } from 'path';

/** Self-contained IIFE bundle for manifest content script injection. */
export default defineConfig({
  publicDir: false,
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: 'dist/content',
    emptyOutDir: true,
    sourcemap: process.env.NODE_ENV === 'development' ? 'inline' : false,
    lib: {
      entry: resolve(__dirname, 'src/outline/content.ts'),
      name: 'ChatOutlineContent',
      formats: ['iife'],
      fileName: () => 'index.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        extend: true,
      },
    },
  },
});

