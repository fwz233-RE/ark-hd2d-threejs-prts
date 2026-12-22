import * as THREE from 'three';
import { buildNormalAndRoughnessFromCanvas, createArkPbrAtlas, GeoWelder, TILE } from './siege/ArkKit.js';

function noise(x, y, seed = 0) {
  let n = Math.imul(x + seed * 101, 374761393) ^ Math.imul(y + 31, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function patina(ctx, s, grayMode, seed) {
  for (let i = 0; i < s * 12; i++) {
    const x = Math.floor(noise(i, 1, seed) * s), y = Math.floor(noise(i, 2, seed) * s);
    const light = noise(i, 3, seed) > 0.55;
    ctx.fillStyle = grayMode ? (light ? '#b8b8b8' : '#7a7a7a')
      : (light ? 'rgba(246,220,178,0.13)' : 'rgba(42,30,24,0.12)');
    ctx.fillRect(x, y, 1 + noise(i, 4, seed) * 2, 1 + noise(i, 5, seed) * 2);
  }
}

function makeBrickPavingTextures() {
  const S = 1024;
  const colC = document.createElement('canvas');
  const hgtC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = hgtC.width = rghC.width = S;
  colC.height = hgtC.height = rghC.height = S;

  const cCtx = colC.getContext('2d');
  const hCtx = hgtC.getContext('2d');
  const rCtx = rghC.getContext('2d');

  cCtx.fillStyle = '#8b7e6d'; cCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#2d2d2d'; hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#e0e0e0'; rCtx.fillRect(0, 0, S, S);

  const colors = ['#be7660', '#b76c58', '#ca8269', '#ac6555', '#c07b64'];
  const bw = S / 4, bh = S / 8;
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 4; col++) {
      const x = col * bw + (row % 2) * bw * 0.5, y = row * bh;
      const tone = 166 + Math.floor(noise(col + 1, row) * 24);
      const rTone = 148 + Math.floor(noise(col + 7, row + 3) * 28);

      cCtx.fillStyle = colors[(col + 5 + row * 3) % colors.length];
      cCtx.fillRect(x + 4, y + 4, bw - 8, bh - 8);
      cCtx.strokeStyle = '#dfb496'; cCtx.lineWidth = 2.0;
      cCtx.strokeRect(x + 5.5, y + 5.5, bw - 11, bh - 11);
      cCtx.fillStyle = '#8f574b';
      cCtx.fillRect(x + 6, y + bh - 8, bw - 12, 3);

      hCtx.fillStyle = `rgb(${tone},${tone},${tone})`;
      hCtx.fillRect(x + 5, y + 5, bw - 10, bh - 10);
      hCtx.strokeStyle = '#d4d4d4'; hCtx.lineWidth = 2.2;
      hCtx.strokeRect(x + 6, y + 6, bw - 12, bh - 12);

      rCtx.fillStyle = `rgb(${rTone},${rTone},${rTone})`;
      rCtx.fillRect(x + 5, y + 5, bw - 10, bh - 10);
    }
  }
  patina(cCtx, S, false, 7);
  patina(hCtx, S, true, 7);

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(7, 9);
  map.anisotropy = 4;
  const { normalTex, roughTex } = buildNormalAndRoughnessFromCanvas(hgtC, rghC, 2.35, 7, 9);
  return { map, normalTex, roughTex };
}

