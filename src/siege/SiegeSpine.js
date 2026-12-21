import * as THREE from 'three';
import { ACES_GLSL } from '../lens.js';

const assetBase = import.meta.env.BASE_URL;
const QUAD_TRIANGLES = [0, 1, 2, 2, 3, 0];

// Real-time Spine 3.8 skeletal runtime for Three.js HD-2D rendering.
// Each unit renders as a single native Three.js Mesh on Layer 1 with:
//   - Full 60-120 FPS continuous skeletal interpolation & smooth AnimationState cross-fading
//   - Exact HD-2D 3D depth occlusion against walls/towers/buildings (uDepth)
//   - ACESFilmic tone mapping, hit flash, freeze/burn tint, fade-out alpha
//   - Spine ClippingAttachment + Normal & Additive blend modes in 1 draw call
export class SiegeSpineInstance {
  constructor(species, worldHeight, depthUniform, sizeUniform) {
    this.species = species;
    this.worldHeight = worldHeight || 1.55;
    this.activeModelKey = null;
    this.activeState = null;
    this.lastAttackCount = -1;
    this.dirty = true;

    const spine = globalThis.spine;
    this.clipper = new spine.SkeletonClipping();
    this.tempColor = new spine.Color();
    this.tempDark = new spine.Color(0, 0, 0, 0);
    this.scratchVerts = new Float32Array(1024);

    const makeRig = (model) => {
      if (!model) return null;
      const skeleton = new spine.Skeleton(model.skeletonData);
      if (model.skeletonData.defaultSkin) skeleton.setSkin(model.skeletonData.defaultSkin);
      skeleton.setSlotsToSetupPose();
      const stateData = new spine.AnimationStateData(model.skeletonData);
      stateData.defaultMix = 0.12;
      const animState = new spine.AnimationState(stateData);
      const scale = this.worldHeight / Math.max(20, model.bodyHeight);
      return { model, skeleton, animState, scale, groundY: model.groundY, centerX: model.centerX };
    };

    this.rigs = {
      front: makeRig(species.front),
      build: makeRig(species.build),
    };

    // Pre-allocated dynamic BufferGeometry (auto-grows only if a boss/hero needs more).
    this.maxVerts = 512;
    this.maxIndices = 1536;
    this.posArr = new Float32Array(this.maxVerts * 3);
    this.uvArr = new Float32Array(this.maxVerts * 2);
    this.colArr = new Float32Array(this.maxVerts * 4);
    this.blendArr = new Float32Array(this.maxVerts);
    this.idxArr = new Uint16Array(this.maxIndices);

    this.geometry = new THREE.BufferGeometry();
    this._bindBuffers();
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      uniforms: {
        uMap: { value: species.front.texture },
        uTint: { value: new THREE.Color(1, 1, 1) },
        uFlash: { value: 0 },
        uAlpha: { value: 1 },
        uDepth: depthUniform,
        uSize: sizeUniform,
      },
      vertexShader: /* glsl */`
        attribute vec4 aColor;
        attribute float aBlend;
        varying vec2 vUv;
        varying vec4 vColor;
        varying float vBlend;
        void main() {
          vUv = uv;
          vColor = aColor;
          vBlend = aBlend;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        ${ACES_GLSL}
        uniform sampler2D uMap;
        uniform vec3 uTint;
        uniform float uFlash;
        uniform float uAlpha;
        uniform sampler2D uDepth;
        uniform vec2 uSize;
        varying vec2 vUv;
        varying vec4 vColor;
        varying float vBlend;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float a = tex.a * vColor.a * uAlpha;
          if (a < 0.03) discard;
          // Respect HD-2D courtyard/wall 3D depth occlusion!
          if (gl_FragCoord.z > texture2D(uDepth, gl_FragCoord.xy / uSize).r + 0.00001) discard;
          vec3 lin = tex.rgb * vColor.rgb * uTint;
          lin = mix(lin, vec3(1.8, 1.65, 1.5), uFlash);
          vec3 outCol = fastSRGB(hd2dACES(lin));
          // Additive Spine slots output alpha=0 in premultiplied blending for true additive glow in 1 draw call!
          gl_FragColor = vec4(outCol * a, vBlend > 0.5 ? 0.0 : a);
        }
      `,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.layers.set(1);
    this.mesh.frustumCulled = false;
  }

