import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CAMPAIGN_LEVELS, OPERATOR_ROSTER } from '../src/siege/data.js';
import { defaultSave, SiegeSimulation } from '../src/siege/simulation.js';

test('zone rules enforce build vs pitch areas and gate/wall topology', () => {
  const sim = new SiegeSimulation(0, defaultSave());
  // Pitch cannot be built deep inside build zone x=25, must be in x=11..19.
  assert.equal(sim.buildStructure('pitch', 25, 5).ok, false);
  assert.equal(sim.buildStructure('pitch', 15, 5).ok, true);
  // Wall cannot be built in pitch-only strip x=14.
  assert.equal(sim.buildStructure('wall_wood', 14, 5).ok, false);
  assert.equal(sim.buildStructure('wall_wood', 20, 5).ok, true);

  // Allies can pathfind through the open gate at x=21, y=8..9 to reach x=8.
  const openPath = sim.grid.findPath(24, 8.5, 8, 8.5, 'ally_ground');
  assert(openPath && openPath.length > 5);

  // Closing gates blocks melee exit; reopening restores it.
  sim.toggleGates();
  const closedPath = sim.grid.findPath(24, 8.5, 8, 8.5, 'ally_ground');
  assert.equal(closedPath, null);
  sim.toggleGates();
  assert(sim.grid.findPath(24, 8.5, 8, 8.5, 'ally_ground'));

  // Ranged units traverse connected wall+gate tops cleanly.
  const wallPath = sim.grid.findPath(21, 3, 21, 14, 'wall');
  assert(wallPath && wallPath.length === 11);
});

test('armor penetration & arts hard-counter heavy armor and siege rams', () => {
  const sim = new SiegeSimulation(1, { ...defaultSave(), unlockedLevel: 5 });
  const ram = sim.spawnEnemy('hammer', 18, 8, 1); // defense=115, arrowResist=0.85
  const hp0 = ram.hp;
  const arrowDmg = sim._damageUnit(ram, 40, 'physical', 0.05, false);
  const boltDmg = sim._damageUnit(ram, 92, 'physical', 0.80, true);
  const artsDmg = sim._damageUnit(ram, 82, 'arts', 0, false);
  assert(arrowDmg <= 5, `ordinary arrows should barely scratch hammer (got ${arrowDmg})`);
  assert(boltDmg >= 60, `armor-piercing crossbow should punch hammer (got ${boltDmg})`);
  assert(artsDmg >= 65, `arts should bypass physical armor on hammer (got ${artsDmg})`);
  assert(ram.hp < hp0);
});

test('fire arrow chain-ignites connected pitch tiles and burns enemies', () => {
  const sim = new SiegeSimulation(0, defaultSave());
  const slime = sim.spawnEnemy('slime', 17.5, 8.5, 1);
  const startHp = slime.hp;
  const res = sim.triggerFireArrow(17.5, 8.5);
  assert.equal(res.ok, true);
  // Step simulation so arrow lands and fire burns connected pitch tiles.
  for (let i = 0; i < 60; i++) sim.update(0.05);
  const burningCount = sim.grid.structures.filter(s => s.alive && s.burning > 0).length;
  assert(burningCount >= 5, `connected pitch tiles should all ignite (got ${burningCount})`);
  assert(slime.hp < startHp || !slime.alive, 'burning pitch must roast enemies');
});

test('goldrate decays across operations and enemy tent awards full bounty', () => {
  assert(CAMPAIGN_LEVELS[0].goldrate === 1.0);
  assert(CAMPAIGN_LEVELS[5].goldrate <= 0.3);
  assert(CAMPAIGN_LEVELS[6].goldrate <= 0.2);

  const sim = new SiegeSimulation(0, defaultSave());
  const tent = sim.grid.structures.find(s => s.camp === 2);
  assert(tent, 'Level 1 should have a Reunion enemy tent');
  const goldBefore = sim.gold;
  sim._damageStructure(tent, 2000);
  assert.equal(tent.alive, false);
  assert.equal(sim.gold, goldBefore + 500);
});

