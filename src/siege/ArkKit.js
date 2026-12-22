import * as THREE from 'three';

// ============================================================================
// ARK-KIT: FIRST-PRINCIPLES HIGH-PRECISION 3D GEOMETRY WELDER & PBR TRIM ATLAS
// Built specifically for authentic Arknights industrial brutalist architecture:
// - True metric 12-edge chamfered & sloped armor prisms (ZERO stretched bevels!)
// - Synchronized 1024x1024 Albedo + Sobel Tangent Normal + Roughness Trim-Sheet
// - Vertex-colored static geometry welding: 80-160 parts/building in 1-2 draw calls
// - Iconic Arknights 3D holographic wireframe Blue Box (蓝门) & Red Box (红门)
// ============================================================================

export const TILE = {
  RHODES_WHITE: 0,
  HEAVY_ARMOR: 1,
  STEEL_DECK: 2,
  VENT_LOUVER: 3,
  CORRUGATED: 4,
  CONCRETE: 5,
  HAZARD: 6,
  ASHLAR: 7,
  TACTICAL_PAD: 8,
  ORIGINIUM: 9,
  TAR_GRATE: 10,
  WOOD_SLAT: 11,
  TECH_PANEL: 12,
  SANDBAG: 13,
  ROOF_SLATE: 14,
  PLAIN_METAL: 15,
};

function hash2(x, y, s = 0) {
  let n = Math.imul(x + s * 101, 374761393) ^ Math.imul(y + 31, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Convert a grayscale canvas heightmap into a crisp Sobel tangent-space Normal Map
// and synchronized Roughness Map (with flipY = true to match CanvasTexture exactly!).
export function buildNormalAndRoughnessFromCanvas(heightCanvas, roughCanvas, strength = 2.6, repeatX = 1, repeatY = 1) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hData = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const rData = roughCanvas.getContext('2d').getImageData(0, 0, w, h).data;

  const heightBuf = new Float32Array(w * h);
  const roughBytes = new Uint8Array(w * h * 4);
  for (let i = 0, p = 0; i < heightBuf.length; i++, p += 4) {
    heightBuf[i] = hData[p] / 255;
    const rv = rData[p];
    roughBytes[p] = rv;
    roughBytes[p + 1] = rv;
    roughBytes[p + 2] = rv;
    roughBytes[p + 3] = 255;
  }

  const normBytes = new Uint8Array(w * h * 4);
  const sampleH = (x, y) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return heightBuf[cy * w + cx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1), tc = sampleH(x, y - 1), tr = sampleH(x + 1, y - 1);
      const ml = sampleH(x - 1, y), mr = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1), bc = sampleH(x, y + 1), br = sampleH(x + 1, y + 1);

      const dX = ((tr + 2 * mr + br) - (tl + 2 * ml + bl)) * strength;
      // Canvas Y points downward whereas WebGL V points upward under flipY=true:
      const dY = ((tl + 2 * tc + tr) - (bl + 2 * bc + br)) * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(dX, dY, nz);
      const nx = -dX * invLen;
      const ny = -dY * invLen;
      const nzz = nz * invLen;

      const idx = (y * w + x) * 4;
      normBytes[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normBytes[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normBytes[idx + 2] = Math.round((nzz * 0.5 + 0.5) * 255);
      normBytes[idx + 3] = 255;
    }
  }

  const wrap = (repeatX > 1 || repeatY > 1) ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  const normalTex = new THREE.DataTexture(normBytes, w, h, THREE.RGBAFormat);
  normalTex.colorSpace = THREE.NoColorSpace;
  normalTex.flipY = true;
  normalTex.wrapS = normalTex.wrapT = wrap;
  normalTex.repeat.set(repeatX, repeatY);
  normalTex.generateMipmaps = true;
  normalTex.minFilter = THREE.LinearMipmapLinearFilter;
  normalTex.magFilter = THREE.LinearFilter;
  normalTex.anisotropy = 4;
  normalTex.needsUpdate = true;

  const roughTex = new THREE.DataTexture(roughBytes, w, h, THREE.RGBAFormat);
  roughTex.colorSpace = THREE.NoColorSpace;
  roughTex.flipY = true;
  roughTex.wrapS = roughTex.wrapT = wrap;
  roughTex.repeat.set(repeatX, repeatY);
  roughTex.generateMipmaps = true;
  roughTex.minFilter = THREE.LinearMipmapLinearFilter;
  roughTex.magFilter = THREE.LinearFilter;
  roughTex.anisotropy = 4;
  roughTex.needsUpdate = true;

  return { normalTex, roughTex };
}

