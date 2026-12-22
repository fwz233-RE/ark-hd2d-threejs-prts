import * as THREE from 'three';
import { HD2DRenderer } from './HD2DRenderer.js';
import { Character } from './Character.js';
import { createStage } from './stage.js';

const characterIds = ['char_1041_angel2', 'char_1050_chen3', 'char_2025_shu', 'char_245_cello'];
const assetBase = import.meta.env.BASE_URL;
const actionLabels = { idle: '待机', move: '行走', interact: '戳一戳', attack: '攻击', skill1: '技能 1', skill2: '技能 2', skill3: '技能 3' };
const status = document.getElementById('asset-status');
const labelsRoot = document.getElementById('labels');
const rosterRoot = document.getElementById('character-roster');
const motionStatus = document.getElementById('motion-status');
const pauseButton = document.getElementById('pause-button');
const strollButton = document.getElementById('stroll-button');
const actionButtons = [...document.querySelectorAll('[data-action]')];
const scene = new THREE.Scene();
scene.background = new THREE.Color('#393c43');
scene.fog = new THREE.Fog('#393c43', 32, 65);

const camera = new THREE.PerspectiveCamera(39, innerWidth / innerHeight, 0.1, 80);
const initialPosition = new THREE.Vector3(0, 0.16, 2.8);
const cameraOffset = new THREE.Vector3(0, 6.8, 10.8);
const targetOffset = new THREE.Vector3(0, 0.8, -2.4);
const destination = initialPosition.clone().add(cameraOffset);
const lookTarget = initialPosition.clone().add(targetOffset);
camera.position.copy(destination);
camera.lookAt(lookTarget);

// The canvas only receives the final composite and premultiplied billboards:
// no MSAA, depth or stencil attachments are needed on the default framebuffer.
const renderer = new THREE.WebGLRenderer({
  antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// Only the static courtyard casts shadow-map shadows; sprites use contact shadows.
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
// ACES (exposure 1.05) runs inside the courtyard and sprite shaders; see HD2DRenderer.
renderer.toneMapping = THREE.NoToneMapping;
document.getElementById('scene-root').appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight('#dce8ff', '#79655d', 1.7));
const sunlight = new THREE.DirectionalLight('#ffe0b9', 2.8);
sunlight.position.set(-6, 13, 7);
sunlight.castShadow = true;
sunlight.shadow.mapSize.set(2048, 2048);
Object.assign(sunlight.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, far: 45 });
sunlight.shadow.normalBias = 0.03;
sunlight.shadow.bias = -0.0001;
scene.add(sunlight);
const stage = createStage(scene);
const hd2d = new HD2DRenderer(renderer, scene, camera, {
  focus: 10.5, blurScale: 0.4, background: scene.background.clone(),
});
const drawingSize = new THREE.Vector2();
function resizeFrame() {
  renderer.getDrawingBufferSize(drawingSize);
  hd2d.setSize(drawingSize.x, drawingSize.y);
  hd2d.setViewport(innerWidth, innerHeight);
}
resizeFrame();

const shadowCanvas = document.createElement('canvas');
shadowCanvas.width = shadowCanvas.height = 128;
const shadowContext = shadowCanvas.getContext('2d');
const shadowGradient = shadowContext.createRadialGradient(64, 64, 3, 64, 64, 63);
shadowGradient.addColorStop(0, 'rgba(33,25,31,.65)');
shadowGradient.addColorStop(0.55, 'rgba(33,25,31,.3)');
shadowGradient.addColorStop(1, 'rgba(33,25,31,0)');
shadowContext.fillStyle = shadowGradient;
shadowContext.fillRect(0, 0, 128, 128);
const shadowTexture = new THREE.CanvasTexture(shadowCanvas);

