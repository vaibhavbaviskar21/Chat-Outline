import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { viteStaticCopy } from 'vite-plugin-static-copy';

export default defineConfig({
  base: './',
  plugins: [viteStaticCopy({ targets: [{ src: 'manifest.json', dest: '.' }] })],
  build: {
    rollupOptions: {
      input: {
        sidepanel: resolve(__dirname, 'sidepanel.html'),
        'background/service-worker': resolve(__dirname, 'src/outline/worker.ts'),
      },
      output: {
        entryFileNames: ({ name }) => name === 'background/service-worker'
          ? '[name].js' : 'assets/[name]-[hash].js',
      },
    },
  },
});
