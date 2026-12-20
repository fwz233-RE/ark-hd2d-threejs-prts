import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { defineConfig } from 'vite';

// Mirrors Character._sequence() in src/Character.js so production builds only
// ship atlas pages and manifest entries reachable by runtime actions.
function usedAnimationKeys(id, entries) {
  const exists = key => Boolean(entries[key]);
  const first = keys => keys.find(exists);
  const sequence = action => {
    if (action === 'idle') return ['build/Relax'];
    if (action === 'move') return ['build/Move'];
    if (action === 'attack') {
      const main = first(['front/Attack_Loop', 'front/Attack', 'front/Attack_1']);
      return main ? ['front/Attack_Begin', main, 'front/Attack_End'].filter(exists) : [];
    }
    if (action === 'skill1' && id === 'char_2025_shu') return exists('front/Attack_1') ? ['front/Attack_1'] : [];
    if (action === 'skill2' && id === 'char_1050_chen3') return ['front/Skill_2_Begin', 'front/Skill_2_Disappear'].filter(exists);
    const prefix = `front/Skill_${action.slice(-1)}`;
    const main = first([`${prefix}_Loop`, `${prefix}_Idle`, prefix]);
    return [`${prefix}_Begin`, main, `${prefix}_Attack`, `${prefix}_Attack_1`,
      `${prefix}_Attack_2`, `${prefix}_End`].filter(key => key && exists(key));
  };
  const used = new Set();
  for (const action of ['idle', 'move', 'attack', 'skill1', 'skill2', 'skill3']) {
    for (const key of sequence(action)) used.add(key);
  }
  return used;
}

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
      await rm(join(distRoot, 'vendor'), { recursive: true, force: true });
      const assetsDir = join(distRoot, 'assets');
      for (const entry of await readdir(assetsDir, { withFileTypes: true })) {
        if (entry.isDirectory() && entry.name.endsWith('-source')) {
          await rm(join(assetsDir, entry.name), { recursive: true, force: true });
        }
      }
      const charsDir = join(assetsDir, 'characters');
      for (const entry of await readdir(charsDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const charDir = join(charsDir, entry.name);
        const manifestPath = join(charDir, 'manifest.json');
        const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
        const usedKeys = usedAnimationKeys(manifest.id, manifest.animations);
        const usedImages = new Set();
        const animations = {};
        for (const key of usedKeys) {
          const clip = manifest.animations[key];
          if (!clip) continue;
          const { availableAnimations: _unused, ...trimmedClip } = clip;
          animations[key] = trimmedClip;
          for (const page of clip.pages) usedImages.add(page.webp ?? page.image);
        }
        await writeFile(manifestPath, JSON.stringify({
          id: manifest.id,
          name: manifest.name,
          targetHeight: manifest.targetHeight,
          animations,
        }));
        for (const file of await readdir(charDir)) {
          if ((file.endsWith('.png') || file.endsWith('.webp')) && !usedImages.has(file)) {
            await rm(join(charDir, file), { force: true });
          }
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
