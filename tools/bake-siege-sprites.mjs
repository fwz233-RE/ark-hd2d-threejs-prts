import http from 'node:http';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { ENEMIES, OPERATORS } from './fetch-prts-siege.mjs';

const ROOT = process.cwd();
const CACHE_DIR = resolve(ROOT, 'tools/.prts-cache');
const OUT_DIR = resolve(ROOT, 'public/assets/siege');

const EXISTING_HEROES = [
  { id: 'char_1041_angel2', name: '新约能天使', sourceDir: 'public/assets/char_1041_angel2-source', front: 'defaultskin/front/char_1041_angel2', build: 'defaultskin/build/build_char_1041_angel2', boss: true },
  { id: 'char_1050_chen3', name: '赤刃明霄陈', sourceDir: 'public/assets/char_1050_chen3-source', front: 'defaultskin/front/char_1050_chen3', build: 'defaultskin/build/build_char_1050_chen3', boss: true },
  { id: 'char_2025_shu', name: '黍', sourceDir: 'public/assets/char_2025_shu-source', front: 'defaultskin/front/char_2025_shu', build: 'defaultskin/build/build_char_2025_shu', boss: true },
  { id: 'char_245_cello', name: '塑心', sourceDir: 'public/assets/char_245_cello-source', front: 'defaultskin/front/char_245_cello', build: 'defaultskin/build/build_char_245_cello', boss: true },
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.skel': 'application/octet-stream',
  '.atlas': 'text/plain; charset=utf-8',
};

