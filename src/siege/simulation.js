import {
  ALLIED_UNITS, BUILD_MIN_X, CAMPAIGN_LEVELS, ENEMY_UNITS, GRID_H, GRID_W,
  KEEP_LEVELS, MAGICS, META_UPGRADES, OPERATOR_BY_ID, OPERATOR_ROSTER, PITCH_MIN_X, STAR_TIERS, STRUCTURES,
} from './data.js';
import { TacticalGrid } from './grid.js';

const SAVE_KEY = 'ark_hd2d_fortress_siege_v1';

export function defaultSave() {
  return {
    unlockedLevel: 1,
    clearedLevels: [],
    metaGold: 180,
    upgrades: { heroLv: 0, meleeLv: 0, rangedLv: 0, fortLv: 0, artsLv: 0 },
  };
}

export function loadProgress() {
  try {
    const raw = globalThis.localStorage?.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw);
    return {
      ...defaultSave(),
      ...parsed,
      upgrades: { ...defaultSave().upgrades, ...(parsed.upgrades || {}) },
    };
  } catch {
    return defaultSave();
  }
}

export function saveProgress(save) {
  try { globalThis.localStorage?.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* ignore */ }
}

export function upgradeCost(def, currentLv) {
  return Math.round(def.baseCost * (1 + currentLv * 0.55));
}

export class SiegeSimulation {
  constructor(levelIndex = 0, save = defaultSave(), onEvent = null) {
    this.save = save;
    this.onEvent = onEvent || (() => {});
    this.loadLevel(levelIndex);
  }

  loadLevel(levelIndex) {
    const level = CAMPAIGN_LEVELS[Math.max(0, Math.min(CAMPAIGN_LEVELS.length - 1, levelIndex))];
    this.levelIndex = CAMPAIGN_LEVELS.indexOf(level);
    this.level = level;
    this.grid = new TacticalGrid(GRID_W, GRID_H);
    this.units = [];
    this.projectiles = [];
    this.effects = [];
    this.floatTexts = [];
    this.nextUnitId = 1;
    this.gold = level.startGold;
    this.phase = 'prep'; // 'prep' | 'wave' | 'victory' | 'defeat'
    this.waveIndex = 0;
    this.waveTime = 0;
    this.spawnQueue = [];
    this.kills = 0;
    this.totalEarned = 0;
    this.fireArrowCd = 0;
    this.heroSkillCd = 0;
    this.magicCds = { cure: 0, ice: 0, fire: 0 };
    this.globalFreezeTimer = 0;
    this.selectedUnitIds = new Set();
    this.deployedHistory = new Set();
    this.activeDialog = null;
    this.lastOrderReason = '';
    this.time = 0;

    // Place initial fortress & enemy tents.
    const fortMult = 1 + (this.save.upgrades.fortLv || 0) * 0.12;
    for (const item of level.initialStructures) {
      const def = STRUCTURES[item.type];
      const maxHp = Math.round((item.type === 'keep' ? KEEP_LEVELS[0].maxHp : def.maxHp) * (def.camp === 2 ? 1 : fortMult));
      const s = this.grid.place(item.type, item.x, item.y, { maxHp });
      if (item.type === 'keep') this.keep = s;
    }
    if (!this.keep) {
      this.keep = this.grid.place('keep', 30, 7, { maxHp: Math.round(KEEP_LEVELS[0].maxHp * fortMult) });
    }
    // Spawn initial heroes & starter defenders (guaranteeing every operator is unique).
    const seenRoleStarter = new Set();
    for (const u of level.initialUnits) {
      const def = ALLIED_UNITS[u.id];
      const preferDefault = def && !def.hero && !seenRoleStarter.has(u.id);
      seenRoleStarter.add(u.id);
      this.spawnAllied(u.id, u.x, u.y, Boolean(u.onWall), {
        preferredOpId: preferDefault ? def.spriteId : null,
      });
    }
  }

  pushFloatText(x, y, z, text, kind = 'phys') {
    if (this.floatTexts.length >= 48) this.floatTexts.shift();
    this.floatTexts.push({
      x: x + (Math.random() - 0.5) * 0.35,
      y: y + (Math.random() - 0.5) * 0.25,
      z,
      text: String(text),
      kind,
      t: 0,
      duration: kind === 'skill' ? 1.15 : kind === 'gold' ? 1.05 : 0.72,
    });
  }

  getActiveBoss() {
    return this.units.find(u => u.alive && u.camp === 2 && u.def.boss) || null;
  }

  getNextWaveIntel() {
    if (this.waveIndex >= this.level.waves.length) return null;
    const wave = this.level.waves[this.waveIndex];
    const counts = new Map();
    const lanes = [];
    for (const g of wave.groups) {
      const def = ENEMY_UNITS[g.type];
      if (!def) continue;
      const cur = counts.get(g.type) || { type: g.type, name: def.name, count: 0, boss: Boolean(def.boss), siege: Boolean(def.siegeWall || def.siegeRanged) };
      cur.count += g.count;
      counts.set(g.type, cur);
      lanes.push({
        yMid: (g.yMin + g.yMax) * 0.5,
        yMin: g.yMin,
        yMax: g.yMax,
        boss: Boolean(def.boss),
        siege: Boolean(def.siegeWall || def.siegeRanged),
      });
    }
    const summary = [...counts.values()].sort((a, b) => Number(b.boss) - Number(a.boss) || Number(b.siege) - Number(a.siege) || b.count - a.count);
    return {
      waveNumber: this.waveIndex + 1,
      totalWaves: this.level.waves.length,
      lanes,
      summary,
    };
  }

  retreatUnit(uid) {
    const idx = this.units.findIndex(u => u.uid === uid && u.alive && u.camp === 1);
    if (idx < 0) return { ok: false, reason: '未找到该干员' };
    const u = this.units[idx];
    if (u.def.hero) return { ok: false, reason: '指挥官干员不可撤退' };
    const refund = Math.round((u.paidCost || u.def.cost || 0) * 0.5);
    this.gold += refund;
    this.selectedUnitIds.delete(u.uid);
    this.units.splice(idx, 1);
    this.effects.push({
      kind: 'deploy_ring', x: u.x, y: u.y, z: u.onWall ? 1.48 : 0.14,
      r: 1.15, t: 0, duration: 0.45, color: 0x2ec4ff,
    });
    if (refund > 0) this.pushFloatText(u.x, u.y, u.onWall ? 2.2 : 1.1, `+${refund} LMD`, 'gold');
    this.onEvent('demolish', { refund });
    return { ok: true, refund, name: u.opName || u.def.name };
  }

  getActiveOperatorIds() {
    const active = new Set();
    for (const u of this.units) {
      if (u.alive && u.camp === 1 && u.opId) active.add(u.opId);
    }
    return active;
  }

  getRoleRoster(roleId, starFilter = null) {
    return OPERATOR_ROSTER.filter(op => {
      if (op.role !== roleId) return false;
      if (!starFilter) return true;
      return starFilter === 3 ? op.stars <= 3 : op.stars === starFilter;
    });
  }

  getAvailableOperators(roleId, starFilter = null) {
    const active = this.getActiveOperatorIds();
    return this.getRoleRoster(roleId, starFilter).filter(op => !active.has(op.opId));
  }

  getRecruitCost(roleId, starFilter = null) {
    const def = ALLIED_UNITS[roleId];
    if (!def) return 0;
    const mult = starFilter && STAR_TIERS[starFilter] ? STAR_TIERS[starFilter].costMult : 1;
    return Math.round(def.cost * mult);
  }

