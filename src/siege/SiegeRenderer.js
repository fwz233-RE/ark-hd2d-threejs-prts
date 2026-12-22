import * as THREE from 'three';
import { acesFilmic, HD2DRenderer } from '../HD2DRenderer.js';
import {
  BIOMES, BUILD_MAX_X, BUILD_MIN_X, GRID_H, GRID_W, PITCH_MAX_X, PITCH_MIN_X, STAR_TIERS, STRUCTURES,
} from './data.js';
import { buildBiomeDiorama, makePitchPuddleTexture } from './SiegeEnvironment.js';
import { SiegeSpineBank } from './SiegeSpine.js';

const WALL_TOP_Y = 1.38;
const MAX_PARTICLES = 260;

function seededNoise(x, y, s = 0) {
  let n = Math.imul(x + s * 101, 374761393) ^ Math.imul(y + 31, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function makeGroundTexture(biome, biomeKey, isRelief = false) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (biome.tilePattern) {
    // Authentic warm terracotta running-bond brickwork (from stage.js / 画面参考.png)!
    ctx.fillStyle = isRelief ? '#383838' : '#8c7e6c';
    ctx.fillRect(0, 0, size, size);
    const colors = ['#bd7560', '#b86c58', '#cb8269', '#ad6656', '#c17c65'];
    const bw = size / 4, bh = size / 8;
    for (let row = 0; row < 8; row++) {
      for (let col = -1; col < 4; col++) {
        const x = col * bw + (row % 2) * bw * 0.5, y = row * bh;
        const tone = 148 + Math.floor(seededNoise(col + 2, row, 1) * 20);
        ctx.fillStyle = isRelief ? `rgb(${tone},${tone},${tone})` : colors[(col + 5 + row * 3) % colors.length];
        ctx.fillRect(x + 3, y + 3, bw - 6, bh - 6);
        ctx.strokeStyle = isRelief ? '#c8c8c8' : '#deb294';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x + 4, y + 4, bw - 8, bh - 8);
        ctx.fillStyle = isRelief ? '#646464' : '#925a4e';
        ctx.fillRect(x + 5, y + bh - 6, bw - 10, 2);
      }
    }
  } else {
    // Staggered weathered ashlar stone / urban concrete paving with organic per-stone tone variation!
    ctx.fillStyle = isRelief ? '#3b3b3b' : '#3a3e45';
    ctx.fillRect(0, 0, size, size);
    const palette = biomeKey === 'frost'
      ? ['#9cb0be', '#91a5b4', '#a5b9c7', '#899ead', '#98acb9']
      : biomeKey === 'lungmen_rain'
        ? ['#6e564f', '#644d48', '#775e56', '#5d4743', '#69524c']
        : biomeKey === 'inferno'
          ? ['#57443f', '#4e3c38', '#604b44', '#473633', '#53403b']
          : biomeKey === 'core_steel'
            ? ['#525760', '#4a4f58', '#595f69', '#454a52', '#4f545d']
            : ['#6e6c69', '#656360', '#76736e', '#5f5d5a', '#6a6864']; // Warm weathered Chernobog stone!
    const bw = size / 4, bh = size / 4;
    for (let row = 0; row < 4; row++) {
      for (let col = -1; col < 5; col++) {
        const x = col * bw + (row % 2) * bw * 0.5, y = row * bh;
        const tone = 138 + Math.floor(seededNoise(col + 4, row + 1, 5) * 24);
        ctx.fillStyle = isRelief ? `rgb(${tone},${tone},${tone})` : palette[(col + 7 + row * 3) % palette.length];
        ctx.fillRect(x + 2.5, y + 2.5, bw - 5, bh - 5);
        // Subtle top-left sunlit stone bevel & bottom shadow reveal
        ctx.fillStyle = isRelief ? '#b8b8b8' : 'rgba(255,244,230,0.09)';
        ctx.fillRect(x + 3.5, y + 3.5, bw - 7, 2.5);
        ctx.fillStyle = isRelief ? '#555555' : 'rgba(18,16,20,0.16)';
        ctx.fillRect(x + 3.5, y + bh - 5.5, bw - 7, 2.5);
        if (biomeKey === 'frost' && !isRelief && seededNoise(col + 3, row, 11) > 0.45) {
          const g = ctx.createRadialGradient(x + bw * 0.5, y + bh * 0.5, 4, x + bw * 0.5, y + bh * 0.5, bw * 0.46);
          g.addColorStop(0, 'rgba(235,246,255,0.24)');
          g.addColorStop(1, 'rgba(235,246,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x, y, bw, bh);
        }
      }
    }
  }

  // Organic hairline weathering cracks & inferno magma veins
  const crackCount = biomeKey === 'inferno' ? 12 : 6;
  for (let i = 0; i < crackCount; i++) {
    let cx = seededNoise(i, 11, 3) * size;
    let cy = seededNoise(i, 19, 3) * size;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 4; s++) {
      cx += (seededNoise(i * 7 + s, 5, 9) - 0.5) * 42;
      cy += (seededNoise(i * 7 + s, 8, 9) - 0.5) * 42;
      ctx.lineTo(cx, cy);
    }
    if (biomeKey === 'inferno' && !isRelief) {
      ctx.strokeStyle = 'rgba(255,95,28,0.42)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    } else {
      ctx.strokeStyle = isRelief ? '#404040' : 'rgba(20,18,18,0.16)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  }

  // Warm clay/stone mineral patina grain
  for (let i = 0; i < 3600; i++) {
    const px = Math.floor(seededNoise(i, 1, 7) * size), py = Math.floor(seededNoise(i, 2, 7) * size);
    const light = seededNoise(i, 3, 7) > 0.55;
    ctx.fillStyle = isRelief ? (light ? '#b8b8b8' : '#707070')
      : (light ? 'rgba(245,228,200,0.09)' : 'rgba(26,22,20,0.09)');
    ctx.fillRect(px, py, 1.5, 1.5);
  }

  if (isRelief) {
    const rgba = ctx.getImageData(0, 0, size, size).data;
    const red = new Uint8Array(size * size);
    for (let i = 0, j = 0; i < red.length; i++, j += 4) red[i] = rgba[j];
    const tex = new THREE.DataTexture(red, size, size, THREE.RedFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.repeat.set(9, 5);
    tex.needsUpdate = true;
    return tex;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 5);
  tex.anisotropy = 2;
  return tex;
}

// Ornate quatrefoil glazed courtyard inlay texture (faithful to 画面参考.png & src/stage.js)!
function makeCourtyardInlayTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#776d59';
  ctx.fillRect(0, 0, size, size);
  const cell = size / 4;
  const quatrefoil = (r) => {
    ctx.beginPath();
    for (let i = 0; i <= 64; i++) {
      const a = (i * Math.PI) / 32;
      const rad = r * (0.86 + 0.14 * Math.cos(a * 4));
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      ctx.save();
      ctx.translate((col + 0.5) * cell, (row + 0.5) * cell);
      ctx.fillStyle = '#cbb087';
      ctx.fillRect(-cell / 2 + 2, -cell / 2 + 2, cell - 4, cell - 4);
      ctx.strokeStyle = '#918260';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-cell / 2 + 5, -cell / 2 + 5, cell - 10, cell - 10);
      const isRed = (row + col) % 2;
      const fill = isRed ? '#a95145' : '#405c42';
      for (const [r, colStr] of [[0.47, '#54604a'], [0.45, '#d6bc90'], [0.43, '#927757'], [0.415, '#d6bc90'], [0.395, fill]]) {
        quatrefoil(cell * r); ctx.fillStyle = colStr; ctx.fill();
      }
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.anisotropy = 2;
  return tex;
}

// Weathered urban avenue asphalt texture with subtle dashed center markings & tire wear!
function makeBoulevardTexture(biomeKey) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = biomeKey === 'frost' ? '#708392' : biomeKey === 'inferno' ? '#3d302d' : '#43474f';
  ctx.fillRect(0, 0, 512, 256);
  // Subtle wheel tracks
  ctx.fillStyle = 'rgba(18,20,24,0.18)';
  ctx.fillRect(0, 56, 512, 34);
  ctx.fillRect(0, 166, 512, 34);
  // Edge curb gutters
  ctx.fillStyle = 'rgba(20,22,26,0.32)';
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 246, 512, 10);
  // Worn tactical center lane dashes
  ctx.fillStyle = biomeKey === 'frost' ? 'rgba(225,240,250,0.35)' : 'rgba(232,194,104,0.38)';
  for (let x = 24; x < 512; x += 96) ctx.fillRect(x, 123, 46, 8);
  // Asphalt aggregate grain
  for (let i = 0; i < 2400; i++) {
    const px = Math.floor(seededNoise(i, 4, 17) * 512), py = Math.floor(seededNoise(i, 9, 17) * 256);
    ctx.fillStyle = seededNoise(i, 2, 17) > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(px, py, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = 2;
  return tex;
}

// PRTS field kiosk screen texture for terrace dressing (inspired by stage.js!)
function makeKioskScreenTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b363a';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#a8e2cf';
  ctx.fillRect(16, 16, 224, 34);
  ctx.fillStyle = '#1f4448';
  ctx.font = 'bold 18px Bahnschrift, sans-serif';
  ctx.fillText('RHODES // PRTS', 28, 39);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = ['#62b8aa', '#d6a456', '#c8726a', '#5da5c8'][i];
    ctx.fillRect(20 + (i % 2) * 112, 68 + Math.floor(i / 2) * 80, 98, 62);
    ctx.fillStyle = 'rgba(240,248,250,0.75)';
    ctx.fillRect(30 + (i % 2) * 112, 114 + Math.floor(i / 2) * 80, 62, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHazardStripTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#181b20';
  ctx.fillRect(0, 0, 64, 256);
  ctx.fillStyle = '#e8b62c';
  for (let y = -64; y < 320; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(64, y + 26);
    ctx.lineTo(64, y + 40);
    ctx.lineTo(0, y + 14);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 9);
  return tex;
}

// Arknights-style scrolling red enemy route chevron texture for wave-prep warnings!
function makeRouteArrowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  // Subtle red track glow
  const bg = ctx.createLinearGradient(0, 0, 0, 64);
  bg.addColorStop(0, 'rgba(255,40,40,0)');
  bg.addColorStop(0.5, 'rgba(255,45,45,0.22)');
  bg.addColorStop(1, 'rgba(255,40,40,0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 64);

  // Crisp glowing forward chevrons (>>>)
  for (const ox of [18, 76]) {
    ctx.beginPath();
    ctx.moveTo(ox, 12);
    ctx.lineTo(ox + 26, 32);
    ctx.lineTo(ox, 52);
    ctx.lineTo(ox + 12, 52);
    ctx.lineTo(ox + 38, 32);
    ctx.lineTo(ox + 12, 12);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 82, 72, 0.92)';
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 1);
  return tex;
}

// Procedural Rhodes Island fortification wall texture (intact & battle-damaged with blast cracks).
function makeRhodesWallTexture(baseHex, accentHex, damaged = false) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Masonry / armored panel seams
  ctx.strokeStyle = 'rgba(14,17,22,0.45)';
  ctx.lineWidth = 3;
  for (let y = 0; y < 256; y += 64) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    const off = (y / 64) % 2 ? 64 : 0;
    for (let x = off; x < 256; x += 128) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 64); ctx.stroke();
    }
  }
  // Upper highlight bevels & panel rivets
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let y = 2; y < 256; y += 64) ctx.fillRect(0, y, 256, 4);
  ctx.fillStyle = 'rgba(12,15,20,0.45)';
  for (let y = 12; y < 256; y += 64) {
    for (let x = 12; x < 256; x += 64) ctx.fillRect(x, y, 5, 5);
  }
  // Rhodes Island industrial tactical stripe + diamond stencil
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.72;
  ctx.fillRect(0, 108, 256, 14);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(240,245,250,0.65)';
  ctx.beginPath();
  ctx.moveTo(128, 84); ctx.lineTo(148, 104); ctx.lineTo(128, 124); ctx.lineTo(108, 104);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#181c22';
  ctx.beginPath();
  ctx.moveTo(128, 92); ctx.lineTo(140, 104); ctx.lineTo(128, 116); ctx.lineTo(116, 104);
  ctx.closePath();
  ctx.fill();

  if (damaged) {
    // Dark blast scorch patches & jagged structural fractures!
    const g = ctx.createRadialGradient(120, 130, 10, 120, 130, 110);
    g.addColorStop(0, 'rgba(10,8,10,0.78)');
    g.addColorStop(0.6, 'rgba(25,18,14,0.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = '#0c0e12';
    ctx.lineWidth = 4;
    for (const [sx, sy] of [[42, 40], [160, 110], [88, 180], [200, 60]]) {
      ctx.beginPath();
      let cx = sx, cy = sy;
      ctx.moveTo(cx, cy);
      for (let k = 0; k < 5; k++) {
        cx += (seededNoise(sx + k, sy, 4) - 0.5) * 65;
        cy += (seededNoise(sy + k, sx, 4) - 0.35) * 55;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Procedural Rhodes Island armored hull plating texture for Keep, Towers, Dorms & Workshops!
function makeRhodesHullTexture(baseHex, accentHex, damaged = false) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Clean modular steel panel grid
  ctx.strokeStyle = 'rgba(8,10,14,0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, 244, 244);
  ctx.beginPath();
  ctx.moveTo(128, 6); ctx.lineTo(128, 250);
  ctx.moveTo(6, 128); ctx.lineTo(250, 128);
  ctx.stroke();

  // Industrial ventilation louvers on top-right panel
  ctx.fillStyle = 'rgba(10,12,16,0.65)';
  for (let i = 0; i < 6; i++) ctx.fillRect(148, 24 + i * 14, 82, 7);

  // Diagonal caution bar along bottom edge
  ctx.fillStyle = '#15181e';
  ctx.fillRect(6, 214, 244, 34);
  ctx.fillStyle = accentHex;
  for (let x = -20; x < 260; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 248); ctx.lineTo(x + 14, 214); ctx.lineTo(x + 24, 214); ctx.lineTo(x + 10, 248);
    ctx.closePath();
    ctx.fill();
  }

  // Rhodes Island tactical stencil "RI-01" & emblem on left panel
  ctx.fillStyle = 'rgba(240,246,255,0.82)';
  ctx.font = 'bold 28px Bahnschrift, sans-serif';
  ctx.fillText('RI-01', 22, 68);
  ctx.fillStyle = accentHex;
  ctx.fillRect(22, 80, 74, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(22, 150, 88, 42);

  if (damaged) {
    const g = ctx.createRadialGradient(135, 118, 12, 135, 118, 115);
    g.addColorStop(0, 'rgba(12,8,8,0.82)');
    g.addColorStop(0.55, 'rgba(40,18,12,0.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = '#090b0e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(40, 30); ctx.lineTo(105, 92); ctx.lineTo(148, 126); ctx.lineTo(212, 195);
    ctx.moveTo(148, 126); ctx.lineTo(95, 198);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(14,12,18,0.72)');
  g.addColorStop(0.6, 'rgba(14,12,18,0.30)');
  g.addColorStop(1, 'rgba(14,12,18,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function makeGlowTexture(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,160,60,0.45)', outer = 'rgba(255,80,10,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0, inner);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Crisp crescent blade slash texture for melee sword/guard/hero swings!
function makeSlashArcTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.save();
  ctx.translate(64, 64);
  // Outer sweeping glow arc
  for (let pass = 0; pass < 3; pass++) {
    ctx.beginPath();
    const rOut = 54 - pass * 2;
    const rIn = 34 + pass * 4;
    ctx.arc(0, 0, rOut, -Math.PI * 0.44, Math.PI * 0.44, false);
    ctx.arc(-8, 0, rIn, Math.PI * 0.4, -Math.PI * 0.4, true);
    ctx.closePath();
    ctx.fillStyle = pass === 0 ? 'rgba(255,255,255,0.28)' : pass === 1 ? 'rgba(255,255,255,0.68)' : 'rgba(255,255,255,0.98)';
    ctx.fill();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Geometric Rhodes Island / Originium Arts casting circle texture!
function makeCastCircleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.translate(64, 64);
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, Math.PI * 2);
  ctx.stroke();

  // Inscribed hexagon + diamond
  ctx.beginPath();
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const px = Math.cos(a) * 48, py = Math.sin(a) * 48;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -34); ctx.lineTo(34, 0); ctx.lineTo(0, 34); ctx.lineTo(-34, 0); ctx.closePath();
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Sharp piercing thrust / muzzle burst texture!
function makeThrustTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 32, 128, 32);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
  g.addColorStop(0.82, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(4, 32);
  ctx.lineTo(96, 10);
  ctx.lineTo(126, 32);
  ctx.lineTo(96, 54);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Cinema-grade procedural HD-2D flame shader: rich crimson -> vivid orange -> golden yellow
// with white-hot base core and curling embers. Uses normal alpha blending so stacked burning
// pitch tiles stay vividly orange/gold instead of blowing out to flat white!
function createFireMaterial(sharedTimeUniform, phase = 0, intensity = 1.0) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    toneMapped: false,
    uniforms: {
      uTime: sharedTimeUniform,
      uPhase: { value: phase },
      uIntensity: { value: intensity },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform float uPhase;
      uniform float uIntensity;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        v += 0.54 * noise(p);
        v += 0.30 * noise(p * 2.2 + vec2(3.1, -1.7));
        v += 0.16 * noise(p * 4.5 + vec2(-2.4, 4.2));
        return v;
      }

      void main() {
        float t = uTime * 4.1 + uPhase * 6.2831;
        float sway = sin(vUv.y * 6.0 - t * 1.45) * 0.12 * vUv.y;
        vec2 p = vec2((vUv.x - 0.5 + sway) * 2.25, vUv.y);
        float n = fbm(vec2(p.x * 2.4, p.y * 2.9 - t * 1.05));
        float n2 = noise(vec2(p.x * 4.8 + uPhase * 3.0, p.y * 5.6 - t * 1.85));

        // Sculpted licking flame silhouette (wide base, tapering curling tips)
        float width = mix(0.86, 0.07, pow(clamp(vUv.y, 0.0, 1.0), 0.78));
        float dist = abs(p.x) / max(0.07, width);
        float shape = (1.0 - dist * dist) * smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.42, 0.98, vUv.y));
        float flame = shape * 1.32 + (n - 0.44) * 0.92 + (n2 - 0.5) * 0.34;

        // Soft smoky dark-orange rim + crisp glowing flame interior
        float outerMask = smoothstep(0.14, 0.42, flame);
        if (outerMask < 0.02) discard;

        vec3 colSmoke  = vec3(0.24, 0.06, 0.03);
        vec3 colRed    = vec3(0.92, 0.16, 0.03);
        vec3 colOrange = vec3(1.00, 0.48, 0.06);
        vec3 colGold   = vec3(1.00, 0.84, 0.22);
        vec3 colCore   = vec3(1.00, 0.98, 0.82);

        float heat = clamp(flame * 0.92 - vUv.y * 0.42, 0.0, 1.0);
        vec3 col = mix(colSmoke, colRed, smoothstep(0.08, 0.26, heat));
        col = mix(col, colOrange, smoothstep(0.26, 0.52, heat));
        col = mix(col, colGold, smoothstep(0.52, 0.78, heat));
        col = mix(col, colCore, smoothstep(0.78, 0.98, heat));

        float alpha = outerMask * (0.94 - vUv.y * 0.22);
        gl_FragColor = vec4(col * uIntensity, alpha);
      }
    `,
  });
}

// High-efficiency HD-2D 3D Battlefield Renderer built on top of HD2DRenderer.
export class SiegeRenderer {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, container.clientWidth / Math.max(1, container.clientHeight), 0.2, 120);
    this.renderer = new THREE.WebGLRenderer({
      antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || innerWidth, container.clientHeight || innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    container.appendChild(this.renderer.domElement);

    // Crisp lightweight 2D overlay canvas for floating damage numbers, CRITs, +LMD, and skill callouts!
    this.hudCanvas = document.createElement('canvas');
    this.hudCanvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:3;';
    container.appendChild(this.hudCanvas);
    this.hudCtx = this.hudCanvas.getContext('2d');
    this._projVec = new THREE.Vector3();

    // Camera pan/zoom state (grid X = world X [0..36], grid Y = world Z [0..18]).
    this.panX = 20.5;
    this.panZ = 9.0;
    this.zoom = 1.0;

    this.hemiLight = new THREE.HemisphereLight('#dce8ff', '#6c5c58', 1.65);
    this.scene.add(this.hemiLight);
    this.sunlight = new THREE.DirectionalLight('#ffe0b9', 2.6);
    this.sunlight.position.set(10, 22, 22);
    this.sunlight.target.position.set(18, 0, 9);
    this.sunlight.castShadow = true;
    this.sunlight.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sunlight.shadow.camera, { left: -24, right: 24, top: 16, bottom: -16, near: 4, far: 64 });
    this.sunlight.shadow.normalBias = 0.04;
    this.sunlight.shadow.bias = -0.0002;
    this.scene.add(this.sunlight);
    this.scene.add(this.sunlight.target);

    this.worldGroup = new THREE.Group();
    this.structGroup = new THREE.Group();
    this.unitGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.overlayGroup = new THREE.Group();
    this.scene.add(this.worldGroup, this.structGroup, this.overlayGroup, this.unitGroup, this.fxGroup);

    this.hd2d = new HD2DRenderer(this.renderer, this.scene, this.camera, {
      focus: 22, depthRange: 80, blurScale: 0.4, background: new THREE.Color('#2b3038'),
    });
    this.spriteBank = new SiegeSpineBank(this.renderer, this.hd2d.depthUniform, this.hd2d.sizeUniform);
    this.shadowTexture = makeShadowTexture();
    this.hazardTexture = makeHazardStripTexture();
    this.routeArrowTexture = makeRouteArrowTexture();
    this.pitchTexture = makePitchPuddleTexture();
    this.glowTexture = makeGlowTexture();
    this.fireGlowTexture = makeGlowTexture('rgba(255,235,160,0.95)', 'rgba(255,115,28,0.55)', 'rgba(255,40,0,0)');
    this.slashTexture = makeSlashArcTexture();
    this.castTexture = makeCastCircleTexture();
    this.thrustTexture = makeThrustTexture();

    this.fireTimeUniform = { value: 0 };
    this.fireMaterials = [
      createFireMaterial(this.fireTimeUniform, 0.0, 1.05),
      createFireMaterial(this.fireTimeUniform, 0.37, 0.98),
      createFireMaterial(this.fireTimeUniform, 0.71, 1.02),
    ];

    this.structMeshes = new Map();
    this.unitVisuals = new Map();
    this.projectileMeshes = [];
    this.effectVisuals = [];
    this.ambientFlames = [];
    this.dioramaMats = [];
    this.biomeTextures = [];
    this.mats = null;
    this.weatherPoints = null;
    this.weatherData = null;
    this.lastGridVersion = -1;
    this.simTime = 0;

    // Shared geometries & materials for structures / projectiles / VFX.
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    // Beveled architectural block (from stage.js) so stone curbs, columns, and parapets catch warm rim light!
    const bProf = new THREE.Shape();
    bProf.moveTo(-0.46, -0.46); bProf.lineTo(0.46, -0.46);
    bProf.lineTo(0.46, 0.46); bProf.lineTo(-0.46, 0.46); bProf.closePath();
    this.bevelGeo = new THREE.ExtrudeGeometry(bProf, {
      depth: 0.92, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.04, bevelThickness: 0.04, curveSegments: 1,
    });
    this.bevelGeo.translate(0, 0, -0.46);
    // Curved 8-triangle foliage leaf (from stage.js) for lush HD-2D planters & terrace shrubs!
    this.leafGeo = new THREE.BufferGeometry();
    this.leafGeo.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0, 0, -0.22, 0.35, 0.04, 0, 0.35, 0.13,
      0, 0, 0, 0, 0.35, 0.13, 0.22, 0.35, 0.04,
      -0.22, 0.35, 0.04, -0.16, 0.73, 0.14, 0, 0.73, 0.23,
      -0.22, 0.35, 0.04, 0, 0.73, 0.23, 0, 0.35, 0.13,
      0, 0.35, 0.13, 0, 0.73, 0.23, 0.16, 0.73, 0.14,
      0, 0.35, 0.13, 0.16, 0.73, 0.14, 0.22, 0.35, 0.04,
      -0.16, 0.73, 0.14, 0, 1, 0.36, 0, 0.73, 0.23,
      0, 0.73, 0.23, 0, 1, 0.36, 0.16, 0.73, 0.14,
    ], 3));
    this.leafGeo.computeVertexNormals();
    this.kioskScreenTex = makeKioskScreenTexture();
    this.cylGeo = new THREE.CylinderGeometry(0.45, 0.5, 1, 10);
    this.coneGeo = new THREE.ConeGeometry(0.55, 0.9, 8);
    this.octGeo = new THREE.OctahedronGeometry(0.5, 0);
    this.ringGeo = new THREE.RingGeometry(0.68, 1.0, 24);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.quadGeo = new THREE.PlaneGeometry(1, 1);
    this.floorQuadGeo = new THREE.PlaneGeometry(1, 1);
    this.floorQuadGeo.rotateX(-Math.PI / 2);
    this.shadowGeo = new THREE.PlaneGeometry(1.1, 0.55);
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({ map: this.shadowTexture, transparent: true, depthWrite: false, opacity: 0.78 });
    this.hd2d.prepareWorldMaterial(this.shadowMat);

    // Instanced batching for unit shadows & HP bars (replaces up to 240+ individual draw calls with 3!).
    this._maxUnitInstances = 256;
    this._instDummy = new THREE.Object3D();
    this._instMatrix = new THREE.Matrix4();
    this._instPos = new THREE.Vector3();
    this._instQuat = new THREE.Quaternion();
    this._instScale = new THREE.Vector3();
    this._instRight = new THREE.Vector3();
    this._instFwd = new THREE.Vector3();

    this.unitShadowInst = new THREE.InstancedMesh(this.shadowGeo, this.shadowMat, this._maxUnitInstances);
    this.unitShadowInst.count = 0;
    this.unitShadowInst.frustumCulled = false;
    this.unitShadowInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.unitGroup.add(this.unitShadowInst);

    this.unitHpBgInst = new THREE.InstancedMesh(
      this.quadGeo,
      new THREE.MeshBasicMaterial({ color: 0x11151c, depthTest: false, depthWrite: false }),
      this._maxUnitInstances,
    );
    this.unitHpBgInst.count = 0;
    this.unitHpBgInst.layers.set(1);
    this.unitHpBgInst.renderOrder = 2480;
    this.unitHpBgInst.frustumCulled = false;
    this.unitHpBgInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.unitGroup.add(this.unitHpBgInst);

    this.unitHpFillInst = new THREE.InstancedMesh(
      this.quadGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false }),
      this._maxUnitInstances,
    );
    this.unitHpFillInst.count = 0;
    this.unitHpFillInst.layers.set(1);
    this.unitHpFillInst.renderOrder = 2481;
    this.unitHpFillInst.frustumCulled = false;
    this.unitHpFillInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.unitGroup.add(this.unitHpFillInst);

    // Shared ring materials cached by color+opacity to avoid per-unit material creation.
    this._ringMatCache = new Map();

    // Lightweight pooled GPU particle system (sparks, fire embers, smoke, arrows trails, magic motes)
    this._initParticles();
    this._initOverlays();

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.wallPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WALL_TOP_Y);
    this._hit = new THREE.Vector3();
    this._drawSize = new THREE.Vector2();
    this._focusPt = new THREE.Vector3();
    this._tmpColor = new THREE.Color();
    this.resize();
  }

  _worldMat(color, extra = {}) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...extra });
    this.hd2d.prepareWorldMaterial(m);
    return m;
  }

  _initParticles() {
    this.particles = [];
    this.particlePos = new Float32Array(MAX_PARTICLES * 3);
    this.particleCol = new Float32Array(MAX_PARTICLES * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.particlePos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.particleCol, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.PointsMaterial({
      size: 0.36,
      map: this.glowTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.particlePoints = new THREE.Points(geo, mat);
    this.particlePoints.layers.set(1);
    this.particlePoints.frustumCulled = false;
    this.particlePoints.renderOrder = 2600;
    this.fxGroup.add(this.particlePoints);
  }

  _spawnParticle(x, y, z, vx, vy, vz, colorHex, life = 0.55, gravity = -1.2) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this._tmpColor.setHex(colorHex);
    this.particles.push({
      x, y, z, vx, vy, vz,
      r: this._tmpColor.r, g: this._tmpColor.g, b: this._tmpColor.b,
      t: 0, life, gravity,
    });
  }

  _updateParticles(dt) {
    const list = this.particles;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.t += dt;
      if (p.t >= p.life) {
        list.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
    const count = list.length;
    for (let i = 0; i < count; i++) {
      const p = list[i];
      const fade = 1 - p.t / p.life;
      const i3 = i * 3;
      this.particlePos[i3] = p.x;
      this.particlePos[i3 + 1] = p.y;
      this.particlePos[i3 + 2] = p.z;
      this.particleCol[i3] = p.r * fade;
      this.particleCol[i3 + 1] = p.g * fade;
      this.particleCol[i3 + 2] = p.b * fade;
    }
    const geo = this.particlePoints.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.setDrawRange(0, count);
  }

  _initOverlays() {
    const makeZone = (x0, x1, color) => {
      const w = x1 - x0 + 1;
      const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.04, GRID_H - 0.2));
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.55 });
      const line = new THREE.LineSegments(geo, mat);
      line.position.set(x0 + w * 0.5, 0.05, GRID_H * 0.5);
      line.layers.set(1);
      return line;
    };
    this.buildZoneOutline = makeZone(BUILD_MIN_X, BUILD_MAX_X, 0x2ec4ff);
    this.pitchZoneOutline = makeZone(PITCH_MIN_X, PITCH_MAX_X, 0xf5a623);
    this.overlayGroup.add(this.buildZoneOutline, this.pitchZoneOutline);

    this.ghostMesh = new THREE.Mesh(
      this.boxGeo,
      new THREE.MeshBasicMaterial({ color: 0x2ec4ff, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    this.ghostMesh.visible = false;
    this.ghostMesh.layers.set(1);
    this.overlayGroup.add(this.ghostMesh);

    this.rallyRing = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x65f4ec, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    this.rallyRing.visible = false;
    this.rallyRing.layers.set(1);
    this.overlayGroup.add(this.rallyRing);
    this.rallyTimer = 0;

    // Animated Arknights crimson enemy approach route warnings (shown during wave prep)!
    this.routeLanes = [];
    for (let i = 0; i < 4; i++) {
      const strip = new THREE.Mesh(
        this.floorQuadGeo,
        new THREE.MeshBasicMaterial({
          map: this.routeArrowTexture, color: 0xff4040, transparent: true, opacity: 0.78,
          depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
        }),
      );
      strip.visible = false;
      strip.layers.set(1);
      strip.renderOrder = 1900;
      const beacon = new THREE.Mesh(
        this.ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }),
      );
      beacon.visible = false;
      beacon.layers.set(1);
      beacon.renderOrder = 1910;
      this.overlayGroup.add(strip, beacon);
      this.routeLanes.push({ strip, beacon });
    }
  }

  _initWeather(biomeKey) {
    if (this.weatherPoints) {
      this.fxGroup.remove(this.weatherPoints);
      this.weatherPoints.geometry.dispose();
      this.weatherPoints.material.dispose();
      this.weatherPoints = null;
      this.weatherData = null;
    }
    const count = biomeKey === 'lungmen_rain' ? 130 : biomeKey === 'frost' ? 120 : 85;
    const pos = new Float32Array(count * 3);
    const vel = [];
    for (let i = 0; i < count; i++) {
      pos[i * 3] = Math.random() * (GRID_W + 6) - 3;
      pos[i * 3 + 1] = Math.random() * 9 + 0.5;
      pos[i * 3 + 2] = Math.random() * (GRID_H + 6) - 3;
      if (biomeKey === 'lungmen_rain') {
        vel.push({ vx: -2.2, vy: -12.5 - Math.random() * 4, vz: 0.4 });
      } else if (biomeKey === 'frost') {
        vel.push({ vx: -0.9 - Math.random() * 0.6, vy: -1.1 - Math.random() * 0.7, vz: (Math.random() - 0.5) * 0.6 });
      } else if (biomeKey === 'inferno' || biomeKey === 'chernobog') {
        vel.push({ vx: 0.7 + Math.random() * 0.8, vy: 0.7 + Math.random() * 1.1, vz: (Math.random() - 0.5) * 0.4 });
      } else {
        vel.push({ vx: 0.35, vy: 0.25 + Math.random() * 0.3, vz: (Math.random() - 0.5) * 0.25 });
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const color = biomeKey === 'frost' ? 0xdcf4ff
      : biomeKey === 'lungmen_rain' ? 0x8cc8e8
        : biomeKey === 'inferno' ? 0xff7028
          : biomeKey === 'chernobog' ? 0xffa652
            : biomeKey === 'courtyard' ? 0xffe4a8 : 0xa0c8d8;
    const mat = new THREE.PointsMaterial({
      size: biomeKey === 'lungmen_rain' ? 0.16 : biomeKey === 'frost' ? 0.24 : 0.22,
      map: this.glowTexture,
      color,
      transparent: true,
      opacity: biomeKey === 'lungmen_rain' ? 0.45 : 0.62,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.weatherPoints = new THREE.Points(geo, mat);
    this.weatherPoints.layers.set(1);
    this.weatherPoints.frustumCulled = false;
    this.weatherPoints.renderOrder = 2200;
    this.fxGroup.add(this.weatherPoints);
    this.weatherData = { pos, vel, count, rising: biomeKey === 'inferno' || biomeKey === 'chernobog' || biomeKey === 'courtyard' || biomeKey === 'core_steel' };
  }

  _updateWeather(dt) {
    if (!this.weatherData) return;
    const { pos, vel, count, rising } = this.weatherData;
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const v = vel[i];
      pos[i3] += v.vx * dt;
      pos[i3 + 1] += v.vy * dt;
      pos[i3 + 2] += v.vz * dt;
      if (rising) {
        if (pos[i3 + 1] > 9.5) {
          pos[i3 + 1] = 0.2;
          pos[i3] = Math.random() * (GRID_W + 4) - 2;
          pos[i3 + 2] = Math.random() * (GRID_H + 4) - 2;
        }
      } else if (pos[i3 + 1] < 0.1) {
        pos[i3 + 1] = 9.2;
        pos[i3] = Math.random() * (GRID_W + 6) - 2;
        pos[i3 + 2] = Math.random() * (GRID_H + 4) - 2;
      }
      if (pos[i3] < -4) pos[i3] = GRID_W + 3;
      if (pos[i3] > GRID_W + 4) pos[i3] = -3;
    }
    this.weatherPoints.geometry.attributes.position.needsUpdate = true;
  }

  setBiome(biomeKey) {
    this.biomeKey = biomeKey;
    this.biome = BIOMES[biomeKey] || BIOMES.chernobog;
    const bg = new THREE.Color(this.biome.bg);
    this.scene.fog = new THREE.Fog(this.biome.fog, 44, 108);
    this.hd2d.clearColor.copy(acesFilmic(bg, this.hd2d.exposure));
    this.hemiLight.color.set(this.biome.hemiSky);
    this.hemiLight.groundColor.set(this.biome.hemiGround);
    this.sunlight.color.set(this.biome.sun);
    this.sunlight.intensity = this.biome.sunIntensity;

    // Clear previous biome world meshes, structures, units, particles & ambient flames cleanly!
    while (this.worldGroup.children.length) {
      const c = this.worldGroup.children.pop();
      if (c.isInstancedMesh) c.dispose();
      if (c.userData?.ownGeo) c.geometry?.dispose?.();
      if (c.userData?.ownMat) {
        c.material?.map?.dispose?.();
        c.material?.bumpMap?.dispose?.();
        c.material?.dispose?.();
      }
    }
    for (const mesh of this.structMeshes.values()) {
      this.structGroup.remove(mesh);
      this._disposeStructureMesh(mesh);
    }
    this.structMeshes.clear();
    for (const vis of this.unitVisuals.values()) {
      this.unitGroup.remove(vis.group);
      vis.spine.dispose();
    }
    this.unitVisuals.clear();
    this.unitShadowInst.count = 0;
    this.unitHpBgInst.count = 0;
    this.unitHpFillInst.count = 0;
    this.particles.length = 0;
    for (const fl of this.ambientFlames) {
      this.fxGroup.remove(fl.group);
      fl.glow?.material?.dispose?.();
    }
    this.ambientFlames = [];

    // Dispose previous biome materials & textures before creating the new set.
    if (this.mats) {
      const disposed = new Set();
      for (const m of Object.values(this.mats)) {
        if (m && !disposed.has(m)) {
          disposed.add(m);
          m.dispose();
        }
      }
      this.mats = null;
    }
    for (const m of this.dioramaMats) m.dispose();
    this.dioramaMats = [];
    for (const t of this.biomeTextures) t.dispose();
    this.biomeTextures = [];

    // Build full asymmetric multi-depth HD-2D diorama (2048px unique ground + sky + parallax skyline + landmarks)!
    const { pal, copingMat, sandbagMat, crateMat, ownedMats } = buildBiomeDiorama(this, biomeKey);
    this.dioramaMats = ownedMats || [];

    // Pre-build reusable biome structure materials (warm architectural Rhodes Island tones + battle-damaged states!).
    const woodTex = makeRhodesWallTexture(this.biome.wallWood, pal.brass, false);
    const woodDmgTex = makeRhodesWallTexture(this.biome.wallWood, '#553a28', true);
    const stoneTex = makeRhodesWallTexture(this.biome.wallStone, '#4e96ad', false);
    const stoneDmgTex = makeRhodesWallTexture(this.biome.wallStone, '#4a4e54', true);
    const hullTex = makeRhodesHullTexture('#48505c', pal.brass, false);
    const hullDmgTex = makeRhodesHullTexture('#343235', '#7a3022', true);
    this.biomeTextures = [woodTex, woodDmgTex, stoneTex, stoneDmgTex, hullTex, hullDmgTex];

    this.mats = {
      wood: this._worldMat('#ffffff', { map: woodTex, roughness: 0.84 }),
      woodDamaged: this._worldMat('#c4b4aa', { map: woodDmgTex, roughness: 0.92 }),
      stone: this._worldMat('#ffffff', { map: stoneTex, roughness: 0.8 }),
      stoneDamaged: this._worldMat('#b8b0ac', { map: stoneDmgTex, roughness: 0.92 }),
      hull: this._worldMat('#ffffff', { map: hullTex, metalness: 0.22, roughness: 0.62 }),
      hullDamaged: this._worldMat('#b0a4a0', { map: hullDmgTex, metalness: 0.18, roughness: 0.86 }),
      dark: this._worldMat('#2e343d', { roughness: 0.82 }),
      steel: this._worldMat('#687482', { metalness: 0.32, roughness: 0.52 }),
      coping: copingMat,
      accent: this._worldMat(pal.brass, { metalness: 0.35, roughness: 0.48 }),
      cyan: this._worldMat('#3c8ca6', { emissive: '#1e637a', emissiveIntensity: 0.38, roughness: 0.48 }),
      windowWarm: this._worldMat('#ffe2a8', { emissive: '#ffbe66', emissiveIntensity: 0.55 }),
      closedRed: this._worldMat('#d6454d', { emissive: '#9c222a', emissiveIntensity: 0.5 }),
      gold: this._worldMat('#cfa452', { metalness: 0.4, roughness: 0.44 }),
      crimson: this._worldMat('#8f302c', { roughness: 0.85 }),
      crimsonBanner: this._worldMat('#c93d38', { emissive: '#6e1b18', emissiveIntensity: 0.3 }),
      sandbag: sandbagMat,
      crate: crateMat,
      pitch: this._worldMat('#ffffff', { map: this.pitchTexture, transparent: true, roughness: 0.18, metalness: 0.25, depthWrite: false }),
      pit: this._worldMat('#241f1c', { roughness: 0.92 }),
      arts: this._worldMat('#9b74f0', { emissive: '#6e45db', emissiveIntensity: 0.72 }),
      hazard: this._worldMat('#ffffff', { map: this.hazardTexture, roughness: 0.72 }),
    };

    this._initWeather(biomeKey);
    this.lastGridVersion = -1;
    this.renderer.shadowMap.needsUpdate = true;
  }

  _addAmbientFlame(x, y, z, scale = 1.0) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    const q1 = new THREE.Mesh(this.quadGeo, this.fireMaterials[0]);
    q1.scale.set(0.95 * scale, 1.35 * scale, 1);
    q1.position.y = 0.55 * scale;
    q1.layers.set(1);
    const q2 = new THREE.Mesh(this.quadGeo, this.fireMaterials[1]);
    q2.scale.set(0.75 * scale, 1.05 * scale, 1);
    q2.position.set(0.14 * scale, 0.44 * scale, 0.08 * scale);
    q2.layers.set(1);
    const glow = new THREE.Mesh(
      this.floorQuadGeo,
      new THREE.MeshBasicMaterial({ map: this.fireGlowTexture, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    glow.scale.set(2.4 * scale, 1, 2.4 * scale);
    glow.position.y = -y + 0.06;
    glow.layers.set(1);
    group.add(q1, q2, glow);
    this.fxGroup.add(group);
    this.ambientFlames.push({ group, q1, q2, glow, x, y, z, scale, phase: Math.random() * 6.28 });
  }

  _buildStructureMesh(s) {
    const g = new THREE.Group();
    const { def } = s;
    const part = (geo, mat, px, py, pz, sx, sy, sz, cast = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.scale.set(sx, sy, sz);
      m.castShadow = cast;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };

    if (def.trapKind === 'pitch') {
      // Organic glossy dark oil slick decal (NOT a flat black square!) + glowing magma base + 3-layer GLSL flames!
      const puddle = new THREE.Mesh(this.floorQuadGeo, this.mats.pitch);
      puddle.position.set(0, 0.032, 0);
      puddle.rotation.y = ((s.x * 7 + s.y * 13) % 8) * 0.785;
      puddle.scale.set(1.24, 1, 1.24);
      puddle.receiveShadow = true;
      g.add(puddle);

      const emberGlow = new THREE.Mesh(
        this.floorQuadGeo,
        new THREE.MeshBasicMaterial({
          map: this.fireGlowTexture, transparent: true, opacity: 0.85,
          depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
        }),
      );
      emberGlow.position.set(0, 0.08, 0);
      emberGlow.scale.set(2.2, 1, 2.2);
      emberGlow.visible = false;
      emberGlow.layers.set(1);
      g.add(emberGlow);

      const flames = [];
      const specs = [
        [0, 0.68, 0, 1.05, 1.48, this.fireMaterials[0]],
        [-0.24, 0.50, 0.16, 0.72, 1.05, this.fireMaterials[1]],
        [0.24, 0.52, -0.14, 0.74, 1.12, this.fireMaterials[2]],
      ];
      for (const [fx, fy, fz, fw, fh, fmat] of specs) {
        const fl = new THREE.Mesh(this.quadGeo, fmat);
        fl.position.set(fx, fy, fz);
        fl.scale.set(fw, fh, 1);
        fl.visible = false;
        fl.layers.set(1);
        g.add(fl);
        flames.push({ mesh: fl, baseW: fw, baseH: fh, baseY: fy });
      }
      g.userData.emberGlow = emberGlow;
      g.userData.flames = flames;
    } else if (def.trapKind === 'pit') {
      // Recessed steel-rimmed spike pit with diagonal pneumatic steel spikes!
      part(this.boxGeo, this.mats.pit, 0, 0.025, 0, 0.84, 0.04, 0.84, false);
      part(this.bevelGeo, this.mats.steel, 0, 0.055, -0.44, 0.96, 0.09, 0.1, false);
      part(this.bevelGeo, this.mats.steel, 0, 0.055, 0.44, 0.96, 0.09, 0.1, false);
      part(this.bevelGeo, this.mats.steel, -0.44, 0.055, 0, 0.1, 0.09, 0.84, false);
      part(this.bevelGeo, this.mats.steel, 0.44, 0.055, 0, 0.1, 0.09, 0.84, false);
      for (const [ox, oz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22], [0, 0]]) {
        part(this.coneGeo, this.mats.steel, ox, 0.2, oz, 0.14, 0.36, 0.14, false);
      }
    } else if (s.type === 'fence') {
      part(this.bevelGeo, this.mats.dark, 0, 0.30, 0, 0.28, 0.60, 0.92);
      part(this.boxGeo, this.mats.hazard, -0.14, 0.46, 0, 0.08, 0.18, 0.88, false);
      for (const oz of [-0.32, 0, 0.32]) {
        const spike = part(this.coneGeo, this.mats.steel, -0.22, 0.36, oz, 0.12, 0.46, 0.12);
        spike.rotation.z = Math.PI * 0.36;
      }
    } else if (s.type === 'wall_wood' || s.type === 'wall_stone') {
      const m = s.type === 'wall_stone' ? this.mats.stone : this.mats.wood;
      const dm = s.type === 'wall_stone' ? this.mats.stoneDamaged : this.mats.woodDamaged;
      // Sloped armored footing + beveled bastion core + steel grating walkway + crenellated battlements!
      part(this.bevelGeo, this.mats.coping, -0.05, 0.14, 0, 1.12, 0.28, 1.02);
      const body = part(this.bevelGeo, m, 0, WALL_TOP_Y * 0.5 + 0.06, 0, 0.96, WALL_TOP_Y - 0.12, 0.98);
      part(this.boxGeo, this.mats.dark, 0, WALL_TOP_Y + 0.03, 0, 0.94, 0.06, 0.96, false);
      const m1 = part(this.bevelGeo, m, -0.39, WALL_TOP_Y + 0.19, -0.26, 0.22, 0.32, 0.34);
      const m2 = part(this.bevelGeo, m, -0.39, WALL_TOP_Y + 0.19, 0.26, 0.22, 0.32, 0.34);
      part(this.boxGeo, s.type === 'wall_stone' ? this.mats.cyan : this.mats.accent, -0.49, WALL_TOP_Y * 0.64, 0, 0.04, 0.1, 0.72, false);
      g.userData.damageSwap = { meshes: [body, m1, m2], intact: m, damaged: dm };
    } else if (s.type === 'gate') {
      // Heavy armored bastion gatehouse + overhead truss walkway + status beacon + sliding blast door!
      const p1 = part(this.bevelGeo, this.mats.stone, 0, WALL_TOP_Y * 0.54, -0.78, 1.08, WALL_TOP_Y * 1.08, 0.48);
      const p2 = part(this.bevelGeo, this.mats.stone, 0, WALL_TOP_Y * 0.54, 0.78, 1.08, WALL_TOP_Y * 1.08, 0.48);
      part(this.bevelGeo, this.mats.dark, 0, WALL_TOP_Y + 0.22, -0.82, 0.46, 0.38, 0.46);
      part(this.bevelGeo, this.mats.dark, 0, WALL_TOP_Y + 0.22, 0.82, 0.46, 0.38, 0.46);
      const bridge = part(this.bevelGeo, this.mats.stone, 0, WALL_TOP_Y - 0.12, 0, 1.04, 0.30, 2.02);
      const statusLight = part(this.boxGeo, this.mats.cyan, -0.53, WALL_TOP_Y - 0.10, 0, 0.06, 0.14, 1.38, false);
      const door = part(this.bevelGeo, this.mats.steel, -0.1, 0.55, 0, 0.18, 1.05, 1.15);
      g.userData.door = door;
      g.userData.statusLight = statusLight;
      g.userData.damageSwap = { meshes: [p1, p2, bridge], intact: this.mats.stone, damaged: this.mats.stoneDamaged };
    } else if (def.isTower) {
      const h = s.type === 'tower_artillery' ? 2.55 : s.type === 'tower_ballista' ? 2.25 : 2.02;
      const w = def.gw - 0.2;
      part(this.boxGeo, this.mats.dark, 0, 0.24, 0, w + 0.14, 0.48, w + 0.14);
      const body = part(s.type === 'tower_artillery' ? this.cylGeo : this.boxGeo, this.mats.hull, 0, h * 0.5 + 0.1, 0, w, h - 0.2, w);
      g.userData.damageSwap = { meshes: [body], intact: this.mats.hull, damaged: this.mats.hullDamaged };
      // Corner armored buttress ribs & parapet merlons
      for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        part(this.boxGeo, this.mats.dark, cx * (w * 0.46), h * 0.52, cz * (w * 0.46), 0.22, h * 0.88, 0.22);
        part(this.boxGeo, this.mats.steel, cx * (w * 0.42), h + 0.24, cz * (w * 0.42), 0.28, 0.24, 0.28);
      }
      part(this.boxGeo, this.mats.steel, 0, h + 0.06, 0, w * 0.98, 0.16, w * 0.98);
      part(this.boxGeo, s.type === 'tower_artillery' ? this.mats.gold : this.mats.cyan, -w * 0.49, h * 0.62, 0, 0.06, 0.22, w * 0.65, false);

      // Rotating, recoiling turret assembly (detailed crossbow arms / dual cannon / rapid turret)!
      const turret = new THREE.Group();
      turret.position.set(0, h + 0.34, 0);
      const turretCol = s.type === 'tower_artillery' ? this.mats.gold : s.type === 'tower_ballista' ? this.mats.cyan : this.mats.wood;
      const base = new THREE.Mesh(this.boxGeo, this.mats.dark);
      base.scale.set(0.72, 0.34, 0.66);
      base.castShadow = true;
      const barrel = new THREE.Group();
      barrel.position.set(0.45, 0.06, 0);
      if (s.type === 'tower_artillery') {
        for (const oz of [-0.18, 0.18]) {
          const tube = new THREE.Mesh(this.cylGeo, turretCol);
          tube.rotation.z = Math.PI * 0.5;
          tube.scale.set(0.22, 1.35, 0.22);
          tube.position.set(0.12, 0.04, oz);
          tube.castShadow = true;
          barrel.add(tube);
        }
      } else {
        const rail = new THREE.Mesh(this.boxGeo, turretCol);
        rail.scale.set(1.18, 0.18, 0.28);
        rail.castShadow = true;
        const bowArm = new THREE.Mesh(this.boxGeo, s.type === 'tower_ballista' ? this.mats.steel : this.mats.accent);
        bowArm.scale.set(0.14, 0.12, s.type === 'tower_ballista' ? 1.38 : 0.96);
        bowArm.position.set(0.32, 0.02, 0);
        bowArm.castShadow = true;
        barrel.add(rail, bowArm);
      }
      turret.add(base, barrel);
      turret.rotation.y = Math.PI; // Face west by default
      g.add(turret);
      g.userData.turret = turret;
      g.userData.barrel = barrel;
      g.userData.barrelBaseX = barrel.position.x;
    } else if (def.isMagicTower) {
      part(this.boxGeo, this.mats.dark, 0, 0.2, 0, 1.8, 0.4, 1.8);
      part(this.cylGeo, this.mats.dark, 0, 1.2, 0, 1.45, 2.2, 1.45);
      part(this.boxGeo, this.mats.steel, 0, 2.32, 0, 1.62, 0.18, 1.62);
      const crystal = part(this.octGeo, this.mats.arts, 0, 3.05, 0, 0.62, 1.15, 0.62);
      const runeRing = new THREE.Mesh(
        this.ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xb185ff, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide }),
      );
      runeRing.position.set(0, 2.65, 0);
      runeRing.scale.set(1.15, 1, 1.15);
      runeRing.layers.set(1);
      g.add(runeRing);
      g.userData.crystal = crystal;
      g.userData.runeRing = runeRing;
    } else if (def.isKeep) {
      const h = 1.7 + s.level * 0.45;
      const body = part(this.boxGeo, this.mats.hull, 0, h * 0.45, 0, 2.86, h * 0.9, 2.86);
      g.userData.damageSwap = { meshes: [body], intact: this.mats.hull, damaged: this.mats.hullDamaged };
      part(this.boxGeo, this.mats.steel, 0, h + 0.14, 0, 2.45, 0.32, 2.45);
      // Glowing cyan bridge command visor
      part(this.boxGeo, this.mats.cyan, -1.24, h + 0.14, 0, 0.08, 0.22, 1.9, false);
      part(this.boxGeo, this.mats.dark, 0, h + 0.58, 0, 1.25, 0.62, 1.25);
      part(this.boxGeo, this.mats.cyan, 0, h + 0.62, 0, 1.32, 0.18, 1.32, false);
      part(this.boxGeo, this.mats.accent, -1.46, h * 0.55, 0, 0.08, 0.42, 2.35, false);
      // Rotating Rhodes Island radar mast
      const radar = new THREE.Group();
      radar.position.set(0, h + 1.18, 0);
      const pole = new THREE.Mesh(this.cylGeo, this.mats.steel);
      pole.scale.set(0.14, 0.65, 0.14);
      const dish = new THREE.Mesh(this.boxGeo, this.mats.cyan);
      dish.scale.set(0.14, 0.36, 1.15);
      dish.position.set(0, 0.22, 0);
      radar.add(pole, dish);
      g.add(radar);
      g.userData.radar = radar;
    } else if (s.camp === 2) {
      // Reunion Military Field Pavilion (sandbag perimeter + wooden ridge posts + real pitched A-frame canvas roof + crates!)
      const w = def.gw - 0.16;
      part(this.bevelGeo, this.mats.sandbag, 0, 0.16, 0, w + 0.26, 0.32, w + 0.26);
      part(this.bevelGeo, this.mats.dark, 0, 0.56, 0, w * 0.88, 0.64, w * 0.88);
      // Real pitched two-slope military canvas roof + timber ridge beam (no cheap circus cone!)
      const slopeL = part(this.bevelGeo, this.mats.crimson, 0, 1.16, -w * 0.25, w * 1.04, 0.11, w * 0.62);
      slopeL.rotation.x = -0.56;
      const slopeR = part(this.bevelGeo, this.mats.crimson, 0, 1.16, w * 0.25, w * 1.04, 0.11, w * 0.62);
      slopeR.rotation.x = 0.56;
      part(this.bevelGeo, this.mats.crate, 0, 1.34, 0, w * 1.08, 0.12, 0.12);
      for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        part(this.cylGeo, this.mats.crate, ox * w * 0.45, 0.52, oz * w * 0.45, 0.1, 1.02, 0.1);
      }
      part(this.bevelGeo, this.mats.crate, w * 0.54, 0.26, w * 0.32, 0.48, 0.48, 0.48);
      part(this.bevelGeo, this.mats.crate, -w * 0.52, 0.22, -w * 0.34, 0.42, 0.4, 0.42);
      part(this.cylGeo, this.mats.steel, w * 0.36, 1.9, -w * 0.36, 0.06, 1.65, 0.06);
      const banner = part(this.boxGeo, this.mats.crimsonBanner, w * 0.36, 2.42, -w * 0.36 + 0.28, 0.05, 0.54, 0.52, false);
      g.userData.banner = banner;
    } else {
      // Dormitory / Tactical Workshop with warm beveled stone plinth, slate roof & subtle Rhodes trim (no neon cubes!)
      const roof = def.popAdd ? this.mats.cyan : def.auraKey === 'meleeAtk' ? this.mats.crimson
        : def.auraKey === 'rangeAtk' ? this.mats.gold : def.auraKey === 'unitDef' ? this.mats.steel
          : def.auraKey === 'speed' ? this.mats.accent : this.mats.wood;
      const bw = def.gw - 0.2, bh = def.gh - 0.2;
      part(this.bevelGeo, this.mats.coping, 0, 0.13, 0, bw + 0.14, 0.26, bh + 0.14);
      const body = part(this.bevelGeo, this.mats.hull, 0, 0.64, 0, bw, 0.88, bh);
      g.userData.damageSwap = { meshes: [body], intact: this.mats.hull, damaged: this.mats.hullDamaged };
      // Layered dark slate eaves + recessed roof deck + warm HVAC units
      part(this.bevelGeo, this.mats.dark, 0, 1.15, 0, bw + 0.1, 0.16, bh + 0.1);
      part(this.bevelGeo, roof, 0, 1.24, 0, bw * 0.72, 0.09, bh * 0.72);
      part(this.bevelGeo, this.mats.steel, bw * 0.2, 1.36, -bh * 0.18, bw * 0.28, 0.20, bh * 0.28);
      // Warm interior windows framed in dark mullions
      part(this.boxGeo, this.mats.dark, -bw * 0.5 - 0.01, 0.66, 0, 0.05, 0.34, bh * 0.66, false);
      part(this.boxGeo, this.mats.windowWarm, -bw * 0.5 - 0.025, 0.66, 0, 0.03, 0.18, bh * 0.52, false);
      part(this.boxGeo, this.mats.dark, 0, 0.66, bh * 0.5 + 0.01, bw * 0.66, 0.34, 0.05, false);
      part(this.boxGeo, this.mats.windowWarm, 0, 0.66, bh * 0.5 + 0.025, bw * 0.52, 0.18, 0.03, false);
    }

    // Floating 3D HP bar (Layer 1, shown only when damaged or enemy tent).
    if (!def.isTrap) {
      const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(def.gw * 0.82, 0.16), new THREE.MeshBasicMaterial({ color: 0x11151c, depthTest: false }));
      const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(def.gw * 0.78, 0.11), new THREE.MeshBasicMaterial({ color: s.camp === 2 ? 0xff4d4d : 0x5ae6a8, depthTest: false }));
      hpFill.position.z = 0.01;
      hpBg.add(hpFill);
      hpBg.position.set(0, def.isKeep ? 3.85 : def.isTower ? 3.25 : 2.05, 0);
      hpBg.layers.set(1);
      hpFill.layers.set(1);
      hpBg.visible = s.camp === 2;
      g.add(hpBg);
      g.userData.hpBg = hpBg;
      g.userData.hpFill = hpFill;
    }

    g.position.set(s.cx, 0, s.cy);
    g.userData.level = s.level;
    return g;
  }

  _disposeStructureMesh(g) {
    if (!g?.userData) return;
    g.userData.emberGlow?.material?.dispose?.();
    g.userData.runeRing?.material?.dispose?.();
    g.userData.hpBg?.geometry?.dispose?.();
    g.userData.hpBg?.material?.dispose?.();
    g.userData.hpFill?.geometry?.dispose?.();
    g.userData.hpFill?.material?.dispose?.();
  }

  _syncStructures(sim, dt) {
    if (this.lastGridVersion !== sim.grid.version || this._keepLevelChanged(sim)) {
      this.lastGridVersion = sim.grid.version;
      const activeIds = new Set();
      for (const s of sim.grid.structures) {
        if (!s.alive) continue;
        activeIds.add(s.uid);
        let mesh = this.structMeshes.get(s.uid);
        if (!mesh || (s.def.isKeep && mesh.userData.level !== s.level)) {
          if (mesh) {
            this.structGroup.remove(mesh);
            this._disposeStructureMesh(mesh);
          }
          mesh = this._buildStructureMesh(s);
          this.structMeshes.set(s.uid, mesh);
          this.structGroup.add(mesh);
        }
      }
      for (const [uid, mesh] of this.structMeshes) {
        if (!activeIds.has(uid)) {
          this.structGroup.remove(mesh);
          this._disposeStructureMesh(mesh);
          this.structMeshes.delete(uid);
        }
      }
      this.renderer.shadowMap.needsUpdate = true;
    }

    const q = this.camera.quaternion;
    for (const s of sim.grid.structures) {
      const g = this.structMeshes.get(s.uid);
      if (!g) continue;

      // Multi-layered procedural blazing pitch fire + rising sparks!
      if (g.userData.flames) {
        const isBurning = s.burning > 0;
        g.userData.emberGlow.visible = isBurning;
        if (isBurning) {
          const fadeOut = Math.min(1, s.burning / 1.4);
          const flicker = 0.88 + Math.sin(this.simTime * 19 + s.uid * 2.1) * 0.14;
          g.userData.emberGlow.material.opacity = 0.44 * fadeOut * flicker;
          const glowScale = (1.85 + Math.sin(this.simTime * 13 + s.uid) * 0.22) * (0.65 + 0.35 * fadeOut);
          g.userData.emberGlow.scale.set(glowScale, 1, glowScale);
          for (let fi = 0; fi < g.userData.flames.length; fi++) {
            const fl = g.userData.flames[fi];
            fl.mesh.visible = true;
            fl.mesh.quaternion.copy(q);
            const pulse = (0.86 + Math.sin(this.simTime * (14 + fi * 3) + s.uid + fi * 1.9) * 0.18) * (0.45 + 0.55 * fadeOut);
            fl.mesh.scale.set(fl.baseW * (0.92 + pulse * 0.12), fl.baseH * pulse, 1);
            fl.mesh.position.y = fl.baseY * pulse;
            fl.mesh.renderOrder = Math.round(s.cy * 100) + 12 + fi;
          }
          // Emit lively fiery ember sparks upward!
          if (Math.random() < dt * 7.5) {
            this._spawnParticle(
              s.cx + (Math.random() - 0.5) * 0.75,
              0.35 + Math.random() * 0.4,
              s.cy + (Math.random() - 0.5) * 0.75,
              (Math.random() - 0.5) * 0.9,
              1.6 + Math.random() * 1.8,
              (Math.random() - 0.5) * 0.9,
              Math.random() > 0.35 ? 0xffae38 : 0xff4d18,
              0.55 + Math.random() * 0.35,
              0.4,
            );
          }
        } else {
          for (const fl of g.userData.flames) fl.mesh.visible = false;
        }
      }

      // Smooth sliding gate door + open/closed status indicator
      if (g.userData.door) {
        const targetY = s.gateOpen ? 1.08 : 0.52;
        g.userData.door.position.y += (targetY - g.userData.door.position.y) * Math.min(1, dt * 10);
        if (g.userData.statusLight) {
          g.userData.statusLight.material = s.gateOpen ? this.mats.cyan : this.mats.closedRed;
        }
      }

      // Rotating, recoiling defensive tower turret!
      if (g.userData.turret) {
        if (typeof s.aimAngle === 'number') {
          g.userData.turret.rotation.y = -s.aimAngle;
        }
        const recoilFrac = s.fireRecoil > 0 ? Math.sin((s.fireRecoil / 0.22) * Math.PI) : 0;
        g.userData.barrel.position.x = g.userData.barrelBaseX - recoilFrac * 0.28;
      }

      if (g.userData.crystal) {
        g.userData.crystal.rotation.y = this.simTime * 1.8;
        g.userData.crystal.position.y = 3.05 + Math.sin(this.simTime * 2.6) * 0.14;
        if (g.userData.runeRing) g.userData.runeRing.rotation.z = -this.simTime * 1.1;
      }

      if (g.userData.radar) {
        g.userData.radar.rotation.y = this.simTime * 1.15;
      }

      if (g.userData.banner) {
        g.userData.banner.rotation.y = Math.sin(this.simTime * 3.4 + s.uid) * 0.16;
      }

      if (g.userData.hpBg) {
        const ratio = Math.max(0, Math.min(1, s.hp / s.maxHp));
        // Battle damage state: swap to cracked/scorched Rhodes texture & emit rising smoke/sparks!
        if (g.userData.damageSwap) {
          const isDamaged = ratio < 0.58;
          if (g.userData.isDamaged !== isDamaged) {
            g.userData.isDamaged = isDamaged;
            const targetMat = isDamaged ? g.userData.damageSwap.damaged : g.userData.damageSwap.intact;
            for (const m of g.userData.damageSwap.meshes) m.material = targetMat;
          }
          if (isDamaged && Math.random() < dt * (ratio < 0.3 ? 6.5 : 2.6)) {
            this._spawnParticle(
              s.cx + (Math.random() - 0.5) * s.gw * 0.6,
              s.def.isTower ? 2.1 : 1.15,
              s.cy + (Math.random() - 0.5) * s.gh * 0.6,
              (Math.random() - 0.5) * 0.45,
              1.1 + Math.random() * 0.9,
              (Math.random() - 0.5) * 0.45,
              ratio < 0.3 && Math.random() > 0.45 ? 0xff7a22 : 0x626b78,
              0.68,
              0.2,
            );
          }
        }
        g.userData.hpBg.visible = (s.camp === 2 && sim.phase === 'wave') || ratio < 0.99;
        if (g.userData.hpBg.visible) {
          g.userData.hpBg.quaternion.copy(q);
          g.userData.hpFill.scale.x = Math.max(0.001, ratio);
          g.userData.hpFill.position.x = -(1 - ratio) * s.def.gw * 0.39;
        }
      }
    }

    // Update ambient perimeter wreckage fires
    for (const fl of this.ambientFlames) {
      fl.q1.quaternion.copy(q);
      fl.q2.quaternion.copy(q);
      const pulse = 0.9 + Math.sin(this.simTime * 11 + fl.phase) * 0.14;
      fl.q1.scale.set(0.95 * fl.scale, 1.35 * fl.scale * pulse, 1);
      fl.glow.material.opacity = 0.48 * pulse;
      if (Math.random() < dt * 2.8) {
        this._spawnParticle(
          fl.x + (Math.random() - 0.5) * 0.4, fl.y + 0.5, fl.z + (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 0.6, 1.3 + Math.random() * 1.1, (Math.random() - 0.5) * 0.6,
          0xff8828, 0.6, 0.25,
        );
      }
    }
  }

  _keepLevelChanged(sim) {
    if (!sim.keep) return false;
    const g = this.structMeshes.get(sim.keep.uid);
    return Boolean(g && g.userData.level !== sim.keep.level);
  }

  _getRingMaterial(color, opacity) {
    const key = `${color}_${opacity}`;
    let mat = this._ringMatCache.get(key);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
      this._ringMatCache.set(key, mat);
    }
    return mat;
  }

  _syncUnits(sim, dt, simDt = dt) {
    const active = new Set();
    const q = this.camera.quaternion;
    const camRight = this._instRight.set(1, 0, 0).applyQuaternion(q);
    const camFwd = this._instFwd.set(0, 0, 1).applyQuaternion(q);
    const idQuat = this._instQuat.identity();
    const maxInst = this._maxUnitInstances;
    let shadowCount = 0;
    let hpCount = 0;
    const viewHalfW = 19 * this.zoom + 6;
    const viewHalfH = 14 * this.zoom + 6;

    for (const u of sim.units) {
      const meta = this.spriteBank.getMeta(u.spriteId);
      if (!meta) continue;
      if (!this.spriteBank.species.has(u.spriteId)) {
        this.spriteBank.requestLoad(u.spriteId);
        continue;
      }
      active.add(u.uid);

      let vis = this.unitVisuals.get(u.uid);
      if (!vis) {
        const group = new THREE.Group();
        const spine = this.spriteBank.createInstance(u.spriteId, u.def.worldHeight || 1.55);
        const plane = spine.mesh;
        const mat = spine.material;

        const sScale = u.def.boss ? 1.45 : u.stars >= 6 ? 1.08 : 0.95;

        const starTier = u.camp === 1 ? (STAR_TIERS[u.stars] || STAR_TIERS[3]) : null;
        const selRing = new THREE.Mesh(this.ringGeo, this._getRingMaterial(starTier ? starTier.hex : 0x65f4ec, 0.92));
        selRing.scale.set(0.64, 1, 0.64);
        selRing.position.set(0, 0.05, 0);
        selRing.visible = false;
        selRing.layers.set(1);

        // Subtle permanent rarity aura ring on the ground for 5★ & 6★ allied operators!
        let rarityRing = null;
        if (u.camp === 1 && u.stars >= 5) {
          rarityRing = new THREE.Mesh(
            this.ringGeo,
            this._getRingMaterial(u.stars >= 6 ? 0xff9234 : 0xf5c71a, u.stars >= 6 ? 0.52 : 0.34),
          );
          rarityRing.scale.set(u.stars >= 6 ? 0.54 : 0.46, 1, u.stars >= 6 ? 0.54 : 0.46);
          rarityRing.position.set(0, 0.04, 0);
          rarityRing.layers.set(1);
          group.add(rarityRing);
        }

        const hpW = u.def.boss ? 1.48 : u.def.hero ? 1.08 : u.stars >= 6 ? 0.92 : 0.78;
        const hpY = (u.def.worldHeight || 1.5) + 0.35;
        const hpColor = new THREE.Color(
          u.camp === 1
            ? (u.def.hero ? 0x2ec4ff : u.stars >= 6 ? 0xff9d3b : u.stars === 5 ? 0xf5c71a : 0x56f0a5)
            : (u.def.boss ? 0xff3b52 : 0xff6247),
        );

        group.add(plane, selRing);
        this.unitGroup.add(group);
        vis = { group, spine, plane, mat, sScale, selRing, rarityRing, hpW, hpY, hpColor };
        this.unitVisuals.set(u.uid, vis);
      }

      const inView = Math.abs(u.x - this.panX) <= viewHalfW && Math.abs(u.y - this.panZ) <= viewHalfH;

      // Compute procedural combat choreography (lunge / bow recoil / hover / hit knockback shudder)!
      let offX = 0, offY = 0, offZ = 0, scaleMulX = 1, scaleMulY = 1;
      if (u.alive && u.state === 'skill' && u.skillAnimTimer > 0) {
        const sdur = Math.max(0.1, u.skillAnimDuration || 1.1);
        const sp = 1 - u.skillAnimTimer / sdur;
        offY += Math.sin(sp * Math.PI) * 0.14;
        const pulse = 1 + Math.sin(sp * Math.PI) * 0.06;
        scaleMulX = pulse;
        scaleMulY = pulse;
      } else if (u.alive && u.state === 'attack' && u.attackAnimTimer > 0) {
        const dur = Math.max(0.08, u.attackAnimDuration || 0.6);
        const p = 1 - u.attackAnimTimer / dur; // 0 -> 1 across full attack swing
        const dirX = u.attackDirX ?? u.facing;
        const dirY = u.attackDirY ?? 0;
        const style = u.def.vfxStyle || (u.def.ranged ? 'bow' : 'slash');

        if (!u.def.ranged) {
          // Wind-up backstep (0..0.24) -> explosive strike lunge (0.24..0.52) -> smooth settle
          const lunge = p < 0.24
            ? -Math.sin((p / 0.24) * Math.PI * 0.5) * 0.12
            : p < 0.55
              ? Math.sin(((p - 0.24) / 0.31) * Math.PI) * (style === 'spear' ? 0.36 : style === 'shield' ? 0.22 : 0.30)
              : 0;
          offX += dirX * lunge;
          offZ += dirY * lunge * 0.6;
          offY += p >= 0.22 && p <= 0.58 ? Math.sin(((p - 0.22) / 0.36) * Math.PI) * (style === 'shield' ? 0.14 : 0.10) : 0;
          if (p >= 0.24 && p <= 0.48) {
            scaleMulX = 1.07;
            scaleMulY = 0.95;
          }
        } else if (u.def.damageType === 'arts') {
          // Graceful Arts channeling levitation & radiant pulse
          offY += Math.sin(p * Math.PI) * 0.12;
          scaleMulY = 1 + Math.sin(p * Math.PI) * 0.04;
        } else {
          // Bow / Crossbow draw lean + snappy release recoil
          const recoil = p < 0.32 ? -Math.sin((p / 0.32) * Math.PI) * 0.11 : 0;
          offX += dirX * recoil;
          offZ += dirY * recoil * 0.5;
          if (p < 0.22) { scaleMulX = 1.05; scaleMulY = 0.97; }
        }
      } else if (u.alive && u.state === 'move') {
        offY += Math.abs(Math.sin(u.animTime * 11)) * 0.045;
      }

      if (u.hitRecoil > 0) {
        const r = Math.sin((u.hitRecoil / 0.16) * Math.PI);
        offX += (u.hitDirX || 0) * r * 0.16;
        offZ += (u.hitDirY || 0) * r * 0.12;
      }

      const baseY = u.onWall ? WALL_TOP_Y : 0;
      const ux = u.x + offX;
      const uz = u.y + offZ;
      vis.group.visible = inView;
      vis.group.position.set(ux, baseY, uz);
      vis.plane.quaternion.copy(q);
      vis.plane.scale.set(
        scaleMulX * (u.facing >= 0 ? 1 : -1),
        scaleMulY,
        1,
      );
      vis.plane.position.y = offY;

      // Real-time 60+ FPS Spine 3.8 skeletal interpolation (frustum-culled when far off-screen)!
      vis.spine.update(
        simDt,
        u.state,
        u.attackAnimDuration || 0.65,
        u.attackCount || 0,
        u.frozenTimer > 0,
        u.skillCount || 0,
        u.skillAnimDuration || 1.15,
        inView,
      );
      if (!inView) continue;

      vis.mat.uniforms.uFlash.value = u.hitFlash > 0 ? 0.78 : 0;
      vis.mat.uniforms.uAlpha.value = u.alive ? 1.0 : Math.max(0, u.dying / 0.9);
      if (u.frozenTimer > 0) vis.mat.uniforms.uTint.value.setRGB(0.55, 0.90, 1.30);
      else if (u.burnTimer > 0) {
        vis.mat.uniforms.uTint.value.setRGB(1.35, 0.74, 0.42);
        // Burning units shed fiery sparks!
        if (u.alive && Math.random() < dt * 7) {
          this._spawnParticle(
            u.x + (Math.random() - 0.5) * 0.45, baseY + 0.55 + Math.random() * 0.5, u.y + (Math.random() - 0.5) * 0.35,
            (Math.random() - 0.5) * 0.6, 1.4 + Math.random() * 1.0, (Math.random() - 0.5) * 0.5,
            Math.random() > 0.4 ? 0xff7b22 : 0xffd152, 0.42, 0.3,
          );
        }
      } else {
        vis.mat.uniforms.uTint.value.setRGB(1, 1, 1);
      }

      if (shadowCount < maxInst) {
        this._instPos.set(ux, baseY + 0.03, uz);
        this._instScale.set(vis.sScale, 1, vis.sScale);
        this._instMatrix.compose(this._instPos, idQuat, this._instScale);
        this.unitShadowInst.setMatrixAt(shadowCount++, this._instMatrix);
      }

      vis.selRing.visible = u.alive && sim.selectedUnitIds.has(u.uid);
      if (vis.rarityRing) vis.rarityRing.visible = u.alive;
      const ratio = Math.max(0, Math.min(1, u.hp / u.maxHp));
      const showHp = u.alive && (u.def.boss || u.def.hero || u.stars >= 5 || ratio < 0.99);
      if (showHp && hpCount < maxInst) {
        const hy = baseY + vis.hpY;
        this._instPos.set(ux, hy, uz);
        this._instScale.set(vis.hpW, 0.12, 1);
        this._instMatrix.compose(this._instPos, q, this._instScale);
        this.unitHpBgInst.setMatrixAt(hpCount, this._instMatrix);

        const fillW = Math.max(0.001, (vis.hpW - 0.04) * ratio);
        const shift = -(1 - ratio) * (vis.hpW - 0.04) * 0.5;
        this._instPos.set(
          ux + camRight.x * shift + camFwd.x * 0.01,
          hy + camRight.y * shift + camFwd.y * 0.01,
          uz + camRight.z * shift + camFwd.z * 0.01,
        );
        this._instScale.set(fillW, 0.08, 1);
        this._instMatrix.compose(this._instPos, q, this._instScale);
        this.unitHpFillInst.setMatrixAt(hpCount, this._instMatrix);
        this.unitHpFillInst.setColorAt(hpCount, vis.hpColor);
        hpCount++;
      }
      // Back-to-front depth sort for Layer 1 premultiplied Spine meshes.
      vis.plane.renderOrder = Math.round(uz * 100);
    }

    this.unitShadowInst.count = shadowCount;
    this.unitShadowInst.instanceMatrix.needsUpdate = true;
    this.unitHpBgInst.count = hpCount;
    this.unitHpBgInst.instanceMatrix.needsUpdate = true;
    this.unitHpFillInst.count = hpCount;
    this.unitHpFillInst.instanceMatrix.needsUpdate = true;
    if (this.unitHpFillInst.instanceColor) this.unitHpFillInst.instanceColor.needsUpdate = true;

    for (const [uid, vis] of this.unitVisuals) {
      if (!active.has(uid)) {
        this.unitGroup.remove(vis.group);
        vis.spine.dispose();
        this.unitVisuals.delete(uid);
      }
    }
  }

  _createEffectVisual() {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }),
    );
    ring.layers.set(1);

    const sprite = new THREE.Mesh(
      this.quadGeo,
      new THREE.MeshBasicMaterial({ map: this.slashTexture, color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    );
    sprite.layers.set(1);
    sprite.visible = false;

    const flame = new THREE.Mesh(this.quadGeo, this.fireMaterials[0]);
    flame.layers.set(1);
    flame.visible = false;

    group.add(ring, sprite, flame);
    this.fxGroup.add(group);
    return { group, ring, sprite, flame };
  }

  _syncProjectilesAndFX(sim, dt) {
    const q = this.camera.quaternion;

    // Rich 3D oriented projectiles + glowing fiery/arts particle trails!
    while (this.projectileMeshes.length < sim.projectiles.length) {
      const m = new THREE.Mesh(
        this.boxGeo,
        new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.96, depthWrite: false }),
      );
      m.layers.set(1);
      m.renderOrder = 2400;
      this.fxGroup.add(m);
      this.projectileMeshes.push(m);
    }
    const defaultColors = {
      arrow: 0xffe49c, bullet: 0x7df8ff, bolt: 0x66e6ff, arts: 0xb185ff,
      artillery: 0xff9f40, fire_arrow: 0xff6218, enemy_arrow: 0xff8070,
      mortar: 0xff4526, ice: 0x70ecff, purple_bolt: 0xd06bff, fireball: 0xff4818,
    };
    for (let i = 0; i < this.projectileMeshes.length; i++) {
      const m = this.projectileMeshes[i];
      const p = sim.projectiles[i];
      if (!p) { m.visible = false; continue; }
      m.visible = true;
      m.position.set(p.x, p.z, p.y);
      const vx = p.vx ?? (p.tx - p.sx);
      const vy = p.vy ?? (p.ty - p.sy);
      const vz = p.vz ?? 0;
      const horiz = Math.max(0.01, Math.hypot(vx, vy));
      m.rotation.set(0, -Math.atan2(vy, vx), Math.atan2(vz, horiz), 'YXZ');

      const colHex = p.color || defaultColors[p.kind] || 0xffffff;
      m.material.color.setHex(colHex);
      const isOrb = p.kind === 'artillery' || p.kind === 'mortar' || p.kind === 'fireball' || p.kind === 'arts' || p.kind === 'ice';
      if (isOrb) {
        const s = p.kind === 'arts' || p.kind === 'ice' ? 0.26 : 0.36;
        m.scale.set(s * 1.4, s, s);
      } else {
        const len = p.kind === 'bolt' || p.kind === 'fire_arrow' || p.kind === 'purple_bolt' ? 0.72 : p.kind === 'bullet' ? 0.56 : 0.52;
        m.scale.set(len, 0.09, 0.09);
      }

      // Spawn crisp flight trails for fire arrows, fireballs, mortars, heavy bolts, and arts!
      const trailRate = (p.kind === 'fire_arrow' || p.kind === 'fireball' || p.kind === 'mortar' || p.kind === 'artillery') ? 45
        : (p.kind === 'arts' || p.kind === 'bolt' || p.kind === 'purple_bolt' || p.kind === 'ice') ? 24 : 0;
      if (trailRate > 0 && Math.random() < dt * trailRate) {
        const isFiery = p.kind === 'fire_arrow' || p.kind === 'fireball' || p.kind === 'mortar' || p.kind === 'artillery';
        this._spawnParticle(
          p.x + (Math.random() - 0.5) * 0.12,
          p.z + (Math.random() - 0.5) * 0.12,
          p.y + (Math.random() - 0.5) * 0.12,
          (Math.random() - 0.5) * 0.5,
          isFiery ? 0.6 + Math.random() * 0.8 : (Math.random() - 0.5) * 0.3,
          (Math.random() - 0.5) * 0.5,
          isFiery ? (Math.random() > 0.4 ? 0xffa834 : 0xff4518) : colHex,
          isFiery ? 0.34 : 0.24,
          isFiery ? 0.3 : 0,
        );
      }
    }

    // Specialized Attack & Fire Effect Pool!
    while (this.effectVisuals.length < sim.effects.length) {
      this.effectVisuals.push(this._createEffectVisual());
    }
    for (let i = 0; i < this.effectVisuals.length; i++) {
      const ev = this.effectVisuals[i];
      const e = sim.effects[i];
      if (!e) { ev.group.visible = false; continue; }
      ev.group.visible = true;
      const f = Math.min(1, e.t / Math.max(0.01, e.duration));
      const invF = 1 - f;
      const col = e.color || 0xff9944;
      const ez = e.z ?? 0.14;
      ev.group.position.set(e.x, ez, e.y);
      ev.ring.visible = false;
      ev.sprite.visible = false;
      ev.flame.visible = false;

      if (e.kind === 'slash_arc') {
        // Sweeping glowing blade slash crescent!
        ev.sprite.visible = true;
        ev.sprite.material.map = this.slashTexture;
        ev.sprite.material.color.setHex(col);
        ev.sprite.material.opacity = invF * 0.98;
        const s = e.r * (0.72 + f * 0.65);
        ev.sprite.scale.set(s, s, 1);
        ev.sprite.rotation.set(-Math.PI * 0.34, 0, -(e.angle || 0) + (f - 0.35) * 1.15);
        ev.sprite.renderOrder = Math.round(e.y * 100) + 35;
      } else if (e.kind === 'lance_thrust') {
        // High-speed directional spear/lance thrust streak!
        ev.sprite.visible = true;
        ev.sprite.material.map = this.thrustTexture;
        ev.sprite.material.color.setHex(col);
        ev.sprite.material.opacity = invF * 0.98;
        const len = e.r * (0.75 + f * 0.6);
        ev.sprite.scale.set(len, 0.55 * (1 - f * 0.35), 1);
        ev.sprite.rotation.set(-Math.PI * 0.42, 0, -(e.angle || 0));
        ev.sprite.renderOrder = Math.round(e.y * 100) + 35;
      } else if (e.kind === 'muzzle_glint' || e.kind === 'hit_spark') {
        // Crisp star-flash at bow release / arrow or sword impact!
        ev.sprite.visible = true;
        ev.sprite.material.map = e.kind === 'muzzle_glint' ? this.thrustTexture : this.glowTexture;
        ev.sprite.material.color.setHex(col);
        ev.sprite.material.opacity = invF * 0.95;
        const s = e.r * (0.55 + f * 0.9);
        ev.sprite.quaternion.copy(q);
        if (e.kind === 'muzzle_glint') ev.sprite.scale.set(s * 1.35, s * 0.68, 1);
        else ev.sprite.scale.set(s, s, 1);
        ev.sprite.renderOrder = Math.round(e.y * 100) + 45;
      } else if (e.kind === 'cast_circle') {
        // Rotating glowing Originium Arts spell circle on the ground/wall!
        ev.sprite.visible = true;
        ev.sprite.material.map = this.castTexture;
        ev.sprite.material.color.setHex(col);
        ev.sprite.material.opacity = Math.sin(f * Math.PI) * 0.95;
        const s = e.r * (1.35 + f * 0.45);
        ev.sprite.scale.set(s, s, 1);
        ev.sprite.rotation.set(-Math.PI * 0.5, 0, f * 2.8);
        ev.sprite.renderOrder = Math.round(e.y * 100) + 20;
      } else if (e.kind === 'fire_burst' || e.kind === 'fire_rain' || e.kind === 'explosion') {
        // Multi-layered fiery shockwave + billowing GLSL flame plume + ember shower!
        ev.ring.visible = true;
        const rad = Math.max(0.3, e.r * (0.28 + f * 0.85));
        ev.ring.scale.set(rad, 1, rad);
        ev.ring.material.color.setHex(col);
        ev.ring.material.opacity = invF * 0.88;
        ev.ring.renderOrder = Math.round(e.y * 100) + 18;

        ev.flame.visible = true;
        ev.flame.quaternion.copy(q);
        const fScale = Math.min(2.8, e.r * 0.68) * (0.78 + Math.sin(f * Math.PI) * 0.45);
        ev.flame.position.set(0, fScale * 0.42, 0);
        ev.flame.scale.set(fScale * 1.05, fScale * 1.32 * (1 - f * 0.35), 1);
        ev.flame.renderOrder = Math.round(e.y * 100) + 40;

        if (!e._burstSpawned) {
          e._burstSpawned = true;
          const n = e.kind === 'fire_rain' ? 18 : 10;
          for (let k = 0; k < n; k++) {
            const ang = (k / n) * Math.PI * 2 + Math.random() * 0.4;
            const spd = (1.6 + Math.random() * 2.8) * Math.min(2, e.r * 0.55);
            this._spawnParticle(
              e.x, 0.35, e.y,
              Math.cos(ang) * spd, 2.2 + Math.random() * 2.6, Math.sin(ang) * spd,
              k % 2 ? 0xffc848 : 0xff5218, 0.45 + Math.random() * 0.35, -3.5,
            );
          }
        }
      } else {
        // Standard tactical shock rings (shield_bash, arts_ring, heal, ice, deploy_ring, slash, gold_burst)
        ev.ring.visible = true;
        const rad = Math.max(0.28, e.r * (0.28 + f * 0.85));
        ev.ring.scale.set(rad, 1, rad);
        ev.ring.material.color.setHex(col);
        ev.ring.material.opacity = invF * 0.9;
        ev.ring.renderOrder = Math.round(e.y * 100) + 22;

        if (e.kind === 'shield_bash' || e.kind === 'deploy_ring') {
          ev.sprite.visible = true;
          ev.sprite.material.map = e.kind === 'deploy_ring' ? this.castTexture : this.glowTexture;
          ev.sprite.material.color.setHex(col);
          ev.sprite.material.opacity = invF * 0.8;
          ev.sprite.scale.set(rad * 1.4, rad * 1.4, 1);
          ev.sprite.rotation.set(-Math.PI * 0.5, 0, f * 2.2);
          ev.sprite.renderOrder = Math.round(e.y * 100) + 24;
        }
      }
    }

    if (this.rallyTimer > 0) {
      this.rallyTimer = Math.max(0, this.rallyTimer - dt);
      this.rallyRing.visible = this.rallyTimer > 0;
      const f = 1 - this.rallyTimer / 0.65;
      const s = 0.4 + f * 1.1;
      this.rallyRing.scale.set(s, 1, s);
      this.rallyRing.material.opacity = (1 - f) * 0.9;
    }
  }

  showRally(wx, wy, onWall = false) {
    this.rallyRing.position.set(wx, onWall ? WALL_TOP_Y + 0.08 : 0.1, wy);
    this.rallyTimer = 0.65;
    this.rallyRing.visible = true;
  }

  setSelectionBox(x0 = null, y0 = null, x1 = null, y1 = null) {
    if (x0 === null || y0 === null || x1 === null || y1 === null) {
      this.selectionBox = null;
      return;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.selectionBox = {
      x0: x0 - rect.left,
      y0: y0 - rect.top,
      x1: x1 - rect.left,
      y1: y1 - rect.top,
    };
  }

  // Screen-space 3D billboard hit-test so tapping a character's head, torso, or feet
  // reliably picks that exact character despite the ~38° HD-2D camera tilt!
  pickUnitAtScreen(sim, clientX, clientY, camp = 1, padPx = 10) {
    if (!sim) return null;
    this.updateCamera();
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    let best = null;
    let bestScore = Infinity;
    for (const u of sim.units) {
      if (!u.alive || u.camp !== camp) continue;
      const baseY = u.onWall ? WALL_TOP_Y : 0;
      const wh = u.def.worldHeight || 1.55;

      this._projVec.set(u.x, baseY, u.y).project(this.camera);
      if (this._projVec.z > 1) continue;
      const footX = rect.left + (this._projVec.x * 0.5 + 0.5) * rect.width;
      const footY = rect.top + (-this._projVec.y * 0.5 + 0.5) * rect.height;

      this._projVec.set(u.x, baseY + wh, u.y).project(this.camera);
      const headX = rect.left + (this._projVec.x * 0.5 + 0.5) * rect.width;
      const headY = rect.top + (-this._projVec.y * 0.5 + 0.5) * rect.height;

      const hPx = Math.max(24, footY - headY);
      const cx = (footX + headX) * 0.5;
      const halfW = Math.max(16, hPx * 0.34) + padPx;
      const topY = headY - padPx * 0.5;
      const botY = footY + padPx * 0.7;

      if (clientX < cx - halfW || clientX > cx + halfW || clientY < topY || clientY > botY) continue;

      const centerY = headY + hPx * 0.54;
      const nx = (clientX - cx) / halfW;
      const ny = (clientY - centerY) / (hPx * 0.54 + padPx);
      // Slight tie-breaker favoring units closer to the camera (larger u.y) matching visual overlap.
      const score = Math.hypot(nx, ny) - u.y * 0.005;
      if (score < bestScore) {
        bestScore = score;
        best = { unit: u, score };
      }
    }
    return best;
  }

  pickUnitsInScreenRect(sim, clientX0, clientY0, clientX1, clientY1, camp = 1) {
    if (!sim) return [];
    this.updateCamera();
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return [];
    const minX = Math.min(clientX0, clientX1) - 4;
    const maxX = Math.max(clientX0, clientX1) + 4;
    const minY = Math.min(clientY0, clientY1) - 4;
    const maxY = Math.max(clientY0, clientY1) + 4;

    const hits = [];
    for (const u of sim.units) {
      if (!u.alive || u.camp !== camp) continue;
      const baseY = u.onWall ? WALL_TOP_Y : 0;
      const wh = u.def.worldHeight || 1.55;
      this._projVec.set(u.x, baseY + wh * 0.45, u.y).project(this.camera);
      if (this._projVec.z > 1) continue;
      const sx = rect.left + (this._projVec.x * 0.5 + 0.5) * rect.width;
      const sy = rect.top + (-this._projVec.y * 0.5 + 0.5) * rect.height;
      if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) {
        hits.push(u);
      }
    }
    return hits;
  }

  setGhost(typeId, gx, gy, valid) {
    const def = typeId ? STRUCTURES[typeId] : null;
    if (!def || gx === null) { this.ghostMesh.visible = false; return; }
    this.ghostMesh.visible = true;
    const h = def.isTrap ? 0.12 : def.isTower ? 2.2 : def.walkableWall ? WALL_TOP_Y : 1.1;
    this.ghostMesh.scale.set(def.gw - 0.05, h, def.gh - 0.05);
    this.ghostMesh.position.set(gx + def.gw * 0.5, h * 0.5, gy + def.gh * 0.5);
    this.ghostMesh.material.color.setHex(valid ? 0x52f2c8 : 0xff4b5c);
  }

  screenToGrid(clientX, clientY, preferWall = false) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    if (preferWall && this.raycaster.ray.intersectPlane(this.wallPlane, this._hit)) {
      return { x: this._hit.x, y: this._hit.z };
    }
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this._hit)) {
      return { x: this._hit.x, y: this._hit.z };
    }
    return null;
  }

  panBy(dx, dz) {
    this.panX = THREE.MathUtils.clamp(this.panX + dx, 6, GRID_W - 4);
    this.panZ = THREE.MathUtils.clamp(this.panZ + dz, 4, GRID_H - 3);
  }

  setZoom(z) {
    this.zoom = THREE.MathUtils.clamp(z, 0.68, 1.55);
  }

  updateCamera() {
    const aspect = this.camera.aspect;
    const framing = THREE.MathUtils.clamp(1.2 / aspect, 1.0, 1.65) * this.zoom;
    this.camera.position.set(this.panX, 13.5 * framing, this.panZ + 17.5 * framing);
    this.camera.lookAt(this.panX, 0.3, this.panZ - 0.8);
    this.camera.updateMatrixWorld();
    this._focusPt.set(this.panX, 0.5, this.panZ).applyMatrix4(this.camera.matrixWorldInverse);
    this.hd2d.setFocus(-this._focusPt.z);
  }

  _syncRouteWarnings(sim, dt) {
    const show = sim.phase === 'prep';
    if (!show) {
      for (const rl of this.routeLanes) {
        rl.strip.visible = false;
        rl.beacon.visible = false;
      }
      return;
    }
    this.routeArrowTexture.offset.x -= dt * 1.45;
    const intel = sim.getNextWaveIntel();
    // Deduplicate lane rows cleanly (bucket into up to 3–4 visual lanes).
    const buckets = [];
    if (intel) {
      for (const ln of intel.lanes) {
        const existing = buckets.find(b => Math.abs(b.y - ln.yMid) < 2.2);
        if (existing) {
          existing.boss = existing.boss || ln.boss;
          existing.siege = existing.siege || ln.siege;
        } else {
          buckets.push({ y: ln.yMid, boss: ln.boss, siege: ln.siege });
        }
      }
    }
    const pulse = 0.72 + Math.sin(this.simTime * 5.2) * 0.22;
    for (let i = 0; i < this.routeLanes.length; i++) {
      const rl = this.routeLanes[i];
      const b = buckets[i];
      if (!b) {
        rl.strip.visible = false;
        rl.beacon.visible = false;
        continue;
      }
      const len = 19.5;
      rl.strip.visible = true;
      rl.strip.position.set(0.6 + len * 0.5, 0.045, b.y);
      rl.strip.scale.set(len, 1, b.boss ? 1.45 : 0.95);
      rl.strip.material.color.setHex(b.boss ? 0xff2438 : b.siege ? 0xff6e28 : 0xff3b3b);
      rl.strip.material.opacity = (b.boss ? 0.85 : 0.58) * pulse;

      rl.beacon.visible = true;
      rl.beacon.position.set(1.0, 0.06, b.y);
      const bs = (b.boss ? 1.15 : 0.72) * (0.9 + Math.sin(this.simTime * 6 + i) * 0.14);
      rl.beacon.scale.set(bs, 1, bs);
      rl.beacon.material.color.setHex(b.boss ? 0xff2238 : 0xff5242);
      rl.beacon.material.opacity = 0.88 * pulse;
    }
  }

  _drawHudOverlay(sim) {
    const ctx = this.hudCtx;
    if (!ctx) return;
    const w = this.hudCanvas.width;
    const h = this.hudCanvas.height;
    ctx.clearRect(0, 0, w, h);
    const dpr = w / Math.max(1, this.container.clientWidth || innerWidth);

    const project = (wx, wy, wz) => {
      this._projVec.set(wx, wz, wy).project(this.camera);
      if (this._projVec.z > 1) return null;
      return {
        x: (this._projVec.x * 0.5 + 0.5) * w,
        y: (-this._projVec.y * 0.5 + 0.5) * h,
      };
    };

    // Draw crisp operator name + star tag above selected allied operators (auto-stacked when bunched)!
    const placedTags = [];
    for (const uid of sim.selectedUnitIds) {
      const u = sim.units.find(x => x.uid === uid && x.alive && x.camp === 1);
      if (!u) continue;
      const p = project(u.x, u.y, (u.onWall ? WALL_TOP_Y : 0) + (u.def.worldHeight || 1.55) + 0.62);
      if (!p) continue;
      const label = `${'★'.repeat(u.stars || 3)} ${u.opName || u.def.name}`;
      ctx.save();
      ctx.font = `800 ${Math.round(12 * dpr)}px Bahnschrift, "Microsoft YaHei", sans-serif`;
      const tw = ctx.measureText(label).width;
      const padX = 8 * dpr, padY = 4 * dpr;
      const bh = 18 * dpr;
      const fullW = tw + padX * 2;
      const stepY = bh + padY + 3 * dpr;
      let py = p.y;
      for (let guard = 0; guard < 6; guard++) {
        const hit = placedTags.find(t => Math.abs(p.x - t.x) < (fullW + t.w) * 0.52 && Math.abs(py - t.y) < stepY);
        if (!hit) break;
        py = hit.y - stepY;
      }
      placedTags.push({ x: p.x, y: py, w: fullW });
      ctx.fillStyle = 'rgba(14, 16, 20, 0.88)';
      ctx.fillRect(p.x - tw * 0.5 - padX, py - bh * 0.5 - padY * 0.5, fullW, bh + padY);
      ctx.fillStyle = u.stars >= 6 ? '#ff8b30' : u.stars === 5 ? '#f5c71a' : '#2ec4ff';
      ctx.fillRect(p.x - tw * 0.5 - padX, py - bh * 0.5 - padY * 0.5, 3 * dpr, bh + padY);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, p.x + 1.5 * dpr, py);
      ctx.restore();
    }

    // Draw tactical box-selection marquee rectangle when dragging!
    if (this.selectionBox) {
      const bx = Math.min(this.selectionBox.x0, this.selectionBox.x1) * dpr;
      const by = Math.min(this.selectionBox.y0, this.selectionBox.y1) * dpr;
      const bw = Math.abs(this.selectionBox.x1 - this.selectionBox.x0) * dpr;
      const bh = Math.abs(this.selectionBox.y1 - this.selectionBox.y0) * dpr;
      if (bw > 2 && bh > 2) {
        ctx.save();
        ctx.fillStyle = 'rgba(52, 200, 255, 0.16)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = '#34c8ff';
        ctx.lineWidth = Math.max(1.5, 1.5 * dpr);
        ctx.strokeRect(bx, by, bw, bh);
        ctx.restore();
      }
    }

    // Draw floating combat numbers, CRITs, +LMD pops, and Arknights auto-skill callouts!
    if (!sim.floatTexts?.length) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of sim.floatTexts) {
      const f = Math.min(1, ft.t / Math.max(0.05, ft.duration));
      const rise = (ft.kind === 'skill' ? 0.65 : 0.95) * (1 - (1 - f) * (1 - f));
      const p = project(ft.x, ft.y, (ft.z || 1.0) + rise);
      if (!p) continue;
      const alpha = f < 0.7 ? 1 : Math.max(0, (1 - f) / 0.3);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (ft.kind === 'skill') {
        const fs = Math.round(13 * dpr);
        ctx.font = `900 ${fs}px Bahnschrift, "Microsoft YaHei", sans-serif`;
        const tw = ctx.measureText(ft.text).width;
        const pad = 8 * dpr;
        ctx.fillStyle = 'rgba(12, 15, 20, 0.88)';
        ctx.fillRect(p.x - tw * 0.5 - pad, p.y - fs * 0.72, tw + pad * 2, fs * 1.44);
        ctx.fillStyle = '#f5c71a';
        ctx.fillRect(p.x - tw * 0.5 - pad, p.y - fs * 0.72, 3 * dpr, fs * 1.44);
        ctx.fillStyle = '#fff5d0';
        ctx.fillText(ft.text, p.x + 1.5 * dpr, p.y);
      } else {
        const popScale = f < 0.16 ? 1 + (0.16 - f) * 2.2 : 1;
        const baseSz = ft.kind === 'crit' ? 16 : ft.kind === 'gold' ? 13 : 12;
        const fs = Math.round(baseSz * dpr * popScale);
        ctx.font = `900 ${fs}px Bahnschrift, "DIN Alternate", sans-serif`;
        ctx.lineWidth = 3 * dpr;
        ctx.strokeStyle = 'rgba(10, 12, 16, 0.85)';
        ctx.strokeText(ft.text, p.x, p.y);
        ctx.fillStyle = ft.kind === 'arts' ? '#cfa6ff'
          : ft.kind === 'fire' ? '#ff8533'
            : ft.kind === 'crit' ? '#ffe04d'
              : ft.kind === 'heal' ? '#56f0b0'
                : ft.kind === 'gold' ? '#f5c71a'
                  : ft.kind === 'dodge' ? '#70ecff' : '#f4f7fb';
        ctx.fillText(ft.text, p.x, p.y);
      }
      ctx.restore();
    }
  }

  render(sim, dt, showZones = true, simDt = dt) {
    this.simTime += dt;
    this.fireTimeUniform.value = this.simTime;
    this.buildZoneOutline.visible = showZones;
    this.pitchZoneOutline.visible = showZones;
    this.updateCamera();
    this._syncStructures(sim, dt);
    this._syncUnits(sim, dt, simDt);
    this._syncProjectilesAndFX(sim, dt);
    this._syncRouteWarnings(sim, dt);
    this._updateParticles(dt);
    this._updateWeather(dt);
    this.hd2d.render();
    this._drawHudOverlay(sim);
  }

  resize() {
    const w = this.container.clientWidth || innerWidth;
    const h = this.container.clientHeight || innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.getDrawingBufferSize(this._drawSize);
    this.hd2d.setSize(this._drawSize.x, this._drawSize.y);
    this.hd2d.setViewport(w, h);
    const hudDpr = Math.min(devicePixelRatio || 1, 1.5);
    this.hudCanvas.width = Math.max(1, Math.floor(w * hudDpr));
    this.hudCanvas.height = Math.max(1, Math.floor(h * hudDpr));
  }

  dispose() {
    this.hd2d.dispose();
    this.spriteBank.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.hudCanvas?.remove();
  }
}