const BAKER_HTML = /* html */`<!doctype html>
<html><head><meta charset="utf-8"></head><body>
<script src="/vendor/spine38/spine-webgl.js"></script>
<script>
// Normalize PNG dimensions if PRTS atlas declares a larger page than the raw PNG.
async function loadModel(cfg) {
  const atlasResp = await fetch(cfg.root + cfg.atlas);
  if (!atlasResp.ok) throw new Error('atlas HTTP ' + atlasResp.status + ' ' + cfg.root + cfg.atlas);
  const atlasText = await atlasResp.text();
  const skelResp = await fetch(cfg.root + cfg.skeleton);
  if (!skelResp.ok) throw new Error('skel HTTP ' + skelResp.status);
  const skelBytes = new Uint8Array(await skelResp.arrayBuffer());

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const gl = canvas.getContext('webgl', {
    alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true,
    antialias: true, depth: false, stencil: false,
  });
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

  // Parse declared page sizes so mismatched PRTS PNGs are padded cleanly in memory.
  const pageSizes = new Map();
  for (const m of atlasText.matchAll(/^([^\\r\\n]+\\.png)\\r?\\nsize:\\s*(\\d+)\\s*,\\s*(\\d+)/gm)) {
    pageSizes.set(m[1].trim(), [Number(m[2]), Number(m[3])]);
  }
  const textures = new Map();
  for (const [pngName, [dw, dh]] of pageSizes) {
    const resp = await fetch(cfg.root + pngName);
    if (!resp.ok) throw new Error('png HTTP ' + resp.status + ' ' + pngName);
    const bm = await createImageBitmap(await resp.blob());
    // Always copy onto an HTMLCanvasElement (handles PRTS size mismatches and
    // avoids spine-webgl 3.8 GLTexture issues with ImageBitmap).
    const c = document.createElement('canvas');
    c.width = dw; c.height = dh;
    const ctx2d = c.getContext('2d');
    ctx2d.imageSmoothingEnabled = true;
    ctx2d.imageSmoothingQuality = 'high';
    ctx2d.drawImage(bm, 0, 0, dw, dh);
    bm.close();
    textures.set(pngName, new spine.webgl.GLTexture(gl, c));
  }
  const atlas = new spine.TextureAtlas(atlasText, path => textures.get(path.trim()));
  const binary = new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(atlas));
  const data = binary.readSkeletonData(skelBytes);
  const renderer = new spine.webgl.SceneRenderer(canvas, gl);
  return { canvas, gl, renderer, atlas, data, dispose() {
    atlas.dispose(); renderer.dispose();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }};
}

function pickAnim(anims, candidates) {
  const real = anims.filter(a => a.duration > 0.05).map(a => a.name);
  const pool = real.length ? real : anims.map(a => a.name);
  const lower = new Map(pool.map(n => [n.toLowerCase(), n]));
  for (const c of candidates) {
    if (pool.includes(c)) return c;
    if (lower.has(c.toLowerCase())) return lower.get(c.toLowerCase());
  }
  for (const c of candidates) {
    const found = pool.find(n => n.toLowerCase().includes(c.toLowerCase()));
    if (found) return found;
  }
  return null;
}

window.bakeUnit = async function(job) {
  const front = await loadModel(job.front);
  let build = null;
  if (job.build) {
    try { build = await loadModel(job.build); } catch { build = null; }
  }
  try {
    const fAnims = front.data.animations;
    const bAnims = build ? build.data.animations : [];

    const idleAnim = pickAnim(fAnims, ['Idle', 'Idle_1', 'Idle_Loop', 'Relax', 'Default']) || fAnims[0].name;
    let moveModel = front, moveAnim = pickAnim(fAnims, ['Move', 'Move_Loop', 'Move_1', 'Run_Loop', 'Run', 'Walk']);
    if (!moveAnim && build) {
      moveAnim = pickAnim(bAnims, ['Move', 'Walk', 'Relax']);
      if (moveAnim) moveModel = build;
    }
    if (!moveAnim) { moveModel = front; moveAnim = idleAnim; }
    const attackAnim = pickAnim(fAnims, ['Attack', 'Attack_Loop', 'Attack_1', 'Combat', 'Skill_1_Loop', 'Skill', 'Attack_Begin']) || idleAnim;
    const dieAnim = pickAnim(fAnims, ['Die', 'Die_1', 'Dead']);

    const states = [
      { key: 'idle', model: front, anim: idleAnim, fps: 24, maxFrames: 144, loop: true },
      { key: 'move', model: moveModel, anim: moveAnim, fps: 24, maxFrames: 96, loop: true },
      { key: 'attack', model: front, anim: attackAnim, fps: 24, maxFrames: 48, loop: false },
    ];
    if (dieAnim) states.push({ key: 'die', model: front, anim: dieAnim, fps: 20, maxFrames: 20, loop: false });

    const prepSkeleton = (m) => {
      const sk = new spine.Skeleton(m.data);
      if (m.data.defaultSkin) sk.setSkin(m.data.defaultSkin);
      sk.setSlotsToSetupPose();
      const st = new spine.AnimationState(new spine.AnimationStateData(m.data));
      return { sk, st };
    };

    const setPose = (inst, animName, t) => {
      inst.sk.setToSetupPose();
      inst.st.setAnimation(0, animName, false);
      inst.st.getCurrent(0).trackTime = t;
      inst.st.update(0);
      inst.st.apply(inst.sk);
      inst.sk.updateWorldTransform();
    };

    // Measure unified bounds across all core states (excluding extreme offscreen VFX outliers).
    const instMap = new Map();
    const getInst = (m) => { if (!instMap.has(m)) instMap.set(m, prepSkeleton(m)); return instMap.get(m); };
    const off = new spine.Vector2(), sz = new spine.Vector2();
    const idleBounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    const allBounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

    const schedule = [];
    for (const st of states) {
      const a = st.model.data.findAnimation(st.anim);
      const dur = Math.max(0.05, a.duration);
      const fps = st.fps || 24;
      const count = Math.max(1, Math.min(st.maxFrames, Math.ceil(dur * fps - 1e-4)));
      const inst = getInst(st.model);
      const times = [];
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0 : (st.loop ? (i / count) * dur : (i / (count - 1)) * dur);
        times.push(t);
        setPose(inst, st.anim, t);
        inst.sk.getBounds(off, sz, []);
        if (sz.x > 0 && sz.y > 0) {
          if (st.key === 'idle') {
            idleBounds.minX = Math.min(idleBounds.minX, off.x);
            idleBounds.minY = Math.min(idleBounds.minY, off.y);
            idleBounds.maxX = Math.max(idleBounds.maxX, off.x + sz.x);
            idleBounds.maxY = Math.max(idleBounds.maxY, off.y + sz.y);
          }
          if (st.key !== 'die') {
            allBounds.minX = Math.min(allBounds.minX, off.x);
            allBounds.minY = Math.min(allBounds.minY, off.y);
            allBounds.maxX = Math.max(allBounds.maxX, off.x + sz.x);
            allBounds.maxY = Math.max(allBounds.maxY, off.y + sz.y);
          }
        }
      }
      schedule.push({ ...st, duration: dur, count, times });
    }

    const b = Number.isFinite(allBounds.minX) ? allBounds : idleBounds;
    const ib = Number.isFinite(idleBounds.minX) ? idleBounds : b;
    const bodyHeight = Math.max(40, ib.maxY - ib.minY);
    const maxAllowedSide = bodyHeight * 2.4;
    const rawW = Math.min(b.maxX - b.minX, maxAllowedSide);
    const rawH = Math.min(b.maxY - b.minY, maxAllowedSide);
    const worldSide = Math.max(rawW, rawH, bodyHeight * 1.15) * 1.12;
    const cx = (ib.minX + ib.maxX) * 0.5;
    const groundY = ib.minY;
    // Place groundY near the bottom (12% margin) so feet align identically across all units.
    const footMargin = worldSide * 0.10;
    const cy = groundY - footMargin + worldSide * 0.5;

    const totalFrames = schedule.reduce((s, x) => s + x.count, 0);
    let cellSize = job.cellSize;
    let columns = Math.min(Math.floor(4096 / cellSize), Math.max(1, Math.ceil(Math.sqrt(totalFrames * 1.15))));
    let rows = Math.ceil(totalFrames / columns);
    while (columns * cellSize > 4096 || rows * cellSize > 4096) {
      cellSize -= 16;
      columns = Math.min(Math.floor(4096 / cellSize), Math.max(1, Math.ceil(Math.sqrt(totalFrames * 1.15))));
      rows = Math.ceil(totalFrames / columns);
    }
    const sheetW = columns * cellSize;
    const sheetH = rows * cellSize;
    const sheet = new OffscreenCanvas(sheetW, sheetH);
    const ctx = sheet.getContext('2d');

    for (const m of new Set([front, ...(build ? [build] : [])])) {
      m.canvas.width = m.canvas.height = cellSize;
      m.renderer.camera.setViewport(worldSide, worldSide);
      m.renderer.camera.position.set(cx, cy, 0);
      m.gl.viewport(0, 0, cellSize, cellSize);
    }

    const clips = {};
    let frameIdx = 0;
    for (const st of schedule) {
      const startFrame = frameIdx;
      const inst = getInst(st.model);
      for (const t of st.times) {
        setPose(inst, st.anim, t);
        st.model.gl.clearColor(0, 0, 0, 0);
        st.model.gl.clear(st.model.gl.COLOR_BUFFER_BIT);
        st.model.renderer.begin();
        st.model.renderer.drawSkeleton(inst.sk, true);
        st.model.renderer.end();
        const col = frameIdx % columns;
        const row = Math.floor(frameIdx / columns);
        ctx.drawImage(st.model.canvas, col * cellSize, row * cellSize);
        frameIdx++;
      }
      clips[st.key] = { start: startFrame, frames: st.count, duration: +st.duration.toFixed(3), loop: st.loop, anim: st.anim };
    }

    // Measure actual opaque pixel height on idle frame 0 so world scaling is exact.
    const idleImg = ctx.getImageData(0, 0, cellSize, cellSize).data;
    let minPy = cellSize, maxPy = 0;
    for (let y = 0; y < cellSize; y++) {
      for (let x = 0; x < cellSize; x++) {
        if (idleImg[(y * cellSize + x) * 4 + 3] >= 24) {
          if (y < minPy) minPy = y;
          if (y > maxPy) maxPy = y;
        }
      }
    }
    const pxH = Math.max(12, maxPy - minPy + 1);
    const footFrac = Math.max(0, (cellSize - 1 - maxPy) / cellSize);
    const bodyFrac = pxH / cellSize;

    // Pre-flip Y so WebGL uploads directly without flipY or resize.
    const flipped = new OffscreenCanvas(sheetW, sheetH);
    const fctx = flipped.getContext('2d');
    fctx.translate(0, sheetH);
    fctx.scale(1, -1);
    fctx.drawImage(sheet, 0, 0);
    const webp = await flipped.convertToBlob({ type: 'image/webp', quality: 0.90 });
    const bytes = new Uint8Array(await webp.arrayBuffer());
    let str = '';
    for (let i = 0; i < bytes.length; i += 0x8000) str += String.fromCharCode(...bytes.subarray(i, i + 0x8000));

    return {
      b64: btoa(str),
      meta: {
        id: job.id, name: job.name, image: job.id + '.webp',
        columns, rows, cellSize, width: sheetW, height: sheetH,
        bodyFrac: +bodyFrac.toFixed(4), footFrac: +footFrac.toFixed(4),
        clips,
      },
    };
  } finally {
    front.dispose();
    build?.dispose();
  }
};
</script></body></html>`;