test('magic tower unlocks cure/ice/fire long-CD strategic skills', () => {
  const sim = new SiegeSimulation(2, { ...defaultSave(), unlockedLevel: 4 });
  assert.equal(sim.hasMagicTower(), true);
  const enemy = sim.spawnEnemy('shield', 16, 8, 1);
  assert.equal(sim.castMagic('ice').ok, true);
  assert(enemy.frozenTimer >= 6, 'ice magic should freeze enemies');
  assert.equal(sim.castMagic('ice').ok, false, 'ice magic must respect cooldown');
  assert.equal(sim.castMagic('fire', 16, 8).ok, true);
  assert(enemy.hp < enemy.maxHp, 'fire rain must damage frozen enemies');
});

test('completing all waves advances campaign and awards meta gold', () => {
  const save = defaultSave();
  const sim = new SiegeSimulation(0, save);
  for (let w = 0; w < sim.level.waves.length; w++) {
    assert.equal(sim.startNextWave().ok, true);
    // Clear spawn queue and kill active enemies cleanly.
    sim.spawnQueue.length = 0;
    for (const u of [...sim.units]) if (u.camp === 2 && u.alive) sim._killUnit(u);
    sim.update(0.05);
  }
  assert.equal(sim.phase, 'victory');
  assert(save.clearedLevels.includes(1));
  assert(save.unlockedLevel >= 2);
  assert(save.metaGold > defaultSave().metaGold);
});

test('unique operator pool prevents duplicates across starter units and random recruitment', () => {
  const sim = new SiegeSimulation(0, { ...defaultSave(), unlockedLevel: 7 });
  // Starter level 0-11 spawns 2 archers; they MUST be distinct Arknights operators!
  const starterOpIds = sim.units.filter(u => u.camp === 1).map(u => u.opId);
  assert.equal(new Set(starterOpIds).size, starterOpIds.length, 'starter units must have zero duplicate operators');

  // Expand gold & pop cap so we can recruit the entire remaining bow archer roster (10 total).
  sim.gold = 99999;
  sim.grid.place('house_large', 26, 6);
  sim.grid.place('house_large', 26, 9);
  const totalArchers = sim.getRoleRoster('kroos').length;
  assert(totalArchers >= 10, `expected >= 10 unique bow/crossbow operators, got ${totalArchers}`);

  while (sim.getAvailableOperators('kroos').length > 0) {
    const r = sim.recruitUnit('kroos');
    assert.equal(r.ok, true, `should recruit unused archer: ${r.reason}`);
  }
  // Attempting to recruit one more when all bow operators are deployed must fail cleanly.
  const overflow = sim.recruitUnit('kroos');
  assert.equal(overflow.ok, false, 'must block recruiting duplicate operator once pool is exhausted');

  const aliveArchers = sim.units.filter(u => u.alive && u.camp === 1 && u.type === 'kroos');
  assert.equal(aliveArchers.length, totalArchers);
  assert.equal(new Set(aliveArchers.map(u => u.opId)).size, totalArchers, 'every deployed archer must be unique');
});

test('star-tier recruitment filters by star rarity and scales power & cost', () => {
  const sim = new SiegeSimulation(0, { ...defaultSave(), unlockedLevel: 7 });
  sim.gold = 99999;
  sim.grid.place('house_large', 26, 6);

  const r3 = sim.recruitUnit('kroos', { starFilter: 3 });
  assert.equal(r3.ok, true);
  assert(r3.unit.stars <= 3, `expected <= 3★ archer, got ${r3.unit.stars}★`);

  const avail6Before = sim.getAvailableOperators('kroos', 6).length;
  assert(avail6Before >= 1, 'at least one 6★ archer should be available');
  const drawn6 = [];
  for (let i = 0; i < avail6Before; i++) {
    const r6 = sim.recruitUnit('kroos', { starFilter: 6 });
    assert.equal(r6.ok, true);
    assert.equal(r6.unit.stars, 6);
    assert(r6.unit.baseAttack > r3.unit.baseAttack, '6★ operator should have higher attack than 3★');
    assert(r6.cost > r3.cost, 'targeted 6★ recruitment should cost more than 3★');
    drawn6.push(r6.unit.opId);
  }
  assert.equal(new Set(drawn6).size, drawn6.length, 'all recruited 6★ archers must be distinct operators');

  const r6Overflow = sim.recruitUnit('kroos', { starFilter: 6 });
  assert.equal(r6Overflow.ok, false, 'should refuse once all 6★ bow operators are deployed');
});