function makeQuatrefoilCarpetTextures() {
  const S = 1024;
  const colC = document.createElement('canvas');
  const hgtC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = hgtC.width = rghC.width = S;
  colC.height = hgtC.height = rghC.height = S;

  const cCtx = colC.getContext('2d');
  const hCtx = hgtC.getContext('2d');
  const rCtx = rghC.getContext('2d');

  cCtx.fillStyle = '#6e6451'; cCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#303030'; hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#d4d4d4'; rCtx.fillRect(0, 0, S, S);

  const quatrefoil = (ctx, radius) => {
    ctx.beginPath();
    for (let i = 0; i <= 96; i++) {
      const a = (i * Math.PI) / 48;
      const r = radius * (0.86 + 0.14 * Math.cos(a * 4));
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  const diamond = (ctx, x, y, r) => {
    ctx.beginPath();
    ctx.moveTo(x, y - r); ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r); ctx.lineTo(x - r, y);
    ctx.closePath();
  };

  const cell = S / 4;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      for (const ctx of [cCtx, hCtx, rCtx]) {
        ctx.save();
        ctx.translate((col + 0.5) * cell, (row + 0.5) * cell);
      }

      cCtx.fillStyle = '#cdb289';
      cCtx.fillRect(-cell / 2 + 2.5, -cell / 2 + 2.5, cell - 5, cell - 5);
      cCtx.strokeStyle = '#8f805e'; cCtx.lineWidth = 1.8;
      cCtx.strokeRect(-cell / 2 + 5.5, -cell / 2 + 5.5, cell - 11, cell - 11);

      hCtx.fillStyle = '#b6b6b6';
      hCtx.fillRect(-cell / 2 + 3, -cell / 2 + 3, cell - 6, cell - 6);
      hCtx.strokeStyle = '#747474'; hCtx.lineWidth = 2.0;
      hCtx.strokeRect(-cell / 2 + 5.5, -cell / 2 + 5.5, cell - 11, cell - 11);

      // Glossy ceramic glaze inside tile, matte mortar at joints!
      rCtx.fillStyle = '#7a7a7a';
      rCtx.fillRect(-cell / 2 + 3, -cell / 2 + 3, cell - 6, cell - 6);

      const isRed = (row + col) % 2;
      const fill = isRed ? ['#aa5246', '#b35c4b', '#ab5447', '#b45d4e'][row]
        : ['#415d43', '#4b6547', '#475e41', '#51684a'][col];

      for (const [radius, color, hGray, rGray] of [
        [0.479, '#54604a', '#7c7c7c', '#989898'],
        [0.463, '#d7bd91', '#c4c4c4', '#727272'],
        [0.443, '#927757', '#8a8a8a', '#909090'],
        [0.428, '#d7bd91', '#bcbcbc', '#727272'],
        [0.406, fill, '#aeaeae', '#5c5c5c'],
      ]) {
        quatrefoil(cCtx, cell * radius); cCtx.fillStyle = color; cCtx.fill();
        quatrefoil(hCtx, cell * radius); hCtx.fillStyle = hGray; hCtx.fill();
        quatrefoil(rCtx, cell * radius); rCtx.fillStyle = rGray; rCtx.fill();
      }
      quatrefoil(cCtx, cell * 0.383);
      cCtx.strokeStyle = isRed ? '#cc8262' : '#849264';
      cCtx.lineWidth = 1.4; cCtx.stroke();

      for (const [dx, dy] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) {
        diamond(cCtx, dx * cell, dy * cell, cell * 0.047);
        cCtx.strokeStyle = '#657052'; cCtx.lineWidth = 1.6; cCtx.stroke();
        diamond(cCtx, dx * cell, dy * cell, cell * 0.022);
        cCtx.fillStyle = '#ae8a5e'; cCtx.fill();

        diamond(hCtx, dx * cell, dy * cell, cell * 0.047);
        hCtx.strokeStyle = '#707070'; hCtx.lineWidth = 1.8; hCtx.stroke();
      }

      for (const ctx of [cCtx, hCtx, rCtx]) ctx.restore();
    }
  }
  patina(cCtx, S, false, 23);
  patina(hCtx, S, true, 23);

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2.5);
  map.anisotropy = 4;
  const { normalTex, roughTex } = buildNormalAndRoughnessFromCanvas(hgtC, rghC, 2.1, 2, 2.5);
  return { map, normalTex, roughTex };
}