const characters = [];
const rosterButtons = [];
const keys = new Set();
const velocity = new THREE.Vector3();
const desiredVelocity = new THREE.Vector3();
const targetPosition = new THREE.Vector3();
const cameraAnchor = initialPosition.clone();
const focusProbe = new THREE.Vector3(0, stage.userData.focusHeight ?? 0.12, 0.6);
const focusSpace = new THREE.Vector3();
const labelTarget = new THREE.Vector3();
const labelDirection = new THREE.Vector3();
const segmentOccluded = stage.userData.segmentOccluded;
const lastRayCameraPosition = new THREE.Vector3(Infinity, Infinity, Infinity);
const lastRayPlayerPosition = new THREE.Vector3(Infinity, Infinity, Infinity);
let labelOcclusionTime = 0;
let forceLabelOcclusion = true;
const clock = new THREE.Clock();
let player;
let paused = false;
let autoStroll = true;
let ready = false;
let lastState = '';
let movementInputVersion = 0;
let tapWalkTarget = null;
const strollStates = new Map();
const raycaster = new THREE.Raycaster();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.16);
const floorHit = new THREE.Vector3();

function reportError(error) {
  status.className = 'asset-status error';
  status.textContent = `资源加载失败：${error?.message || '请重试动作'}`;
  console.error(error);
}

function selectCharacter(index) {
  if (!ready || !characters[index]) return;
  keys.clear();
  tapWalkTarget = null;
  velocity.set(0, 0, 0);
  if (player) {
    const prevSt = strollStates.get(player);
    if (prevSt) {
      prevSt.walking = false;
      prevSt.waitTimer = 2.4 + Math.random() * 2.6;
    }
    player.setActive(false);
    if (player.playbackState === 'move') player.resetIdle();
  }
  player = characters[index];
  const curSt = strollStates.get(player);
  if (curSt) curSt.walking = false;
  player.setActive(true);
  if (player.playbackState === 'move') player.resetIdle();
  forceLabelOcclusion = true;
  rosterButtons.forEach((button, i) => {
    button.classList.toggle('active', i === index);
    button.setAttribute('aria-pressed', String(i === index));
  });
  lastState = '';
  status.className = 'asset-status ready';
  status.textContent = `${player.role.name} · 当前主角`;
}

async function initialize() {
  status.textContent = '正在加载四名干员的实时 Spine 骨骼…';
  const response = await fetch(`${assetBase}assets/siege/catalog.json`);
  if (!response.ok) throw new Error(`catalog HTTP ${response.status}`);
  const catalog = await response.json();
  const positions = [[0, 0.16, 2.8], [-2.8, 0.16, 0.6], [2.7, 0.16, -0.2], [-1.4, 0.16, -3.5]];
  characterIds.forEach((id, index) => {
    const unit = catalog.units?.[id];
    if (!unit) throw new Error(`缺少干员 Spine 数据：${id}`);
    const role = { id: unit.id, name: unit.name, targetHeight: 1.65, unit };
    const character = new Character({ role, position: positions[index], scene, labelsRoot, shadowTexture, renderer, onError: reportError });
    character.label.addEventListener('click', () => {
      if (!paused) pokeCharacter(character);
    });
    characters.push(character);
    strollStates.set(character, {
      walking: false,
      waitTimer: 1.4 + index * 1.7,
      targetX: positions[index][0],
      targetZ: positions[index][2],
      walkElapsed: 0,
    });
    hd2d.addCharacter(character);
    const button = document.createElement('button');
    button.className = 'character-button';
    button.dataset.character = String(index);
    button.disabled = true;
    const number = document.createElement('span');
    number.className = 'roster-number';
    number.textContent = String(index + 1);
    const name = document.createElement('span');
    name.className = 'roster-name';
    name.textContent = role.name;
    button.append(number, name);
    button.addEventListener('click', () => selectCharacter(index));
    rosterRoot.appendChild(button);
    rosterButtons.push(button);
  });
  await Promise.all(characters.map(character => character.init()));
  ready = true;
  rosterButtons.forEach(button => { button.disabled = false; });
  selectCharacter(0);
}
initialize().catch(reportError);

function togglePause() {
  paused = !paused;
  keys.clear();
  tapWalkTarget = null;
  velocity.set(0, 0, 0);
  pauseButton.textContent = paused ? '继续' : '暂停';
  pauseButton.classList.toggle('active', paused);
  pauseButton.setAttribute('aria-pressed', String(paused));
  lastState = '';
}

