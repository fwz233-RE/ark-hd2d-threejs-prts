// Core data tables for Arknights HD-2D Tactical Defense.
// Synthesizes tactical elevation walls/gates, pitch+firearrow,
// armor penetration, siege rams/catapults, buglers/tents, goldrate decay, magic tower CDs)
// with authentic Arknights story operations, Rhodes Island operators, and Reunion enemies.

export const GRID_W = 36;
export const GRID_H = 18;
export const PITCH_MIN_X = 11;
export const PITCH_MAX_X = 19;
export const BUILD_MIN_X = 18;
export const BUILD_MAX_X = 34;

export const KEEP_LEVELS = [
  { level: 1, name: '临时战术前哨', maxHp: 1800, upgradeCost: 260, popBonus: 10, defense: 10 },
  { level: 2, name: '罗德岛装甲哨站', maxHp: 2600, upgradeCost: 420, popBonus: 15, defense: 18 },
  { level: 3, name: '移动城市防卫堡垒', maxHp: 3600, upgradeCost: 620, popBonus: 20, defense: 26 },
  { level: 4, name: '罗德岛核心舰桥', maxHp: 4800, upgradeCost: 0, popBonus: 28, defense: 35 },
];

export const STAR_TIERS = {
  2: { stars: 2, label: '2★', name: '老兵', statMult: 0.96, costMult: 0.85, color: '#9eb8cf', hex: 0x9eb8cf, weight: 14 },
  3: { stars: 3, label: '3★', name: '精锐', statMult: 1.00, costMult: 0.85, color: '#58bfff', hex: 0x58bfff, weight: 34 },
  4: { stars: 4, label: '4★', name: '资深', statMult: 1.09, costMult: 1.00, color: '#b48cff', hex: 0xb48cff, weight: 30 },
  5: { stars: 5, label: '5★', name: '高阶', statMult: 1.20, costMult: 1.25, color: '#f5c71a', hex: 0xf5c71a, weight: 16 },
  6: { stars: 6, label: '6★', name: '顶尖', statMult: 1.34, costMult: 1.55, color: '#ff7d26', hex: 0xff7d26, weight: 8 },
};