// ============================================================================
// 1024x1024 SYNCHRONIZED PBR INDUSTRIAL TRIM-SHEET ATLAS (16 256x256 TILES)
// Neutral grayscale/subtle-tinted albedo so vertexColors control exact faction
// and biome hues while retaining razor-sharp rivets, seams, louvers & bolts!
// ============================================================================
export function createArkPbrAtlas(damaged = false) {
  const S = 1024;
  const T = 256;
  const colC = document.createElement('canvas');
  const hgtC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = hgtC.width = rghC.width = S;
  colC.height = hgtC.height = rghC.height = S;

  const cCtx = colC.getContext('2d');
  const hCtx = hgtC.getContext('2d');
  const rCtx = rghC.getContext('2d');

  const gray = v => {
    const c = Math.max(0, Math.min(255, Math.round(v)));
    return `rgb(${c},${c},${c})`;
  };

  const withTile = (tileId, fn) => {
    const ox = (tileId % 4) * T;
    const oy = Math.floor(tileId / 4) * T;
    for (const ctx of [cCtx, hCtx, rCtx]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, T, T);
      ctx.clip();
      ctx.translate(ox, oy);
    }
    fn(cCtx, hCtx, rCtx, T);

    // Subtle micro-grain across every tile so no surface ever looks flat plastic
    for (let i = 0; i < 420; i++) {
      const gx = Math.floor(hash2(i, tileId + 3, 11) * T);
      const gy = Math.floor(hash2(i, tileId + 17, 19) * T);
      const hi = hash2(i, tileId + 5, 29) > 0.5;
      cCtx.fillStyle = hi ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
      cCtx.fillRect(gx, gy, 2, 2);
      hCtx.fillStyle = hi ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)';
      hCtx.fillRect(gx, gy, 2, 2);
    }

    if (damaged) {
      // Scorch blast marks & structural stress cracks on battle-damaged structures!
      const g = cCtx.createRadialGradient(T * 0.52, T * 0.48, 8, T * 0.52, T * 0.48, T * 0.46);
      g.addColorStop(0, 'rgba(24,18,16,0.58)');
      g.addColorStop(0.6, 'rgba(42,28,22,0.28)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      cCtx.fillStyle = g;
      cCtx.fillRect(0, 0, T, T);
      rCtx.fillStyle = 'rgba(245,245,245,0.45)';
      rCtx.fillRect(0, 0, T, T);

      for (const [sx, sy] of [[38, 44], [148, 92], [86, 178]]) {
        cCtx.strokeStyle = 'rgba(18,16,18,0.78)';
        hCtx.strokeStyle = gray(22);
        cCtx.lineWidth = 3.2;
        hCtx.lineWidth = 4.2;
        for (const ctx of [cCtx, hCtx]) {
          ctx.beginPath();
          let px = sx, py = sy;
          ctx.moveTo(px, py);
          for (let k = 0; k < 5; k++) {
            px += (hash2(sx + k, tileId + 1, 43) - 0.45) * 52;
            py += (hash2(sy + k, tileId + 7, 43) - 0.38) * 46;
            ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      }
    }

    for (const ctx of [cCtx, hCtx, rCtx]) ctx.restore();
  };

  const drawBolt = (x, y, rad = 4.5) => {
    cCtx.fillStyle = gray(145);
    cCtx.beginPath(); cCtx.arc(x, y, rad + 1.4, 0, Math.PI * 2); cCtx.fill();
    cCtx.fillStyle = gray(228);
    cCtx.beginPath(); cCtx.arc(x, y, rad, 0, Math.PI * 2); cCtx.fill();

    hCtx.fillStyle = gray(75);
    hCtx.beginPath(); hCtx.arc(x, y, rad + 1.5, 0, Math.PI * 2); hCtx.fill();
    hCtx.fillStyle = gray(235);
    hCtx.beginPath(); hCtx.arc(x, y, rad, 0, Math.PI * 2); hCtx.fill();

    rCtx.fillStyle = gray(78);
    rCtx.beginPath(); rCtx.arc(x, y, rad, 0, Math.PI * 2); rCtx.fill();
  };

  const drawSeamRect = (x, y, w, h, lw = 3) => {
    cCtx.strokeStyle = 'rgba(22,26,32,0.52)';
    cCtx.lineWidth = lw;
    cCtx.strokeRect(x, y, w, h);
    cCtx.strokeStyle = 'rgba(255,255,255,0.22)';
    cCtx.lineWidth = 1.4;
    cCtx.strokeRect(x + lw * 0.6, y + lw * 0.6, w - lw * 1.2, h - lw * 1.2);

    hCtx.strokeStyle = gray(48);
    hCtx.lineWidth = lw + 1.2;
    hCtx.strokeRect(x, y, w, h);
    hCtx.strokeStyle = gray(212);
    hCtx.lineWidth = 1.5;
    hCtx.strokeRect(x + lw, y + lw, w - lw * 2, h - lw * 2);

    rCtx.strokeStyle = gray(230);
    rCtx.lineWidth = lw;
    rCtx.strokeRect(x, y, w, h);
  };

  // 0. RHODES_WHITE: Clean modular composite armor panel
  withTile(TILE.RHODES_WHITE, (c, h, r, s) => {
    c.fillStyle = gray(236); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(168); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(118); r.fillRect(0, 0, s, s);
    // Subtle satin brushed streaks
    for (let y = 0; y < s; y += 3) {
      c.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)';
      c.fillRect(0, y, s, 1.5);
    }
    drawSeamRect(10, 10, s - 20, s - 20, 3);
    drawSeamRect(18, 132, s - 36, s - 150, 2);
    for (const [bx, by] of [[24, 24], [s - 24, 24], [24, s - 24], [s - 24, s - 24], [24, 118], [s - 24, 118]]) {
      drawBolt(bx, by, 4);
    }
  });

  // 1. HEAVY_ARMOR: Brutalist structural bulkhead plate with access hatch & heavy rivets
  withTile(TILE.HEAVY_ARMOR, (c, h, r, s) => {
    c.fillStyle = gray(212); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(155); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(132); r.fillRect(0, 0, s, s);
    drawSeamRect(8, 8, s - 16, s - 16, 4);
    // Recessed central inspection hatch
    c.fillStyle = gray(192); c.fillRect(42, 42, s - 84, s - 84);
    h.fillStyle = gray(126); h.fillRect(42, 42, s - 84, s - 84);
    drawSeamRect(42, 42, s - 84, s - 84, 3);
    // Heavy latch bar
    c.fillStyle = gray(236); c.fillRect(102, 116, 52, 24);
    h.fillStyle = gray(224); h.fillRect(102, 116, 52, 24);
    r.fillStyle = gray(76); r.fillRect(102, 116, 52, 24);
    for (let i = 24; i <= s - 24; i += 41) {
      drawBolt(i, 22, 3.6);
      drawBolt(i, s - 22, 3.6);
    }
  });

  // 2. STEEL_DECK: High-ground diamond treadplate & perforated catwalk grating
  withTile(TILE.STEEL_DECK, (c, h, r, s) => {
    c.fillStyle = gray(206); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(142); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(128); r.fillRect(0, 0, s, s);
    drawSeamRect(6, 6, s - 12, s - 12, 3.5);
    const step = 28;
    for (let y = 20; y < s - 16; y += step) {
      for (let x = 20; x < s - 16; x += step) {
        const ang = ((x + y) / step) % 2 ? 0.785 : -0.785;
        for (const [ctx, col, rw] of [[c, gray(242), 1], [h, gray(228), 1], [r, gray(72), 1]]) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(ang);
          ctx.fillStyle = col;
          ctx.fillRect(-7, -2.4, 14, 4.8);
          ctx.restore();
          void rw;
        }
      }
    }
  });

  // 3. VENT_LOUVER: Deep angled industrial cooling louver slats
  withTile(TILE.VENT_LOUVER, (c, h, r, s) => {
    c.fillStyle = gray(185); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(140); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(136); r.fillRect(0, 0, s, s);
    drawSeamRect(10, 10, s - 20, s - 20, 4);
    for (let y = 26; y < s - 28; y += 22) {
      const cg = c.createLinearGradient(0, y, 0, y + 17);
      cg.addColorStop(0, gray(232));
      cg.addColorStop(0.55, gray(150));
      cg.addColorStop(1, gray(48));
      c.fillStyle = cg;
      c.fillRect(22, y, s - 44, 17);

      const hg = h.createLinearGradient(0, y, 0, y + 17);
      hg.addColorStop(0, gray(238));
      hg.addColorStop(0.7, gray(115));
      hg.addColorStop(1, gray(28));
      h.fillStyle = hg;
      h.fillRect(22, y, s - 44, 17);

      r.fillStyle = gray(195);
      r.fillRect(22, y + 11, s - 44, 6);
    }
  });

  // 4. CORRUGATED: RIIC shipping/base container trapezoidal steel ribs
  withTile(TILE.CORRUGATED, (c, h, r, s) => {
    c.fillStyle = gray(224); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(150); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(122); r.fillRect(0, 0, s, s);
    const ribW = 32;
    for (let x = 0; x < s; x += ribW) {
      const cg = c.createLinearGradient(x, 0, x + ribW, 0);
      cg.addColorStop(0, gray(172));
      cg.addColorStop(0.22, gray(245));
      cg.addColorStop(0.58, gray(236));
      cg.addColorStop(0.78, gray(156));
      cg.addColorStop(1, gray(172));
      c.fillStyle = cg;
      c.fillRect(x, 12, ribW, s - 24);

      const hg = h.createLinearGradient(x, 0, x + ribW, 0);
      hg.addColorStop(0, gray(88));
      hg.addColorStop(0.22, gray(228));
      hg.addColorStop(0.62, gray(228));
      hg.addColorStop(0.82, gray(88));
      hg.addColorStop(1, gray(88));
      h.fillStyle = hg;
      h.fillRect(x, 12, ribW, s - 24);
    }
    drawSeamRect(6, 6, s - 12, s - 12, 4);
  });

  // 5. CONCRETE: Precast architectural concrete / weathered Ursus stone slab
  withTile(TILE.CONCRETE, (c, h, r, s) => {
    c.fillStyle = gray(218); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(156); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(212); r.fillRect(0, 0, s, s);
    drawSeamRect(7, 7, s - 14, s - 14, 3.5);
    // Formwork tie-rod dimples (iconic brutalist concrete detail!)
    for (const [tx, ty] of [[44, 44], [s - 44, 44], [44, s - 44], [s - 44, s - 44]]) {
      c.fillStyle = 'rgba(30,32,38,0.34)';
      c.beginPath(); c.arc(tx, ty, 6.5, 0, Math.PI * 2); c.fill();
      h.fillStyle = gray(64);
      h.beginPath(); h.arc(tx, ty, 6.5, 0, Math.PI * 2); h.fill();
    }
    // Fine mineral pitting & subtle stress crack
    for (let i = 0; i < 650; i++) {
      const px = Math.floor(hash2(i, 9, 61) * s), py = Math.floor(hash2(i, 14, 61) * s);
      const dark = hash2(i, 21, 61) > 0.45;
      c.fillStyle = dark ? 'rgba(20,22,26,0.08)' : 'rgba(255,255,255,0.07)';
      c.fillRect(px, py, 2.2, 2.2);
      h.fillStyle = dark ? gray(122) : gray(178);
      h.fillRect(px, py, 2.2, 2.2);
    }
  });

  // 6. HAZARD: 45-degree diagonal industrial caution stripes in bolted frame
  withTile(TILE.HAZARD, (c, h, r, s) => {
    c.fillStyle = gray(242); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(168); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(115); r.fillRect(0, 0, s, s);
    c.fillStyle = gray(46);
    for (let d = -s; d < s * 2; d += 48) {
      c.beginPath();
      c.moveTo(d, 0); c.lineTo(d + 24, 0);
      c.lineTo(d + 24 - s, s); c.lineTo(d - s, s);
      c.closePath();
      c.fill();
    }
    drawSeamRect(8, 8, s - 16, s - 16, 5);
    for (const [bx, by] of [[20, 20], [s - 20, 20], [20, s - 20], [s - 20, s - 20]]) drawBolt(bx, by, 4);
  });

  // 7. ASHLAR: Dressed stone masonry courses with deep chiselled mortar joints
  withTile(TILE.ASHLAR, (c, h, r, s) => {
    c.fillStyle = gray(216); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(166); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(202); r.fillRect(0, 0, s, s);
    const rows = 4, rh = s / rows;
    for (let row = 0; row < rows; row++) {
      const y = row * rh;
      const off = (row % 2) * (s * 0.25);
      for (let col = -1; col < 3; col++) {
        const x = off + col * (s * 0.5);
        const shade = 204 + Math.floor(hash2(col + 3, row + 5, 71) * 28);
        c.fillStyle = gray(shade);
        c.fillRect(x + 3, y + 3, s * 0.5 - 6, rh - 6);
        h.fillStyle = gray(182);
        h.fillRect(x + 4, y + 4, s * 0.5 - 8, rh - 8);
        h.strokeStyle = gray(46);
        h.lineWidth = 5;
        h.strokeRect(x + 1, y + 1, s * 0.5 - 2, rh - 2);
        c.strokeStyle = 'rgba(26,24,24,0.48)';
        c.lineWidth = 3.5;
        c.strokeRect(x + 1.5, y + 1.5, s * 0.5 - 3, rh - 3);
      }
    }
  });

  // 8. TACTICAL_PAD: Authentic Arknights [T] High-Ground / Tactical Deployment Socket!
  withTile(TILE.TACTICAL_PAD, (c, h, r, s) => {
    c.fillStyle = gray(214); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(162); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(138); r.fillRect(0, 0, s, s);
    drawSeamRect(10, 10, s - 20, s - 20, 4);
    // Dashed industrial caution frame inside rim (just like 6-16 & JT8-3 [T] tiles!)
    c.strokeStyle = 'rgba(35,38,44,0.62)';
    c.lineWidth = 8;
    c.setLineDash([18, 12]);
    c.strokeRect(26, 26, s - 52, s - 52);
    c.setLineDash([]);
    // Recessed central plate
    c.fillStyle = gray(192); c.fillRect(38, 38, s - 76, s - 76);
    h.fillStyle = gray(122); h.fillRect(38, 38, s - 76, s - 76);
    drawSeamRect(38, 38, s - 76, s - 76, 3);
    // Bold recessed Arknights [T] deployment emblem
    c.fillStyle = gray(96);
    h.fillStyle = gray(74);
    r.fillStyle = gray(188);
    for (const ctx of [c, h, r]) {
      ctx.fillRect(78, 76, 100, 24);
      ctx.fillRect(116, 98, 24, 84);
    }
    for (const [bx, by] of [[22, 22], [s - 22, 22], [22, s - 22], [s - 22, s - 22]]) drawBolt(bx, by, 4.2);
  });

  // 9. ORIGINIUM: Sharp crystalline Originium cleavage facets & glossy obsidian sheen
  withTile(TILE.ORIGINIUM, (c, h, r, s) => {
    c.fillStyle = gray(210); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(140); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(46); r.fillRect(0, 0, s, s); // Glossy crystalline surface!
    for (let i = 0; i < 18; i++) {
      const x0 = hash2(i, 1, 83) * s, y0 = hash2(i, 2, 83) * s;
      const shade = 165 + Math.floor(hash2(i, 3, 83) * 85);
      const hShade = 80 + Math.floor(hash2(i, 4, 83) * 165);
      for (const [ctx, col] of [[c, gray(shade)], [h, gray(hShade)]]) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + (hash2(i, 5, 83) - 0.3) * 140, y0 + (hash2(i, 6, 83) - 0.5) * 140);
        ctx.lineTo(x0 + (hash2(i, 7, 83) - 0.5) * 140, y0 + (hash2(i, 8, 83) - 0.2) * 140);
        ctx.closePath();
        ctx.fill();
      }
    }
  });

  // 10. TAR_GRATE: Heavy slotted steel thermal grate over dark Originium tar basin
  withTile(TILE.TAR_GRATE, (c, h, r, s) => {
    c.fillStyle = gray(52); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(38); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(42); r.fillRect(0, 0, s, s); // Glossy liquid pitch inside slots!
    // Raised heavy steel grate bars
    c.fillStyle = gray(196);
    h.fillStyle = gray(225);
    r.fillStyle = gray(115);
    for (const ctx of [c, h, r]) {
      ctx.fillRect(0, 0, s, 24);
      ctx.fillRect(0, s - 24, s, 24);
      ctx.fillRect(0, 0, 24, s);
      ctx.fillRect(s - 24, 0, 24, s);
      ctx.fillRect(0, s * 0.5 - 9, s, 18);
      for (let x = 44; x <= s - 56; x += 34) {
        ctx.fillRect(x, 22, 14, s - 44);
      }
    }
    drawSeamRect(8, 8, s - 16, s - 16, 3);
    for (const [bx, by] of [[16, 16], [s - 16, 16], [16, s - 16], [s - 16, s - 16]]) drawBolt(bx, by, 3.8);
  });

  // 11. WOOD_SLAT: Architectural joinery & slatted timber decking
  withTile(TILE.WOOD_SLAT, (c, h, r, s) => {
    c.fillStyle = gray(222); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(172); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(165); r.fillRect(0, 0, s, s);
    const planks = 6, ph = s / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      c.fillStyle = gray(208 + (i % 3) * 12);
      c.fillRect(0, y + 2, s, ph - 4);
      c.fillStyle = 'rgba(24,18,14,0.52)';
      c.fillRect(0, y, s, 3);
      h.fillStyle = gray(46);
      h.fillRect(0, y, s, 4);
      // Woodgrain fibers
      for (let g = 0; g < 16; g++) {
        const gy = y + 5 + hash2(i, g, 91) * (ph - 10);
        c.fillStyle = 'rgba(30,20,12,0.09)';
        c.fillRect(0, gy, s, 1.4);
      }
    }
  });

  // 12. TECH_PANEL: Precision PRTS electronics housing & recessed conduits
  withTile(TILE.TECH_PANEL, (c, h, r, s) => {
    c.fillStyle = gray(220); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(160); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(104); r.fillRect(0, 0, s, s);
    drawSeamRect(10, 10, s - 20, s - 20, 3.5);
    drawSeamRect(24, 24, 118, 96, 2.5);
    drawSeamRect(154, 24, 78, 96, 2.5);
    drawSeamRect(24, 134, s - 48, 98, 2.5);
    // Micro heatsink fins inside bottom bay
    for (let x = 36; x < s - 36; x += 14) {
      c.fillStyle = gray(140); c.fillRect(x, 148, 7, 70);
      h.fillStyle = gray(82); h.fillRect(x, 148, 7, 70);
    }
    for (const [bx, by] of [[18, 18], [s - 18, 18], [18, s - 18], [s - 18, s - 18]]) drawBolt(bx, by, 3.6);
  });

  // 13. SANDBAG: Heavy military sandbag courses & stitched canvas weave
  withTile(TILE.SANDBAG, (c, h, r, s) => {
    c.fillStyle = gray(215); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(148); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(226); r.fillRect(0, 0, s, s);
    const rows = 5, rh = s / rows;
    for (let row = 0; row < rows; row++) {
      const y = row * rh;
      const off = (row % 2) * 64;
      for (let col = -1; col < 3; col++) {
        const x = off + col * 128;
        const cg = c.createRadialGradient(x + 64, y + rh * 0.42, 6, x + 64, y + rh * 0.5, 68);
        cg.addColorStop(0, gray(242));
        cg.addColorStop(0.75, gray(196));
        cg.addColorStop(1, gray(122));
        c.fillStyle = cg;
        c.fillRect(x + 3, y + 3, 122, rh - 6);

        const hg = h.createRadialGradient(x + 64, y + rh * 0.45, 6, x + 64, y + rh * 0.5, 68);
        hg.addColorStop(0, gray(232));
        hg.addColorStop(0.78, gray(158));
        hg.addColorStop(1, gray(48));
        h.fillStyle = hg;
        h.fillRect(x + 2, y + 2, 124, rh - 4);
      }
    }
  });

  // 14. ROOF_SLATE: Architectural standing-seam roof / glazed oriental roof tiles
  withTile(TILE.ROOF_SLATE, (c, h, r, s) => {
    c.fillStyle = gray(218); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(154); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(132); r.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 32) {
      c.fillStyle = gray(246); c.fillRect(x + 12, 0, 8, s);
      c.fillStyle = gray(148); c.fillRect(x + 20, 0, 4, s);
      h.fillStyle = gray(232); h.fillRect(x + 11, 0, 10, s);
    }
    for (let y = 0; y < s; y += 64) {
      c.fillStyle = 'rgba(20,22,26,0.28)'; c.fillRect(0, y, s, 4);
      h.fillStyle = gray(72); h.fillRect(0, y, s, 5);
    }
  });

  // 15. PLAIN_METAL: Smooth anodized brushed metal for barrels, struts, rails & pipes
  withTile(TILE.PLAIN_METAL, (c, h, r, s) => {
    c.fillStyle = gray(238); c.fillRect(0, 0, s, s);
    h.fillStyle = gray(168); h.fillRect(0, 0, s, s);
    r.fillStyle = gray(86); r.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 2) {
      c.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.035)';
      c.fillRect(0, y, s, 1);
    }
  });

  const albedoTex = new THREE.CanvasTexture(colC);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.anisotropy = 4;
  albedoTex.needsUpdate = true;

  const { normalTex, roughTex } = buildNormalAndRoughnessFromCanvas(hgtC, rghC, 2.45, 1, 1);
  return {
    albedoTex,
    normalTex,
    roughTex,
    dispose() {
      albedoTex.dispose();
      normalTex.dispose();
      roughTex.dispose();
    },
  };
}