test('operator attacks reset animTime for full Spine playback and emit class VFX', () => {
  const sim = new SiegeSimulation(0, defaultSave());
  const chen = sim.units.find(u => u.camp === 1 && u.type === 'chen');
  const archer = sim.units.find(u => u.camp === 1 && u.type === 'kroos');
  assert(chen && archer);
  chen.animTime = 12.5;
  archer.animTime = 12.5;
  sim.spawnEnemy('mob', chen.x - 0.9, chen.y, 1);
  sim.spawnEnemy('mob', archer.x - 4.0, archer.y, 1);
  sim.update(0.05);

  assert(chen.state === 'attack' && chen.animTime < 0.2, `chen attack should reset animTime (got ${chen.animTime})`);
  assert(archer.state === 'attack' && archer.animTime < 0.2, `archer attack should reset animTime (got ${archer.animTime})`);
  assert(sim.effects.some(e => e.kind === 'slash_arc'), 'melee guard attack should emit slash_arc VFX');
  assert(sim.effects.some(e => e.kind === 'muzzle_glint'), 'archer attack should emit muzzle_glint VFX');
  assert(sim.projectiles.some(p => Number.isFinite(p.vx) && Math.hypot(p.vx, p.vy) > 0), 'projectiles must carry velocity vectors');
});

test('every operator in OPERATOR_ROSTER is packed into real-time Spine catalog with attack clip and talent', () => {
  const catalog = JSON.parse(readFileSync('public/assets/siege/catalog.json', 'utf8'));
  assert.equal(catalog.format, 'spine38');
  assert(existsSync(`public/assets/siege/${catalog.portraits.image}`), 'missing portraits.webp');
  for (const op of OPERATOR_ROSTER) {
    const entry = catalog.units[op.opId];
    assert(entry, `missing Spine catalog entry for ${op.opId} (${op.name})`);
    assert(entry.clips?.idle && entry.clips?.move && entry.clips?.attack, `incomplete clips for ${op.opId}`);
    assert(entry.portrait >= 0, `missing portrait index for ${op.opId}`);
    assert(op.talent?.name && op.talent?.desc, `missing talent metadata for ${op.opId} (${op.name})`);
  }
});