// Complete Arknights recruitable operator roster categorized by troop role & star rarity.
// Every single operator carries an authentic Arknights talent / auto-skill so drawing
// different operators genuinely changes battlefield tactics!
export const OPERATOR_ROSTER = [
  // 速射弓手 / 弓兵 (kroos role) — 10 unique bow & crossbow operators
  {
    opId: 'char_503_rang', name: '巡林者', role: 'kroos', stars: 2, title: '老练长弓手', vfxStyle: 'bow', accentColor: 0xffe08a,
    talent: { name: '对空老手', desc: '射程 +12%，攻击稳健不易失手', rangeMult: 1.12 },
  },
  {
    opId: 'char_124_kroos', name: '克洛丝', role: 'kroos', stars: 3, title: '速射连弩', vfxStyle: 'bow', accentColor: 0xffe49c,
    talent: { name: '二连射', desc: '每 4 箭触发 1.65× 暴击连射', everyN: 4, kind: 'crit_burst', dmgMult: 1.65, callout: '在这里哦!' },
  },
  {
    opId: 'char_211_adnach', name: '安德切尔', role: 'kroos', stars: 3, title: '拉特兰弩手', vfxStyle: 'bow', accentColor: 0xdcf0ff,
    talent: { name: '短点射', desc: '破甲 +15%，优先精准打击远程敌军', armorPenAdd: 0.15 },
  },
  {
    opId: 'char_126_shotst', name: '流星', role: 'kroos', stars: 4, title: '森林长弓', vfxStyle: 'bow', accentColor: 0x9df0a0,
    talent: { name: '碎甲箭', desc: '每次射击附带 35% 破甲穿透', armorPenAdd: 0.35 },
  },
  {
    opId: 'char_190_clour', name: '红云', role: 'kroos', stars: 4, title: '荒野猎弓', vfxStyle: 'bow', accentColor: 0xff9a6c,
    talent: { name: '双箭速射', desc: '攻速提升 14%，每 3 箭同时射中 2 名敌人', cdMult: 0.86, everyN: 3, kind: 'multi_shot', targets: 2, dmgMult: 1.15, callout: '齐射!' },
  },
  {
    opId: 'char_204_platnm', name: '白金', role: 'kroos', stars: 5, title: '无胄盟长弓', vfxStyle: 'holy_bow', accentColor: 0xe6f7ff,
    talent: { name: '天马视域', desc: '射程 +22%，拉满强弓伤害 +24%', rangeMult: 1.22, atkMult: 1.24 },
  },
  {
    opId: 'char_129_bluep', name: '蓝毒', role: 'kroos', stars: 5, title: '神经毒弩', vfxStyle: 'poison_arrow', accentColor: 0x52f2c8,
    talent: { name: '二重射击·毒', desc: '常驻双目标齐射并施加持续法术毒伤', multiTargets: 2, poisonDps: 24, poisonDur: 3.0 },
  },
  {
    opId: 'char_367_swllow', name: '灰喉', role: 'kroos', stars: 5, title: '疾风燕弩', vfxStyle: 'bow', accentColor: 0x8ce2ff,
    talent: { name: '回流连射', desc: '攻速大幅提升 22%，每 4 次爆发暴击', cdMult: 0.78, everyN: 4, kind: 'crit_burst', dmgMult: 1.8, callout: '燕群回流!' },
  },
  {
    opId: 'char_332_archet', name: '空弦', role: 'kroos', stars: 6, title: '兰登圣弓', vfxStyle: 'holy_bow', accentColor: 0xffd666,
    talent: { name: '兰登箭雨', desc: '常驻 2 目标连射，每 4 箭触发 3 目标圣光暴击齐射', multiTargets: 2, everyN: 4, kind: 'multi_shot', targets: 3, dmgMult: 1.6, callout: '兰登箭雨!' },
  },
  {
    opId: 'char_4055_bgsnow', name: '鸿雪', role: 'kroos', stars: 6, title: '雪境猎弩', vfxStyle: 'holy_bow', accentColor: 0xff94b8,
    talent: { name: '雪境狙杀', desc: '每 3 箭射出 1.95× 高穿甲猎杀重箭（65% 破甲）', everyN: 3, kind: 'pierce_shot', dmgMult: 1.95, armorPen: 0.65, callout: '雪境狙杀!' },
  },

  // 破甲重弩 (prove role) — 6 unique heavy armor-piercing crossbow / ballista operators
  {
    opId: 'char_366_acdrop', name: '酸糖', role: 'prove', stars: 4, title: '滑板重弩', vfxStyle: 'heavy_bolt', accentColor: 0x9cf05a,
    talent: { name: '疾速上弦', desc: '重弩攻速 +16%，压制中近程重甲', cdMult: 0.84 },
  },
  {
    opId: 'char_145_prove', name: '普罗旺斯', role: 'prove', stars: 5, title: '杀戮重弩', vfxStyle: 'heavy_bolt', accentColor: 0x66e6ff,
    talent: { name: '杀戮嗅觉', desc: '对生命低于 75% 的目标暴击 1.75× 伤害', executeThreshold: 0.75, executeMult: 1.75 },
  },
  {
    opId: 'char_219_meteo', name: '陨星', role: 'prove', stars: 5, title: '爆裂榴弹弩', vfxStyle: 'explosive_bolt', accentColor: 0xff8040, fireAttack: true,
    talent: { name: '高爆榴弹', desc: '箭矢命中触发 2.2 格火焰爆炸溅射', splash: 2.2 },
  },
  {
    opId: 'char_158_milu', name: '守林人', role: 'prove', stars: 5, title: '远距狙击弩', vfxStyle: 'heavy_bolt', accentColor: 0x8ef5a8,
    talent: { name: '裂地轰炸', desc: '射程 +22%，每 4 箭召唤炮击轰炸敌群', rangeMult: 1.22, everyN: 4, kind: 'aoe_blast', radius: 2.6, dmgMult: 1.75, callout: '裂地轰炸!' },
  },
  {
    opId: 'char_340_shwaz', name: '黑', role: 'prove', stars: 6, title: '战术穿甲弩', vfxStyle: 'heavy_bolt', accentColor: 0xff5a68,
    talent: { name: '战术终结', desc: '每 3 箭射出 100% 破甲的 2.15× 终结重弩', everyN: 3, kind: 'pierce_shot', dmgMult: 2.15, armorPen: 1.0, callout: '战术终结!' },
  },
  {
    opId: 'char_197_poca', name: '早露', role: 'prove', stars: 6, title: '攻城捕鲸弩', vfxStyle: 'heavy_bolt', accentColor: 0x6ecbff,
    talent: { name: '雪崩捕鲸', desc: '射程 +18%，对重甲/Boss 造成 1.65× 伤害并强力减速', rangeMult: 1.18, heavyMult: 1.65, slowDur: 2.8 },
  },

  // 先锋轻兵 (fang role) — 8 unique vanguard operators
  {
    opId: 'char_123_fang', name: '芬', role: 'fang', stars: 3, title: '预备先锋', vfxStyle: 'spear', accentColor: 0x80d8ff,
    talent: { name: '冲锋号令', desc: '每次击杀额外回复 +8 龙门币', killGold: 8 },
  },
  {
    opId: 'char_240_wyvern', name: '香草', role: 'fang', stars: 3, title: '黑钢长矛', vfxStyle: 'spear', accentColor: 0xa8f0c6,
    talent: { name: '黑钢突刺', desc: '攻击 +12%，击杀回复 +6 龙门币', atkMult: 1.12, killGold: 6 },
  },
  {
    opId: 'char_192_falco', name: '翎羽', role: 'fang', stars: 3, title: '拉特兰戟兵', vfxStyle: 'spear', accentColor: 0xffe299,
    talent: { name: '速攻战戟', desc: '攻速 +15%，击杀回复 +10 龙门币', cdMult: 0.85, killGold: 10 },
  },
  {
    opId: 'char_149_scave', name: '清道夫', role: 'fang', stars: 4, title: '荒原游刃', vfxStyle: 'slash', accentColor: 0xc299ff,
    talent: { name: '荒原掠夺', desc: '攻击 +16%，击杀额外掠夺 +12 龙门币', atkMult: 1.16, killGold: 12 },
  },
  {
    opId: 'char_198_blackd', name: '讯使', role: 'fang', stars: 4, title: '喀兰双刀', vfxStyle: 'slash', accentColor: 0x99d6ff,
    talent: { name: '喀兰护卫', desc: '防御 +28%，击杀回复 +10 龙门币', defMult: 1.28, killGold: 10 },
  },
  {
    opId: 'char_102_texas', name: '德克萨斯', role: 'fang', stars: 5, title: '剑雨先锋', vfxStyle: 'flame_slash', accentColor: 0xff8844,
    talent: { name: '剑雨', desc: '每 4 次攻击降下范围法术剑雨，冻结敌军并产 +25 币', everyN: 4, kind: 'sword_rain', radius: 3.2, dmgMult: 2.2, freezeDur: 2.0, bonusGold: 25, callout: '剑雨!' },
  },
  {
    opId: 'char_115_headbr', name: '凛冬', role: 'fang', stars: 5, title: '乌萨斯战斧', vfxStyle: 'slash', accentColor: 0xff6262,
    talent: { name: '乌萨斯战吼', desc: '防御 +20%，每 4 次攻击振奋战意产出 +22 龙门币', defMult: 1.2, everyN: 4, kind: 'war_cry', radius: 2.4, dmgMult: 1.7, bonusGold: 22, callout: '乌萨斯战吼!' },
  },
  {
    opId: 'char_112_siege', name: '推进之王', role: 'fang', stars: 6, title: '格拉斯哥战锤', vfxStyle: 'shield', accentColor: 0xffc842,
    talent: { name: '跃空锤', desc: '每 3 次攻击范围重锤 2.4× 破甲AOE并产 +20 龙门币', everyN: 3, kind: 'aoe_slash', radius: 2.8, dmgMult: 2.4, armorPen: 0.55, bonusGold: 20, callout: '跃空锤!' },
  },

  // 近卫剑士 (melan role) — 8 unique guard operators
  {
    opId: 'char_208_melan', name: '玫兰莎', role: 'melan', stars: 3, title: '维多利亚剑圣', vfxStyle: 'slash', accentColor: 0xe6f0ff,
    talent: { name: '剑圣专精', desc: '攻击 +14%，高额单体斩杀', atkMult: 1.14 },
  },
  {
    opId: 'char_283_midn', name: '月见夜', role: 'melan', stars: 3, title: '东国法剑', vfxStyle: 'frost_slash', accentColor: 0xa8c8ff,
    talent: { name: '法术剑气', desc: '攻击转为法术伤害并获得中距射程', damageType: 'arts', rangeAdd: 1.0 },
  },
  {
    opId: 'char_130_doberm', name: '杜宾', role: 'melan', stars: 4, title: '罗德岛教官', vfxStyle: 'spear', accentColor: 0xffbe66,
    talent: { name: '实战督导', desc: '射程 +0.8，每 4 次挥鞭鼓舞自身恢复 12% 生命', rangeAdd: 0.8, everyN: 4, kind: 'self_heal_strike', dmgMult: 1.5, healRatio: 0.12, callout: '振作起来!' },
  },
  {
    opId: 'char_193_frostl', name: '霜叶', role: 'melan', stars: 4, title: '寒霜战戟', vfxStyle: 'frost_slash', accentColor: 0x70ecff,
    talent: { name: '寒霜剑气', desc: '中距冰戟斩击（射程 +1.2）并大幅减速敌军', rangeAdd: 1.2, slowDur: 2.5 },
  },
  {
    opId: 'char_140_whitew', name: '拉普兰德', role: 'melan', stars: 5, title: '叙拉古狼刃', vfxStyle: 'frost_slash', accentColor: 0xd6e6ff,
    talent: { name: '狼魂双斩', desc: '远程法术剑气（射程 3.4）并同时斩击 2 名敌军', damageType: 'arts', rangeAdd: 1.9, multiTargets: 2 },
  },
  {
    opId: 'char_143_ghost', name: '幽灵鲨', role: 'melan', stars: 5, title: '深海电锯', vfxStyle: 'flame_slash', accentColor: 0xff5a7a,
    talent: { name: '深海自愈', desc: '范围锯切周围敌军且每秒持续自愈 22 点生命', splash: 1.9, selfRegen: 22 },
  },
  {
    opId: 'char_172_svrash', name: '银灰', role: 'melan', stars: 6, title: '真银斩盟主', vfxStyle: 'frost_slash', accentColor: 0xe8f6ff,
    talent: { name: '真银斩', desc: '中距领主剑气，每 4 次攻击斩出大范围 2.5× 破甲真银斩', rangeAdd: 1.4, everyN: 4, kind: 'truesilver', radius: 4.0, dmgMult: 2.5, armorPen: 0.7, callout: '真银斩!' },
  },
  {
    opId: 'char_350_surtr', name: '史尔特尔', role: 'melan', stars: 6, title: '莱万汀魔剑', vfxStyle: 'flame_slash', accentColor: 0xff4c22, fireAttack: true,
    talent: { name: '黄昏·莱万汀', desc: '攻击造成范围烈焰法伤，每 3 剑爆发 2.3× 熔岩横扫', damageType: 'arts', splash: 2.1, everyN: 3, kind: 'twilight', radius: 3.1, dmgMult: 2.3, callout: '莱万汀!' },
  },

  // 重装盾卫 (beagle role) — 8 unique defender operators
  {
    opId: 'char_122_beagle', name: '米格鲁', role: 'beagle', stars: 3, title: '预备盾卫', vfxStyle: 'shield', accentColor: 0xa8d8ff,
    talent: { name: '防御强化', desc: '防御力额外 +18%，稳固前排防线', defMult: 1.18 },
  },
  {
    opId: 'char_209_ardign', name: '卡缇', role: 'beagle', stars: 3, title: '莱塔尼亚重盾', vfxStyle: 'shield', accentColor: 0xffc880,
    talent: { name: '战地自救', desc: '生命 +15%，每秒持续自愈 14 点生命', hpMult: 1.15, selfRegen: 14 },
  },
  {
    opId: 'char_150_snakek', name: '蛇屠箱', role: 'beagle', stars: 4, title: '铁龟壁垒', vfxStyle: 'shield', accentColor: 0x7ce6b0,
    talent: { name: '壳状防御', desc: '超高防御 +35% 且每秒自愈 18 点生命', defMult: 1.35, selfRegen: 18 },
  },
  {
    opId: 'char_196_sunbr', name: '古米', role: 'beagle', stars: 4, title: '乌萨斯护盾', vfxStyle: 'shield', accentColor: 0xffb366,
    talent: { name: '食粮补给', desc: '持续为周围 2.8 格友军每秒恢复 18 点生命', healAura: { radius: 2.8, hps: 18 } },
  },
  {
    opId: 'char_148_nearl', name: '临光', role: 'beagle', stars: 5, title: '耀光铁锤', vfxStyle: 'shield', accentColor: 0xffe478,
    talent: { name: '急救光环', desc: '持续为周围 3.2 格友军每秒恢复 26 点生命', healAura: { radius: 3.2, hps: 26 } },
  },
  {
    opId: 'char_107_liskam', name: '雷蛇', role: 'beagle', stars: 5, title: '雷电盾枪', vfxStyle: 'frost_slash', accentColor: 0x6ce8ff,
    talent: { name: '反击电弧', desc: '中距雷枪攻击，每 3 次释放电弧法伤并减速敌群', rangeAdd: 1.0, everyN: 3, kind: 'arc_lightning', radius: 2.8, dmgMult: 2.0, callout: '反击电弧!' },
  },
  {
    opId: 'char_136_hsguma', name: '星熊', role: 'beagle', stars: 6, title: '般若鬼盾', vfxStyle: 'shield', accentColor: 0x52f298,
    talent: { name: '力之锯·荆棘', desc: '防御 +40%，受击反弹 45% 物理伤害并每 3 次般若旋锯AOE', defMult: 1.4, thorns: 0.45, everyN: 3, kind: 'aoe_slash', radius: 2.3, dmgMult: 2.1, armorPen: 0.4, callout: '力之锯!' },
  },
  {
    opId: 'char_202_demkni', name: '塞雷娅', role: 'beagle', stars: 6, title: '钙质化壁垒', vfxStyle: 'shield', accentColor: 0xe0f5ff,
    talent: { name: '钙质化急救', desc: '周围 3.8 格友军每秒回复 38 生命，且迟滞周边敌军', healAura: { radius: 3.8, hps: 38 }, slowAura: 3.8 },
  },

  // 突击骑警 (grani role) — 6 unique charger / lance knight operators
  {
    opId: 'char_290_vigna', name: '红豆', role: 'grani', stars: 4, title: '突击红枪', vfxStyle: 'spear', accentColor: 0xff6262,
    talent: { name: '槌音暴击', desc: '每 3 次攻击触发 1.9× 高爆长枪突刺，击杀 +12 币', killGold: 12, everyN: 3, kind: 'crit_burst', dmgMult: 1.9, callout: '槌音!' },
  },
  {
    opId: 'char_220_grani', name: '格拉尼', role: 'grani', stars: 5, title: '维多利亚骑警', vfxStyle: 'spear', accentColor: 0x6be0ff,
    talent: { name: '永不后退', desc: '防御 +25%，对攻城器械与传令兵造成巨额斩首伤害', defMult: 1.25, killGold: 14 },
  },
  {
    opId: 'char_261_sddrag', name: '苇草', role: 'grani', stars: 5, title: '炎枪突骑', vfxStyle: 'flame_slash', accentColor: 0xff7038, fireAttack: true,
    talent: { name: '灼魂炎枪', desc: '长枪附带法术火焰伤害，击杀回复 +18 龙门币', damageType: 'arts', killGold: 18 },
  },
  {
    opId: 'char_496_wildmn', name: '野鬃', role: 'grani', stars: 5, title: '红松枪骑', vfxStyle: 'spear', accentColor: 0xff8052,
    talent: { name: '疾驰冲锋', desc: '移速 +18%，每 3 次突刺范围击退穿甲', speedMult: 1.18, everyN: 3, kind: 'aoe_slash', radius: 2.2, dmgMult: 1.85, armorPen: 0.5, callout: '红松冲锋!' },
  },
  {
    opId: 'char_222_bpipe', name: '风笛', role: 'grani', stars: 6, title: '闭膛破城矛', vfxStyle: 'spear', accentColor: 0xffaa44, fireAttack: true,
    talent: { name: '闭膛连发', desc: '每 3 次触发 2.35× 炽热破城矛连击（70% 破甲），击杀 +20 币', killGold: 20, everyN: 3, kind: 'pierce_shot', dmgMult: 2.35, armorPen: 0.7, callout: '闭膛连发!' },
  },
  {
    opId: 'char_420_flamtl', name: '焰尾', role: 'grani', stars: 6, title: '红松骑士团长', vfxStyle: 'flame_slash', accentColor: 0xff5a36,
    talent: { name: '红松闪避', desc: '35% 概率闪避物理伤害，每 3 剑触发烈焰双斩', dodge: 0.35, everyN: 3, kind: 'aoe_slash', radius: 2.5, dmgMult: 2.1, armorPen: 0.45, callout: '焰心斩!' },
  },

  // 罗德岛术师 (amiya role) — 8 unique caster operators
  {
    opId: 'char_121_lava', name: '炎熔', role: 'amiya', stars: 3, title: '炎爆术师', vfxStyle: 'arts_fire', accentColor: 0xff6a28, fireAttack: true,
    talent: { name: '范围炎爆', desc: '火焰法球落地触发 1.7 格范围溅射', splash: 1.7 },
  },
  {
    opId: 'char_210_stward', name: '史都华德', role: 'amiya', stars: 3, title: '破甲术师', vfxStyle: 'arts_frost', accentColor: 0x80d4ff,
    talent: { name: '专攻重甲', desc: '对重装/攻坚手/Boss 法术伤害提升 30%', heavyMult: 1.3 },
  },
  {
    opId: 'char_141_nights', name: '夜烟', role: 'amiya', stars: 4, title: '暗蚀术师', vfxStyle: 'arts_dark', accentColor: 0xb185ff,
    talent: { name: '暗影穿透', desc: '攻速 +14%，法球附带减速诅咒', cdMult: 0.86, slowDur: 2.0 },
  },
  {
    opId: 'char_109_fmout', name: '远山', role: 'amiya', stars: 4, title: '占星术师', vfxStyle: 'arts_frost', accentColor: 0x99d6ff,
    talent: { name: '命运星落', desc: '常驻双目标冰星法术轰击并减速', multiTargets: 2, slowDur: 2.2 },
  },
  {
    opId: 'char_002_amiya', name: '阿米娅', role: 'amiya', stars: 5, title: '罗德岛领袖', vfxStyle: 'arts_dark', accentColor: 0x9b7aff,
    talent: { name: '精神爆发', desc: '每 4 次施法连射 3 枚高能暗蚀源石法球', everyN: 4, kind: 'multi_shot', targets: 3, dmgMult: 1.45, callout: '精神爆发!' },
  },
  {
    opId: 'char_166_skfire', name: '天火', role: 'amiya', stars: 5, title: '天坠之火', vfxStyle: 'arts_fire', accentColor: 0xff5222, fireAttack: true,
    talent: { name: '天坠之火', desc: '陨石法球常驻 2.0 格范围灼烧，每 4 次召唤炽焰天坠', splash: 2.0, everyN: 4, kind: 'volcano', radius: 3.0, dmgMult: 1.8, callout: '天坠之火!' },
  },
  {
    opId: 'char_180_amgoat', name: '艾雅法拉', role: 'amiya', stars: 6, title: '火山天灾术师', vfxStyle: 'arts_fire', accentColor: 0xff6622, fireAttack: true,
    talent: { name: '火山喷发', desc: '常驻范围熔岩溅射，每 4 次施法引爆 3.5 格 2.2× 火山天灾', splash: 1.7, everyN: 4, kind: 'volcano', radius: 3.5, dmgMult: 2.2, callout: '火山喷发!' },
  },
  {
    opId: 'char_134_ifrit', name: '伊芙利特', role: 'amiya', stars: 6, title: '莱茵灼地炎魔', vfxStyle: 'arts_fire', accentColor: 0xff3b18, fireAttack: true,
    talent: { name: '灼地炎流', desc: '每次攻击喷射直线穿透烈焰，同时焚烧沿途全部敌人', linePierce: true, splash: 1.8 },
  },
];

