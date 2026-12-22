import * as THREE from 'three';
import { ACES_GLSL } from './lens.js';

const actions = new Set(['idle', 'move', 'interact', 'attack', 'skill1', 'skill2', 'skill3']);
const assetBase = import.meta.env.BASE_URL;
const QUAD_TRIANGLES = [0, 1, 2, 2, 3, 0];
const FOOT_BONE_RE = /(foot|shoe|toe|ankle|calf|shin|leg|paw)/i;
const SKIP_BONE_RE = /(hair|skirt|coat|cape|cloak|weapon|sword|gun|bow|tail|rope|ribbon|cloth|wing|muzzle|ponytail)/i;

function measureCourtyardWalkSpeed(skeletonData, bodyHeight, groundY, targetHeight) {
  const spine = globalThis.spine;
  const anim = skeletonData?.findAnimation?.('Move');
  if (!spine || !anim || anim.duration < 0.05) return 0.72;
  const skel = new spine.Skeleton(skeletonData);
  if (skeletonData.defaultSkin) skel.setSkin(skeletonData.defaultSkin);
  skel.setSlotsToSetupPose();
  skel.updateWorldTransform();
  const scale = targetHeight / Math.max(20, bodyHeight);

  let cands = skel.bones.filter(b => b !== skel.getRootBone() && FOOT_BONE_RE.test(b.data.name) && !SKIP_BONE_RE.test(b.data.name));
  if (!cands.length) {
    cands = skel.bones.filter(b => b !== skel.getRootBone() && !SKIP_BONE_RE.test(b.data.name) && (b.worldY - groundY) < bodyHeight * 0.25);
  }
  if (!cands.length) return 0.72;

  const st = new spine.AnimationState(new spine.AnimationStateData(skeletonData));
  st.setAnimation(0, 'Move', true);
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

  let bestSpeed = 0;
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
        stanceDist += (-dx) * scale;
        stanceTime += dt;
      }
    }
    if (stanceTime >= anim.duration * 0.14) {
      const v = stanceDist / stanceTime;
      if (v > bestSpeed) bestSpeed = v;
    }
  }
  return Math.max(0.45, Math.min(1.60, bestSpeed || 0.72));
}