  _bindBuffers() {
    const posAttr = new THREE.BufferAttribute(this.posArr, 3);
    const uvAttr = new THREE.BufferAttribute(this.uvArr, 2);
    const colAttr = new THREE.BufferAttribute(this.colArr, 4);
    const blendAttr = new THREE.BufferAttribute(this.blendArr, 1);
    const idxAttr = new THREE.BufferAttribute(this.idxArr, 1);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    uvAttr.setUsage(THREE.DynamicDrawUsage);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    blendAttr.setUsage(THREE.DynamicDrawUsage);
    idxAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', posAttr);
    this.geometry.setAttribute('uv', uvAttr);
    this.geometry.setAttribute('aColor', colAttr);
    this.geometry.setAttribute('aBlend', blendAttr);
    this.geometry.setIndex(idxAttr);
  }

  _ensureCapacity(needVerts, needIndices) {
    if (needVerts <= this.maxVerts && needIndices <= this.maxIndices) return;
    while (this.maxVerts < needVerts) this.maxVerts *= 2;
    while (this.maxIndices < needIndices) this.maxIndices *= 2;
    const nextPos = new Float32Array(this.maxVerts * 3);
    const nextUv = new Float32Array(this.maxVerts * 2);
    const nextCol = new Float32Array(this.maxVerts * 4);
    const nextBlend = new Float32Array(this.maxVerts);
    const nextIdx = new Uint16Array(this.maxIndices);
    nextPos.set(this.posArr);
    nextUv.set(this.uvArr);
    nextCol.set(this.colArr);
    nextBlend.set(this.blendArr);
    nextIdx.set(this.idxArr);
    this.posArr = nextPos;
    this.uvArr = nextUv;
    this.colArr = nextCol;
    this.blendArr = nextBlend;
    this.idxArr = nextIdx;
    this._bindBuffers();
  }

  update(dt, state, attackDuration = 0.65, attackCount = 0, frozen = false) {
    const meta = this.species.meta;
    const clip = meta.clips[state] || meta.clips.idle;
    const modelKey = (clip.model === 'build' && this.rigs.build) ? 'build' : 'front';
    const rig = this.rigs[modelKey];
    if (!rig) return;

    const switchedModel = this.activeModelKey !== modelKey;
    const isNewAttack = state === 'attack' && attackCount !== this.lastAttackCount;
    const switchedState = this.activeState !== state || switchedModel || isNewAttack;

    if (switchedModel) {
      this.activeModelKey = modelKey;
      this.material.uniforms.uMap.value = rig.model.texture;
    }

    if (switchedState) {
      this.activeState = state;
      if (state === 'attack') this.lastAttackCount = attackCount;
      if (switchedModel) {
        rig.skeleton.setToSetupPose();
        rig.animState.clearTracks();
      }
      const entry = rig.animState.setAnimation(0, clip.anim, clip.loop);
      if (state === 'attack') {
        entry.timeScale = clip.duration / Math.max(0.18, attackDuration || 0.65);
      } else if (state === 'die') {
        entry.timeScale = clip.duration / 0.85;
      } else {
        entry.timeScale = 1.0;
      }
      // Randomize initial idle phase so identical units don't breathe in lockstep.
      if (state === 'idle' && switchedModel) {
        entry.trackTime = Math.random() * clip.duration;
      }
      this.dirty = true;
    }

    if (frozen && !this.dirty) return;

    const step = frozen ? 0 : Math.min(Math.max(0, dt), 0.05);
    if (step > 0 || this.dirty) {
      rig.animState.update(step);
      rig.animState.apply(rig.skeleton);
      rig.skeleton.updateWorldTransform();
      this._buildMesh(rig);
      this.dirty = false;
    }
  }