test('operator signature talents, boss intel, floating popups, and retreat work cleanly', () => {
  const sim = new SiegeSimulation(0, { ...defaultSave(), unlockedLevel: 7 });
  sim.gold = 9999;

  // Next-wave intel & Boss detection
  const intel = sim.getNextWaveIntel();
  assert(intel && intel.waveNumber === 1 && intel.lanes.length > 0 && intel.summary.length > 0);
  assert.equal(sim.getActiveBoss(), null);
  const boss = sim.spawnEnemy('crowns', 16, 8, 1);
  assert.equal(sim.getActiveBoss()?.uid, boss.uid);

  // Blue Poison fires at 2 targets and applies Arts poison DoT
  const bpRes = sim.recruitUnit('kroos', { preferredOpId: 'char_129_bluep' });
  assert.equal(bpRes.ok, true);
  const bp = bpRes.unit;
  const e1 = sim.spawnEnemy('mob', bp.x - 4, bp.y - 0.5, 1);
  const e2 = sim.spawnEnemy('mob', bp.x - 4, bp.y + 0.5, 1);
  sim.update(0.05);
  assert(sim.projectiles.length >= 2, 'Blue Poison should launch 2 simultaneous poison arrows');
  for (let i = 0; i < 15; i++) sim.update(0.05);
  assert(e1.poisonTimer > 0 || e2.poisonTimer > 0 || !e1.alive || !e2.alive, 'Blue Poison should poison enemies');
  assert(sim.floatTexts.length > 0, 'Combat hits should emit floating damage popups');

  // SilverAsh procs Truesilver Slash callout & Spine skill state on 4th strike
  const saRes = sim.recruitUnit('melan', { preferredOpId: 'char_172_svrash' });
  assert.equal(saRes.ok, true);
  const sa = saRes.unit;
  sa.attackCount = 3;
  sa.attackCd = 0;
  sim.spawnEnemy('shield', sa.x - 1.2, sa.y, 1);
  sim.update(0.05);
  assert(sim.floatTexts.some(ft => ft.kind === 'skill' && ft.text.includes('真银斩')), 'SilverAsh should proc Truesilver Slash');
  assert.equal(sa.state, 'skill', 'SilverAsh should enter Spine skill animation state on proc');
  assert(sa.skillCount >= 1);

  // Commander Chen active hero skill triggers Spine skill animation state
  const chen = sim.units.find(u => u.camp === 1 && u.type === 'chen');
  const heroRes = sim.triggerHeroSkill();
  assert.equal(heroRes.ok, true);
  assert.equal(chen.state, 'skill', 'Chen active skill should trigger Spine skill state');
  assert(chen.skillCount >= 1);

  // Retreating a recruited operator refunds 50% LMD and returns them to the available pool
  const goldBefore = sim.gold;
  const ret = sim.retreatUnit(sa.uid);
  assert.equal(ret.ok, true);
  assert(sim.gold > goldBefore, 'retreating should refund LMD');
  assert(sim.getAvailableOperators('melan').some(op => op.opId === 'char_172_svrash'), 'retreated operator should return to pool');
});

test('prep phase locks enemy camp raids and prevents attacking enemy tents before wave start', () => {
  const sim = new SiegeSimulation(0, defaultSave());
  assert.equal(sim.phase, 'prep');
  assert.equal(sim.commandSortie(), -1, 'sortie must be blocked during prep phase');
  assert.equal(sim.orderMove(5, 13), -1, 'moving into enemy camp must be blocked during prep phase');

  // Even if an ally stands right next to the enemy tent during prep, they must not damage it.
  const tent = sim.grid.structures.find(s => s.camp === 2);
  const chen = sim.units.find(u => u.camp === 1 && u.type === 'chen');
  chen.x = tent.cx + 1.1;
  chen.y = tent.cy;
  const hpBefore = tent.hp;
  for (let i = 0; i < 30; i++) sim.update(0.05);
  assert.equal(tent.hp, hpBefore, 'enemy tent must not take damage during prep phase');

  // Once the wave starts, allies can engage and damage the enemy tent normally!
  assert.equal(sim.startNextWave().ok, true);
  for (let i = 0; i < 30; i++) sim.update(0.05);
  assert(tent.hp < hpBefore, 'enemy tent should be attackable once wave starts');
});