function makeVendingDisplayTexture(isVending = true) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 320;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#182b30';
  ctx.fillRect(0, 0, 256, 320);

  // Header marquee
  ctx.fillStyle = isVending ? '#a8ead5' : '#8cd8f8';
  ctx.fillRect(16, 14, 224, 42);
  ctx.fillStyle = '#17383a';
  ctx.font = '900 22px Bahnschrift, sans-serif';
  ctx.fillText(isVending ? 'LUNGMEN // DRINK' : 'COURTYARD // 07', 26, 42);

  if (isVending) {
    // 4 illuminated glass shelves stocked with colorful Arknights drink bottles & cans (画面参考.png!)
    const bottleCols = ['#ff785a', '#4ad8c2', '#ffd15c', '#5cb8ff', '#ff8ac8', '#8ce67a'];
    for (let shelf = 0; shelf < 4; shelf++) {
      const sy = 72 + shelf * 58;
      ctx.fillStyle = '#243e44';
      ctx.fillRect(18, sy, 220, 48);
      ctx.fillStyle = '#b4dce0';
      ctx.fillRect(18, sy + 45, 220, 4);
      for (let b = 0; b < 7; b++) {
        const bx = 26 + b * 30;
        const col = bottleCols[(shelf * 3 + b) % bottleCols.length];
        ctx.fillStyle = col;
        ctx.fillRect(bx, sy + 10, 20, 33);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx + 2, sy + 18, 16, 9);
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fillRect(bx + 4, sy + 6, 12, 4);
      }
    }
  } else {
    // PRTS Lounge Directory Screen
    for (let i = 0; i < 6; i++) {
      const bx = 20 + (i % 2) * 112, by = 74 + Math.floor(i / 2) * 76;
      ctx.fillStyle = ['#5ec8b2', '#e5b25c', '#dc7d78'][i % 3];
      ctx.fillRect(bx, by, 100, 58);
      ctx.fillStyle = '#eef4ea';
      ctx.fillRect(bx + 10, by + 40, 68, 6);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSkyBackdrop() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#2d394b');
  g.addColorStop(0.52, '#5c5b63');
  g.addColorStop(1, '#c58f6b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 10; i++) {
    const cx = noise(i, 1, 31) * 512, cy = 84 + noise(i, 2, 31) * 120;
    const rx = 75 + noise(i, 3, 31) * 110;
    const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cg.addColorStop(0, 'rgba(255,228,198,0.16)');
    cg.addColorStop(1, 'rgba(255,228,198,0)');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, 24, 0, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStage(scene) {
  const stage = new THREE.Group();
  stage.name = 'Lungmen Glazed Courtyard';
  stage.userData.focusHeight = 0.12;
  scene.add(stage);

  // 1. Synchronized 1024x1024 PBR Trim-Sheet Material (metric chamfers + tangent normal map + roughness map!)
  const atlas = createArkPbrAtlas(false);
  const pbrMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    map: atlas.albedoTex,
    normalMap: atlas.normalTex,
    normalScale: new THREE.Vector2(0.88, 0.88),
    roughnessMap: atlas.roughTex,
    roughness: 1.0,
    metalness: 0.20,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.22, 1.22, 1.22),
    vertexColors: true,
    fog: true,
  });

  // 2. Normal-Mapped & Roughness-Mapped Terracotta Brick Outer Terrace + Quatrefoil Glazed Ceramic Plaza!
  const brickTex = makeBrickPavingTextures();
  const pavingMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: brickTex.map,
    normalMap: brickTex.normalTex,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: brickTex.roughTex,
    roughness: 1.0,
  });
  const outerFloor = new THREE.Mesh(new THREE.BoxGeometry(28, 0.36, 36), pavingMat);
  outerFloor.position.set(0, -0.18, 2);
  outerFloor.receiveShadow = true;
  outerFloor.matrixAutoUpdate = false;
  outerFloor.updateMatrix();
  stage.add(outerFloor);

  const carpetTex = makeQuatrefoilCarpetTextures();
  const inlayMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: carpetTex.map,
    normalMap: carpetTex.normalTex,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: carpetTex.roughTex,
    roughness: 1.0,
    metalness: 0.05,
  });
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(14.4, 17), inlayMat);
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.y = 0.122;
  carpet.receiveShadow = true;
  carpet.renderOrder = -2;
  carpet.matrixAutoUpdate = false;
  carpet.updateMatrix();
  stage.add(carpet);

  // 3. Dusk Sky Backdrop + Distant Misty Lungmen High-Rise Skyline (ZERO empty grey void above roof!)
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(76, 26),
    new THREE.MeshBasicMaterial({ map: makeSkyBackdrop(), fog: false, depthWrite: false }),
  );
  skyPlane.position.set(0, 10.5, -24);
  skyPlane.matrixAutoUpdate = false;
  skyPlane.updateMatrix();
  stage.add(skyPlane);

  const w = new GeoWelder();
  const em = new GeoWelder();
  const aabbBoxes = [];
  const addOccluderBox = (cx, cy, cz, sx, sy, sz) => {
    aabbBoxes.push(cx - sx * 0.5, cy - sy * 0.5, cz - sz * 0.5, cx + sx * 0.5, cy + sy * 0.5, cz + sz * 0.5);
  };

  const CREAM = '#dabc93';
  const STONE = '#897b79';
  const DARK = '#243836';
  const WOOD = '#593635';
  const VERMILION = '#873d38';
  const BRASS = '#c2a066';
  const ROOF_SLATE = '#2b363d';

  // Distant Lungmen skyscrapers & pagoda silhouettes rising into atmospheric fog (z = -17..-21)
  for (let x = -22; x <= 22; x += 4.4) {
    const idx = Math.round((x + 22) / 4.4);
    const bh = 8.5 + noise(idx, 3, 17) * 7.5;
    const bw = 2.8 + noise(idx, 6, 17) * 1.8;
    const bz = -16.8 - noise(idx, 9, 17) * 4.2;
    w.slopedPrism(x, bh * 0.5, bz, bw, 2.6, bw * 0.92, 2.3, bh, 0.08, '#363b46', TILE.HEAVY_ARMOR);
    w.slopedPrism(x, bh + 0.25, bz, bw + 0.7, 3.0, bw * 0.7, 2.2, 0.42, 0.04, '#48383a', TILE.ROOF_SLATE);
    if (idx % 2 === 0) {
      for (let wy = 7.2; wy < bh - 1.0; wy += 1.5) {
        em.chamferBox(x, wy, bz + 1.32, bw * 0.46, 0.24, 0.06, 0.008, idx % 4 === 0 ? '#6ee8ff' : '#ffcb7c', TILE.PLAIN_METAL);
      }
    }
  }

  // 4. Stepped Limestone Plaza Plinth, Chamfered Coping Stones, Corner Keystones & Brushed Brass Inlay (画面参考.png!)
  w.chamferBox(0, 0.055, 0, 14.65, 0.11, 17.25, 0.02, STONE, TILE.CONCRETE);
  for (const x of [-7.4, 7.4]) {
    w.chamferBox(x, 0.08, 0, 0.42, 0.16, 17.56, 0.02, WOOD, TILE.WOOD_SLAT);
    w.chamferBox(x - Math.sign(x) * 0.21, 0.11, 0, 0.05, 0.03, 17.18, 0.005, DARK, TILE.PLAIN_METAL);
    for (let i = 0; i < 12; i++) {
      w.chamferBox(x, 0.175, -8.12 + i * 1.476, 0.38, 0.125, 1.45, 0.024, CREAM, TILE.ASHLAR);
    }
    w.chamferBox(x, 0.242, 0, 0.032, 0.012, 17.32, 0.003, BRASS, TILE.PLAIN_METAL);
  }
  for (const z of [-8.8, 8.8]) {
    w.chamferBox(0, 0.08, z, 15.22, 0.16, 0.42, 0.02, WOOD, TILE.WOOD_SLAT);
    for (let i = 0; i < 10; i++) {
      w.chamferBox(-6.84 + i * 1.52, 0.175, z, 1.49, 0.125, 0.38, 0.024, CREAM, TILE.ASHLAR);
    }
    w.chamferBox(0, 0.242, z, 14.8, 0.012, 0.032, 0.003, BRASS, TILE.PLAIN_METAL);
  }
  // 4 mitered corner keystones with brass medallions
  for (const sx of [-7.4, 7.4]) {
    for (const sz of [-8.8, 8.8]) {
      w.chamferBox(sx, 0.185, sz, 0.48, 0.145, 0.48, 0.028, CREAM, TILE.ASHLAR);
      w.chamferBox(sx, 0.26, sz, 0.18, 0.016, 0.18, 0.004, BRASS, TILE.PLAIN_METAL);
    }
  }

  // Foreground & lateral outer kerbs (well outside x ±6.3 / z ±7.3 walk bounds)
  w.chamferBox(0, 0.07, 10.15, 21.6, 0.14, 0.44, 0.025, STONE, TILE.ASHLAR);
  w.chamferBox(0, 0.15, 10.15, 21.7, 0.055, 0.30, 0.018, CREAM, TILE.CONCRETE);
  for (const x of [-10.8, 10.8]) {
    w.chamferBox(x, 0.08, 1.2, 0.34, 0.16, 18.3, 0.022, STONE, TILE.ASHLAR);
    w.chamferBox(x, 0.175, 1.2, 0.24, 0.045, 18.3, 0.014, CREAM, TILE.CONCRETE);
  }

  // 5. Rear Elevated Stone Terrace + Return Side Walls + Neo-Oriental Lungmen Colonnade & Layered Roof Eaves!
  w.chamferBox(0, 0.26, -9.95, 23.2, 0.52, 2.35, 0.035, STONE, TILE.ASHLAR);
  addOccluderBox(0, 0.26, -9.95, 23.2, 0.52, 2.35);
  for (let i = 0; i < 11; i++) {
    w.chamferBox(-10.0 + i * 2.0, 0.54, -8.84, 1.96, 0.09, 0.24, 0.02, CREAM, TILE.ASHLAR);
  }

  // Side courtyard wing walls with chamfered red timber pilasters & stone coping
  for (const x of [-11.7, 11.7]) {
    w.chamferBox(x, 1.22, -1.7, 0.40, 2.44, 18.6, 0.03, WOOD, TILE.WOOD_SLAT);
    w.chamferBox(x - Math.sign(x) * 0.21, 1.30, -1.7, 0.07, 1.74, 18.2, 0.015, DARK, TILE.TECH_PANEL);
    w.chamferBox(x, 0.30, -1.7, 0.56, 0.28, 18.7, 0.028, CREAM, TILE.ASHLAR);
    w.slopedPrism(x, 2.48, -1.7, 0.72, 18.9, 0.46, 18.7, 0.22, 0.025, ROOF_SLATE, TILE.ROOF_SLATE);
    for (let i = 0; i < 7; i++) {
      w.chamferBox(x - Math.sign(x) * 0.26, 1.32, -10.3 + i * 2.85, 0.14, 2.06, 0.15, 0.02, VERMILION, TILE.WOOD_SLAT);
    }
    addOccluderBox(x, 1.25, -1.7, 0.6, 2.5, 18.8);
  }

  // Main Neo-Oriental Lungmen Colonnade Back Wall + Overhanging Pagoda Eaves & Brackets (斗拱飞檐)!
  w.chamferBox(0, 3.3, -11.25, 32.0, 6.6, 0.46, 0.04, WOOD, TILE.WOOD_SLAT);
  addOccluderBox(0, 3.3, -11.25, 32.0, 6.6, 0.55);
  w.chamferBox(0, 2.45, -10.96, 23.2, 2.85, 0.09, 0.015, '#19292a', TILE.TECH_PANEL);

  // Overhanging multi-tier oriental slate roof eaves (eliminates flat boxy wall top!)
  w.chamferBox(0, 4.65, -10.55, 31.6, 0.20, 1.12, 0.03, WOOD, TILE.WOOD_SLAT);
  w.slopedPrism(0, 5.02, -10.38, 32.4, 1.68, 31.2, 1.05, 0.54, 0.04, ROOF_SLATE, TILE.ROOF_SLATE);
  w.chamferBox(0, 5.85, -10.95, 30.8, 1.15, 0.35, 0.03, DARK, TILE.TECH_PANEL);
  w.slopedPrism(0, 6.62, -10.75, 31.6, 1.35, 30.2, 0.85, 0.46, 0.035, ROOF_SLATE, TILE.ROOF_SLATE);
  // Traditional timber bracket sets (斗拱) beneath main eave
  for (let bx = -10.4; bx <= 10.5; bx += 2.6) {
    w.slopedPrism(bx, 4.44, -10.35, 0.32, 0.48, 0.46, 0.72, 0.24, 0.02, VERMILION, TILE.WOOD_SLAT);
  }

  // Four deep arcade window bays with dark mullions, draped crimson curtains & subtle glowing neon lounge icons (画面参考.png!)
  const baySpecs = [[-10.4, -5.1, '#4ce4ff'], [-5.1, 0.2, '#ffbe5c'], [0.2, 5.5, '#ff786e'], [5.5, 10.4, '#6cf0c8']];
  for (const [left, right, neonCol] of baySpecs) {
    const center = (left + right) * 0.5;
    const width = right - left - 0.52;
    // Lower wainscotting dado + upper mullioned window frame
    w.chamferBox(center, 1.02, -10.82, width, 0.86, 0.14, 0.022, WOOD, TILE.WOOD_SLAT);
    for (const y of [1.49, 3.64]) {
      w.chamferBox(center, y, -10.70, width + 0.08, 0.12, 0.22, 0.02, WOOD, TILE.WOOD_SLAT);
    }
    for (let i = 0; i < 7; i++) {
      const rx = left + 0.48 + ((width - 0.44) * i) / 6;
      w.chamferBox(rx, 1.02, -10.73, 0.06, 0.66, 0.07, 0.01, VERMILION, TILE.WOOD_SLAT);
    }
    // Draped crimson side curtains inside the arcade window (exact detail in 画面参考.png top-center/right!)
    for (const side of [-1, 1]) {
      const cx = center + side * (width * 0.38);
      w.slopedPrism(cx, 2.58, -10.83, 0.58, 0.10, 0.72, 0.10, 1.96, 0.02, '#8f3030', TILE.SANDBAG);
    }
    for (const mx of [center - width * 0.20, center + width * 0.20]) {
      w.chamferBox(mx, 2.58, -10.76, 0.065, 2.02, 0.12, 0.01, WOOD, TILE.PLAIN_METAL);
    }
    // Delicate warm/neon lounge ring emblem inside dark glass bay
    em.cylinder(center, 2.74, -10.86, 0.24, 0.24, 0.03, 14, neonCol, TILE.PLAIN_METAL, Math.PI * 0.5);
    w.cylinder(center, 2.74, -10.85, 0.17, 0.17, 0.04, 14, '#19292a', TILE.PLAIN_METAL, Math.PI * 0.5);
    w.chamferBox(center, 1.43, -10.58, width, 0.028, 0.028, 0.004, BRASS, TILE.PLAIN_METAL);
  }

  // 5 Major Structural Colonnade Pillars with Chamfered Stone Bases & Brass Capitals
  for (const x of [-10.4, -5.1, 0.2, 5.5, 10.4]) {
    w.slopedPrism(x, 0.64, -10.62, 0.68, 0.70, 0.56, 0.58, 0.44, 0.03, STONE, TILE.ASHLAR);
    w.chamferBox(x, 0.88, -10.62, 0.58, 0.10, 0.60, 0.02, CREAM, TILE.CONCRETE);
    w.chamferBox(x, 2.42, -10.68, 0.44, 4.5, 0.48, 0.03, WOOD, TILE.WOOD_SLAT);
    w.chamferBox(x, 2.42, -10.41, 0.24, 4.2, 0.12, 0.02, VERMILION, TILE.WOOD_SLAT);
    w.chamferBox(x, 4.02, -10.62, 0.52, 0.12, 0.56, 0.018, BRASS, TILE.PLAIN_METAL);
    w.chamferBox(x, 4.22, -10.58, 0.62, 0.20, 0.62, 0.024, VERMILION, TILE.WOOD_SLAT);
    addOccluderBox(x, 2.4, -10.62, 0.68, 4.6, 0.7);
  }

  // 3 Hanging Brass & Warm-Glass Courtyard Wall Lanterns
  for (const x of [-2.45, 2.85, 7.95]) {
    w.chamferBox(x, 3.38, -10.30, 0.11, 0.58, 0.48, 0.014, BRASS, TILE.PLAIN_METAL);
    w.slopedPrism(x, 3.12, -9.98, 0.46, 0.42, 0.56, 0.50, 0.68, 0.025, DARK, TILE.PLAIN_METAL);
    w.slopedPrism(x, 3.52, -9.98, 0.66, 0.60, 0.34, 0.30, 0.16, 0.02, BRASS, TILE.PLAIN_METAL);
    em.chamferBox(x, 3.12, -9.98, 0.36, 0.50, 0.34, 0.01, '#ffe0a2', TILE.PLAIN_METAL);
  }

  // 6. Ceremonial Left Stone Staircase with Angled Bronze Balustrades & Newel Posts (画面参考.png top-left!)
  for (let i = 0; i < 9; i++) {
    const h = (i + 1) * 0.21;
    const z = -6.4 - i * 0.59;
    w.chamferBox(-8.2, h * 0.5, z, 3.68, h, 0.60, 0.02, VERMILION, TILE.ASHLAR);
    w.chamferBox(-8.2, h + 0.028, z + 0.20, 3.74, 0.056, 0.20, 0.016, CREAM, TILE.CONCRETE);
    w.chamferBox(-8.2, h - 0.04, z + 0.305, 3.60, 0.024, 0.018, 0.004, BRASS, TILE.PLAIN_METAL);
  }
  const stairLen = Math.hypot(9 * 0.59, 9 * 0.21);
  const stairPitch = Math.atan2(9 * 0.21, 9 * 0.59);
  for (const sx of [-10.18, -6.22]) {
    // Stepped stone stringer base + bronze newel posts + angled continuous timber-brass handrail!
    for (let i = 0; i < 9; i++) {
      const h = (i + 1) * 0.21 + 0.22;
      const z = -6.4 - i * 0.59;
      w.chamferBox(sx, h * 0.5, z, 0.26, h, 0.62, 0.02, STONE, TILE.ASHLAR);
    }
    for (const [pz, py] of [[-6.15, 0.68], [-8.76, 1.24], [-11.35, 1.80]]) {
      w.chamferBox(sx, py, pz, 0.16, 0.78, 0.16, 0.02, WOOD, TILE.WOOD_SLAT);
      w.chamferBox(sx, py + 0.42, pz, 0.20, 0.08, 0.20, 0.015, BRASS, TILE.PLAIN_METAL);
    }
    w.chamferBox(sx, 1.38, -8.76, 0.12, 0.08, stairLen + 0.3, 0.016, WOOD, TILE.WOOD_SLAT, 0, stairPitch, 0);
    w.chamferBox(sx, 1.43, -8.76, 0.05, 0.02, stairLen + 0.28, 0.004, BRASS, TILE.PLAIN_METAL, 0, stairPitch, 0);
  }
  addOccluderBox(-8.2, 1.1, -8.8, 4.3, 2.2, 5.6);

  // 7. Detailed Two-Tone Vending & Lounge Kiosks + Side Console + Orange Floor Pouf (exact 画面参考.png props!)
  const addDetailedKiosk = (kx, kz, isVending) => {
    const kw = isVending ? 1.56 : 1.24;
    // Twin concrete foundation blocks (exact detail at foot of stairs in 画面参考.png!)
    w.chamferBox(kx - kw * 0.27, 0.68, kz, kw * 0.48, 0.32, 0.96, 0.025, '#9aa2aa', TILE.CONCRETE);
    w.chamferBox(kx + kw * 0.27, 0.68, kz, kw * 0.48, 0.32, 0.96, 0.025, '#9aa2aa', TILE.CONCRETE);
    // Clean off-white upper cabinet + slate-teal lower service bay
    w.chamferBox(kx, 1.94, kz, kw, 2.20, 0.84, 0.04, '#e6eaee', TILE.RHODES_WHITE);
    w.chamferBox(kx, 1.14, kz + 0.04, kw * 0.94, 0.58, 0.82, 0.025, '#3b505d', TILE.TECH_PANEL);
    // Projecting top rain hood with brass trim + side louver panel
    w.slopedPrism(kx, 3.08, kz + 0.06, kw + 0.12, 1.02, kw + 0.04, 0.90, 0.14, 0.02, BRASS, TILE.PLAIN_METAL);
    w.chamferBox(kx + kw * 0.505, 1.68, kz, 0.03, 1.15, 0.48, 0.006, DARK, TILE.VENT_LOUVER);
    // Recessed dispense bin & glowing card reader LED
    w.chamferBox(kx - kw * 0.10, 1.02, kz + 0.44, kw * 0.58, 0.24, 0.08, 0.014, '#1b242a', TILE.HEAVY_ARMOR);
    em.chamferBox(kx + kw * 0.33, 1.72, kz + 0.45, 0.13, 0.22, 0.04, 0.008, '#66f2d5', TILE.PLAIN_METAL);

    if (isVending) {
      // Side auxiliary payment locker + warm orange floor cushion beside kiosk (画面参考.png!)
      w.chamferBox(kx - kw * 0.68, 1.08, kz + 0.06, 0.46, 0.92, 0.72, 0.025, '#7c929e', TILE.TECH_PANEL);
      w.cylinder(kx + kw * 0.74, 0.64, kz + 0.22, 0.28, 0.32, 0.22, 16, '#e07a3c', TILE.SANDBAG);
    }

    const screenTex = makeVendingDisplayTexture(isVending);
    const screenMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: screenTex,
      emissiveMap: screenTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.62,
      roughness: 0.25,
    });
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(kw * 0.68, 1.24), screenMat);
    screenMesh.position.set(kx - kw * 0.08, 2.22, kz + 0.432);
    screenMesh.matrixAutoUpdate = false;
    screenMesh.updateMatrix();
    stage.add(screenMesh);

    addOccluderBox(kx, 1.85, kz, kw + 0.2, 2.5, 1.0);
  };
  addDetailedKiosk(-4.55, -8.92, true);
  addDetailedKiosk(4.65, -9.18, false);

  // 8. Folded Cream Café Patio Umbrella (遮阳伞) + Slatted Park Bench & Cast-Iron Armrests (画面参考.png!)
  const ux = 2.85, uz = -9.35;
  w.cylinder(ux, 0.58, uz, 0.34, 0.38, 0.12, 14, DARK, TILE.PLAIN_METAL);
  w.cylinder(ux, 1.98, uz, 0.042, 0.048, 2.75, 12, BRASS, TILE.PLAIN_METAL);
  w.cylinder(ux, 2.48, uz, 0.09, 0.42, 1.82, 12, '#efe7d6', TILE.SANDBAG);
  w.cylinder(ux, 3.44, uz, 0.05, 0.07, 0.16, 10, BRASS, TILE.PLAIN_METAL);
  addOccluderBox(ux, 2.1, uz, 0.85, 2.8, 0.85);

  // Sculpted slatted wooden bench at (1.15, -8.45) with cast-iron legs & armrests
  for (let i = 0; i < 5; i++) {
    w.chamferBox(1.15, 0.99, -8.62 + i * 0.135, 2.86, 0.085, 0.105, 0.016, WOOD, TILE.WOOD_SLAT);
  }
  for (let i = 0; i < 3; i++) {
    w.chamferBox(1.15, 1.28 + i * 0.175, -8.74, 2.86, 0.115, 0.09, 0.016, WOOD, TILE.WOOD_SLAT);
  }
  for (const lx of [-0.12, 2.42]) {
    w.chamferBox(lx, 0.76, -8.38, 0.11, 0.46, 0.68, 0.018, DARK, TILE.PLAIN_METAL);
    w.chamferBox(lx, 1.16, -8.38, 0.09, 0.07, 0.68, 0.014, DARK, TILE.PLAIN_METAL);
    w.chamferBox(lx, 1.38, -8.70, 0.10, 0.68, 0.10, 0.015, DARK, TILE.PLAIN_METAL);
  }
  addOccluderBox(1.15, 1.1, -8.45, 2.95, 1.2, 0.85);

  // 9. Chamfered Limestone Planters & Glazed Ceramic Pot + Multi-Species Curved Botanical Foliage!
  const foliageSpots = [];
  const addPlanter = (px, pz, low = false) => {
    const base = low ? 0.10 : 0.52;
    const ph = low ? 0.44 : 0.66;
    w.chamferBox(px, base + ph * 0.5, pz, 1.92, ph, 1.04, 0.032, STONE, TILE.ASHLAR);
    for (const side of [-1, 1]) {
      w.chamferBox(px + side * 0.94, base + ph + 0.04, pz, 0.16, 0.11, 1.14, 0.02, CREAM, TILE.CONCRETE);
      w.chamferBox(px, base + ph + 0.04, pz + side * 0.49, 1.76, 0.11, 0.15, 0.02, CREAM, TILE.CONCRETE);
    }
    w.chamferBox(px, base + ph - 0.03, pz, 1.72, 0.04, 0.84, 0.01, '#3b2f28', TILE.CONCRETE);
    foliageSpots.push([px, base + ph - 0.01, pz, low ? 14 : 20, low ? 0.78 : 1.06]);
    addOccluderBox(px, base + ph * 0.5, pz, 2.0, ph + 0.2, 1.15);
  };
  addPlanter(-2.15, -9.2);
  addPlanter(7.95, -9.2);
  addPlanter(-9.1, 6.9, true);
  addPlanter(9.1, 6.9, true);

  // Right-side chamfered ceramic pot
  w.cylinder(9.7, 0.34, -5.8, 0.46, 0.33, 0.66, 16, '#b4b8aa', TILE.RHODES_WHITE);
  w.cylinder(9.7, 0.66, -5.8, 0.49, 0.47, 0.08, 16, CREAM, TILE.PLAIN_METAL);
  w.cylinder(9.7, 0.64, -5.8, 0.42, 0.42, 0.04, 14, '#3b2f28', TILE.CONCRETE);
  foliageSpots.push([9.7, 0.65, -5.8, 12, 0.95]);
  addOccluderBox(9.7, 0.35, -5.8, 0.95, 0.75, 0.95);

  // Weld all static architectural geometry into 1 single PBR draw call + 1 Emissive draw call!
  const archMesh = new THREE.Mesh(w.build(), pbrMat);
  archMesh.castShadow = true;
  archMesh.receiveShadow = true;
  archMesh.renderOrder = -3;
  archMesh.matrixAutoUpdate = false;
  archMesh.updateMatrix();
  stage.add(archMesh);

  if (em.vertCount > 0) {
    const emMesh = new THREE.Mesh(em.build(), glowMat);
    emMesh.matrixAutoUpdate = false;
    emMesh.updateMatrix();
    stage.add(emMesh);
  }

  // Curved 8-triangle botanical leaves instanced in 2 crisp batches
  const leafGeo = new THREE.BufferGeometry();
  leafGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, -0.22, 0.35, 0.04, 0, 0.35, 0.13,
    0, 0, 0, 0, 0.35, 0.13, 0.22, 0.35, 0.04,
    -0.22, 0.35, 0.04, -0.16, 0.73, 0.14, 0, 0.73, 0.23,
    -0.22, 0.35, 0.04, 0, 0.73, 0.23, 0, 0.35, 0.13,
    0, 0.35, 0.13, 0, 0.73, 0.23, 0.16, 0.73, 0.14,
    0, 0.35, 0.13, 0.16, 0.73, 0.14, 0.22, 0.35, 0.04,
    -0.16, 0.73, 0.14, 0, 1, 0.36, 0, 0.73, 0.23,
    0, 0.73, 0.23, 0, 1, 0.36, 0.16, 0.73, 0.14,
  ], 3));
  leafGeo.computeVertexNormals();

  const greenMat = new THREE.MeshStandardMaterial({ color: '#3c5a37', roughness: 0.76, side: THREE.DoubleSide });
  const leafLightMat = new THREE.MeshStandardMaterial({ color: '#73854d', roughness: 0.76, side: THREE.DoubleSide });
  const matsDark = [], matsLight = [];
  const dummy = new THREE.Object3D();
  for (const [fx, fy, fz, count, scale] of foliageSpots) {
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996, r = (0.09 + (i % 4) * 0.12) * scale;
      dummy.position.set(fx + Math.cos(a) * r, fy, fz + Math.sin(a) * r * 0.65);
      dummy.rotation.set(Math.sin(a) * 0.38, a, Math.cos(a) * 0.38);
      dummy.scale.set((0.56 + (i % 3) * 0.14) * scale, (0.58 + (i % 5) * 0.14) * scale, 0.72 * scale);
      dummy.updateMatrix();
      (i % 3 ? matsDark : matsLight).push(dummy.matrix.clone());
    }
  }
  for (const [mat, list] of [[greenMat, matsDark], [leafLightMat, matsLight]]) {
    if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(leafGeo, mat, list.length);
    list.forEach((m, idx) => mesh.setMatrixAt(idx, m));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    stage.add(mesh);
  }

  stage.userData.occluders = [archMesh];
  const aabbs = new Float32Array(aabbBoxes);
  stage.userData.segmentOccluded = (origin, target) => {
    const ox = origin.x, oy = origin.y, oz = origin.z;
    const dx = target.x - ox, dy = target.y - oy, dz = target.z - oz;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
    for (let i = 0; i < aabbs.length; i += 6) {
      let t0x = (aabbs[i] - ox) * ix, t1x = (aabbs[i + 3] - ox) * ix;
      if (t0x > t1x) [t0x, t1x] = [t1x, t0x];
      let t0y = (aabbs[i + 1] - oy) * iy, t1y = (aabbs[i + 4] - oy) * iy;
      if (t0y > t1y) [t0y, t1y] = [t1y, t0y];
      let t0z = (aabbs[i + 2] - oz) * iz, t1z = (aabbs[i + 5] - oz) * iz;
      if (t0z > t1z) [t0z, t1z] = [t1z, t0z];
      const near = Math.max(t0x, t0y, t0z), far = Math.min(t1x, t1y, t1z);
      if (near <= far && far >= 0 && near <= 1) return true;
    }
    return false;
  };

  stage.matrixAutoUpdate = false;
  stage.updateMatrixWorld(true);
  return stage;
}
