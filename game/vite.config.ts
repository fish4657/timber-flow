import { defineConfig } from 'vite';

export default defineConfig({
  // 用相对路径，打包产物可直接在任意机器/本地打开（方便跨机传包）
  base: './',
  server: {
    host: true,
    port: 5173,
    open: false,
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    emptyOutDir: true,
  },
});
