import http from 'node:http';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { ENEMIES, OPERATORS } from './fetch-prts-siege.mjs';

const ROOT = process.cwd();
const CACHE_DIR = resolve(ROOT, 'tools/.prts-cache');
const OUT_DIR = resolve(ROOT, 'public/assets/siege');
const SPINE_OUT = join(OUT_DIR, 'spine');

const EXISTING_HEROES = [
  { id: 'char_1041_angel2', name: '新约能天使', sourceDir: 'public/assets/char_1041_angel2-source', front: 'defaultskin/front/char_1041_angel2', build: 'defaultskin/build/build_char_1041_angel2' },
  { id: 'char_1050_chen3', name: '赤刃明霄陈', sourceDir: 'public/assets/char_1050_chen3-source', front: 'defaultskin/front/char_1050_chen3', build: 'defaultskin/build/build_char_1050_chen3' },
  { id: 'char_2025_shu', name: '黍', sourceDir: 'public/assets/char_2025_shu-source', front: 'defaultskin/front/char_2025_shu', build: 'defaultskin/build/build_char_2025_shu' },
  { id: 'char_245_cello', name: '塑心', sourceDir: 'public/assets/char_245_cello-source', front: 'defaultskin/front/char_245_cello', build: 'defaultskin/build/build_char_245_cello' },
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.skel': 'application/octet-stream',
  '.atlas': 'text/plain; charset=utf-8',
};

