import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import * as THREE from 'three';

// Load the real Spine 3.8 runtime into globalThis so Character executes genuine
// skeletal playback, clipping, and AnimationState transitions in Node tests.
const spineSrc = await readFile(new URL('../public/vendor/spine38/spine-webgl.js', import.meta.url), 'utf8');
vm.runInThisContext(spineSrc);

globalThis.document = { createElement: () => ({ style: {}, dataset: {}, setAttribute() {}, addEventListener() {} }) };
globalThis.innerWidth = 1280;
globalThis.innerHeight = 800;
globalThis.createImageBitmap = async () => ({ width: 1024, height: 1024, close() {} });
globalThis.fetch = async url => {
  const rel = url.replace(/^\//, '');
  const buf = await readFile(new URL(`../public/${rel}`, import.meta.url));
  return {
    ok: true,
    status: 200,
    async arrayBuffer() { return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength); },
    async text() { return buf.toString('utf8'); },
    async blob() { return {}; },
  };
};

const source = (await readFile(new URL('../src/Character.js', import.meta.url), 'utf8'))
  .replace("from 'three'", `from '${import.meta.resolve('three')}'`)
  .replace("from './lens.js'", `from '${new URL('../src/lens.js', import.meta.url).href}'`)
  .replaceAll('import.meta.env.BASE_URL', "'/'");
const { Character } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const catalog = JSON.parse(await readFile(new URL('../public/assets/siege/catalog.json', import.meta.url), 'utf8'));

async function makeCharacter(id) {
  const unit = catalog.units[id];
  assert(unit, `missing Spine unit ${id}`);
  const role = { id: unit.id, name: unit.name, targetHeight: 1.65, unit };
  const character = new Character({
    role,
    position: [0, 0.16, 0],
    scene: new THREE.Scene(),
    labelsRoot: { appendChild() {} },
    shadowTexture: new THREE.Texture(),
    renderer: { initTexture() {}, capabilities: { getMaxAnisotropy: () => 4 } },
    onError: err => { throw err; },
  });
  await character.init();
  character.update(1 / 60, null);
  return character;
}

test('all 4 courtyard operators initialize real-time Spine rigs and support every action button', async () => {
  for (const id of ['char_1041_angel2', 'char_1050_chen3', 'char_2025_shu', 'char_245_cello']) {
    const c = await makeCharacter(id);
    assert.equal(c.ready, true);
    assert(c.geometry.drawRange.count > 0, `${id} should emit triangles immediately`);
    for (const action of ['idle', 'move', 'interact', 'attack', 'skill1', 'skill2', 'skill3']) {
      const ok = await c.playAction(action);
      assert.equal(ok, true, `${id} failed action ${action}`);
      c.update(1 / 60, null);
      assert.equal(c.playbackState, action);
      assert(c.geometry.drawRange.count > 0, `${id} emitted 0 triangles for ${action}`);
    }
    if (id === 'char_2025_shu') {
      await c.playAction('skill1');
      assert(c.actionNote.includes('普通攻击'));
    }
    c.dispose();
  }
});

test('continuous 60 FPS skeletal updates advance vertices every frame and pause freezes pose', async () => {
  const c = await makeCharacter('char_1050_chen3');
  c.setActive(true);
  c.setMoving(true, 1, 1, 1);
  c.update(1 / 60, null);
  const p0x = c._posArr[0], p0y = c._posArr[1];
  c.update(1 / 60, null);
  const p1x = c._posArr[0], p1y = c._posArr[1];
  assert(p0x !== p1x || p0y !== p1y, 'consecutive 60 FPS ticks must smoothly interpolate Spine vertices');

  // Pausing must freeze vertex positions cleanly.
  c.update(1 / 60, null, true);
  assert.equal(c._posArr[0], p1x);
  assert.equal(c._posArr[1], p1y);
  c.dispose();
});

test('held direction does not cancel a skill; a fresh press interrupts immediately', async () => {
  const c = await makeCharacter('char_1041_angel2');
  c.setActive(true);
  c.setMoving(true, 1, 1, 1);
  c.update(1 / 60, null);
  assert.equal(c.state, 'move');

  await c.playAction('skill3');
  // Same inputVersion (held key) must NOT interrupt the newly triggered skill.
  c.setMoving(true, 1, 1, 1);
  c.update(1 / 60, null);
  assert.equal(c.state, 'skill3');

  // Fresh directional press (incremented inputVersion) interrupts skill immediately.
  c.setMoving(true, -1, 1, 2);
  c.update(1 / 60, null);
  assert.equal(c.state, 'move');
  assert.equal(c.billboard.scale.x, -1);
  c.dispose();
});

test('finite skill sequences complete and automatically return to idle or held walk', async () => {
  const c = await makeCharacter('char_245_cello');
  c.setActive(true);
  await c.playAction('skill1');
  assert.equal(c.state, 'skill1');
  for (let i = 0; i < 180; i++) {
    c.update(1 / 60, null);
    if (c.state === 'idle') break;
  }
  assert.equal(c.state, 'idle', 'finite skill1 should return cleanly to idle');
  c.dispose();
});

test('poke triggers Spine build/Interact with hop bounce and hitTestScreen picks 3D billboard', async () => {
  const c = await makeCharacter('char_2025_shu');
  const cam = new THREE.PerspectiveCamera(39, 1280 / 720, 0.1, 80);
  cam.position.set(0, 7, 13.5);
  cam.lookAt(0, 1, 0);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();

  // Hit-test center of character torso in screen space
  const rect = { left: 0, top: 0, width: 1280, height: 720 };
  const torso = new THREE.Vector3(0, 0.16 + 0.9, 0).project(cam);
  const sx = (torso.x * 0.5 + 0.5) * 1280;
  const sy = (-torso.y * 0.5 + 0.5) * 720;
  const hit = c.hitTestScreen(sx, sy, cam, rect, 10);
  assert(hit && hit.character === c, 'hitTestScreen should hit character torso');
  assert.equal(c.hitTestScreen(50, 50, cam, rect, 10), null, 'far corner should miss character');

  // Poke triggers build/Interact + hop bounce, then finishes back to idle (build/Relax)
  const ok = await c.poke();
  assert.equal(ok, true);
  assert.equal(c.playbackState, 'interact');
  assert.equal(c.clipKey, 'build/Interact');
  c.update(0.12, cam);
  assert(c.plane.position.y > 0.05, `poke should trigger dorm hop bounce (got y=${c.plane.position.y})`);

  for (let i = 0; i < 360; i++) {
    c.update(1 / 60, cam);
    if (c.playbackState === 'idle') break;
  }
  assert.equal(c.playbackState, 'idle', 'Interact should return cleanly to idle after completion');
  assert.equal(c.plane.position.y, 0);
  c.dispose();
});
