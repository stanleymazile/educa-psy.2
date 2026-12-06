import { defineConfig } from 'vite';
import { resolve } from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

const input = {};
const collectHtml = (dir, prefix = '') => {
  if (!fs.existsSync(dir)) return;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.html')) continue;
    const key = (prefix ? `${prefix}/` : '') + file.replace(/\.html$/, '');
    input[key] = resolve(dir, file);
  }
};

collectHtml(__dirname);
for (const langDir of ['en', 'ht', 'es']) {
  collectHtml(resolve(__dirname, langDir), langDir);
}

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: true,
  },
  build: {
    rollupOptions: {
      input,
    },
  },
});