const INSPECTOR_HTML = /* html */`<!doctype html>
<html><head><meta charset="utf-8"></head><body>
<script src="/vendor/spine38/spine-webgl.js"></script>
<script>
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

  const pageSizes = [];
  for (const m of atlasText.matchAll(/^([^\\r\\n]+\\.png)\\r?\\nsize:\\s*(\\d+)\\s*,\\s*(\\d+)/gm)) {
    pageSizes.push({ pngName: m[1].trim(), dw: Number(m[2]), dh: Number(m[3]) });
  }
  const textures = new Map();
  const encodedPages = [];
  for (const { pngName, dw, dh } of pageSizes) {
    const resp = await fetch(cfg.root + pngName);
    if (!resp.ok) throw new Error('png HTTP ' + resp.status + ' ' + pngName);
    const bm = await createImageBitmap(await resp.blob());
    const c = document.createElement('canvas');
    c.width = dw; c.height = dh;
    const ctx2d = c.getContext('2d');
    ctx2d.imageSmoothingEnabled = true;
    ctx2d.imageSmoothingQuality = 'high';
    ctx2d.drawImage(bm, 0, 0, dw, dh);
    bm.close();
    textures.set(pngName, new spine.webgl.GLTexture(gl, c));
    // Encode normalized exact-dimension texture as crisp WebP (no Y-flip needed for Spine UVs with flipY=false!)
    const blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.96));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let str = '';
    for (let i = 0; i < bytes.length; i += 0x8000) str += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    encodedPages.push({ pngName, dw, dh, b64: btoa(str) });
  }

  const atlas = new spine.TextureAtlas(atlasText, path => textures.get(path.trim()));
  const binary = new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(atlas));
  const data = binary.readSkeletonData(skelBytes);
  const renderer = new spine.webgl.SceneRenderer(canvas, gl);
  return { canvas, gl, renderer, atlas, data, atlasText, encodedPages, dispose() {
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

function pickSkillSequence(anims, id) {
  const real = anims.filter(a => a.duration > 0.05).map(a => a.name);
  const exists = n => real.includes(n);
  const filterExisting = list => list.filter(exists);

  // Signature Arknights hero & 6★/5★/Boss skill animation mappings
  const custom = {
    char_1050_chen3: ['Skill_3_Begin', 'Skill_3_Loop', 'Skill_3_End'],
    char_1041_angel2: ['Skill_3_Begin', 'Skill_3_Skill', 'Skill_3_End'],
    char_2025_shu: ['Skill_3_Begin', 'Skill_3_Attack_1', 'Skill_3_End'],
    char_245_cello: ['Skill_2_Begin', 'Skill_2_Attack', 'Skill_2_End'],
    char_350_surtr: ['Skill_3_Begin', 'Skill_3_Loop'],
    char_180_amgoat: ['Skill_Start', 'Skill_Loop'],
    char_4055_bgsnow: ['Skill_3_Begin', 'Skill_3_Loop', 'Skill_3_End'],
    char_332_archet: ['Skill_3'],
    char_367_swllow: ['Skill_2_Begin', 'Skill_2_Loop', 'Skill_2_End'],
    char_222_bpipe: ['Skill_2_Begin', 'Skill_2_Loop', 'Skill_2_End'],
    char_496_wildmn: ['Skill_2'],
    char_420_flamtl: ['Skill_2_Begin', 'Skill_2_Loop', 'Skill_2_End'],
    char_134_ifrit: ['Skill_2_Begin', 'Skill_2_Loop', 'Skill_2_End'],
    char_002_amiya: ['Skill_Begin', 'Skill', 'Skill_End'],
    char_136_hsguma: ['Skill_Begin', 'Skill', 'Skill_End'],
    char_340_shwaz: ['Skill_Begin', 'Skill_Loop', 'Skill_End'],
    char_197_poca: ['Skill_Begin', 'Skill_Loop', 'Skill_End'],
    char_202_demkni: ['Skill_Begin', 'Skill_Loop', 'Skill_End'],
    char_150_snakek: ['Skill_Begin', 'Skill_Loop', 'Skill_End'],
    char_220_grani: ['Skill_Begin', 'Skill_Loop', 'Skill_End'],
    enemy_1505_frstar: ['Skill_1'],
    enemy_1508_faust: ['Skill_2'],
    enemy_1506_patrt: ['Skill'],
    enemy_1515_bsnake: ['Skill_3'],
  };
  if (custom[id]) {
    const seq = filterExisting(custom[id]);
    if (seq.length) return seq;
  }
  for (const prefix of ['Skill_3', 'Skill_2', 'Skill_1', 'Skill']) {
    if (exists(prefix)) {
      const seq = filterExisting([`${prefix}_Begin`, prefix, `${prefix}_End`]);
      if (seq.length) return seq;
    }
    const loop = [`${prefix}_Loop`, `${prefix}_Attack`, `${prefix}_Skill`].find(exists);
    if (loop) {
      return filterExisting([`${prefix}_Begin`, `${prefix}_Start`, loop, `${prefix}_End`]);
    }
  }
  const fallback = real.find(n => /^skill/i.test(n) && !/idle|down/i.test(n));
  return fallback ? [fallback] : null;
}

function measureModel(model, animName, portraitSize = 0) {
  const sk = new spine.Skeleton(model.data);
  if (model.data.defaultSkin) sk.setSkin(model.data.defaultSkin);
  sk.setSlotsToSetupPose();
  const st = new spine.AnimationState(new spine.AnimationStateData(model.data));
  sk.setToSetupPose();
  st.setAnimation(0, animName, false);
  st.getCurrent(0).trackTime = 0;
  st.update(0);
  st.apply(sk);
  sk.updateWorldTransform();

  const off = new spine.Vector2(), sz = new spine.Vector2();
  sk.getBounds(off, sz, []);
  const rawW = Math.max(40, sz.x);
  const rawH = Math.max(40, sz.y);
  const side = Math.max(rawW, rawH) * 1.35;
  const cx = off.x + rawW * 0.5;
  const cy = off.y + rawH * 0.5;

  // Render pose 0 to measure exact opaque pixel bounds (eliminates invisible bone/VFX outliers!)
  const probeSize = 256;
  model.canvas.width = model.canvas.height = probeSize;
  model.renderer.camera.setViewport(side, side);
  model.renderer.camera.position.set(cx, cy, 0);
  model.gl.viewport(0, 0, probeSize, probeSize);
  model.gl.clearColor(0, 0, 0, 0);
  model.gl.clear(model.gl.COLOR_BUFFER_BIT);
  model.renderer.begin();
  model.renderer.drawSkeleton(sk, true);
  model.renderer.end();

  const probe = new OffscreenCanvas(probeSize, probeSize);
  const pctx = probe.getContext('2d');
  pctx.drawImage(model.canvas, 0, 0);
  const px = pctx.getImageData(0, 0, probeSize, probeSize).data;
  let minX = probeSize, maxX = 0, minY = probeSize, maxY = 0;
  for (let y = 0; y < probeSize; y++) {
    for (let x = 0; x < probeSize; x++) {
      if (px[(y * probeSize + x) * 4 + 3] >= 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const unitsPerPx = side / probeSize;
  const pxH = Math.max(12, maxY - minY + 1);
  const bodyHeight = pxH * unitsPerPx;
  // Convert pixel bounds back to Spine world space (canvas Y is inverted vs Spine Y)
  const groundY = (cy - side * 0.5) + (probeSize - 1 - maxY) * unitsPerPx;
  const centerX = (cx - side * 0.5) + ((minX + maxX) * 0.5) * unitsPerPx;

  let portraitB64 = null;
  if (portraitSize > 0) {
    // Render crisp square HUD portrait tightly framed around the character!
    const pSide = Math.max(bodyHeight, (maxX - minX + 1) * unitsPerPx) * 1.18;
    const pCy = groundY + bodyHeight * 0.52;
    model.canvas.width = model.canvas.height = portraitSize;
    model.renderer.camera.setViewport(pSide, pSide);
    model.renderer.camera.position.set(centerX, pCy, 0);
    model.gl.viewport(0, 0, portraitSize, portraitSize);
    model.gl.clearColor(0, 0, 0, 0);
    model.gl.clear(model.gl.COLOR_BUFFER_BIT);
    model.renderer.begin();
    model.renderer.drawSkeleton(sk, true);
    model.renderer.end();

    const pc = new OffscreenCanvas(portraitSize, portraitSize);
    pc.getContext('2d').drawImage(model.canvas, 0, 0);
    return pc.convertToBlob({ type: 'image/png' }).then(async blob => {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let str = '';
      for (let i = 0; i < bytes.length; i += 0x8000) str += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { bodyHeight: +bodyHeight.toFixed(2), groundY: +groundY.toFixed(2), centerX: +centerX.toFixed(2), portraitB64: btoa(str) };
    });
  }
  return Promise.resolve({ bodyHeight: +bodyHeight.toFixed(2), groundY: +groundY.toFixed(2), centerX: +centerX.toFixed(2), portraitB64 });
}

window.packUnit = async function(job) {
  const front = await loadModel(job.front);
  let build = null;
  if (job.build) {
    try { build = await loadModel(job.build); } catch { build = null; }
  }
  try {
    const fAnims = front.data.animations;
    const bAnims = build ? build.data.animations : [];

    const idleAnim = pickAnim(fAnims, ['Idle', 'Idle_1', 'Idle_Loop', 'Relax', 'Default']) || fAnims[0].name;
    let moveModelKey = 'front';
    let moveAnim = pickAnim(fAnims, ['Move', 'Move_Loop', 'Move_1', 'Run_Loop', 'Run', 'Walk']);
    if (!moveAnim && build) {
      moveAnim = pickAnim(bAnims, ['Move', 'Walk', 'Relax']);
      if (moveAnim) moveModelKey = 'build';
    }
    if (!moveAnim) { moveModelKey = 'front'; moveAnim = idleAnim; }
    const attackAnim = pickAnim(fAnims, ['Attack', 'Attack_Loop', 'Attack_1', 'Combat', 'Skill_1_Loop', 'Skill', 'Attack_Begin']) || idleAnim;
    const dieAnim = pickAnim(fAnims, ['Die', 'Die_1', 'Dead']);

    const durOf = (model, name) => +Math.max(0.05, model.data.findAnimation(name).duration).toFixed(3);
    const clips = {
      idle: { model: 'front', anim: idleAnim, duration: durOf(front, idleAnim), loop: true },
      move: { model: moveModelKey, anim: moveAnim, duration: durOf(moveModelKey === 'build' ? build : front, moveAnim), loop: true },
      attack: { model: 'front', anim: attackAnim, duration: durOf(front, attackAnim), loop: false },
    };
    if (dieAnim) clips.die = { model: 'front', anim: dieAnim, duration: durOf(front, dieAnim), loop: false };
    const skillSeq = pickSkillSequence(fAnims, job.id);
    if (skillSeq?.length) {
      const totalDur = +skillSeq.reduce((s, n) => s + durOf(front, n), 0).toFixed(3);
      clips.skill = { model: 'front', anim: skillSeq[0], anims: skillSeq, duration: totalDur, loop: false };
    }

    const frontMetrics = await measureModel(front, idleAnim, job.wantPortrait ? 112 : 0);
    const buildMetrics = (moveModelKey === 'build' && build)
      ? await measureModel(build, moveAnim, 0)
      : null;

    return {
      frontMetrics,
      buildMetrics,
      clips,
      useBuild: moveModelKey === 'build' && Boolean(build),
      frontPages: front.encodedPages,
      buildPages: (moveModelKey === 'build' && build) ? build.encodedPages : null,
      frontAtlas: front.atlasText,
      buildAtlas: (moveModelKey === 'build' && build) ? build.atlasText : null,
    };
  } finally {
    front.dispose();
    build?.dispose();
  }
};

window.composePortraits = async function(items, cellSize) {
  const cols = 8;
  const rows = Math.ceil(items.length / cols);
  const c = new OffscreenCanvas(cols * cellSize, rows * cellSize);
  const ctx = c.getContext('2d');
  for (let i = 0; i < items.length; i++) {
    const bin = Uint8Array.from(atob(items[i].b64), ch => ch.charCodeAt(0));
    const bm = await createImageBitmap(new Blob([bin], { type: 'image/png' }));
    const col = i % cols, row = Math.floor(i / cols);
    ctx.drawImage(bm, col * cellSize, row * cellSize, cellSize, cellSize);
    bm.close();
  }
  const blob = await c.convertToBlob({ type: 'image/webp', quality: 0.94 });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let str = '';
  for (let i = 0; i < bytes.length; i += 0x8000) str += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { b64: btoa(str), cols, rows, width: cols * cellSize, height: rows * cellSize };
};
</script></body></html>`;

