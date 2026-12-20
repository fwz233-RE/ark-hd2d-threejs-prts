import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const maxPageDimension = 2048;

export function usedAnimationKeys(id, entries) {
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

async function main() {
  const charsDir = resolve(process.cwd(), 'public/assets/characters');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  let totalPngBytes = 0, totalWebpBytes = 0, count = 0;
  try {
    const workers = await Promise.all(Array.from({ length: 4 }, () => browser.newPage()));
    for (const entry of await readdir(charsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const charDir = join(charsDir, entry.name);
      const manifestPath = join(charDir, 'manifest.json');
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      const usedKeys = [...usedAnimationKeys(manifest.id, manifest.animations)];
      const jobs = [];
      for (const key of usedKeys) {
        const clip = manifest.animations[key];
        if (!clip?.pages?.length) continue;
        for (const meta of clip.pages) jobs.push({ clip, meta });
      }
      const clipBoxes = new Map();
      let cursor = 0;
      await Promise.all(workers.map(async page => {
        while (cursor < jobs.length) {
          const { clip, meta } = jobs[cursor++];
          const webpName = meta.image.replace(/\.png$/i, '.webp');
          const pngBuf = await readFile(join(charDir, meta.image));
          totalPngBytes += pngBuf.length;
          const scale = Math.min(1, maxPageDimension / Math.max(meta.columns, meta.rows) / clip.cellSize);
          const width = Math.max(1, Math.round(meta.columns * clip.cellSize * scale));
          const height = Math.max(1, Math.round(meta.rows * clip.cellSize * scale));
          const res = await page.evaluate(async ({ pngB64, width, height, columns, rows, frames }) => {
            const bin = Uint8Array.from(atob(pngB64), c => c.charCodeAt(0));
            const blob = new Blob([bin], { type: 'image/png' });
            // Pre-resize with Lanczos ('high') and pre-flip Y once offline so runtime
            // createImageBitmap decodes straight into the GPU upload buffer.
            const bitmap = await createImageBitmap(blob, {
              resizeWidth: width, resizeHeight: height, resizeQuality: 'high',
              imageOrientation: 'flipY', premultiplyAlpha: 'none',
            });
            const canvas = new OffscreenCanvas(width, height);
            const ctx = canvas.getContext('2d');
            ctx.drawImage(bitmap, 0, 0);
            bitmap.close();
            const img = ctx.getImageData(0, 0, width, height);
            const d = img.data;
            const cw = width / columns, ch = height / rows;
            let u0 = 1, v0 = 1, u1 = 0, v1 = 0;
            for (let f = 0; f < frames; f++) {
              const col = f % columns;
              const row = Math.floor(f / columns);
              const xStart = Math.floor(col * cw), xEnd = Math.ceil((col + 1) * cw);
              // Image is already Y-flipped (y=0 in memory is bottom row of atlas).
              const yBottom = Math.floor((rows - 1 - row) * ch), yTop = Math.ceil((rows - row) * ch);
              for (let y = yBottom; y < yTop; y++) {
                const rowOff = y * width * 4;
                for (let x = xStart; x < xEnd; x++) {
                  if (d[rowOff + x * 4 + 3] >= 24) {
                    const lu = (x - col * cw) / cw;
                    const lv = (y - (rows - 1 - row) * ch) / ch;
                    if (lu < u0) u0 = lu;
                    if (lu + 1 / cw > u1) u1 = lu + 1 / cw;
                    if (lv < v0) v0 = lv;
                    if (lv + 1 / ch > v1) v1 = lv + 1 / ch;
                  }
                }
              }
            }
            for (let i = 0; i < d.length; i += 4) {
              if (d[i + 3] === 0) d[i] = d[i + 1] = d[i + 2] = 0;
            }
            ctx.putImageData(img, 0, 0);
            const webp = await canvas.convertToBlob({ type: 'image/webp', quality: 1.0 });
            const out = new Uint8Array(await webp.arrayBuffer());
            let str = '';
            for (let i = 0; i < out.length; i += 0x8000) {
              str += String.fromCharCode(...out.subarray(i, i + 0x8000));
            }
            const padU = 3 / cw, padV = 3 / ch;
            const box = u1 > u0
              ? [Math.max(0, u0 - padU), Math.max(0, v0 - padV), Math.min(1, u1 + padU), Math.min(1, v1 + padV)]
              : [0, 0, 1, 1];
            return { b64: btoa(str), box };
          }, { pngB64: pngBuf.toString('base64'), width, height, columns: meta.columns, rows: meta.rows, frames: meta.frames });
          const outBuf = Buffer.from(res.b64, 'base64');
          await writeFile(join(charDir, webpName), outBuf);
          totalWebpBytes += outBuf.length;
          count++;
          meta.webp = webpName;
          const prev = clipBoxes.get(clip) || [1, 1, 0, 0];
          clipBoxes.set(clip, [
            Math.min(prev[0], res.box[0]), Math.min(prev[1], res.box[1]),
            Math.max(prev[2], res.box[2]), Math.max(prev[3], res.box[3]),
          ]);
        }
      }));
      for (const [clip, box] of clipBoxes) {
        clip.alphaBox = box.map(v => +v.toFixed(4));
      }
      await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
      console.log(`[bake-webp] ${manifest.id}: ${jobs.length} pages baked`);
    }
    console.log(`[bake-webp] ${count} pages: ${(totalPngBytes / 1048576).toFixed(1)} MB PNG -> ${(totalWebpBytes / 1048576).toFixed(1)} MB lossless WebP`);
  } finally {
    await browser.close();
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  main().catch(error => { console.error(error); process.exit(1); });
}