test('gate pathfinding supports sortie, retreat under fire, gate clicks, and obstacle snapping', () => {
  // 1. commandSortie() must route melee through the gate across ALL 7 campaign levels (even when targeting enemy tents!)
  for (let lv = 0; lv < CAMPAIGN_LEVELS.length; lv++) {
    const sim = new SiegeSimulation(lv, { ...defaultSave(), unlockedLevel: 7 });
    sim.startNextWave();
    const moved = sim.commandSortie();
    assert(moved >= 1, `Level ${sim.level.code}: commandSortie should move melee units through gate (got ${moved})`);
  }

  // 2. Inside -> outside -> inside through the gate for a single selected melee unit, including edge clicks & gate clicks.
  const sim = new SiegeSimulation(0, defaultSave());
  const chen = sim.units.find(u => u.camp === 1 && u.type === 'chen');
  sim.selectedUnitIds.clear();
  sim.selectedUnitIds.add(chen.uid);

  // Clicking directly on the gate while a melee unit is selected must still command them cleanly.
  assert.equal(sim.orderMove(21.5, 8.5), 1, 'clicking gate with melee selected must order unit');

  // Walk outside through gate during prep (pitch zone x=15)
  assert.equal(sim.orderMove(15, 8.5), 1);
  for (let i = 0; i < 160; i++) sim.update(0.05);
  assert(chen.x < 18, `chen should have walked out through gate (x=${chen.x})`);

  // Walk back inside to a tight courtyard tile right behind the wall (22.3, 7.5)
  assert.equal(sim.orderMove(22.3, 7.5), 1, 'tight courtyard click near wall must not fail');
  for (let i = 0; i < 160; i++) sim.update(0.05);
  assert(chen.x > 21.5, `chen should have walked back inside through gate (x=${chen.x})`);

  // 3. Retreat under active melee fire: build over homeX/homeY, put enemy right beside Chen outside, press commandRetreat!
  sim.startNextWave();
  chen.x = 15.5;
  chen.y = 8.5;
  chen.path = null;
  sim.grid.place('house_small', 23, 8); // Blocks Chen's original homeX=24, homeY=8.5!
  sim.spawnEnemy('shield', 14.7, 8.5, 1); // Right next to Chen (dist 0.8 <= 1.8)!
  assert(sim.commandRetreat() >= 1, 'retreat must succeed even if home tile was built over');
  for (let i = 0; i < 200; i++) sim.update(0.05);
  assert(chen.x >= 22.0, `chen must disengage through gate back inside fortress (x=${chen.x})`);

  // 4. Clicking directly on an enemy tent during wave must route Chen through the gate to attack it!
  const tent = sim.grid.structures.find(s => s.alive && s.camp === 2);
  assert.equal(sim.orderMove(tent.cx, tent.cy), 1, 'clicking enemy tent must route through gate');

  // 5. Closing the gate mid-walk stops units instead of letting them phase through!
  sim.toggleGates(); // Close gate
  for (let i = 0; i < 80; i++) sim.update(0.05);
  assert(chen.x >= 21.5, `chen must not phase through closed gate (x=${chen.x})`);
});

test('ranged splash impacts track live target position and structures cannot build onto live units', () => {
  const sim = new SiegeSimulation(0, { ...defaultSave(), unlockedLevel: 7 });
  sim.units = [];
  sim.grid.structures.filter(s => s.def.isTower).forEach(s => sim.grid.remove(s));
  sim.gold = 9999;

  const lava = sim.recruitUnit('amiya', { preferredOpId: 'char_121_lava' }).unit;
  lava.x = 21.5; lava.y = 8.5; lava.onWall = true;
  sim.startNextWave();
  sim.spawnQueue = [];
  const dog = sim.spawnEnemy('gopro', 12.2, 8.5, 1);
  sim.update(0.05);
  assert.equal(sim.projectiles.length, 1);

  const hpBefore = dog.hp;
  dog.x += 1.6;
  for (let i = 0; i < 15; i++) sim.update(0.05);
  assert(dog.hp < hpBefore, 'homing splash projectile must damage target at its live impact position');

  // Cannot place solid structure on top of a live ground unit.
  const groundAlly = sim.recruitUnit('fang').unit;
  const gx = Math.floor(groundAlly.x), gy = Math.floor(groundAlly.y);
  const blocked = sim.buildStructure('wall_wood', gx, gy);
  assert.equal(blocked.ok, false, 'must reject placing wall directly onto an occupied ground tile');

  // Verify every packed Spine unit has valid skel/atlas/webp assets on disk, and signature units have skill clips.
  const catalog = JSON.parse(readFileSync('public/assets/siege/catalog.json', 'utf8'));
  for (const [id, entry] of Object.entries(catalog.units)) {
    for (const part of [entry.front, entry.build].filter(Boolean)) {
      assert(existsSync(`public/assets/siege/${part.skel}`), `missing ${part.skel} for ${id}`);
      assert(existsSync(`public/assets/siege/${part.atlas}`), `missing ${part.atlas} for ${id}`);
      assert(existsSync(`public/assets/siege/${part.image}`), `missing ${part.image} for ${id}`);
      assert(part.bodyHeight > 20, `invalid bodyHeight for ${id}`);
    }
  }
  for (const id of ['char_1050_chen3', 'char_1041_angel2', 'char_2025_shu', 'char_245_cello', 'char_172_svrash', 'char_350_surtr', 'char_180_amgoat', 'enemy_1505_frstar', 'enemy_1515_bsnake']) {
    const sk = catalog.units[id]?.clips?.skill;
    assert(sk && sk.anims?.length > 0 && sk.duration > 0.05, `${id} should have a Spine skill clip`);
  }
});