export function tileUvBounds(tileId) {
  const pad = 7 / 1024;
  const col = tileId % 4;
  const row = Math.floor(tileId / 4);
  const u0 = col * 0.25 + pad;
  const u1 = (col + 1) * 0.25 - pad;
  // Canvas row 0 is at the TOP of the image => WebGL V in [0.75..1.0] under flipY=true!
  const v1 = 1.0 - row * 0.25 - pad;
  const v0 = 1.0 - (row + 1) * 0.25 + pad;
  return [u0, v0, u1, v1];
}

// ============================================================================
// GEO-WELDER: PRECISION HARD-SURFACE ARCHITECTURAL GEOMETRY BUILDER
// Welds dozens/hundreds of metric-chamfered parts into 1 single BufferGeometry!
// ============================================================================
const _tmpCol = new THREE.Color();
const _tmpEuler = new THREE.Euler();
const _tmpQuat = new THREE.Quaternion();
const _tmpMat4 = new THREE.Matrix4();
const _tmpMat3 = new THREE.Matrix3();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _nA = new THREE.Vector3();

export class GeoWelder {
  constructor() {
    this.pos = [];
    this.norm = [];
    this.uv = [];
    this.col = [];
    this.idx = [];
    this.vertCount = 0;
  }

  _setColor(hexOrStr, shade = 1.0) {
    _tmpCol.set(hexOrStr);
    this._cr = Math.min(1, _tmpCol.r * shade);
    this._cg = Math.min(1, _tmpCol.g * shade);
    this._cb = Math.min(1, _tmpCol.b * shade);
  }

