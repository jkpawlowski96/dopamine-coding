import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const isDemo = process.env.VITE_DEMO === '1';

export default defineConfig({
  base: isDemo ? './' : '/',
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': { target: 'http://localhost:4317', ws: true } } },
  build: isDemo ? { outDir: '../demo', emptyOutDir: false } : undefined,
});