test('operator selection strictly controls selected unit(s) without hijacking unselected squad', () => {
  const sim = new SiegeSimulation(0, { ...defaultSave(), unlockedLevel: 7 });
  sim.gold = 9999;
  const fang = sim.recruitUnit('fang').unit;
  const melan = sim.recruitUnit('melan').unit;
  const archerExtra = sim.recruitUnit('kroos').unit;
  const chen = sim.units.find(u => u.camp === 1 && u.type === 'chen');
  assert(chen && fang && melan && archerExtra);

  // 1. With no unit selected, orderMove must NOT hijack all melee or all ranged operators!
  sim.selectedUnitIds.clear();
  assert.equal(sim.orderMove(16, 8.5), 0, 'empty selection must not move unselected melee squad');
  assert.equal(sim.lastOrderReason, 'no_selection');
  assert.equal(sim.orderMove(21.5, 5.5), 0, 'empty selection must not pull unselected ranged operators off walls');
  assert.equal(sim.lastOrderReason, 'no_selection');

  // 2. Selecting 1 operator moves ONLY that 1 operator; unselected allies keep their post.
  const fangStartX = fang.x, fangStartY = fang.y;
  sim.selectedUnitIds.add(chen.uid);
  assert.equal(sim.orderMove(16, 8.5), 1);
  assert.equal(fang.x, fangStartX);
  assert.equal(fang.y, fangStartY);
  assert.equal(fang.path, null);

  // 3. If the sole selected operator dies, selection empties cleanly and next orderMove moves 0 units (never hijacks squad!).
  sim._killUnit(chen);
  assert.equal(sim.selectedUnitIds.size, 0);
  assert.equal(sim.orderMove(15, 8.5), 0, 'after selected unit dies, clicks must not suddenly command entire squad');

  // 4. Multi-selecting 2 melee operators moves both of them together; unselected melee stays put.
  const extraGuard = sim.recruitUnit('melan').unit;
  sim.selectedUnitIds.add(fang.uid);
  sim.selectedUnitIds.add(melan.uid);
  assert.equal(sim.orderMove(17, 8.5), 2);
  assert(fang.path && melan.path, 'both selected melee operators should receive paths');
  assert.equal(extraGuard.path, null, 'unselected melee operator must remain undisturbed');

  // 5. Multi-selecting multiple ranged operators onto a wall spreads them across distinct connected wall tiles.
  const archers = sim.units.filter(u => u.alive && u.camp === 1 && u.def.canClimbWall);
  assert(archers.length >= 3);
  sim.selectedUnitIds.clear();
  archers.forEach(u => sim.selectedUnitIds.add(u.uid));
  assert.equal(sim.orderMove(21.5, 6.5), archers.length);
  const wallTargets = new Set(archers.map(u => `${u.orderX},${u.orderY}`));
  assert(wallTargets.size >= 3, `ranged squad should spread along wall tiles instead of stacking (got ${wallTargets.size})`);

  // 6. commandSortie respects active melee selection when present, and falls back to all melee when empty.
  sim.startNextWave();
  sim.selectedUnitIds.clear();
  sim.selectedUnitIds.add(fang.uid);
  assert.equal(sim.commandSortie(), 1, 'sortie with 1 selected melee operator should only sortie that operator');
  sim.selectedUnitIds.clear();
  assert(sim.commandSortie() >= 2, 'sortie with empty selection should sortie all melee operators');
});

