import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Downloads Spine 3.8.99 (.skel, .atlas, .png) for the Arknights Fortress Siege
// squad operators and Reunion/Ursus enemies directly from torappu.prts.wiki.
const CACHE_DIR = resolve(process.cwd(), 'tools/.prts-cache');

export const OPERATORS = [
  // 速射弓手 / 弓兵 (kroos role) — 10 unique bow & crossbow operators (2★-6★)
  { id: 'char_503_rang', name: '巡林者', role: 'kroos', stars: 3 },
  { id: 'char_124_kroos', name: '克洛丝', role: 'kroos', stars: 3 },
  { id: 'char_211_adnach', name: '安德切尔', role: 'kroos', stars: 3 },
  { id: 'char_126_shotst', name: '流星', role: 'kroos', stars: 4 },
  { id: 'char_190_clour', name: '红云', role: 'kroos', stars: 4 },
  { id: 'char_204_platnm', name: '白金', role: 'kroos', stars: 5 },
  { id: 'char_129_bluep', name: '蓝毒', role: 'kroos', stars: 5 },
  { id: 'char_367_swllow', name: '灰喉', role: 'kroos', stars: 5 },
  { id: 'char_332_archet', name: '空弦', role: 'kroos', stars: 6 },
  { id: 'char_4055_bgsnow', name: '鸿雪', role: 'kroos', stars: 6 },

  // 破甲重弩 (prove role) — 6 unique heavy crossbow / ballista operators (4★-6★)
  { id: 'char_366_acdrop', name: '酸糖', role: 'prove', stars: 4 },
  { id: 'char_145_prove', name: '普罗旺斯', role: 'prove', stars: 5 },
  { id: 'char_219_meteo', name: '陨星', role: 'prove', stars: 5 },
  { id: 'char_158_milu', name: '守林人', role: 'prove', stars: 5 },
  { id: 'char_340_shwaz', name: '黑', role: 'prove', stars: 6 },
  { id: 'char_197_poca', name: '早露', role: 'prove', stars: 6 },

  // 先锋轻兵 (fang role) — 8 unique vanguard operators (3★-6★)
  { id: 'char_123_fang', name: '芬', role: 'fang', stars: 3 },
  { id: 'char_240_wyvern', name: '香草', role: 'fang', stars: 3 },
  { id: 'char_192_falco', name: '翎羽', role: 'fang', stars: 3 },
  { id: 'char_149_scave', name: '清道夫', role: 'fang', stars: 4 },
  { id: 'char_198_blackd', name: '讯使', role: 'fang', stars: 4 },
  { id: 'char_102_texas', name: '德克萨斯', role: 'fang', stars: 5 },
  { id: 'char_115_headbr', name: '凛冬', role: 'fang', stars: 5 },
  { id: 'char_112_siege', name: '推进之王', role: 'fang', stars: 6 },

  // 近卫剑士 (melan role) — 8 unique guard operators (3★-6★)
  { id: 'char_208_melan', name: '玫兰莎', role: 'melan', stars: 3 },
  { id: 'char_283_midn', name: '月见夜', role: 'melan', stars: 3 },
  { id: 'char_130_doberm', name: '杜宾', role: 'melan', stars: 4 },
  { id: 'char_193_frostl', name: '霜叶', role: 'melan', stars: 4 },
  { id: 'char_140_whitew', name: '拉普兰德', role: 'melan', stars: 5 },
  { id: 'char_143_ghost', name: '幽灵鲨', role: 'melan', stars: 5 },
  { id: 'char_172_svrash', name: '银灰', role: 'melan', stars: 6 },
  { id: 'char_350_surtr', name: '史尔特尔', role: 'melan', stars: 6 },

  // 重装盾卫 (beagle role) — 8 unique defender operators (3★-6★)
  { id: 'char_122_beagle', name: '米格鲁', role: 'beagle', stars: 3 },
  { id: 'char_209_ardign', name: '卡缇', role: 'beagle', stars: 3 },
  { id: 'char_150_snakek', name: '蛇屠箱', role: 'beagle', stars: 4 },
  { id: 'char_196_sunbr', name: '古米', role: 'beagle', stars: 4 },
  { id: 'char_148_nearl', name: '临光', role: 'beagle', stars: 5 },
  { id: 'char_107_liskam', name: '雷蛇', role: 'beagle', stars: 5 },
  { id: 'char_136_hsguma', name: '星熊', role: 'beagle', stars: 6 },
  { id: 'char_202_demkni', name: '塞雷娅', role: 'beagle', stars: 6 },

  // 突击骑警 (grani role) — 6 unique charger/knight operators (4★-6★)
  { id: 'char_290_vigna', name: '红豆', role: 'grani', stars: 4 },
  { id: 'char_220_grani', name: '格拉尼', role: 'grani', stars: 5 },
  { id: 'char_261_sddrag', name: '苇草', role: 'grani', stars: 5 },
  { id: 'char_496_wildmn', name: '野鬃', role: 'grani', stars: 5 },
  { id: 'char_222_bpipe', name: '风笛', role: 'grani', stars: 6 },
  { id: 'char_420_flamtl', name: '焰尾', role: 'grani', stars: 6 },

  // 罗德岛术师 (amiya role) — 8 unique caster operators (3★-6★)
  { id: 'char_121_lava', name: '炎熔', role: 'amiya', stars: 3 },
  { id: 'char_210_stward', name: '史都华德', role: 'amiya', stars: 3 },
  { id: 'char_141_nights', name: '夜烟', role: 'amiya', stars: 4 },
  { id: 'char_109_fmout', name: '远山', role: 'amiya', stars: 4 },
  { id: 'char_002_amiya', name: '阿米娅', role: 'amiya', stars: 5 },
  { id: 'char_166_skfire', name: '天火', role: 'amiya', stars: 5 },
  { id: 'char_180_amgoat', name: '艾雅法拉', role: 'amiya', stars: 6 },
  { id: 'char_134_ifrit', name: '伊芙利特', role: 'amiya', stars: 6 },
];