  _compose(x, y, z, rx = 0, ry = 0, rz = 0) {
    if (rx || ry || rz) {
      _tmpEuler.set(rx, ry, rz, 'YXZ');
      _tmpQuat.setFromEuler(_tmpEuler);
    } else {
      _tmpQuat.identity();
    }
    _tmpMat4.compose(_vA.set(x, y, z), _tmpQuat, _vB.set(1, 1, 1));
    _tmpMat3.getNormalMatrix(_tmpMat4);
  }

  _pushQuad(p0, p1, p2, p3, u0, v0, u1, v1) {
    // Outward normal from (p1 - p0) x (p3 - p0)
    _vA.subVectors(p1, p0);
    _vB.subVectors(p3, p0);
    _nA.crossVectors(_vA, _vB);
    const len = _nA.length();
    if (len < 1e-8) return;
    _nA.multiplyScalar(1 / len);

    const base = this.vertCount;
    this.pos.push(
      p0.x, p0.y, p0.z,
      p1.x, p1.y, p1.z,
      p2.x, p2.y, p2.z,
      p3.x, p3.y, p3.z,
    );
    for (let i = 0; i < 4; i++) {
      this.norm.push(_nA.x, _nA.y, _nA.z);
      this.col.push(this._cr, this._cg, this._cb);
    }
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.vertCount += 4;
  }

  _pushTri(p0, p1, p2, u0, v0, u1, v1, u2, v2) {
    _vA.subVectors(p1, p0);
    _vB.subVectors(p2, p0);
    _nA.crossVectors(_vA, _vB);
    const len = _nA.length();
    if (len < 1e-8) return;
    _nA.multiplyScalar(1 / len);

    const base = this.vertCount;
    this.pos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    for (let i = 0; i < 3; i++) {
      this.norm.push(_nA.x, _nA.y, _nA.z);
      this.col.push(this._cr, this._cg, this._cb);
    }
    this.uv.push(u0, v0, u1, v1, u2, v2);
    this.idx.push(base, base + 1, base + 2);
    this.vertCount += 3;
  }