  pickOperatorForRole(roleId, starFilter = null, preferredOpId = null) {
    const active = this.getActiveOperatorIds();
    if (preferredOpId && OPERATOR_BY_ID[preferredOpId] && !active.has(preferredOpId)) {
      const pref = OPERATOR_BY_ID[preferredOpId];
      if (pref.role === roleId && (!starFilter || (starFilter === 3 ? pref.stars <= 3 : pref.stars === starFilter))) {
        return pref;
      }
    }
    const available = this.getAvailableOperators(roleId, starFilter);
    if (!available.length) return null;
    // Prioritize operators that haven't been seen yet in this operation for maximum variety.
    const fresh = available.filter(op => !this.deployedHistory.has(op.opId));
    const pool = fresh.length ? fresh : available;
    const keepLv = this.keep?.level || 1;
    const weights = pool.map(op => {
      const base = STAR_TIERS[op.stars]?.weight || 20;
      if (op.stars >= 6) return base * (1 + (keepLv - 1) * 0.45);
      if (op.stars === 5) return base * (1 + (keepLv - 1) * 0.25);
      return base;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  getAuras() {
    const auras = { meleeAtk: 0, rangeAtk: 0, unitDef: 0, speed: 0, buildingDef: 0 };
    for (const s of this.grid.structures) {
      if (s.alive && s.camp === 1 && s.def.auraKey) {
        auras[s.def.auraKey] += s.def.auraVal;
      }
    }
    return auras;
  }

  getPopCap() {
    const keepDef = KEEP_LEVELS[Math.min(KEEP_LEVELS.length - 1, (this.keep?.level || 1) - 1)];
    let cap = keepDef.popBonus;
    for (const s of this.grid.structures) {
      if (s.alive && s.camp === 1 && s.def.popAdd) cap += s.def.popAdd;
    }
    return cap;
  }

  getPopUsed() {
    let used = 0;
    for (const u of this.units) {
      if (u.alive && u.camp === 1) used += u.def.pop || 0;
    }
    return used;
  }

  hasMagicTower() {
    return this.grid.structures.some(s => s.alive && s.def.isMagicTower);
  }

  hasFireArcher() {
    return this.units.some(u => u.alive && u.camp === 1 && u.def.fireArrow);
  }

  getRepairCost() {
    let missing = 0;
    for (const s of this.grid.structures) {
      if (s.alive && s.camp === 1 && !s.def.isTrap && s.hp < s.maxHp) {
        missing += s.maxHp - s.hp;
      }
    }
    if (missing <= 0) return 0;
    const discount = Math.max(0.35, 1 - (this.save.upgrades.fortLv || 0) * 0.08);
    return Math.max(15, Math.round(missing * 0.06 * discount));
  }

  repairAll() {
    const cost = this.getRepairCost();
    if (cost <= 0) return { ok: false, reason: '所有建筑完好无损' };
    if (this.gold < cost) return { ok: false, reason: `龙门币不足（需要 ${cost}）` };
    this.gold -= cost;
    for (const s of this.grid.structures) {
      if (s.alive && s.camp === 1 && !s.def.isTrap) s.hp = s.maxHp;
    }
    this.onEvent('repair', { cost });
    return { ok: true, cost };
  }

  upgradeKeep() {
    if (!this.keep?.alive) return { ok: false, reason: '指挥舰桥已损毁' };
    const lv = this.keep.level;
    if (lv >= KEEP_LEVELS.length) return { ok: false, reason: '舰桥已达最高级' };
    const cur = KEEP_LEVELS[lv - 1];
    const next = KEEP_LEVELS[lv];
    if (this.gold < cur.upgradeCost) return { ok: false, reason: `龙门币不足（需要 ${cur.upgradeCost}）` };
    this.gold -= cur.upgradeCost;
    const fortMult = 1 + (this.save.upgrades.fortLv || 0) * 0.12;
    const nextMax = Math.round(next.maxHp * fortMult);
    const delta = nextMax - this.keep.maxHp;
    this.keep.level = next.level;
    this.keep.maxHp = nextMax;
    this.keep.hp = Math.min(nextMax, this.keep.hp + delta + 400);
    this.keep.defense = next.defense;
    this.onEvent('upgrade_keep', { level: next.level });
    return { ok: true, level: next.level };
  }

  canBuildAt(typeId, gx, gy) {
    const def = STRUCTURES[typeId];
    if (!def) return { ok: false, reason: '未知建筑' };
    if (def.unlockLevel && def.unlockLevel > Math.max(this.level.id, this.save.unlockedLevel)) {
      return { ok: false, reason: `第 ${def.unlockLevel} 关解锁` };
    }
    const check = this.grid.canPlace(typeId, gx, gy);
    if (!check.ok) return check;
    if (!def.isTrap) {
      const x0 = gx + 0.12, x1 = gx + def.gw - 0.12;
      const y0 = gy + 0.12, y1 = gy + def.gh - 0.12;
      const occupied = this.units.some(u => u.alive && !u.onWall && u.x >= x0 && u.x <= x1 && u.y >= y0 && u.y <= y1);
      if (occupied) return { ok: false, reason: '该格有单位站立，无法建造' };
    }
    return { ok: true };
  }

  buildStructure(typeId, gx, gy) {
    const def = STRUCTURES[typeId];
    if (!def) return { ok: false, reason: '未知建筑' };
    if (def.unlockLevel && def.unlockLevel > Math.max(this.level.id, this.save.unlockedLevel)) {
      return { ok: false, reason: `第 ${def.unlockLevel} 关解锁` };
    }
    if (this.gold < def.price) return { ok: false, reason: `龙门币不足（需要 ${def.price}）` };
    const check = this.canBuildAt(typeId, gx, gy);
    if (!check.ok) return check;
    this.gold -= def.price;
    const fortMult = 1 + (this.save.upgrades.fortLv || 0) * 0.12;
    const s = this.grid.place(typeId, gx, gy, { maxHp: def.isTrap ? def.maxHp : Math.round(def.maxHp * fortMult) });
    this.onEvent('build', { structure: s });
    return { ok: true, structure: s };
  }

  demolishAt(gx, gy) {
    const s = this.grid.cellAt(gx, gy) || this.grid.trapAt(gx, gy);
    if (!s || s.camp !== 1 || s.def.isKeep) return { ok: false, reason: '不可拆除' };
    const refund = Math.round(s.def.price * 0.6);
    this.grid.remove(s);
    this.gold += refund;
    // Drop any ranged units standing on a demolished wall safely onto ground.
    for (const u of this.units) {
      if (u.alive && u.onWall && !this.grid.isWallTop(Math.floor(u.x), Math.floor(u.y))) {
        u.onWall = false;
        u.path = null;
      }
    }
    this.onEvent('demolish', { refund });
    return { ok: true, refund };
  }

  toggleGates() {
    let anyOpen = false;
    for (const s of this.grid.structures) {
      if (s.alive && s.def.isGate) anyOpen = anyOpen || s.gateOpen;
    }
    const next = !anyOpen;
    for (const s of this.grid.structures) {
      if (s.alive && s.def.isGate) s.gateOpen = next;
    }
    this.grid.version++;
    this.onEvent('gate_toggle', { open: next });
    return next;
  }

  spawnAllied(typeId, x, y, onWall = false, options = {}) {
    const def = ALLIED_UNITS[typeId];
    if (!def) return null;
    let op = null;
    if (!def.hero) {
      op = options.operator || this.pickOperatorForRole(typeId, options.starFilter ?? null, options.preferredOpId ?? null);
      if (!op) return null; // Pool exhausted: never allow duplicate operators on the field.
    } else if (this.getActiveOperatorIds().has(def.spriteId)) {
      return null;
    }
    const stars = op ? op.stars : (def.stars || 6);
    const starTier = STAR_TIERS[stars] || STAR_TIERS[3];
    const up = this.save.upgrades;
    const upgradeMult = def.hero
      ? 1 + (up.heroLv || 0) * 0.08
      : def.ranged
        ? 1 + (up.rangedLv || 0) * 0.09
        : 1 + (up.meleeLv || 0) * 0.09;
    const mult = upgradeMult * (def.hero ? 1 : starTier.statMult);
    const opId = op ? op.opId : def.spriteId;
    const opName = op ? op.name : def.name;
    const opTitle = op ? op.title : def.title;
    const starArmorPenBonus = def.hero ? 0 : (stars >= 6 ? 0.08 : stars === 5 ? 0.04 : 0);
    const starResBonus = def.hero ? 0 : (stars >= 6 ? 10 : stars === 5 ? 5 : 0);
    const talent = op?.talent || def.talent || null;

    const unitDef = {
      ...def,
      name: opName,
      title: opTitle,
      stars,
      talent,
      damageType: talent?.damageType || def.damageType,
      range: (def.range + (talent?.rangeAdd || 0)) * (talent?.rangeMult || 1),
      cd: Math.max(0.35, def.cd * (talent?.cdMult || 1)),
      speed: def.speed * (talent?.speedMult || 1),
      armorPen: Math.min(1.0, (def.armorPen || 0) + starArmorPenBonus + (talent?.armorPenAdd || 0)),
      res: Math.min(80, (def.res || 0) + starResBonus),
      splash: Math.max(def.splash || 0, talent?.splash || 0) || undefined,
      healAura: talent?.healAura || def.healAura,
      slowAura: talent?.slowAura || 0,
      selfRegen: talent?.selfRegen || 0,
      thorns: talent?.thorns || 0,
      dodge: talent?.dodge || 0,
      killGold: talent?.killGold || 0,
      multiTargets: talent?.multiTargets || 1,
      linePierce: Boolean(talent?.linePierce),
      poisonDps: talent?.poisonDps || 0,
      poisonDur: talent?.poisonDur || 0,
      heavyMult: talent?.heavyMult || 1,
      executeThreshold: talent?.executeThreshold || 0,
      executeMult: talent?.executeMult || 1,
      slowDur: talent?.slowDur || (def.slow ? 2.2 : 0),
      vfxStyle: op?.vfxStyle || def.vfxStyle || (def.ranged ? 'bow' : 'slash'),
      accentColor: op?.accentColor ?? def.accentColor ?? 0xffe49c,
      fireAttack: Boolean(op?.fireAttack || def.fireAttack),
    };
    this.deployedHistory.add(opId);

    const hpMult = mult * (talent?.hpMult || 1);
    const atkStatMult = mult * (talent?.atkMult || 1);
    const defStatMult = mult * (talent?.defMult || 1);

    const u = {
      uid: this.nextUnitId++,
      camp: 1,
      type: typeId,
      opId,
      opName,
      opTitle,
      stars,
      paidCost: options.paidCost ?? def.cost ?? 0,
      spriteId: opId,
      def: unitDef,
      x,
      y,
      homeX: x,
      homeY: y,
      onWall: onWall && def.canClimbWall && this.grid.isWallTop(Math.floor(x), Math.floor(y)),
      hp: Math.round(def.maxHp * hpMult),
      maxHp: Math.round(def.maxHp * hpMult),
      baseAttack: Math.round(def.attack * atkStatMult),
      baseDefense: Math.round(def.defense * defStatMult),
      alive: true,
      dying: 0,
      facing: -1, // Allies face left toward Reunion!
      state: 'idle',
      animTime: Math.random() * 2,
      attackCount: 0,
      skillCount: 0,
      attackCd: 0,
      attackAnimTimer: 0,
      attackAnimDuration: 0.6,
      skillAnimTimer: 0,
      skillAnimDuration: 1.15,
      attackDirX: -1,
      attackDirY: 0,
      hitFlash: 0,
      hitRecoil: 0,
      hitDirX: 0,
      hitDirY: 0,
      frozenTimer: 0,
      slowTimer: 0,
      burnTimer: 0,
      poisonTimer: 0,
      poisonDps: 0,
      moveSpeed: 0,
      path: null,
      pathGridVersion: this.grid.version,
      orderX: null,
      orderY: null,
      orderWall: false,
      rallyAggressive: false,
      forceMove: false,
      pendingClimb: null,
    };
    this.units.push(u);
    return u;
  }

  recruitUnit(typeId, options = {}) {
    const def = ALLIED_UNITS[typeId];
    if (!def || def.hero) return { ok: false, reason: '不可征召' };
    if (def.unlockLevel > Math.max(this.level.id, this.save.unlockedLevel)) {
      return { ok: false, reason: `第 ${def.unlockLevel} 关解锁` };
    }
    const starFilter = options.starFilter || null;
    const op = this.pickOperatorForRole(typeId, starFilter, options.preferredOpId || null);
    if (!op) {
      return {
        ok: false,
        reason: starFilter ? `${starFilter}★ ${def.name}已全员在场（不重复）` : `${def.name}全体干员已出动（无重复）`,
      };
    }
    const cost = this.getRecruitCost(typeId, starFilter);
    if (this.gold < cost) return { ok: false, reason: `龙门币不足（需要 ${cost}）` };
    if (this.getPopUsed() + def.pop > this.getPopCap()) {
      return { ok: false, reason: '人口上限不足，请建造宿舍或升级舰桥' };
    }
    this.gold -= cost;
    // Ranged units try to deploy onto an available wall/gate tile first!
    let sx = this.keep.x - 1.5, sy = this.keep.cy + (Math.random() - 0.5) * 3;
    let onWall = false;
    if (def.canClimbWall) {
      const wallSpots = this._freeWallTiles();
      if (wallSpots.length) {
        const pick = wallSpots[Math.floor(Math.random() * wallSpots.length)];
        sx = pick.x + 0.5;
        sy = pick.y + 0.5;
        onWall = true;
      }
    }
    if (!onWall) {
      const safe = this.grid.findNearestPassable(Math.floor(sx), Math.floor(sy), 'ally_ground', 6, x => x >= BUILD_MIN_X);
      if (safe) { sx = safe.x + 0.5; sy = safe.y + 0.5; }
    }
    const unit = this.spawnAllied(typeId, sx, sy, onWall, { operator: op, paidCost: cost });
    this.effects.push({
      kind: 'deploy_ring', x: unit.x, y: unit.y, z: unit.onWall ? 1.48 : 0.14,
      r: unit.stars >= 6 ? 1.65 : unit.stars === 5 ? 1.35 : 1.05,
      t: 0, duration: 0.65, color: (STAR_TIERS[unit.stars] || STAR_TIERS[3]).hex,
    });
    this.onEvent('recruit', { unit, operator: op, cost });
    return { ok: true, unit, operator: op, cost };
  }

  _freeWallTiles() {
    const preferred = [];
    const fallback = [];
    const gates = this.grid.structures.filter(s => s.alive && s.def.isGate);
    for (const s of this.grid.structures) {
      if (!s.alive || s.camp !== 1 || !s.def.walkableWall) continue;
      for (let dy = 0; dy < s.gh; dy++) {
        for (let dx = 0; dx < s.gw; dx++) {
          const gx = s.x + dx, gy = s.y + dy;
          const tx = gx + 0.5, ty = gy + 0.5;
          const crowd = this.units.filter(u => u.alive && u.camp === 1 && u.onWall && Math.hypot(u.x - tx, u.y - ty) < 0.75).length;
          if (crowd >= 2) continue;
          const blocksGateSightline = s.def.isGate
            || gates.some(g => gx === g.x && gy >= g.y + g.gh && gy <= g.y + g.gh + 1);
          if (crowd === 0 && !blocksGateSightline) preferred.push({ x: gx, y: gy });
          else fallback.push({ x: gx, y: gy });
        }
      }
    }
    return preferred.length ? preferred : fallback;
  }

  spawnEnemy(typeId, x, y, levelScale = 1) {
    const def = ENEMY_UNITS[typeId];
    if (!def) return null;
    const u = {
      uid: this.nextUnitId++,
      camp: 2,
      type: typeId,
      spriteId: def.spriteId,
      def,
      x,
      y,
      onWall: false,
      hp: Math.round(def.maxHp * levelScale),
      maxHp: Math.round(def.maxHp * levelScale),
      baseAttack: Math.round(def.attack * (0.9 + levelScale * 0.1)),
      baseDefense: def.defense,
      alive: true,
      dying: 0,
      facing: 1, // Enemies march right toward the fortress!
      state: 'move',
      animTime: Math.random() * 2,
      attackCount: 0,
      skillCount: 0,
      attackCd: Math.random() * 0.4,
      attackAnimTimer: 0,
      attackAnimDuration: 0.6,
      skillAnimTimer: 0,
      skillAnimDuration: 1.2,
      attackDirX: 1,
      attackDirY: 0,
      hitFlash: 0,
      hitRecoil: 0,
      hitDirX: 0,
      hitDirY: 0,
      frozenTimer: 0,
      slowTimer: 0,
      burnTimer: 0,
      poisonTimer: 0,
      poisonDps: 0,
      poisonTick: 0,
      moveSpeed: 0,
      bossSkillCd: def.bossSkill ? def.bossSkill.cd * 0.6 : 0,
      path: null,
    };
    this.units.push(u);
    return u;
  }

  startNextWave() {
    if (this.phase !== 'prep') return { ok: false, reason: '当前正在交战中' };
    if (this.waveIndex >= this.level.waves.length) return { ok: false, reason: '全部波次已完成' };
    const wave = this.level.waves[this.waveIndex];
    this.phase = 'wave';
    this.waveTime = 0;
    this.spawnQueue = [];
    const scale = 1 + this.waveIndex * 0.08 + (this.level.survival ? this.waveIndex * 0.06 : 0);
    for (const g of wave.groups) {
      for (let i = 0; i < g.count; i++) {
        const spread = g.count > 1 ? (i / (g.count - 1)) : 0.5;
        const gy = g.yMin + (g.yMax - g.yMin) * spread + (Math.random() - 0.5) * 0.5;
        this.spawnQueue.push({
          time: g.time + (i % 4) * 0.45 + Math.floor(i / 4) * 0.7,
          type: g.type,
          x: 0.6 + (i % 3) * 0.65,
          y: Math.max(1.2, Math.min(this.grid.h - 1.2, gy)),
          scale,
        });
      }
    }
    this.spawnQueue.sort((a, b) => a.time - b.time);
    if (wave.dialog) this.activeDialog = wave.dialog;
    this.onEvent('wave_start', { wave: this.waveIndex + 1, total: this.level.waves.length });
    return { ok: true };
  }

  _findConnectedWallSlots(gx, gy, count) {
    if (count <= 1) return [{ x: gx, y: gy }];
    const slots = [{ x: gx, y: gy }];
    const seen = new Set([`${gx},${gy}`]);
    const queue = [{ x: gx, y: gy }];
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    while (queue.length && slots.length < count) {
      const cur = queue.shift();
      for (const [dx, dy] of dirs) {
        const nx = cur.x + dx, ny = cur.y + dy;
        const key = `${nx},${ny}`;
        if (seen.has(key) || !this.grid.inBounds(nx, ny) || !this.grid.isWallTop(nx, ny)) continue;
        seen.add(key);
        const pt = { x: nx, y: ny };
        slots.push(pt);
        queue.push(pt);
        if (slots.length >= count) break;
      }
    }
    return slots;
  }

  // Player micro #1: Issue move/rally order strictly to selected units (or explicit fallbackSquad).
  orderMove(wx, wy, options = {}) {
    this.lastOrderReason = '';
    const gx = Math.floor(wx), gy = Math.floor(wy);
    if (!this.grid.inBounds(gx, gy)) return 0;
    const cell = this.grid.cellAt(gx, gy);
    const isGate = Boolean(cell && cell.alive && cell.def.isGate);
    const isWallTop = this.grid.isWallTop(gx, gy);

    // Prune any dead/missing IDs so stale IDs never linger in selectedUnitIds.
    for (const uid of [...this.selectedUnitIds]) {
      if (!this.units.some(u => u.uid === uid && u.alive && u.camp === 1)) {
        this.selectedUnitIds.delete(uid);
      }
    }

    let targets = this.units.filter(u => u.alive && u.camp === 1 && this.selectedUnitIds.has(u.uid));
    const hasExplicitSelection = targets.length > 0;
    // Ground-only selection never hijacks clicks onto wall-top.
    const wantsWall = !options.forceGround && isWallTop && (hasExplicitSelection
      ? targets.some(u => u.def.canClimbWall)
      : !isGate);

    if (this.phase !== 'wave' && !wantsWall && wx < PITCH_MIN_X) {
      this.lastOrderReason = 'prep_lock';
      return -1; // Prep-phase boundary: cannot raid enemy camp before the wave starts!
    }
    if (!targets.length) {
      if (!options.fallbackSquad) {
        this.lastOrderReason = 'no_selection';
        return 0;
      }
      targets = this.units.filter(u => u.alive && u.camp === 1 && (wantsWall ? u.def.canClimbWall : !u.def.ranged));
    }

    const clickedEnemy = this.units.some(e => e.alive && e.camp === 2 && Math.hypot(e.x - wx, e.y - wy) < 1.25)
      || Boolean(cell && cell.alive && cell.camp === 2);

    const wallCapableCount = wantsWall ? targets.filter(u => u.def.canClimbWall).length : 0;
    const wallSlots = wantsWall ? this._findConnectedWallSlots(gx, gy, wallCapableCount) : null;
    let wallSlotIdx = 0;

    let ordered = 0;
    targets.forEach((u, idx) => {
      const spread = targets.length > 1;
      const ox = spread ? (idx % 3 - 1) * 0.45 : 0;
      const oy = spread ? (Math.floor(idx / 3) - 0.5) * 0.45 : 0;

      if (wantsWall && u.def.canClimbWall) {
        const slot = wallSlots[wallSlotIdx % wallSlots.length];
        wallSlotIdx++;
        const wgx = slot.x, wgy = slot.y;
        if (u.onWall) {
          const path = this.grid.findPath(u.x, u.y, wgx, wgy, 'wall');
          if (path) {
            u.orderX = wgx + 0.5;
            u.orderY = wgy + 0.5;
            u.orderWall = true;
            u.path = path;
            u.pathGridVersion = this.grid.version;
            u.rallyAggressive = false;
            u.forceMove = true;
            u.pendingClimb = null;
            ordered++;
          }
        } else {
          // If close to the wall on the fortress side, climb directly; otherwise pathfind to the wall base first!
          const distToWall = Math.hypot(u.x - (wgx + 0.5), u.y - (wgy + 0.5));
          if (distToWall <= 2.6 && u.x >= wgx) {
            u.onWall = true;
            u.orderX = wgx + 0.5;
            u.orderY = wgy + 0.5;
            u.orderWall = true;
            u.path = [{ x: wgx + 0.5, y: wgy + 0.5 }];
            u.pathGridVersion = this.grid.version;
            u.rallyAggressive = false;
            u.forceMove = true;
            u.pendingClimb = null;
            ordered++;
          } else {
            // Walk via open gate/ground to an adjacent inside tile beside the wall, then climb on arrival.
            const insideTile = this.grid.findNearestPassable(wgx + 1, wgy, 'ally_ground', 3, x => x > wgx)
              || this.grid.findNearestPassable(wgx, wgy, 'ally_ground', 3);
            const path = insideTile
              ? this.grid.findPath(u.x, u.y, insideTile.x + 0.5, insideTile.y + 0.5, 'ally_ground', { allowAdjacent: true })
              : null;
            if (path) {
              u.orderX = insideTile.x + 0.5;
              u.orderY = insideTile.y + 0.5;
              u.orderWall = false;
              u.path = path;
              u.pathGridVersion = this.grid.version;
              u.rallyAggressive = false;
              u.forceMove = true;
              u.pendingClimb = { x: wgx + 0.5, y: wgy + 0.5 };
              ordered++;
            }
          }
        }
      } else {
        let destX = Math.max(1, Math.min(this.grid.w - 1.5, wx + ox));
        let destY = Math.max(1, Math.min(this.grid.h - 1.5, wy + oy));
        // Never let multi-unit formation spread push a valid click onto a wall/building tile!
        if (spread && !this.grid.isAlliedGroundPassable(Math.floor(destX), Math.floor(destY))
          && this.grid.isAlliedGroundPassable(gx, gy)) {
          destX = Math.max(1, Math.min(this.grid.w - 1.5, wx));
          destY = Math.max(1, Math.min(this.grid.h - 1.5, wy));
        }
        // If descending from a wall top, step down onto the courtyard side first so closed gates still hold!
        let startX = u.x, startY = u.y;
        let descendStep = null;
        if (u.onWall) {
          const drop = this.grid.findNearestPassable(Math.floor(u.x) + 1, Math.floor(u.y), 'ally_ground', 2, x => x >= Math.floor(u.x));
          if (drop) {
            startX = drop.x + 0.5;
            startY = drop.y + 0.5;
            descendStep = { x: startX, y: startY };
          }
        }
        const path = this.grid.findPath(startX, startY, destX, destY, 'ally_ground', { allowAdjacent: true });
        if (path) {
          if (descendStep && (Math.floor(descendStep.x) !== Math.floor(path[0].x) || Math.floor(descendStep.y) !== Math.floor(path[0].y))) {
            path.unshift(descendStep);
          }
          u.onWall = false;
          u.pendingClimb = null;
          u.orderX = path[path.length - 1].x;
          u.orderY = path[path.length - 1].y;
          u.orderWall = false;
          u.path = path;
          u.pathGridVersion = this.grid.version;
          u.rallyAggressive = destX < BUILD_MIN_X;
          u.forceMove = !clickedEnemy;
          ordered++;
        }
      }
    });

    if (ordered > 0) {
      this.onEvent('order_move', { x: wx, y: wy, count: ordered, isWall: wantsWall });
    } else {
      const anyGateClosed = this.grid.structures.some(s => s.alive && s.def.isGate && !s.gateOpen);
      this.lastOrderReason = anyGateClosed ? 'gate_closed' : 'blocked';
    }
    return ordered;
  }

  // Quick sortie / retreat micro buttons for touch play.
  commandSortie() {
    this.lastOrderReason = '';
    if (this.phase !== 'wave') {
      this.lastOrderReason = 'prep_lock';
      return -1; // Cannot raid enemy camp during prep phase!
    }
    // Send selected melee operators (or all melee if none selected) through gates to attack enemy tents/mortars/frontline!
    const targetObj = this.units.find(u => u.alive && u.camp === 2 && (u.def.siegeRanged || u.def.herald))
      || this.grid.structures.find(s => s.alive && s.camp === 2)
      || this.units.find(u => u.alive && u.camp === 2);
    const tx = targetObj ? (targetObj.cx ?? targetObj.x) : 8;
    const ty = targetObj ? (targetObj.cy ?? targetObj.y) : GRID_H * 0.5;
    const selMelee = this.units.filter(u => u.alive && u.camp === 1 && !u.def.ranged && this.selectedUnitIds.has(u.uid));
    const pool = selMelee.length > 0
      ? selMelee
      : this.units.filter(u => u.alive && u.camp === 1 && !u.def.ranged);
    let moved = 0;
    for (const u of pool) {
      const path = this.grid.findPath(u.x, u.y, tx, ty, 'ally_ground', { allowAdjacent: true });
      if (path) {
        u.path = path;
        u.pathGridVersion = this.grid.version;
        u.orderX = path[path.length - 1].x;
        u.orderY = path[path.length - 1].y;
        u.orderWall = false;
        u.rallyAggressive = true;
        u.forceMove = false;
        u.pendingClimb = null;
        moved++;
      }
    }
    if (moved === 0) {
      const anyGateClosed = this.grid.structures.some(s => s.alive && s.def.isGate && !s.gateOpen);
      this.lastOrderReason = anyGateClosed ? 'gate_closed' : 'no_melee';
    }
    this.onEvent('sortie', { count: moved, x: tx, y: ty });
    return moved;
  }

  commandRetreat() {
    this.lastOrderReason = '';
    const selGround = this.units.filter(u => u.alive && u.camp === 1 && !u.onWall && this.selectedUnitIds.has(u.uid));
    const pool = selGround.length > 0
      ? selGround
      : this.units.filter(u => u.alive && u.camp === 1 && !u.onWall);
    let moved = 0;
    for (const u of pool) {
      const rawTx = Math.max(22.5, Math.min(28.5, u.homeX));
      const rawTy = Math.max(1.5, Math.min(this.grid.h - 1.5, u.homeY));
      const safe = this.grid.findNearestPassable(Math.floor(rawTx), Math.floor(rawTy), 'ally_ground', 6, x => x >= 22);
      const tx = safe ? safe.x + 0.5 : rawTx;
      const ty = safe ? safe.y + 0.5 : rawTy;
      const path = this.grid.findPath(u.x, u.y, tx, ty, 'ally_ground', { allowAdjacent: true });
      if (path) {
        u.path = path;
        u.pathGridVersion = this.grid.version;
        u.orderX = path[path.length - 1].x;
        u.orderY = path[path.length - 1].y;
        u.orderWall = false;
        u.rallyAggressive = false;
        u.forceMove = true; // Unconditionally disengage and walk back through the gate!
        u.pendingClimb = null;
        moved++;
      }
    }
    if (moved === 0) {
      const anyGateClosed = this.grid.structures.some(s => s.alive && s.def.isGate && !s.gateOpen);
      this.lastOrderReason = anyGateClosed ? 'gate_closed' : 'blocked';
    }
    this.onEvent('retreat', { count: moved });
    return moved;
  }

  // Player micro #2: Fire Arrow ignites connected Pitch oil pools!
  triggerFireArrow(wx = null, wy = null) {
    if (this.fireArrowCd > 0) return { ok: false, reason: `火箭冷却中 (${Math.ceil(this.fireArrowCd)}s)` };
    const archer = this.units.find(u => u.alive && u.camp === 1 && u.def.fireArrow);
    if (!archer) return { ok: false, reason: '需要弓手或新约能天使在场' };
    let targetPitch = null;
    if (wx !== null && wy !== null) {
      targetPitch = this.grid.structures.find(s => s.alive && s.def.trapKind === 'pitch' && Math.hypot(s.cx - wx, s.cy - wy) < 3.5);
    }
    if (!targetPitch) {
      // Pick the pitch tile with the most nearby enemies!
      let bestScore = -1;
      for (const s of this.grid.structures) {
        if (!s.alive || s.def.trapKind !== 'pitch') continue;
        let score = 0.1;
        for (const e of this.units) {
          if (e.alive && e.camp === 2 && Math.hypot(e.x - s.cx, e.y - s.cy) < 3.5) score += 1;
        }
        if (score > bestScore) { bestScore = score; targetPitch = s; }
      }
    }
    if (!targetPitch) return { ok: false, reason: '请先在墙前铺设【活性沥青】' };
    this.fireArrowCd = 20;
    archer.animTime = 0;
    archer.skillCount = (archer.skillCount || 0) + 1;
    archer.skillAnimDuration = 0.95;
    archer.skillAnimTimer = 0.95;
    archer.attackAnimDuration = 0.65;
    archer.attackAnimTimer = 0.65;
    const adx = targetPitch.cx - archer.x, ady = targetPitch.cy - archer.y;
    const adist = Math.max(0.01, Math.hypot(adx, ady));
    archer.attackDirX = adx / adist;
    archer.attackDirY = ady / adist;
    archer.facing = adx >= 0 ? 1 : -1;
    this.effects.push({
      kind: 'muzzle_glint', x: archer.x, y: archer.y, z: archer.onWall ? 2.1 : 1.0,
      angle: Math.atan2(ady, adx), r: 0.9, t: 0, duration: 0.3, color: 0xff7a22,
    });
    this.projectiles.push({
      kind: 'fire_arrow', camp: 1, color: 0xff6218,
      sx: archer.x, sy: archer.y, sz: archer.onWall ? 2.1 : 1.0,
      x: archer.x, y: archer.y, z: archer.onWall ? 2.1 : 1.0,
      vx: adx, vy: ady, vz: 2.0,
      tx: targetPitch.cx, ty: targetPitch.cy, tz: 0.15,
      t: 0, duration: 0.55, arc: 3.1,
      onHit: () => {
        const lit = this.grid.ignitePitchNear(targetPitch.cx, targetPitch.cy, 2.2, 11);
        this.effects.push({ kind: 'fire_burst', x: targetPitch.cx, y: targetPitch.cy, r: 2.9, t: 0, duration: 0.72, color: 0xff6b22 });
        this.onEvent('pitch_ignited', { lit, x: targetPitch.cx, y: targetPitch.cy });
      },
    });
    this.onEvent('fire_arrow', { x: targetPitch.cx, y: targetPitch.cy });
    return { ok: true };
  }

  // Player micro #3: Magic Tower long-CD strategic Arts (50s Cure / 80s Ice / 110s Fire).
  castMagic(magicId, wx = null, wy = null) {
    if (!this.hasMagicTower()) return { ok: false, reason: '请先建造【源石法术塔】' };
    const def = MAGICS[magicId];
    if (!def) return { ok: false, reason: '未知法术' };
    if (this.magicCds[magicId] > 0) return { ok: false, reason: `冷却中 (${Math.ceil(this.magicCds[magicId])}s)` };
    const artsLv = this.save.upgrades.artsLv || 0;
    const cdMult = Math.max(0.55, 1 - artsLv * 0.06);
    const powMult = 1 + artsLv * 0.12;
    this.magicCds[magicId] = Math.round(def.cd * cdMult);

    if (magicId === 'cure') {
      for (const u of this.units) {
        if (u.alive && u.camp === 1) {
          u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * def.healRatio * powMult));
          u.frozenTimer = 0;
        }
      }
      this.effects.push({ kind: 'heal', x: 22, y: GRID_H * 0.5, r: 10, t: 0, duration: 1.0, color: 0x56f0b0 });
    } else if (magicId === 'ice') {
      this.globalFreezeTimer = def.duration * powMult;
      for (const e of this.units) {
        if (e.alive && e.camp === 2) e.frozenTimer = Math.max(e.frozenTimer, def.duration * powMult);
      }
      this.effects.push({ kind: 'ice', x: 14, y: GRID_H * 0.5, r: 14, t: 0, duration: 1.2, color: 0x70e4ff });
    } else if (magicId === 'fire') {
      // Find densest enemy cluster if no target given.
      let tx = wx, ty = wy;
      if (tx === null || ty === null) {
        const enemies = this.units.filter(u => u.alive && u.camp === 2);
        if (enemies.length) {
          let best = enemies[0], bestN = -1;
          for (const e of enemies) {
            const n = enemies.filter(o => Math.hypot(o.x - e.x, o.y - e.y) < def.radius).length;
            if (n > bestN) { bestN = n; best = e; }
          }
          tx = best.x; ty = best.y;
        } else {
          tx = 16; ty = GRID_H * 0.5;
        }
      }
      const dmg = Math.round(def.damage * powMult);
      for (const e of this.units) {
        if (e.alive && e.camp === 2 && Math.hypot(e.x - tx, e.y - ty) <= def.radius) {
          this._damageUnit(e, dmg, 'arts', 0, true, true);
          e.burnTimer = Math.max(e.burnTimer, 2.8);
        }
      }
      this.grid.ignitePitchNear(tx, ty, def.radius + 1.5, 11);
      this.effects.push({ kind: 'fire_rain', x: tx, y: ty, r: def.radius, t: 0, duration: 1.35, color: 0xff5a22 });
      // Spawn dramatic falling skyfire meteors across the blast zone.
      for (let m = 0; m < 5; m++) {
        const ang = (m / 5) * Math.PI * 2 + 0.4;
        const dist = m === 0 ? 0.2 : def.radius * 0.52;
        const mx = tx + Math.cos(ang) * dist;
        const my = ty + Math.sin(ang) * dist;
        this.projectiles.push({
          kind: 'fireball', camp: 1, color: 0xff5518,
          sx: mx - 3.5, sy: my - 1.2, sz: 9.5 + m * 1.1,
          x: mx - 3.5, y: my - 1.2, z: 9.5 + m * 1.1,
          vx: 3.5, vy: 1.2, vz: -9.5,
          tx: mx, ty: my, tz: 0.15,
          t: 0, duration: 0.34 + m * 0.08, arc: 0.3,
          onHit: () => {
            this.effects.push({ kind: 'fire_burst', x: mx, y: my, r: 2.4, t: 0, duration: 0.65, color: 0xff5a22 });
          },
        });
      }
    }
    this.onEvent('magic', { magicId });
    return { ok: true };
  }

  // Commander Chen's active burst skill (赤霄·绝影).
  triggerHeroSkill() {
    const chen = this.units.find(u => u.alive && u.camp === 1 && u.type === 'chen');
    if (!chen) return { ok: false, reason: '赤刃明霄陈暂未在场' };
    if (this.heroSkillCd > 0) return { ok: false, reason: `绝影冷却中 (${Math.ceil(this.heroSkillCd)}s)` };
    const sk = chen.def.skill;
    this.heroSkillCd = sk.cd;
    chen.animTime = 0;
    chen.skillCount = (chen.skillCount || 0) + 1;
    chen.skillAnimDuration = 1.35;
    chen.skillAnimTimer = 1.35;
    chen.attackAnimDuration = 0.78;
    chen.attackAnimTimer = 0.78;
    chen.state = 'skill';
    chen.attackDirX = chen.facing;
    chen.attackDirY = 0;
    const auras = this.getAuras();
    const dmg = Math.round(chen.baseAttack * (1 + auras.meleeAtk) * sk.dmgMult);
    let hits = 0;
    for (const e of this.units) {
      if (e.alive && e.camp === 2 && Math.hypot(e.x - chen.x, e.y - chen.y) <= sk.radius) {
        this._damageUnit(e, dmg, 'physical', sk.armorPen, true, false, chen.x, chen.y);
        hits++;
      }
    }
    this.effects.push({ kind: 'slash_arc', x: chen.x, y: chen.y, angle: chen.facing >= 0 ? 0 : Math.PI, r: sk.radius, t: 0, duration: 0.55, color: 0xff3b52, style: 'flame_slash' });
    this.effects.push({ kind: 'slash', x: chen.x, y: chen.y, r: sk.radius, t: 0, duration: 0.6, color: 0xff4c5e });
    this.pushFloatText(chen.x, chen.y, 1.85, '赤霄·绝影!', 'skill');
    this.onEvent('hero_skill', { hits, x: chen.x, y: chen.y });
    return { ok: true, hits };
  }

  _damageUnit(target, rawDmg, damageType = 'physical', armorPen = 0, bypassArrowResist = false, isFire = false, srcX = null, srcY = null, quietFlash = false, meta = null) {
    if (!target.alive) return 0;
    // Physical dodge talent (e.g. Flametail 焰尾).
    if (damageType === 'physical' && target.camp === 1 && target.def.dodge > 0 && Math.random() < target.def.dodge) {
      this.pushFloatText(target.x, target.y, target.onWall ? 2.3 : 1.15, 'MISS', 'dodge');
      return 0;
    }
    let dmg = rawDmg;
    if (target.camp === 2 && target.frozenTimer > 0) dmg *= 1.25;
    if (isFire && target.def.fireVuln) dmg *= target.def.fireVuln;

    if (damageType === 'arts') {
      const res = Math.min(85, target.def.res || 0);
      dmg = Math.max(dmg * 0.1, dmg * (1 - res / 100));
    } else {
      const auras = target.camp === 1 ? this.getAuras() : null;
      let def = target.baseDefense;
      if (target.camp === 1) def = def * (1 + auras.unitDef);
      if (target.camp === 2) def += this._enemyAuraDef(target);
      const effDef = def * (1 - Math.min(1, armorPen));
      dmg = Math.max(dmg * 0.08, dmg - effDef);
      if (!bypassArrowResist && target.def.arrowResist && rawDmg > 0) {
        dmg *= (1 - target.def.arrowResist);
      }
    }
    const finalDmg = Math.max(1, Math.round(dmg));
    target.hp -= finalDmg;
    if (!quietFlash) {
      target.hitFlash = 0.16;
      target.hitRecoil = 0.14;
    } else {
      target.hitFlash = Math.max(target.hitFlash, 0.04);
    }
    if (srcX !== null && srcY !== null) {
      const dx = target.x - srcX, dy = target.y - srcY;
      const d = Math.max(0.01, Math.hypot(dx, dy));
      target.hitDirX = dx / d;
      target.hitDirY = dy / d;
    } else {
      target.hitDirX = target.camp === 2 ? -1 : 1;
      target.hitDirY = 0;
    }
    if (isFire) target.burnTimer = Math.max(target.burnTimer || 0, 0.9);
    // Thorns reflection (e.g. Hoshiguma 星熊 reflects physical damage to nearby enemies).
    if (damageType === 'physical' && target.camp === 1 && target.def.thorns > 0 && !meta?.isReflect) {
      const reflect = Math.max(8, Math.round(rawDmg * target.def.thorns));
      for (const e of this.units) {
        if (e.alive && e.camp === 2 && Math.hypot(e.x - target.x, e.y - target.y) <= 2.1) {
          this._damageUnit(e, reflect, 'physical', 0.2, true, false, target.x, target.y, true, { isReflect: true });
        }
      }
    }
    if (this.effects.length < 64) {
      this.effects.push({
        kind: 'hit_spark', x: target.x, y: target.y, z: target.onWall ? 2.05 : 0.78,
        r: isFire ? 0.85 : damageType === 'arts' ? 0.72 : 0.55,
        t: 0, duration: 0.24,
        color: isFire ? 0xff6a22 : damageType === 'arts' ? 0xb588ff : armorPen >= 0.5 ? 0x66e8ff : 0xffe49c,
      });
    }
    // Emit crisp combat damage popups (throttled for quiet burn/poison ticks).
    if (target.camp === 2 && (!quietFlash || finalDmg >= 24)) {
      const isCrit = Boolean(meta?.isCrit);
      const kind = isCrit ? 'crit' : isFire ? 'fire' : damageType === 'arts' ? 'arts' : 'phys';
      this.pushFloatText(target.x, target.y, 1.05, isCrit ? `${finalDmg}!` : `${finalDmg}`, kind);
    }
    if (target.hp <= 0) {
      this._killUnit(target, meta?.attacker || null);
    }
    return finalDmg;
  }

  _damageStructure(s, rawDmg) {
    if (!s.alive) return;
    const auras = s.camp === 1 ? this.getAuras() : { buildingDef: 0 };
    const reduction = s.camp === 1 ? Math.min(0.45, auras.buildingDef) : 0;
    const eff = Math.max(4, Math.round((rawDmg - (s.defense || 0) * 0.35) * (1 - reduction)));
    s.hp -= eff;
    s.hitFlash = 0.14;
    if (s.hp <= 0) {
      if (s.camp === 2 && s.def.bounty) {
        this.gold += s.def.bounty;
        this.totalEarned += s.def.bounty;
        this.effects.push({ kind: 'gold_burst', x: s.cx, y: s.cy, r: 2.2, t: 0, duration: 0.7, color: 0xffd166 });
        this.pushFloatText(s.cx, s.cy, 1.5, `+${s.def.bounty} LMD`, 'gold');
        this.onEvent('tent_destroyed', { bounty: s.def.bounty, name: s.def.name });
      } else {
        this.onEvent('structure_destroyed', { structure: s });
      }
      this.grid.remove(s);
      // Drop any ranged units standing on that destroyed wall.
      for (const u of this.units) {
        if (u.alive && u.onWall && !this.grid.isWallTop(Math.floor(u.x), Math.floor(u.y))) {
          u.onWall = false;
          u.path = null;
        }
      }
      if (s === this.keep) {
        this.phase = 'defeat';
        this.onEvent('defeat', {});
      }
    }
  }

  _killUnit(u, killer = null) {
    if (!u.alive) return;
    u.alive = false;
    u.dying = 0.9;
    u.state = 'die';
    u.animTime = 0;
    this.selectedUnitIds.delete(u.uid);
    if (u.camp === 2) {
      this.kills++;
      const bounty = Math.max(3, Math.round((u.def.bounty || 20) * this.level.goldrate));
      const killBonus = killer?.def?.killGold || 0;
      const totalGain = bounty + killBonus;
      this.gold += totalGain;
      this.totalEarned += totalGain;
      if (killBonus > 0) {
        this.pushFloatText(killer.x, killer.y, 1.35, `+${killBonus} LMD`, 'gold');
      } else if (u.def.boss || u.def.herald) {
        this.pushFloatText(u.x, u.y, 1.5, `+${totalGain} LMD`, 'gold');
      }
      // High-Energy Originium Slug explodes on death!
      if (u.def.explode) {
        const ex = u.def.explode;
        this.effects.push({ kind: 'explosion', x: u.x, y: u.y, r: ex.radius, t: 0, duration: 0.5, color: 0xff5a36 });
        for (const ally of this.units) {
          if (ally.alive && ally.camp === 1 && Math.hypot(ally.x - u.x, ally.y - u.y) <= ex.radius) {
            this._damageUnit(ally, ex.damage, 'arts', 0, true, true);
          }
        }
        for (const s of [...this.grid.structures]) {
          if (s.alive && s.camp === 1 && !s.def.isTrap && this.grid.distanceToStructure(u.x, u.y, s) <= ex.radius) {
            this._damageStructure(s, ex.damage * ex.wallMult);
          }
        }
      }
      this.onEvent('enemy_kill', { unit: u, bounty });
    }
  }

  _enemyAuraAtk(e) {
    let bonus = 0;
    for (const o of this.units) {
      if (o.alive && o.camp === 2 && o.def.aura && Math.hypot(o.x - e.x, o.y - e.y) <= o.def.aura.radius) {
        bonus = Math.max(bonus, o.def.aura.atkMult);
      }
    }
    return bonus;
  }

  _enemyAuraDef(e) {
    let bonus = 0;
    for (const o of this.units) {
      if (o.alive && o.camp === 2 && o.def.aura && Math.hypot(o.x - e.x, o.y - e.y) <= o.def.aura.radius) {
        bonus = Math.max(bonus, o.def.aura.defAdd);
      }
    }
    return bonus;
  }

  update(dt) {
    const step = Math.min(dt, 0.05);
    this.time += step;
    if (this.fireArrowCd > 0) this.fireArrowCd = Math.max(0, this.fireArrowCd - step);
    if (this.heroSkillCd > 0) this.heroSkillCd = Math.max(0, this.heroSkillCd - step);
    for (const k of Object.keys(this.magicCds)) {
      if (this.magicCds[k] > 0) this.magicCds[k] = Math.max(0, this.magicCds[k] - step);
    }
    if (this.globalFreezeTimer > 0) this.globalFreezeTimer = Math.max(0, this.globalFreezeTimer - step);

    // Update effects, floating numbers & projectiles even during prep.
    for (let i = this.effects.length - 1; i >= 0; i--) {
      this.effects[i].t += step;
      if (this.effects[i].t >= this.effects[i].duration) this.effects.splice(i, 1);
    }
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      this.floatTexts[i].t += step;
      if (this.floatTexts[i].t >= this.floatTexts[i].duration) this.floatTexts.splice(i, 1);
    }
    this._updateProjectiles(step);
    this._updateStructures(step);

    if (this.phase === 'wave') {
      this.waveTime += step;
      while (this.spawnQueue.length && this.spawnQueue[0].time <= this.waveTime) {
        const s = this.spawnQueue.shift();
        this.spawnEnemy(s.type, s.x, s.y, s.scale);
      }
    }

    const auras = this.getAuras();
    this._updateUnits(step, auras);

    // Check wave completion / victory.
    if (this.phase === 'wave' && this.spawnQueue.length === 0) {
      const remaining = this.units.some(u => u.alive && u.camp === 2);
      if (!remaining) {
        this.waveIndex++;
        if (this.waveIndex >= this.level.waves.length) {
          this.phase = 'victory';
          const firstClear = !this.save.clearedLevels.includes(this.level.id);
          if (firstClear) this.save.clearedLevels.push(this.level.id);
          this.save.unlockedLevel = Math.max(this.save.unlockedLevel, Math.min(CAMPAIGN_LEVELS.length, this.level.id + 1));
          const reward = Math.round(this.level.reward * (firstClear ? 1.5 : 0.75));
          this.save.metaGold += reward;
          saveProgress(this.save);
          this.onEvent('victory', { reward, firstClear });
        } else {
          this.phase = 'prep';
          // Wave clear bonus + revive fallen heroes cleanly between waves!
          const waveBonus = Math.round((85 + this.waveIndex * 25) * Math.max(0.45, this.level.goldrate));
          this.gold += waveBonus;
          for (const init of this.level.initialUnits) {
            if (!ALLIED_UNITS[init.id]?.hero) continue;
            const exists = this.units.find(u => u.alive && u.camp === 1 && u.type === init.id);
            if (!exists) {
              let rx = init.x, ry = init.y;
              const wantWall = Boolean(init.onWall && this.grid.isWallTop(Math.floor(rx), Math.floor(ry)));
              if (!wantWall && !this.grid.isAlliedGroundPassable(Math.floor(rx), Math.floor(ry))) {
                const safe = this.grid.findNearestPassable(Math.floor(rx), Math.floor(ry), 'ally_ground', 6, x => x >= BUILD_MIN_X);
                if (safe) { rx = safe.x + 0.5; ry = safe.y + 0.5; }
              }
              this.spawnAllied(init.id, rx, ry, wantWall);
            } else {
              exists.hp = Math.min(exists.maxHp, exists.hp + Math.round(exists.maxHp * 0.45));
            }
          }
          this.onEvent('wave_clear', { wave: this.waveIndex, bonus: waveBonus });
        }
      }
    }
  }