function toggleStroll() {
  autoStroll = !autoStroll;
  if (strollButton) {
    strollButton.classList.toggle('active', autoStroll);
    strollButton.setAttribute('aria-pressed', String(autoStroll));
  }
  if (!autoStroll) {
    for (const c of characters) {
      if (c !== player) {
        const st = strollStates.get(c);
        if (st) st.walking = false;
        c.setMoving(false);
      }
    }
  }
  if (ready) {
    status.className = 'asset-status ready';
    status.textContent = autoStroll ? '庭院自动散步已开启' : '庭院自动散步已暂停';
  }
}

function pokeCharacter(target) {
  if (!ready || !target) return;
  if (target === player) {
    keys.clear();
    tapWalkTarget = null;
    velocity.set(0, 0, 0);
  } else {
    const st = strollStates.get(target);
    if (st) {
      st.walking = false;
      st.waitTimer = 3.2 + Math.random() * 3.0;
    }
  }
  void target.poke();
  lastState = '';
  status.className = 'asset-status ready';
  status.textContent = `戳了戳 ${target.role.name} ♪`;
}

function playAction(action) {
  if (!ready) return;
  tapWalkTarget = null;
  if (action === 'idle') {
    keys.clear();
    player.setMoving(false);
    player.resetIdle();
  } else if (action === 'interact') {
    pokeCharacter(player);
  } else void player.playAction(action);
}

function pickCharacterAt(clientX, clientY) {
  if (!ready) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  let best = null;
  for (const c of characters) {
    const hit = c.hitTestScreen(clientX, clientY, camera, rect, 12);
    if (hit && (!best || hit.score < best.score)) best = hit;
  }
  return best?.character || null;
}

function pickStrollDestination(character) {
  const cur = character.group.position;
  for (let attempt = 0; attempt < 14; attempt++) {
    const tx = (Math.random() * 2 - 1) * 5.2;
    const tz = -5.4 + Math.random() * 10.2;
    if (Math.hypot(tx - cur.x, tz - cur.z) < 1.8) continue;
    let clear = true;
    for (const other of characters) {
      if (other === character) continue;
      const op = other.group.position;
      if (Math.hypot(tx - op.x, tz - op.z) < 1.55) { clear = false; break; }
      const ost = strollStates.get(other);
      if (ost?.walking && Math.hypot(tx - ost.targetX, tz - ost.targetZ) < 1.55) { clear = false; break; }
    }
    if (clear) return { x: tx, z: tz };
  }
  return null;
}

function updateBackgroundStroll(delta) {
  for (const c of characters) {
    if (c === player) continue;
    const st = strollStates.get(c);
    if (!st) continue;

    // Wait patiently while playing Interact ("戳一戳") or any finite skill sequence.
    if (c.playbackState !== 'idle' && c.playbackState !== 'move') {
      st.walking = false;
      continue;
    }

    if (!autoStroll) {
      if (st.walking || c.playbackState === 'move') {
        st.walking = false;
        c.setMoving(false);
      }
      continue;
    }

    if (!st.walking) {
      st.waitTimer -= delta;
      if (st.waitTimer <= 0) {
        const dest = pickStrollDestination(c);
        if (dest) {
          st.targetX = dest.x;
          st.targetZ = dest.z;
          st.walkElapsed = 0;
          st.walking = true;
        } else {
          st.waitTimer = 1.8 + Math.random() * 2.0;
        }
      }
      continue;
    }

    st.walkElapsed += delta;
    const pos = c.group.position;
    const dx = st.targetX - pos.x;
    const dz = st.targetZ - pos.z;
    const dist = Math.hypot(dx, dz);

    // Yield politely if walking straight into another operator's personal space.
    let blocked = false;
    if (dist > 0.05) {
      const ux = dx / dist, uz = dz / dist;
      for (const other of characters) {
        if (other === c) continue;
        const ox = other.group.position.x - pos.x;
        const oz = other.group.position.z - pos.z;
        const od = Math.hypot(ox, oz);
        if (od < 1.28 && (ox * ux + oz * uz) > 0.2) {
          blocked = true;
          break;
        }
      }
    }

    if (dist < 0.14 || st.walkElapsed > 8.0 || blocked) {
      st.walking = false;
      c.setMoving(false);
      st.waitTimer = 3.0 + Math.random() * 4.5;
      continue;
    }

    const nat = c.naturalWalkSpeed || 0.72;
    const strollSpeed = THREE.MathUtils.clamp(nat * 1.08, 0.62, 1.05);
    const dirX = Math.abs(dx) > 0.08 ? Math.sign(dx) : 0;
    c.setMoving(true, dirX, strollSpeed / nat);
    if (c.playbackState === 'move') {
      const step = Math.min(dist, strollSpeed * delta);
      pos.x = THREE.MathUtils.clamp(pos.x + (dx / dist) * step, -6.1, 6.1);
      pos.z = THREE.MathUtils.clamp(pos.z + (dz / dist) * step, -7.1, 7.1);
      forceLabelOcclusion = true;
    }
  }
}