// Real-time Spine 3.8 character player for the HD-2D Courtyard viewer.
// Drives native Three.js BufferGeometry directly from spine-core at full 60-120+ FPS
// with smooth AnimationState cross-fading, ClippingAttachment support, 3D courtyard
// depth occlusion, ACESFilmic tone mapping, and gentle background DoF softening.
export class Character {
  constructor({ role, position, scene, labelsRoot, shadowTexture, renderer, onError }) {
    this.role = role;
    this.onError = onError;
    this._renderer = renderer;
    this._wantsMove = false;
    this._moveInputVersion = null;
    this._rate = 1;
    this._active = false;
    this._ready = false;
    this._initPromise = null;
    this.state = 'idle';
    this.clipKey = '';
    this.actionNote = '';

    this._rigs = { front: null, build: null };
    this._activeModelKey = null;
    this._queue = [];
    this._loop = true;
    this._sequenceDone = false;
    this._clipper = null;
    this._tempColor = null;
    this._tempDark = null;
    this._scratchVerts = new Float32Array(1024);
    this._dirty = true;
    this._pokeBounceTimer = 0;
    this._projected = new THREE.Vector3();
    this._hitVec = new THREE.Vector3();
    this._cameraRotation = new THREE.Quaternion();
    this._labelTransform = '';

    this.group = new THREE.Group();
    if (position?.isVector3) this.group.position.copy(position);
    else if (position) this.group.position.fromArray(position);
    this.billboard = new THREE.Group();
    this.group.add(this.billboard);

    this._maxVerts = 512;
    this._maxIndices = 1536;
    this._posArr = new Float32Array(this._maxVerts * 3);
    this._uvArr = new Float32Array(this._maxVerts * 2);
    this._colArr = new Float32Array(this._maxVerts * 4);
    this._blendArr = new Float32Array(this._maxVerts);
    this._idxArr = new Uint16Array(this._maxIndices);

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
        uMap: { value: null },
        uBlurLod: { value: 0 },
        uDepth: { value: null },
        uSize: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: /* glsl */`
        attribute vec4 aColor;
        attribute float aBlend;
        varying vec2 vUv;
        varying vec4 vColor;
        varying float vBlend;
        varying float vStandDepth;
        void main() {
          vUv = uv;
          vColor = aColor;
          vBlend = aBlend;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPos;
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
        uniform float uBlurLod;
        uniform sampler2D uDepth;
        uniform vec2 uSize;
        varying vec2 vUv;
        varying vec4 vColor;
        varying float vBlend;
        varying float vStandDepth;
        void main() {
          vec4 tex = uBlurLod > 0.01 ? texture2D(uMap, vUv, uBlurLod) : texture2D(uMap, vUv);
          float a = tex.a * vColor.a;
          if (a < 0.03) discard;
          if (vStandDepth > texture2D(uDepth, gl_FragCoord.xy / uSize).r + 0.00012) discard;
          vec3 lin = tex.rgb * vColor.rgb;
          vec3 outCol = fastSRGB(hd2dACES(lin));
          gl_FragColor = vec4(outCol * a, vBlend > 0.5 ? 0.0 : a);
        }
      `,
    });

    this.plane = new THREE.Mesh(this.geometry, this.material);
    this.plane.visible = false;
    this.plane.frustumCulled = false;
    this.billboard.add(this.plane);

    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 0.7),
      new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity: 0.8 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.025;
    this.group.add(this.shadow);
    scene.add(this.group);

    this.label = document.createElement('div');
    this.label.className = 'world-label';
    this.label.textContent = role.name;
    this.label.position = new THREE.Vector3(0, 2.85, 0);
    Object.assign(this.label.dataset, { state: 'idle', clip: '' });
    labelsRoot.appendChild(this.label);
    this.setActive(false);
  }

  get ready() { return this._ready; }
  get playbackState() { return this.state; }
  get preparing() { return false; }
  get canMove() { return this._wantsMove && this.state === 'move'; }
  get naturalWalkSpeed() { return this._rigs.build?.naturalWalkSpeed || this._rigs.front?.naturalWalkSpeed || 0.72; }

  _bindBuffers() {
    const posAttr = new THREE.BufferAttribute(this._posArr, 3);
    const uvAttr = new THREE.BufferAttribute(this._uvArr, 2);
    const colAttr = new THREE.BufferAttribute(this._colArr, 4);
    const blendAttr = new THREE.BufferAttribute(this._blendArr, 1);
    const idxAttr = new THREE.BufferAttribute(this._idxArr, 1);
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
    if (needVerts <= this._maxVerts && needIndices <= this._maxIndices) return;
    while (this._maxVerts < needVerts) this._maxVerts *= 2;
    while (this._maxIndices < needIndices) this._maxIndices *= 2;
    const nextPos = new Float32Array(this._maxVerts * 3);
    const nextUv = new Float32Array(this._maxVerts * 2);
    const nextCol = new Float32Array(this._maxVerts * 4);
    const nextBlend = new Float32Array(this._maxVerts);
    const nextIdx = new Uint16Array(this._maxIndices);
    nextPos.set(this._posArr);
    nextUv.set(this._uvArr);
    nextCol.set(this._colArr);
    nextBlend.set(this._blendArr);
    nextIdx.set(this._idxArr);
    this._posArr = nextPos;
    this._uvArr = nextUv;
    this._colArr = nextCol;
    this._blendArr = nextBlend;
    this._idxArr = nextIdx;
    this._bindBuffers();
  }

  useCourtyardDepth(depth, size) {
    this.material.uniforms.uDepth = depth;
    this.material.uniforms.uSize = size;
  }

  setLens(radius) {
    this.material.uniforms.uBlurLod.value = radius <= 0.35 ? 0 : Math.min(1.35, (radius - 0.35) * 0.28);
  }

  async _loadRig(entry, targetHeight) {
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
    const w = bitmap.width || 1024;
    const h = bitmap.height || 1024;
    const texture = new THREE.Texture(bitmap);
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = Math.min(4, this._renderer?.capabilities?.getMaxAnisotropy?.() || 1);
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    this._renderer?.initTexture?.(texture);
    bitmap.close?.();

    const stubTex = {
      setFilters() {},
      setWraps() {},
      dispose() {},
      getImage() { return { width: w, height: h }; },
    };
    const atlas = new spine.TextureAtlas(atlasText, () => stubTex);
    const skeletonData = new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(atlas))
      .readSkeletonData(new Uint8Array(skelBuf));
    const skeleton = new spine.Skeleton(skeletonData);
    if (skeletonData.defaultSkin) skeleton.setSkin(skeletonData.defaultSkin);
    skeleton.setSlotsToSetupPose();
    const stateData = new spine.AnimationStateData(skeletonData);
    stateData.defaultMix = 0.12;
    const animState = new spine.AnimationState(stateData);
    const animNames = new Set(skeletonData.animations.map(a => a.name));
    const scale = targetHeight / Math.max(20, entry.bodyHeight);

    const naturalWalkSpeed = measureCourtyardWalkSpeed(skeletonData, entry.bodyHeight, entry.groundY, targetHeight);
    return { skeletonData, skeleton, animState, animNames, texture, scale, groundY: entry.groundY, centerX: entry.centerX, naturalWalkSpeed };
  }

  async init() {
    if (!this._initPromise) {
      this._initPromise = (async () => {
        const spine = globalThis.spine;
        this._clipper = new spine.SkeletonClipping();
        this._tempColor = new spine.Color();
        this._tempDark = new spine.Color(0, 0, 0, 0);
        const unit = this.role.unit;
        const targetHeight = this.role.targetHeight ?? 1.65;
        const [front, build] = await Promise.all([
          this._loadRig(unit.front, targetHeight),
          unit.build ? this._loadRig(unit.build, targetHeight) : Promise.resolve(null),
        ]);
        this._rigs = { front, build };
        this._ready = true;
        this._startAction('idle');
        this.plane.visible = true;
        return this;
      })();
    }
    return this._initPromise;
  }

  warmLibrary() { /* All real-time Spine rigs are already resident in ~2 MB. */ }
  warmAction() { /* Instant playback with zero per-action page downloads. */ }

  _sequence(action) {
    const frontHas = name => Boolean(this._rigs.front?.animNames.has(name));
    const buildHas = name => Boolean(this._rigs.build?.animNames.has(name));
    const firstFront = names => names.find(frontHas);

    if (action === 'idle') {
      if (buildHas('Relax')) return { model: 'build', anims: ['Relax'], loop: true };
      return { model: 'front', anims: [firstFront(['Idle', 'Default']) || 'Idle'], loop: true };
    }
    if (action === 'move') {
      if (buildHas('Move')) return { model: 'build', anims: ['Move'], loop: true };
      return { model: 'front', anims: [firstFront(['Move', 'Idle']) || 'Idle'], loop: true };
    }
    if (action === 'interact') {
      if (buildHas('Interact')) return { model: 'build', anims: ['Interact'], loop: false };
      return { model: 'front', anims: [firstFront(['Start', 'Idle']) || 'Idle'], loop: false };
    }
    if (action === 'attack') {
      const main = firstFront(['Attack_Loop', 'Attack', 'Attack_1']);
      const anims = main ? ['Attack_Begin', main, 'Attack_End'].filter(frontHas) : [];
      return { model: 'front', anims, loop: false };
    }
    if (action === 'skill1' && this.role.id === 'char_2025_shu') {
      return { model: 'front', anims: frontHas('Attack_1') ? ['Attack_1'] : [], loop: false };
    }
    if (action === 'skill2' && this.role.id === 'char_1050_chen3') {
      return { model: 'front', anims: ['Skill_2_Begin', 'Skill_2_Disappear'].filter(frontHas), loop: false };
    }
    const prefix = `Skill_${action.slice(-1)}`;
    const main = firstFront([`${prefix}_Loop`, `${prefix}_Idle`, prefix]);
    const anims = [`${prefix}_Begin`, main, `${prefix}_Attack`, `${prefix}_Attack_1`, `${prefix}_Attack_2`, `${prefix}_End`]
      .filter(name => name && frontHas(name));
    return { model: 'front', anims, loop: false };
  }

  _startAction(action) {
    const seq = this._sequence(action);
    if (!seq.anims.length) return false;
    const rig = this._rigs[seq.model] || this._rigs.front;
    if (!rig) return false;

    const switchedModel = this._activeModelKey !== seq.model;
    this._activeModelKey = seq.model;
    this.material.uniforms.uMap.value = rig.texture;
    this.state = action;
    this._loop = seq.loop;
    this._sequenceDone = false;
    this.clipKey = `${seq.model}/${seq.anims[0]}`;
    this.actionNote = action === 'skill1' && this.role.id === 'char_2025_shu'
      ? '技能1使用普通攻击动作（源无独立动画）' : '';

    if (switchedModel) {
      rig.skeleton.setToSetupPose();
      rig.animState.clearTracks();
    }

    const first = rig.animState.setAnimation(0, seq.anims[0], seq.loop && seq.anims.length === 1);
    let lastEntry = first;
    for (let i = 1; i < seq.anims.length; i++) {
      lastEntry = rig.animState.addAnimation(0, seq.anims[i], false, 0);
    }
    if (!seq.loop) {
      lastEntry.listener = {
        complete: () => { this._sequenceDone = true; },
      };
    }

    Object.assign(this.label.dataset, { state: action, clip: this.clipKey });
    this._dirty = true;
    return true;
  }

  playAction(action) {
    if (!this.ready || !actions.has(action)) return Promise.resolve(false);
    if (action === 'interact') {
      this._wantsMove = false;
      this._pokeBounceTimer = 0.28;
    }
    return Promise.resolve(this._startAction(action));
  }

  poke() {
    return this.playAction('interact');
  }

  hitTestScreen(clientX, clientY, camera, rect, padPx = 12) {
    if (!this._ready || !camera || !rect?.width || !rect?.height) return null;
    const pos = this.group.position;
    const th = this.role.targetHeight ?? 1.65;

    this._hitVec.set(pos.x, pos.y, pos.z).project(camera);
    if (this._hitVec.z > 1) return null;
    const footX = rect.left + (this._hitVec.x * 0.5 + 0.5) * rect.width;
    const footY = rect.top + (-this._hitVec.y * 0.5 + 0.5) * rect.height;

    this._hitVec.set(pos.x, pos.y + th * 1.15, pos.z).project(camera);
    const headX = rect.left + (this._hitVec.x * 0.5 + 0.5) * rect.width;
    const headY = rect.top + (-this._hitVec.y * 0.5 + 0.5) * rect.height;

    const hPx = Math.max(28, footY - headY);
    const cx = (footX + headX) * 0.5;
    const halfW = Math.max(18, hPx * 0.36) + padPx;
    const topY = headY - padPx * 0.6;
    const botY = footY + padPx * 0.7;

    if (clientX < cx - halfW || clientX > cx + halfW || clientY < topY || clientY > botY) return null;

    const cy = headY + hPx * 0.54;
    const nx = (clientX - cx) / halfW;
    const ny = (clientY - cy) / (hPx * 0.54 + padPx);
    return { character: this, score: Math.hypot(nx, ny) - pos.z * 0.008 };
  }

  setMoving(moving, directionX = 0, rate = 1, inputVersion = null) {
    const pressed = moving && (!this._wantsMove || (inputVersion !== null && inputVersion !== this._moveInputVersion));
    this._wantsMove = moving;
    this._moveInputVersion = inputVersion;
    this._rate = Number.isFinite(rate) ? Math.max(0.25, rate) : 1;
    if (directionX) this.billboard.scale.x = Math.sign(directionX);
    if (!this.ready) return false;
    if (moving) {
      // Fresh directional press interrupts combat; held key does not cancel a newly clicked skill.
      if (pressed || this.state === 'idle') {
        if (this.state !== 'move') this._startAction('move');
      }
    } else if (this.state === 'move') {
      this.resetIdle();
    }
    return this.canMove;
  }

  resetIdle() {
    if (!this.ready || this.state === 'idle') return;
    this._startAction('idle');
  }

  setActive(active) {
    this._active = active;
    this.label.style.color = active ? '#65f4ec' : '';
    this.label.setAttribute('aria-current', active ? 'true' : 'false');
    this.label.setAttribute('aria-label', `${this.role.name}${active ? '（选中）' : ''}`);
    if (!active) this._wantsMove = false;
  }

  _buildMesh(rig) {
    const spine = globalThis.spine;
    const { skeleton, scale, groundY, centerX } = rig;
    const drawOrder = skeleton.drawOrder;
    const skelColor = skeleton.color;
    const clipper = this._clipper;
    const finalColor = this._tempColor;
    const darkColor = this._tempDark;

    let vCount = 0;
    let iCount = 0;

    for (let i = 0, n = drawOrder.length; i < n; i++) {
      const slot = drawOrder[i];
      if (!slot.bone.active) { clipper.clipEndWithSlot(slot); continue; }
      const attachment = slot.getAttachment();
      if (!attachment) { clipper.clipEndWithSlot(slot); continue; }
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
        attachment.computeWorldVertices(slot.bone, this._scratchVerts, 0, 2);
        triangles = QUAD_TRIANGLES;
        uvs = attachment.uvs;
        attColor = attachment.color;
      } else if (attachment instanceof spine.MeshAttachment) {
        const wLen = attachment.worldVerticesLength;
        numVerts = wLen >> 1;
        if (wLen > this._scratchVerts.length) this._scratchVerts = new Float32Array(wLen * 2);
        attachment.computeWorldVertices(slot, 0, wLen, this._scratchVerts, 0, 2);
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
      if (finalColor.a <= 0.004) { clipper.clipEndWithSlot(slot); continue; }

      const isAdditive = slot.data.blendMode === spine.BlendMode.Additive ? 1.0 : 0.0;

      if (clipper.isClipping()) {
        clipper.clipTriangles(this._scratchVerts, numVerts * 2, triangles, triangles.length, uvs, finalColor, darkColor, false);
        const cVerts = clipper.clippedVertices;
        const cTris = clipper.clippedTriangles;
        const addV = cVerts.length / 8;
        const addI = cTris.length;
        if (addV > 0 && addI > 0) {
          this._ensureCapacity(vCount + addV, iCount + addI);
          const pos = this._posArr, uv = this._uvArr, col = this._colArr, blend = this._blendArr, idx = this._idxArr;
          for (let v = 0; v < addV; v++) {
            const sv = v * 8, vi = vCount + v;
            pos[vi * 3] = (cVerts[sv] - centerX) * scale;
            pos[vi * 3 + 1] = (cVerts[sv + 1] - groundY) * scale;
            pos[vi * 3 + 2] = 0;
            col[vi * 4] = cVerts[sv + 2];
            col[vi * 4 + 1] = cVerts[sv + 3];
            col[vi * 4 + 2] = cVerts[sv + 4];
            col[vi * 4 + 3] = cVerts[sv + 5];
            uv[vi * 2] = cVerts[sv + 6];
            uv[vi * 2 + 1] = cVerts[sv + 7];
            blend[vi] = isAdditive;
          }
          for (let t = 0; t < addI; t++) idx[iCount + t] = vCount + cTris[t];
          vCount += addV;
          iCount += addI;
        }
      } else {
        const addI = triangles.length;
        this._ensureCapacity(vCount + numVerts, iCount + addI);
        const pos = this._posArr, uv = this._uvArr, col = this._colArr, blend = this._blendArr, idx = this._idxArr;
        const sr = finalColor.r, sg = finalColor.g, sb = finalColor.b, sa = finalColor.a;
        const sv = this._scratchVerts;
        for (let v = 0; v < numVerts; v++) {
          const vi = vCount + v;
          pos[vi * 3] = (sv[v * 2] - centerX) * scale;
          pos[vi * 3 + 1] = (sv[v * 2 + 1] - groundY) * scale;
          pos[vi * 3 + 2] = 0;
          uv[vi * 2] = uvs[v * 2];
          uv[vi * 2 + 1] = uvs[v * 2 + 1];
          col[vi * 4] = sr;
          col[vi * 4 + 1] = sg;
          col[vi * 4 + 2] = sb;
          col[vi * 4 + 3] = sa;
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

  update(delta, camera, paused = false) {
    if (camera) {
      camera.getWorldQuaternion(this.billboard.quaternion);
      this.group.getWorldQuaternion(this._cameraRotation).invert();
      this.billboard.quaternion.premultiply(this._cameraRotation);
      this._projected.copy(this.label.position);
      this.group.localToWorld(this._projected).project(camera);
      const display = Math.abs(this._projected.z) <= 1 ? 'block' : 'none';
      if (this.label.style.display !== display) this.label.style.display = display;
      if (display === 'block') {
        const x = Math.round((this._projected.x * 0.5 + 0.5) * globalThis.innerWidth * 2) * 0.5;
        const y = Math.round((-this._projected.y * 0.5 + 0.5) * globalThis.innerHeight * 2) * 0.5;
        const transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;
        if (this._labelTransform !== transform) {
          this.label.style.transform = transform;
          this._labelTransform = transform;
        }
      }
    }
    if (!this._ready) return;
    if (paused && !this._dirty) return;

    const rig = this._rigs[this._activeModelKey] || this._rigs.front;
    if (!rig) return;

    if (!paused && this._pokeBounceTimer > 0) {
      this._pokeBounceTimer = Math.max(0, this._pokeBounceTimer - Math.min(Math.max(0, delta), 0.05));
      const p = 1 - this._pokeBounceTimer / 0.28;
      this.plane.position.y = Math.sin(p * Math.PI) * 0.14;
    } else if (this._pokeBounceTimer <= 0 && this.plane.position.y !== 0) {
      this.plane.position.y = 0;
    }

    const step = paused ? 0 : Math.min(Math.max(0, delta), 0.05) * (this.state === 'move' ? this._rate : 1);
    rig.animState.update(step);
    rig.animState.apply(rig.skeleton);
    rig.skeleton.updateWorldTransform();

    if (!paused && !this._loop && this._sequenceDone) {
      this._sequenceDone = false;
      if (this._wantsMove) this._startAction('move');
      else this.resetIdle();
      const nextRig = this._rigs[this._activeModelKey] || this._rigs.front;
      nextRig.animState.update(0);
      nextRig.animState.apply(nextRig.skeleton);
      nextRig.skeleton.updateWorldTransform();
      this._buildMesh(nextRig);
      this._dirty = false;
      return;
    }

    this._buildMesh(rig);
    this._dirty = false;
  }

  dispose() {
    this.setActive(false);
    this._rigs.front?.texture?.dispose();
    this._rigs.build?.texture?.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.shadow.geometry.dispose();
    this.shadow.material.dispose();
    this.label.remove?.();
  }
}