export const ENEMIES = [
  { id: 'enemy_1007_slime', name: '源石虫' },
  { id: 'enemy_1000_gopro', name: '猎狗' },
  { id: 'enemy_1027_mob', name: '暴徒' },
  { id: 'enemy_1002_nsabr', name: '整合运动士兵' },
  { id: 'enemy_1003_ncbow', name: '整合运动弩手' },
  { id: 'enemy_1021_bslime', name: '高能源石虫' },
  { id: 'enemy_1006_shield', name: '重装防御者' },
  { id: 'enemy_1045_hammer', name: '粉碎攻坚手' },
  { id: 'enemy_1082_soticn', name: '游击队迫击炮兵' },
  { id: 'enemy_1080_sotidp', name: '游击队传令兵' },
  { id: 'enemy_1072_dlancer', name: '萨卡兹穿刺手' },
  { id: 'enemy_1081_sotisd', name: '游击队盾卫' },
  { id: 'enemy_1502_crowns', name: '弑君者' },
  { id: 'enemy_1500_skulsr', name: '碎骨' },
  { id: 'enemy_1505_frstar', name: '霜星' },
  { id: 'enemy_1508_faust', name: '浮士德' },
  { id: 'enemy_1506_patrt', name: '爱国者' },
  { id: 'enemy_1515_bsnake', name: '不死的黑蛇' },
];

async function exists(p) {
  try { return (await stat(p)).size > 0; } catch { return false; }
}

async function download(url, dest, retries = 3) {
  if (await exists(dest)) return;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const buf = Buffer.from(await res.arrayBuffer());
      await writeFile(dest, buf);
      return;
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise(r => setTimeout(r, 800 * attempt));
    }
  }
}

async function fetchOperator(op) {
  const dir = join(CACHE_DIR, op.id);
  await mkdir(dir, { recursive: true });
  const metaUrl = `https://torappu.prts.wiki/assets/char_spine/${op.id}/meta.json`;
  const res = await fetch(metaUrl, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${op.id} meta HTTP ${res.status}`);
  const meta = await res.json();
  const prefix = meta.prefix;
  const skin = meta.skin['默认'] || Object.values(meta.skin)[0];
  const models = {};
  for (const [key, label] of [['front', '正面'], ['build', '基建']]) {
    const entry = skin[label];
    if (!entry?.file) continue;
    const fileStem = entry.file;
    const baseName = fileStem.split('/').pop();
    const baseUrl = `${prefix}${fileStem}`;
    const subDir = join(dir, key);
    await mkdir(subDir, { recursive: true });
    await download(`${baseUrl}.skel`, join(subDir, `${baseName}.skel`));
    await download(`${baseUrl}.atlas`, join(subDir, `${baseName}.atlas`));
    const atlasText = await (await fetch(`${baseUrl}.atlas`, { signal: AbortSignal.timeout(15000) })).text();
    const pngs = [...atlasText.matchAll(/^([^\r\n]+\.png)\r?$/gm)].map(m => m[1].trim());
    const dirUrl = baseUrl.slice(0, -baseName.length);
    for (const png of pngs) {
      await download(`${dirUrl}${png}`, join(subDir, png));
    }
    models[key] = { subDir: key, skeleton: `${baseName}.skel`, atlas: `${baseName}.atlas` };
  }
  await writeFile(join(dir, 'source.json'), JSON.stringify({
    id: op.id, name: op.name, kind: 'operator', models,
  }, null, 2));
  console.log(`[ok] operator ${op.id} (${op.name}) [${Object.keys(models).join('+')}]`);
}

async function fetchEnemy(enemy) {
  const dir = join(CACHE_DIR, enemy.id);
  await mkdir(dir, { recursive: true });
  const baseUrl = `https://torappu.prts.wiki/assets/enemy_spine/${enemy.id}/${enemy.id}`;
  await download(`${baseUrl}.skel`, join(dir, `${enemy.id}.skel`));
  await download(`${baseUrl}.atlas`, join(dir, `${enemy.id}.atlas`));
  const atlasText = await (await fetch(`${baseUrl}.atlas`, { signal: AbortSignal.timeout(15000) })).text();
  const pngs = [...atlasText.matchAll(/^([^\r\n]+\.png)\r?$/gm)].map(m => m[1].trim());
  const dirUrl = `https://torappu.prts.wiki/assets/enemy_spine/${enemy.id}/`;
  for (const png of (pngs.length ? pngs : [`${enemy.id}.png`])) {
    await download(`${dirUrl}${png}`, join(dir, png));
  }
  await writeFile(join(dir, 'source.json'), JSON.stringify({
    id: enemy.id, name: enemy.name, kind: 'enemy', skeleton: `${enemy.id}.skel`, atlas: `${enemy.id}.atlas`,
  }, null, 2));
  console.log(`[ok] enemy ${enemy.id} (${enemy.name})`);
}

async function main() {
  await mkdir(CACHE_DIR, { recursive: true });
  const jobs = [
    ...OPERATORS.map(op => () => fetchOperator(op)),
    ...ENEMIES.map(en => () => fetchEnemy(en)),
  ];
  let idx = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (idx < jobs.length) await jobs[idx++]();
  }));
  console.log(`[done] fetched ${jobs.length} PRTS Spine models into tools/.prts-cache`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  main().catch(err => { console.error(err); process.exit(1); });
}
