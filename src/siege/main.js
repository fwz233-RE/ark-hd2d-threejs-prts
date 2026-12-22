import {
  ALLIED_UNITS, BIOMES, CAMPAIGN_LEVELS, KEEP_LEVELS, MAGICS, META_UPGRADES, OPERATOR_ROSTER, STAR_TIERS, STRUCTURES,
} from './data.js';
import { SiegeAudio } from './audio.js';
import { SiegeRenderer } from './SiegeRenderer.js';
import { loadProgress, saveProgress, SiegeSimulation, upgradeCost } from './simulation.js';

const canvasRoot = document.getElementById('siege-canvas-root');
const uiRoot = document.getElementById('siege-ui');

const audio = new SiegeAudio();
const save = loadProgress();
let sim = null;
const view = new SiegeRenderer(canvasRoot);

// UI state
let activeTab = 'troop'; // 'troop' | 'fort' | 'tower'
let selectedTool = null; // structure id or 'demolish' or null (command/rally)
let selectedStarTier = null; // null (random all stars) | 3 | 4 | 5 | 6
let boxSelectMode = false; // 1-tap marquee drag-select toggle (touch & mouse)
let multiSelectMode = false; // additive tap-to-toggle operator selection
let speedMult = 1;
let paused = false;
let modal = 'campaign'; // null | 'campaign' | 'armory' | 'result'
let resultInfo = null;
let briefingQueue = [];
let toastTimer = null;
let lastUiDigest = '';
let operationSeq = 0;
let loadingOperation = false;
let uiPointerDown = false;
let pendingUiRefresh = false;

const keys = new Set();

async function startOperation(levelIndex, showBriefing = true) {
  const seq = ++operationSeq;
  loadingOperation = true;
  const level = CAMPAIGN_LEVELS[levelIndex];
  showToast(`正在部署作战 ${level.code} ${level.name}…`);
  sim = new SiegeSimulation(levelIndex, save, (event, data) => {
    audio.play(event, data);
    if (event === 'tent_destroyed') showToast(`摧毁${data.name}！缴获 +${data.bounty} 龙门币！`);
    else if (event === 'pitch_ignited') showToast(`活性沥青燃起！引燃 ${data.lit} 格油池！`);
    else if (event === 'wave_clear') showToast(`第 ${data.wave} 波守卫成功！补给 +${data.bonus} 龙门币`);
    else if (event === 'victory') {
      resultInfo = { win: true, reward: data.reward, firstClear: data.firstClear };
      modal = 'result';
      renderUI(true);
    } else if (event === 'defeat') {
      resultInfo = { win: false };
      modal = 'result';
      renderUI(true);
    }
  });
  view.setBiome(level.biome);
  view.panX = 20.5;
  view.panZ = 9.0;
  view.zoom = 1.0;
  selectedTool = null;
  boxSelectMode = false;
  multiSelectMode = false;
  view.setSelectionBox(null);
  view.setGhost(null, null, null, false);
  paused = false;
  modal = null;
  briefingQueue = showBriefing ? [...level.briefing] : [];
  if (briefingQueue.length) sim.activeDialog = briefingQueue.shift();

  // Preload all sprites currently deployed on stage + chapter enemies; remaining
  // roster operators stream on demand when recruited or previewed.
  try {
    const { ENEMY_UNITS } = await import('./data.js');
    const spriteIds = [
      ...sim.units.map(u => u.spriteId),
      ...Object.values(ALLIED_UNITS).map(u => u.spriteId),
      ...level.waves.flatMap(w => w.groups.map(g => ENEMY_UNITS[g.type]?.spriteId)).filter(Boolean),
    ];
    view.spriteBank.pruneUnused(spriteIds);
    await view.spriteBank.ensureLoaded(spriteIds);
  } catch (err) {
    console.error(err);
    if (seq === operationSeq) showToast('部分干员图集加载失败，请刷新或重试');
  } finally {
    if (seq === operationSeq) {
      loadingOperation = false;
      renderUI(true);
    }
  }
}

// Persistent toast element
const toastEl = document.createElement('div');
toastEl.className = 'toast';
document.body.appendChild(toastEl);

function showToast(text, starAccent = 0) {
  toastEl.textContent = text;
  toastEl.classList.remove('star-5', 'star-6');
  if (starAccent >= 6) toastEl.classList.add('star-6');
  else if (starAccent === 5) toastEl.classList.add('star-5');
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2500);
}

function starString(n) {
  return '★'.repeat(Math.max(1, Math.min(6, n || 3)));
}

// Crisp monochrome Arknights tactical SVG icons (zero cartoon emojis!).
const ICONS = {
  play: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><polygon points="4,2 14,8 4,14"/></svg>',
  pause: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="2" width="3.5" height="12"/><rect x="9.5" y="2" width="3.5" height="12"/></svg>',
  audio: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><polygon points="2,6 6,6 10,2.5 10,13.5 6,10 2,10"/><path d="M12 5.2a4 4 0 0 1 0 5.6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  mute: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><polygon points="2,6 6,6 10,2.5 10,13.5 6,10 2,10"/><path d="M11.5 5.5l3 5m0-5l-3 5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  terminal: '<svg class="ak-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2" width="5" height="5"/><rect x="9" y="2" width="5" height="5"/><rect x="2" y="9" width="5" height="5"/><rect x="9" y="9" width="5" height="5"/></svg>',
  fire: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><path d="M8.5 1.5C9.5 4.2 12 5.4 12 9a4 4 0 1 1-8 0c0-2 1.2-3.5 2.4-4.7-.1 1.2.4 2.1 1.1 2.4C7.3 4.8 7.8 3 8.5 1.5z"/></svg>',
  slash: '<svg class="ak-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M13 2L4 11M3 10l3 3M2 14l2-2"/></svg>',
  sortie: '<svg class="ak-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M13 8H3M7 4L3 8l4 4"/></svg>',
  retreat: '<svg class="ak-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 2L3 4v4c0 3 2.1 5.2 5 6 2.9-.8 5-3 5-6V4L8 2z"/></svg>',
  cure: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><rect x="6.5" y="2.5" width="3" height="11"/><rect x="2.5" y="6.5" width="11" height="3"/></svg>',
  ice: '<svg class="ak-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 1.5v13M2.4 4.8l11.2 6.4M13.6 4.8L2.4 11.2"/></svg>',
  meteor: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><polygon points="8,1.5 14,8 8,14.5 2,8"/></svg>',
  wall: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><path d="M2 3h3v3h2V3h2v3h2V3h3v10H2V3z"/></svg>',
  tower: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><polygon points="8,1.5 13,5 11.5,14 4.5,14 3,5"/></svg>',
  op: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><polygon points="8,1.5 14.5,8 8,14.5 1.5,8"/><polygon points="8,4.8 11.2,8 8,11.2 4.8,8" fill="#141619"/></svg>',
  cmd: '<svg class="ak-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="5.5"/><path d="M8 1v3M8 12v3M1 8h3M12 8h3"/></svg>',
  lmd: '<svg class="ak-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><polygon points="8,1.5 14,5 14,11 8,14.5 2,11 2,5"/></svg>',
  hp: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><polygon points="8,2 14,8 8,14 2,8"/></svg>',
  gate: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><path d="M2 2h12v12h-3V7H5v7H2V2zm4 7h4v5H6V9z"/></svg>',
  repair: '<svg class="ak-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10.5 2.5a3.5 3.5 0 0 0-4.2 4.5L2.5 10.8 5.2 13.5 9 9.7a3.5 3.5 0 0 0 4.5-4.2l-2 2-1.8-1.8 2-2z"/></svg>',
  up: '<svg class="ak-ico" viewBox="0 0 16 16" fill="currentColor"><polygon points="8,2 14,8 10.5,8 10.5,14 5.5,14 5.5,8 2,8"/></svg>',
  cam: '<svg class="ak-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="4.5"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/></svg>',
  box: '<svg class="ak-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5"/></svg>',
};

