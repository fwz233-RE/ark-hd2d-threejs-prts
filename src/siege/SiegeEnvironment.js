import * as THREE from 'three';
import { buildNormalAndRoughnessFromCanvas, GeoWelder, TILE } from './ArkKit.js';
import { BUILD_MAX_X, BUILD_MIN_X, GRID_H, GRID_W, PITCH_MAX_X, PITCH_MIN_X } from './data.js';

function hash2(x, y, s = 0) {
  let n = Math.imul(x + s * 101, 374761393) ^ Math.imul(y + 31, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// ============================================================================
// 1. 2048x1024 ARKNIGHTS MODULAR TACTICAL STAGE GROUND (ALBEDO + NORMAL + ROUGHNESS)
// Modeled directly after official Arknights stage floors (0-11, 2-10, 4-10, 6-16, 7-18, JT8-3):
// - Physical 1x1 recessed tactical concrete / alloy / stone grid slabs (ZERO fake highway crosswalks!)
// - Yellow-black diagonal caution spawn thresholds on the West enemy entry strip
// - Caution-bracketed hazard tiles & Originium magma/frost fissures in the trap zone (x=11..19)
// - Interlocking Rhodes Island deployment deck plates with subtle '+' & '[H]' inlays in (x=18..34)
// ============================================================================
export function makeBattlefieldGroundTextures(biomeKey) {
  const W = 2048, H = 1024;
  const worldW = 56, worldH = 34;
  const x0 = -10, z0 = -8;
  const toPx = wx => ((wx - x0) / worldW) * W;
  const toPy = wz => ((wz - z0) / worldH) * H;
  const scaleX = W / worldW;
  const scaleY = H / worldH;

  const colC = document.createElement('canvas');
  const hgtC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = hgtC.width = rghC.width = W;
  colC.height = hgtC.height = rghC.height = H;

  const ctx = colC.getContext('2d');
  const hCtx = hgtC.getContext('2d');
  const rCtx = rghC.getContext('2d');

  const isCourtyard = biomeKey === 'courtyard';
  const isFrost = biomeKey === 'frost';
  const isRain = biomeKey === 'lungmen_rain';
  const isInferno = biomeKey === 'inferno';
  const isSteel = biomeKey === 'core_steel';

  const gray = v => {
    const c = Math.max(0, Math.min(255, Math.round(v)));
    return `rgb(${c},${c},${c})`;
  };

  // Base outer apron fill
  ctx.fillStyle = isCourtyard ? '#8e6250'
    : isFrost ? '#788e9f'
      : isRain ? '#343b46'
        : isInferno ? '#2f2626'
          : isSteel ? '#393e46' : '#464a52';
  ctx.fillRect(0, 0, W, H);
  hCtx.fillStyle = gray(145);
  hCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = gray(isRain ? 112 : 196);
  rCtx.fillRect(0, 0, W, H);

  if (isCourtyard) {
    // Authentic Neo-Oriental Lungmen Terracotta Brickwork + Glazed Quatrefoil Plaza (6-16 / 画面参考.png)
    const bricks = ['#b86e58', '#ad6450', '#c47962', '#a35d4b', '#bc735d'];
    const bw = scaleX * 1.0, bh = scaleY * 0.5;
    for (let row = 0; row * bh < H + bh; row++) {
      for (let col = -1; col * bw < W + bw; col++) {
        const bx = col * bw + (row % 2) * (bw * 0.5);
        const by = row * bh;
        ctx.fillStyle = bricks[(col + 7 + row * 3) % bricks.length];
        ctx.fillRect(bx + 1.5, by + 1.5, bw - 3, bh - 3);
        hCtx.fillStyle = gray(172 + (hash2(col, row, 3) - 0.5) * 20);
        hCtx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
        hCtx.strokeStyle = gray(48);
        hCtx.lineWidth = 2.4;
        hCtx.strokeRect(bx + 0.8, by + 0.8, bw - 1.6, bh - 1.6);
        rCtx.fillStyle = gray(168);
        rCtx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
      }
    }

    // Glazed 1x1 Quatrefoil Floral Ceramic Tile Grid across active battlefield (x=2..34, z=1..17)
    const drawQuatrefoil = (c, cx, cy, r) => {
      c.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i * Math.PI) / 20;
        const rad = r * (0.86 + 0.14 * Math.cos(a * 4));
        const vx = cx + Math.cos(a) * rad, vy = cy + Math.sin(a) * rad;
        if (i === 0) c.moveTo(vx, vy); else c.lineTo(vx, vy);
      }
      c.closePath();
    };

    for (let gz = 1; gz < GRID_H - 1; gz++) {
      for (let gx = 2; gx < GRID_W - 2; gx++) {
        const tx = toPx(gx), ty = toPy(gz);
        const tw = scaleX, th = scaleY;
        const cx = tx + tw * 0.5, cy = ty + th * 0.5;
        const radBase = Math.min(tw, th);

        ctx.fillStyle = '#cbb088';
        ctx.fillRect(tx + 1.4, ty + 1.4, tw - 2.8, th - 2.8);
        ctx.strokeStyle = '#6f624e';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(tx + 1.2, ty + 1.2, tw - 2.4, th - 2.4);

        hCtx.fillStyle = gray(188);
        hCtx.fillRect(tx + 2, ty + 2, tw - 4, th - 4);
        hCtx.strokeStyle = gray(44);
        hCtx.lineWidth = 2.6;
        hCtx.strokeRect(tx + 1, ty + 1, tw - 2, th - 2);
        rCtx.fillStyle = gray(96); // Glossy ceramic glaze!
        rCtx.fillRect(tx + 2, ty + 2, tw - 4, th - 4);

        const isRed = (gx + gz) % 2 === 1;
        const glaze = isRed ? ['#a85044', '#b2594b', '#a14b40'][gz % 3] : ['#415d43', '#4a6648', '#3c563e'][gx % 3];
        for (const [rf, fill, hf] of [[0.45, '#55614b', 162], [0.42, '#d8be92', 198], [0.38, glaze, 184]]) {
          drawQuatrefoil(ctx, cx, cy, radBase * rf);
          ctx.fillStyle = fill;
          ctx.fill();
          drawQuatrefoil(hCtx, cx, cy, radBase * rf);
          hCtx.fillStyle = gray(hf);
          hCtx.fill();
        }
      }
    }
  } else {
    // Authentic Arknights 1x1 Modular Tactical Stage Floor Tiles (calm monolithic architectural restraint like 0-11 / 4-10 / 7-18!)
    const tilePalette = isFrost
      ? ['#889eae', '#859bab', '#8ca2b2', '#8398a8', '#8aa0b0']
      : isRain
        ? ['#454f5c', '#434d59', '#485260', '#414b57', '#46505d']
        : isInferno
          ? ['#3b3436', '#393234', '#3e3739', '#373032', '#3c3537']
          : isSteel
            ? ['#4b5057', '#484d54', '#4e535b', '#464b52', '#4c5158']
            : ['#494e57', '#474c54', '#4c515b', '#454a52', '#4a4f58'];

    // Outer non-playable apron grid
    for (let gz = -7; gz <= 25; gz++) {
      for (let gx = -9; gx <= 45; gx++) {
        const tx = toPx(gx), ty = toPy(gz);
        const inArena = gx >= 0 && gx < GRID_W && gz >= 0 && gz < GRID_H;
        // Group subtle tonal variation into 2x2 monolithic precast slabs (eliminates noisy checkerboard!)
        const n = hash2((gx >> 1) + 19, (gz >> 1) + 11, 5);
        const inBuild = inArena && gx >= BUILD_MIN_X && gx <= BUILD_MAX_X;
        const inHazard = inArena && gx >= PITCH_MIN_X && gx < BUILD_MIN_X;

        let baseCol = tilePalette[Math.floor(n * tilePalette.length)];
        if (!inArena) {
          baseCol = isFrost ? '#687c8c' : isInferno ? '#2a2324' : '#353941';
        } else if (inBuild) {
          baseCol = isFrost ? '#91a7b7' : isRain ? '#4c5766' : isInferno ? '#433b3d' : isSteel ? '#525860' : '#515761';
        }

        ctx.fillStyle = baseCol;
        ctx.fillRect(tx, ty, scaleX + 0.5, scaleY + 0.5);

        // Subtle hairline Arknights 1x1 expansion seam (clean & restrained so operators & 3D structures pop!)
        const majorSeamX = (gx % 2 === 0);
        const majorSeamZ = (gz % 2 === 0);
        ctx.strokeStyle = (majorSeamX && majorSeamZ) ? 'rgba(16, 19, 24, 0.36)' : 'rgba(16, 19, 24, 0.22)';
        ctx.lineWidth = 1.25;
        ctx.strokeRect(tx + 0.5, ty + 0.5, scaleX - 1.0, scaleY - 1.0);

        const hVal = inArena ? (inBuild ? 176 : 170) + Math.floor((n - 0.5) * 8) : 152;
        hCtx.fillStyle = gray(hVal);
        hCtx.fillRect(tx + 1.2, ty + 1.2, scaleX - 2.4, scaleY - 2.4);
        hCtx.strokeStyle = gray(majorSeamX || majorSeamZ ? 88 : 116);
        hCtx.lineWidth = 1.8;
        hCtx.strokeRect(tx + 0.6, ty + 0.6, scaleX - 1.2, scaleY - 1.2);

        const rVal = isRain ? (inBuild ? 92 : 106) : (inBuild ? 156 : 184);
        rCtx.fillStyle = gray(rVal + Math.floor((n - 0.5) * 14));
        rCtx.fillRect(tx + 1.2, ty + 1.2, scaleX - 2.4, scaleY - 2.4);

        if (!inArena) continue;

        // A. Western Enemy Spawn Threshold Caution Stripes (0-11 top-right & 7-18 right side!)
        if (gx <= 1 && gz >= 4 && gz <= 13) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(tx + 3, ty + 3, scaleX - 6, scaleY - 6);
          ctx.clip();
          ctx.fillStyle = '#252930';
          ctx.fillRect(tx + 3, ty + 3, scaleX - 6, scaleY - 6);
          ctx.fillStyle = 'rgba(218, 162, 42, 0.66)';
          for (let d = -scaleY; d < scaleX + scaleY; d += 14) {
            ctx.beginPath();
            ctx.moveTo(tx + d, ty);
            ctx.lineTo(tx + d + 7, ty);
            ctx.lineTo(tx + d + 7 - scaleY, ty + scaleY);
            ctx.lineTo(tx + d - scaleY, ty + scaleY);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        }

        // B. Curated Arknights Special Terrain Caution-Framed Tiles right in the frontline fire-killzone (x = 16..18, z = 5..12, like 7-18!)
        if (inHazard && gx >= 15 && gx <= 17 && gz >= 5 && gz <= 12 && ((gx === 15 || gx === 17) && (gz === 5 || gz === 12))) {
          ctx.save();
          ctx.strokeStyle = isFrost ? 'rgba(185, 224, 248, 0.34)' : 'rgba(222, 172, 56, 0.38)';
          ctx.lineWidth = 2.0;
          ctx.setLineDash([7, 5]);
          ctx.strokeRect(tx + 5, ty + 5, scaleX - 10, scaleY - 10);
          ctx.restore();
        }

        // C. Authentic 2-10 Cyan '+' Tactical Deployment Cross Inlays on key courtyard rally tiles!
        if (inBuild && (gx === 23 || gx === 27) && (gz === 6 || gz === 11)) {
          ctx.strokeStyle = 'rgba(26, 32, 40, 0.36)';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(tx + 5, ty + 5, scaleX - 10, scaleY - 10);
          ctx.fillStyle = 'rgba(54, 198, 244, 0.38)';
          const cx = tx + scaleX * 0.5, cy = ty + scaleY * 0.5;
          ctx.fillRect(cx - 6.5, cy - 1.6, 13, 3.2);
          ctx.fillRect(cx - 1.6, cy - 6.5, 3.2, 13);
        }
      }
    }

    // Authentic JT8-3 Helipad '[H]' & Sector Stencil Markings (subtle architectural diegetic paint)
    ctx.save();
    ctx.strokeStyle = 'rgba(218, 226, 236, 0.16)';
    ctx.fillStyle = 'rgba(218, 226, 236, 0.15)';
    ctx.lineWidth = 3.5;
    const hx = toPx(32.5), hy = toPy(9.0), hr = scaleX * 1.35;
    ctx.strokeRect(hx - hr, hy - hr, hr * 2, hr * 2);
    ctx.fillRect(hx - hr * 0.48, hy - hr * 0.55, 5, hr * 1.1);
    ctx.fillRect(hx + hr * 0.48 - 5, hy - hr * 0.55, 5, hr * 1.1);
    ctx.fillRect(hx - hr * 0.48, hy - 2.5, hr * 0.96, 5);
    ctx.restore();

    // Authentic 2-10 Yellow Perimeter Safety Trim Lines along North (z=0.3) and South (z=17.7) edges
    if (isRain || isSteel || biomeKey === 'chernobog') {
      ctx.fillStyle = isRain ? 'rgba(235, 196, 42, 0.58)' : 'rgba(225, 174, 46, 0.42)';
      ctx.fillRect(toPx(0.2), toPy(0.22), toPx(34.8) - toPx(0.2), 3.5);
      ctx.fillRect(toPx(0.2), toPy(GRID_H - 0.34), toPx(34.8) - toPx(0.2), 3.5);
    }

    // Biome-Authentic Tactical Fissures (7-18 & JT8-3 glowing amber Originium cracks / 4-10 frost cracks / 2-10 wet puddles!)
    const crackCount = (isInferno || isSteel) ? 18 : isFrost ? 14 : 10;
    for (let i = 0; i < crackCount; i++) {
      let cx = toPx(2.0 + hash2(i, 1, 37) * 28.0);
      let cy = toPy(1.5 + hash2(i, 2, 37) * 15.0);
      ctx.beginPath();
      hCtx.beginPath();
      ctx.moveTo(cx, cy);
      hCtx.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += (hash2(i * 9 + s, 4, 37) - 0.48) * 44;
        cy += (hash2(i * 9 + s, 7, 37) - 0.48) * 36;
        ctx.lineTo(cx, cy);
        hCtx.lineTo(cx, cy);
      }
      hCtx.strokeStyle = gray(18);
      hCtx.lineWidth = 3.6;
      hCtx.stroke();

      if (isInferno || isSteel) {
        // 7-18 / JT8-3 Glowing golden-amber Originium ground fissures!
        ctx.strokeStyle = 'rgba(24, 16, 14, 0.85)';
        ctx.lineWidth = 4.6;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 132, 28, 0.78)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 224, 128, 0.65)';
        ctx.lineWidth = 1.0;
        ctx.stroke();
      } else if (isFrost) {
        ctx.strokeStyle = 'rgba(26, 36, 48, 0.68)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(180, 236, 255, 0.45)';
        ctx.lineWidth = 1.0;
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(16, 18, 22, 0.55)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
    }

    // Rain-slicked specular puddles on 2-10 Lungmen Rainy Night / Frost snowdrifts on 4-10!
    if (isRain || isFrost) {
      for (let i = 0; i < 20; i++) {
        const wx = 1 + hash2(i, 5, 53) * 32;
        const wz = 1 + hash2(i, 9, 53) * 16;
        const rx = (0.9 + hash2(i, 13, 53) * 1.8) * scaleX;
        const ry = rx * 0.65;
        const gx = toPx(wx), gy = toPy(wz);
        if (isRain) {
          const rg = rCtx.createRadialGradient(gx, gy, rx * 0.1, gx, gy, rx);
          rg.addColorStop(0, gray(26)); // Mirror-wet puddle roughness!
          rg.addColorStop(0.75, gray(48));
          rg.addColorStop(1, 'rgba(96,96,96,0)');
          rCtx.fillStyle = rg;
          rCtx.beginPath(); rCtx.ellipse(gx, gy, rx, ry, 0, 0, Math.PI * 2); rCtx.fill();

          const cg = ctx.createRadialGradient(gx, gy, rx * 0.1, gx, gy, rx);
          cg.addColorStop(0, i % 2 ? 'rgba(64, 178, 224, 0.18)' : 'rgba(255, 118, 188, 0.14)');
          cg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = cg;
          ctx.beginPath(); ctx.ellipse(gx, gy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        } else {
          const sg = ctx.createRadialGradient(gx, gy, rx * 0.1, gx, gy, rx);
          sg.addColorStop(0, 'rgba(232, 244, 255, 0.42)');
          sg.addColorStop(0.65, 'rgba(210, 230, 246, 0.18)');
          sg.addColorStop(1, 'rgba(210, 230, 246, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath(); ctx.ellipse(gx, gy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }

  // Soft baked ambient occlusion along North (z=0) & South (z=18) stage bulkheads
  const northAO = ctx.createLinearGradient(0, toPy(-0.6), 0, toPy(1.8));
  northAO.addColorStop(0, 'rgba(8, 10, 14, 0.54)');
  northAO.addColorStop(1, 'rgba(8, 10, 14, 0)');
  ctx.fillStyle = northAO;
  ctx.fillRect(0, toPy(-0.6), W, 2.4 * scaleY);

  const southAO = ctx.createLinearGradient(0, toPy(GRID_H + 0.6), 0, toPy(GRID_H - 1.6));
  southAO.addColorStop(0, 'rgba(8, 10, 14, 0.48)');
  southAO.addColorStop(1, 'rgba(8, 10, 14, 0)');
  ctx.fillStyle = southAO;
  ctx.fillRect(0, toPy(GRID_H - 1.6), W, 2.2 * scaleY);

  // Crisp recessed tactical sector demarcation channels at PITCH_MIN_X (x=11) & BUILD_MIN_X (x=18)
  const drawSectorLine = (wx, colStr) => {
    const px = toPx(wx);
    ctx.save();
    ctx.strokeStyle = colStr;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([12, 9]);
    ctx.beginPath();
    ctx.moveTo(px, toPy(0.25));
    ctx.lineTo(px, toPy(GRID_H - 0.25));
    ctx.stroke();
    ctx.restore();
  };
  drawSectorLine(PITCH_MIN_X, 'rgba(235, 168, 44, 0.42)');
  drawSectorLine(BUILD_MIN_X, 'rgba(54, 198, 240, 0.48)');

  const mapTex = new THREE.CanvasTexture(colC);
  mapTex.colorSpace = THREE.SRGBColorSpace;
  mapTex.anisotropy = 4;
  mapTex.needsUpdate = true;

  const { normalTex, roughTex } = buildNormalAndRoughnessFromCanvas(hgtC, rghC, 2.15, 1, 1);
  return {
    mapTex,
    normalTex,
    roughTex,
    worldW,
    worldH,
    centerX: x0 + worldW * 0.5,
    centerZ: z0 + worldH * 0.5,
  };
}

export function makeSkyBackdropTexture(biomeKey) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  if (biomeKey === 'courtyard') {
    g.addColorStop(0, '#364458'); g.addColorStop(0.55, '#6e6360'); g.addColorStop(1, '#c9936c');
  } else if (biomeKey === 'frost') {
    g.addColorStop(0, '#1c2836'); g.addColorStop(0.55, '#374d62'); g.addColorStop(1, '#7896ae');
  } else if (biomeKey === 'lungmen_rain') {
    g.addColorStop(0, '#101520'); g.addColorStop(0.55, '#1d283a'); g.addColorStop(1, '#334254');
  } else if (biomeKey === 'inferno') {
    g.addColorStop(0, '#181012'); g.addColorStop(0.5, '#471d18'); g.addColorStop(1, '#a84220');
  } else if (biomeKey === 'core_steel') {
    g.addColorStop(0, '#161920'); g.addColorStop(0.55, '#2a2f39'); g.addColorStop(1, '#524844');
  } else {
    g.addColorStop(0, '#1d212a'); g.addColorStop(0.55, '#383840'); g.addColorStop(1, '#785e4e');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 12; i++) {
    const cx = hash2(i, 1, 51) * 512, cy = 76 + hash2(i, 2, 51) * 124;
    const rx = 65 + hash2(i, 3, 51) * 120, ry = 18 + hash2(i, 4, 51) * 28;
    const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cg.addColorStop(0, biomeKey === 'inferno' ? 'rgba(255,115,48,0.22)' : 'rgba(245,228,208,0.13)');
    cg.addColorStop(1, 'rgba(245,228,208,0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeSignboardTexture(text, bgHex, fgHex, borderHex, vertical = false) {
  const c = document.createElement('canvas');
  c.width = vertical ? 96 : 320;
  c.height = vertical ? 288 : 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, c.width - 10, c.height - 10);
  ctx.fillStyle = fgHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (vertical) {
    ctx.font = '900 40px "Microsoft YaHei", sans-serif';
    const chars = [...text];
    const step = (c.height - 44) / Math.max(1, chars.length);
    chars.forEach((ch, idx) => ctx.fillText(ch, c.width * 0.5, 32 + idx * step + step * 0.35));
  } else {
    ctx.font = '900 32px Bahnschrift, "Microsoft YaHei", sans-serif';
    ctx.fillText(text, c.width * 0.5, c.height * 0.52);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// 2. AUTHENTIC ARKNIGHTS 6-BIOME 3D STAGE DIORAMA BUILDER
// Welds hundreds of chamfered Arknights architectural components into just
// 1 PBR Mesh + 1 Emissive Mesh (+ curved foliage instancing in Courtyard)!
// ============================================================================
export function buildBiomeDiorama(host, biomeKey) {
  const { worldGroup, quadGeo, leafGeo } = host;
  const { pbrMat, emissiveMat } = host.arkKit;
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

  // 1. 2048x1024 Normal-Mapped & Roughness-Mapped Tactical Stage Floor!
  const { mapTex, normalTex, roughTex, worldW, worldH, centerX, centerZ } = makeBattlefieldGroundTextures(biomeKey);
  const groundMat = worldMat('#ffffff', {
    map: mapTex,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: roughTex,
    roughness: 1.0,
    metalness: isSteel ? 0.22 : isRain ? 0.14 : 0.06,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(worldW, worldH), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(centerX, 0, centerZ);
  ground.receiveShadow = true;
  ground.userData = { ownGeo: true, ownMat: true, extraTex: [normalTex, roughTex] };
  worldGroup.add(ground);

  // 2. Atmospheric Horizon Sky Backdrop
  const skyTex = makeSkyBackdropTexture(biomeKey);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, fog: false, depthWrite: false });
  host.hd2d.prepareWorldMaterial(skyMat);
  const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(116, 36), skyMat);
  skyPlane.position.set(GRID_W * 0.5, 12.0, -24.5);
  skyPlane.userData = { ownGeo: true, ownMat: true };
  worldGroup.add(skyPlane);

  const w = new GeoWelder();
  const em = new GeoWelder();
  const addGlow = (x, y, z, sx, sy, sz, hex, ry = 0) => {
    em.chamferBox(x, y, z, sx, sy, sz, 0.008, hex, TILE.PLAIN_METAL, ry);
  };
  const addSign = (text, bgHex, fgHex, borderHex, x, y, z, sw, sh, vertical = false, rotY = 0) => {
    const tex = makeSignboardTexture(text, bgHex, fgHex, borderHex, vertical);
    const mat = worldMat('#ffffff', {
      map: tex, emissiveMap: tex, emissive: fgHex,
      emissiveIntensity: isRain ? 0.78 : 0.42, roughness: 0.36,
    });
    const m = new THREE.Mesh(quadGeo, mat);
    m.position.set(x, y, z);
    m.scale.set(sw, sh, 1);
    if (rotY) m.rotation.y = rotY;
    m.userData = { ownGeo: false, ownMat: true };
    worldGroup.add(m);
  };

  // Biome structural color language
  const pal = isCourtyard
    ? { dark: '#243635', wall: '#633c39', wallAlt: '#7e4d45', stone: '#8b7e7a', coping: '#d8bc92', accent: '#b99a66', far: '#363742', glow: '#ffe0a2' }
    : isFrost
      ? { dark: '#273442', wall: '#556778', wallAlt: '#6c8092', stone: '#8da2b2', coping: '#dceaf6', accent: '#79b8dc', far: '#283848', glow: '#ccf0ff' }
      : isRain
        ? { dark: '#1e242f', wall: '#37404e', wallAlt: '#4a3d42', stone: '#586270', coping: '#98a3b0', accent: '#e5b228', far: '#18202e', glow: '#5ef0ff' }
        : isInferno
          ? { dark: '#1d1617', wall: '#3e3233', wallAlt: '#523b37', stone: '#5d4f4e', coping: '#8c7264', accent: '#e08928', far: '#281818', glow: '#ff8a34' }
          : isSteel
            ? { dark: '#20242c', wall: '#3d434d', wallAlt: '#505763', stone: '#676f7a', coping: '#a0aab6', accent: '#d89f32', far: '#1f232c', glow: '#ffa23c' }
            : { dark: '#232830', wall: '#464c56', wallAlt: '#5b626e', stone: '#787f8a', coping: '#aeb6c2', accent: '#dfa228', far: '#2c303a', glow: '#ffd68c' };

  // 3. Distant Multi-Depth Parallax Mobile-City Skyline (z = -12.5 .. -19.5, blurred into dreamy HD-2D bokeh!)
  for (let x = -12; x <= GRID_W + 14; x += 4.4) {
    const idx = Math.round((x + 12) / 4.4);
    const h = 5.8 + hash2(idx, 2, 19) * 9.6;
    const bw = 2.6 + hash2(idx, 5, 19) * 2.6;
    const zBack = -13.0 - hash2(idx, 8, 19) * 6.0;
    w.slopedPrism(x, h * 0.5, zBack, bw, 2.8, bw * 0.92, 2.5, h, 0.08, pal.far, TILE.HEAVY_ARMOR);
    if (isCourtyard) {
      w.slopedPrism(x, h + 0.28, zBack, bw + 0.9, 3.2, bw * 0.72, 2.4, 0.48, 0.04, pal.wall, TILE.ROOF_SLATE);
    } else if (isFrost && idx % 2 === 0) {
      w.cylinder(x, h + 2.0, zBack - 1.2, 0.05, bw * 0.85, 4.8, 6, pal.coping, TILE.CONCRETE, 0, idx, 0, false);
    } else {
      if (idx % 3 === 0) {
        // Distant mobile-city crane tower silhouette
        w.trussBay(x + bw * 0.2, h + 1.4, zBack, 0.85, 2.8, 0.85, 0.09, pal.accent, true);
      }
      if (idx % 2 === 0) {
        for (let wy = 3.4; wy < h - 1.2; wy += 1.7) {
          addGlow(x, wy, zBack + 1.38, bw * 0.52, 0.26, 0.08, isRain && idx % 4 === 0 ? '#4ce8ff' : '#ffbe68');
        }
      }
    }
  }

  // 4. Universal Arknights 3D Tactical Stage Perimeter Bulkheads (North z < 0, South z > 18, West x < 0, East x > 36)
  // North Elevated Tactical Catwalk & Sunken Storm Trenches (0-11, 6-16, 7-18, JT8-3 style!)
  w.chamferBox(GRID_W * 0.5, 0.34, -2.3, GRID_W + 24, 0.68, 3.6, 0.05, pal.stone, isCourtyard ? TILE.ASHLAR : TILE.CONCRETE);
  for (let x = -6; x <= GRID_W + 8; x += 3.0) {
    // Chamfered perimeter curb modules + sunken dark steel ventilation grates along z = -0.36
    w.chamferBox(x, 0.72, -0.66, 2.86, 0.14, 0.42, 0.025, pal.coping, TILE.CONCRETE);
    if (!isCourtyard && Math.abs(x - 8) > 2 && Math.abs(x - 28) > 2) {
      w.chamferBox(x + 1.5, 0.04, -0.26, 1.35, 0.08, 0.44, 0.015, pal.dark, TILE.TAR_GRATE);
    }
  }
  // Stepped Tactical Access Ramps / Stairs on North Catwalk
  for (const sx of [8.0, 28.0]) {
    for (let i = 0; i < 4; i++) {
      const sh = (i + 1) * 0.17;
      w.chamferBox(sx, sh * 0.5, -0.02 - i * 0.36, 2.6, sh, 0.38, 0.02, pal.coping, TILE.CONCRETE);
    }
    w.guardrail(sx - 1.35, 0.68, -1.45, sx - 1.35, -0.05, 0.36, pal.accent, pal.dark);
    w.guardrail(sx + 1.35, 0.68, -1.45, sx + 1.35, -0.05, 0.36, pal.accent, pal.dark);
  }

  // South Foreground 3D Stage Parapet Bulkhead (catches gorgeous HD-2D near-lens bokeh, like 0-11, 2-10, 4-10, 7-18!)
  w.chamferBox(GRID_W * 0.5, 0.24, GRID_H + 1.15, GRID_W + 22, 0.48, 1.65, 0.04, pal.wall, TILE.HEAVY_ARMOR);
  for (let x = -2; x <= GRID_W + 2; x += 3.0) {
    w.chamferBox(x, 0.52, GRID_H + 0.52, 2.86, 0.12, 0.38, 0.02, pal.coping, TILE.CONCRETE);
  }

  // West Enemy Entry Bulkhead Framing (x = -2.2, framing the 3D Red Enemy Spawn Portals!)
  for (const cz of [2.4, 15.6]) {
    w.slopedPrism(-2.1, 1.55, cz, 2.8, 3.6, 2.4, 3.2, 3.1, 0.06, pal.wall, TILE.HEAVY_ARMOR);
    w.chamferBox(-2.1, 3.18, cz, 2.6, 0.18, 3.4, 0.03, pal.coping, TILE.CONCRETE);
    w.chamferBox(-0.72, 0.24, cz, 0.18, 0.42, 2.8, 0.02, pal.accent, TILE.HAZARD);
    // Ursus / Lungmen armored surveillance camera & warning beacon overlooking spawn lanes (0-11 left red box!)
    w.chamferBox(-0.62, 2.45, cz + (cz < 9 ? 1.2 : -1.2), 0.46, 0.16, 0.18, 0.015, pal.coping, TILE.TECH_PANEL, 0.3 * (cz < 9 ? 1 : -1));
    addGlow(-0.68, 2.75, cz, 0.08, 0.16, 1.4, '#ff4238');
  }

  // East Rhodes Island Landship Docking Bulkhead (x = GRID_W + 2.2)
  w.slopedPrism(GRID_W + 2.3, 2.2, GRID_H * 0.5, 2.8, GRID_H + 3.6, 2.4, GRID_H + 3.2, 4.4, 0.06, pal.dark, TILE.HEAVY_ARMOR);
  for (const z of [3.5, 9.0, 14.5]) {
    w.chamferBox(GRID_W + 0.96, 1.9, z, 0.22, 1.6, 2.4, 0.025, pal.coping, TILE.RHODES_WHITE);
    addGlow(GRID_W + 0.84, 2.35, z, 0.06, 0.18, 1.75, '#2ec8ff');
  }

  // 5. BIOME-SPECIFIC CANONICAL ARKNIGHTS STAGE ARCHITECTURE!
  const foliageSpots = [];

  if (isCourtyard) {
    // 6-16 / 画面参考.png: Neo-Oriental Lungmen Glazed Courtyard Colonnade, Umbrella, Vending Kiosks & Trees!
    w.chamferBox(GRID_W * 0.5, 3.6, -4.6, GRID_W + 24, 5.8, 0.65, 0.04, '#5a3634', TILE.RHODES_WHITE);
    // Stepped overhanging oriental timber & slate roof eaves!
    w.slopedPrism(GRID_W * 0.5, 6.65, -4.2, GRID_W + 25, 2.2, GRID_W + 23.5, 1.2, 0.55, 0.04, '#2a363b', TILE.ROOF_SLATE);
    w.chamferBox(GRID_W * 0.5, 6.28, -3.5, GRID_W + 25, 0.18, 0.42, 0.025, '#8c3c36', TILE.WOOD_SLAT);

    for (let x = -3; x <= GRID_W + 5; x += 5.0) {
      // Chamfered vermilion pillars with dressed stone plinths & brass capitals
      w.slopedPrism(x, 0.92, -3.95, 0.72, 0.72, 0.58, 0.58, 0.48, 0.03, pal.coping, TILE.ASHLAR);
      w.chamferBox(x, 3.45, -3.95, 0.46, 4.6, 0.48, 0.03, '#7e3834', TILE.WOOD_SLAT);
      w.chamferBox(x, 5.65, -3.95, 0.64, 0.22, 0.66, 0.025, pal.accent, TILE.PLAIN_METAL);

      const mid = x + 2.5;
      // Recessed dark-glass arcade bay + crimson side drapes + warm hanging brass lantern!
      w.chamferBox(mid, 3.1, -4.25, 4.1, 3.4, 0.14, 0.02, '#1d2d2e', TILE.TECH_PANEL);
      w.chamferBox(mid, 1.15, -4.15, 4.2, 0.85, 0.24, 0.025, '#68403c', TILE.WOOD_SLAT);
      for (const side of [-1.55, 1.55]) {
        w.chamferBox(mid + side, 3.2, -4.14, 0.55, 2.8, 0.12, 0.02, '#8e3230', TILE.SANDBAG);
      }
      // Hanging warm courtyard lantern
      w.chamferBox(mid, 4.45, -3.45, 0.10, 0.52, 0.55, 0.012, pal.accent, TILE.PLAIN_METAL);
      w.slopedPrism(mid, 4.02, -3.22, 0.46, 0.46, 0.54, 0.54, 0.66, 0.025, '#263636', TILE.PLAIN_METAL);
      addGlow(mid, 4.02, -3.22, 0.34, 0.48, 0.34, '#ffdca0');
    }

    // Two-tone Lungmen Vending Kiosks + Folded Cream Patio Umbrellas + Slatted Benches (faithful to 画面参考.png!)
    for (const kx of [4.2, 23.8]) {
      w.chamferBox(kx, 0.82, -2.35, 1.56, 0.28, 0.96, 0.025, '#8a929a', TILE.CONCRETE);
      w.chamferBox(kx, 1.92, -2.35, 1.38, 1.95, 0.82, 0.035, '#e2e6ea', TILE.RHODES_WHITE);
      w.chamferBox(kx, 1.32, -1.92, 1.22, 0.62, 0.08, 0.015, '#354856', TILE.TECH_PANEL);
      addGlow(kx - 0.14, 2.18, -1.92, 0.84, 0.88, 0.05, '#a8f0dc');
      addGlow(kx + 0.44, 2.18, -1.92, 0.18, 0.62, 0.05, '#ffb85c');
    }
    for (const ux of [13.5, 31.5]) {
      // Folded cream café patio umbrella on brass pole
      w.cylinder(ux, 0.74, -2.1, 0.32, 0.36, 0.12, 12, '#3a4048', TILE.PLAIN_METAL);
      w.cylinder(ux, 1.95, -2.1, 0.04, 0.045, 2.4, 10, pal.accent, TILE.PLAIN_METAL);
      w.cylinder(ux, 2.35, -2.1, 0.08, 0.38, 1.65, 10, '#efe6d5', TILE.SANDBAG);
    }
    for (const bx of [9.8, 18.8]) {
      w.chamferBox(bx, 0.96, -1.85, 2.4, 0.10, 0.62, 0.018, '#6e453c', TILE.WOOD_SLAT);
      w.chamferBox(bx, 1.30, -2.12, 2.4, 0.36, 0.10, 0.018, '#6e453c', TILE.WOOD_SLAT);
      for (const lx of [-0.95, 0.95]) w.chamferBox(bx + lx, 0.78, -1.85, 0.12, 0.34, 0.56, 0.012, '#243032', TILE.PLAIN_METAL);
    }
    for (const tx of [1.6, 15.8, 33.2]) {
      w.chamferBox(tx, 0.96, -2.4, 1.85, 0.56, 1.05, 0.03, pal.stone, TILE.ASHLAR);
      w.chamferBox(tx, 1.26, -2.4, 1.96, 0.10, 1.16, 0.02, pal.coping, TILE.CONCRETE);
      foliageSpots.push([tx, 1.24, -2.4, 18, 1.15]);
    }
    for (const px of [4.5, 16.5, 28.5]) {
      w.chamferBox(px, 0.68, GRID_H + 1.15, 1.85, 0.44, 0.96, 0.025, pal.stone, TILE.ASHLAR);
      foliageSpots.push([px, 0.90, GRID_H + 1.15, 13, 0.92]);
    }
    addSign('灰齐庭院 // 07', '#1c3536', '#d8f2e0', '#b99a66', 18.0, 5.55, -3.55, 4.2, 1.1);

  } else if (isRain) {
    // 2-10 LUNGMEN RAINY NIGHT ROOFTOP: Giant 7-blade HVAC Turbine Banks, Black Steel Scaffolding & Neon Signs!
    // Iconic 2-10 Foreground & Flank Giant Industrial Exhaust Fan Units!
    for (const fx of [3.5, 10.5, 17.5, 25.5, 32.5]) {
      w.hvacFanUnit(fx, 0.78, GRID_H + 1.25, 1.85, 1.25, 1.35, '#6d7784', '#232832', '#c8d2de', 'top');
    }
    for (const fz of [6.2, 11.8]) {
      w.hvacFanUnit(-2.0, 0.92, fz, 1.55, 0.95, 1.55, '#6d7784', '#232832', '#c8d2de', 'top');
    }
    // 2-10 Open Black-Steel High-Ground Scaffolding Cages + Shopfront Arcades + Slanted Rain Awnings along North!
    for (let x = -1; x <= 35; x += 9.0) {
      const idx = Math.round((x + 1) / 9.0);
      const bh = 5.8 + (idx % 2) * 1.2;
      w.chamferBox(x, bh * 0.5, -5.0, 8.4, bh, 3.0, 0.06, idx % 2 ? '#343d4b' : '#43383e', TILE.HEAVY_ARMOR);
      w.chamferBox(x, 1.85, -3.42, 6.4, 2.2, 0.20, 0.02, '#1c222c', TILE.CORRUGATED);
      // Slanted corrugated shop rain awning
      w.chamferBox(x, 3.12, -2.85, 7.2, 0.16, 1.35, 0.02, idx % 2 ? '#8c3c38' : '#2d6278', TILE.CORRUGATED, 0, 0.25, 0);
      // Black steel scaffolding frame bay in front of terrace (exact 2-10 upper-center truss!)
      w.trussBay(x + 3.1, 1.75, -2.15, 2.1, 2.15, 1.65, 0.09, '#232832', true);
      w.ladder(x + 4.2, 0.68, 2.8, -1.32, 0.34, 0, '#e5b228');
      for (const wx of [x - 2.2, x, x + 2.2]) {
        addGlow(wx, 4.55, -3.45, 1.18, 0.92, 0.06, (idx + Math.round(wx)) % 2 === 0 ? '#56ecff' : '#ffbe68');
      }
    }
    addSign('龙门茶楼', '#131d2e', '#56f2ff', '#ff5cc8', 6.8, 3.6, -2.45, 1.15, 3.1, true);
    addSign('龙门医药', '#132828', '#6bf7b8', '#2ec4ff', 15.8, 3.7, -2.45, 1.15, 3.1, true);
    addSign('近卫局LGD', '#161e32', '#ffd858', '#2ec4ff', 24.8, 3.6, -2.45, 1.2, 3.0, true);
    addSign('LUNGMEN // OUTER RING B2', '#171b26', '#ff8ad4', '#56f2ff', 11.4, 2.85, -3.1, 4.2, 0.85);

  } else if (isFrost) {
    // 4-10 & 6-16 URSUS FROST OUTPOST: Snow-Capped Chipped Concrete Bastions, Steel Cage Frames & Giant Ice-Originium Spires!
    const ICE_CRYSTAL = '#9adfff';
    const ICE_GLOW = '#4ec4ff';
    // 6-16 Corrugated Ursus Sheet-Metal Shanties + AC Units + Snow-Capped Concrete Bulkheads along North!
    for (let x = 0; x <= 33; x += 11.0) {
      w.slopedPrism(x + 2, 2.7, -5.0, 9.8, 3.2, 9.4, 3.0, 5.0, 0.06, '#4d5e70', TILE.CORRUGATED);
      // Thick chamfered snow cap on roof
      w.chamferBox(x + 2, 5.36, -5.0, 10.2, 0.38, 3.45, 0.05, '#e2eef8', TILE.CONCRETE);
      w.hvacFanUnit(x - 0.8, 2.4, -3.28, 0.95, 0.72, 0.38, '#7d90a2', '#263340', '#dceaf6', 'front');
      for (const wx of [x + 1.0, x + 4.2]) {
        addGlow(wx, 2.9, -3.36, 1.15, 0.92, 0.06, '#ffd28e');
      }
      // Hanging icicles under roof eaves (6-16 top detail!)
      for (let ic = 0; ic < 7; ic++) {
        w.cylinder(x - 2.2 + ic * 1.4, 4.92, -3.32, 0.06, 0.004, 0.56 + (ic % 3) * 0.22, 5, '#dceeff', TILE.ORIGINIUM, 0, 0, 0, false);
      }
    }
    // 4-10 & 6-16 Iconic Open Galvanized-Steel Square Truss Cages & Raised [T] Frost Blocks along Perimeter!
    for (const tx of [2.5, 13.5, 24.5, 33.5]) {
      w.slopedPrism(tx, 1.18, -2.1, 1.95, 1.95, 1.65, 1.65, 1.05, 0.04, '#7d92a4', TILE.CONCRETE);
      w.chamferBox(tx, 1.74, -2.1, 1.72, 0.14, 1.72, 0.03, '#e4f0fa', TILE.CONCRETE);
      w.trussBay(tx + 2.4, 1.32, -2.1, 1.45, 1.28, 1.45, 0.075, '#b8cad8', true);
    }
    w.trussBay(32.5, 1.1, GRID_H + 1.15, 1.65, 1.25, 1.45, 0.075, '#b8cad8', true);

    // 4-10 Towering Translucent Cyan Originium Ice Crystal Spires bursting at West & East flanks!
    for (const [ix, iy, iz, sc] of [[-0.9, 0.05, 5.2, 1.55], [-0.8, 0.05, 12.8, 1.45], [9.8, 0.68, -1.9, 1.4], [20.5, 0.68, -1.8, 1.5], [14.5, 0.45, GRID_H + 1.1, 1.25]]) {
      w.originiumCluster(ix, iy, iz, sc, 6, Math.round(ix * 7 + iz), ICE_CRYSTAL, ICE_GLOW, '#56697a');
      addGlow(ix, iy + 0.45 * sc, iz, 0.28 * sc, 0.65 * sc, 0.28 * sc, '#58d4ff', 0.35);
    }
    addSign('URSUS // SECTOR 4-10', '#1d2936', '#d8f4ff', '#79b8dc', 8.2, 3.85, -3.32, 4.0, 0.9);

  } else if (isInferno) {
    // JT8-3 CONTROL TOWER ROOFTOP: Central Blast Furnace Bulkhead, Yellow Crane Lattice Towers & Cyan Coolant Pipe Banks!
    // Central monumental Chernobog Control Tower furnace core with glowing copper-orange vertical radiator fins (JT8-3 top-center!)
    w.slopedPrism(17.5, 4.2, -5.2, 10.6, 3.8, 9.2, 3.2, 8.4, 0.08, '#2d2628', TILE.HEAVY_ARMOR);
    for (let rx = 14.5; rx <= 20.5; rx += 0.75) {
      w.chamferBox(rx, 4.2, -3.32, 0.24, 5.6, 0.28, 0.02, '#9e4c24', TILE.PLAIN_METAL);
      addGlow(rx, 3.8, -3.18, 0.12, 4.2, 0.05, '#ff7420');
    }
    // JT8-3 Signature Yellow Lattice Crane Towers on flanks & foreground!
    for (const [cx, cy, cz, ch] of [[4.2, 2.3, -2.2, 3.4], [27.2, 2.6, -2.2, 4.0], [31.5, 2.1, -4.4, 4.6], [7.5, 1.35, GRID_H + 1.2, 1.9], [28.5, 1.35, GRID_H + 1.2, 1.9]]) {
      w.trussBay(cx, cy, cz, 1.85, ch, 1.85, 0.095, '#dfa028', true);
    }
    // JT8-3 Signature Glowing Electric-Cyan Coolant Heat-Exchanger Pipe Modules!
    for (const [hx, hz] of [[9.8, -2.0], [23.2, -2.0]]) {
      w.chamferBox(hx, 1.05, hz, 3.2, 0.75, 1.65, 0.03, '#282e38', TILE.TECH_PANEL);
      addGlow(hx, 1.02, hz + 0.82, 2.6, 0.36, 0.08, '#38e2ff');
      for (const px of [-0.9, 0, 0.9]) {
        w.cylinder(hx + px, 1.56, hz, 0.11, 0.11, 1.25, 12, '#9aa6b4', TILE.PLAIN_METAL, Math.PI * 0.5);
      }
      w.guardrail(hx - 1.5, 1.42, hz + 0.78, hx + 1.5, hz + 0.78, 0.32, '#697483', '#232830');
    }
    // JT8-3 Octagonal Amber-Rimmed Thermal Exhaust Vents + Blazing Originium Cauldrons!
    for (const vx of [13.8, 21.5]) {
      w.slopedPrism(vx, 0.76, GRID_H + 1.1, 1.55, 1.45, 1.35, 1.25, 0.62, 0.04, '#3c3436', TILE.HEAVY_ARMOR);
      addGlow(vx, 1.09, GRID_H + 1.1, 1.18, 0.06, 1.08, '#ff7b24');
    }
    for (const [fx, fz] of [[5.8, -0.55], [15.2, -0.55], [25.0, -0.55]]) {
      w.cylinder(fx, 0.38, fz, 0.46, 0.36, 0.58, 10, '#251e20', TILE.HEAVY_ARMOR);
      host._addAmbientFlame(fx, 0.58, fz, 1.05);
    }

  } else if (isSteel) {
    // 7-18 CORE STEEL (PATRIOT): Brutalist Ursus Colonnade with Crimson Vertical Banners, Stepped Sloped Bunkers & Giant Gold-Black Originium Eruptions!
    w.chamferBox(GRID_W * 0.5, 3.8, -5.0, GRID_W + 24, 6.8, 2.8, 0.06, '#363b44', TILE.HEAVY_ARMOR);
    for (let x = 0; x <= 34; x += 4.5) {
      // Brutalist recessed Ursus concrete piers + vertical crimson military banners (exact 7-18 top wall!)
      w.chamferBox(x, 3.6, -3.55, 0.85, 6.2, 0.75, 0.03, '#4c525d', TILE.CONCRETE);
      if (Math.round(x / 4.5) % 2 === 0) {
        w.chamferBox(x + 2.25, 3.9, -3.58, 0.78, 3.4, 0.08, 0.01, '#8c2824', TILE.SANDBAG);
      }
    }
    // 7-18 Signature 2x2 Stepped Sloped Dark-Iron Bunker Pyramids with Red-Framed Exhaust Grates!
    for (const bx of [11.5, 13.4, 23.5, 25.4]) {
      w.slopedPrism(bx, 1.32, -2.15, 1.78, 1.78, 1.08, 1.08, 1.28, 0.04, '#32363f', TILE.HEAVY_ARMOR);
      w.chamferBox(bx, 1.98, -2.15, 0.96, 0.08, 0.96, 0.015, '#7e2e2a', TILE.TAR_GRATE);
    }
    // 7-18 Colossal Black-and-Glowing-Amber Originium Crystal Clusters bursting through concrete!
    for (const [ox, oy, oz, sc] of [[2.8, 0.68, -2.1, 1.85], [30.8, 0.68, -2.1, 1.75], [-0.85, 0.05, 9.0, 1.65], [16.5, 0.45, GRID_H + 1.15, 1.35]]) {
      w.originiumCluster(ox, oy, oz, sc, 7, Math.round(ox * 11 + oz), '#1a171c', '#f59b23', '#38383e');
      addGlow(ox, oy + 0.42 * sc, oz, 0.24 * sc, 0.72 * sc, 0.24 * sc, '#ff9d24', 0.5);
    }
    addSign('CHERNOBOG // CORE 7-18', '#191c24', '#ff9b38', '#d89f32', 18.0, 5.3, -3.45, 4.6, 1.0);

  } else {
    // 0-11 CHERNOBOG BREAKOUT: Yellow Crane Lattice Towers, White Pressurized Gas Tank, High-Ground Guardrails & Ursus Bulkheads!
    // West Ursus industrial warehouse shutter bay & tactical map billboard (exact 0-11 left edge!)
    w.slopedPrism(2.5, 3.1, -5.0, 10.5, 3.2, 10.1, 3.0, 5.6, 0.06, '#454b55', TILE.HEAVY_ARMOR);
    w.chamferBox(2.5, 2.0, -3.35, 6.8, 2.4, 0.18, 0.02, '#242932', TILE.VENT_LOUVER);
    addSign('CHERNOBOG // SECTOR 0-11', '#1c222b', '#f2c864', '#dfa228', 2.5, 4.25, -3.32, 4.4, 0.95);

    // Central elevated precast concrete high-ground walkway with yellow tubular stanchion posts (exact 0-11 upper-center!)
    w.chamferBox(15.5, 1.18, -2.2, 9.6, 1.0, 2.1, 0.04, '#8d95a2', TILE.CONCRETE);
    w.guardrail(11.0, 1.68, -1.25, 20.0, -1.25, 0.38, '#dfa228', '#2c323c', true);
    w.slopedPrism(16.5, 3.2, -5.2, 12.4, 3.0, 11.8, 2.8, 5.8, 0.06, '#525864', TILE.CONCRETE);
    for (const wx of [12.8, 16.5, 20.2]) {
      addGlow(wx, 3.8, -3.65, 1.35, 0.85, 0.06, wx === 16.5 ? '#ffca7a' : '#4ec8f0');
    }

    // 0-11 Iconic White Horizontal Pressurized Cylindrical Gas Tank with dark steel straps + Yellow Lattice Crane Towers!
    w.chamferBox(29.8, 1.25, -2.3, 6.8, 1.15, 2.4, 0.04, '#4c525e', TILE.HEAVY_ARMOR);
    w.cylinder(27.8, 2.22, -2.3, 0.48, 0.48, 2.4, 16, '#e2e7ef', TILE.PLAIN_METAL, 0, 0, Math.PI * 0.5);
    for (const sx of [27.1, 28.5]) {
      w.cylinder(sx, 2.22, -2.3, 0.51, 0.51, 0.16, 16, '#232830', TILE.PLAIN_METAL, 0, 0, Math.PI * 0.5);
    }
    // 0-11 Yellow Steel Crane Lattice Towers (North-East & South-East foreground!)
    w.trussBay(31.4, 3.15, -2.2, 2.1, 2.7, 2.1, 0.10, '#dfa228', true);
    w.trussBay(24.5, 1.45, GRID_H + 1.2, 3.2, 1.95, 1.55, 0.10, '#dfa228', true);

    // Grounded Originium crystal shards & Ursus concrete barriers along perimeter
    for (const [ox, oz, sc] of [[6.2, -0.35, 0.85], [21.8, -0.35, 0.78], [4.5, GRID_H + 0.95, 0.9]]) {
      w.originiumCluster(ox, 0.35, oz, sc, 5, Math.round(ox * 5), '#1d1920', '#e88424', '#464a52');
    }
    for (const [fx, fz] of [[8.8, -0.48], [22.8, -0.48]]) {
      w.cylinder(fx, 0.36, fz, 0.42, 0.34, 0.52, 10, '#252830', TILE.HEAVY_ARMOR);
      host._addAmbientFlame(fx, 0.54, fz, 0.82);
    }
  }

  // Flush the ENTIRE static 3D Arknights stage architecture into 1 single PBR draw call + 1 Emissive draw call!
  const stageMesh = new THREE.Mesh(w.build(), pbrMat);
  stageMesh.castShadow = true;
  stageMesh.receiveShadow = true;
  stageMesh.matrixAutoUpdate = false;
  stageMesh.updateMatrix();
  stageMesh.userData = { ownGeo: true, ownMat: false };
  worldGroup.add(stageMesh);

  if (em.vertCount > 0) {
    const glowMesh = new THREE.Mesh(em.build(), emissiveMat);
    glowMesh.matrixAutoUpdate = false;
    glowMesh.updateMatrix();
    glowMesh.userData = { ownGeo: true, ownMat: false };
    worldGroup.add(glowMesh);
  }

  // Curved 8-triangle lush botanical planters for Courtyard biome
  if (foliageSpots.length > 0) {
    const leafMatA = worldMat('#3e5c38', { side: THREE.DoubleSide, roughness: 0.78 });
    const leafMatB = worldMat('#6e844c', { side: THREE.DoubleSide, roughness: 0.78 });
    const matsA = [], matsB = [];
    const dummy = new THREE.Object3D();
    for (const [fx, fy, fz, count, sc] of foliageSpots) {
      for (let i = 0; i < count; i++) {
        const a = i * 2.39996, r = (0.09 + (i % 4) * 0.12) * sc;
        dummy.position.set(fx + Math.cos(a) * r, fy, fz + Math.sin(a) * r * 0.65);
        dummy.rotation.set(Math.sin(a) * 0.36, a, Math.cos(a) * 0.36);
        dummy.scale.set((0.58 + (i % 3) * 0.15) * sc, (0.58 + (i % 5) * 0.15) * sc, 0.74 * sc);
        dummy.updateMatrix();
        (i % 3 ? matsA : matsB).push(dummy.matrix.clone());
      }
    }
    for (const [mat, list] of [[leafMatA, matsA], [leafMatB, matsB]]) {
      if (!list.length) continue;
      const inst = new THREE.InstancedMesh(leafGeo, mat, list.length);
      list.forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.receiveShadow = true;
      inst.instanceMatrix.needsUpdate = true;
      inst.matrixAutoUpdate = false;
      inst.updateMatrix();
      worldGroup.add(inst);
    }
  }

  return { pal, ownedMats };
}
