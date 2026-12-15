import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

function copyStaticAssets(): Plugin {
  return {
    name: 'copy-static-assets',
    closeBundle() {
      const distDir = path.resolve(import.meta.dirname, 'dist');
      for (const directory of ['css', 'js', 'icons']) {
        const src = path.resolve(import.meta.dirname, 'frontend', directory);
        const dest = path.resolve(distDir, directory);
        if (fs.existsSync(src)) {
          fs.cpSync(src, dest, { recursive: true });
        }
      }
      for (const fileName of ['favicon.svg', 'manifest.webmanifest', 'sw.js']) {
        const srcFile = path.resolve(import.meta.dirname, 'frontend', fileName);
        if (fs.existsSync(srcFile)) {
          fs.copyFileSync(srcFile, path.resolve(distDir, fileName));
        }
      }
      // Inject all Vite-hashed assets (CSS/JS/icons) into dist/sw.js so offline PWA has full styling
      const swDest = path.resolve(distDir, 'sw.js');
      const assetsDir = path.resolve(distDir, 'assets');
      if (fs.existsSync(swDest) && fs.existsSync(assetsDir)) {
        const assetUrls = fs
          .readdirSync(assetsDir)
          .map((file) => `,\n  "/assets/${file}"`)
          .join('');
        const swContent = fs.readFileSync(swDest, 'utf8').replace('  /* __VITE_ASSETS__ */', assetUrls);
        fs.writeFileSync(swDest, swContent, 'utf8');
      }
    },
  };
}

export default defineConfig({
  plugins: [copyStaticAssets()],
  root: path.resolve(import.meta.dirname, 'frontend'),
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
    },
  },
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(import.meta.dirname, 'frontend/index.html'),
        dashboard: path.resolve(import.meta.dirname, 'frontend/dashboard.html'),
        notes: path.resolve(import.meta.dirname, 'frontend/notes.html'),
        mindmap: path.resolve(import.meta.dirname, 'frontend/mindmap.html'),
        flashcards: path.resolve(import.meta.dirname, 'frontend/flashcards.html'),
        quiz: path.resolve(import.meta.dirname, 'frontend/quiz.html'),
        planner: path.resolve(import.meta.dirname, 'frontend/planner.html'),
        analytics: path.resolve(import.meta.dirname, 'frontend/analytics.html'),
        library: path.resolve(import.meta.dirname, 'frontend/library.html'),
        profile: path.resolve(import.meta.dirname, 'frontend/profile.html'),
        login: path.resolve(import.meta.dirname, 'frontend/login.html'),
        signup: path.resolve(import.meta.dirname, 'frontend/signup.html'),
        privacy: path.resolve(import.meta.dirname, 'frontend/privacy.html'),
        terms: path.resolve(import.meta.dirname, 'frontend/terms.html'),
        cookies: path.resolve(import.meta.dirname, 'frontend/cookies.html'),
        accessibility: path.resolve(import.meta.dirname, 'frontend/accessibility.html'),
        disclaimer: path.resolve(import.meta.dirname, 'frontend/disclaimer.html'),
        help: path.resolve(import.meta.dirname, 'frontend/help.html'),
        notfound: path.resolve(import.meta.dirname, 'frontend/404.html'),
        servererror: path.resolve(import.meta.dirname, 'frontend/500.html'),
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    proxy: {
      '/api': 'http://127.0.0.1:5000',
    },
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
});