export const OPERATOR_BY_ID = Object.fromEntries(OPERATOR_ROSTER.map(op => [op.opId, op]));

export const ALLIED_UNITS = {
  chen: {
    id: 'chen', spriteId: 'char_1050_chen3', name: '赤刃明霄陈', title: '近卫指挥官', stars: 6,
    hero: true, ranged: false, canClimbWall: false, cost: 0, pop: 0, unlockLevel: 1,
    maxHp: 920, attack: 95, defense: 26, res: 15, speed: 1.58, range: 1.5, cd: 1.05,
    damageType: 'physical', armorPen: 0.35, worldHeight: 1.72, vfxStyle: 'flame_slash', accentColor: 0xff3b52,
    talent: { name: '赤霄·绝影', desc: '主动释放大范围 3.6× 破甲剑气，平时高破甲斩击' },
    skill: { name: '赤霄·绝影', cd: 24, radius: 3.2, dmgMult: 3.6, armorPen: 0.85 },
  },
  angel: {
    id: 'angel', spriteId: 'char_1041_angel2', name: '新约能天使', title: '英雄狙击', stars: 6,
    hero: true, ranged: true, canClimbWall: true, fireArrow: true, cost: 0, pop: 0, unlockLevel: 2,
    maxHp: 560, attack: 48, defense: 12, res: 10, speed: 1.52, range: 9.2, cd: 0.55,
    damageType: 'physical', armorPen: 0.25, worldHeight: 1.68, projectile: 'bullet', vfxStyle: 'holy_bow', accentColor: 0x7df8ff,
    talent: { name: '过载模式', desc: '极速弹幕倾泻，每 5 次射击触发双目标超频扫射', everyN: 5, kind: 'multi_shot', targets: 2, dmgMult: 1.5, callout: '过载扫射!' },
  },
  shu: {
    id: 'shu', spriteId: 'char_2025_shu', name: '黍', title: '英雄重装', stars: 6,
    hero: true, ranged: false, canClimbWall: false, cost: 0, pop: 0, unlockLevel: 3,
    maxHp: 1450, attack: 68, defense: 46, res: 25, speed: 1.30, range: 1.5, cd: 1.25,
    damageType: 'physical', armorPen: 0.2, worldHeight: 1.70, vfxStyle: 'shield', accentColor: 0x56f0b0,
    talent: { name: '化境播秧', desc: '周围 3.5 格全部友军每秒恢复 36 点生命' },
    healAura: { radius: 3.5, hps: 36 },
  },
  cello: {
    id: 'cello', spriteId: 'char_245_cello', name: '塑心', title: '英雄法术', stars: 6,
    hero: true, ranged: true, canClimbWall: true, cost: 0, pop: 0, unlockLevel: 4,
    maxHp: 580, attack: 78, defense: 14, res: 30, speed: 1.34, range: 8.6, cd: 1.35,
    damageType: 'arts', armorPen: 0, slow: 0.35, splash: 1.6, worldHeight: 1.68, projectile: 'arts', vfxStyle: 'arts_dark', accentColor: 0xd4a4ff,
    talent: { name: '无词安魂曲', desc: '范围法术乐音轰击并迟滞敌阵 35%' },
  },
  fang: {
    id: 'fang', spriteId: 'char_123_fang', name: '先锋轻兵', title: 'VANGUARD',
    ranged: false, canClimbWall: false, cost: 28, pop: 1, unlockLevel: 1,
    maxHp: 170, attack: 26, defense: 12, res: 0, speed: 1.56, range: 1.4, cd: 1.05,
    damageType: 'physical', armorPen: 0.05, worldHeight: 1.48, vfxStyle: 'spear', accentColor: 0x80d8ff,
  },
  melan: {
    id: 'melan', spriteId: 'char_208_melan', name: '近卫剑士', title: 'GUARD',
    ranged: false, canClimbWall: false, cost: 55, pop: 1, unlockLevel: 1,
    maxHp: 320, attack: 62, defense: 14, res: 0, speed: 1.42, range: 1.45, cd: 1.15,
    damageType: 'physical', armorPen: 0.15, worldHeight: 1.50, vfxStyle: 'slash', accentColor: 0xe6f0ff,
  },
  beagle: {
    id: 'beagle', spriteId: 'char_122_beagle', name: '重装盾卫', title: 'DEFENDER',
    ranged: false, canClimbWall: false, cost: 75, pop: 1, unlockLevel: 1,
    maxHp: 520, attack: 34, defense: 34, res: 10, speed: 1.24, range: 1.35, cd: 1.3,
    damageType: 'physical', armorPen: 0.05, worldHeight: 1.50, vfxStyle: 'shield', accentColor: 0xa8d8ff,
  },
  grani: {
    id: 'grani', spriteId: 'char_220_grani', name: '突击骑警', title: 'CHARGER',
    ranged: false, canClimbWall: false, cavalry: true, cost: 115, pop: 2, unlockLevel: 2,
    maxHp: 460, attack: 74, defense: 24, res: 10, speed: 1.98, range: 1.55, cd: 1.05,
    damageType: 'physical', armorPen: 0.25, antiSiegeMult: 1.6, worldHeight: 1.55, vfxStyle: 'spear', accentColor: 0x6be0ff,
  },
  kroos: {
    id: 'kroos', spriteId: 'char_124_kroos', name: '速射弓手', title: 'ARCHER',
    ranged: true, canClimbWall: true, fireArrow: true, cost: 70, pop: 1, unlockLevel: 1,
    maxHp: 145, attack: 26, defense: 6, res: 0, speed: 1.38, range: 8.6, cd: 0.95,
    damageType: 'physical', armorPen: 0.05, worldHeight: 1.48, projectile: 'arrow', vfxStyle: 'bow', accentColor: 0xffe49c,
  },
  prove: {
    id: 'prove', spriteId: 'char_145_prove', name: '破甲重弩', title: 'CROSSBOW',
    ranged: true, canClimbWall: true, cost: 145, pop: 2, unlockLevel: 2,
    maxHp: 210, attack: 92, defense: 10, res: 0, speed: 1.30, range: 8.2, cd: 1.75,
    damageType: 'physical', armorPen: 0.80, bypassArrowResist: true, worldHeight: 1.52, projectile: 'bolt', vfxStyle: 'heavy_bolt', accentColor: 0x66e6ff,
  },
  amiya: {
    id: 'amiya', spriteId: 'char_002_amiya', name: '罗德岛术师', title: 'CASTER',
    ranged: true, canClimbWall: true, cost: 155, pop: 2, unlockLevel: 3,
    maxHp: 195, attack: 82, defense: 8, res: 25, speed: 1.32, range: 7.8, cd: 1.45,
    damageType: 'arts', armorPen: 0, worldHeight: 1.52, projectile: 'arts', vfxStyle: 'arts_dark', accentColor: 0x9b7aff,
  },
};

