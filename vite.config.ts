import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

const ROOT_DIR = import.meta.dirname;

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." still resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(ROOT_DIR, '.'),
      },
    },
    server: {
      // Enable normal HMR during local development; disable cleanly in AI Studio
      // preview or when DISABLE_HMR=true (proxied containers without HMR sockets).
      hmr:
        process.env.DISABLE_HMR === 'true' || Boolean(process.env.K_SERVICE)
          ? false
          : {
              host: process.env.VITE_HMR_HOST || 'localhost',
              protocol: process.env.VITE_HMR_PROTOCOL || 'ws',
              ...(process.env.VITE_HMR_CLIENT_PORT
                ? { clientPort: Number(process.env.VITE_HMR_CLIENT_PORT) }
                : {}),
            },
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