pauseButton.addEventListener('click', togglePause);
strollButton?.addEventListener('click', toggleStroll);
actionButtons.forEach(button => {
  button.addEventListener('click', () => playAction(button.dataset.action));
  button.addEventListener('pointerenter', () => player?.warmAction(button.dataset.action));
  button.addEventListener('focus', () => player?.warmAction(button.dataset.action));
});

let ptrDown = null;
renderer.domElement.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  ptrDown = { x: e.clientX, y: e.clientY, id: e.pointerId };
});
renderer.domElement.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse' && ready && !paused) {
    renderer.domElement.style.cursor = pickCharacterAt(e.clientX, e.clientY) ? 'pointer' : '';
  }
});
renderer.domElement.addEventListener('pointerup', e => {
  if (!ptrDown || ptrDown.id !== e.pointerId) return;
  const moved = Math.hypot(e.clientX - ptrDown.x, e.clientY - ptrDown.y);
  ptrDown = null;
  if (moved >= 12 || !ready || paused) return;

  const hitChar = pickCharacterAt(e.clientX, e.clientY);
  if (hitChar) {
    pokeCharacter(hitChar);
    return;
  }

  // Tapping empty courtyard tiles walks the active operator there (great on touch screens!).
  const rect = renderer.domElement.getBoundingClientRect();
  const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
  if (player && raycaster.ray.intersectPlane(floorPlane, floorHit)) {
    if (Math.abs(floorHit.x) <= 7.2 && Math.abs(floorHit.z) <= 8.2) {
      tapWalkTarget = {
        x: THREE.MathUtils.clamp(floorHit.x, -6.2, 6.2),
        z: THREE.MathUtils.clamp(floorHit.z, -7.2, 7.2),
      };
      movementInputVersion++;
    }
  }
});
const movementKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
addEventListener('keydown', event => {
  if (event.target instanceof Element && event.target.matches('input, textarea, select, [contenteditable="true"]')) return;
  if (event.code === 'Space') {
    event.preventDefault();
    if (!event.repeat) togglePause();
  } else if (/^Digit[1-4]$/.test(event.code)) {
    if (!event.repeat) selectCharacter(Number(event.code.at(-1)) - 1);
    event.preventDefault();
  } else if (movementKeys.has(event.code)) {
    tapWalkTarget = null;
    if (!event.repeat && !event.code.startsWith('Shift')) movementInputVersion++;
    keys.add(event.code);
    event.preventDefault();
  }
});
addEventListener('keyup', event => keys.delete(event.code));
function releaseKeys() {
  keys.clear();
  velocity.set(0, 0, 0);
}
addEventListener('blur', releaseKeys);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseKeys(); });
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  resizeFrame();
});