  // Analytical 12-edge metric chamfered & sloped armor prism!
  // Centered at (x, y, z): spans [-h/2 .. +h/2] along local Y before rotation.
  slopedPrism(x, y, z, wBot, dBot, wTop, dTop, h, chamfer = 0.035, color = '#cfd6e0', tile = TILE.RHODES_WHITE, ry = 0, rx = 0, rz = 0, topTile = tile) {
    this._setColor(color);
    this._compose(x, y, z, rx, ry, rz);

    const c = Math.max(0.004, Math.min(chamfer, wBot * 0.24, dBot * 0.24, wTop * 0.24, dTop * 0.24, h * 0.28));
    const hy = h * 0.5;
    const makeRing = (yy, wx, dz, inset) => {
      const hx = Math.max(0.006, wx * 0.5 - inset);
      const hz = Math.max(0.006, dz * 0.5 - inset);
      const cc = Math.min(c, hx * 0.48, hz * 0.48);
      const raw = [
        [-hx + cc, yy, hz],
        [hx - cc, yy, hz],
        [hx, yy, hz - cc],
        [hx, yy, -hz + cc],
        [hx - cc, yy, -hz],
        [-hx + cc, yy, -hz],
        [-hx, yy, -hz + cc],
        [-hx, yy, hz - cc],
      ];
      return raw.map(([px, py, pz]) => new THREE.Vector3(px, py, pz).applyMatrix4(_tmpMat4));
    };

    const t0 = c / Math.max(0.02, h);
    const w0 = wBot + (wTop - wBot) * t0;
    const d0 = dBot + (dTop - dBot) * t0;
    const w1 = wBot + (wTop - wBot) * (1 - t0);
    const d1 = dBot + (dTop - dBot) * (1 - t0);

    const rings = [
      makeRing(-hy, wBot, dBot, c * 0.82),
      makeRing(-hy + c, w0, d0, 0),
      makeRing(hy - c, w1, d1, 0),
      makeRing(hy, wTop, dTop, c * 0.82),
    ];

    const [u0, v0, u1, v1] = tileUvBounds(tile);
    const vB1 = v0 + (v1 - v0) * 0.08;
    const vB2 = v0 + (v1 - v0) * 0.92;
    const bandVs = [[v0, vB1], [vB1, vB2], [vB2, v1]];

    for (let b = 0; b < 3; b++) {
      // Slight subtle ambient-occlusion darkening on bottom chamfer & highlight on top chamfer!
      this._setColor(color, b === 0 ? 0.86 : b === 2 ? 1.05 : 1.0);
      const rA = rings[b];
      const rB = rings[b + 1];
      const [va, vb] = bandVs[b];
      for (let i = 0; i < 8; i++) {
        const ni = (i + 1) & 7;
        // Main cardinal faces (0, 2, 4, 6) get full tile width; corner bevel strips get edge slice
        const isCorner = (i & 1) === 1;
        const ua = isCorner ? u0 : u0;
        const ub = isCorner ? u0 + (u1 - u0) * 0.14 : u1;
        this._pushQuad(rA[i], rA[ni], rB[ni], rB[i], ua, va, ub, vb);
      }
    }

    // Top octagon cap
    const [tu0, tv0, tu1, tv1] = tileUvBounds(topTile);
    this._setColor(color, 1.04);
    const top = rings[3];
    const topHx = Math.max(0.01, wTop * 0.5);
    const topHz = Math.max(0.01, dTop * 0.5);
    const topRaw = [
      [-topHx + c, topHz], [topHx - c, topHz], [topHx, topHz - c], [topHx, -topHz + c],
      [topHx - c, -topHz], [-topHx + c, -topHz], [-topHx, -topHz + c], [-topHx, topHz - c],
    ];
    const mapTopUV = idx => [
      tu0 + ((topRaw[idx][0] / (topHx * 2)) + 0.5) * (tu1 - tu0),
      tv0 + (0.5 - (topRaw[idx][1] / (topHz * 2))) * (tv1 - tv0),
    ];
    const [cu0, cv0] = mapTopUV(0);
    for (let i = 1; i < 7; i++) {
      const [uA, vA2] = mapTopUV(i);
      const [uB, vB3] = mapTopUV(i + 1);
      this._pushTri(top[0], top[i], top[i + 1], cu0, cv0, uA, vA2, uB, vB3);
    }

    // Bottom octagon cap (for elevated overhangs / cantilevers)
    this._setColor(color, 0.72);
    const bot = rings[0];
    for (let i = 1; i < 7; i++) {
      this._pushTri(bot[0], bot[i + 1], bot[i], u0, v0, u1, v0, u1, v1);
    }
    return this;
  }

  chamferBox(x, y, z, w, h, d, chamfer = 0.032, color = '#cfd6e0', tile = TILE.RHODES_WHITE, ry = 0, rx = 0, rz = 0, topTile = tile) {
    return this.slopedPrism(x, y, z, w, d, w, d, h, chamfer, color, tile, ry, rx, rz, topTile);
  }

  // Smooth radial-normal cylinder / tapered cone / octagonal shaft with end caps
  cylinder(x, y, z, rTop, rBot, h, segs = 16, color = '#8b95a5', tile = TILE.PLAIN_METAL, rx = 0, ry = 0, rz = 0, smooth = true) {
    this._setColor(color);
    this._compose(x, y, z, rx, ry, rz);
    const [u0, v0, u1, v1] = tileUvBounds(tile);
    const hy = h * 0.5;

    if (!smooth || segs <= 8) {
      // Crisp faceted polygonal prism (for hex bolts, octagonal towers, Originium crystals!)
      const botPts = [], topPts = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        botPts.push(new THREE.Vector3(ca * rBot, -hy, sa * rBot).applyMatrix4(_tmpMat4));
        topPts.push(new THREE.Vector3(ca * rTop, hy, sa * rTop).applyMatrix4(_tmpMat4));
      }
      for (let i = 0; i < segs; i++) {
        const ni = (i + 1) % segs;
        if (rTop < 1e-4) {
          this._pushTri(botPts[ni], botPts[i], topPts[0], u0, v0, u1, v0, (u0 + u1) * 0.5, v1);
        } else {
          this._pushQuad(botPts[ni], botPts[i], topPts[i], topPts[ni], u0, v0, u1, v1);
        }
      }
      if (rTop >= 1e-4) {
        this._setColor(color, 1.05);
        for (let i = 1; i < segs - 1; i++) {
          this._pushTri(topPts[0], topPts[i + 1], topPts[i], u0, v0, u1, v0, u1, v1);
        }
      }
      if (rBot >= 1e-4) {
        this._setColor(color, 0.78);
        for (let i = 1; i < segs - 1; i++) {
          this._pushTri(botPts[0], botPts[i], botPts[i + 1], u0, v0, u1, v0, u1, v1);
        }
      }
      return this;
    }

    // Smooth-shaded cylinder side wall
    const base = this.vertCount;
    const slopeY = (rBot - rTop) / Math.max(0.001, h);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const a = -t * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      _nA.set(ca, slopeY, sa).normalize().applyMatrix3(_tmpMat3).normalize();
      const uu = u0 + (1 - Math.abs(t * 2 - 1)) * (u1 - u0);