export const ENEMY_UNITS = {
  slime: {
    id: 'slime', spriteId: 'enemy_1007_slime', name: '源石虫',
    maxHp: 68, attack: 14, defense: 4, res: 0, speed: 1.42, range: 1.1, cd: 1.0,
    bounty: 18, worldHeight: 0.95,
  },
  gopro: {
    id: 'gopro', spriteId: 'enemy_1000_gopro', name: '猎狗',
    maxHp: 110, attack: 24, defense: 6, res: 0, speed: 2.28, range: 1.15, cd: 0.9,
    bounty: 26, worldHeight: 1.05,
  },
  mob: {
    id: 'mob', spriteId: 'enemy_1027_mob', name: '整合运动暴徒',
    maxHp: 140, attack: 26, defense: 10, res: 0, speed: 1.65, range: 1.25, cd: 1.15,
    bounty: 28, worldHeight: 1.45,
  },
  nsabr: {
    id: 'nsabr', spriteId: 'enemy_1002_nsabr', name: '整合运动士兵',
    maxHp: 210, attack: 38, defense: 16, res: 5, speed: 1.28, range: 1.3, cd: 1.2,
    bounty: 40, worldHeight: 1.48,
  },
  ncbow: {
    id: 'ncbow', spriteId: 'enemy_1003_ncbow', name: '整合运动弩手',
    ranged: true, maxHp: 145, attack: 26, defense: 8, res: 0, speed: 1.22, range: 7.4, cd: 1.7,
    bounty: 50, worldHeight: 1.48, projectile: 'enemy_arrow',
  },
  bslime: {
    id: 'bslime', spriteId: 'enemy_1021_bslime', name: '高能源石虫',
    maxHp: 135, attack: 18, defense: 6, res: 0, speed: 1.48, range: 1.15, cd: 1.1,
    explode: { radius: 2.2, damage: 140, wallMult: 1.8 }, bounty: 48, worldHeight: 1.05,
  },
  shield: {
    id: 'shield', spriteId: 'enemy_1006_shield', name: '重装防御者',
    maxHp: 460, attack: 48, defense: 50, res: 5, arrowResist: 0.65, speed: 1.06, range: 1.3, cd: 1.55,
    bounty: 85, worldHeight: 1.62,
  },
  hammer: {
    // Arknights equivalent of Battering Ram: colossal defense, ignores arrows, smashes walls/gates.
    id: 'hammer', spriteId: 'enemy_1045_hammer', name: '粉碎攻坚手',
    siegeWall: true, maxHp: 680, attack: 42, defense: 115, res: 10, arrowResist: 0.85, wallDmgMult: 4.5,
    speed: 0.94, range: 1.5, cd: 2.3, bounty: 180, worldHeight: 1.85,
  },
  mortar: {
    // Arknights equivalent of Catapult: bombards walls & towers from outside archer cover.
    id: 'mortar', spriteId: 'enemy_1082_soticn', name: '游击队迫击炮兵',
    ranged: true, siegeRanged: true, maxHp: 340, attack: 62, defense: 32, res: 10, arrowResist: 0.45,
    wallDmgMult: 2.6, splash: 1.8, speed: 0.96, range: 13.5, cd: 4.2, bounty: 240, worldHeight: 1.62,
    projectile: 'mortar',
  },
  herald: {
    // Arknights equivalent of Bugler: high bounty + buffs nearby Reunion attack/defense.
    id: 'herald', spriteId: 'enemy_1080_sotidp', name: '游击队传令兵',
    herald: true, maxHp: 220, attack: 16, defense: 12, res: 15, speed: 1.08, range: 2.0, cd: 2.4,
    aura: { radius: 6.5, atkMult: 0.25, defAdd: 14 }, bounty: 450, worldHeight: 1.58,
  },
  lancer: {
    id: 'lancer', spriteId: 'enemy_1072_dlancer', name: '萨卡兹穿刺手',
    maxHp: 540, attack: 88, defense: 26, res: 20, arrowResist: 0.35, speed: 2.42, range: 1.5, cd: 1.35,
    bounty: 145, worldHeight: 1.66,
  },
  sotihd: {
    id: 'sotihd', spriteId: 'enemy_1081_sotisd', name: '游击队盾卫',
    maxHp: 960, attack: 74, defense: 74, res: 15, arrowResist: 0.78, speed: 1.02, range: 1.4, cd: 1.7,
    bounty: 190, worldHeight: 1.75,
  },
  crowns: {
    id: 'crowns', spriteId: 'enemy_1502_crowns', name: '弑君者', boss: true,
    maxHp: 1850, attack: 85, defense: 28, res: 25, arrowResist: 0.3, speed: 1.92, range: 1.5, cd: 1.25,
    bounty: 550, worldHeight: 1.95, bossSkill: { kind: 'dash', cd: 9 },
  },
  skulsr: {
    id: 'skulsr', spriteId: 'enemy_1500_skulsr', name: '碎骨', boss: true,
    ranged: true, maxHp: 2450, attack: 95, defense: 36, res: 15, arrowResist: 0.4, wallDmgMult: 2.0,
    splash: 1.8, speed: 1.15, range: 8.2, cd: 2.1, bounty: 750, worldHeight: 1.98, projectile: 'mortar',
  },
  frstar: {
    id: 'frstar', spriteId: 'enemy_1505_frstar', name: '霜星', boss: true,
    ranged: true, damageType: 'arts', maxHp: 3100, attack: 98, defense: 32, res: 45, arrowResist: 0.35,
    fireVuln: 1.65, speed: 0.96, range: 7.5, cd: 1.9, bounty: 950, worldHeight: 2.02,
    projectile: 'ice', bossSkill: { kind: 'frost', cd: 11, radius: 4.5 },
  },
  faust: {
    id: 'faust', spriteId: 'enemy_1508_faust', name: '浮士德', boss: true,
    ranged: true, maxHp: 3300, attack: 135, defense: 35, res: 25, arrowResist: 0.45, armorPen: 0.6,
    speed: 1.04, range: 12.2, cd: 2.2, bounty: 1100, worldHeight: 2.02, projectile: 'purple_bolt',
  },
  patrt: {
    id: 'patrt', spriteId: 'enemy_1506_patrt', name: '爱国者', boss: true,
    maxHp: 5600, attack: 155, defense: 96, res: 30, arrowResist: 0.85, wallDmgMult: 2.5,
    speed: 0.82, range: 1.9, cd: 1.95, bounty: 1600, worldHeight: 2.38,
    aura: { radius: 8, atkMult: 0.25, defAdd: 18 },
  },
  bsnake: {
    id: 'bsnake', spriteId: 'enemy_1515_bsnake', name: '“不死的黑蛇”塔露拉', boss: true,
    ranged: true, damageType: 'arts', maxHp: 6400, attack: 140, defense: 68, res: 40, arrowResist: 0.65,
    wallDmgMult: 1.8, splash: 2.2, speed: 1.05, range: 7.5, cd: 1.85, bounty: 2200, worldHeight: 2.32,
    projectile: 'fireball', bossSkill: { kind: 'flame', cd: 12, radius: 4.2 },
  },
};