test('gate traversal funnels orthogonally along gate centerline without pillar clipping and tracks real moveSpeed', () => {
  const sim = new SiegeSimulation(0, { ...defaultSave(), unlockedLevel: 7 });
  sim.gold = 9999;
  const gate = sim.grid.structures.find(s => s.alive && s.def.isGate);
  assert(gate, 'level 0-11 must have an active gate');

  // 1. Extreme diagonal north-to-north traversal (24, 6.5) -> (15, 6.5) must cross the entire gate thickness dead-center at y ≈ 9.0!
  const chen = sim.units.find(u => u.camp === 1 && u.type === 'chen');
  chen.x = 24.0;
  chen.y = 6.5;
  sim.selectedUnitIds.clear();
  sim.selectedUnitIds.add(chen.uid);
  assert.equal(sim.orderMove(15.0, 6.5), 1);

  const gateSamples = [];
  let peakMoveSpeed = 0;
  for (let i = 0; i < 180; i++) {
    sim.update(0.05);
    if (chen.state === 'move') peakMoveSpeed = Math.max(peakMoveSpeed, chen.moveSpeed);
    if (chen.x >= gate.x - 0.15 && chen.x <= gate.x + gate.gw + 0.15) {
      gateSamples.push({ x: chen.x, y: chen.y });
    }
  }
  assert(chen.x < 16.5, `chen should complete diagonal traversal outside (x=${chen.x})`);
  assert(gateSamples.length >= 8, `expected dense samples inside gate span, got ${gateSamples.length}`);
  for (const pt of gateSamples) {
    assert(
      Math.abs(pt.y - gate.cy) <= 0.12,
      `operator clipped off gate centerline at (${pt.x.toFixed(2)}, ${pt.y.toFixed(2)}), gate.cy=${gate.cy}`,
    );
  }
  assert(peakMoveSpeed > 1.2 && peakMoveSpeed < 2.1, `chen moveSpeed should reflect grounded travel velocity (got ${peakMoveSpeed})`);
  assert.equal(chen.moveSpeed, 0, 'moveSpeed must drop to 0 once unit arrives and idles');

  // 2. Multi-operator squad marching through the gate simultaneously must stay clear of North/South gate pylons!
  const g1 = sim.recruitUnit('fang').unit;
  const g2 = sim.recruitUnit('melan').unit;
  const g3 = sim.recruitUnit('beagle').unit;
  const squad = [chen, g1, g2, g3];
  squad.forEach((u, idx) => {
    u.x = 23.2 + (idx % 2) * 0.5;
    u.y = 11.2 + Math.floor(idx / 2) * 0.5;
  });
  sim.selectedUnitIds.clear();
  squad.forEach(u => sim.selectedUnitIds.add(u.uid));
  assert.equal(sim.orderMove(15.5, 11.5), squad.length);

  for (let i = 0; i < 200; i++) {
    sim.update(0.05);
    for (const u of squad) {
      if (u.x > gate.x && u.x < gate.x + gate.gw) {
        assert(
          Math.abs(u.y - gate.cy) <= 0.52,
          `crowd push shoved ${u.opName || u.type} into gate pillar at (${u.x.toFixed(2)}, ${u.y.toFixed(2)})`,
        );
      }
    }
  }

  // 3. Enemy moveSpeed dynamically scales down proportionally when crossing active tar pitch (0.55x) vs clear asphalt!
  sim.startNextWave();
  sim.spawnQueue = [];
  const runnerClear = sim.spawnEnemy('mob', 8.0, 4.5, 1); // Clear lane (no pitch)
  const pitchTile = sim.grid.structures.find(s => s.alive && s.def.trapKind === 'pitch');
  assert(pitchTile, 'level 0-11 must have starter pitch trap');
  const runnerTar = sim.spawnEnemy('mob', pitchTile.cx - 0.15, pitchTile.cy, 1);

  for (let i = 0; i < 6; i++) sim.update(0.05);
  assert(runnerClear.moveSpeed > 1.4, `clear-lane enemy moveSpeed expected >1.4, got ${runnerClear.moveSpeed}`);
  assert(runnerTar.moveSpeed > 0.6 && runnerTar.moveSpeed < runnerClear.moveSpeed * 0.68,
    `tar-slowed enemy moveSpeed (${runnerTar.moveSpeed}) must scale down proportionally vs clear (${runnerClear.moveSpeed})`);
});
