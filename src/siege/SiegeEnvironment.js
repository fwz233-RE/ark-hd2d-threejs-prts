import * as THREE from 'three';
import { BUILD_MIN_X, GRID_H, GRID_W, PITCH_MIN_X } from './data.js';

function hash2(x, y, s = 0) {
  let n = Math.imul(x + s * 101, 374761393) ^ Math.imul(y + 31, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// ============================================================================
// 1. UNIQUE 2048x1024 FULL-BATTLEFIELD GROUND MAP (ZERO TILING REPETITION!)
// ============================================================================
export function makeBattlefieldGroundTextures(biomeKey) {
  const W = 2048, H = 1024;
  // World area covered: x in [-10..46] (width 56), z in [-8..26] (height 34).
  const worldW = 56, worldH = 34;
  const x0 = -10, z0 = -8;
  const toPx = (wx) => ((wx - x0) / worldW) * W;
  const toPy = (wz) => ((wz - z0) / worldH) * H;
  const scaleX = W / worldW;
  const scaleY = H / worldH;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = W; colCanvas.height = H;
  const ctx = colCanvas.getContext('2d');

  const isCourtyard = biomeKey === 'courtyard';
  const isFrost = biomeKey === 'frost';
  const isRain = biomeKey === 'lungmen_rain';
  const isInferno = biomeKey === 'inferno';
  const isSteel = biomeKey === 'core_steel';

  // Base warm mineral ground fill
  const baseFill = isCourtyard ? '#9a846c'
    : isFrost ? '#8ea3b2'
      : isRain ? '#4f4345'
        : isInferno ? '#40312d'
          : isSteel ? '#454a52' : '#595854';
  ctx.fillStyle = baseFill;
  ctx.fillRect(0, 0, W, H);

  // Layer 1: Handcrafted architectural paving (bricks / staggered ashlar / steel deck plates)
  if (isCourtyard) {
    // Terracotta running-bond brickwork across the entire outer courtyard!
    const bricks = ['#bd7560', '#b86c58', '#cb8269', '#ad6656', '#c17c65'];
    const bw = 38, bh = 19;
    for (let row = 0; row * bh < H; row++) {
      for (let col = -1; col * bw < W + bw; col++) {
        const bx = col * bw + (row % 2) * (bw * 0.5);
        const by = row * bh;
        ctx.fillStyle = bricks[(col + 7 + row * 3) % bricks.length];
        ctx.fillRect(bx + 1.5, by + 1.5, bw - 3, bh - 3);
        ctx.fillStyle = 'rgba(246,214,180,0.22)';
        ctx.fillRect(bx + 2, by + 2, bw - 4, 2);
        ctx.fillStyle = 'rgba(85,48,38,0.25)';
        ctx.fillRect(bx + 2, by + bh - 3.5, bw - 4, 1.8);
      }
    }
    // Central ornate quatrefoil glazed courtyard inlay plaza (faithful to 画面参考.png!)
    const px0 = toPx(2.2), py0 = toPy(2.4), pw = (28.8 - 2.2) * scaleX, ph = (15.6 - 2.4) * scaleY;
    ctx.fillStyle = '#756a56';
    ctx.fillRect(px0 - 6, py0 - 6, pw + 12, ph + 12);
    const tile = 54;
    const cols = Math.floor(pw / tile), rows = Math.floor(ph / tile);
    const ox = px0 + (pw - cols * tile) * 0.5, oy = py0 + (ph - rows * tile) * 0.5;
    const drawQuatrefoil = (cx, cy, r) => {
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = (i * Math.PI) / 24;
        const rad = r * (0.86 + 0.14 * Math.cos(a * 4));
        const vx = cx + Math.cos(a) * rad, vy = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
    };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tx = ox + c * tile, ty = oy + r * tile;
        const cx = tx + tile * 0.5, cy = ty + tile * 0.5;
        ctx.fillStyle = '#cbb087';
        ctx.fillRect(tx + 1.2, ty + 1.2, tile - 2.4, tile - 2.4);
        ctx.strokeStyle = '#918260';
        ctx.lineWidth = 1;
        ctx.strokeRect(tx + 2.5, ty + 2.5, tile - 5, tile - 5);
        const isRed = (r + c) % 2 === 1;
        const glaze = isRed ? ['#a95145', '#b35b4c', '#a34c42'][r % 3] : ['#405c42', '#496547', '#3c563d'][c % 3];
        for (const [rad, fill] of [[0.46, '#54604a'], [0.435, '#d6bc90'], [0.41, '#927757'], [0.39, '#d6bc90'], [0.365, glaze]]) {
          drawQuatrefoil(cx, cy, tile * rad);
          ctx.fillStyle = fill;
          ctx.fill();
        }
      }
    }
  } else {
    // Staggered stone/concrete/steel urban sidewalk slabs
    const pal = isFrost
      ? ['#9cb0be', '#91a5b4', '#a7bbc9', '#889dac', '#96aab8']
      : isRain
        ? ['#60504e', '#574847', '#695855', '#4f4141', '#5b4c4a']
        : isInferno
          ? ['#4e3c37', '#453531', '#58443e', '#3e2f2c', '#4a3934']
          : isSteel
            ? ['#4d535c', '#454b54', '#555b66', '#40464e', '#494f58']
            : ['#6e6b65', '#65625c', '#77736c', '#5e5b56', '#6a6761'];
    const sw = 44, sh = 38;
    for (let r = 0; r * sh < H; r++) {
      for (let c = -1; c * sw < W + sw; c++) {
        const sx = c * sw + (r % 2) * (sw * 0.5), sy = r * sh;
        const n = hash2(c + 13, r + 7, 3);
        ctx.fillStyle = pal[Math.floor(n * pal.length)];
        ctx.fillRect(sx + 1.5, sy + 1.5, sw - 3, sh - 3);
        ctx.fillStyle = 'rgba(255,248,235,0.08)';
        ctx.fillRect(sx + 2, sy + 2, sw - 4, 2);
        ctx.fillStyle = 'rgba(15,16,20,0.16)';
        ctx.fillRect(sx + 2, sy + sh - 3.5, sw - 4, 2);
        if (isSteel && hash2(c, r, 9) > 0.72) {
          ctx.fillStyle = 'rgba(18,20,25,0.4)';
          for (let g = 0; g < 4; g++) ctx.fillRect(sx + 8, sy + 9 + g * 6, sw - 16, 2.5);
        }
      }
    }

    // Layer 2: Biome-Authentic Central Combat Surface (Urban Avenue vs Armored Deck vs Shattered Rooftop!)
    const roadTop = toPy(4.6), roadBot = toPy(13.4), roadH = roadBot - roadTop;
    const roadX0 = toPx(-10), roadX1 = toPx(35);
    if (isSteel) {
      // Heavy Nomadic-City Armored Steel Deck Runway (no civilian zebra crosswalk!)
      ctx.fillStyle = '#333841';
      ctx.fillRect(roadX0, roadTop, roadX1 - roadX0, roadH);
      // Recessed glowing exhaust floor trenches & heavy steel ribs
      for (const tz of [5.4, 12.2]) {
        ctx.fillStyle = '#1b1e24';
        ctx.fillRect(roadX0, toPy(tz), roadX1 - roadX0, 0.52 * scaleY);
        ctx.fillStyle = 'rgba(255,140,48,0.22)';
        ctx.fillRect(roadX0, toPy(tz + 0.14), roadX1 - roadX0, 0.22 * scaleY);
      }
      ctx.strokeStyle = 'rgba(18,21,26,0.6)';
      ctx.lineWidth = 3;
      for (let wx = -8; wx <= 34; wx += 3.0) {
        ctx.beginPath(); ctx.moveTo(toPx(wx), roadTop); ctx.lineTo(toPx(wx), roadBot); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(245,195,48,0.45)';
      for (let wx = -4; wx < 20; wx += 3.2) ctx.fillRect(toPx(wx), toPy(8.88), 1.8 * scaleX, 0.22 * scaleY);
      ctx.fillStyle = 'rgba(240,196,88,0.3)';
      ctx.font = `900 ${Math.round(1.15 * scaleY)}px Bahnschrift, sans-serif`;
      ctx.fillText('CORE DECK // 07', toPx(2.0), toPy(9.45));
    } else if (isInferno) {
      // Shattered Control Tower Rooftop Plaza (monumental stone axis + charred blast scars, no crosswalk!)
      ctx.fillStyle = '#362826';
      ctx.fillRect(roadX0, roadTop, roadX1 - roadX0, roadH);
      ctx.strokeStyle = 'rgba(20,14,14,0.65)';
      ctx.lineWidth = 2.5;
      for (let wx = -8; wx <= 34; wx += 2.2) {
        ctx.beginPath(); ctx.moveTo(toPx(wx), roadTop); ctx.lineTo(toPx(wx), roadBot); ctx.stroke();
      }
      // Subtle inlaid gothic stone axis strips along rooftop center
      ctx.fillStyle = 'rgba(185,112,72,0.22)';
      ctx.fillRect(roadX0, toPy(5.0), roadX1 - roadX0, 0.28 * scaleY);
      ctx.fillRect(roadX0, toPy(12.7), roadX1 - roadX0, 0.28 * scaleY);
      ctx.fillStyle = 'rgba(255,105,40,0.25)';
      ctx.font = `900 ${Math.round(1.05 * scaleY)}px Bahnschrift, sans-serif`;
      ctx.fillText('CONTROL TOWER // ROOF', toPx(2.0), toPy(9.4));
    } else {
      const roadGrad = ctx.createLinearGradient(0, roadTop, 0, roadBot);
      const rDark = isFrost ? '#5c6e7c' : isRain ? '#272b34' : '#3a3d44';
      const rMid = isFrost ? '#6d808f' : isRain ? '#323743' : '#454952';
      roadGrad.addColorStop(0, rDark);
      roadGrad.addColorStop(0.15, rMid);
      roadGrad.addColorStop(0.5, rMid);
      roadGrad.addColorStop(0.85, rMid);
      roadGrad.addColorStop(1, rDark);
      ctx.fillStyle = roadGrad;
      ctx.fillRect(roadX0, roadTop, roadX1 - roadX0, roadH);

      // Worn vehicle tire tracks along the avenue!
      ctx.fillStyle = 'rgba(16, 18, 22, 0.22)';
      ctx.fillRect(roadX0, toPy(6.0), roadX1 - roadX0, 0.9 * scaleY);
      ctx.fillRect(roadX0, toPy(7.5), roadX1 - roadX0, 0.8 * scaleY);
      ctx.fillRect(roadX0, toPy(10.0), roadX1 - roadX0, 0.8 * scaleY);
      ctx.fillRect(roadX0, toPy(11.4), roadX1 - roadX0, 0.9 * scaleY);

      // Asphalt patch repairs (asymmetric dark rectangles that scream real city street!)
      for (const [px, pz, pw, ph] of [[2.2, 6.2, 2.8, 1.6], [7.8, 10.4, 3.4, 1.9], [14.1, 7.1, 2.3, 1.5], [18.5, 11.2, 2.6, 1.4]]) {
        ctx.fillStyle = 'rgba(22,24,28,0.34)';
        ctx.fillRect(toPx(px), toPy(pz), pw * scaleX, ph * scaleY);
        ctx.strokeStyle = 'rgba(15,16,20,0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(toPx(px), toPy(pz), pw * scaleX, ph * scaleY);
      }

      // Faded road markings: double yellow/white center dashes + zebra crosswalk near x=10!
      ctx.fillStyle = isFrost ? 'rgba(225,240,252,0.32)' : 'rgba(228,188,92,0.48)';
      for (let wx = -4; wx < 20; wx += 2.6) {
        if (wx > 8.2 && wx < 11.4) continue;
        ctx.fillRect(toPx(wx), toPy(8.92), 1.45 * scaleX, 0.16 * scaleY);
      }
      ctx.fillStyle = 'rgba(230,234,240,0.28)';
      ctx.fillRect(roadX0, toPy(5.05), toPx(20.5) - roadX0, 0.1 * scaleY);
      ctx.fillRect(roadX0, toPy(12.85), toPx(20.5) - roadX0, 0.1 * scaleY);

      // Faded urban Zebra Crosswalk at x = 8.8..10.6
      ctx.fillStyle = isFrost ? 'rgba(225,238,248,0.24)' : 'rgba(225,222,212,0.34)';
      for (let wz = 5.3; wz <= 12.2; wz += 0.92) {
        ctx.fillRect(toPx(8.8), toPy(wz), 1.75 * scaleX, 0.48 * scaleY);
      }

      // Stenciled street markings
      ctx.save();
      ctx.fillStyle = isFrost ? 'rgba(220,236,250,0.24)' : 'rgba(232,200,115,0.26)';
      ctx.font = `900 ${Math.round(1.1 * scaleY)}px Bahnschrift, sans-serif`;
      ctx.fillText(isRain ? 'LUNGMEN // B2' : isFrost ? 'URSUS // 09' : 'EVAC // 04', toPx(2.2), toPy(9.4));
      ctx.restore();

      // Storm drain grates & cast-iron manholes along the road gutter!
      for (const [mx, mz] of [[4.5, 5.1], [13.2, 5.1], [6.2, 12.9], [15.4, 12.9]]) {
        ctx.fillStyle = '#20242a';
        ctx.fillRect(toPx(mx), toPy(mz) - 5, 0.72 * scaleX, 0.36 * scaleY);
        ctx.fillStyle = '#555d68';
        for (let k = 0; k < 5; k++) ctx.fillRect(toPx(mx) + 3 + k * 5, toPy(mz) - 3, 2.5, 0.28 * scaleY);
      }
      for (const [mx, mz] of [[6.8, 8.9], [16.0, 9.4], [24.5, 8.5]]) {
        ctx.beginPath();
        ctx.arc(toPx(mx), toPy(mz), 0.36 * scaleX, 0, Math.PI * 2);
        ctx.fillStyle = '#31363d';
        ctx.fill();
        ctx.strokeStyle = '#1b1e23';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  // Layer 3: Organic Biome Weathering (Baked AO, snow drifts, rain puddles, scorch craters, lava fissures!)
  // Soft baked curb ambient occlusion along North (z=0), South (z=18), and Fortress line (x=21)
  const northAO = ctx.createLinearGradient(0, toPy(-0.8), 0, toPy(2.4));
  northAO.addColorStop(0, 'rgba(10,12,16,0.48)');
  northAO.addColorStop(1, 'rgba(10,12,16,0)');
  ctx.fillStyle = northAO;
  ctx.fillRect(0, toPy(-0.8), W, 3.2 * scaleY);

  const southAO = ctx.createLinearGradient(0, toPy(GRID_H + 0.6), 0, toPy(GRID_H - 2.0));
  southAO.addColorStop(0, 'rgba(10,12,16,0.42)');
  southAO.addColorStop(1, 'rgba(10,12,16,0)');
  ctx.fillStyle = southAO;
  ctx.fillRect(0, toPy(GRID_H - 2.0), W, 2.6 * scaleY);

  // Subtle warm lantern light pools baked along the north curb
  for (let wx = 1.5; wx <= 34; wx += 5.4) {
    const gx = toPx(wx), gy = toPy(0.9);
    const lg = ctx.createRadialGradient(gx, gy, 4, gx, gy, 3.4 * scaleX);
    lg.addColorStop(0, isFrost ? 'rgba(180,232,255,0.22)' : isRain ? 'rgba(120,220,245,0.22)' : 'rgba(255,212,135,0.22)');
    lg.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(gx - 3.5 * scaleX, gy - 3.5 * scaleY, 7 * scaleX, 7 * scaleY);
  }

  // Organic battle craters / scorch marks / snowbanks / rain puddles across the map!
  for (let i = 0; i < 24; i++) {
    const wx = -2 + hash2(i, 3, 21) * 36;
    const wz = 0.8 + hash2(i, 9, 21) * 16.4;
    const rad = (0.7 + hash2(i, 15, 21) * 1.8) * scaleX;
    const gx = toPx(wx), gy = toPy(wz);
    const g = ctx.createRadialGradient(gx, gy, rad * 0.1, gx, gy, rad);
    if (isFrost) {
      g.addColorStop(0, 'rgba(235,246,255,0.42)');
      g.addColorStop(0.65, 'rgba(218,236,248,0.18)');
      g.addColorStop(1, 'rgba(218,236,248,0)');
    } else if (isRain) {
      g.addColorStop(0, i % 2 ? 'rgba(80,175,215,0.26)' : 'rgba(255,175,115,0.18)');
      g.addColorStop(0.55, 'rgba(26,34,46,0.28)');
      g.addColorStop(1, 'rgba(26,34,46,0)');
    } else if (isInferno) {
      g.addColorStop(0, 'rgba(18,12,10,0.62)');
      g.addColorStop(0.45, 'rgba(220,76,20,0.24)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
    } else if (isCourtyard) {
      g.addColorStop(0, 'rgba(235,204,154,0.16)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      g.addColorStop(0, i % 3 === 0 ? 'rgba(18,16,16,0.36)' : 'rgba(128,112,92,0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(gx, gy, rad, rad * 0.68, hash2(i, 4, 21) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Organic road cracks & glowing inferno lava veins
  const nCracks = isInferno ? 22 : isCourtyard ? 6 : 16;
  for (let i = 0; i < nCracks; i++) {
    let cx = toPx(0.5 + hash2(i, 1, 31) * 30);
    let cy = toPy(1.0 + hash2(i, 2, 31) * 16);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (hash2(i * 9 + s, 4, 31) - 0.5) * 48;
      cy += (hash2(i * 9 + s, 7, 31) - 0.5) * 34;
      ctx.lineTo(cx, cy);
    }
    if (isInferno) {
      ctx.strokeStyle = 'rgba(255,90,22,0.55)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,215,115,0.45)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(14,14,16,0.28)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  // Layer 4: Diegetic Painted Tactical Demarcation Stencils (looks like real battlefield paint!)
  const drawDashedLine = (wx, color, width = 3) => {
    const px = toPx(wx);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.moveTo(px, toPy(0.2));
    ctx.lineTo(px, toPy(GRID_H - 0.2));
    ctx.stroke();
    ctx.restore();
  };
  drawDashedLine(PITCH_MIN_X, 'rgba(238,162,48,0.45)', 3);
  drawDashedLine(BUILD_MIN_X, 'rgba(72,196,225,0.52)', 3.5);
  // Subtle build-grid crosshairs painted very faintly inside fortress zone
  ctx.fillStyle = 'rgba(230,242,250,0.12)';
  for (let gx = BUILD_MIN_X; gx <= 34; gx++) {
    for (let gy = 1; gy < GRID_H; gy++) {
      const px = toPx(gx), py = toPy(gy);
      ctx.fillRect(px - 3, py - 0.5, 6, 1);
      ctx.fillRect(px - 0.5, py - 3, 1, 6);
    }
  }

  // Fine mineral grain so the ground has tactile HD-2D warmth
  for (let i = 0; i < 9000; i++) {
    const px = Math.floor(hash2(i, 1, 77) * W), py = Math.floor(hash2(i, 2, 77) * H);
    const light = hash2(i, 3, 77) > 0.52;
    ctx.fillStyle = light ? 'rgba(255,244,225,0.06)' : 'rgba(15,14,18,0.08)';
    ctx.fillRect(px, py, 2, 2);
  }

  const mapTex = new THREE.CanvasTexture(colCanvas);
  mapTex.colorSpace = THREE.SRGBColorSpace;
  mapTex.anisotropy = 4;
  mapTex.needsUpdate = true;

  return { mapTex, worldW, worldH, centerX: x0 + worldW * 0.5, centerZ: z0 + worldH * 0.5 };
}

// ============================================================================
// 2. SPECIALIZED PROP & TRAP TEXTURES (TAR PUDDLE, NEON SIGNS, SKY HORIZON)
// ============================================================================
export function makeSkyBackdropTexture(biomeKey) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  if (biomeKey === 'courtyard') {
    g.addColorStop(0, '#3e4d63'); g.addColorStop(0.5, '#7c6f68'); g.addColorStop(1, '#d49d72');
  } else if (biomeKey === 'frost') {
    g.addColorStop(0, '#1e2c3d'); g.addColorStop(0.55, '#3b5369'); g.addColorStop(1, '#7898b0');
  } else if (biomeKey === 'lungmen_rain') {
    g.addColorStop(0, '#141926'); g.addColorStop(0.55, '#222f42'); g.addColorStop(1, '#3d4c5c');
  } else if (biomeKey === 'inferno') {
    g.addColorStop(0, '#1a1114'); g.addColorStop(0.5, '#4d1f1a'); g.addColorStop(1, '#b54622');
  } else if (biomeKey === 'core_steel') {
    g.addColorStop(0, '#181c24'); g.addColorStop(0.55, '#2e3440'); g.addColorStop(1, '#594e4a');
  } else {
    // Chernobog smoky dusk horizon
    g.addColorStop(0, '#222630'); g.addColorStop(0.5, '#403d42'); g.addColorStop(1, '#856552');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  // Soft distant atmospheric cloud / smoke bands
  for (let i = 0; i < 12; i++) {
    const cx = hash2(i, 1, 51) * 512, cy = 80 + hash2(i, 2, 51) * 120;
    const rx = 60 + hash2(i, 3, 51) * 120, ry = 18 + hash2(i, 4, 51) * 28;
    const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cg.addColorStop(0, biomeKey === 'inferno' ? 'rgba(255,120,52,0.22)' : 'rgba(255,235,210,0.14)');
    cg.addColorStop(1, 'rgba(255,235,210,0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makePitchPuddleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  // Organic irregular glossy oil/pitch puddle (NOT a flat black square!)
  ctx.translate(64, 64);
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const r = 50 + Math.sin(a * 3 + 0.7) * 6 + Math.cos(a * 5 - 0.4) * 5;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  const g = ctx.createRadialGradient(-8, -8, 6, 0, 0, 58);
  g.addColorStop(0, 'rgba(28, 26, 36, 0.96)');
  g.addColorStop(0.65, 'rgba(18, 17, 24, 0.92)');
  g.addColorStop(0.88, 'rgba(24, 22, 28, 0.65)');
  g.addColorStop(1, 'rgba(20, 18, 22, 0)');
  ctx.fillStyle = g;
  ctx.fill();

  // Subtle oily iridescent specular sheen & amber Originium dust flecks
  ctx.beginPath();
  ctx.ellipse(-12, -14, 22, 11, -0.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(120, 145, 175, 0.16)';
  ctx.fill();
  ctx.fillStyle = 'rgba(245, 165, 50, 0.35)';
  for (const [fx, fy] of [[-18, 10], [14, -8], [8, 22], [-4, -20], [22, 6]]) {
    ctx.beginPath(); ctx.arc(fx, fy, 2.2, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeSignboardTexture(text, bgHex, fgHex, borderHex, vertical = false) {
  const c = document.createElement('canvas');
  c.width = vertical ? 96 : 256;
  c.height = vertical ? 256 : 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, c.width - 10, c.height - 10);
  ctx.fillStyle = fgHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (vertical) {
    ctx.font = '900 40px "Microsoft YaHei", sans-serif';
    const chars = [...text];
    const step = (c.height - 44) / Math.max(1, chars.length);
    chars.forEach((ch, idx) => ctx.fillText(ch, c.width * 0.5, 34 + idx * step + step * 0.35));
  } else {
    ctx.font = '900 34px Bahnschrift, "Microsoft YaHei", sans-serif';
    ctx.fillText(text, c.width * 0.5, c.height * 0.52);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// 3. ASYMMETRIC MULTI-DEPTH HD-2D BIOME DIORAMA BUILDER (INSTANCED BATCHING!)
// ============================================================================
export function buildBiomeDiorama(host, biomeKey) {
  const { worldGroup, fxGroup, boxGeo, bevelGeo, cylGeo, coneGeo, octGeo, leafGeo, quadGeo, kioskScreenTex } = host;
  const ownedMats = [];
  const worldMat = (col, extra = {}) => {
    const m = host._worldMat(col, extra);
    ownedMats.push(m);
    return m;
  };

  const isCourtyard = biomeKey === 'courtyard';
  const isFrost = biomeKey === 'frost';
  const isRain = biomeKey === 'lungmen_rain';
  const isInferno = biomeKey === 'inferno';
  const isSteel = biomeKey === 'core_steel';

  const batches = new Map();
  const dummy = new THREE.Object3D();
  const inst = (geo, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    let byMat = batches.get(geo);
    if (!byMat) batches.set(geo, byMat = new Map());
    if (!byMat.has(mat)) byMat.set(mat, []);
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    byMat.get(mat).push(dummy.matrix.clone());
  };
  const box = (mat, x, y, z, w, h, d, rounded = false, ry = 0, rx = 0, rz = 0) =>
    inst(rounded ? bevelGeo : boxGeo, mat, x, y, z, w, h, d, rx, ry, rz);

  // Cohesive biome architectural palette
  const pal = isCourtyard
    ? { wall: '#5b3938', wallAlt: '#785046', recess: '#263c39', trim: '#8a3e38', coping: '#d8bb90', stone: '#867776', brass: '#b99a66', leafA: '#3d5937', leafB: '#6d824b', glow: '#ffe0a0', far: '#393842' }
    : isFrost
      ? { wall: '#505f6e', wallAlt: '#637382', recess: '#293744', trim: '#7891a6', coping: '#d9e8f4', stone: '#7c8f9e', brass: '#98b4c8', leafA: '#385758', leafB: '#739399', glow: '#d8f2ff', far: '#2c3d4f' }
      : isRain
        ? { wall: '#473638', wallAlt: '#3b4250', recess: '#1d2430', trim: '#7a3f3a', coping: '#b89f88', stone: '#615d63', brass: '#b89462', leafA: '#2c4d42', leafB: '#4a7060', glow: '#ffd699', far: '#1c2433' }
        : isInferno
          ? { wall: '#3e2d2b', wallAlt: '#4f3530', recess: '#1e1414', trim: '#853824', coping: '#8c6d5c', stone: '#5e4b47', brass: '#b87644', leafA: '#4a3a2d', leafB: '#6e523a', glow: '#ff9a48', far: '#2b1918' }
          : isSteel
            ? { wall: '#3c434d', wallAlt: '#4b5360', recess: '#20242c', trim: '#606d7d', coping: '#9aa4b2', stone: '#646b75', brass: '#c49b56', leafA: '#3b4f44', leafB: '#596e5f', glow: '#ffd28c', far: '#20242d' }
            : { wall: '#53514e', wallAlt: '#665e57', recess: '#282b31', trim: '#7c5c46', coping: '#b8ab9a', stone: '#7a7670', brass: '#c29b5b', leafA: '#485940', leafB: '#70784e', glow: '#ffda94', far: '#32343d' };

  const wallMat = worldMat(pal.wall, { roughness: 0.85 });
  const wallAltMat = worldMat(pal.wallAlt, { roughness: 0.84 });
  const recessMat = worldMat(pal.recess, { roughness: 0.9 });
  const trimMat = worldMat(pal.trim, { roughness: 0.72 });
  const copingMat = worldMat(pal.coping, { roughness: 0.76 });
  const stoneMat = worldMat(pal.stone, { roughness: 0.84 });
  const steelMat = worldMat('#56616e', { metalness: 0.35, roughness: 0.52 });
  const brassMat = worldMat(pal.brass, { metalness: 0.45, roughness: 0.45 });
  const soilMat = worldMat('#3c3029', { roughness: 0.95 });
  const sandbagMat = worldMat('#9a8b72', { roughness: 0.92 });
  const crateMat = worldMat('#6d5440', { roughness: 0.86 });
  const trunkMat = worldMat('#4d392c', { roughness: 0.92 });
  const ceramicMat = worldMat('#a9aea4', { roughness: 0.65 });
  const rustCarMat = worldMat(isFrost ? '#4a5d6e' : '#585c62', { metalness: 0.25, roughness: 0.78 });
  const tireMat = worldMat('#1d1e22', { roughness: 0.92 });
  const leafAMat = worldMat(pal.leafA, { side: THREE.DoubleSide, roughness: 0.8 });
  const leafBMat = worldMat(pal.leafB, { side: THREE.DoubleSide, roughness: 0.8 });
  const lanternGlow = worldMat(pal.glow, { emissive: pal.glow, emissiveIntensity: 0.82 });
  const warmWinMat = worldMat('#ffcf86', { emissive: '#ffaa44', emissiveIntensity: 0.65 });
  const cyanWinMat = worldMat('#7ee4ff', { emissive: '#22a8d8', emissiveIntensity: 0.72 });
  const farSkylineMat = worldMat(pal.far, { roughness: 0.92 });
  const kioskMat = worldMat('#ffffff', { map: kioskScreenTex, emissiveMap: kioskScreenTex, emissive: '#9ee2cf', emissiveIntensity: 0.45, roughness: 0.35 });
  const origDarkMat = worldMat('#221f24', { emissive: isFrost ? '#46a4d8' : '#8a4414', emissiveIntensity: 0.3, roughness: 0.3, metalness: 0.38 });

  // 1. Unique 2048x1024 World Ground Plane (Zero tiling repetition!)
  const { mapTex, worldW, worldH, centerX, centerZ } = makeBattlefieldGroundTextures(biomeKey);
  const groundMat = worldMat('#ffffff', { map: mapTex, roughness: isRain ? 0.56 : 0.86 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(worldW, worldH), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(centerX, 0, centerZ);
  ground.receiveShadow = true;
  ground.userData = { ownGeo: true, ownMat: true };
  worldGroup.add(ground);

  // 2. Atmospheric Horizon Sky Backdrop (behind far skyline -> ZERO black void!)
  const skyTex = makeSkyBackdropTexture(biomeKey);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, fog: false, depthWrite: false });
  host.hd2d.prepareWorldMaterial(skyMat);
  const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(110, 34), skyMat);
  skyPlane.position.set(GRID_W * 0.5, 11.5, -24);
  skyPlane.userData = { ownGeo: true, ownMat: true };
  worldGroup.add(skyPlane);

  // 3. Distant Multi-Depth Parallax Skyline (z = -11..-19, catches dreamy HD-2D far bokeh!)
  for (let x = -12; x <= GRID_W + 14; x += 4.2) {
    const idx = Math.round((x + 12) / 4.2);
    const h = 5.5 + hash2(idx, 2, 19) * 9.5;
    const w = 2.4 + hash2(idx, 5, 19) * 2.8;
    const zBack = -12.5 - hash2(idx, 8, 19) * 6.0;
    box(farSkylineMat, x, h * 0.5, zBack, w, h, 2.8);
    if (isCourtyard) {
      // Layered curved pagoda-like roof eaves on distant Lungmen rooftops
      box(trimMat, x, h + 0.3, zBack, w + 0.9, 0.45, 3.2, true);
      box(farSkylineMat, x, h + 1.0, zBack, w * 0.65, 1.0, 2.2);
    } else if (isFrost && idx % 2 === 0) {
      // Distant jagged snow-covered mountain ridge peaks
      inst(coneGeo, copingMat, x, h + 1.6, zBack - 1.2, w * 1.4, 5.2, w * 1.2, 0, idx, 0);
    } else {
      // Rooftop water towers, antennas, cranes & glowing skyline windows
      box(steelMat, x + w * 0.22, h + 0.8, zBack, 0.14, 1.8, 0.14);
      if (idx % 2 === 0) {
        for (let wy = 3.2; wy < h - 1.2; wy += 1.6) {
          box(isRain && idx % 4 === 0 ? cyanWinMat : warmWinMat, x, wy, zBack + 1.44, w * 0.56, 0.32, 0.08);
        }
      }
    }
  }

  // Reusable architectural helpers
  const foliage = (fx, fy, fz, count, sc = 1) => {
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996, r = (0.09 + (i % 4) * 0.12) * sc;
      inst(leafGeo, i % 3 ? leafAMat : leafBMat,
        fx + Math.cos(a) * r, fy, fz + Math.sin(a) * r * 0.65,
        (0.58 + (i % 3) * 0.15) * sc, (0.58 + (i % 5) * 0.15) * sc, 0.74 * sc,
        Math.sin(a) * 0.36, a, Math.cos(a) * 0.36);
    }
  };
  const tree = (tx, ty, tz, scale = 1.0) => {
    inst(cylGeo, trunkMat, tx, ty + 0.95 * scale, tz, 0.24 * scale, 1.9 * scale, 0.24 * scale);
    if (isFrost) {
      // Snow-dusted layered Ursus pine tree!
      for (let tier = 0; tier < 3; tier++) {
        const s = (1.35 - tier * 0.3) * scale;
        inst(coneGeo, tier === 2 ? copingMat : leafAMat, tx, ty + (1.55 + tier * 0.72) * scale, tz, s, 1.25 * scale, s);
      }
    } else {
      // Multi-cluster stylized HD-2D foliage canopy!
      foliage(tx, ty + 1.55 * scale, tz, 18, 1.15 * scale);
      foliage(tx - 0.45 * scale, ty + 1.25 * scale, tz + 0.22 * scale, 10, 0.85 * scale);
      foliage(tx + 0.45 * scale, ty + 1.3 * scale, tz - 0.15 * scale, 10, 0.85 * scale);
    }
  };
  const planter = (px, pz, baseY, low = false) => {
    const h = low ? 0.42 : 0.62;
    box(stoneMat, px, baseY + h * 0.5, pz, 2.0, h, 1.05, true);
    for (const side of [-1, 1]) {
      box(copingMat, px + side * 0.98, baseY + h, pz, 0.16, 0.12, 1.16, true);
      box(copingMat, px, baseY + h, pz + side * 0.5, 1.84, 0.12, 0.15, true);
    }
    box(soilMat, px, baseY + h - 0.04, pz, 1.76, 0.03, 0.86);
    foliage(px, baseY + h - 0.02, pz, low ? 12 : 17, low ? 0.82 : 1.08);
  };
  const parkedArmoredCar = (vx, vz, rotY = 0.16) => {
    // Detailed abandoned Ursus / civilian tactical SUV parked off-lane on the shoulder!
    box(rustCarMat, vx, 0.55, vz, 2.55, 0.65, 1.22, true, rotY);
    box(rustCarMat, vx - Math.cos(rotY) * 0.12, 1.06, vz + Math.sin(rotY) * 0.12, 1.38, 0.52, 1.1, true, rotY);
    box(recessMat, vx - Math.cos(rotY) * 0.12, 1.07, vz + Math.sin(rotY) * 0.12, 1.22, 0.34, 1.14, false, rotY);
    box(steelMat, vx + Math.cos(rotY) * 1.28, 0.42, vz - Math.sin(rotY) * 1.28, 0.16, 0.22, 1.22, true, rotY);
    box(lanternGlow, vx + Math.cos(rotY) * 1.26, 0.62, vz - Math.sin(rotY) * 1.26, 0.08, 0.14, 0.96, false, rotY);
    for (const [ox, oz] of [[-0.78, -0.58], [0.78, -0.58], [-0.78, 0.58], [0.78, 0.58]]) {
      const wx = vx + ox * Math.cos(rotY) - oz * Math.sin(rotY);
      const wz = vz + ox * Math.sin(rotY) + oz * Math.cos(rotY);
      inst(cylGeo, tireMat, wx, 0.28, wz, 0.32, 0.24, 0.32, Math.PI * 0.5, rotY, 0);
    }
  };
  const streetLamp = (lx, lz, facingZ = 1) => {
    inst(cylGeo, steelMat, lx, 2.1, lz, 0.13, 4.2, 0.13);
    box(stoneMat, lx, 0.28, lz, 0.42, 0.56, 0.42, true);
    box(steelMat, lx, 4.18, lz + facingZ * 0.48, 0.14, 0.12, 1.1, true);
    box(recessMat, lx, 4.12, lz + facingZ * 0.92, 0.48, 0.16, 0.42, true);
    box(lanternGlow, lx, 4.01, lz + facingZ * 0.92, 0.38, 0.08, 0.32);
  };

  // 4. Elevated North Stone Terrace + Segmented Road Kerbs (Framing the entire combat avenue!)
  box(stoneMat, GRID_W * 0.5, 0.24, -2.5, GRID_W + 24, 0.48, 3.8);
  for (let x = -8; x <= GRID_W + 10; x += 2.0) {
    box(copingMat, x, 0.52, -0.62, 1.94, 0.11, 0.34, true);
  }
  if (!isCourtyard) {
    // Low beveled stone road kerbs separating sidewalk from central asphalt avenue!
    for (const z of [4.55, 13.45]) {
      for (let x = -6; x <= 19.6; x += 2.0) {
        if (x > 8.2 && x < 10.8) continue; // Gap for zebra crosswalk curb cut!
        box(copingMat, x, 0.045, z, 1.92, 0.09, 0.26, true);
      }
    }
  } else {
    // Cream beveled limestone coping with brass inlay framing the Courtyard quatrefoil plaza!
    for (const z of [2.3, 15.7]) {
      for (let x = 2.6; x <= 28.4; x += 1.6) box(copingMat, x, 0.06, z, 1.54, 0.10, 0.36, true);
      box(brassMat, 15.5, 0.115, z, 26.8, 0.014, 0.03);
    }
  }

  // 5. ASYMMETRIC MID-BACK ARCHITECTURAL LANDMARKS (z = -4.2..-7.5 — Every section tells a story!)
  const addSign = (text, bgHex, fgHex, borderHex, x, y, z, w, h, vertical = false, rotY = 0) => {
    const tex = makeSignboardTexture(text, bgHex, fgHex, borderHex, vertical);
    const mat = worldMat('#ffffff', { map: tex, emissiveMap: tex, emissive: fgHex, emissiveIntensity: isRain ? 0.72 : 0.35, roughness: 0.4 });
    const m = new THREE.Mesh(quadGeo, mat);
    m.position.set(x, y, z);
    m.scale.set(w, h, 1);
    if (rotY) m.rotation.y = rotY;
    m.userData = { ownGeo: false, ownMat: true };
    worldGroup.add(m);
  };

  if (isCourtyard) {
    // Authentic Lungmen Courtyard Colonnade (direct homage to 画面参考.png & src/stage.js!)
    box(wallMat, GRID_W * 0.5, 3.6, -4.6, GRID_W + 24, 7.2, 0.6);
    for (const y of [1.2, 4.0, 4.9, 6.6]) box(trimMat, GRID_W * 0.5, y, -4.2, GRID_W + 24, 0.2, 0.38, true);
    box(wallMat, GRID_W * 0.5, 5.15, -4.0, GRID_W + 24, 0.26, 1.15, true);
    for (let x = -4; x <= GRID_W + 6; x += 5.2) {
      box(wallMat, x, 2.7, -4.05, 0.5, 4.9, 0.54, true);
      box(trimMat, x, 2.7, -3.74, 0.28, 4.4, 0.14, true);
      box(copingMat, x, 0.74, -4.0, 0.68, 0.38, 0.7, true);
      box(brassMat, x, 4.28, -4.0, 0.58, 0.12, 0.6);
      const mid = x + 2.6;
      box(recessMat, mid, 2.6, -4.28, 4.4, 2.5, 0.12);
      box(wallAltMat, mid, 1.1, -4.2, 4.4, 0.9, 0.18, true);
      // Warm hanging courtyard paper lantern!
      box(brassMat, mid, 3.5, -3.55, 0.12, 0.55, 0.4);
      box(recessMat, mid, 3.32, -3.3, 0.48, 0.68, 0.42, true);
      box(lanternGlow, mid, 3.32, -3.07, 0.34, 0.46, 0.04);
    }
    // Lush ornamental courtyard trees & wooden benches along terrace
    for (const tx of [1.5, 11.2, 22.8, 33.0]) tree(tx, 0.5, -2.1, 1.15);
    for (const bx of [6.5, 17.5]) {
      box(wallMat, bx, 0.88, -1.6, 2.8, 0.12, 0.65, true);
      box(wallMat, bx, 1.24, -1.9, 2.8, 0.36, 0.12, true);
      for (const lx of [-1.1, 1.1]) box(recessMat, bx + lx, 0.68, -1.6, 0.14, 0.38, 0.58);
    }
    addSign('灰齐庭院 // 07', '#1f3b3c', '#d8f0dc', '#b99a66', 16.5, 5.75, -3.4, 4.2, 1.2);
  } else if (isRain) {
    // 2-10 LUNGMEN RAINY NIGHT ARCADE — Iconic neon signs, shopfront shutters, market crates & street lanterns!
    for (let x = -2; x <= 34; x += 9.2) {
      const idx = Math.round((x + 2) / 9.2);
      const h = 6.2 + (idx % 2) * 1.4;
      box(idx % 2 ? wallMat : wallAltMat, x, h * 0.5, -5.1, 8.8, h, 3.2, true);
      box(copingMat, x, h + 0.16, -5.1, 9.1, 0.24, 3.5, true);
      // Shopfront metal shutter + colorful slanted rain awning
      box(recessMat, x, 1.85, -3.48, 6.8, 2.2, 0.18);
      box(idx % 2 ? trimMat : steelMat, x, 3.15, -2.95, 7.6, 0.2, 1.35, true, 0, 0.24);
      // Glowing upper apartment windows
      for (const wx of [x - 2.2, x, x + 2.2]) {
        box(recessMat, wx, 4.7, -3.48, 1.4, 1.25, 0.14);
        box((idx + Math.round(wx)) % 2 === 0 ? warmWinMat : cyanWinMat, wx, 4.7, -3.42, 1.15, 0.95, 0.06);
      }
    }
    // Signature vertical glowing Lungmen Neon Signboards right in camera view!
    addSign('龙门茶楼', '#162234', '#56f2ff', '#ff5cc8', 7.2, 3.5, -2.6, 1.15, 3.1, true);
    addSign('龙门医药', '#162c2b', '#6bf7b8', '#2ec4ff', 15.6, 3.6, -2.6, 1.15, 3.1, true);
    addSign('近卫局LGD', '#182034', '#ffd858', '#2ec4ff', 22.8, 3.5, -2.6, 1.2, 3.0, true);
    addSign('24H // 龙门外环', '#1a1e2a', '#ff8ad4', '#56f2ff', 11.4, 2.8, -3.15, 3.6, 0.85);
    // Stacked plastic market crates & glowing soda vending machines along north sidewalk!
    for (const cx of [3.2, 10.2, 18.4]) {
      box(crateMat, cx, 0.34, 1.1, 0.72, 0.68, 0.72, true, 0.12);
      box(trimMat, cx + 0.74, 0.28, 1.22, 0.62, 0.56, 0.62, true, -0.2);
      box(cyanWinMat, cx + 0.1, 0.86, 1.1, 0.52, 0.36, 0.52, true, 0.3);
    }
    for (const lx of [1.2, 9.0, 17.0, 25.0, 33.0]) streetLamp(lx, -1.25, 1);
  } else if (isFrost) {
    // 4-10 FROST OUTPOST — Ursus snow-capped frontier barracks, watchtower, glowing ice spires & pine forest!
    const iceSpireMat = worldMat('#bceaff', { emissive: '#45a8e0', emissiveIntensity: 0.42, roughness: 0.16, metalness: 0.15 });
    // Snow-capped timber & stone Ursus frontier barracks + elevated guard watchtower
    box(wallMat, 2.5, 2.8, -5.2, 11.5, 5.2, 3.4, true);
    box(copingMat, 2.5, 5.55, -5.2, 12.1, 0.45, 3.8, true); // Thick snow cap on roof!
    for (const wx of [-0.5, 2.5, 5.5]) box(warmWinMat, wx, 2.8, -3.45, 1.25, 1.15, 0.1);
    addSign('URSUS // OUTPOST-09', '#202c38', '#d8f4ff', '#7891a6', 2.5, 4.35, -3.42, 4.2, 0.9);
    // Wooden/steel snow watchtower at x = 14.5
    box(stoneMat, 14.5, 2.2, -4.8, 3.4, 4.4, 3.4, true);
    box(wallAltMat, 14.5, 5.4, -4.8, 4.1, 2.2, 4.1, true);
    box(copingMat, 14.5, 6.72, -4.8, 4.6, 0.48, 4.6, true);
    box(warmWinMat, 14.5, 5.3, -2.72, 2.8, 0.75, 0.1);
    // Frozen industrial hangar on East
    box(wallAltMat, 27.5, 3.1, -5.2, 13.0, 5.8, 3.6, true);
    box(copingMat, 27.5, 6.18, -5.2, 13.6, 0.45, 4.0, true);
    box(cyanWinMat, 26.5, 3.2, -3.36, 4.2, 0.9, 0.1);
    // Towering translucent Originium Ice Spires bursting from snowbanks!
    for (const [ix, iz, sc] of [[8.8, -2.0, 1.65], [10.4, -1.7, 1.2], [19.4, -1.9, 1.8], [21.0, -2.1, 1.3], [7.8, 1.05, 1.05], [15.5, 16.9, 1.15]]) {
      inst(coneGeo, iceSpireMat, ix, sc * 0.95, iz, sc * 0.58, sc * 2.1, sc * 0.58, 0.08, ix, -0.1);
      inst(coneGeo, iceSpireMat, ix + 0.48 * sc, sc * 0.58, iz + 0.25, sc * 0.38, sc * 1.3, sc * 0.38, -0.12, ix * 2, 0.16);
    }
    // Dense snow-dusted Ursus pine forest clusters!
    for (const [tx, tz, sc] of [[0.6, -2.0, 1.3], [6.4, -2.2, 1.15], [11.8, -2.3, 1.25], [17.4, -2.1, 1.35], [22.8, -2.2, 1.15], [30.2, -2.1, 1.3]]) {
      tree(tx, 0.5, tz, sc);
    }
    for (const lx of [3.5, 12.5, 21.5, 31.0]) streetLamp(lx, -1.25, 1);
  } else if (isInferno) {
    // JT8-3 CONTROL TOWER ROOFTOP — Shattered Gothic Stone Arches, Collapsed Spires & Blazing Furnaces!
    for (let x = -2; x <= 34; x += 6.2) {
      const broken = (Math.round(x) % 3 === 0);
      const h = broken ? 4.4 : 6.6;
      box(wallMat, x, h * 0.5, -4.6, 1.65, h, 1.85, true);
      box(copingMat, x, 0.85, -4.6, 2.0, 0.55, 2.2, true);
      if (!broken) {
        // Gothic rooftop lintel & jagged spire crown
        box(wallAltMat, x + 3.1, 5.8, -4.6, 5.2, 0.85, 1.5, true);
        box(trimMat, x, h + 0.55, -4.6, 1.25, 1.1, 1.35, true);
      }
      // Glowing embers spilling through broken lower parapet openings
      box(lanternGlow, x + 3.1, 1.3, -5.2, 3.6, 0.55, 0.25);
    }
    // Collapsed concrete rubble slabs along north/south rooftop edge
    for (const [rx, rz, rot] of [[6.5, 1.05, 0.24], [14.2, 1.12, -0.31], [11.4, 16.9, 0.18]]) {
      box(wallAltMat, rx, 0.34, rz, 1.9, 0.65, 1.1, true, rot, 0.12);
      box(stoneMat, rx + 0.8, 0.22, rz + 0.3, 0.9, 0.42, 0.8, true, rot - 0.5);
    }
  } else if (isSteel) {
    // 7-18 CORE STEEL — Heavy Nomadic-City Armored Bulkhead, Overhead Steel Gantries & Originium Reactors!
    box(wallMat, GRID_W * 0.5, 3.4, -5.2, GRID_W + 24, 6.8, 3.0, true);
    for (let x = -2; x <= 34; x += 6.5) {
      // Colossal steel buttress rib & overhead gantry arm
      box(steelMat, x, 3.6, -3.55, 0.9, 6.4, 0.9, true);
      box(brassMat, x, 2.2, -3.05, 0.96, 0.22, 0.14);
      box(steelMat, x, 6.2, -2.2, 0.55, 0.55, 3.2, true);
      // Giant vertical Originium coolant tanks & horizontal pipes
      inst(cylGeo, ceramicMat, x + 3.2, 2.6, -3.65, 1.2, 3.8, 1.2);
      inst(cylGeo, lanternGlow, x + 3.2, 3.0, -3.65, 1.26, 0.24, 1.26);
    }
    inst(cylGeo, brassMat, GRID_W * 0.5, 4.4, -3.3, 0.28, GRID_W + 18, 0.28, 0, 0, Math.PI * 0.5);
    addSign('CHERNOBOG // CORE-07', '#1a1e26', '#ff8248', '#f5c71a', 14.5, 4.9, -3.1, 4.6, 1.0);
    for (const lx of [2.0, 11.0, 20.0, 29.0]) streetLamp(lx, -1.25, 1);
  } else {
    // 0-11 CHERNOBOG RUINS — Asymmetric Ursus Urban Avenue (Corner Ruin, Overpass Viaduct, Transit Shelter, Silos, Wrecked SUV!)
    box(wallMat, -0.2, 3.2, -5.2, 11.2, 6.4, 3.2, true);
    box(copingMat, -0.2, 6.5, -5.2, 11.6, 0.28, 3.5, true);
    box(recessMat, -0.2, 2.0, -3.55, 8.8, 2.2, 0.18);
    box(trimMat, -0.2, 3.22, -3.1, 9.6, 0.22, 1.25, true, 0, 0.22);
    for (const wx of [-3.2, -0.2, 2.8]) {
      box(recessMat, wx, 4.85, -3.56, 1.8, 1.35, 0.16);
      box(wx === -0.2 ? warmWinMat : recessMat, wx, 4.85, -3.52, 1.5, 1.05, 0.08);
      box(copingMat, wx, 4.12, -3.42, 2.0, 0.16, 0.36, true);
    }
    addSign('URSUS // BLOCK-04', '#1d222b', '#f0cf82', '#c29b5b', -0.2, 3.65, -3.45, 3.8, 0.95);

    // Concrete Highway Overpass Viaduct + Bus Shelter
    box(stoneMat, 12.2, 5.2, -5.8, 13.5, 1.15, 3.6, true);
    box(copingMat, 12.2, 5.88, -4.05, 13.6, 0.42, 0.28, true);
    for (const px of [7.6, 16.8]) {
      box(stoneMat, px, 2.55, -4.9, 1.45, 4.5, 1.65, true);
      box(copingMat, px, 0.72, -4.9, 1.75, 0.45, 1.95, true);
      box(brassMat, px, 4.5, -4.05, 1.48, 0.16, 0.12);
    }
    box(wallAltMat, 12.2, 1.95, -6.4, 12.8, 3.4, 0.8);
    box(recessMat, 12.2, 2.1, -5.96, 8.2, 1.8, 0.14);
    box(steelMat, 11.8, 2.55, -2.35, 3.8, 0.14, 1.5, true);
    for (const sx of [10.1, 13.5]) box(steelMat, sx, 1.5, -2.85, 0.14, 2.1, 0.14);
    box(recessMat, 11.8, 1.45, -2.95, 3.5, 1.85, 0.12);
    box(kioskMat, 11.8, 1.5, -2.86, 1.35, 1.25, 0.06);
    box(wallMat, 11.8, 0.86, -2.2, 2.4, 0.12, 0.55, true);

    // Industrial Substation & Silos
    box(wallAltMat, 23.2, 2.9, -5.4, 10.4, 5.4, 3.4, true);
    box(steelMat, 23.2, 5.75, -5.4, 10.8, 0.3, 3.6, true);
    for (const tx of [20.2, 22.0]) {
      inst(cylGeo, ceramicMat, tx, 2.6, -3.55, 1.15, 3.6, 1.15);
      inst(cylGeo, trimMat, tx, 3.2, -3.55, 1.22, 0.24, 1.22);
      inst(cylGeo, steelMat, tx, 4.48, -3.55, 1.0, 0.18, 1.0);
    }
    inst(cylGeo, brassMat, 23.2, 3.9, -3.45, 0.22, 9.6, 0.22, 0, 0, Math.PI * 0.5);
    inst(cylGeo, steelMat, 23.2, 4.35, -3.45, 0.18, 9.6, 0.18, 0, 0, Math.PI * 0.5);
    for (const wx of [24.8, 26.8]) {
      box(recessMat, wx, 3.2, -3.66, 1.4, 1.6, 0.14);
      box(warmWinMat, wx, 3.2, -3.6, 1.15, 1.3, 0.08);
    }

    // Rhodes Island Sector Bulkhead on East
    box(wallMat, 34.5, 3.5, -5.0, 12.2, 6.8, 3.6, true);
    box(trimMat, 34.5, 5.4, -3.18, 12.0, 0.36, 0.24, true);
    box(cyanWinMat, 33.0, 3.9, -3.16, 4.8, 0.65, 0.12);
    inst(cylGeo, steelMat, 31.2, 8.2, -4.4, 0.18, 3.8, 0.18);
    addSign('RHODES // GATE-A', '#151b24', '#6ee0ff', '#0098dc', 33.0, 5.1, -3.1, 4.0, 0.95);

    // Chernobog Street Props: Trees, Abandoned Smoking SUV, Jersey Barriers, Streetlamps & Overhead Cables!
    tree(3.8, 0.5, -2.2, 1.15);
    tree(18.0, 0.5, -2.3, 1.05);
    tree(29.8, 0.5, -2.2, 1.1);
    parkedArmoredCar(8.2, 1.18, -0.18);
    for (const bx of [2.6, 11.4, 15.6]) {
      box(stoneMat, bx, 0.32, 16.85, 1.7, 0.64, 0.42, true, bx === 11.4 ? 0.14 : -0.1);
      box(copingMat, bx, 0.66, 16.85, 1.72, 0.08, 0.3, true, bx === 11.4 ? 0.14 : -0.1);
    }
    planter(15.2, -1.9, 0.5, false);
    planter(26.4, -1.9, 0.5, false);

    const lampXs = [1.0, 9.6, 17.4, 25.4, 33.2];
    for (const lx of lampXs) streetLamp(lx, -1.25, 1);
    const cablePts = [];
    for (let i = 0; i < lampXs.length - 1; i++) {
      const a = lampXs[i], b = lampXs[i + 1];
      for (let s = 0; s < 8; s++) {
        const t0 = s / 8, t1 = (s + 1) / 8;
        const xA = a + (b - a) * t0, xB = a + (b - a) * t1;
        const yA = 4.08 - Math.sin(t0 * Math.PI) * 0.42;
        const yB = 4.08 - Math.sin(t1 * Math.PI) * 0.42;
        cablePts.push(new THREE.Vector3(xA, yA, -1.25), new THREE.Vector3(xB, yB, -1.25));
      }
    }
    const cableGeo = new THREE.BufferGeometry().setFromPoints(cablePts);
    const cableMat = new THREE.LineBasicMaterial({ color: 0x1b1e24, transparent: true, opacity: 0.72 });
    host.hd2d.prepareWorldMaterial(cableMat);
    const cables = new THREE.LineSegments(cableGeo, cableMat);
    cables.userData = { ownGeo: true, ownMat: true };
    worldGroup.add(cables);
  }

  // Architectural Staircases & PRTS Kiosk along North Terrace
  for (const sx of [7.5, 28.4]) {
    for (let i = 0; i < 4; i++) {
      const h = (i + 1) * 0.125;
      box(stoneMat, sx, h * 0.5, -0.05 - i * 0.4, 3.0, h, 0.42);
      box(copingMat, sx, h + 0.02, 0.08 - i * 0.4, 3.04, 0.04, 0.14, true);
    }
    for (const side of [-1.62, 1.62]) box(stoneMat, sx + side, 0.35, -0.7, 0.22, 0.7, 1.68, true);
  }
  const kx = 24.4, kz = -2.1;
  box(recessMat, kx, 0.68, kz, 1.48, 0.24, 0.92, true);
  box(ceramicMat, kx, 1.72, kz, 1.36, 2.04, 0.8, true);
  box(recessMat, kx, 2.02, kz + 0.41, 1.18, 1.24, 0.05, true);
  inst(quadGeo, kioskMat, kx, 2.04, kz + 0.445, 0.96, 1.0, 1);
  box(brassMat, kx, 2.82, kz + 0.04, 1.46, 0.12, 0.98, true);

  // 6. West Checkpoint Abutments & Sandbag Bunkers (grounded, realistic — ZERO red cube on a stick!)
  for (const cz of [2.6, 15.4]) {
    box(stoneMat, -1.8, 0.32, cz, 2.8, 0.64, 3.4, true);
    box(copingMat, -1.8, 0.68, cz, 2.9, 0.12, 3.5, true);
    box(wallMat, -2.0, 2.25, cz, 1.9, 3.0, 2.3, true);
    box(trimMat, -2.0, 3.82, cz, 2.15, 0.24, 2.55, true);
    box(recessMat, -1.03, 2.4, cz, 0.08, 1.25, 1.45);
    box(lanternGlow, -0.99, 3.25, cz, 0.1, 0.2, 0.95);
    for (let sb = 0; sb < 3; sb++) {
      box(sandbagMat, -0.35, 0.16 + sb * 0.21, cz + (cz < 9 ? 1.85 : -1.85) + sb * 0.05, 0.68, 0.21, 1.2, true, 0.14 * (cz < 9 ? 1 : -1));
    }
    box(crateMat, -0.55, 0.35, cz + (cz < 9 ? -1.8 : 1.8), 0.76, 0.7, 0.76, true, 0.22);
  }

  // Subtle grounded Originium crystal rubble clusters along curbs (never floating orange pyramids!)
  if (!isCourtyard) {
    for (const [cx, cz, s] of [[2.4, -0.25, 0.65], [13.8, -0.22, 0.58], [0.2, 14.3, 0.68]]) {
      box(stoneMat, cx, 0.12, cz, 1.05 * s, 0.24 * s, 0.85 * s, true, 0.3);
      inst(octGeo, origDarkMat, cx, 0.36 * s, cz, 0.28 * s, 0.72 * s, 0.28 * s, 0.12, cx, -0.18);
      inst(octGeo, origDarkMat, cx + 0.2 * s, 0.26 * s, cz + 0.14 * s, 0.22 * s, 0.48 * s, 0.22 * s, -0.15, cx * 2, 0.22);
    }
  }

  // 7. East Rhodes Island Rear Bulkhead (x = GRID_W + 2.2)
  box(wallMat, GRID_W + 2.4, 2.3, GRID_H * 0.5, 2.8, 4.6, GRID_H + 3.2, true);
  box(trimMat, GRID_W + 1.05, 2.85, GRID_H * 0.5, 0.45, 0.45, GRID_H + 2.0, true);
  for (const z of [3.5, 9.0, 14.5]) {
    box(recessMat, GRID_W + 0.98, 2.1, z, 0.12, 1.5, 2.2);
    box(cyanWinMat, GRID_W + 0.94, 2.55, z, 0.08, 0.24, 1.6);
  }

  // 8. South Foreground Beveled Stone Kerb, Corner Trees & Low Planters (gorgeous HD-2D foreground blur!)
  box(stoneMat, GRID_W * 0.5, 0.14, GRID_H + 0.85, GRID_W + 22, 0.28, 0.88, true);
  for (let x = -4; x <= GRID_W + 4; x += 2.0) {
    box(copingMat, x, 0.31, GRID_H + 0.85, 1.94, 0.10, 0.64, true);
  }
  for (const px of [3.2, 14.2, 26.2]) planter(px, GRID_H + 1.6, 0.08, true);
  tree(0.2, 0.1, GRID_H + 1.8, 0.95);
  tree(20.5, 0.1, GRID_H + 1.9, 0.9);

  // Flush ALL static diorama meshes into batched InstancedMeshes!
  for (const [geo, byMat] of batches) {
    for (const [mat, mats] of byMat) {
      const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
      mats.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = geo !== leafGeo && mat !== lanternGlow && mat !== kioskMat && mat !== farSkylineMat;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mesh.userData = { ownGeo: false, ownMat: false };
      worldGroup.add(mesh);
    }
  }

  // Grounded iron braziers (Chernobog & Inferno) tucked naturally against the north curb
  if (biomeKey === 'chernobog' || biomeKey === 'inferno') {
    const spots = biomeKey === 'inferno'
      ? [[4.2, -0.35], [13.6, -0.35], [22.2, -0.35], [30.6, -0.35]]
      : [[4.8, -0.35], [14.4, -0.35]];
    for (const [fx, fz] of spots) {
      const bowl = new THREE.Mesh(cylGeo, recessMat);
      bowl.position.set(fx, 0.34, fz);
      bowl.scale.set(0.52, 0.56, 0.52);
      bowl.castShadow = true;
      bowl.receiveShadow = true;
      worldGroup.add(bowl);
      host._addAmbientFlame(fx, 0.52, fz, biomeKey === 'inferno' ? 1.1 : 0.85);
    }
  }

  // Subtle grounded vehicle fire ONLY on Chernobog wrecked SUV!
  if (biomeKey === 'chernobog') {
    host._addAmbientFlame(9.2, 0.78, 1.04, 0.58);
  }

  return { pal, copingMat, sandbagMat, crateMat, ownedMats };
}