      _vC.set(ca * rBot, -hy, sa * rBot).applyMatrix4(_tmpMat4);
      this.pos.push(_vC.x, _vC.y, _vC.z);
      this.norm.push(_nA.x, _nA.y, _nA.z);
      this.uv.push(uu, v0);
      this.col.push(this._cr * 0.94, this._cg * 0.94, this._cb * 0.94);

      _vC.set(ca * rTop, hy, sa * rTop).applyMatrix4(_tmpMat4);
      this.pos.push(_vC.x, _vC.y, _vC.z);
      this.norm.push(_nA.x, _nA.y, _nA.z);
      this.uv.push(uu, v1);
      this.col.push(this._cr, this._cg, this._cb);
    }
    for (let i = 0; i < segs; i++) {
      const k = base + i * 2;
      this.idx.push(k, k + 2, k + 3, k, k + 3, k + 1);
    }
    this.vertCount += (segs + 1) * 2;

    // Flat top & bottom caps
    for (const [isTop, rad, yy] of [[true, rTop, hy], [false, rBot, -hy]]) {
      if (rad < 1e-4) continue;
      this._setColor(color, isTop ? 1.04 : 0.76);
      const pts = [];
      for (let i = 0; i < segs; i++) {
        const a = -(i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * rad, yy, Math.sin(a) * rad).applyMatrix4(_tmpMat4));
      }
      for (let i = 1; i < segs - 1; i++) {
        if (isTop) this._pushTri(pts[0], pts[i], pts[i + 1], u0, v0, u1, v0, u1, v1);
        else this._pushTri(pts[0], pts[i + 1], pts[i], u0, v0, u1, v0, u1, v1);
      }
    }
    return this;
  }

  // Real 3-piece structural I-Beam girder (top flange + recessed web + bottom flange)
  ibeam(x, y, z, len, depth = 0.22, flangeW = 0.16, thick = 0.036, axis = 'x', color = '#323842', ry = 0) {
    if (axis === 'y') {
      // Vertical H-column
      this.chamferBox(x, y, z, flangeW, len, thick, 0.008, color, TILE.PLAIN_METAL, ry);
      this.chamferBox(x - Math.sin(ry) * (depth * 0.5 - thick * 0.5), y, z - Math.cos(ry) * (depth * 0.5 - thick * 0.5), flangeW, len, thick, 0.008, color, TILE.PLAIN_METAL, ry);
      this.chamferBox(x + Math.sin(ry) * (depth * 0.5 - thick * 0.5), y, z + Math.cos(ry) * (depth * 0.5 - thick * 0.5), flangeW, len, thick, 0.008, color, TILE.PLAIN_METAL, ry);
      this.chamferBox(x, y, z, thick, len - 0.01, depth - thick, 0.006, color, TILE.PLAIN_METAL, ry);
      return this;
    }
    const rot = axis === 'z' ? ry + Math.PI * 0.5 : ry;
    const halfD = depth * 0.5 - thick * 0.5;
    this.chamferBox(x, y + halfD, z, len, thick, flangeW, 0.008, color, TILE.PLAIN_METAL, rot);
    this.chamferBox(x, y - halfD, z, len, thick, flangeW, 0.008, color, TILE.PLAIN_METAL, rot);
    this.chamferBox(x, y, z, len - 0.01, depth - thick * 1.4, thick, 0.005, color, TILE.PLAIN_METAL, rot);
    return this;
  }

  // Open 3D lattice crane / scaffolding truss bay (seen in 0-11, 2-10, 4-10, 6-16, JT8-3!)
  trussBay(x, y, z, w, h, d, bar = 0.075, color = '#d69a2a', crossSides = true) {
    const hx = w * 0.5 - bar * 0.5;
    const hz = d * 0.5 - bar * 0.5;
    const hy = h * 0.5 - bar * 0.5;
    for (const sx of [-hx, hx]) {
      for (const sz of [-hz, hz]) {
        this.chamferBox(x + sx, y, z + sz, bar, h, bar, 0.012, color, TILE.PLAIN_METAL);
      }
    }
    for (const sy of [-hy, hy]) {
      for (const sz of [-hz, hz]) this.chamferBox(x, y + sy, z + sz, w, bar, bar, 0.012, color, TILE.PLAIN_METAL);
      for (const sx of [-hx, hx]) this.chamferBox(x + sx, y + sy, z, bar, bar, d, 0.012, color, TILE.PLAIN_METAL);
    }
    if (crossSides) {
      const diagXZ = Math.hypot(w - bar, h - bar);
      const angZ = Math.atan2(h - bar, w - bar);
      for (const sz of [-hz, hz]) {
        this.chamferBox(x, y, z + sz, diagXZ, bar * 0.72, bar * 0.72, 0.008, color, TILE.PLAIN_METAL, 0, 0, angZ);
        this.chamferBox(x, y, z + sz, diagXZ, bar * 0.72, bar * 0.72, 0.008, color, TILE.PLAIN_METAL, 0, 0, -angZ);
      }
      const diagYZ = Math.hypot(d - bar, h - bar);
      const angX = Math.atan2(h - bar, d - bar);
      for (const sx of [-hx, hx]) {
        this.chamferBox(x + sx, y, z, bar * 0.72, bar * 0.72, diagYZ, 0.008, color, TILE.PLAIN_METAL, 0, angX, 0);
      }
    }
    return this;
  }

  // Authentic Arknights Rooftop / Wall HVAC Exhaust Turbine Fan Unit (2-10 & JT8-3 signature detail!)
  // facing: 'top' (+Y) or 'front' (+Z) or 'west' (-X)
  hvacFanUnit(x, y, z, w = 0.86, h = 0.34, d = 0.86, bodyCol = '#7c8591', shroudCol = '#2b303a', bladeCol = '#bcc5d1', facing = 'top') {
    if (facing === 'top') {
      this.chamferBox(x, y, z, w, h, d, 0.032, bodyCol, TILE.TECH_PANEL);
      const r = Math.min(w, d) * 0.36;
      const topY = y + h * 0.5;
      // Recessed dark fan well + raised shroud collar + 7 angled turbine blades + protective cross bars!
      this.cylinder(x, topY + 0.01, z, r * 0.96, r * 0.96, 0.04, 18, '#161920', TILE.PLAIN_METAL);
      for (let seg = 0; seg < 12; seg++) {
        const a = (seg / 12) * Math.PI * 2;
        this.chamferBox(
          x + Math.cos(a) * r, topY + 0.045, z + Math.sin(a) * r,
          r * 0.56, 0.08, 0.065, 0.01, shroudCol, TILE.PLAIN_METAL, -a + Math.PI * 0.5,
        );
      }
      this.cylinder(x, topY + 0.035, z, r * 0.24, r * 0.26, 0.07, 12, shroudCol, TILE.PLAIN_METAL);
      for (let b = 0; b < 7; b++) {
        const a = (b / 7) * Math.PI * 2 + 0.25;
        this.chamferBox(
          x + Math.cos(a) * r * 0.56, topY + 0.036, z + Math.sin(a) * r * 0.56,
          r * 0.66, 0.018, r * 0.22, 0.004, bladeCol, TILE.PLAIN_METAL, -a, 0.34, 0,
        );
      }
      this.chamferBox(x, topY + 0.078, z, r * 2.02, 0.022, 0.032, 0.005, shroudCol, TILE.PLAIN_METAL);
      this.chamferBox(x, topY + 0.078, z, 0.032, 0.022, r * 2.02, 0.005, shroudCol, TILE.PLAIN_METAL);
    } else {
      // Front-facing (+Z) industrial wall condenser unit (like 2-10 wall AC banks!)
      this.chamferBox(x, y, z, w, h, d, 0.032, bodyCol, TILE.TECH_PANEL);
      const r = Math.min(w, h) * 0.35;
      const fz = z + d * 0.5;
      this.cylinder(x, y, fz + 0.01, r * 0.96, r * 0.96, 0.04, 16, '#161920', TILE.PLAIN_METAL, Math.PI * 0.5);
      for (let b = 0; b < 7; b++) {
        const a = (b / 7) * Math.PI * 2;
        this.chamferBox(
          x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, fz + 0.025,
          r * 0.64, r * 0.2, 0.018, 0.004, bladeCol, TILE.PLAIN_METAL, 0, 0, a,
        );
      }
      this.cylinder(x, y, fz + 0.03, r * 0.24, r * 0.24, 0.06, 12, shroudCol, TILE.PLAIN_METAL, Math.PI * 0.5);
      this.chamferBox(x, y, fz + 0.055, r * 1.98, 0.03, 0.022, 0.005, shroudCol, TILE.PLAIN_METAL);
      this.chamferBox(x, y, fz + 0.055, 0.03, r * 1.98, 0.022, 0.005, shroudCol, TILE.PLAIN_METAL);
    }
    return this;
  }

  // Authentic Arknights [T] High-Ground Ranged Deployment Socket (6-16 & JT8-3!)
  tacticalPadT(x, y, z, w = 0.86, d = 0.86, frameCol = '#3b414c', plateCol = '#adb6c2', cautionCol = '#e2aa2b') {
    this.chamferBox(x, y + 0.022, z, w, 0.044, d, 0.014, frameCol, TILE.PLAIN_METAL);
    this.chamferBox(x, y + 0.032, z, w - 0.09, 0.032, d - 0.09, 0.01, cautionCol, TILE.HAZARD);
    this.chamferBox(x, y + 0.042, z, w - 0.17, 0.028, d - 0.17, 0.008, plateCol, TILE.TACTICAL_PAD);
    return this;
  }

  // Authentic 0-11 Tubular Stanchion Posts & Twin Safety Guardrail
  guardrail(x0, y, z0, x1, z1, height = 0.36, postCol = '#dfa62c', railCol = '#353b46', midPost = false) {
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return this;
    const ang = -Math.atan2(dz, dx);
    const pts = midPost ? [[x0, z0], [(x0 + x1) * 0.5, (z0 + z1) * 0.5], [x1, z1]] : [[x0, z0], [x1, z1]];
    for (const [px, pz] of pts) {
      this.cylinder(px, y + height * 0.5, pz, 0.042, 0.048, height, 10, postCol, TILE.PLAIN_METAL);
      this.cylinder(px, y + height + 0.02, pz, 0.05, 0.05, 0.04, 10, postCol, TILE.PLAIN_METAL);
    }
    const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
    this.chamferBox(mx, y + height * 0.84, mz, len, 0.034, 0.034, 0.008, railCol, TILE.PLAIN_METAL, ang);
    this.chamferBox(mx, y + height * 0.44, mz, len, 0.026, 0.026, 0.006, railCol, TILE.PLAIN_METAL, ang);
    return this;
  }

  // Industrial Vertical Steel Access Ladder (2-10 / JT8-3)
  ladder(x, y0, y1, z, width = 0.34, rotY = 0, color = '#d9a128') {
    const h = y1 - y0;
    if (h < 0.2) return this;
    const cy = (y0 + y1) * 0.5;
    const hw = width * 0.5;
    const ox = -Math.sin(rotY) * hw;
    const oz = Math.cos(rotY) * hw;
    this.chamferBox(x + ox, cy, z + oz, 0.038, h, 0.045, 0.008, color, TILE.PLAIN_METAL, rotY);
    this.chamferBox(x - ox, cy, z - oz, 0.038, h, 0.045, 0.008, color, TILE.PLAIN_METAL, rotY);
    const rungs = Math.max(2, Math.floor(h / 0.24));
    for (let i = 0; i < rungs; i++) {
      const ry = y0 + 0.14 + (i / Math.max(1, rungs - 1)) * (h - 0.26);
      this.cylinder(x, ry, z, 0.018, 0.018, width, 8, color, TILE.PLAIN_METAL, Math.PI * 0.5, rotY, 0);
    }
    return this;
  }

  // Asymmetric Jagged Faceted Originium Crystal Cluster (7-18 & 4-10 authentic lore shards!)
  originiumCluster(x, y, z, scale = 1.0, count = 6, seed = 1, crystalCol = '#1c181d', tipGlowCol = null, rockCol = '#3b3739') {
    // Craggy fractured obsidian host rock base
    if (rockCol) {
      this.slopedPrism(x, y + 0.09 * scale, z, 0.92 * scale, 0.86 * scale, 0.62 * scale, 0.56 * scale, 0.18 * scale, 0.04 * scale, rockCol, TILE.CONCRETE, seed * 0.7);
    }
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + hash2(i, seed, 13) * 0.7;
      const dist = (i === 0 ? 0.03 : 0.14 + hash2(i, seed, 29) * 0.22) * scale;
      const tilt = i === 0 ? 0.08 : 0.26 + hash2(i, seed, 41) * 0.42;
      const len = (i === 0 ? 0.92 : 0.44 + hash2(i, seed, 53) * 0.48) * scale;
      const rad = (i === 0 ? 0.17 : 0.085 + hash2(i, seed, 67) * 0.075) * scale;
      const sides = 5 + (i % 2);

      const dirX = Math.cos(a) * Math.sin(tilt);
      const dirY = Math.cos(tilt);
      const dirZ = Math.sin(a) * Math.sin(tilt);

      const bx = x + Math.cos(a) * dist;
      const bz = z + Math.sin(a) * dist;
      const shaftLen = len * 0.68;
      const tipLen = len * 0.36;

      // Orient shard along (dirX, dirY, dirZ)
      const yaw = -Math.atan2(dirZ, dirX);
      const pitchZ = -Math.atan2(Math.hypot(dirX, dirZ), dirY);

      const col = (tipGlowCol && i % 2 === 0) ? tipGlowCol : crystalCol;
      this.cylinder(
        bx + dirX * shaftLen * 0.5,
        y + 0.08 * scale + dirY * shaftLen * 0.5,
        bz + dirZ * shaftLen * 0.5,
        rad * 0.84, rad, shaftLen, sides, crystalCol, TILE.ORIGINIUM,
        0, yaw, pitchZ, false,
      );
      this.cylinder(
        bx + dirX * (shaftLen + tipLen * 0.48),
        y + 0.08 * scale + dirY * (shaftLen + tipLen * 0.48),
        bz + dirZ * (shaftLen + tipLen * 0.48),
        0.002, rad * 0.84, tipLen, sides, col, TILE.ORIGINIUM,
        0, yaw, pitchZ, false,
      );
    }
    return this;
  }

  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setIndex(this.vertCount > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }
}