async function startServer() {
  const server = http.createServer(async (req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/pack.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(INSPECTOR_HTML);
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
      id: h.id, name: h.name, wantPortrait: true,
      front: { root: `${base}${fDir}`, skeleton: `${fStem}.skel`, atlas: `${fStem}.atlas`, skelFs: join(ROOT, h.sourceDir, `${h.front}.skel`) },
      build: { root: `${base}${bDir}`, skeleton: `${bStem}.skel`, atlas: `${bStem}.atlas`, skelFs: join(ROOT, h.sourceDir, `${h.build}.skel`) },
    });
  }
  for (const op of OPERATORS) {
    const src = JSON.parse(await readFile(join(CACHE_DIR, op.id, 'source.json'), 'utf8'));
    jobs.push({
      id: op.id, name: op.name, wantPortrait: true,
      front: { root: `/cache/${op.id}/front/`, skeleton: src.models.front.skeleton, atlas: src.models.front.atlas, skelFs: join(CACHE_DIR, op.id, 'front', src.models.front.skeleton) },
      build: src.models.build ? { root: `/cache/${op.id}/build/`, skeleton: src.models.build.skeleton, atlas: src.models.build.atlas, skelFs: join(CACHE_DIR, op.id, 'build', src.models.build.skeleton) } : null,
    });
  }
  for (const en of ENEMIES) {
    const src = JSON.parse(await readFile(join(CACHE_DIR, en.id, 'source.json'), 'utf8'));
    jobs.push({
      id: en.id, name: en.name, wantPortrait: false,
      front: { root: `/cache/${en.id}/`, skeleton: src.skeleton, atlas: src.atlas, skelFs: join(CACHE_DIR, en.id, src.skeleton) },
      build: null,
    });
  }
  return jobs;
}

