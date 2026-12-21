import * as THREE from 'three';
import { ACES_GLSL } from '../lens.js';

const assetBase = import.meta.env.BASE_URL;

// Loads and caches compact single-page Y-pre-flipped PRTS Spine WebP sheets
// for Fortress Siege combat units. One shared GPU texture per unit species.
export class SiegeSpriteBank {
  constructor(renderer, depthUniform, sizeUniform) {
    this.renderer = renderer;
    this.depthUniform = depthUniform;
    this.sizeUniform = sizeUniform;
    this.catalog = null;
    this.textures = new Map();
    this.loading = new Map();
    this.planeGeometry = new THREE.PlaneGeometry(1, 1);
  }

  async init() {
    if (this.catalog) return this.catalog;
    const res = await fetch(`${assetBase}assets/siege/catalog.json`);
    if (!res.ok) throw new Error(`catalog HTTP ${res.status}`);
    this.catalog = await res.json();
    return this.catalog;
  }

  getMeta(spriteId) {
    return this.catalog?.[spriteId] || null;
  }

  async ensureLoaded(spriteIds) {
    await this.init();
    const unique = [...new Set(spriteIds)].filter(id => this.catalog[id] && !this.textures.has(id));
    await Promise.all(unique.map(id => this._loadTexture(id)));
  }

  async _loadTexture(spriteId) {
    if (this.textures.has(spriteId)) return this.textures.get(spriteId);
    if (this.loading.has(spriteId)) return this.loading.get(spriteId);
    const meta = this.catalog[spriteId];
    const p = (async () => {
      try {
        const res = await fetch(`${assetBase}assets/siege/${meta.image}`);
        if (!res.ok) throw new Error(`${meta.image} HTTP ${res.status}`);
        const blob = await res.blob();
        const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        const tex = new THREE.Texture(bitmap);
        tex.flipY = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        this.renderer.initTexture(tex);
        bitmap.close();
        this.textures.set(spriteId, tex);
        return tex;
      } finally {
        this.loading.delete(spriteId);
      }
    })();
    this.loading.set(spriteId, p);
    return p;
  }

  createMaterial(spriteId) {
    const tex = this.textures.get(spriteId) || null;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      uniforms: {
        uMap: { value: tex },
        uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
        uTint: { value: new THREE.Color(1, 1, 1) },
        uFlash: { value: 0 },
        uAlpha: { value: 1 },
        uDepth: this.depthUniform,
        uSize: this.sizeUniform,
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        ${ACES_GLSL}
        uniform sampler2D uMap;
        uniform vec4 uRect;
        uniform vec3 uTint;
        uniform float uFlash;
        uniform float uAlpha;
        uniform sampler2D uDepth;
        uniform vec2 uSize;
        varying vec2 vUv;
        void main() {
          vec4 tex = texture2D(uMap, uRect.xy + vUv * uRect.zw);
          if (tex.a < 0.12) discard;
          // Respect HD-2D courtyard/wall 3D depth occlusion!
          if (gl_FragCoord.z > texture2D(uDepth, gl_FragCoord.xy / uSize).r + 0.00001) discard;
          // uMap uses SRGBColorSpace (SRGB8_ALPHA8), so tex.rgb is already linear!
          vec3 lin = tex.rgb * uTint;
          lin = mix(lin, vec3(1.8, 1.65, 1.5), uFlash);
          float a = tex.a * uAlpha;
          vec3 outCol = fastSRGB(hd2dACES(lin));
          gl_FragColor = vec4(outCol * a, a);
        }
      `,
    });
    return mat;
  }

  requestLoad(spriteId) {
    if (!this.catalog?.[spriteId] || this.textures.has(spriteId) || this.loading.has(spriteId)) return;
    this._loadTexture(spriteId).catch(() => {});
  }

  pruneUnused(keepIds) {
    const keep = new Set(keepIds);
    for (const [id, tex] of this.textures) {
      if (!keep.has(id)) {
        tex.dispose();
        this.textures.delete(id);
      }
    }
  }

  frameRect(meta, state, animTime, outRect, durationOverride = null) {
    const clip = meta.clips[state] || meta.clips.idle;
    const duration = Math.max(0.05, durationOverride || clip.duration);
    const ratio = clip.loop
      ? ((animTime % duration) + duration) % duration / duration
      : Math.min(0.999, Math.max(0, animTime / duration));
    const local = Math.min(clip.frames - 1, Math.floor(ratio * clip.frames));
    const frame = clip.start + local;
    const col = frame % meta.columns;
    const row = Math.floor(frame / meta.columns);
    const inset = 0.5 / meta.cellSize;
    const u = (col + inset) / meta.columns;
    const v = 1 - (row + 1 - inset) / meta.rows;
    const w = (1 - 2 * inset) / meta.columns;
    const h = (1 - 2 * inset) / meta.rows;
    outRect.set(u, v, w, h);
  }

  dispose() {
    for (const tex of this.textures.values()) tex.dispose();
    this.textures.clear();
    this.planeGeometry.dispose();
  }
}