export const STRUCTURES = {
  fence: {
    id: 'fence', name: '战术障碍物', cat: 'defense', gw: 1, gh: 1, price: 20, maxHp: 220, defense: 6,
    walkableWall: false, blocksGround: true, unlockLevel: 1, zone: 'build',
    desc: '罗德岛制式重型阻挡箱，引导与迟滞地面敌军。',
  },
  wall_wood: {
    id: 'wall_wood', name: '制式战术高台', cat: 'defense', gw: 1, gh: 1, price: 35, maxHp: 460, defense: 14,
    walkableWall: true, blocksGround: true, unlockLevel: 1, zone: 'build',
    desc: '远程干员可部署登台，获得高台射程与掩护加成。',
  },
  wall_stone: {
    id: 'wall_stone', name: '重装装甲高台', cat: 'defense', gw: 1, gh: 1, price: 65, maxHp: 920, defense: 26,
    walkableWall: true, blocksGround: true, unlockLevel: 2, zone: 'build',
    desc: '重装甲反应防壁高台，相邻自动连成一体阵线。',
  },
  gate: {
    id: 'gate', name: '液压防爆闸门', cat: 'defense', gw: 1, gh: 2, price: 110, maxHp: 850, defense: 20,
    walkableWall: true, isGate: true, blocksGround: false, unlockLevel: 1, zone: 'build',
    desc: '近战进出防线通道；顶层栈桥连通高台供远程驻守。',
  },
  pitch: {
    id: 'pitch', name: '源石热流格栅', cat: 'trap', gw: 1, gh: 1, price: 20, maxHp: 9999, defense: 0,
    isTrap: true, trapKind: 'pitch', unlockLevel: 1, zone: 'pitch',
    desc: '活性源石焦油格栅，减速敌军并可被火箭连片引燃！',
  },
  pit: {
    id: 'pit', name: '源石晶刺地雷', cat: 'trap', gw: 1, gh: 1, price: 25, maxHp: 9999, defense: 0,
    isTrap: true, trapKind: 'pit', unlockLevel: 1, zone: 'pitch',
    desc: '一次性高伤破甲源石晶簇地雷，专治猎狗与攻坚手。',
  },
  tower_arrow: {
    id: 'tower_arrow', name: 'PRTS哨戒炮塔', cat: 'tower', gw: 2, gh: 2, price: 260, maxHp: 1050, defense: 12,
    blocksGround: true, isTower: true, range: 11.5, attack: 26, cd: 0.95, armorPen: 0.1,
    projectile: 'arrow', unlockLevel: 1, zone: 'build',
    desc: '双联自动速射哨戒炮，清理源石虫与轻甲暴徒利器。',
  },
  tower_ballista: {
    id: 'tower_ballista', name: '重型攻坚弩炮', cat: 'tower', gw: 2, gh: 2, price: 460, maxHp: 1650, defense: 18,
    blocksGround: true, isTower: true, range: 12.2, attack: 96, cd: 1.75, armorPen: 0.85,
    bypassArrowResist: true, projectile: 'bolt', unlockLevel: 2, zone: 'build',
    desc: '标准战场重型机械弩炮，高破甲专克重盾与攻坚手。',
  },
  tower_artillery: {
    id: 'tower_artillery', name: '城防源石重炮', cat: 'tower', gw: 3, gh: 3, price: 780, maxHp: 2400, defense: 24,
    blocksGround: true, isTower: true, range: 14.5, attack: 145, cd: 2.35, armorPen: 0.7,
    bypassArrowResist: true, splash: 2.4, projectile: 'artillery', unlockLevel: 4, zone: 'build',
    desc: '超远程双联城防重炮，大范围破甲轰炸压制敌潮。',
  },
  house_small: {
    id: 'house_small', name: '野战休整宿舍', cat: 'eco', gw: 2, gh: 2, price: 55, maxHp: 320, defense: 5,
    blocksGround: true, popAdd: 5, unlockLevel: 1, zone: 'build',
    desc: '罗德岛基建标准宿舍舱，增加 +5 部署人口上限。',
  },
  house_large: {
    id: 'house_large', name: '双层基建宿舍', cat: 'eco', gw: 2, gh: 2, price: 110, maxHp: 460, defense: 8,
    blocksGround: true, popAdd: 10, unlockLevel: 3, zone: 'build',
    desc: '双层模块化休整生活舱，增加 +10 部署人口上限。',
  },
  shop_melee: {
    id: 'shop_melee', name: '制造站·军械', cat: 'eco', gw: 2, gh: 2, price: 220, maxHp: 450, defense: 8,
    blocksGround: true, auraKey: 'meleeAtk', auraVal: 0.12, unique: true, unlockLevel: 2, zone: 'build',
    desc: '基建近战军械制造舱，全军近战干员攻击力 +12%。',
  },
  shop_range: {
    id: 'shop_range', name: '加工站·弹道', cat: 'eco', gw: 2, gh: 2, price: 250, maxHp: 450, defense: 8,
    blocksGround: true, auraKey: 'rangeAtk', auraVal: 0.12, unique: true, unlockLevel: 2, zone: 'build',
    desc: '基建精密弹药加工舱，全军远程与防塔攻击 +12%。',
  },
  shop_armor: {
    id: 'shop_armor', name: '制造站·重甲', cat: 'eco', gw: 2, gh: 2, price: 240, maxHp: 450, defense: 8,
    blocksGround: true, auraKey: 'unitDef', auraVal: 0.15, unique: true, unlockLevel: 2, zone: 'build',
    desc: '基建合金装甲冶炼舱，全军友方干员防御力 +15%。',
  },
  shop_speed: {
    id: 'shop_speed', name: '发电站·源石', cat: 'eco', gw: 2, gh: 2, price: 230, maxHp: 450, defense: 8,
    blocksGround: true, auraKey: 'speed', auraVal: 0.12, unique: true, unlockLevel: 4, zone: 'build',
    desc: '罗德岛源石反应发电舱，全军机动移速 +12%。',
  },
  shop_fort: {
    id: 'shop_fort', name: '工程无人机舱', cat: 'eco', gw: 2, gh: 2, price: 260, maxHp: 520, defense: 12,
    blocksGround: true, auraKey: 'buildingDef', auraVal: 0.18, unique: true, unlockLevel: 4, zone: 'build',
    desc: '工程部无人机维护机库，高台、闸门与炮塔减伤 +18%。',
  },
  magic_tower: {
    id: 'magic_tower', name: 'L-44共鸣法术塔', cat: 'tower', gw: 2, gh: 2, price: 300, maxHp: 540, defense: 10,
    blocksGround: true, isMagicTower: true, unique: true, unlockLevel: 3, zone: 'build',
    desc: '莱塔尼亚留声机共鸣塔，解锁群疗/冰封/天火三大支援！',
  },
  keep: {
    id: 'keep', name: '罗德岛指挥中枢', cat: 'base', gw: 3, gh: 3, price: 0, maxHp: 1800, defense: 10,
    blocksGround: true, isKeep: true, unlockLevel: 1, zone: 'build',
    desc: '核心陆行舰指挥舰桥与蓝门保护目标，誓死守护。',
  },
  enemy_tent: {
    id: 'enemy_tent', name: '整合运动哨站', cat: 'enemy', gw: 2, gh: 2, price: 0, maxHp: 520, defense: 10,
    blocksGround: true, camp: 2, bounty: 500, desc: '摧毁可缴获 500 龙门币战略资金！',
  },
  enemy_tent_big: {
    id: 'enemy_tent_big', name: '源石祭坛大营', cat: 'enemy', gw: 3, gh: 3, price: 0, maxHp: 1050, defense: 18,
    blocksGround: true, camp: 2, bounty: 1000, desc: '整合运动源石祭坛指挥据点，摧毁缴获 1000 龙门币！',
  },
};

export const MAGICS = {
  cure: { id: 'cure', name: '医疗无人机', cd: 50, healRatio: 0.38, desc: '全体友军恢复 38% 生命并解除冻结' },
  ice: { id: 'ice', name: '低温源石冰封', cd: 80, duration: 6.5, vuln: 1.25, desc: '全场敌军冻结 6.5 秒且受伤害 +25%' },
  fire: { id: 'fire', name: '活性天火流星', cd: 110, damage: 320, radius: 5.5, desc: '轰炸敌群造成高额法伤并引燃所有沥青' },
};

export const META_UPGRADES = [
  { id: 'heroLv', name: '指挥官实战经验', max: 15, baseCost: 140, desc: '英雄干员每级生命/攻击 +8%' },
  { id: 'meleeLv', name: '近战干员精锐化', max: 10, baseCost: 120, desc: '先锋/近卫/重装/骑警属性 +9%' },
  { id: 'rangedLv', name: '狙击与术师专精', max: 10, baseCost: 130, desc: '狙击/重弩/术师与防塔攻击 +9%' },
  { id: 'fortLv', name: '罗德岛筑城工艺', max: 10, baseCost: 110, desc: '城墙/城门/舰桥耐久 +12%，维修费 -8%' },
  { id: 'artsLv', name: '源石法术塔增幅', max: 8, baseCost: 160, desc: '法术塔技能冷却 -6%，效果 +12%' },
];