async function main() {
  // Clean old baked WebP sprite sheets & recreate public/assets/siege/spine cleanly!
  await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(SPINE_OUT, { recursive: true });

  const { server, baseUrl } = await startServer();
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  let totalBytes = 0;
  try {
    const jobs = await buildJobs();
    const workers = await Promise.all(Array.from({ length: 4 }, async () => {
      const page = await browser.newPage();
      await page.goto(`${baseUrl}/pack.html`);
      await page.waitForFunction(() => typeof window.packUnit === 'function');
      return page;
    }));

    const units = {};
    const portraitItems = [];
    let cursor = 0;

    await Promise.all(workers.map(async page => {
      while (cursor < jobs.length) {
        const job = jobs[cursor++];
        const res = await page.evaluate(j => window.packUnit(j), job);
        const unitDir = join(SPINE_OUT, job.id);
        await mkdir(unitDir, { recursive: true });

        // Write front model (.skel, .atlas, normalized .webp)
        await copyFile(job.front.skelFs, join(unitDir, 'front.skel'));
        const fPage = res.frontPages[0];
        const fWebp = Buffer.from(fPage.b64, 'base64');
        await writeFile(join(unitDir, 'front.webp'), fWebp);
        await writeFile(join(unitDir, 'front.atlas'), res.frontAtlas);
        totalBytes += (await readFile(job.front.skelFs)).length + fWebp.length + Buffer.byteLength(res.frontAtlas);

        let buildEntry = null;
        if (res.useBuild && job.build && res.buildPages?.length) {
          await copyFile(job.build.skelFs, join(unitDir, 'build.skel'));
          const bPage = res.buildPages[0];
          const bWebp = Buffer.from(bPage.b64, 'base64');
          await writeFile(join(unitDir, 'build.webp'), bWebp);
          await writeFile(join(unitDir, 'build.atlas'), res.buildAtlas);
          totalBytes += (await readFile(job.build.skelFs)).length + bWebp.length + Buffer.byteLength(res.buildAtlas);
          buildEntry = {
            skel: `spine/${job.id}/build.skel`,
            atlas: `spine/${job.id}/build.atlas`,
            image: `spine/${job.id}/build.webp`,
            bodyHeight: res.buildMetrics.bodyHeight,
            groundY: res.buildMetrics.groundY,
            centerX: res.buildMetrics.centerX,
          };
        }

        let portraitIndex = -1;
        if (res.frontMetrics.portraitB64) {
          portraitIndex = portraitItems.length;
          portraitItems.push({ id: job.id, b64: res.frontMetrics.portraitB64 });
        }

        units[job.id] = {
          id: job.id,
          name: job.name,
          portrait: portraitIndex,
          front: {
            skel: `spine/${job.id}/front.skel`,
            atlas: `spine/${job.id}/front.atlas`,
            image: `spine/${job.id}/front.webp`,
            bodyHeight: res.frontMetrics.bodyHeight,
            groundY: res.frontMetrics.groundY,
            centerX: res.frontMetrics.centerX,
          },
          build: buildEntry,
          clips: res.clips,
        };
        console.log(`[packed] ${job.id.padEnd(18)} ${job.name.padEnd(8)} ${res.useBuild ? 'front+build' : 'front      '} idle:${res.clips.idle.anim} move:${res.clips.move.anim} atk:${res.clips.attack.anim}`);
      }
    }));

    // Compose single compact portraits.webp atlas for HUD operator cards!
    const pSheet = await workers[0].evaluate(
      ({ items, cellSize }) => window.composePortraits(items, cellSize),
      { items: portraitItems, cellSize: 112 },
    );
    const pBuf = Buffer.from(pSheet.b64, 'base64');
    await writeFile(join(OUT_DIR, 'portraits.webp'), pBuf);
    totalBytes += pBuf.length;

    const catalog = {
      format: 'spine38',
      portraits: {
        image: 'portraits.webp',
        columns: pSheet.cols,
        rows: pSheet.rows,
        cellSize: 112,
        count: portraitItems.length,
      },
      units,
    };
    await writeFile(join(OUT_DIR, 'catalog.json'), `${JSON.stringify(catalog, null, 2)}\n`);
    console.log(`[done] packed ${Object.keys(units).length} real-time Spine 3.8 units + ${portraitItems.length} portraits -> ${(totalBytes / 1048576).toFixed(2)} MB total`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(err => { console.error(err); process.exit(1); });