// ============================================================================
// ICONIC ARKNIGHTS 3D HOLOGRAPHIC WIREFRAME BLUE BOX (蓝门) & RED BOX (红门)
// Exact recreation of the translucent glowing 3D wireframe objective & spawn
// cubes seen in 0-11, 2-10, 4-10, 6-16, 7-18, and JT8-3!
// ============================================================================
let _holoSignTexBlue = null;
let _holoSignTexRed = null;
let _holoWallTexBlue = null;
let _holoWallTexRed = null;

function getHoloSignTexture(isRed) {
  if (isRed && _holoSignTexRed) return _holoSignTexRed;
  if (!isRed && _holoSignTexBlue) return _holoSignTexBlue;

  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const main = isRed ? '#ff3b3b' : '#38c8ff';
  const bright = isRed ? '#ff9a8a' : '#c8f4ff';

  // 4 corner inward diagonal ticks (exact detail on top/center of Arknights Blue/Red Box!)
  ctx.strokeStyle = main;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    ctx.beginPath();
    ctx.moveTo(128 + sx * 102, 128 + sy * 102);
    ctx.lineTo(128 + sx * 68, 128 + sy * 68);
    ctx.stroke();
  }

  // Crisp glowing Arknights /!\ warning triangle icon
  ctx.shadowColor = main;
  ctx.shadowBlur = 14;
  ctx.strokeStyle = bright;
  ctx.lineWidth = 8.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(128, 66);
  ctx.lineTo(184, 166);
  ctx.lineTo(72, 166);
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = bright;
  ctx.fillRect(123.5, 102, 9, 34);
  ctx.beginPath();
  ctx.arc(128, 150, 5.2, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (isRed) _holoSignTexRed = tex; else _holoSignTexBlue = tex;
  return tex;
}