  _buildMesh(rig) {
    const spine = globalThis.spine;
    const { skeleton, scale, groundY, centerX } = rig;
    const drawOrder = skeleton.drawOrder;
    const skelColor = skeleton.color;
    const clipper = this.clipper;
    const finalColor = this.tempColor;
    const darkColor = this.tempDark;

    let vCount = 0;
    let iCount = 0;

    for (let i = 0, n = drawOrder.length; i < n; i++) {
      const slot = drawOrder[i];
      if (!slot.bone.active) {
        clipper.clipEndWithSlot(slot);
        continue;
      }
      const attachment = slot.getAttachment();
      if (!attachment) {
        clipper.clipEndWithSlot(slot);
        continue;
      }

      if (attachment instanceof spine.ClippingAttachment) {
        clipper.clipStart(slot, attachment);
        continue;
      }

      let numVerts = 0;
      let triangles = null;
      let uvs = null;
      let attColor = null;

      if (attachment instanceof spine.RegionAttachment) {
        numVerts = 4;
        attachment.computeWorldVertices(slot.bone, this.scratchVerts, 0, 2);
        triangles = QUAD_TRIANGLES;
        uvs = attachment.uvs;
        attColor = attachment.color;
      } else if (attachment instanceof spine.MeshAttachment) {
        const wLen = attachment.worldVerticesLength;
        numVerts = wLen >> 1;
        if (wLen > this.scratchVerts.length) this.scratchVerts = new Float32Array(wLen * 2);
        attachment.computeWorldVertices(slot, 0, wLen, this.scratchVerts, 0, 2);
        triangles = attachment.triangles;
        uvs = attachment.uvs;
        attColor = attachment.color;
      } else {
        clipper.clipEndWithSlot(slot);
        continue;
      }

      const slotColor = slot.color;
      finalColor.r = skelColor.r * slotColor.r * attColor.r;
      finalColor.g = skelColor.g * slotColor.g * attColor.g;
      finalColor.b = skelColor.b * slotColor.b * attColor.b;
      finalColor.a = skelColor.a * slotColor.a * attColor.a;

      if (finalColor.a <= 0.004) {
        clipper.clipEndWithSlot(slot);
        continue;
      }

      const isAdditive = slot.data.blendMode === spine.BlendMode.Additive ? 1.0 : 0.0;

      if (clipper.isClipping()) {
        clipper.clipTriangles(this.scratchVerts, numVerts * 2, triangles, triangles.length, uvs, finalColor, darkColor, false);
        const cVerts = clipper.clippedVertices;
        const cTris = clipper.clippedTriangles;
        const addV = cVerts.length / 8;
        const addI = cTris.length;
        if (addV > 0 && addI > 0) {
          this._ensureCapacity(vCount + addV, iCount + addI);
          const pos = this.posArr;
          const uv = this.uvArr;
          const col = this.colArr;
          const blend = this.blendArr;
          const idx = this.idxArr;
          for (let v = 0; v < addV; v++) {
            const sv = v * 8;
            const vi = vCount + v;
            const p3 = vi * 3;
            const u2 = vi * 2;
            const c4 = vi * 4;
            pos[p3] = (cVerts[sv] - centerX) * scale;
            pos[p3 + 1] = (cVerts[sv + 1] - groundY) * scale;
            pos[p3 + 2] = 0;
            col[c4] = cVerts[sv + 2];
            col[c4 + 1] = cVerts[sv + 3];
            col[c4 + 2] = cVerts[sv + 4];
            col[c4 + 3] = cVerts[sv + 5];
            uv[u2] = cVerts[sv + 6];
            uv[u2 + 1] = cVerts[sv + 7];
            blend[vi] = isAdditive;
          }
          for (let t = 0; t < addI; t++) idx[iCount + t] = vCount + cTris[t];
          vCount += addV;
          iCount += addI;
        }
      } else {
        const addI = triangles.length;
        this._ensureCapacity(vCount + numVerts, iCount + addI);
        const pos = this.posArr;
        const uv = this.uvArr;
        const col = this.colArr;
        const blend = this.blendArr;
        const idx = this.idxArr;
        const sr = finalColor.r, sg = finalColor.g, sb = finalColor.b, sa = finalColor.a;
        const sv = this.scratchVerts;
        for (let v = 0; v < numVerts; v++) {
          const v2 = v * 2;
          const vi = vCount + v;
          const p3 = vi * 3;
          const u2 = vi * 2;
          const c4 = vi * 4;
          pos[p3] = (sv[v2] - centerX) * scale;
          pos[p3 + 1] = (sv[v2 + 1] - groundY) * scale;
          pos[p3 + 2] = 0;
          uv[u2] = uvs[v2];
          uv[u2 + 1] = uvs[v2 + 1];
          col[c4] = sr;
          col[c4 + 1] = sg;
          col[c4 + 2] = sb;
          col[c4 + 3] = sa;
          blend[vi] = isAdditive;
        }
        for (let t = 0; t < addI; t++) idx[iCount + t] = vCount + triangles[t];
        vCount += numVerts;
        iCount += addI;
      }

      clipper.clipEndWithSlot(slot);
    }
    clipper.clipEnd();

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.uv.needsUpdate = true;
    this.geometry.attributes.aColor.needsUpdate = true;
    this.geometry.attributes.aBlend.needsUpdate = true;
    this.geometry.index.needsUpdate = true;
    this.geometry.setDrawRange(0, iCount);
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class SiegeSpineBank {
  constructor(renderer, depthUniform, sizeUniform) {
    this.renderer = renderer;
    this.depthUniform = depthUniform;
    this.sizeUniform = sizeUniform;
    this.catalog = null;
    this.species = new Map();
    this.loading = new Map();
  }

  async init() {
    if (this.catalog) return this.catalog;
    const res = await fetch(`${assetBase}assets/siege/catalog.json`);
    if (!res.ok) throw new Error(`catalog HTTP ${res.status}`);
    this.catalog = await res.json();
    return this.catalog;
  }

  getMeta(spriteId) {
    return this.catalog?.units?.[spriteId] || null;
  }

  portraitStyle(spriteId) {
    const p = this.catalog?.portraits;
    const meta = this.getMeta(spriteId);
    if (!p || !meta || meta.portrait < 0) return '';
    const col = meta.portrait % p.columns;
    const row = Math.floor(meta.portrait / p.columns);
    const posX = p.columns > 1 ? (col / (p.columns - 1)) * 100 : 0;
    const posY = p.rows > 1 ? (row / (p.rows - 1)) * 100 : 0;
    return `background-image:url(${assetBase}assets/siege/${p.image});background-size:${p.columns * 100}% ${p.rows * 100}%;background-position:${posX.toFixed(3)}% ${posY.toFixed(3)}%;`;
  }

  async ensureLoaded(spriteIds) {
    await this.init();
    const unique = [...new Set(spriteIds)].filter(id => this.catalog.units[id] && !this.species.has(id));
    await Promise.all(unique.map(id => this._loadSpecies(id)));
  }

  async _loadModel(entry) {
    const spine = globalThis.spine;
    if (!spine) throw new Error('Spine 3.8 runtime not loaded');
    const [skelRes, atlasRes, imgRes] = await Promise.all([
      fetch(`${assetBase}assets/siege/${entry.skel}`),
      fetch(`${assetBase}assets/siege/${entry.atlas}`),
      fetch(`${assetBase}assets/siege/${entry.image}`),
    ]);
    if (!skelRes.ok) throw new Error(`${entry.skel} HTTP ${skelRes.status}`);
    if (!atlasRes.ok) throw new Error(`${entry.atlas} HTTP ${atlasRes.status}`);
    if (!imgRes.ok) throw new Error(`${entry.image} HTTP ${imgRes.status}`);

    const [skelBuf, atlasText, imgBlob] = await Promise.all([
      skelRes.arrayBuffer(),
      atlasRes.text(),
      imgRes.blob(),
    ]);
    const bitmap = await createImageBitmap(imgBlob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const w = bitmap.width;
    const h = bitmap.height;

    const texture = new THREE.Texture(bitmap);
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    this.renderer.initTexture(texture);
    bitmap.close();

    const stubTex = {
      setFilters() {},
      setWraps() {},
      dispose() {},
      getImage() { return { width: w, height: h }; },
    };
    const atlas = new spine.TextureAtlas(atlasText, () => stubTex);
    const binary = new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(atlas));
    const skeletonData = binary.readSkeletonData(new Uint8Array(skelBuf));

    return {
      skeletonData,
      texture,
      bodyHeight: entry.bodyHeight,
      groundY: entry.groundY,
      centerX: entry.centerX,
    };
  }

  async _loadSpecies(spriteId) {
    if (this.species.has(spriteId)) return this.species.get(spriteId);
    if (this.loading.has(spriteId)) return this.loading.get(spriteId);
    const meta = this.catalog.units[spriteId];
    const p = (async () => {
      try {
        const [front, build] = await Promise.all([
          this._loadModel(meta.front),
          meta.build ? this._loadModel(meta.build) : Promise.resolve(null),
        ]);
        const rec = { meta, front, build };
        this.species.set(spriteId, rec);
        return rec;
      } finally {
        this.loading.delete(spriteId);
      }
    })();
    this.loading.set(spriteId, p);
    return p;
  }

  requestLoad(spriteId) {
    if (!this.catalog?.units?.[spriteId] || this.species.has(spriteId) || this.loading.has(spriteId)) return;
    this._loadSpecies(spriteId).catch(() => {});
  }

  createInstance(spriteId, worldHeight) {
    const sp = this.species.get(spriteId);
    if (!sp) return null;
    return new SiegeSpineInstance(sp, worldHeight, this.depthUniform, this.sizeUniform);
  }

  pruneUnused(keepIds) {
    const keep = new Set(keepIds);
    for (const [id, sp] of this.species) {
      if (!keep.has(id)) {
        sp.front?.texture?.dispose();
        sp.build?.texture?.dispose();
        this.species.delete(id);
      }
    }
  }

  dispose() {
    for (const sp of this.species.values()) {
      sp.front?.texture?.dispose();
      sp.build?.texture?.dispose();
    }
    this.species.clear();
  }
}
