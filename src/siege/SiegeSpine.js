import * as THREE from 'three';
import { ACES_GLSL } from '../lens.js';

const assetBase = import.meta.env.BASE_URL;
const QUAD_TRIANGLES = [0, 1, 2, 2, 3, 0];
const FOOT_BONE_RE = /(foot|shoe|toe|ankle|calf|shin|leg|paw)/i;
const SKIP_BONE_RE = /(hair|skirt|coat|cape|cloak|weapon|sword|gun|bow|tail|rope|ribbon|cloth|wing|muzzle|ponytail)/i;

// Measure a Spine rig's physical ground-contact foot-sweep speed (in normalized
// world-height units per second at timeScale = 1.0) during its Move stance phase.
// Multiplying by a unit's actual worldHeight gives the exact floor velocity at
// which its planted foot has ZERO horizontal slip/drift!
export function measureNormalizedWalkSpeed(skeletonData, bodyHeight, groundY, animName = null) {
  const spine = globalThis.spine;
  if (!spine || !skeletonData) return 0.55;
  const anim = (animName && skeletonData.findAnimation(animName))
    || skeletonData.animations.find(a => /move_loop|^move$|walk|run_loop/i.test(a.name))
    || skeletonData.animations.find(a => /move|walk|run/i.test(a.name));
  if (!anim || anim.duration < 0.05) return 0.55;

  const skel = new spine.Skeleton(skeletonData);
  if (skeletonData.defaultSkin) skel.setSkin(skeletonData.defaultSkin);
  skel.setSlotsToSetupPose();
  skel.updateWorldTransform();
  const normScale = 1.0 / Math.max(20, bodyHeight);

  let cands = skel.bones.filter(b => b !== skel.getRootBone() && FOOT_BONE_RE.test(b.data.name) && !SKIP_BONE_RE.test(b.data.name));
  const hasExplicitFoot = cands.length > 0;
  if (!cands.length) {
    cands = skel.bones.filter(b => b !== skel.getRootBone() && !SKIP_BONE_RE.test(b.data.name) && (b.worldY - groundY) < bodyHeight * 0.25);
  }
  if (!cands.length) return 0.62;

  const st = new spine.AnimationState(new spine.AnimationStateData(skeletonData));
  st.setAnimation(0, anim.name, true);
  st.update(anim.duration);
  st.apply(skel);
  skel.updateWorldTransform();

  const N = 36;
  const dt = anim.duration / N;
  const xs = cands.map(() => new Float32Array(N + 1));
  const ys = cands.map(() => new Float32Array(N + 1));
  for (let i = 0; i <= N; i++) {
    if (i > 0) st.update(dt);
    st.apply(skel);
    skel.updateWorldTransform();
    for (let bi = 0; bi < cands.length; bi++) {
      xs[bi][i] = cands[bi].worldX;
      ys[bi][i] = cands[bi].worldY;
    }
  }

  let bestNormSpeed = 0;
  for (let bi = 0; bi < cands.length; bi++) {
    const bx = xs[bi], by = ys[bi];
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i <= N; i++) {
      if (by[i] < minY) minY = by[i];
      if (by[i] > maxY) maxY = by[i];
    }
    const yThresh = minY + Math.max(4, (maxY - minY) * 0.48);
    let stanceDist = 0, stanceTime = 0;
    for (let i = 0; i < N; i++) {
      const dx = bx[i + 1] - bx[i];
      const midY = (by[i] + by[i + 1]) * 0.5;
      if (dx < -0.05 && midY <= yThresh) {
        stanceDist += (-dx) * normScale;
        stanceTime += dt;
      }
    }
    if (stanceTime >= anim.duration * 0.14) {
      const v = stanceDist / stanceTime;
      if (v > bestNormSpeed) bestNormSpeed = v;
    }
  }
  if (!hasExplicitFoot && bestNormSpeed < 0.24) return 0.65; // Crawling Originium slug fallback
  return Math.max(0.28, Math.min(1.90, bestNormSpeed || 0.55));
}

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
    this.lastSkillCount = -1;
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
      let hasClipping = false;
      for (const skin of model.skeletonData.skins) {
        for (const attMap of skin.attachments) {
          if (!attMap) continue;
          for (const key in attMap) {
            if (attMap[key] instanceof spine.ClippingAttachment) { hasClipping = true; break; }
          }
          if (hasClipping) break;
        }
        if (hasClipping) break;
      }
      const naturalWalkSpeed = Math.max(0.38, (model.normWalkSpeed || 0.55) * this.worldHeight);
      return { model, skeleton, animState, scale, groundY: model.groundY, centerX: model.centerX, hasClipping, naturalWalkSpeed };
    };

    this.rigs = {
      front: makeRig(species.front),
      build: makeRig(species.build),
    };

    // Pre-allocated single interleaved VBO (8 floats/vert: x, y, u, v, r, g, b, signedAlpha).
    // Negative alpha encodes Spine Additive blend mode in 0 extra bytes and 1 bufferSubData upload!
    this.maxVerts = 512;
    this.maxIndices = 1536;
    this.vertArr = new Float32Array(this.maxVerts * 8);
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
        varying vec2 vUv;
        varying vec4 vColor;
        varying float vStandDepth;
        void main() {
          vUv = uv;
          vColor = aColor;
          vec4 mvPos = modelViewMatrix * vec4(position.xy, 0.0, 1.0);
          gl_Position = projectionMatrix * mvPos;
          // Project depth onto the character's upright vertical 3D stand plane (z = footZ)
          // instead of the camera-tilted billboard so walls/gate piers BEHIND the character
          // never slice into their head or back!
          vec3 viewUp = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          float tanPitch = clamp(viewUp.z / max(0.35, viewUp.y), 0.0, 0.95);
          float standMvZ = mvPos.z + max(0.0, position.y) * tanPitch;
          vec4 standClip = projectionMatrix * vec4(mvPos.xy, standMvZ, 1.0);
          vStandDepth = (standClip.z / standClip.w) * 0.5 + 0.5;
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
        varying float vStandDepth;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float a = tex.a * abs(vColor.a) * uAlpha;
          if (a < 0.03) discard;
          // Respect true upright 3D depth occlusion against foreground walls/buildings!
          if (vStandDepth > texture2D(uDepth, gl_FragCoord.xy / uSize).r + 0.00015) discard;
          vec3 lin = tex.rgb * vColor.rgb * uTint;
          lin = mix(lin, vec3(1.8, 1.65, 1.5), uFlash);
          vec3 outCol = fastSRGB(hd2dACES(lin));
          // Additive Spine slots (negative signed alpha) output alpha=0 in premultiplied blending!
          gl_FragColor = vec4(outCol * a, vColor.a < 0.0 ? 0.0 : a);
        }
      `,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.layers.set(1);
    this.mesh.frustumCulled = false;
  }

  _bindBuffers() {
    this.interleaved = new THREE.InterleavedBuffer(this.vertArr, 8);
    this.interleaved.setUsage(THREE.DynamicDrawUsage);
    this.indexAttr = new THREE.BufferAttribute(this.idxArr, 1);
    this.indexAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(this.interleaved, 2, 0));
    this.geometry.setAttribute('uv', new THREE.InterleavedBufferAttribute(this.interleaved, 2, 2));
    this.geometry.setAttribute('aColor', new THREE.InterleavedBufferAttribute(this.interleaved, 4, 4));
    this.geometry.setIndex(this.indexAttr);
  }

  _ensureCapacity(needVerts, needIndices) {
    if (needVerts <= this.maxVerts && needIndices <= this.maxIndices) return;
    while (this.maxVerts < needVerts) this.maxVerts *= 2;
    while (this.maxIndices < needIndices) this.maxIndices *= 2;
    const nextVert = new Float32Array(this.maxVerts * 8);
    const nextIdx = new Uint16Array(this.maxIndices);
    nextVert.set(this.vertArr);
    nextIdx.set(this.idxArr);
    this.vertArr = nextVert;
    this.idxArr = nextIdx;
    this._bindBuffers();
  }

  update(dt, state, attackDuration = 0.65, attackCount = 0, frozen = false, skillCount = 0, skillDuration = 1.15, visible = true, moveSpeed = 0) {
    const meta = this.species.meta;
    const clip = meta.clips[state] || (state === 'skill' ? meta.clips.attack : null) || meta.clips.idle;
    const modelKey = (clip.model === 'build' && this.rigs.build) ? 'build' : 'front';
    const rig = this.rigs[modelKey];
    if (!rig) return;

    const switchedModel = this.activeModelKey !== modelKey;
    const isNewAttack = state === 'attack' && attackCount !== this.lastAttackCount;
    const isNewSkill = state === 'skill' && skillCount !== this.lastSkillCount;
    const switchedState = this.activeState !== state || switchedModel || isNewAttack || isNewSkill;

    if (switchedModel) {
      this.activeModelKey = modelKey;
      this.material.uniforms.uMap.value = rig.model.texture;
    }

    if (switchedState) {
      this.activeState = state;
      if (state === 'attack') this.lastAttackCount = attackCount;
      if (state === 'skill') this.lastSkillCount = skillCount;
      if (switchedModel) {
        rig.skeleton.setToSetupPose();
        rig.animState.clearTracks();
      }
      if (state === 'skill' && clip.anims?.length > 1) {
        const speedScale = Math.max(0.85, Math.min(2.0, clip.duration / Math.max(0.45, skillDuration || clip.duration)));
        const first = rig.animState.setAnimation(0, clip.anims[0], false);
        first.timeScale = speedScale;
        for (let i = 1; i < clip.anims.length; i++) {
          const next = rig.animState.addAnimation(0, clip.anims[i], false, 0);
          next.timeScale = speedScale;
        }
      } else {
        const entry = rig.animState.setAnimation(0, clip.anim, clip.loop);
        if (state === 'skill') {
          entry.timeScale = Math.max(0.85, Math.min(1.9, clip.duration / Math.max(0.45, skillDuration || clip.duration)));
        } else if (state === 'attack') {
          entry.timeScale = clip.duration / Math.max(0.18, attackDuration || 0.65);
        } else if (state === 'die') {
          entry.timeScale = clip.duration / 0.85;
        } else if (state === 'move' && moveSpeed > 0.01) {
          entry.timeScale = Math.max(0.22, Math.min(3.15, moveSpeed / (rig.naturalWalkSpeed || 0.85)));
        } else {
          entry.timeScale = 1.0;
        }
        // Randomize initial idle/move phase so identical units don't march in robotic lockstep.
        if (state === 'idle' && switchedModel) {
          entry.trackTime = Math.random() * clip.duration;
        } else if (state === 'move' && switchedModel) {
          entry.trackTime = Math.random() * Math.min(0.4, clip.duration);
        }
      }
      this.dirty = true;
    }

    // Continuously lock Move animation playback cadence 1:1 to real world travel speed
    // (reacts instantaneously to tar slow, frost chill, Workshop haste, or crowd congestion!).
    if (state === 'move' && moveSpeed > 0.01) {
      const curTrack = rig.animState.getCurrent(0);
      if (curTrack) {
        curTrack.timeScale = Math.max(0.22, Math.min(3.15, moveSpeed / (rig.naturalWalkSpeed || 0.85)));
      }
    }

    if (frozen && !this.dirty) return;

    const step = frozen ? 0 : Math.min(Math.max(0, dt), 0.05);
    if (!visible) {
      if (step > 0) rig.animState.update(step);
      this.dirty = true;
      return;
    }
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
    const { skeleton, scale, groundY, centerX, hasClipping } = rig;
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
        if (hasClipping) clipper.clipEndWithSlot(slot);
        continue;
      }
      const attachment = slot.getAttachment();
      if (!attachment) {
        if (hasClipping) clipper.clipEndWithSlot(slot);
        continue;
      }

      if (hasClipping && attachment instanceof spine.ClippingAttachment) {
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
        if (hasClipping) clipper.clipEndWithSlot(slot);
        continue;
      }

      const slotColor = slot.color;
      const sr = skelColor.r * slotColor.r * attColor.r;
      const sg = skelColor.g * slotColor.g * attColor.g;
      const sb = skelColor.b * slotColor.b * attColor.b;
      const sa = skelColor.a * slotColor.a * attColor.a;

      if (sa <= 0.004) {
        if (hasClipping) clipper.clipEndWithSlot(slot);
        continue;
      }

      const isAdditive = slot.data.blendMode === spine.BlendMode.Additive;

      if (hasClipping && clipper.isClipping()) {
        finalColor.r = sr; finalColor.g = sg; finalColor.b = sb; finalColor.a = sa;
        clipper.clipTriangles(this.scratchVerts, numVerts * 2, triangles, triangles.length, uvs, finalColor, darkColor, false);
        const cVerts = clipper.clippedVertices;
        const cTris = clipper.clippedTriangles;
        const addV = cVerts.length / 8;
        const addI = cTris.length;
        if (addV > 0 && addI > 0) {
          this._ensureCapacity(vCount + addV, iCount + addI);
          const out = this.vertArr;
          const idx = this.idxArr;
          for (let v = 0; v < addV; v++) {
            const sv = v * 8;
            const o = (vCount + v) * 8;
            out[o] = (cVerts[sv] - centerX) * scale;
            out[o + 1] = (cVerts[sv + 1] - groundY) * scale;
            out[o + 2] = cVerts[sv + 6];
            out[o + 3] = cVerts[sv + 7];
            out[o + 4] = cVerts[sv + 2];
            out[o + 5] = cVerts[sv + 3];
            out[o + 6] = cVerts[sv + 4];
            out[o + 7] = isAdditive ? -cVerts[sv + 5] : cVerts[sv + 5];
          }
          for (let t = 0; t < addI; t++) idx[iCount + t] = vCount + cTris[t];
          vCount += addV;
          iCount += addI;
        }
      } else {
        const addI = triangles.length;
        this._ensureCapacity(vCount + numVerts, iCount + addI);
        const out = this.vertArr;
        const idx = this.idxArr;
        const signedA = isAdditive ? -sa : sa;
        const sv = this.scratchVerts;
        for (let v = 0; v < numVerts; v++) {
          const v2 = v * 2;
          const o = (vCount + v) * 8;
          out[o] = (sv[v2] - centerX) * scale;
          out[o + 1] = (sv[v2 + 1] - groundY) * scale;
          out[o + 2] = uvs[v2];
          out[o + 3] = uvs[v2 + 1];
          out[o + 4] = sr;
          out[o + 5] = sg;
          out[o + 6] = sb;
          out[o + 7] = signedA;
        }
        for (let t = 0; t < addI; t++) idx[iCount + t] = vCount + triangles[t];
        vCount += numVerts;
        iCount += addI;
      }

      if (hasClipping) clipper.clipEndWithSlot(slot);
    }
    if (hasClipping) clipper.clipEnd();

    this.interleaved.clearUpdateRanges();
    this.interleaved.addUpdateRange(0, vCount * 8);
    this.interleaved.needsUpdate = true;
    this.indexAttr.clearUpdateRanges();
    this.indexAttr.addUpdateRange(0, iCount);
    this.indexAttr.needsUpdate = true;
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

  async _loadModel(entry, moveAnimName = null) {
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
    const normWalkSpeed = measureNormalizedWalkSpeed(skeletonData, entry.bodyHeight, entry.groundY, moveAnimName);

    return {
      skeletonData,
      texture,
      bodyHeight: entry.bodyHeight,
      groundY: entry.groundY,
      centerX: entry.centerX,
      normWalkSpeed,
    };
  }

  async _loadSpecies(spriteId) {
    if (this.species.has(spriteId)) return this.species.get(spriteId);
    if (this.loading.has(spriteId)) return this.loading.get(spriteId);
    const meta = this.catalog.units[spriteId];
    const moveClip = meta.clips?.move;
    const p = (async () => {
      try {
        const [front, build] = await Promise.all([
          this._loadModel(meta.front, moveClip?.model === 'front' ? moveClip.anim : null),
          meta.build ? this._loadModel(meta.build, moveClip?.model === 'build' ? moveClip.anim : 'Move') : Promise.resolve(null),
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
