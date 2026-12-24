import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // The lab's editor uses 5180. For development, run it and pass deploys through.
  server: { port: 5181, proxy: { '/api': { target: 'http://127.0.0.1:5180', changeOrigin: true } } },
  preview: { port: 5181 },
});
