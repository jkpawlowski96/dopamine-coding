import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const isDemo = process.env.VITE_DEMO === '1';

// Google Search Console verification — applied to the public demo build only.
const GOOGLE_SITE_VERIFICATION = 'RV5Fcb4H77eYqWo5i9whnWxZ9rfTn378LRx2epj3bAM';
const GOOGLE_VERIFICATION_FILE = 'googlecd5b9c5e4c3965f7.html';

const demoSeo = (): Plugin => ({
  name: 'demo-google-site-verification',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { name: 'google-site-verification', content: GOOGLE_SITE_VERIFICATION },
      injectTo: 'head',
    },
  ],
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: GOOGLE_VERIFICATION_FILE,
      source: `google-site-verification: ${GOOGLE_VERIFICATION_FILE}\n`,
    });
  },
});

export default defineConfig({
  base: isDemo ? './' : '/',
  plugins: [react(), ...(isDemo ? [demoSeo()] : [])],
  server: { port: 5173, proxy: { '/api': { target: 'http://localhost:4317', ws: true } } },
  build: isDemo ? { outDir: '../demo', emptyOutDir: false } : undefined,
});