async function startServer() {
  const server = http.createServer(async (req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/bake.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(BAKER_HTML);
      return;
    }
    let filePath = null;
    if (urlPath.startsWith('/vendor/')) filePath = join(ROOT, 'public', urlPath);
    else if (urlPath.startsWith('/cache/')) filePath = join(CACHE_DIR, urlPath.slice(7));
    else if (urlPath.startsWith('/assets/')) filePath = join(ROOT, 'public', urlPath);
    if (!filePath) { res.writeHead(404); res.end(); return; }
    try {
      const data = await readFile(filePath);
      res.writeHead(200, { 'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404); res.end();
    }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

async function buildJobs() {
  const jobs = [];
  for (const h of EXISTING_HEROES) {
    const fDir = h.front.slice(0, h.front.lastIndexOf('/') + 1);
    const fStem = h.front.split('/').pop();
    const bDir = h.build.slice(0, h.build.lastIndexOf('/') + 1);
    const bStem = h.build.split('/').pop();
    const base = `/assets/${h.sourceDir.split('/').pop()}/`;
    jobs.push({
      id: h.id, name: h.name, cellSize: 256,
      front: { root: `${base}${fDir}`, skeleton: `${fStem}.skel`, atlas: `${fStem}.atlas` },
      build: { root: `${base}${bDir}`, skeleton: `${bStem}.skel`, atlas: `${bStem}.atlas` },
    });
  }
  for (const op of OPERATORS) {
    const src = JSON.parse(await readFile(join(CACHE_DIR, op.id, 'source.json'), 'utf8'));
    jobs.push({
      id: op.id, name: op.name, cellSize: 224,
      front: { root: `/cache/${op.id}/front/`, skeleton: src.models.front.skeleton, atlas: src.models.front.atlas },
      build: src.models.build ? { root: `/cache/${op.id}/build/`, skeleton: src.models.build.skeleton, atlas: src.models.build.atlas } : null,
    });
  }
  for (const en of ENEMIES) {
    const src = JSON.parse(await readFile(join(CACHE_DIR, en.id, 'source.json'), 'utf8'));
    const isBoss = en.id.startsWith('enemy_15');
    jobs.push({
      id: en.id, name: en.name, cellSize: isBoss ? 256 : 224,
      front: { root: `/cache/${en.id}/`, skeleton: src.skeleton, atlas: src.atlas },
      build: null,
    });
  }
  return jobs;
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const onlyMissing = process.argv.includes('--only-missing');
  const catalogPath = join(OUT_DIR, 'catalog.json');
  let catalog = {};
  if (onlyMissing) {
    try { catalog = JSON.parse(await readFile(catalogPath, 'utf8')); } catch { catalog = {}; }
  }
  const { server, baseUrl } = await startServer();
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  let totalBytes = 0;
  try {
    const allJobs = await buildJobs();
    const jobs = onlyMissing
      ? (await Promise.all(allJobs.map(async j => {
        if (!catalog[j.id]) return j;
        try { const st = await stat(join(OUT_DIR, catalog[j.id].image)); if (st.size > 0) return null; } catch { /* rebake */ }
        return j;
      }))).filter(Boolean)
      : allJobs;
    if (jobs.length) {
      const workers = await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, async () => {
        const page = await browser.newPage();
        await page.goto(`${baseUrl}/bake.html`);
        await page.waitForFunction(() => typeof window.bakeUnit === 'function');
        return page;
      }));
      let cursor = 0;
      await Promise.all(workers.map(async page => {
        while (cursor < jobs.length) {
          const job = jobs[cursor++];
          const res = await page.evaluate(j => window.bakeUnit(j), job);
          const buf = Buffer.from(res.b64, 'base64');
          await writeFile(join(OUT_DIR, res.meta.image), buf);
          totalBytes += buf.length;
          catalog[job.id] = res.meta;
          const animSummary = Object.entries(res.meta.clips).map(([k, v]) => `${k}:${v.frames}(${v.anim})`).join(' ');
          console.log(`[baked] ${job.id.padEnd(18)} ${job.name.padEnd(8)} ${(buf.length / 1024).toFixed(0).padStart(4)} KB  ${res.meta.columns}x${res.meta.rows}  ${animSummary}`);
        }
      }));
    }
    await writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
    console.log(`[done] baked ${jobs.length} new (${Object.keys(catalog).length} total) PRTS Spine sheets -> ${(totalBytes / 1048576).toFixed(2)} MB newly written`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(err => { console.error(err); process.exit(1); });