  _updateStructures(step) {
    const auras = this.getAuras();
    const rangedLvMult = 1 + (this.save.upgrades.rangedLv || 0) * 0.09;
    for (const s of [...this.grid.structures]) {
      if (!s.alive) continue;
      if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - step);
      if (s.fireRecoil > 0) s.fireRecoil = Math.max(0, s.fireRecoil - step);
      // Burning pitch roasts enemies passing over it.
      if (s.burning > 0) {
        s.burning = Math.max(0, s.burning - step);
        s.cooldown -= step;
        if (s.cooldown <= 0) {
          s.cooldown = 0.35;
          for (const e of this.units) {
            if (e.alive && e.camp === 2 && Math.hypot(e.x - s.cx, e.y - s.cy) <= 1.25) {
              this._damageUnit(e, 26, 'arts', 0, true, true, s.cx, s.cy, true);
              e.burnTimer = 0.75;
            }
          }
        }
        if (s.burning <= 0) this.grid.remove(s);
        continue;
      }
      // Pit trap triggers once on enemy step.
      if (s.def.trapKind === 'pit') {
        const victim = this.units.find(e => e.alive && e.camp === 2 && Math.hypot(e.x - s.cx, e.y - s.cy) < 0.75);
        if (victim) {
          for (const e of this.units) {
            if (e.alive && e.camp === 2 && Math.hypot(e.x - s.cx, e.y - s.cy) < 1.3) {
              this._damageUnit(e, 145, 'physical', 0.85, true, false);
            }
          }
          this.effects.push({ kind: 'pit', x: s.cx, y: s.cy, r: 1.2, t: 0, duration: 0.45, color: 0xd8bb90 });
          this.grid.remove(s);
        }
        continue;
      }
      // Defensive towers shoot enemies in range.
      if (s.def.isTower && this.phase === 'wave') {
        s.cooldown = Math.max(0, s.cooldown - step);
        if (s.cooldown <= 0) {
          let target = null, bestScore = -Infinity;
          for (const e of this.units) {
            if (!e.alive || e.camp !== 2) continue;
            const d = Math.hypot(e.x - s.cx, e.y - s.cy);
            if (d > s.def.range) continue;
            // Ballista/Artillery prioritize armored/siege units; Arrow tower prioritizes closest.
            const score = (s.def.armorPen > 0.5 ? e.baseDefense * 0.5 + (e.def.siegeWall ? 40 : 0) : 0) + e.x * 2 - d;
            if (score > bestScore) { bestScore = score; target = e; }
          }
          if (target) {
            s.cooldown = s.def.cd;
            s.aimAngle = Math.atan2(target.y - s.cy, target.x - s.cx);
            s.fireRecoil = 0.22;
            const atk = Math.round(s.def.attack * rangedLvMult * (1 + auras.rangeAtk));
            this.effects.push({
              kind: 'muzzle_glint', x: s.cx, y: s.cy, z: s.def.gw >= 3 ? 2.75 : 2.35,
              angle: s.aimAngle, r: s.def.splash ? 1.05 : 0.6, t: 0, duration: 0.22,
              color: s.def.splash ? 0xff9a38 : s.def.armorPen > 0.5 ? 0x66e6ff : 0xffe49c,
            });
            this.projectiles.push({
              kind: s.def.projectile, camp: 1,
              sx: s.cx, sy: s.cy, sz: s.def.gw >= 3 ? 2.6 : 2.2,
              x: s.cx, y: s.cy, z: 2.2,
              vx: target.x - s.cx, vy: target.y - s.cy, vz: 0.5,
              tx: target.x, ty: target.y, tz: 0.7,
              target, t: 0, duration: Math.max(0.18, Math.hypot(target.x - s.cx, target.y - s.cy) / (s.def.splash ? 14 : 24)),
              arc: s.def.splash ? 3.2 : 1.0,
              onHit: () => {
                if (s.def.splash) {
                  this.effects.push({ kind: 'fire_burst', x: target.x, y: target.y, r: s.def.splash, t: 0, duration: 0.52, color: 0xff8a30 });
                  for (const e of this.units) {
                    if (e.alive && e.camp === 2 && Math.hypot(e.x - target.x, e.y - target.y) <= s.def.splash) {
                      this._damageUnit(e, atk, 'physical', s.def.armorPen, s.def.bypassArrowResist, false, s.cx, s.cy);
                    }
                  }
                } else if (target.alive) {
                  this._damageUnit(target, atk, 'physical', s.def.armorPen, s.def.bypassArrowResist, false, s.cx, s.cy);
                }
              },
            });
            this.onEvent('tower_fire', { kind: s.def.projectile });
          }
        }
      }
    }
  }

  _updateProjectiles(step) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const prevX = p.x, prevY = p.y, prevZ = p.z;
      p.t += step;
      if (p.target?.alive && !p.lockPos) {
        p.tx = p.target.x;
        p.ty = p.target.y;
      }
      const f = Math.min(1, p.t / p.duration);
      p.x = p.sx + (p.tx - p.sx) * f;
      p.y = p.sy + (p.ty - p.sy) * f;
      p.z = p.sz + (p.tz - p.sz) * f + Math.sin(f * Math.PI) * p.arc;
      p.vx = (p.x - prevX) / Math.max(0.001, step);
      p.vy = (p.y - prevY) / Math.max(0.001, step);
      p.vz = (p.z - prevZ) / Math.max(0.001, step);
      if (f >= 1) {
        p.onHit?.();
        this.projectiles.splice(i, 1);
      }
    }
  }

  _updateUnits(step, auras) {
    for (let k = 0; k < this.units.length; k++) {
      const u0 = this.units[k];
      u0._prevX = u0.x;
      u0._prevY = u0.y;
    }
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      u.animTime += step;
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - step);
      if (u.hitRecoil > 0) u.hitRecoil = Math.max(0, u.hitRecoil - step);
      if (u.attackAnimTimer > 0) u.attackAnimTimer = Math.max(0, u.attackAnimTimer - step);
      if (u.skillAnimTimer > 0) u.skillAnimTimer = Math.max(0, u.skillAnimTimer - step);
      if (u.attackCd > 0) u.attackCd = Math.max(0, u.attackCd - step);
      if (u.frozenTimer > 0) u.frozenTimer = Math.max(0, u.frozenTimer - step);
      if (u.slowTimer > 0) u.slowTimer = Math.max(0, u.slowTimer - step);
      if (u.burnTimer > 0) u.burnTimer = Math.max(0, u.burnTimer - step);

      if (!u.alive) {
        u.dying -= step;
        if (u.dying <= 0) this.units.splice(i, 1);
        continue;
      }

      // Poison DoT on enemies (e.g. Blue Poison 蓝毒 neurotoxin).
      if (u.camp === 2 && u.poisonTimer > 0) {
        u.poisonTimer = Math.max(0, u.poisonTimer - step);
        u.poisonTick = (u.poisonTick || 0) - step;
        if (u.poisonTick <= 0) {
          u.poisonTick = 0.5;
          this._damageUnit(u, Math.round((u.poisonDps || 20) * 0.5), 'arts', 0, true, false, u.x, u.y, true);
          if (!u.alive) continue;
        }
      }

      // Self-regeneration & healing/slow auras (Shu, Saria, Nearl, Gummy, Specter, Cuora, Cardigan).
      if (u.camp === 1) {
        if (u.def.selfRegen > 0 && u.hp < u.maxHp) {
          u.hp = Math.min(u.maxHp, u.hp + u.def.selfRegen * step);
        }
        if (u.def.healAura) {
          for (const ally of this.units) {
            if (ally.alive && ally.camp === 1 && Math.hypot(ally.x - u.x, ally.y - u.y) <= u.def.healAura.radius) {
              ally.hp = Math.min(ally.maxHp, ally.hp + u.def.healAura.hps * step);
            }
          }
        }
        if (u.def.slowAura > 0) {
          for (const e of this.units) {
            if (e.alive && e.camp === 2 && Math.hypot(e.x - u.x, e.y - u.y) <= u.def.slowAura) {
              e.slowTimer = Math.max(e.slowTimer, 0.6);
            }
          }
        }
      }

      if (u.frozenTimer > 0) {
        u.state = 'idle';
        continue;
      }

      if (u.camp === 1) this._stepAlly(u, step, auras);
      else this._stepEnemy(u, step);
    }

    // Soft separation so crowds don't collapse onto identical coordinates.
    for (let i = 0; i < this.units.length; i++) {
      const a = this.units[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.units.length; j++) {
        const b = this.units[j];
        if (!b.alive || a.camp !== b.camp || a.onWall !== b.onWall) continue;
        const dx = a.x - b.x, dy = a.y - b.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.0001 && d2 < 0.32) {
          const d = Math.sqrt(d2);
          const push = (0.56 - d) * step * 1.4;
          const nx = (dx / d) * push, ny = (dy / d) * push;
          if (!a.onWall) {
            const ga = this.grid.cellAt(a.x, a.y);
            const gb = this.grid.cellAt(b.x, b.y);
            const inGate = Boolean((ga?.alive && ga.def.isGate) || (gb?.alive && gb.def.isGate));
            const effNy = inGate ? 0 : ny;
            if (this._canStand(a, a.x + nx, a.y + effNy)) { a.x += nx; a.y += effNy; }
            if (this._canStand(b, b.x - nx, b.y - effNy)) { b.x -= nx; b.y -= effNy; }
          }
        }
      }
    }

    // Measure actual ground travel speed (m/s) after pathing + crowd separation so Spine footstep cadence locks 1:1!
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive) {
        u.moveSpeed = 0;
        continue;
      }
      const dist = Math.hypot(u.x - (u._prevX ?? u.x), u.y - (u._prevY ?? u.y));
      const instSpeed = step > 1e-5 ? (dist / step) : 0;
      if (u.state === 'move') {
        u.moveSpeed = u.moveSpeed > 0 ? (u.moveSpeed * 0.25 + instSpeed * 0.75) : instSpeed;
        if (instSpeed < 0.04) {
          u._stuckMoveT = (u._stuckMoveT || 0) + step;
          if (u._stuckMoveT > 0.18) {
            u.state = 'idle';
            u.moveSpeed = 0;
          }
        } else {
          u._stuckMoveT = 0;
        }
      } else {
        u.moveSpeed = 0;
        u._stuckMoveT = 0;
      }
    }
  }

  _canStand(u, x, y) {
    const gx = Math.floor(x), gy = Math.floor(y);
    if (!this.grid.inBounds(gx, gy)) return false;
    const ok = u.camp === 1 ? this.grid.isAlliedGroundPassable(gx, gy) : this.grid.isEnemyGroundPassable(gx, gy);
    if (!ok) return false;
    const cell = this.grid.cells[this.grid.idx(gx, gy)];
    if (cell && cell.alive && cell.def.isGate) {
      // Keep ground units strictly within the 1.36m clear central roadway between North & South gate pylons!
      if (Math.abs(y - cell.cy) > 0.52) return false;
    }
    return true;
  }

  _followPath(u, speed, step) {
    if (!u.path?.length) return false;
    // Re-validate path if structures/gates changed since path was computed.
    const nextWp = u.path[0];
    const nextGx = Math.floor(nextWp.x), nextGy = Math.floor(nextWp.y);
    const curGx = Math.floor(u.x), curGy = Math.floor(u.y);
    const wpBlocked = (nextGx !== curGx || nextGy !== curGy)
      && (u.onWall ? !this.grid.isWallTop(nextGx, nextGy) : !this.grid.isAlliedGroundPassable(nextGx, nextGy));
    if (wpBlocked || u.pathGridVersion !== this.grid.version) {
      if (u.orderX !== null && u.orderY !== null) {
        const repath = this.grid.findPath(u.x, u.y, u.orderX, u.orderY, u.onWall ? 'wall' : 'ally_ground', { allowAdjacent: !u.onWall });
        if (repath) {
          u.path = repath;
          u.pathGridVersion = this.grid.version;
        } else {
          u.path = null;
          u.forceMove = false;
          u.pendingClimb = null;
          return false;
        }
      } else if (wpBlocked) {
        u.path = null;
        u.forceMove = false;
        return false;
      } else {
        u.pathGridVersion = this.grid.version;
      }
    }

    let remain = speed * step;
    let movedAny = false;
    while (remain > 1e-4 && u.path.length) {
      const wp = u.path[0];
      const dx = wp.x - u.x, dy = wp.y - u.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 0.05) {
        u.x = wp.x;
        u.y = wp.y;
        u.path.shift();
        continue;
      }
      if (Math.abs(dx) > 0.02) u.facing = dx > 0 ? 1 : -1;
      if (remain >= dist && u.path.length > 1) {
        u.x = wp.x;
        u.y = wp.y;
        remain -= dist;
        movedAny = true;
        u.path.shift();
        continue;
      }
      const move = Math.min(dist, remain);
      u.x += (dx / dist) * move;
      u.y += (dy / dist) * move;
      remain -= move;
      movedAny = true;
      if (dist - move <= 0.05) {
        u.path.shift();
      }
      break;
    }

    if (!u.path.length) {
      u.forceMove = false;
      if (u.pendingClimb && u.def.canClimbWall && this.grid.isWallTop(Math.floor(u.pendingClimb.x), Math.floor(u.pendingClimb.y))) {
        u.onWall = true;
        u.x = u.pendingClimb.x;
        u.y = u.pendingClimb.y;
        u.pendingClimb = null;
      }
      u.state = u.skillAnimTimer > 0 ? 'skill' : u.attackAnimTimer > 0 ? 'attack' : 'idle';
      return false;
    }
    if (movedAny) u.state = 'move';
    return movedAny;
  }

  _stepAlly(u, step, auras) {
    const speed = u.def.speed * (1 + auras.speed) * (u.slowTimer > 0 ? 0.55 : 1);
    const range = u.def.range * (u.onWall ? 1.25 : 1.0);
    const atkMult = (u.def.ranged ? 1 + auras.rangeAtk : 1 + auras.meleeAtk) * (u.onWall ? 1.20 : 1.0);

    // Explicit player move/retreat orders ALWAYS take priority so units cleanly cross gates!
    const hasPath = Boolean(u.path?.length);
    if (hasPath && u.forceMove) {
      this._followPath(u, speed, step);
      return;
    }

    let target = null, targetStruct = null, bestDist = Infinity;

    for (const e of this.units) {
      if (!e.alive || e.camp !== 2) continue;
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (d <= range && d < bestDist) { bestDist = d; target = e; }
    }
    if (!target && this.phase === 'wave') {
      for (const s of this.grid.structures) {
        if (!s.alive || s.camp !== 2) continue;
        const d = this.grid.distanceToStructure(u.x, u.y, s);
        if (d <= range + 0.3 && d < bestDist) { bestDist = d; targetStruct = s; }
      }
    }

    const pushingOutGate = u.rallyAggressive && u.x > 20.4 && (!target || target.x < 20.6);
    if (hasPath && (!target || u.onWall || bestDist > 1.8 || pushingOutGate)) {
      this._followPath(u, speed, step);
      return;
    }

    if (target || targetStruct) {
      const tx = target ? target.x : targetStruct.cx;
      const ty = target ? target.y : targetStruct.cy;
      const adx = tx - u.x, ady = ty - u.y;
      const adist = Math.max(0.01, Math.hypot(adx, ady));
      if (Math.abs(adx) > 0.05) u.facing = adx > 0 ? 1 : -1;
      if (u.attackCd <= 0) {
        u.attackCd = u.def.cd;
        u.attackCount = (u.attackCount || 0) + 1;
        // Reset animTime so the full baked PRTS Spine Attack animation plays cleanly from frame 0!
        u.animTime = 0;
        u.attackAnimDuration = Math.min(u.def.cd * 0.94, 0.85);
        u.attackAnimTimer = u.attackAnimDuration;
        u.attackDirX = adx / adist;
        u.attackDirY = ady / adist;
        const atkAngle = Math.atan2(ady, adx);
        const vfxStyle = u.def.vfxStyle || (u.def.ranged ? 'bow' : 'slash');
        const accent = u.def.accentColor || 0xffe49c;
        const isFireAtk = Boolean(u.def.fireAttack);
        const talent = u.def.talent || null;
        const proc = Boolean(talent?.everyN && (u.attackCount % talent.everyN === 0));

        let dmg = Math.round(u.baseAttack * atkMult);
        let effArmorPen = u.def.armorPen || 0;
        let effDmgType = u.def.damageType || 'physical';
        let isCrit = false;

        if (target && u.def.antiSiegeMult && (target.def.siegeRanged || target.def.siegeWall || target.def.herald)) {
          dmg = Math.round(dmg * u.def.antiSiegeMult);
        }
        if (target && u.def.heavyMult > 1 && (target.baseDefense >= 40 || target.def.boss || target.def.siegeWall)) {
          dmg = Math.round(dmg * u.def.heavyMult);
          isCrit = true;
        }
        if (target && u.def.executeThreshold > 0 && target.hp / target.maxHp <= u.def.executeThreshold) {
          dmg = Math.round(dmg * u.def.executeMult);
          isCrit = true;
        }

        const passiveSkillBeat = !proc && Boolean(
          u.def.linePierce
          || u.def.healAura
          || u.def.slow
          || u.def.splash
          || u.def.heavyMult > 1
          || u.def.multiTargets > 1
        ) && (u.attackCount % 3 === 0);
        if (proc || passiveSkillBeat) {
          u.skillCount = (u.skillCount || 0) + 1;
          u.skillAnimDuration = Math.min(Math.max(u.def.cd * 0.95, 0.95), 1.45);
          u.skillAnimTimer = u.skillAnimDuration;
        }
        if (proc) {
          if (talent.callout) this.pushFloatText(u.x, u.y, u.onWall ? 2.65 : 1.55, talent.callout, 'skill');
          if (talent.dmgMult) dmg = Math.round(dmg * talent.dmgMult);
          if (typeof talent.armorPen === 'number') effArmorPen = Math.max(effArmorPen, talent.armorPen);
          if (talent.kind === 'crit_burst' || talent.kind === 'pierce_shot') isCrit = true;
          if (talent.bonusGold) {
            this.gold += talent.bonusGold;
            this.totalEarned += talent.bonusGold;
            this.pushFloatText(u.x, u.y, 1.35, `+${talent.bonusGold} LMD`, 'gold');
          }
          if (talent.healRatio) {
            const healAmt = Math.round(u.maxHp * talent.healRatio);
            u.hp = Math.min(u.maxHp, u.hp + healAmt);
            this.pushFloatText(u.x, u.y, 1.3, `+${healAmt}`, 'heal');
          }
        }

        const applyExtraEffects = (enemy) => {
          if (!enemy?.alive) return;
          if (u.def.slowDur > 0) enemy.slowTimer = Math.max(enemy.slowTimer, u.def.slowDur);
          if (u.def.poisonDps > 0) {
            enemy.poisonDps = Math.max(enemy.poisonDps || 0, u.def.poisonDps);
            enemy.poisonTimer = Math.max(enemy.poisonTimer || 0, u.def.poisonDur || 3.0);
          }
        };

        if (u.def.ranged) {
          const muzZ = u.onWall ? 2.08 : 1.02;
          if (effDmgType === 'arts') {
            this.effects.push({
              kind: 'cast_circle', x: u.x, y: u.y, z: u.onWall ? 1.48 : 0.12,
              r: proc ? 1.35 : 0.92, t: 0, duration: 0.44, color: accent,
            });
          } else {
            this.effects.push({
              kind: 'muzzle_glint', x: u.x + u.attackDirX * 0.45, y: u.y + u.attackDirY * 0.45, z: muzZ,
              angle: atkAngle, r: proc ? 0.98 : vfxStyle === 'heavy_bolt' || vfxStyle === 'explosive_bolt' ? 0.72 : 0.52,
              t: 0, duration: 0.22, color: accent,
            });
          }

          // Ifrit straight-line penetrating flame blast!
          if (u.def.linePierce && target) {
            const lx = u.attackDirX, ly = u.attackDirY;
            for (let stepIdx = 1; stepIdx <= 4; stepIdx++) {
              const bx = u.x + lx * (stepIdx * 1.9);
              const by = u.y + ly * (stepIdx * 1.9);
              this.effects.push({ kind: 'fire_burst', x: bx, y: by, r: 1.5, t: 0, duration: 0.42, color: accent });
            }
            for (const e of this.units) {
              if (!e.alive || e.camp !== 2) continue;
              const rx = e.x - u.x, ry = e.y - u.y;
              const proj = rx * lx + ry * ly;
              const perp = Math.abs(rx * ly - ry * lx);
              if (proj > 0 && proj <= range + 0.8 && perp <= 1.35) {
                this._damageUnit(e, dmg, 'arts', 0, true, true, u.x, u.y, false, { attacker: u, isCrit });
                applyExtraEffects(e);
              }
            }
          } else {
            // Multi-target shots (Archetto, Blue Poison, Gitano, Amiya Spirit Burst, Vermeil, Exusiai Overdrive)
            const targetCount = (proc && talent.kind === 'multi_shot') ? (talent.targets || 2) : (u.def.multiTargets || 1);
            const shotTargets = [];
            if (target) {
              shotTargets.push(target);
              if (targetCount > 1) {
                const extras = this.units
                  .filter(e => e.alive && e.camp === 2 && e !== target && Math.hypot(e.x - u.x, e.y - u.y) <= range + 0.5)
                  .sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))
                  .slice(0, targetCount - 1);
                shotTargets.push(...extras);
              }
            }
            const targetsToFire = shotTargets.length ? shotTargets : [null];
            const projKind = isFireAtk && effDmgType === 'arts' ? 'fireball'
              : (vfxStyle === 'explosive_bolt' || (proc && talent.kind === 'aoe_blast')) ? 'fire_arrow'
                : (proc && talent.kind === 'pierce_shot') ? 'bolt'
                  : u.def.projectile || 'arrow';
            const splashR = (proc && (talent.kind === 'volcano' || talent.kind === 'aoe_blast'))
              ? talent.radius
              : (u.def.splash || (vfxStyle === 'explosive_bolt' ? 1.6 : 0));

            for (const st of targetsToFire) {
              const stx = st ? st.x : tx;
              const sty = st ? st.y : ty;
              const proj = {
                kind: projKind, camp: 1, color: accent, vfxStyle,
                sx: u.x, sy: u.y, sz: muzZ,
                x: u.x, y: u.y, z: muzZ,
                vx: stx - u.x, vy: sty - u.y, vz: 0.4,
                tx: stx, ty: sty, tz: 0.72, target: st, t: 0,
                duration: Math.max(0.14, Math.hypot(stx - u.x, sty - u.y) / (projKind === 'bullet' ? 28 : 22)),
                arc: effDmgType === 'arts' ? 0.55 : projKind === 'bullet' ? 0.18 : 0.85,
              };
              proj.onHit = () => {
                const hx = proj.tx;
                const hy = proj.ty;
                if (!st && targetStruct?.alive) {
                  this._damageStructure(targetStruct, dmg);
                } else if (splashR > 0) {
                  this.effects.push({
                    kind: (isFireAtk || talent?.kind === 'volcano' || talent?.kind === 'aoe_blast') ? 'fire_burst' : 'arts_ring',
                    x: hx, y: hy, r: splashR, t: 0, duration: 0.48, color: accent,
                  });
                  for (const e of this.units) {
                    if (e.alive && e.camp === 2 && Math.hypot(e.x - hx, e.y - hy) <= splashR) {
                      this._damageUnit(e, dmg, effDmgType, effArmorPen, u.def.bypassArrowResist || effArmorPen >= 0.6, isFireAtk || talent?.kind === 'volcano', u.x, u.y, false, { attacker: u, isCrit });
                      applyExtraEffects(e);
                    }
                  }
                } else if (st?.alive) {
                  this._damageUnit(st, dmg, effDmgType, effArmorPen, u.def.bypassArrowResist || effArmorPen >= 0.6, isFireAtk, u.x, u.y, false, { attacker: u, isCrit });
                  applyExtraEffects(st);
                  if (effDmgType === 'arts') {
                    this.effects.push({ kind: isFireAtk ? 'fire_burst' : 'arts_ring', x: hx, y: hy, r: 1.05, t: 0, duration: 0.36, color: accent });
                  }
                }
              };
              this.projectiles.push(proj);
            }
          }
        } else {
          // Melee signature auto-skills (Truesilver Slash, Twilight, Sword Rain, Aerial Hammer, Arc Lightning, etc.)
          const isProcAoe = proc && ['truesilver', 'twilight', 'sword_rain', 'war_cry', 'aoe_slash', 'arc_lightning'].includes(talent.kind);
          const meleeSplashR = isProcAoe ? (talent.radius || 2.8) : (u.def.splash || 0);
          if (isProcAoe) {
            const isArtsProc = talent.kind === 'twilight' || talent.kind === 'sword_rain' || talent.kind === 'arc_lightning';
            const procDmgType = isArtsProc ? 'arts' : effDmgType;
            const procFire = isFireAtk || talent.kind === 'twilight';
            this.effects.push({
              kind: procFire ? 'fire_burst' : talent.kind === 'sword_rain' || talent.kind === 'arc_lightning' ? 'arts_ring' : 'slash_arc',
              x: u.x + u.attackDirX * 0.6, y: u.y + u.attackDirY * 0.6, z: 0.85,
              angle: atkAngle, r: meleeSplashR, t: 0, duration: 0.52, color: accent, style: vfxStyle,
            });
            this.effects.push({ kind: 'slash', x: u.x, y: u.y, r: meleeSplashR, t: 0, duration: 0.48, color: accent });
            for (const e of this.units) {
              if (e.alive && e.camp === 2 && Math.hypot(e.x - u.x, e.y - u.y) <= meleeSplashR) {
                this._damageUnit(e, dmg, procDmgType, effArmorPen, true, procFire, u.x, u.y, false, { attacker: u, isCrit: true });
                if (talent.freezeDur) e.frozenTimer = Math.max(e.frozenTimer, talent.freezeDur);
                if (talent.kind === 'arc_lightning') e.slowTimer = Math.max(e.slowTimer, 2.2);
                applyExtraEffects(e);
              }
            }
            if (targetStruct?.alive) this._damageStructure(targetStruct, dmg * 1.4);
          } else {
            // Standard class-specific melee strike VFX choreography + multi-target / cleave passives!
            if (vfxStyle === 'spear') {
              this.effects.push({
                kind: 'lance_thrust', x: u.x + u.attackDirX * 0.45, y: u.y + u.attackDirY * 0.45, z: 0.82,
                angle: atkAngle, r: proc ? 1.9 : 1.45, t: 0, duration: 0.26, color: accent,
              });
            } else if (vfxStyle === 'shield') {
              this.effects.push({
                kind: 'shield_bash', x: tx, y: ty, z: 0.65,
                angle: atkAngle, r: 1.15, t: 0, duration: 0.3, color: accent,
              });
            } else {
              this.effects.push({
                kind: 'slash_arc', x: u.x + u.attackDirX * 0.55, y: u.y + u.attackDirY * 0.55, z: 0.85,
                angle: atkAngle, r: u.stars >= 6 ? 1.75 : 1.35, t: 0, duration: 0.32, color: accent, style: vfxStyle,
              });
            }
            if (targetStruct?.alive) {
              this._damageStructure(targetStruct, dmg * 1.4);
            } else if (meleeSplashR > 0 && target) {
              for (const e of this.units) {
                if (e.alive && e.camp === 2 && Math.hypot(e.x - target.x, e.y - target.y) <= meleeSplashR) {
                  this._damageUnit(e, dmg, effDmgType, effArmorPen, true, isFireAtk, u.x, u.y, false, { attacker: u, isCrit });
                  applyExtraEffects(e);
                }
              }
            } else if (target?.alive) {
              const targets = [target];
              if (u.def.multiTargets > 1) {
                const extra = this.units.find(e => e.alive && e.camp === 2 && e !== target && Math.hypot(e.x - u.x, e.y - u.y) <= range + 0.5);
                if (extra) targets.push(extra);
              }
              for (const tEnemy of targets) {
                this._damageUnit(tEnemy, dmg, effDmgType, effArmorPen, true, isFireAtk, u.x, u.y, false, { attacker: u, isCrit });
                applyExtraEffects(tEnemy);
              }
            }
          }
        }
        this.onEvent('ally_attack', { ranged: u.def.ranged, arts: effDmgType === 'arts', style: vfxStyle, proc });
      }
      u.state = u.skillAnimTimer > 0 ? 'skill' : u.attackAnimTimer > 0 ? 'attack' : 'idle';
      return;
    }

    // Auto-engage guard range for ground melee units (never walk through closed walls,
    // and defensive garrison units inside the fortress do not wander back outside uncommanded).
    if (!u.def.ranged && !u.onWall) {
      const guard = u.rallyAggressive ? 14 : 4.2;
      const holdingInside = !u.rallyAggressive && u.x >= 21.5;
      let chase = null, chaseD = guard;
      for (const e of this.units) {
        if (!e.alive || e.camp !== 2) continue;
        if (holdingInside && e.x < 20.6) continue;
        const d = Math.hypot(e.x - u.x, e.y - u.y);
        if (d < chaseD) { chaseD = d; chase = e; }
      }
      if (!chase && u.rallyAggressive && this.phase === 'wave') {
        for (const s of this.grid.structures) {
          if (s.alive && s.camp === 2) { chase = { x: s.cx, y: s.cy }; break; }
        }
      }
      if (chase) {
        const dx = chase.x - u.x, dy = chase.y - u.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.2) {
          const curCell = this.grid.cellAt(u.x, u.y);
          const crossingWallLine = Boolean(curCell?.alive && curCell.def.isGate)
            || ((u.x - 21.5) * (chase.x - 21.5) < 0);
          if (!crossingWallLine) {
            const nx = u.x + (dx / dist) * speed * step;
            const ny = u.y + (dy / dist) * speed * step;
            if (this._canStand(u, nx, ny)) {
              u.x = nx; u.y = ny;
              u.facing = dx > 0 ? 1 : -1;
              u.state = 'move';
              return;
            }
          }
          // Route orthogonally through the gate centerline!
          const p = this.grid.findPath(u.x, u.y, chase.x, chase.y, 'ally_ground', { allowAdjacent: true });
          if (p) {
            u.path = p;
            u.pathGridVersion = this.grid.version;
            this._followPath(u, speed, step);
            return;
          }
        }
      }
    }
    u.state = u.skillAnimTimer > 0 ? 'skill' : u.attackAnimTimer > 0 ? 'attack' : 'idle';
  }

  _stepEnemy(u, step) {
    const trap = this.grid.trapAt(u.x, u.y);
    const onPitch = Boolean(trap && trap.alive && trap.def.trapKind === 'pitch');
    const speed = u.def.speed * (onPitch ? 0.55 : 1) * (u.slowTimer > 0 ? 0.6 : 1);
    const atkMult = 1 + this._enemyAuraAtk(u);

    // Boss special cooldowns.
    if (u.def.bossSkill) {
      u.bossSkillCd -= step;
      if (u.bossSkillCd <= 0) {
        u.bossSkillCd = u.def.bossSkill.cd;
        if (u.def.bossSkill.kind === 'frost') {
          u.skillCount = (u.skillCount || 0) + 1;
          u.skillAnimDuration = 1.6;
          u.skillAnimTimer = 1.6;
          this.effects.push({ kind: 'ice', x: u.x, y: u.y, r: u.def.bossSkill.radius, t: 0, duration: 0.9, color: 0x80e8ff });
          for (const a of this.units) {
            if (a.alive && a.camp === 1 && Math.hypot(a.x - u.x, a.y - u.y) <= u.def.bossSkill.radius) {
              a.frozenTimer = Math.max(a.frozenTimer, 2.2);
              this._damageUnit(a, 55, 'arts', 0, true);
            }
          }
        } else if (u.def.bossSkill.kind === 'flame') {
          u.skillCount = (u.skillCount || 0) + 1;
          u.skillAnimDuration = 1.6;
          u.skillAnimTimer = 1.6;
          this.effects.push({ kind: 'fire_rain', x: u.x + 2, y: u.y, r: u.def.bossSkill.radius, t: 0, duration: 0.9, color: 0xff4c22 });
          for (const a of this.units) {
            if (a.alive && a.camp === 1 && Math.hypot(a.x - (u.x + 2), a.y - u.y) <= u.def.bossSkill.radius) {
              this._damageUnit(a, 95, 'arts', 0, true);
            }
          }
          for (const s of [...this.grid.structures]) {
            if (s.alive && s.camp === 1 && !s.def.isTrap && this.grid.distanceToStructure(u.x + 2, u.y, s) <= u.def.bossSkill.radius) {
              this._damageStructure(s, 140);
            }
          }
        } else if (u.def.bossSkill.kind === 'dash') {
          const nx = Math.min(this.grid.w - 2, u.x + 2.4);
          if (this._canStand(u, nx, u.y)) {
            u.x = nx;
            this.effects.push({ kind: 'slash', x: u.x, y: u.y, r: 1.4, t: 0, duration: 0.35, color: 0xff5a36 });
          }
        }
      }
    }

    // Target acquisition:
    // - siegeWall (粉碎攻坚手): prioritizes closest player wall/gate/keep!
    // - siegeRanged (迫击炮兵): bombards walls/towers/keep from long range!
    // - regular melee/ranged: fights blocking allies or blocking structures!
    let targetUnit = null, targetStruct = null;
    if (!u.def.siegeWall && !u.def.siegeRanged) {
      let bestD = u.def.range;
      for (const a of this.units) {
        if (!a.alive || a.camp !== 1) continue;
        if (a.onWall && !u.def.ranged) continue; // Ground melee cannot hit wall-top ranged!
        const d = Math.hypot(a.x - u.x, a.y - u.y);
        if (d <= bestD) { bestD = d; targetUnit = a; }
      }
    }
    if (!targetUnit) {
      let bestS = u.def.range + 0.35;
      for (const s of this.grid.structures) {
        if (!s.alive || s.camp !== 1 || s.def.isTrap) continue;
        const d = this.grid.distanceToStructure(u.x, u.y, s);
        if (d <= bestS) { bestS = d; targetStruct = s; }
      }
    }

    if (targetUnit || targetStruct) {
      const tx = targetUnit ? targetUnit.x : targetStruct.cx;
      const ty = targetUnit ? targetUnit.y : targetStruct.cy;
      const adx = tx - u.x, ady = ty - u.y;
      const adist = Math.max(0.01, Math.hypot(adx, ady));
      u.facing = adx >= 0 ? 1 : -1;
      if (u.attackCd <= 0) {
        u.attackCd = u.def.cd;
        u.attackCount = (u.attackCount || 0) + 1;
        u.animTime = 0;
        u.attackAnimDuration = Math.min(u.def.cd * 0.92, 0.82);
        u.attackAnimTimer = u.attackAnimDuration;
        u.attackDirX = adx / adist;
        u.attackDirY = ady / adist;
        const dmg = Math.round(u.baseAttack * atkMult);
        if (u.def.ranged) {
          this.projectiles.push({
            kind: u.def.projectile || 'enemy_arrow', camp: 2,
            sx: u.x, sy: u.y, sz: 1.0, x: u.x, y: u.y, z: 1.0,
            vx: adx, vy: ady, vz: 0.5,
            tx, ty, tz: targetUnit?.onWall ? 1.8 : 0.7,
            target: targetUnit, lockPos: Boolean(u.def.splash),
            t: 0, duration: Math.max(0.22, Math.hypot(tx - u.x, ty - u.y) / (u.def.splash ? 11 : 18)),
            arc: u.def.splash ? 3.5 : 1.1,
            onHit: () => {
              if (u.def.splash) {
                this.effects.push({ kind: 'fire_burst', x: tx, y: ty, r: u.def.splash, t: 0, duration: 0.55, color: 0xff6230 });
                for (const a of this.units) {
                  if (a.alive && a.camp === 1 && Math.hypot(a.x - tx, a.y - ty) <= u.def.splash) {
                    const cover = a.onWall ? 0.55 : 1;
                    this._damageUnit(a, dmg * cover, u.def.damageType || 'physical', u.def.armorPen || 0, true, u.def.projectile === 'fireball', tx, ty);
                  }
                }
                for (const s of [...this.grid.structures]) {
                  if (s.alive && s.camp === 1 && !s.def.isTrap && this.grid.distanceToStructure(tx, ty, s) <= u.def.splash) {
                    this._damageStructure(s, dmg * (u.def.wallDmgMult || 1));
                  }
                }
              } else if (targetStruct?.alive) {
                this._damageStructure(targetStruct, dmg * (u.def.wallDmgMult || 1));
              } else if (targetUnit?.alive) {
                const cover = targetUnit.onWall ? 0.5 : 1;
                this._damageUnit(targetUnit, dmg * cover, u.def.damageType || 'physical', u.def.armorPen || 0, true, false, u.x, u.y);
              }
            },
          });
        } else {
          this.effects.push({
            kind: 'slash_arc', x: u.x + u.attackDirX * 0.45, y: u.y + u.attackDirY * 0.45, z: 0.78,
            angle: Math.atan2(ady, adx), r: u.def.boss ? 1.85 : 1.05, t: 0, duration: 0.28, color: 0xff5a4a,
          });
          if (targetStruct?.alive) {
            this._damageStructure(targetStruct, dmg * (u.def.wallDmgMult || 1));
            if (u.def.explode) this._killUnit(u);
          } else if (targetUnit?.alive) {
            this._damageUnit(targetUnit, dmg, u.def.damageType || 'physical', u.def.armorPen || 0, true, false, u.x, u.y);
            if (u.def.explode) this._killUnit(u);
          }
        }
      }
      u.state = u.skillAnimTimer > 0 ? 'skill' : u.attackAnimTimer > 0 ? 'attack' : 'idle';
      return;
    }

    // Advance toward Keep (or nearest blocking wall/gate/ally).
    const goalX = this.keep?.cx ?? 31;
    const goalY = this.keep?.cy ?? GRID_H * 0.5;
    // Engage nearby exposed ground ally if within 3.5 tiles (unless dedicated wall-smasher).
    let moveX = goalX, moveY = goalY;
    if (!u.def.siegeWall && !u.def.siegeRanged) {
      let bestAllyD = 3.5;
      for (const a of this.units) {
        if (a.alive && a.camp === 1 && !a.onWall) {
          const d = Math.hypot(a.x - u.x, a.y - u.y);
          if (d < bestAllyD) { bestAllyD = d; moveX = a.x; moveY = a.y; }
        }
      }
    }
    const dx = moveX - u.x, dy = moveY - u.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.05) {
      const mx = (dx / dist) * speed * step;
      const my = (dy / dist) * speed * step;
      const nx = u.x + mx, ny = u.y + my;
      if (this._canStand(u, nx, ny)) {
        u.x = nx; u.y = ny;
        u.facing = mx >= 0 ? 1 : -1;
        u.state = 'move';
      } else {
        // Blocked by a wall/gate/building: try sliding along Y toward gate/keep or attack the blocker!
        const blocker = this.grid.cellAt(nx, ny);
        if (blocker && blocker.alive && blocker.camp === 1) {
          if (u.attackCd <= 0) {
            u.attackCd = u.def.cd;
            u.attackCount = (u.attackCount || 0) + 1;
            u.animTime = 0;
            u.attackAnimDuration = Math.min(u.def.cd * 0.9, 0.72);
            u.attackAnimTimer = u.attackAnimDuration;
            u.attackDirX = u.facing;
            u.attackDirY = 0;
            this.effects.push({
              kind: 'slash_arc', x: u.x + u.facing * 0.45, y: u.y, z: 0.75,
              angle: u.facing >= 0 ? 0 : Math.PI, r: 1.0, t: 0, duration: 0.24, color: 0xff6644,
            });
            this._damageStructure(blocker, Math.round(u.baseAttack * atkMult * (u.def.wallDmgMult || 1)));
            if (u.def.explode) this._killUnit(u);
          }
          u.state = u.attackAnimTimer > 0 ? 'attack' : 'idle';
        } else if (this._canStand(u, u.x, ny)) {
          u.y = ny; u.state = 'move';
        } else {
          u.state = 'idle';
        }
      }
    }
  }
}