function getHoloWallTexture(isRed) {
  if (isRed && _holoWallTexRed) return _holoWallTexRed;
  if (!isRed && _holoWallTexBlue) return _holoWallTexBlue;

  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  if (isRed) {
    g.addColorStop(0, 'rgba(255, 42, 42, 0.34)');
    g.addColorStop(0.55, 'rgba(255, 48, 42, 0.11)');
    g.addColorStop(1, 'rgba(255, 75, 65, 0.22)');
  } else {
    g.addColorStop(0, 'rgba(36, 182, 255, 0.36)');
    g.addColorStop(0.55, 'rgba(42, 190, 255, 0.12)');
    g.addColorStop(1, 'rgba(110, 224, 255, 0.24)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 128);
  // Subtle horizontal holographic scanlines
  ctx.fillStyle = isRed ? 'rgba(255,120,110,0.14)' : 'rgba(145,235,255,0.15)';
  for (let y = 0; y < 128; y += 8) ctx.fillRect(0, y, 64, 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (isRed) _holoWallTexRed = tex; else _holoWallTexBlue = tex;
  return tex;
}

export function createArknightsHoloBox({ width = 1.44, height = 1.48, depth = 1.44, isRed = false, pbrMat = null } = {}) {
  const group = new THREE.Group();
  const edgeHex = isRed ? 0xff3636 : 0x2ebeff;
  const cornerHex = isRed ? 0xff857a : 0x9eedff;

  // 1. Physical recessed industrial floor pad underneath the hologram box
  if (pbrMat) {
    const padW = new GeoWelder();
    padW.chamferBox(0, 0.025, 0, width + 0.18, 0.05, depth + 0.18, 0.02, '#232830', TILE.HEAVY_ARMOR);
    padW.chamferBox(0, 0.042, 0, width + 0.04, 0.03, depth + 0.04, 0.012, isRed ? '#e2a422' : '#2688b8', TILE.HAZARD);
    padW.chamferBox(0, 0.052, 0, width - 0.18, 0.024, depth - 0.18, 0.01, '#2b313c', TILE.STEEL_DECK);
    const padMesh = new THREE.Mesh(padW.build(), pbrMat);
    padMesh.receiveShadow = true;
    padMesh.userData.ownGeo = true;
    group.add(padMesh);
  }

  // 2. Welded 12 glowing 3D wireframe beams + 8 reinforced corner L-brackets (1 single draw call!)
  const wireW = new GeoWelder();
  const hx = width * 0.5, hz = depth * 0.5;
  const y0 = 0.07, y1 = y0 + height;
  const cy = (y0 + y1) * 0.5;
  const bar = 0.026;
  const cBar = 0.044;
  const cLen = 0.25;

  // 4 vertical posts + 8 horizontal beams
  for (const sx of [-hx, hx]) {
    for (const sz of [-hz, hz]) {
      wireW.chamferBox(sx, cy, sz, bar, height, bar, 0.006, edgeHex, TILE.PLAIN_METAL);
    }
  }
  for (const yy of [y0, y1]) {
    for (const sz of [-hz, hz]) wireW.chamferBox(0, yy, sz, width, bar, bar, 0.006, edgeHex, TILE.PLAIN_METAL);
    for (const sx of [-hx, hx]) wireW.chamferBox(sx, yy, 0, bar, bar, depth, 0.006, edgeHex, TILE.PLAIN_METAL);
  }
  // Brighter thickened corner brackets (signature Arknights 3D box detail!)
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = sx * hx, py = sy < 0 ? y0 : y1, pz = sz * hz;
        wireW.chamferBox(px - sx * cLen * 0.5, py, pz, cLen, cBar, cBar, 0.008, cornerHex, TILE.PLAIN_METAL);
        wireW.chamferBox(px, py - sy * cLen * 0.5, pz, cBar, cLen, cBar, 0.008, cornerHex, TILE.PLAIN_METAL);
        wireW.chamferBox(px, py, pz - sz * cLen * 0.5, cBar, cBar, cLen, 0.008, cornerHex, TILE.PLAIN_METAL);
      }
    }
  }

  const wireMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const wireMesh = new THREE.Mesh(wireW.build(), wireMat);
  wireMesh.layers.set(1);
  wireMesh.renderOrder = 1920;
  group.add(wireMesh);

  // 3. Translucent holographic force-field side curtains
  const wallMat = new THREE.MeshBasicMaterial({
    map: getHoloWallTexture(isRed),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const sideGeoX = new THREE.PlaneGeometry(width - 0.04, height - 0.04);
  const sideGeoZ = new THREE.PlaneGeometry(depth - 0.04, height - 0.04);
  const walls = [];
  for (const sz of [-hz, hz]) {
    const m = new THREE.Mesh(sideGeoX, wallMat);
    m.position.set(0, cy, sz);
    m.layers.set(1);
    m.renderOrder = 1915;
    group.add(m);
    walls.push(m);
  }
  for (const sx of [-hx, hx]) {
    const m = new THREE.Mesh(sideGeoZ, wallMat);
    m.position.set(sx, cy, 0);
    m.rotation.y = Math.PI * 0.5;
    m.layers.set(1);
    m.renderOrder = 1915;
    group.add(m);
    walls.push(m);
  }

  // 4. Crisp top-face Arknights /!\ Warning Triangle + 4 inward corner ticks (exact match to 0-11 / 7-18 / JT8-3!)
  const signGeo = new THREE.PlaneGeometry(width * 0.90, depth * 0.90);
  const signMat = new THREE.MeshBasicMaterial({
    map: getHoloSignTexture(isRed),
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const topSign = new THREE.Mesh(signGeo, signMat);
  topSign.rotation.x = -Math.PI * 0.5;
  topSign.position.set(0, y1 - 0.015, 0);
  topSign.layers.set(1);
  topSign.renderOrder = 1925;
  group.add(topSign);

  group.userData.holo = {
    wireMesh, wireMat, wallMat, signMat, topSign, sideGeoX, sideGeoZ, signGeo,
    dispose() {
      if (padMeshRef) padMeshRef.geometry?.dispose?.();
      wireMesh.geometry.dispose();
      wireMat.dispose();
      wallMat.dispose();
      signMat.dispose();
      sideGeoX.dispose();
      sideGeoZ.dispose();
      signGeo.dispose();
    },
  };
  const padMeshRef = group.children.find(c => c.userData?.ownGeo);
  return group;
}