// High-contrast recognizable architectural silhouettes for every buildable card (no text walls!).
const STRUCT_SVGS = {
  wall_wood: '<svg class="card-svg" viewBox="0 0 36 36" fill="currentColor"><path d="M4 10h6v5h5v-5h6v5h5v-5h6v18H4V10zm4 9v5h8v-5H8zm12 0v5h8v-5h-8z" opacity="0.92"/></svg>',
  wall_stone: '<svg class="card-svg" viewBox="0 0 36 36" fill="currentColor"><path d="M3 8h7v5h5V8h6v5h5V8h7v22H3V8zm4 9h9v4H7v-4zm13 0h9v4h-9v-4zm-9 6h14v4H11v-4z"/></svg>',
  gate: '<svg class="card-svg" viewBox="0 0 36 36" fill="currentColor"><path d="M4 7h28v23h-7V16a7 7 0 0 0-14 0v14H4V7zm10 11h8v12h-8V18z" opacity="0.92"/></svg>',
  fence: '<svg class="card-svg" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M6 27L16 10M14 27L24 10M22 27L31 11M4 21h28"/></svg>',
  pitch: '<svg class="card-svg" viewBox="0 0 36 36" fill="currentColor"><ellipse cx="18" cy="25" rx="13" ry="6" opacity="0.55"/><path d="M19 6c2 4.5 6 6.5 6 12a7 7 0 1 1-14 0c0-3.2 2-5.5 4-7.5-.2 2 .8 3.5 2 4-.3-2.5.6-5.5 2-8.5z" fill="#f5a623"/></svg>',
  pit: '<svg class="card-svg" viewBox="0 0 36 36" fill="currentColor"><rect x="4" y="24" width="28" height="5" opacity="0.45"/><polygon points="9,24 12,11 15,24"/><polygon points="15,24 18,8 21,24"/><polygon points="21,24 24,11 27,24"/></svg>',
  demolish: '<svg class="card-svg" viewBox="0 0 36 36" fill="none" stroke="#ff646a" stroke-width="3"><path d="M9 9l18 18M27 9L9 27"/></svg>',
  tower_arrow: '<svg class="card-svg" viewBox="0 0 36 36" fill="currentColor"><path d="M10 14h16l-2 16H12l-2-16zM8 9h20v4H8V9z"/><path d="M18 4l7 5H11l7-5z" fill="#34c8ff"/></svg>',
  tower_ballista: '<svg class="card-svg" viewBox="0 0 36 36" fill="currentColor"><rect x="11" y="18" width="14" height="12"/><path d="M5 13c6-5 20-5 26 0" fill="none" stroke="#34c8ff" stroke-width="2.6"/><path d="M18 5v15M18 5l-4 5m4-5l4 5" stroke="#f5c71a" stroke-width="2.4"/></svg>',
  tower_artillery: '<svg class="card-svg" viewBox="0 0 36 36" fill="currentColor"><path d="M9 19h18v11H9V19z"/><rect x="14" y="7" width="8" height="14" transform="rotate(-22 18 14)" fill="#f5c71a"/><circle cx="18" cy="18" r="5"/></svg>',
  magic_tower: '<svg class="card-svg" viewBox="0 0 36 36" fill="currentColor"><polygon points="18,4 25,14 18,22 11,14" fill="#b48cff"/><path d="M11 23h14l2 8H9l2-8z" opacity="0.85"/></svg>',
  house_small: '<svg class="card-svg" viewBox="0 0 36 36" fill="currentColor"><polygon points="18,6 31,16 5,16" fill="#2ed18b"/><rect x="8" y="16" width="20" height="14"/><rect x="15" y="21" width="6" height="9" fill="#12151a"/></svg>',
  house_large: '<svg class="card-svg" viewBox="0 0 36 36" fill="currentColor"><polygon points="18,5 32,14 4,14" fill="#34c8ff"/><rect x="6" y="14" width="24" height="16"/><rect x="10" y="18" width="5" height="5" fill="#12151a"/><rect x="21" y="18" width="5" height="5" fill="#12151a"/></svg>',
  shop: '<svg class="card-svg" viewBox="0 0 36 36" fill="currentColor"><polygon points="18,5 30,12 30,24 18,31 6,24 6,12" opacity="0.35"/><path d="M12 22h12v4H12v-4zm3-11h6v9h-6v-9z" fill="#f5c71a"/></svg>',
};

const SHORT_NAMES = {
  wall_wood: '战术高台', wall_stone: '重装高台', gate: '防爆闸门', fence: '障碍物',
  pitch: '热流格栅', pit: '晶刺地雷', tower_arrow: '哨戒炮', tower_ballista: '攻坚弩炮',
  tower_artillery: '城防重炮', magic_tower: '留声机塔', house_small: '休整宿舍',
  house_large: '双层宿舍', shop_melee: '军械制造', shop_range: '弹道加工',
  shop_armor: '重甲制造', shop_speed: '源石发电', shop_fort: '无人机舱',
};

function opThumbStyle(spriteId) {
  return view.spriteBank.portraitStyle(spriteId);
}