// Starter fortress template shared and customized per operation so every chapter
// starts with a tactical castle perimeter the player can immediately defend or reshape.
function starterFort(wallType = 'wall_wood', extra = []) {
  const list = [
    { type: 'keep', x: 30, y: 7 },
    { type: 'house_small', x: 26, y: 3 },
    { type: 'house_small', x: 26, y: 13 },
    { type: 'gate', x: 21, y: 8 },
    ...Array.from({ length: 8 }, (_, i) => ({ type: wallType, x: 21, y: i })),
    ...Array.from({ length: 8 }, (_, i) => ({ type: wallType, x: 21, y: 10 + i })),
    ...Array.from({ length: 5 }, (_, i) => ({ type: 'pitch', x: 17, y: 6 + i })),
    { type: 'pit', x: 18, y: 8 },
    { type: 'pit', x: 18, y: 9 },
    ...extra,
  ];
  return list;
}

export const CAMPAIGN_LEVELS = [
  {
    id: 1, code: '0-11', name: '切城突围 · 东区撤离路障',
    biome: 'chernobog', goldrate: 1.0, startGold: 360, reward: 220,
    subtitle: '筑墙、城门与沥青火攻入门',
    briefing: [
      { speaker: '阿米娅', text: '博士！切尔诺伯格东区撤离通道被整合运动堵死了，我们必须依托前方路障守住指挥舰桥！' },
      { speaker: '杜宾', text: '注意看战场分区：右侧可以自由修墙、安城门和造狙击塔；墙前的橙框区专门铺【活性沥青】与陷坑。' },
      { speaker: '赤刃明霄陈', text: '远程干员登上城墙有射程和掩护加成；近战必须走城门出击。一旦虫群踩上沥青，立刻下令发射火箭焚烧！' },
    ],
    initialStructures: starterFort('wall_wood', [
      { type: 'tower_arrow', x: 23, y: 5 },
      { type: 'enemy_tent', x: 4, y: 13 },
    ]),
    initialUnits: [
      { id: 'chen', x: 24, y: 9.0 },
      { id: 'kroos', x: 21.5, y: 6.5, onWall: true },
      { id: 'kroos', x: 21.5, y: 12.5, onWall: true },
      { id: 'fang', x: 22.8, y: 8.3 },
      { id: 'beagle', x: 22.8, y: 9.5 },
    ],
    waves: [
      {
        dialog: { speaker: '阿米娅', text: '第一波源石虫与暴徒接近！等它们踩进沥青池，点击右下角【火箭点火】！' },
        groups: [
          { time: 1, type: 'slime', count: 8, yMin: 5, yMax: 12 },
          { time: 7, type: 'mob', count: 6, yMin: 4, yMax: 13 },
          { time: 14, type: 'slime', count: 10, yMin: 6, yMax: 11 },
        ],
      },
      {
        dialog: { speaker: '杜宾', text: '整合运动士兵与猎狗正在加速冲锋，趁现在可以补建城墙或招募干员！' },
        groups: [
          { time: 1, type: 'gopro', count: 5, yMin: 4, yMax: 13 },
          { time: 6, type: 'nsabr', count: 6, yMin: 5, yMax: 12 },
          { time: 13, type: 'mob', count: 8, yMin: 3, yMax: 14 },
          { time: 18, type: 'ncbow', count: 4, yMin: 5, yMax: 12 },
        ],
      },
      {
        dialog: { speaker: '弑君者', text: '罗德岛的残兵……休想离开切尔诺伯格！全员压上！' },
        groups: [
          { time: 1, type: 'herald', count: 1, yMin: 8, yMax: 9 },
          { time: 3, type: 'nsabr', count: 8, yMin: 5, yMax: 12 },
          { time: 9, type: 'gopro', count: 6, yMin: 4, yMax: 13 },
          { time: 12, type: 'crowns', count: 1, yMin: 8, yMax: 9 },
        ],
      },
    ],
  },
  {
    id: 2, code: '2-10', name: '龙门外环 · 贫民窟防线',
    biome: 'lungmen_rain', goldrate: 0.85, startGold: 460, reward: 320,
    subtitle: '重甲破防、攻城攻坚手与出城斩首',
    briefing: [
      { speaker: '赤刃明霄陈', text: '整合运动渗透到了龙门外环！侦测到高防重装防御者与专砸城墙的【粉碎攻坚手】。' },
      { speaker: '新约能天使', text: '普通子弹打重甲会跳弹刮痧哦！快解锁【破甲重弩方塔】或招募【普罗旺斯】上墙穿甲！' },
      { speaker: '阿米娅', text: '敌方首领【碎骨】会远距离轰炸城墙，必要时请派陈长官和格拉尼冲出城门截杀！' },
    ],
    initialStructures: starterFort('wall_stone', [
      { type: 'tower_arrow', x: 23, y: 4 },
      { type: 'tower_arrow', x: 23, y: 12 },
      { type: 'enemy_tent', x: 3, y: 4 },
      { type: 'enemy_tent', x: 5, y: 13 },
    ]),
    initialUnits: [
      { id: 'chen', x: 24, y: 9.0 },
      { id: 'angel', x: 21.5, y: 6.5, onWall: true },
      { id: 'kroos', x: 21.5, y: 12.5, onWall: true },
      { id: 'beagle', x: 22.8, y: 8.5 },
      { id: 'melan', x: 22.8, y: 9.5 },
    ],
    waves: [
      {
        dialog: { speaker: '新约能天使', text: '重装防御者顶着大盾过来了，记得造破甲重弩或者招普罗旺斯！' },
        groups: [
          { time: 1, type: 'nsabr', count: 8, yMin: 4, yMax: 13 },
          { time: 7, type: 'shield', count: 4, yMin: 6, yMax: 11 },
          { time: 14, type: 'ncbow', count: 5, yMin: 4, yMax: 13 },
        ],
      },
      {
        dialog: { speaker: '杜宾', text: '警报！高防【粉碎攻坚手】直奔城墙而来，普通弓箭几乎伤不到它！' },
        groups: [
          { time: 1, type: 'herald', count: 1, yMin: 8, yMax: 9 },
          { time: 3, type: 'hammer', count: 2, yMin: 6, yMax: 11 },
          { time: 8, type: 'slime', count: 10, yMin: 4, yMax: 13 },
          { time: 14, type: 'shield', count: 5, yMin: 5, yMax: 12 },
        ],
      },
      {
        dialog: { speaker: '赤刃明霄陈', text: '高能源石虫混在敌阵里，它们贴墙就会自爆！用远程提前点杀！' },
        groups: [
          { time: 1, type: 'bslime', count: 5, yMin: 5, yMax: 12 },
          { time: 6, type: 'hammer', count: 2, yMin: 5, yMax: 12 },
          { time: 11, type: 'gopro', count: 7, yMin: 3, yMax: 14 },
          { time: 16, type: 'ncbow', count: 6, yMin: 5, yMax: 12 },
        ],
      },
      {
        dialog: { speaker: '碎骨', text: '龙门近卫局和罗德岛……把你们的防线炸成碎片！' },
        groups: [
          { time: 1, type: 'shield', count: 5, yMin: 6, yMax: 11 },
          { time: 5, type: 'hammer', count: 2, yMin: 7, yMax: 10 },
          { time: 9, type: 'bslime', count: 5, yMin: 4, yMax: 13 },
          { time: 12, type: 'skulsr', count: 1, yMin: 8, yMax: 9 },
        ],
      },
    ],
  },
  {
    id: 3, code: '4-10', name: '切城废墟 · 冰封哨所',
    biome: 'frost', goldrate: 0.70, startGold: 540, reward: 420,
    subtitle: '源石法术塔、术师破甲与烈焰克霜',
    briefing: [
      { speaker: '阿米娅', text: '气温骤降……前方是雪怪小队的埋伏圈！我已经亲自加入作战序列，法术攻击能直接穿透重甲。' },
      { speaker: '黍', text: '我来镇守城门，站在我身边的干员会持续恢复体力。请尽早建造【源石法术塔】解锁群疗、冰封与天火！' },
      { speaker: '新约能天使', text: '霜星畏惧烈焰！把城前铺满活性沥青，趁她靠近时用火箭或天火点燃，能打出巨额灼烧伤害！' },
    ],
    initialStructures: starterFort('wall_stone', [
      { type: 'tower_ballista', x: 23, y: 5 },
      { type: 'magic_tower', x: 26, y: 8 },
      { type: 'enemy_tent', x: 4, y: 3 },
      { type: 'enemy_tent_big', x: 3, y: 12 },
    ]),
    initialUnits: [
      { id: 'chen', x: 24, y: 7.5 },
      { id: 'shu', x: 22.8, y: 9.0 },
      { id: 'angel', x: 21.5, y: 6.5, onWall: true },
      { id: 'amiya', x: 21.5, y: 12.5, onWall: true },
      { id: 'kroos', x: 21.5, y: 5.5, onWall: true },
    ],
    waves: [
      {
        dialog: { speaker: '黍', text: '雪原寒风起，高能源石虫与重甲队先到了，稳住门前阵线。' },
        groups: [
          { time: 1, type: 'slime', count: 10, yMin: 4, yMax: 13 },
          { time: 6, type: 'bslime', count: 6, yMin: 5, yMax: 12 },
          { time: 11, type: 'shield', count: 5, yMin: 6, yMax: 11 },
        ],
      },
      {
        dialog: { speaker: '阿米娅', text: '敌方迫击炮兵架设在后排开始轰墙了！快派陈长官和格拉尼出城门切掉炮兵！' },
        groups: [
          { time: 1, type: 'mortar', count: 2, yMin: 5, yMax: 12 },
          { time: 4, type: 'nsabr', count: 10, yMin: 4, yMax: 13 },
          { time: 10, type: 'hammer', count: 2, yMin: 6, yMax: 11 },
          { time: 15, type: 'ncbow', count: 6, yMin: 4, yMax: 13 },
        ],
      },
      {
        dialog: { speaker: '杜宾', text: '萨卡兹穿刺手与游击队传令兵同步压上，优先斩首传令兵拿 450 龙门币赏金！' },
        groups: [
          { time: 1, type: 'herald', count: 2, yMin: 6, yMax: 11 },
          { time: 4, type: 'lancer', count: 5, yMin: 4, yMax: 13 },
          { time: 10, type: 'shield', count: 6, yMin: 5, yMax: 12 },
          { time: 15, type: 'mortar', count: 2, yMin: 6, yMax: 11 },
        ],
      },
      {
        dialog: { speaker: '霜星', text: '……在寒霜降临之前，让我看看罗德岛的觉悟吧。' },
        groups: [
          { time: 1, type: 'bslime', count: 6, yMin: 4, yMax: 13 },
          { time: 5, type: 'shield', count: 5, yMin: 6, yMax: 11 },
          { time: 10, type: 'frstar', count: 1, yMin: 8, yMax: 9 },
          { time: 14, type: 'lancer', count: 4, yMin: 5, yMax: 12 },
        ],
      },
    ],
  },
  {
    id: 4, code: '6-16', name: '龙门市区 · 灰齐庭院防线',
    biome: 'courtyard', goldrate: 0.55, startGold: 620, reward: 540,
    subtitle: '龙门庭院总攻、源石重炮与浮士德狙杀',
    briefing: [
      { speaker: '赤刃明霄陈', text: '整合运动杀进龙门花砖庭院了！浮士德的幻影弩手部队正在外围集结。' },
      { speaker: '塑心', text: '我已就位。我的乐音能穿透护甲并迟滞敌阵；本关已解锁【源石重炮圆塔】，范围轰炸能有效压制敌潮。' },
      { speaker: '杜宾', text: '击杀赏金开始衰减（×0.55），请主动派骑警和英雄出城摧毁敌方大帐获取 1000 龙门币补给！' },
    ],
    initialStructures: starterFort('wall_stone', [
      { type: 'tower_ballista', x: 23, y: 4 },
      { type: 'tower_ballista', x: 23, y: 12 },
      { type: 'magic_tower', x: 26, y: 8 },
      { type: 'enemy_tent', x: 4, y: 4 },
      { type: 'enemy_tent_big', x: 3, y: 8 },
      { type: 'enemy_tent', x: 4, y: 13 },
    ]),
    initialUnits: [
      { id: 'chen', x: 24, y: 7.8 },
      { id: 'shu', x: 22.8, y: 9.0 },
      { id: 'angel', x: 21.5, y: 6.5, onWall: true },
      { id: 'cello', x: 21.5, y: 13.5, onWall: true },
      { id: 'prove', x: 21.5, y: 12.5, onWall: true },
      { id: 'grani', x: 23.5, y: 9.5 },
    ],
    waves: [
      {
        dialog: { speaker: '塑心', text: '弩手方阵与盾卫正沿庭院推进，保持城墙火力网。' },
        groups: [
          { time: 1, type: 'shield', count: 6, yMin: 5, yMax: 12 },
          { time: 5, type: 'ncbow', count: 10, yMin: 3, yMax: 14 },
          { time: 11, type: 'gopro', count: 8, yMin: 4, yMax: 13 },
        ],
      },
      {
        dialog: { speaker: '赤刃明霄陈', text: '迫击炮兵和粉碎攻坚手联合攻城！出城打掉炮阵！' },
        groups: [
          { time: 1, type: 'mortar', count: 3, yMin: 4, yMax: 13 },
          { time: 4, type: 'hammer', count: 3, yMin: 5, yMax: 12 },
          { time: 9, type: 'herald', count: 2, yMin: 6, yMax: 11 },
          { time: 14, type: 'lancer', count: 6, yMin: 4, yMax: 13 },
        ],
      },
      {
        dialog: { speaker: '阿米娅', text: '高能源石虫群正冲向城门，用低温冰封或火焰阻截！' },
        groups: [
          { time: 1, type: 'bslime', count: 10, yMin: 4, yMax: 13 },
          { time: 6, type: 'sotihd', count: 4, yMin: 6, yMax: 11 },
          { time: 12, type: 'ncbow', count: 10, yMin: 3, yMax: 14 },
        ],
      },
      {
        dialog: { speaker: '浮士德', text: '梅菲斯特，我会为你清理掉所有障碍……锁定目标。' },
        groups: [
          { time: 1, type: 'sotihd', count: 5, yMin: 5, yMax: 12 },
          { time: 5, type: 'mortar', count: 2, yMin: 4, yMax: 13 },
          { time: 8, type: 'faust', count: 1, yMin: 8, yMax: 9 },
          { time: 12, type: 'ncbow', count: 8, yMin: 4, yMax: 13 },
          { time: 16, type: 'hammer', count: 2, yMin: 6, yMax: 11 },
        ],
      },
    ],
  },
  {
    id: 5, code: '7-18', name: '切城核心 · 爱国者之盾',
    biome: 'core_steel', goldrate: 0.40, startGold: 700, reward: 700,
    subtitle: '游击队盾阵与大爹正面攻坚战',
    briefing: [
      { speaker: '阿米娅', text: '我们已经抵达切尔诺伯格核心城大道……前方那位高大的温迪戈，就是整合运动的传奇“爱国者”。' },
      { speaker: '杜宾', text: '游击队盾卫与传令兵会构成恐怖的铁壁，普通箭矢几乎无效！务必配齐【破甲重弩】、【阿米娅/塑心法伤】与五类增益工坊！' },
      { speaker: '黍', text: '赏金系数已降至 ×0.40，合理分配资金在修墙、扩人口与升舰桥之间权衡。' },
    ],
    initialStructures: starterFort('wall_stone', [
      { type: 'tower_ballista', x: 23, y: 4 },
      { type: 'tower_ballista', x: 23, y: 12 },
      { type: 'magic_tower', x: 26, y: 8 },
      { type: 'shop_range', x: 26, y: 11 },
      { type: 'enemy_tent_big', x: 3, y: 4 },
      { type: 'enemy_tent_big', x: 3, y: 12 },
    ]),
    initialUnits: [
      { id: 'chen', x: 24, y: 8.0 },
      { id: 'shu', x: 22.8, y: 9.0 },
      { id: 'angel', x: 21.5, y: 6.5, onWall: true },
      { id: 'cello', x: 21.5, y: 13.5, onWall: true },
      { id: 'amiya', x: 21.5, y: 12.5, onWall: true },
      { id: 'prove', x: 21.5, y: 5.5, onWall: true },
    ],
    waves: [
      {
        dialog: { speaker: '杜宾', text: '游击队盾卫与传令兵列阵推进，先拔掉传令兵断掉敌军光环！' },
        groups: [
          { time: 1, type: 'herald', count: 2, yMin: 5, yMax: 12 },
          { time: 3, type: 'sotihd', count: 6, yMin: 5, yMax: 12 },
          { time: 10, type: 'ncbow', count: 10, yMin: 3, yMax: 14 },
        ],
      },
      {
        dialog: { speaker: '赤刃明霄陈', text: '四门迫击炮同时开火！骑警队跟我出城！' },
        groups: [
          { time: 1, type: 'mortar', count: 4, yMin: 3, yMax: 14 },
          { time: 5, type: 'hammer', count: 4, yMin: 5, yMax: 12 },
          { time: 10, type: 'lancer', count: 7, yMin: 4, yMax: 13 },
        ],
      },
      {
        dialog: { speaker: '阿米娅', text: '高爆虫潮掩护重盾冲击城门，别让防线出现缺口！' },
        groups: [
          { time: 1, type: 'bslime', count: 12, yMin: 4, yMax: 13 },
          { time: 5, type: 'sotihd', count: 6, yMin: 5, yMax: 12 },
          { time: 10, type: 'herald', count: 2, yMin: 6, yMax: 11 },
          { time: 14, type: 'mortar', count: 3, yMin: 4, yMax: 13 },
        ],
      },
      {
        dialog: { speaker: '爱国者', text: '我，向前走。罗德岛，挡在我面前——那就让我见识你们的信念！' },
        groups: [
          { time: 1, type: 'herald', count: 2, yMin: 6, yMax: 11 },
          { time: 3, type: 'sotihd', count: 6, yMin: 5, yMax: 12 },
          { time: 6, type: 'patrt', count: 1, yMin: 8, yMax: 9 },
          { time: 10, type: 'mortar', count: 3, yMin: 4, yMax: 13 },
          { time: 14, type: 'hammer', count: 3, yMin: 6, yMax: 11 },
        ],
      },
    ],
  },
  {
    id: 6, code: 'JT8-3', name: '控制塔天台 · 怒号光明',
    biome: 'inferno', goldrate: 0.30, startGold: 820, reward: 1000,
    subtitle: '最终决战 · 不死的黑蛇塔露拉',
    briefing: [
      { speaker: '阿米娅', text: '控制塔就在眼前！只要在这里挡住“不死的黑蛇”塔露拉，就能阻止切尔诺伯格撞向龙门！' },
      { speaker: '赤刃明霄陈', text: '全员最高戒备！黑蛇会释放毁灭性的灼热风暴，记得留好法术塔的【医疗无人机】与【低温冰封】！' },
      { speaker: '新约能天使', text: '让我们把所有工坊、重炮与英雄的火力倾泻出去——这最后一战绝不后退一步！' },
    ],
    initialStructures: starterFort('wall_stone', [
      { type: 'tower_artillery', x: 23, y: 4 },
      { type: 'tower_ballista', x: 23, y: 12 },
      { type: 'magic_tower', x: 27, y: 8 },
      { type: 'shop_melee', x: 27, y: 11 },
      { type: 'enemy_tent_big', x: 3, y: 3 },
      { type: 'enemy_tent_big', x: 3, y: 12 },
    ]),
    initialUnits: [
      { id: 'chen', x: 24, y: 8.0 },
      { id: 'shu', x: 22.8, y: 9.0 },
      { id: 'angel', x: 21.5, y: 6.5, onWall: true },
      { id: 'cello', x: 21.5, y: 13.5, onWall: true },
      { id: 'amiya', x: 21.5, y: 12.5, onWall: true },
      { id: 'prove', x: 21.5, y: 5.5, onWall: true },
      { id: 'grani', x: 24.5, y: 9.2 },
    ],
    waves: [
      {
        dialog: { speaker: '赤刃明霄陈', text: '塔露拉的先遣精锐压上来了，先守住左右翼城墙！' },
        groups: [
          { time: 1, type: 'lancer', count: 8, yMin: 3, yMax: 14 },
          { time: 5, type: 'sotihd', count: 6, yMin: 5, yMax: 12 },
          { time: 10, type: 'mortar', count: 3, yMin: 4, yMax: 13 },
        ],
      },
      {
        dialog: { speaker: '塑心', text: '攻坚锤与高爆源石虫同步冲击防线，重炮与破甲塔全开！' },
        groups: [
          { time: 1, type: 'hammer', count: 4, yMin: 5, yMax: 12 },
          { time: 5, type: 'bslime', count: 12, yMin: 4, yMax: 13 },
          { time: 10, type: 'herald', count: 2, yMin: 6, yMax: 11 },
          { time: 13, type: 'ncbow', count: 10, yMin: 3, yMax: 14 },
        ],
      },
      {
        dialog: { speaker: '阿米娅', text: '旧敌重现——弑君者与碎骨的残部掩护炮兵总攻！' },
        groups: [
          { time: 1, type: 'crowns', count: 1, yMin: 6, yMax: 7 },
          { time: 3, type: 'skulsr', count: 1, yMin: 10, yMax: 11 },
          { time: 6, type: 'sotihd', count: 6, yMin: 5, yMax: 12 },
          { time: 11, type: 'mortar', count: 4, yMin: 4, yMax: 13 },
        ],
      },
      {
        dialog: { speaker: '“不死的黑蛇”塔露拉', text: '怒火将吞噬一切虚假的秩序！罗德岛，在烈焰中化为灰烬吧！' },
        groups: [
          { time: 1, type: 'herald', count: 2, yMin: 5, yMax: 12 },
          { time: 3, type: 'sotihd', count: 6, yMin: 5, yMax: 12 },
          { time: 6, type: 'bsnake', count: 1, yMin: 8, yMax: 9 },
          { time: 10, type: 'hammer', count: 3, yMin: 6, yMax: 11 },
          { time: 14, type: 'lancer', count: 6, yMin: 4, yMax: 13 },
        ],
      },
    ],
  },
  {
    id: 7, code: 'EX-∞', name: '切城荣耀防线 · 12波极限生存',
    biome: 'chernobog', goldrate: 0.18, startGold: 950, reward: 1500, survival: true,
    subtitle: '荣耀防线极限模式 · 极低赏金系数终极检定',
    briefing: [
      { speaker: '杜宾', text: '欢迎来到罗德岛终极演习【荣耀防线】！本关击杀赏金衰减至 ×0.18，全 Boss 轮番压境！' },
      { speaker: '阿米娅', text: '请充分运用城墙拓扑、城门出击、火油连携、破甲重炮与法术塔节奏，坚持守住全部 12 波攻势！' },
    ],
    initialStructures: starterFort('wall_stone', [
      { type: 'tower_artillery', x: 23, y: 4 },
      { type: 'tower_ballista', x: 23, y: 12 },
      { type: 'magic_tower', x: 27, y: 8 },
      { type: 'enemy_tent_big', x: 3, y: 4 },
      { type: 'enemy_tent_big', x: 3, y: 12 },
    ]),
    initialUnits: [
      { id: 'chen', x: 24, y: 8.0 },
      { id: 'shu', x: 22.8, y: 9.0 },
      { id: 'angel', x: 21.5, y: 6.5, onWall: true },
      { id: 'cello', x: 21.5, y: 13.5, onWall: true },
      { id: 'amiya', x: 21.5, y: 12.5, onWall: true },
      { id: 'prove', x: 21.5, y: 5.5, onWall: true },
    ],
    waves: Array.from({ length: 12 }, (_, idx) => {
      const w = idx + 1;
      const bosses = ['crowns', 'skulsr', 'frstar', 'faust', 'patrt', 'bsnake'];
      const groups = [
        { time: 1, type: w % 2 ? 'slime' : 'bslime', count: 8 + w * 2, yMin: 3, yMax: 14 },
        { time: 4, type: w < 4 ? 'shield' : 'sotihd', count: 3 + Math.floor(w * 0.8), yMin: 5, yMax: 12 },
        { time: 7, type: w < 3 ? 'ncbow' : 'mortar', count: 2 + Math.floor(w / 3), yMin: 4, yMax: 13 },
        { time: 10, type: 'hammer', count: 1 + Math.floor(w / 3), yMin: 5, yMax: 12 },
        { time: 12, type: 'lancer', count: 3 + Math.floor(w / 2), yMin: 3, yMax: 14 },
      ];
      if (w % 2 === 0) {
        groups.push({ time: 2, type: 'herald', count: 1 + Math.floor(w / 6), yMin: 7, yMax: 10 });
        groups.push({ time: 9, type: bosses[Math.min(bosses.length - 1, (w / 2) - 1)], count: 1, yMin: 8, yMax: 9 });
      }
      return {
        dialog: { speaker: '杜宾', text: `荣耀防线第 ${w} / 12 波敌军来袭！注意经济与城墙耐久！` },
        groups,
      };
    }),
  },
];