renderer.setAnimationLoop(() => {
  const delta = Math.min(clock.getDelta(), 0.05);
  if (ready && !paused) {
    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 2.15 : 1.32;
    let x = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
    let z = Number(keys.has('KeyS') || keys.has('ArrowDown')) - Number(keys.has('KeyW') || keys.has('ArrowUp'));
    if (x || z) {
      tapWalkTarget = null;
    } else if (tapWalkTarget && player) {
      const dx = tapWalkTarget.x - player.group.position.x;
      const dz = tapWalkTarget.z - player.group.position.z;
      if (Math.hypot(dx, dz) < 0.12) {
        tapWalkTarget = null;
      } else {
        x = dx;
        z = dz;
      }
    }
    desiredVelocity.set(x, 0, z);
    if (desiredVelocity.lengthSq() > 0) desiredVelocity.normalize().multiplyScalar(speed);
    velocity.lerp(desiredVelocity, 1 - Math.exp(-18 * delta));
    if (velocity.lengthSq() < 0.001) velocity.set(0, 0, 0);
    const wantsToMove = desiredVelocity.lengthSq() > 0;
    const facingX = Math.abs(x) > 0.08 ? Math.sign(x) : 0;
    // Key release requests idle immediately; residual velocity must not delay the
    // stop transition. Lock Spine Move timeScale 1:1 to actual ground velocity!
    const nat = player.naturalWalkSpeed || 0.72;
    player.setMoving(wantsToMove, facingX, Math.max(0.35, Math.min(2.85, velocity.length() / nat)), movementInputVersion);
    if (player.canMove) {
      player.group.position.addScaledVector(velocity, delta);
      player.group.position.x = THREE.MathUtils.clamp(player.group.position.x, -6.3, 6.3);
      player.group.position.z = THREE.MathUtils.clamp(player.group.position.z, -7.3, 7.3);
    }
    updateBackgroundStroll(delta);
  }
  const anchor = player ? player.group.position : initialPosition;
  // Partial follow leaves room for walking through the camera's focal plane.
  cameraAnchor.copy(initialPosition).lerp(anchor, 0.75);
  const framingScale = THREE.MathUtils.clamp(0.95 / camera.aspect, 1, 1.9);
  destination.copy(cameraAnchor).addScaledVector(cameraOffset, framingScale);
  targetPosition.copy(cameraAnchor).add(targetOffset);
  const cameraBlend = paused ? 0 : 1 - Math.exp(-5 * delta);
  camera.position.lerp(destination, cameraBlend);
  lookTarget.lerp(targetPosition, cameraBlend);
  camera.lookAt(lookTarget);
  camera.updateMatrixWorld();
  focusSpace.copy(cameraAnchor).add(focusProbe).applyMatrix4(camera.matrixWorldInverse);
  hd2d.setFocus(-focusSpace.z);
  characters.forEach(character => character.update(delta, camera, paused));
  labelOcclusionTime += delta;
  if (labelOcclusionTime >= 0.12 && characters.length) {
    labelOcclusionTime = 0;
    const playerPos = player ? player.group.position : initialPosition;
    const moved = forceLabelOcclusion
      || camera.position.distanceToSquared(lastRayCameraPosition) > 1e-6
      || playerPos.distanceToSquared(lastRayPlayerPosition) > 1e-6;
    if (moved) {
      forceLabelOcclusion = false;
      lastRayCameraPosition.copy(camera.position);
      lastRayPlayerPosition.copy(playerPos);
      for (const character of characters) {
        labelTarget.copy(character.group.position);
        labelTarget.y += (character.role.targetHeight ?? 1.65) * 0.65;
        labelDirection.subVectors(labelTarget, camera.position);
        const distance = labelDirection.length();
        labelTarget.addScaledVector(labelDirection, -0.1 / Math.max(distance, 0.1));
        const occluded = segmentOccluded(camera.position, labelTarget);
        const visibility = occluded ? 'hidden' : '';
        if (character.label.style.visibility !== visibility) character.label.style.visibility = visibility;
      }
    }
  }
  if (player) {
    const state = paused ? 'paused' : player.playbackState;
    const displayState = player.preparing && !paused ? `preparing:${state}` : state;
    if (displayState !== lastState) {
      lastState = displayState;
      motionStatus.textContent = paused ? '已暂停'
        : player.preparing ? `准备${actionLabels[state]}…` : actionLabels[state];
      actionButtons.forEach(button => button.classList.toggle('active', button.dataset.action === state));
      status.title = player.actionNote || '';
    }
  }
  hd2d.render();
});