// Build & render the Arknights tactical HUD / PRTS Terminal cleanly.
function renderUI(force = false) {
  if (!sim) return;
  // Defer background HUD re-renders while the user is pressing/dragging inside the HUD
  // so scroll gestures and button clicks are never interrupted mid-interaction.
  if (!force && uiPointerDown) {
    pendingUiRefresh = true;
    return;
  }
  pendingUiRefresh = false;
  const keepPct = sim.keep ? Math.max(0, Math.round(sim.keep.hp / sim.keep.maxHp * 100)) : 0;
  const activeOpCount = sim.getActiveOperatorIds().size;
  const activeBoss = sim.getActiveBoss();
  const bossPct = activeBoss ? Math.max(0, Math.round(activeBoss.hp / activeBoss.maxHp * 100)) : -1;
  // Prune any dead/missing IDs from selection before computing HUD state.
  for (const uid of [...sim.selectedUnitIds]) {
    if (!sim.units.some(u => u.uid === uid && u.alive && u.camp === 1)) {
      sim.selectedUnitIds.delete(uid);
    }
  }
  if (sim.selectedUnitIds.size === 0 && multiSelectMode) multiSelectMode = false;

  const selUnits = sim.units.filter(u => u.alive && u.camp === 1 && sim.selectedUnitIds.has(u.uid));
  const selUnit = selUnits.length === 1 ? selUnits[0] : null;
  const selHpPct = selUnit ? Math.max(0, Math.round(selUnit.hp / selUnit.maxHp * 100)) : -1;
  const selKey = selUnits.map(u => u.uid).sort((a, b) => a - b).join(',');
  const meleeAllies = sim.units.filter(u => u.alive && u.camp === 1 && !u.def.ranged);
  const rangedAllies = sim.units.filter(u => u.alive && u.camp === 1 && u.def.ranged);
  const allMeleeSelected = meleeAllies.length > 0
    && selUnits.length === meleeAllies.length
    && meleeAllies.every(u => sim.selectedUnitIds.has(u.uid));
  const allRangedSelected = rangedAllies.length > 0
    && selUnits.length === rangedAllies.length
    && rangedAllies.every(u => sim.selectedUnitIds.has(u.uid));

  const gatesOpen = sim.grid.structures.some(s => s.alive && s.def.isGate && s.gateOpen);
  const digest = [
    sim.level.id, sim.phase, sim.waveIndex, sim.gold, sim.getPopUsed(), sim.getPopCap(),
    activeOpCount, keepPct, sim.keep?.level, gatesOpen, Math.ceil(sim.fireArrowCd), Math.ceil(sim.heroSkillCd),
    Math.ceil(sim.magicCds.cure), Math.ceil(sim.magicCds.ice), Math.ceil(sim.magicCds.fire),
    sim.hasMagicTower(), sim.getRepairCost(), activeTab, selectedTool, selectedStarTier, speedMult, paused,
    modal, sim.activeDialog?.text || '', save.metaGold, save.unlockedLevel, Boolean(view.spriteBank.catalog),
    activeBoss?.uid || 0, bossPct, selKey, selHpPct, selUnit?.attackCount || 0,
    boxSelectMode, multiSelectMode, meleeAllies.length, rangedAllies.length,
  ].join('|');
  if (!force && digest === lastUiDigest) return;
  lastUiDigest = digest;

  const unlockedLv = Math.max(sim.level.id, save.unlockedLevel);
  const repairCost = sim.getRepairCost();
  const keepCur = KEEP_LEVELS[(sim.keep?.level || 1) - 1];
  const keepUpgradeCost = keepCur?.upgradeCost || 0;
  const magicReady = sim.hasMagicTower();

  const fortCards = [
    ...['wall_wood', 'wall_stone', 'gate', 'fence', 'pitch', 'pit'].map(id => {
      const d = STRUCTURES[id];
      const locked = d.unlockLevel > unlockedLv;
      const cat = d.isTrap ? 'cat-trap' : 'cat-wall';
      return `<button class="slot-card ${cat} ${selectedTool === id ? 'active' : ''}" data-tool="${id}" title="${d.name}：${d.desc}" ${locked ? 'disabled' : ''}>
        <span class="slot-cost">${locked ? `LV.${d.unlockLevel}` : d.price}</span>
        <div class="slot-visual">${STRUCT_SVGS[id] || STRUCT_SVGS.wall_wood}</div>
        <span class="slot-name">${SHORT_NAMES[id] || d.name}</span>
      </button>`;
    }),
    `<button class="slot-card cat-danger ${selectedTool === 'demolish' ? 'active' : ''}" data-tool="demolish" title="拆除已有设施并返还 60% 资金">
      <span class="slot-cost">+60%</span>
      <div class="slot-visual">${STRUCT_SVGS.demolish}</div>
      <span class="slot-name">拆除</span>
    </button>`,
  ].join('');

  const towerCards = ['tower_arrow', 'tower_ballista', 'tower_artillery', 'magic_tower', 'house_small', 'house_large', 'shop_melee', 'shop_range', 'shop_armor', 'shop_speed', 'shop_fort'].map(id => {
    const d = STRUCTURES[id];
    const locked = d.unlockLevel > unlockedLv;
    const builtUnique = d.unique && sim.grid.structures.some(s => s.alive && s.type === id);
    const cat = d.isMagicTower ? 'cat-caster' : d.isTower ? 'cat-tower' : 'cat-support';
    return `<button class="slot-card ${cat} ${selectedTool === id ? 'active' : ''}" data-tool="${id}" title="${d.name}：${d.desc}" ${locked || builtUnique ? 'disabled' : ''}>
      <span class="slot-cost">${builtUnique ? '已建' : locked ? `LV.${d.unlockLevel}` : d.price}</span>
      <div class="slot-visual">${STRUCT_SVGS[id] || STRUCT_SVGS.shop}</div>
      <span class="slot-name">${SHORT_NAMES[id] || d.name}</span>
    </button>`;
  }).join('');

  const troopCards = ['kroos', 'fang', 'melan', 'beagle', 'grani', 'prove', 'amiya'].map(id => {
    const u = ALLIED_UNITS[id];
    const locked = u.unlockLevel > unlockedLv;
    const totalPool = sim.getRoleRoster(id, selectedStarTier);
    const availPool = sim.getAvailableOperators(id, selectedStarTier);
    const cost = sim.getRecruitCost(id, selectedStarTier);
    const exhausted = availPool.length === 0;
    const canAfford = sim.gold >= cost && sim.getPopUsed() + u.pop <= sim.getPopCap();
    const previewOp = availPool[0] || totalPool[0] || null;
    const previewSprite = previewOp ? previewOp.opId : u.spriteId;

    const cat = u.damageType === 'arts' ? 'cat-caster' : u.canClimbWall ? 'cat-ranged' : 'cat-melee';
    const shortRole = { kroos: '弓手', fang: '先锋', melan: '近卫', beagle: '重装', grani: '骑警', prove: '重弩', amiya: '术师' }[id] || u.name;
    const countBadge = totalPool.length === 0
      ? '<span class="slot-count empty">无</span>'
      : exhausted
        ? '<span class="slot-count empty">满</span>'
        : `<span class="slot-count">${availPool.length}/${totalPool.length}</span>`;

    return `<button class="slot-card ${cat}" data-recruit="${id}" title="${u.name}（随机部署未上场干员，不重复，占 ${u.pop} 人口）" ${locked || exhausted || !canAfford ? 'disabled' : ''}>
      ${countBadge}
      <span class="slot-cost">${locked ? `LV.${u.unlockLevel}` : cost}</span>
      <div class="slot-visual">
        <div class="op-thumb"><div class="op-thumb-sprite" style="${opThumbStyle(previewSprite)}"></div></div>
      </div>
      <span class="slot-name">${shortRole}</span>
    </button>`;
  }).join('');

  const starPillsHtml = activeTab === 'troop' ? `
    <div class="star-pills">
      <button class="star-pill ${selectedStarTier === null ? 'active' : ''}" data-star-tier="">随机</button>
      <button class="star-pill st-3 ${selectedStarTier === 3 ? 'active' : ''}" data-star-tier="3">3★</button>
      <button class="star-pill st-4 ${selectedStarTier === 4 ? 'active' : ''}" data-star-tier="4">4★</button>
      <button class="star-pill st-5 ${selectedStarTier === 5 ? 'active' : ''}" data-star-tier="5">5★</button>
      <button class="star-pill st-6 ${selectedStarTier === 6 ? 'active' : ''}" data-star-tier="6">6★</button>
    </div>
  ` : '';

  const dockTray = activeTab === 'troop' ? troopCards : activeTab === 'fort' ? fortCards : towerCards;

  const activeToolDef = selectedTool && selectedTool !== 'demolish' ? STRUCTURES[selectedTool] : null;
  const hintStripHtml = selectedTool ? `
    <div class="hint-strip">
      <span>${selectedTool === 'demolish'
        ? '<strong>拆除模式</strong> · 点击已有建筑或陷阱回收 60% 龙门币'
        : `<strong>${activeToolDef.name} (${activeToolDef.price} LMD)</strong> · ${activeToolDef.desc}`}</span>
      <button class="hint-cancel" data-tool="">✕ 退出</button>
    </div>
  ` : '';

  const bossHtml = activeBoss ? `
    <div class="boss-banner">
      <div class="boss-head">
        <span class="boss-tag">BOSS // THREAT</span>
        <span class="boss-name">${activeBoss.def.name}</span>
        <span class="boss-stats">DEF ${activeBoss.baseDefense} · RES ${activeBoss.def.res || 0} · ${bossPct}%</span>
      </div>
      <div class="boss-bar"><div class="boss-bar-fill" style="width:${bossPct}%"></div></div>
    </div>
  ` : '';

  const intel = (!activeBoss && sim.phase === 'prep') ? sim.getNextWaveIntel() : null;
  const waveIntelHtml = intel ? `
    <div class="wave-intel">
      <span class="wave-intel-tag">⚠ 第${intel.waveNumber}波预警</span>
      <span>${intel.summary.slice(0, 4).map(it => it.boss ? `<span class="wave-intel-boss">[BOSS] ${it.name}</span>` : `${it.name}×${it.count}`).join(' · ')}</span>
    </div>
  ` : '';

  const inspectHtml = selUnit ? (() => {
    const t = selUnit.def.talent;
    const starCol = (STAR_TIERS[selUnit.stars] || STAR_TIERS[3]).color;
    const chargeText = t?.everyN ? `（充能 ${(selUnit.attackCount || 0) % t.everyN}/${t.everyN}）` : '';
    const refund = Math.round((selUnit.paidCost || selUnit.def.cost || 0) * 0.5);
    return `
      <div class="op-inspect ${selUnit.stars >= 6 ? 'star-6' : selUnit.stars === 5 ? 'star-5' : ''}">
        <div class="op-inspect-top">
          <div class="op-thumb"><div class="op-thumb-sprite" style="${opThumbStyle(selUnit.spriteId)}"></div></div>
          <div class="op-inspect-head">
            <div class="op-inspect-name-row">
              <span class="op-inspect-name">${selUnit.opName || selUnit.def.name}</span>
              <span class="op-stars" style="color:${starCol}">${starString(selUnit.stars)}</span>
            </div>
            <span class="op-inspect-title">${selUnit.opTitle || selUnit.def.title}${selUnit.onWall ? ' · 城墙高台' : ' · 地面阵线'}</span>
          </div>
        </div>
        <div class="op-inspect-hpbar"><div class="op-inspect-hpfill" style="width:${selHpPct}%"></div></div>
        <div class="op-inspect-stats">
          <span>HP ${Math.ceil(selUnit.hp)}/${selUnit.maxHp}</span>
          <span>ATK ${selUnit.baseAttack}</span>
          <span>DEF ${selUnit.baseDefense}</span>
          <span>${selUnit.def.damageType === 'arts' ? '法伤' : `破甲 ${Math.round((selUnit.def.armorPen || 0) * 100)}%`}</span>
        </div>
        ${t ? `<div class="op-inspect-talent"><strong>天赋 · ${t.name}${chargeText}</strong>：${t.desc}</div>` : ''}
        <div class="op-inspect-actions">
          ${!selUnit.def.hero ? `<button class="danger" data-retreat-uid="${selUnit.uid}">撤退 (+${refund})</button>` : '<span class="tool-meta">单人指挥中</span>'}
          <div style="display:flex;gap:4px;">
            <button class="${multiSelectMode ? 'active' : ''}" data-act="toggle_multi" title="开启后点击其他干员可增减编队（电脑也可按住 Shift 点击）">${multiSelectMode ? '✓ 多选' : '+ 多选'}</button>
            <button data-act="clear_select">✕ 取消</button>
          </div>
        </div>
      </div>
    `;
  })() : selUnits.length > 1 ? (() => {
    const mCount = selUnits.filter(u => !u.def.ranged).length;
    const rCount = selUnits.length - mCount;
    const chips = selUnits.slice(0, 6).map(u => `
      <button class="op-chip" data-focus-uid="${u.uid}" title="点击单独指挥 ${u.opName || u.def.name}">
        <div class="op-thumb-sprite" style="${opThumbStyle(u.spriteId)}"></div>
      </button>
    `).join('');
    const extra = selUnits.length > 6 ? `<span class="op-chip-more">+${selUnits.length - 6}</span>` : '';
    return `
      <div class="op-inspect">
        <div class="op-inspect-name-row" style="justify-content:space-between;">
          <span class="op-inspect-name">已选编队 · ${selUnits.length} 名干员</span>
          <span class="op-inspect-title">近战 ${mCount} · 远程 ${rCount}</span>
        </div>
        <div class="op-squad-chips">${chips}${extra}</div>
        <div class="op-inspect-actions">
          <button class="${multiSelectMode ? 'active' : ''}" data-act="toggle_multi" title="开启后点击干员可增减编队">${multiSelectMode ? '✓ 多选中' : '+ 增减'}</button>
          <button data-act="clear_select">✕ 取消全选</button>
        </div>
      </div>
    `;
  })() : '';

  const dialogHtml = sim.activeDialog ? `
    <div class="dialog-box ${sim.phase === 'wave' ? 'in-wave' : ''}" data-act="next_dialog">
      <div class="dialog-head">
        <div class="dialog-speaker-wrap">
          <span class="dialog-diamond"></span>
          <span class="dialog-speaker">${sim.activeDialog.speaker}</span>
          <span class="dialog-channel">PRTS // COMMS</span>
        </div>
        <button class="dialog-skip" data-act="skip_dialog">SKIP ▸▸</button>
      </div>
      <div class="dialog-text">${sim.activeDialog.text}</div>
    </div>
  ` : '';

  let modalHtml = '';
  if (modal === 'campaign' || modal === 'armory') {
    const levelsHtml = CAMPAIGN_LEVELS.map((lv, idx) => {
      const unlocked = lv.id <= save.unlockedLevel;
      const cleared = save.clearedLevels.includes(lv.id);
      return `<button class="level-card ${cleared ? 'cleared' : ''} ${idx === sim.levelIndex ? 'active' : ''}" data-start-level="${idx}" ${!unlocked ? 'disabled' : ''}>
        <div class="level-top">
          <span class="level-code-block">${lv.code}</span>
          <span class="level-status ${cleared ? 'clear' : unlocked ? 'open' : ''}">${cleared ? 'CLEAR' : unlocked ? 'OPEN' : 'LOCKED'}</span>
        </div>
        <div class="level-name">${lv.name}</div>
        <div class="tool-meta">${lv.subtitle}</div>
        <div class="level-foot">
          <span>${BIOMES[lv.biome].name}</span>
          <span>${lv.waves.length} WAVES · ×${lv.goldrate}</span>
        </div>
      </button>`;
    }).join('');

    const armoryHtml = META_UPGRADES.map(u => {
      const curLv = save.upgrades[u.id] || 0;
      const cost = upgradeCost(u, curLv);
      const maxed = curLv >= u.max;
      const pct = Math.round((curLv / u.max) * 100);
      return `<div class="upgrade-card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-weight:800;font-size:13px;">${u.name}</span>
          <span style="color:#2ec4ff;font-size:12px;font-weight:800;">LV.${curLv} / ${u.max}</span>
        </div>
        <div class="upgrade-bar"><div class="upgrade-bar-fill" style="width:${pct}%"></div></div>
        <div class="tool-meta">${u.desc}</div>
        <button class="${!maxed && save.metaGold >= cost ? 'primary' : ''}" data-buy-upgrade="${u.id}" ${maxed || save.metaGold < cost ? 'disabled' : ''}>
          ${maxed ? 'MAX LEVEL' : `强化升级 // ${cost} LMD`}
        </button>
      </div>`;
    }).join('');

    modalHtml = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="terminal-stripe"></div>
          <div class="modal-inner">
            <div class="modal-header">
              <div>
                <div class="terminal-kicker">RHODES ISLAND // PRTS TACTICAL INTERFACE</div>
                <div class="modal-title">PRTS 作战终端</div>
              </div>
              <div class="terminal-nav">
                <span class="meta-gold-pill">${ICONS.lmd} 战略资金 ${save.metaGold}</span>
                <button class="${modal === 'campaign' ? 'active' : ''}" data-modal="campaign">主线战役</button>
                <button class="${modal === 'armory' ? 'active' : ''}" data-modal="armory">干员整备</button>
                <a class="btn-link" href="./courtyard.html">基建庭院</a>
                <button data-modal="">返回战场</button>
              </div>
            </div>
            ${modal === 'campaign' ? `
              <div class="campaign-grid">${levelsHtml}</div>
              <div class="terminal-footer">
                <span class="tool-meta">部署指南：右侧筑墙建塔，墙前铺沥青点油，远程登墙防守，近战出城门切炮兵/拆营帐。</span>
                <button class="amber" data-act="unlock_all">解锁全 7 关自由体验</button>
              </div>
            ` : `
              <div class="upgrade-list">${armoryHtml}</div>
            `}
          </div>
        </div>
      </div>
    `;
  } else if (modal === 'result' && resultInfo) {
    const hasNext = sim.levelIndex + 1 < CAMPAIGN_LEVELS.length;
    modalHtml = `
      <div class="modal-backdrop">
        <div class="modal-card result-card">
          <div class="terminal-stripe"></div>
          <div class="result-banner ${resultInfo.win ? '' : 'fail'}">
            <div class="result-kicker">${resultInfo.win ? 'RHODES ISLAND // MISSION ACCOMPLISHED' : 'PRTS WARNING // DEFENSE BREACHED'}</div>
            <div class="result-headline">${resultInfo.win ? 'OPERATION CLEARED' : 'OPERATION FAILED'}</div>
          </div>
          <div class="modal-inner" style="text-align:center;">
            <p style="font-size:13px;color:#d6dce6;margin:4px 0 16px;line-height:1.7;">
              <strong>${sim.level.code}</strong> ${sim.level.name} · 击溃敌军 <strong>${sim.kills}</strong> 名
              ${resultInfo.win ? `<br/>获得战略资金 <strong style="color:#f5c71a;">+${resultInfo.reward}</strong>（当前 ${save.metaGold}）` : '<br/>请调整城墙防线、破甲重弩与出城切炮时机再战。'}
            </p>
            <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
              <button data-start-level="${sim.levelIndex}">重新作战</button>
              <button data-modal="armory">干员整备</button>
              ${resultInfo.win && hasNext ? `<button class="primary" data-start-level="${sim.levelIndex + 1}">下一作战 ▸</button>` : ''}
              <button data-modal="campaign">作战终端</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  const firePct = Math.min(100, Math.round((sim.fireArrowCd / 20) * 100));
  const heroPct = Math.min(100, Math.round((sim.heroSkillCd / 24) * 100));
  const curePct = Math.min(100, Math.round((sim.magicCds.cure / MAGICS.cure.cd) * 100));
  const icePct = Math.min(100, Math.round((sim.magicCds.ice / MAGICS.ice.cd) * 100));
  const meteorPct = Math.min(100, Math.round((sim.magicCds.fire / MAGICS.fire.cd) * 100));

  const hidePlayControls = Boolean(sim.activeDialog && sim.phase === 'prep');

  // Preserve horizontal tray scroll & modal vertical scroll across live HUD updates!
  const prevDockScroll = uiRoot.querySelector('.dock-tray')?.scrollLeft || 0;
  const prevModalScroll = uiRoot.querySelector('.modal-card')?.scrollTop || 0;

  uiRoot.innerHTML = `
    <div class="top-hud">
      <div class="top-left-stage">
        <span class="stage-code">${sim.level.code}</span>
        <span class="stage-name">${sim.level.name}</span>
      </div>
      <div class="sys-controls">
        <button class="sys-btn" data-act="cam_reset" title="镜头居中">${ICONS.cam}</button>
        <button class="sys-btn ${speedMult > 1 ? 'active' : ''}" data-act="speed">${speedMult}X</button>
        <button class="sys-btn ${paused ? 'active' : ''}" data-act="pause" title="暂停">${paused ? ICONS.play : ICONS.pause}</button>
        <button class="sys-btn" data-act="mute" title="音效">${audio.muted ? ICONS.mute : ICONS.audio}</button>
        <button class="sys-btn term-btn" data-modal="campaign">${ICONS.terminal} 终端</button>
      </div>
    </div>

    <div class="hud-bar">
      <span class="stat-cell stat-wave ${sim.phase === 'wave' ? 'live' : ''}">
        <span class="stat-lbl">${sim.phase === 'prep' ? 'PREP' : 'WAVE'}</span>
        <span class="stat-val">${Math.min(sim.waveIndex + 1, sim.level.waves.length)}/${sim.level.waves.length}</span>
      </span>
      <span class="stat-cell stat-gold" title="龙门币（赏金系数 ×${sim.level.goldrate}）">
        ${ICONS.lmd}
        <span class="stat-val">${sim.gold}</span>
      </span>
      <span class="stat-cell stat-pop" title="部署干员人口">
        <span class="stat-lbl">SQUAD</span>
        <span class="stat-val">${sim.getPopUsed()}/${sim.getPopCap()}</span>
      </span>
      <span class="stat-cell stat-hp" title="指挥舰桥 Lv.${sim.keep?.level || 1}">
        ${ICONS.hp}
        <span class="stat-val">${keepPct}%</span>
      </span>
    </div>

    ${bossHtml}
    ${waveIntelHtml}

    ${!hidePlayControls ? `
      <div class="cmd-cluster">
        ${keepUpgradeCost > 0 || repairCost > 0 ? `
          <div class="cmd-row">
            ${repairCost > 0 ? `<button class="cmd-sq repair" data-act="repair" title="全线抢修（${repairCost} LMD）" ${sim.gold < repairCost ? 'disabled' : ''}>${ICONS.repair}<span>修 ${repairCost}</span></button>` : ''}
            ${keepUpgradeCost > 0 ? `<button class="cmd-sq keep-up" data-act="upgrade_keep" title="升级指挥舰桥（提高耐久、人口与高星招募率）" ${sim.gold < keepUpgradeCost ? 'disabled' : ''}>${ICONS.up}<span>舰桥Lv.${(sim.keep?.level || 1) + 1} · ${keepUpgradeCost}</span></button>` : ''}
          </div>
        ` : ''}
        <div class="cmd-row squad-row">
          <button class="squad-pill ${boxSelectMode ? 'active' : ''}" data-act="box_mode" title="在战场拖拽框选多名干员（电脑也可按住 Shift 左键拖拽）">${ICONS.box}<span>框选</span></button>
          <button class="squad-pill ${allMeleeSelected ? 'active' : ''}" data-act="sel_melee" title="一键全选/取消全部地面近战干员" ${meleeAllies.length === 0 ? 'disabled' : ''}><span>近战 ${meleeAllies.length}</span></button>
          <button class="squad-pill ${allRangedSelected ? 'active' : ''}" data-act="sel_ranged" title="一键全选/取消全部远程高台干员" ${rangedAllies.length === 0 ? 'disabled' : ''}><span>远程 ${rangedAllies.length}</span></button>
        </div>
        <div class="cmd-row">
          <button class="cmd-sq sortie" data-act="sortie" title="命令已选近战（未选时为全体近战）经城门出击">${ICONS.sortie}<span>出击</span></button>
          <button class="cmd-sq retreat" data-act="retreat" title="命令已选地面干员（未选时为全体地面）回防城内">${ICONS.retreat}<span>回防</span></button>
          <button class="cmd-sq gate ${gatesOpen ? '' : 'danger'}" data-act="gate" title="开关防爆闸门（当前：${gatesOpen ? '已开启' : '已关闭'}）">${ICONS.gate}<span>${gatesOpen ? '门·开' : '门·关'}</span></button>
        </div>
      </div>

      <div class="skill-cluster">
        ${sim.phase === 'prep' ? `
          <button class="wave-cta" data-act="start_wave">${ICONS.play} 开始第 ${sim.waveIndex + 1} 波</button>
        ` : ''}
        <div class="skill-row-tiles">
          <button class="sk-tile fire ${sim.fireArrowCd <= 0 ? 'ready' : ''}" style="--cd-pct:${firePct}%" data-act="fire_arrow" title="火箭点油：引燃连片活性沥青" ${sim.fireArrowCd > 0 ? 'disabled' : ''}>
            ${sim.fireArrowCd > 0 ? `<span class="sk-cd">${Math.ceil(sim.fireArrowCd)}</span>` : ''}
            ${ICONS.fire}<span class="sk-lbl">火箭</span>
          </button>
          <button class="sk-tile slash ${sim.heroSkillCd <= 0 ? 'ready' : ''}" style="--cd-pct:${heroPct}%" data-act="hero_skill" title="赤霄·绝影：陈大范围高破甲斩击" ${sim.heroSkillCd > 0 ? 'disabled' : ''}>
            ${sim.heroSkillCd > 0 ? `<span class="sk-cd">${Math.ceil(sim.heroSkillCd)}</span>` : ''}
            ${ICONS.slash}<span class="sk-lbl">绝影</span>
          </button>
          ${magicReady ? `
            <button class="sk-tile cure ${sim.magicCds.cure <= 0 ? 'ready' : ''}" style="--cd-pct:${curePct}%" data-magic="cure" title="医疗无人机：全体友军回血净化" ${sim.magicCds.cure > 0 ? 'disabled' : ''}>
              ${sim.magicCds.cure > 0 ? `<span class="sk-cd">${Math.ceil(sim.magicCds.cure)}</span>` : ''}
              ${ICONS.cure}<span class="sk-lbl">医疗</span>
            </button>
            <button class="sk-tile ice ${sim.magicCds.ice <= 0 ? 'ready' : ''}" style="--cd-pct:${icePct}%" data-magic="ice" title="低温冰封：全场敌军冻结 6.5 秒" ${sim.magicCds.ice > 0 ? 'disabled' : ''}>
              ${sim.magicCds.ice > 0 ? `<span class="sk-cd">${Math.ceil(sim.magicCds.ice)}</span>` : ''}
              ${ICONS.ice}<span class="sk-lbl">冰封</span>
            </button>
            <button class="sk-tile meteor ${sim.magicCds.fire <= 0 ? 'ready' : ''}" style="--cd-pct:${meteorPct}%" data-magic="fire" title="活性天火：高伤流星轰炸并点油" ${sim.magicCds.fire > 0 ? 'disabled' : ''}>
              ${sim.magicCds.fire > 0 ? `<span class="sk-cd">${Math.ceil(sim.magicCds.fire)}</span>` : ''}
              ${ICONS.meteor}<span class="sk-lbl">天火</span>
            </button>
          ` : ''}
        </div>
      </div>

      ${inspectHtml}

      <div class="dock-wrap">
        ${hintStripHtml}
        <div class="dock-head-row">
          <div class="dock-tabs">
            <button class="dock-tab ${activeTab === 'troop' ? 'active' : ''}" data-tab="troop">${ICONS.op} 干员</button>
            <button class="dock-tab ${activeTab === 'fort' ? 'active' : ''}" data-tab="fort">${ICONS.wall} 城防</button>
            <button class="dock-tab ${activeTab === 'tower' ? 'active' : ''}" data-tab="tower">${ICONS.tower} 建筑</button>
          </div>
          ${starPillsHtml}
        </div>
        <div class="dock-tray">${dockTray}</div>
      </div>
    ` : ''}

    ${dialogHtml}
    ${modalHtml}
  `;

  if (prevDockScroll > 0) {
    const tray = uiRoot.querySelector('.dock-tray');
    if (tray) tray.scrollLeft = prevDockScroll;
  }
  if (prevModalScroll > 0) {
    const card = uiRoot.querySelector('.modal-card');
    if (card) card.scrollTop = prevModalScroll;
  }
}

uiRoot.addEventListener('pointerdown', () => { uiPointerDown = true; });
const releaseUiPointer = () => {
  if (!uiPointerDown) return;
  uiPointerDown = false;
  if (pendingUiRefresh) renderUI(false);
};
addEventListener('pointerup', releaseUiPointer);
addEventListener('pointercancel', releaseUiPointer);

// Event delegation for UI clicks.
uiRoot.addEventListener('click', e => {
  audio.unlock();
  const btn = e.target.closest('button, [data-act="next_dialog"]');
  if (!btn) return;

  if (btn.dataset.tab) {
    activeTab = btn.dataset.tab;
    if (activeTab === 'troop') {
      selectedTool = null;
      view.setGhost(null, null, null, false);
    }
    renderUI(true);
    return;
  }
  if ('tool' in btn.dataset) {
    const nextTool = btn.dataset.tool || null;
    // Toggle off if clicking the already-active build tool; cleanly close unit inspect when entering build mode!
    selectedTool = (selectedTool === nextTool) ? null : nextTool;
    boxSelectMode = false;
    view.setSelectionBox(null);
    if (selectedTool) {
      sim.selectedUnitIds.clear();
      multiSelectMode = false;
    } else {
      view.setGhost(null, null, null, false);
    }
    renderUI(true);
    return;
  }
  if (btn.dataset.focusUid) {
    const uid = Number(btn.dataset.focusUid);
    sim.selectedUnitIds.clear();
    sim.selectedUnitIds.add(uid);
    multiSelectMode = false;
    renderUI(true);
    return;
  }
  if ('starTier' in btn.dataset) {
    selectedStarTier = btn.dataset.starTier ? Number(btn.dataset.starTier) : null;
    renderUI(true);
    return;
  }
  if (btn.dataset.retreatUid) {
    const r = sim.retreatUnit(Number(btn.dataset.retreatUid));
    showToast(r.ok ? `${r.name} 已撤退整备（返还 +${r.refund} 龙门币，释放部署位）` : r.reason);
    renderUI(true);
    return;
  }
  if (btn.dataset.recruit) {
    const r = sim.recruitUnit(btn.dataset.recruit, { starFilter: selectedStarTier });
    if (r.ok) {
      view.spriteBank.requestLoad(r.unit.spriteId);
      const stars = starString(r.unit.stars);
      showToast(`${stars} 【${r.unit.opName}】随机入列（${r.unit.opTitle}${r.unit.onWall ? ' · 登墙' : ''}）`, r.unit.stars);
    } else {
      showToast(r.reason);
    }
    renderUI(true);
    return;
  }
  if (btn.dataset.magic) {
    const r = sim.castMagic(btn.dataset.magic);
    showToast(r.ok ? `释放 ${MAGICS[btn.dataset.magic].name}！` : r.reason);
    renderUI(true);
    return;
  }
  if ('modal' in btn.dataset) {
    modal = btn.dataset.modal || null;
    if (modal) {
      selectedTool = null;
      boxSelectMode = false;
      view.setSelectionBox(null);
      view.setGhost(null, null, null, false);
    }
    renderUI(true);
    return;
  }
  if (btn.dataset.startLevel !== undefined) {
    void startOperation(Number(btn.dataset.startLevel), true);
    return;
  }
  if (btn.dataset.buyUpgrade) {
    const def = META_UPGRADES.find(u => u.id === btn.dataset.buyUpgrade);
    const lv = save.upgrades[def.id] || 0;
    const cost = upgradeCost(def, lv);
    if (lv < def.max && save.metaGold >= cost) {
      save.metaGold -= cost;
      save.upgrades[def.id] = lv + 1;
      saveProgress(save);
      audio.play('upgrade_keep');
      showToast(`${def.name} 已强化至 Lv.${lv + 1}！`);
      renderUI(true);
    }
    return;
  }

  switch (btn.dataset.act) {
    case 'start_wave': {
      const r = sim.startNextWave();
      if (!r.ok) showToast(r.reason);
      renderUI(true);
      break;
    }
    case 'fire_arrow': {
      const r = sim.triggerFireArrow();
      if (!r.ok) showToast(r.reason);
      renderUI(true);
      break;
    }
    case 'hero_skill': {
      const r = sim.triggerHeroSkill();
      showToast(r.ok ? `赤霄·绝影斩击命中 ${r.hits} 名敌军！` : r.reason);
      renderUI(true);
      break;
    }
    case 'sortie': {
      const n = sim.commandSortie();
      if (n < 0) showToast('备战阶段不可偷拆敌营，请先点击【开始波次】！');
      else if (n > 0) showToast(`${n} 名近战/英雄经城门出击！`);
      else showToast(sim.lastOrderReason === 'gate_closed' ? '城门已关闭，请先开启【城门】再出击！' : '当前没有可出城的近战单位（请检查城门与道路）');
      break;
    }
    case 'retreat': {
      const n = sim.commandRetreat();
      if (n > 0) showToast(`${n} 名单位回防城内！`);
      else showToast(sim.lastOrderReason === 'gate_closed' ? '城门已关闭，城外干员无法回城！请先开启【城门】' : '所有单位已在防线内');
      break;
    }
    case 'gate': {
      const open = sim.toggleGates();
      showToast(open ? '城门已开启（友军可自由进出）' : '城门已关闭（全军禁足城内）');
      renderUI(true);
      break;
    }
    case 'repair': {
      const r = sim.repairAll();
      showToast(r.ok ? `已花费 ${r.cost} 龙门币修复全部要塞建筑` : r.reason);
      renderUI(true);
      break;
    }
    case 'upgrade_keep': {
      const r = sim.upgradeKeep();
      showToast(r.ok ? `指挥舰桥升级至 Lv.${r.level}！` : r.reason);
      renderUI(true);
      break;
    }
    case 'speed':
      speedMult = speedMult === 1 ? 2 : 1;
      renderUI(true);
      break;
    case 'pause':
      paused = !paused;
      renderUI(true);
      break;
    case 'mute':
      audio.muted = !audio.muted;
      renderUI(true);
      break;
    case 'zoom_in':
      view.setZoom(view.zoom - 0.14);
      break;
    case 'zoom_out':
      view.setZoom(view.zoom + 0.14);
      break;
    case 'cam_reset':
      view.panX = 20.5; view.panZ = 9.0; view.zoom = 1.0;
      break;
    case 'next_dialog':
      sim.activeDialog = briefingQueue.length ? briefingQueue.shift() : null;
      renderUI(true);
      break;
    case 'skip_dialog':
      e.stopPropagation();
      briefingQueue = [];
      sim.activeDialog = null;
      renderUI(true);
      break;
    case 'clear_select':
      sim.selectedUnitIds.clear();
      multiSelectMode = false;
      boxSelectMode = false;
      view.setSelectionBox(null);
      renderUI(true);
      break;
    case 'toggle_multi':
      multiSelectMode = !multiSelectMode;
      if (multiSelectMode) showToast('多选已开启：点击其他干员可加入或移出当前编队');
      renderUI(true);
      break;
    case 'box_mode':
      boxSelectMode = !boxSelectMode;
      if (boxSelectMode) {
        selectedTool = null;
        view.setGhost(null, null, null, false);
        showToast('框选模式：在战场上拖拽框选多名干员');
      } else {
        view.setSelectionBox(null);
      }
      renderUI(true);
      break;
    case 'sel_melee': {
      const melee = sim.units.filter(u => u.alive && u.camp === 1 && !u.def.ranged);
      const alreadyAll = melee.length > 0
        && sim.selectedUnitIds.size === melee.length
        && melee.every(u => sim.selectedUnitIds.has(u.uid));
      sim.selectedUnitIds.clear();
      multiSelectMode = false;
      boxSelectMode = false;
      if (!alreadyAll) {
        melee.forEach(u => sim.selectedUnitIds.add(u.uid));
        showToast(`已选中全部 ${melee.length} 名近战干员`);
      }
      renderUI(true);
      break;
    }
    case 'sel_ranged': {
      const ranged = sim.units.filter(u => u.alive && u.camp === 1 && u.def.ranged);
      const alreadyAll = ranged.length > 0
        && sim.selectedUnitIds.size === ranged.length
        && ranged.every(u => sim.selectedUnitIds.has(u.uid));
      sim.selectedUnitIds.clear();
      multiSelectMode = false;
      boxSelectMode = false;
      if (!alreadyAll) {
        ranged.forEach(u => sim.selectedUnitIds.add(u.uid));
        showToast(`已选中全部 ${ranged.length} 名远程干员`);
      }
      renderUI(true);
      break;
    }
    case 'unlock_all':
      save.unlockedLevel = CAMPAIGN_LEVELS.length;
      saveProgress(save);
      showToast('已解锁全部 7 个剧情与生存关卡！');
      renderUI(true);
      break;
    default:
      break;
  }
});

// Canvas pointer interactions: multi-touch pinch-to-zoom, build/paint walls, demolish, rally troops, pan camera.
const canvas = view.renderer.domElement;
const activePointers = new Map();
let dragging = false;
let dragMode = null; // 'pan' | 'paint' | 'pinch' | 'box'
let lastDrag = { x: 0, y: 0 };
let boxStart = { x: 0, y: 0 };
let movedDist = 0;
let lastPaintedKey = '';
let pinchStartDist = 0;
let pinchStartZoom = 1;
let pinchMid = { x: 0, y: 0 };

function tryApplyToolAt(clientX, clientY) {
  if (!sim || !selectedTool) return;
  const hit = view.screenToGrid(clientX, clientY, false);
  if (!hit) return;
  const gx = Math.floor(hit.x), gy = Math.floor(hit.y);
  const key = `${gx},${gy}`;
  if (key === lastPaintedKey) return;
  lastPaintedKey = key;
  if (selectedTool === 'demolish') {
    const r = sim.demolishAt(gx, gy);
    if (r.ok) { showToast(`已拆除，返还 +${r.refund} 龙门币`); renderUI(true); }
  } else {
    const r = sim.buildStructure(selectedTool, gx, gy);
    if (!r.ok && movedDist < 8) showToast(r.reason);
    renderUI(true);
  }
}

function getPinchMetrics() {
  const pts = [...activePointers.values()];
  const dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y;
  return {
    dist: Math.max(12, Math.hypot(dx, dy)),
    mx: (pts[0].x + pts[1].x) * 0.5,
    my: (pts[0].y + pts[1].y) * 0.5,
  };
}

canvas.addEventListener('pointerdown', e => {
  audio.unlock();
  if (!sim || modal) return;
  try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 2) {
    // Switch seamlessly into two-finger pinch-to-zoom + pan!
    const pm = getPinchMetrics();
    pinchStartDist = pm.dist;
    pinchStartZoom = view.zoom;
    pinchMid = { x: pm.mx, y: pm.my };
    dragMode = 'pinch';
    dragging = true;
    movedDist = 999; // Never trigger tap/build on pinch release
    view.setSelectionBox(null);
    return;
  }
  if (activePointers.size > 2) return;

  dragging = true;
  movedDist = 0;
  lastPaintedKey = '';
  lastDrag = { x: e.clientX, y: e.clientY };
  boxStart = { x: e.clientX, y: e.clientY };
  const isPaintable = selectedTool && (selectedTool === 'demolish' || ['wall_wood', 'wall_stone', 'fence', 'pitch', 'pit'].includes(selectedTool));
  const wantsBox = !selectedTool && (e.pointerType !== 'mouse' || e.button === 0) && (boxSelectMode || e.shiftKey);
  dragMode = (e.button === 2 || e.button === 1) ? 'pan' : isPaintable ? 'paint' : wantsBox ? 'box' : 'pan';
  if (dragMode === 'paint') tryApplyToolAt(e.clientX, e.clientY);
});

canvas.addEventListener('pointermove', e => {
  if (!sim || modal) return;
  if (activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  if (dragging && dragMode === 'pinch' && activePointers.size >= 2) {
    const pm = getPinchMetrics();
    view.setZoom(pinchStartZoom * (pinchStartDist / pm.dist));
    const scale = 0.032 * view.zoom;
    view.panBy(-(pm.mx - pinchMid.x) * scale, -(pm.my - pinchMid.y) * scale);
    pinchMid = { x: pm.mx, y: pm.my };
    return;
  }
  if (dragging) {
    const dx = e.clientX - lastDrag.x, dy = e.clientY - lastDrag.y;
    movedDist += Math.hypot(dx, dy);
    lastDrag = { x: e.clientX, y: e.clientY };
    if (dragMode === 'pan') {
      const scale = 0.032 * view.zoom;
      view.panBy(-dx * scale, -dy * scale);
    } else if (dragMode === 'paint') {
      tryApplyToolAt(e.clientX, e.clientY);
    } else if (dragMode === 'box' && movedDist >= 8) {
      view.setSelectionBox(boxStart.x, boxStart.y, e.clientX, e.clientY);
    }
  }
  if (selectedTool && selectedTool !== 'demolish') {
    const hit = view.screenToGrid(e.clientX, e.clientY, false);
    if (hit) {
      const gx = Math.floor(hit.x), gy = Math.floor(hit.y);
      const check = sim.canBuildAt(selectedTool, gx, gy);
      view.setGhost(selectedTool, gx, gy, check.ok && sim.gold >= STRUCTURES[selectedTool].price);
    } else {
      view.setGhost(null, null, null, false);
    }
  } else {
    view.setGhost(null, null, null, false);
  }
});

function releasePointer(e) {
  activePointers.delete(e.pointerId);
  if (activePointers.size === 1 && dragMode === 'pinch') {
    const [pt] = activePointers.values();
    lastDrag = { x: pt.x, y: pt.y };
    dragMode = 'pan';
    return;
  }
  if (!dragging) return;
  const endedMode = dragMode;
  dragging = false;
  view.setSelectionBox(null);

  if (!sim || modal || endedMode === 'pinch') return;

  // Completed a tactical box-selection drag!
  if (endedMode === 'box' && movedDist >= 12) {
    const boxed = view.pickUnitsInScreenRect(sim, boxStart.x, boxStart.y, e.clientX, e.clientY, 1);
    boxSelectMode = false;
    if (!e.shiftKey && !multiSelectMode) sim.selectedUnitIds.clear();
    boxed.forEach(u => sim.selectedUnitIds.add(u.uid));
    renderUI(true);
    showToast(boxed.length > 0 ? `已框选 ${boxed.length} 名干员` : '框选区域内没有友方干员');
    return;
  }

  // Right-click tap cancels active tool, box mode, or unit selection!
  if (e.pointerType === 'mouse' && e.button === 2 && movedDist < 15) {
    if (selectedTool) {
      selectedTool = null;
      view.setGhost(null, null, null, false);
      renderUI(true);
    } else if (boxSelectMode) {
      boxSelectMode = false;
      renderUI(true);
    } else if (sim.selectedUnitIds.size > 0) {
      sim.selectedUnitIds.clear();
      multiSelectMode = false;
      renderUI(true);
    }
    return;
  }

  if (movedDist < 15 && (e.pointerType !== 'mouse' || e.button === 0)) {
    if (selectedTool && endedMode !== 'paint') {
      tryApplyToolAt(e.clientX, e.clientY);
    } else if (!selectedTool) {
      if (boxSelectMode) boxSelectMode = false;
      const selUnits = sim.units.filter(u => u.alive && u.camp === 1 && sim.selectedUnitIds.has(u.uid));
      const additive = Boolean(e.shiftKey || multiSelectMode);

      // Accurate 3D screen-space character picking (hits head, torso, and feet cleanly!).
      const allyHit = view.pickUnitAtScreen(sim, e.clientX, e.clientY, 1, 10);
      const enemyHit = view.pickUnitAtScreen(sim, e.clientX, e.clientY, 2, 8);
      const groundHit = view.screenToGrid(e.clientX, e.clientY, false);
      const gCell = groundHit ? sim.grid.cellAt(Math.floor(groundHit.x), Math.floor(groundHit.y)) : null;
      const hitEnemyStruct = Boolean(gCell && gCell.alive && gCell.camp === 2);

      // Prefer attack order if units are already selected and the tap lands squarely on an enemy/tent!
      const preferAttackOrder = selUnits.length > 0 && !additive
        && (hitEnemyStruct || (enemyHit && (!allyHit || enemyHit.score + 0.12 < allyHit.score)));

      if (allyHit && !preferAttackOrder) {
        const uid = allyHit.unit.uid;
        if (additive) {
          if (sim.selectedUnitIds.has(uid)) sim.selectedUnitIds.delete(uid);
          else sim.selectedUnitIds.add(uid);
        } else if (selUnits.length === 1 && sim.selectedUnitIds.has(uid)) {
          // Tapping the sole selected operator again cleanly deselects them!
          sim.selectedUnitIds.clear();
          multiSelectMode = false;
        } else {
          sim.selectedUnitIds.clear();
          sim.selectedUnitIds.add(uid);
        }
        renderUI(true);
        return;
      }

      if (selUnits.length === 0) {
        renderUI(true);
        showToast('请先点击选择干员，或用左下角【框选 / 近战 / 远程】编队');
        return;
      }

      // Issue move / attack order strictly to the currently selected operator(s)!
      const groundOnlySel = !selUnits.some(u => u.def.canClimbWall);
      const wallHit = view.screenToGrid(e.clientX, e.clientY, true);
      const isWallTopHit = Boolean(wallHit && sim.grid.isWallTop(Math.floor(wallHit.x), Math.floor(wallHit.y)));
      const hitWall = !groundOnlySel && isWallTopHit && !enemyHit && !hitEnemyStruct;
      const target = hitWall
        ? wallHit
        : enemyHit
          ? { x: enemyHit.unit.x, y: enemyHit.unit.y }
          : groundHit;
      if (target) {
        const n = sim.orderMove(target.x, target.y, { forceGround: groundOnlySel });
        if (n < 0) {
          showToast('备战阶段仅可在防线与沥青区布防，开战后方可出击敌营！');
        } else if (n > 0) {
          const actualWall = hitWall && selUnits.some(u => u.def.canClimbWall);
          view.showRally(target.x, target.y, actualWall);
          showToast(actualWall
            ? `${n} 名远程干员登上城墙调防`
            : `${n} 名干员向目标位置推进`);
        } else if (sim.lastOrderReason === 'gate_closed') {
          showToast('城门已关闭，请先点击左下角【门·关】开启通道！');
        } else {
          showToast('目标区域无法通行，请检查城门或周围建筑');
        }
      }
    }
  }
}

canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);

canvas.addEventListener('contextmenu', e => {
  e.preventDefault();
});

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  view.setZoom(view.zoom + Math.sign(e.deltaY) * 0.08);
}, { passive: false });

addEventListener('keydown', e => {
  if (e.code === 'Escape') {
    if (modal === 'campaign' || modal === 'armory') {
      modal = null;
      renderUI(true);
    } else if (selectedTool) {
      selectedTool = null;
      view.setGhost(null, null, null, false);
      renderUI(true);
    } else if (boxSelectMode || sim?.selectedUnitIds.size > 0) {
      boxSelectMode = false;
      multiSelectMode = false;
      view.setSelectionBox(null);
      sim?.selectedUnitIds.clear();
      renderUI(true);
    }
  } else if (modal) {
    return;
  } else if (e.code === 'Space') {
    e.preventDefault();
    if (sim?.activeDialog) {
      sim.activeDialog = briefingQueue.length ? briefingQueue.shift() : null;
    } else {
      paused = !paused;
    }
    renderUI(true);
  } else if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    keys.add(e.code);
  }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden) keys.clear(); });
addEventListener('resize', () => view.resize());

// Initialize Chapter 1 behind the Campaign Room modal so the live HD-2D battlefield is already visible!
await startOperation(0, false);
modal = 'campaign';
renderUI(true);

let lastTime = performance.now();
let uiAccum = 0;

view.renderer.setAnimationLoop(() => {
  const now = performance.now();
  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  // Keyboard camera panning.
  const panSpeed = 14 * rawDt * view.zoom;
  const kx = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  const kz = Number(keys.has('KeyS') || keys.has('ArrowDown')) - Number(keys.has('KeyW') || keys.has('ArrowUp'));
  if (kx || kz) view.panBy(kx * panSpeed, kz * panSpeed);

  const running = Boolean(sim && !paused && !modal && !loadingOperation);
  const simDt = running ? rawDt * speedMult : 0;
  if (running) {
    // Fixed sub-steps at 2x speed keep collision & projectiles rock-solid.
    if (speedMult > 1) {
      sim.update(simDt * 0.5);
      sim.update(simDt * 0.5);
    } else {
      sim.update(simDt);
    }
  }
  if (sim) {
    // Only show CAD wireframe zone guides while actively placing a building or trap!
    view.render(sim, rawDt, Boolean(selectedTool), simDt);
    uiAccum += rawDt;
    if (uiAccum >= 0.2) {
      uiAccum = 0;
      renderUI(false);
    }
  }
});

// Expose debug handle for automated browser verification.
globalThis.__siege = { get sim() { return sim; }, view, startOperation, save };