export const BIOMES = {
  chernobog: {
    name: '切尔诺伯格废墟', bg: '#2b3038', fog: '#2b3038',
    hemiSky: '#c6d8f2', hemiGround: '#595350', sun: '#ffd8b0', sunIntensity: 2.5,
    groundA: '#5f6368', groundB: '#52565b', line: '#7d8289', buildTint: '#48606d',
    wallWood: '#7a634b', wallStone: '#7b8087', accent: '#e0a938',
  },
  lungmen_rain: {
    name: '龙门雨夜外环', bg: '#222834', fog: '#222834',
    hemiSky: '#a8c6f0', hemiGround: '#534548', sun: '#ffb98a', sunIntensity: 2.3,
    groundA: '#6b534d', groundB: '#5a4440', line: '#8c6b62', buildTint: '#3e5e68',
    wallWood: '#6f4b3e', wallStone: '#737682', accent: '#4bc4c6',
  },
  frost: {
    name: '切城冰封哨所', bg: '#2f3d4d', fog: '#2f3d4d',
    hemiSky: '#dff0ff', hemiGround: '#6c7c8c', sun: '#e3f1ff', sunIntensity: 2.7,
    groundA: '#99acb9', groundB: '#859aa8', line: '#c4d6e3', buildTint: '#597b91',
    wallWood: '#6c5a4d', wallStone: '#8fa1b0', accent: '#6be5ff',
  },
  courtyard: {
    name: '龙门花砖庭院', bg: '#393c43', fog: '#393c43',
    hemiSky: '#dce8ff', hemiGround: '#79655d', sun: '#ffe0b9', sunIntensity: 2.8,
    groundA: '#b8725b', groundB: '#cbb087', line: '#8e7c64', buildTint: '#4f6d5a',
    wallWood: '#6e4338', wallStone: '#998982', accent: '#4bc4c6', tilePattern: true,
  },
  core_steel: {
    name: '核心城钢铁大道', bg: '#202229', fog: '#202229',
    hemiSky: '#b7c7dc', hemiGround: '#4a4345', sun: '#ffd0a6', sunIntensity: 2.5,
    groundA: '#4b4f57', groundB: '#3e4249', line: '#686d76', buildTint: '#584e4a',
    wallWood: '#645448', wallStone: '#6c727d', accent: '#ff6e4a',
  },
  inferno: {
    name: '燃烧控制塔天台', bg: '#2b1d1c', fog: '#2b1d1c',
    hemiSky: '#ffcfb5', hemiGround: '#59332c', sun: '#ff9e68', sunIntensity: 2.8,
    groundA: '#4c3a37', groundB: '#3d2e2c', line: '#704d44', buildTint: '#6e4235',
    wallWood: '#6b3e2e', wallStone: '#6b5e5c', accent: '#ff5c33',
  },
};
