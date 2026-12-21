import { readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { defineConfig } from 'vite';

function pruneDistAssets() {
  let outDir = 'dist';
  let root = process.cwd();
  return {
    name: 'prune-dist-assets',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
    },
    async closeBundle() {
      const distRoot = resolve(root, outDir);
      const assetsDir = join(distRoot, 'assets');
      for (const entry of await readdir(assetsDir, { withFileTypes: true })) {
        if (entry.isDirectory() && entry.name.endsWith('-source')) {
          await rm(join(assetsDir, entry.name), { recursive: true, force: true });
        }
      }
    },
  };
}

export default defineConfig({
  base: './',
  server: { watch: { ignored: ['**/public/assets/**', '**/要塞围城_unpacked/**'] } },
  build: {
    rollupOptions: {
      input: {
        main: resolve(process.cwd(), 'index.html'),
        courtyard: resolve(process.cwd(), 'courtyard.html'),
      },
    },
  },
  plugins: [pruneDistAssets()],
});
