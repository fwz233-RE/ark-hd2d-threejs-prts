import * as THREE from 'three';
import { createArknightsHoloBox, GeoWelder, TILE } from './ArkKit.js';

export const WALL_TOP_Y = 1.38;

// Compute 4-cardinal neighbor bitmask for connected high-ground walls & gates:
// bit 1 = North (y - 1), bit 2 = South (y + 1), bit 4 = East (x + 1), bit 8 = West (x - 1)
export function computeWallNeighborMask(grid, s) {
  if (!grid || (!s.def.walkableWall && !s.def.isGate)) return 0;
  const isElev = (gx, gy) => {
    const other = grid.cellAt(gx, gy);
    return Boolean(other && other.alive && (other.def.walkableWall || other.def.isGate));
  };
  let mask = 0;
  if (isElev(s.x, s.y - 1)) mask |= 1;
  if (isElev(s.x, s.y + s.gh)) mask |= 2;
  if (isElev(s.x + s.gw, s.y)) mask |= 4;
  if (isElev(s.x - 1, s.y)) mask |= 8;
  return mask;
}

// Helper: wrap a GeoWelder output into a single shadow-casting PBR Mesh
function weldMesh(welder, mat, castShadow = true, receiveShadow = true) {
  const geo = welder.build();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  m.userData.ownGeo = true;
  return m;
}

function addEmissivePart(welder, x, y, z, w, h, d, hexColor, ry = 0, rx = 0, rz = 0) {
  welder.chamferBox(x, y, z, w, h, d, 0.008, hexColor, TILE.PLAIN_METAL, ry, rx, rz);
}

// ============================================================================
// BUILD ALL 19 LORE-AUTHENTIC ARKNIGHTS TACTICAL STRUCTURES & DEVICES
// Each structure merges 40-160 metric-chamfered architectural parts into
// 1 opaque PBR mesh + 1 optional emissive mesh (+ articulated turret/door/core).
// ============================================================================
export function buildArknightsStructureMesh(s, kit, neighborMask = 0) {
  const g = new THREE.Group();
  const { def } = s;
  const {
    pbrMat, pbrDamagedMat, emissiveMat,
    fireMaterials, fireGlowTexture, floorQuadGeo, quadGeo, ringGeo,
  } = kit;

  const w = new GeoWelder();
  const em = new GeoWelder();
  const swapMeshes = [];

  // Rhodes Island canonical industrial palette
  const RI_DARK = '#252a34';
  const RI_SLATE = '#3d4552';
  const RI_STEEL = '#697483';
  const RI_LIGHT = '#d6dce6';
  const RI_WHITE = '#ebeef4';
  const RI_CAUTION = '#e5aa24';
  const RI_CYAN = '#29c4ff';
  const RI_AMBER = '#ff9828';
  const CONCRETE_DARK = '#5b6068';
  const CONCRETE_MID = '#888f99';

  // --------------------------------------------------------------------------
  // 1. PITCH -> 源石热流格栅 (Active Originium Thermal Tar Grate, JT8-3 / OF style)
  // --------------------------------------------------------------------------
  if (def.trapKind === 'pitch') {
    // Recessed bolted industrial floor grate housing volatile dark Originium tar & glowing veins!
    w.slopedPrism(0, 0.022, 0, 0.96, 0.96, 0.90, 0.90, 0.044, 0.016, RI_DARK, TILE.HEAVY_ARMOR);
    w.chamferBox(0, 0.028, 0, 0.80, 0.032, 0.80, 0.01, '#151318', TILE.ORIGINIUM);
    // Heavy thermal steel grate bars
    for (const oz of [-0.39, 0.39]) w.chamferBox(0, 0.046, oz, 0.88, 0.026, 0.075, 0.008, RI_SLATE, TILE.PLAIN_METAL);
    for (const ox of [-0.39, 0.39]) w.chamferBox(ox, 0.046, 0, 0.075, 0.026, 0.88, 0.008, RI_SLATE, TILE.PLAIN_METAL);
    w.chamferBox(0, 0.044, 0, 0.82, 0.02, 0.055, 0.006, RI_STEEL, TILE.PLAIN_METAL);
    for (let gx = -0.26; gx <= 0.27; gx += 0.13) {
      w.chamferBox(gx, 0.042, 0, 0.042, 0.018, 0.74, 0.005, '#4c535f', TILE.PLAIN_METAL);
    }
    // 4 corner caution locking lugs
    for (const sx of [-0.41, 0.41]) {
      for (const sz of [-0.41, 0.41]) {
        w.chamferBox(sx, 0.05, sz, 0.12, 0.024, 0.12, 0.006, RI_CAUTION, TILE.HAZARD);
      }
    }
    // Volatile glowing Originium magma seams visible between grate bars!
    const seedRot = ((s.x * 7 + s.y * 13) % 4) * (Math.PI * 0.5);
    addEmissivePart(em, -0.12, 0.033, 0.05, 0.46, 0.012, 0.042, '#ff6a18', seedRot + 0.35);
    addEmissivePart(em, 0.14, 0.033, -0.11, 0.38, 0.012, 0.036, '#ff9428', seedRot - 0.52);

    g.add(weldMesh(w, pbrMat, false, true));
    if (em.vertCount > 0) g.add(weldMesh(em, emissiveMat, false, false));

    const emberGlow = new THREE.Mesh(
      floorQuadGeo,
      new THREE.MeshBasicMaterial({
        map: fireGlowTexture, transparent: true, opacity: 0.85,
        depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      }),
    );
    emberGlow.position.set(0, 0.08, 0);
    emberGlow.scale.set(2.2, 1, 2.2);
    emberGlow.visible = false;
    emberGlow.layers.set(1);
    g.add(emberGlow);

    const flames = [];
    const specs = [
      [0, 0.68, 0, 1.05, 1.48, fireMaterials[0]],
      [-0.24, 0.50, 0.16, 0.72, 1.05, fireMaterials[1]],
      [0.24, 0.52, -0.14, 0.74, 1.12, fireMaterials[2]],
    ];
    for (const [fx, fy, fz, fw, fh, fmat] of specs) {
      const fl = new THREE.Mesh(quadGeo, fmat);
      fl.position.set(fx, fy, fz);
      fl.scale.set(fw, fh, 1);
      fl.visible = false;
      fl.layers.set(1);
      g.add(fl);
      flames.push({ mesh: fl, baseW: fw, baseH: fh, baseY: fy });
    }
    g.userData.emberGlow = emberGlow;
    g.userData.flames = flames;

  // --------------------------------------------------------------------------
  // 2. PIT -> 源石晶刺震撼地雷 (Originium Spike & Breaching Trap Hatch)
  // --------------------------------------------------------------------------
  } else if (def.trapKind === 'pit') {
    // Recessed octagonal blast hatch with caution collar, 4 hinged open blast petals & faceted Originium crystal spikes!
    w.slopedPrism(0, 0.03, 0, 0.94, 0.94, 0.86, 0.86, 0.06, 0.02, RI_DARK, TILE.HEAVY_ARMOR);
    w.chamferBox(0, 0.056, -0.40, 0.74, 0.024, 0.085, 0.006, RI_CAUTION, TILE.HAZARD);
    w.chamferBox(0, 0.056, 0.40, 0.74, 0.024, 0.085, 0.006, RI_CAUTION, TILE.HAZARD);
    w.chamferBox(-0.40, 0.056, 0, 0.085, 0.024, 0.74, 0.006, RI_CAUTION, TILE.HAZARD);
    w.chamferBox(0.40, 0.056, 0, 0.085, 0.024, 0.74, 0.006, RI_CAUTION, TILE.HAZARD);
    w.chamferBox(0, 0.022, 0, 0.68, 0.03, 0.68, 0.01, '#121318', TILE.PLAIN_METAL);

    // 4 deployed steel blast-shutter doors angled outward at corners
    for (let i = 0; i < 4; i++) {
      const a = (i * 0.5 + 0.25) * Math.PI;
      w.chamferBox(
        Math.cos(a) * 0.34, 0.11, Math.sin(a) * 0.34,
        0.24, 0.15, 0.04, 0.008, RI_STEEL, TILE.HEAVY_ARMOR, -a + Math.PI * 0.5, -0.48, 0,
      );
    }
    // Jagged faceted black-and-amber Originium crystal spike cluster + pneumatic tungsten penetrators!
    w.originiumCluster(0, 0.02, 0, 0.56, 6, s.x * 13 + s.y * 7 + 3, '#1e1920', '#d86b1c', null);
    for (const [ox, oz] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) {
      w.cylinder(ox, 0.16, oz, 0.006, 0.048, 0.28, 6, '#9aa5b4', TILE.PLAIN_METAL, 0, 0, 0, false);
    }
    addEmissivePart(em, 0, 0.09, 0, 0.16, 0.14, 0.16, '#ff7b1c', 0.4, 0.3, 0.2);

    g.add(weldMesh(w, pbrMat, true, true));
    g.add(weldMesh(em, emissiveMat, false, false));

  // --------------------------------------------------------------------------
  // 3. FENCE -> 罗德岛制式战术障碍物 (Official Arknights Roadblock / Crate, trap_001_crate)
  // --------------------------------------------------------------------------
  } else if (s.type === 'fence') {
    // Grounded hydraulic clamp baseplate
    w.slopedPrism(0, 0.045, 0, 0.94, 0.94, 0.88, 0.88, 0.09, 0.022, RI_DARK, TILE.HEAVY_ARMOR);
    for (const sx of [-0.41, 0.41]) {
      for (const sz of [-0.41, 0.41]) {
        w.slopedPrism(sx, 0.06, sz, 0.16, 0.16, 0.11, 0.11, 0.12, 0.015, RI_SLATE, TILE.PLAIN_METAL);
      }
    }
    // Iconic Arknights Roadblock Cubic Core (exact homage to 头像_装置_障碍物.png!)
    w.chamferBox(0, 0.43, 0, 0.80, 0.68, 0.82, 0.045, RI_LIGHT, TILE.RHODES_WHITE);
    // 4 heavy dark-alloy vertical corner bumper columns
    for (const sx of [-0.36, 0.36]) {
      for (const sz of [-0.37, 0.37]) {
        w.chamferBox(sx, 0.44, sz, 0.13, 0.70, 0.13, 0.02, RI_DARK, TILE.HEAVY_ARMOR);
      }
    }
    // Signature recessed top tray + twin opposing triangular alignment notches!
    w.chamferBox(0, 0.785, -0.32, 0.76, 0.055, 0.12, 0.014, RI_WHITE, TILE.PLAIN_METAL);
    w.chamferBox(0, 0.785, 0.32, 0.76, 0.055, 0.12, 0.014, RI_WHITE, TILE.PLAIN_METAL);
    w.chamferBox(-0.32, 0.785, 0, 0.12, 0.055, 0.56, 0.014, RI_WHITE, TILE.PLAIN_METAL);
    w.chamferBox(0.32, 0.785, 0, 0.12, 0.055, 0.56, 0.014, RI_WHITE, TILE.PLAIN_METAL);
    w.chamferBox(0, 0.758, 0, 0.56, 0.024, 0.56, 0.008, RI_SLATE, TILE.STEEL_DECK);
    // Twin triangular alignment teeth pointing inward on top tray
    w.cylinder(-0.22, 0.785, 0, 0.075, 0.075, 0.05, 3, RI_WHITE, TILE.PLAIN_METAL, 0, 0, 0, false);
    w.cylinder(0.22, 0.785, 0, 0.075, 0.075, 0.05, 3, RI_WHITE, TILE.PLAIN_METAL, 0, Math.PI, 0, false);

    // Recessed caution-striped side armor belts + enemy-facing anti-ram X-brace!
    w.chamferBox(-0.405, 0.42, 0, 0.035, 0.24, 0.58, 0.008, RI_CAUTION, TILE.HAZARD);
    w.chamferBox(0.405, 0.42, 0, 0.035, 0.20, 0.56, 0.008, RI_CAUTION, TILE.HAZARD);
    w.chamferBox(0, 0.42, -0.415, 0.56, 0.20, 0.035, 0.008, RI_CAUTION, TILE.HAZARD);
    w.chamferBox(0, 0.42, 0.415, 0.56, 0.20, 0.035, 0.008, RI_CAUTION, TILE.HAZARD);
    // Heavy steel X-bumper facing West enemy approach
    w.chamferBox(-0.428, 0.43, 0, 0.04, 0.065, 0.68, 0.008, RI_DARK, TILE.PLAIN_METAL, 0, 0.62, 0);
    w.chamferBox(-0.428, 0.43, 0, 0.04, 0.065, 0.68, 0.008, RI_DARK, TILE.PLAIN_METAL, 0, -0.62, 0);
    addEmissivePart(em, -0.415, 0.68, 0, 0.03, 0.045, 0.42, RI_AMBER);

    const bodyMesh = weldMesh(w, pbrMat, true, true);
    swapMeshes.push(bodyMesh);
    g.add(bodyMesh, weldMesh(em, emissiveMat, false, false));

  // --------------------------------------------------------------------------
  // 4. WALL_WOOD & WALL_STONE -> 明日方舟制式战术高台 / 重装源石装甲高台 (Neighbor-Aware!)
  // Seamless continuous elevated platform when adjacent; 0-11/2-10/6-16/7-18 style!
  // --------------------------------------------------------------------------
  } else if (s.type === 'wall_wood' || s.type === 'wall_stone') {
    const heavy = s.type === 'wall_stone';
    const hasN = (neighborMask & 1) !== 0;
    const hasS = (neighborMask & 2) !== 0;
    const hasE = (neighborMask & 4) !== 0;
    const hasW = (neighborMask & 8) !== 0;

    // Extend platform dimensions flush (+0.50) across connected neighbor edges!
    const zMin = hasN ? -0.50 : -0.47;
    const zMax = hasS ? 0.50 : 0.47;
    const xMin = hasW ? -0.50 : -0.47;
    const xMax = hasE ? 0.50 : 0.47;
    const spanZ = zMax - zMin;
    const midZ = (zMin + zMax) * 0.5;
    const spanX = xMax - xMin;
    const midX = (xMin + xMax) * 0.5;

    if (!heavy) {
      // 制式战术高台 (0-11 / 2-10 Modular Structural Steel & Precast Slate High-Ground Platform!)
      w.slopedPrism(midX, 0.11, midZ, spanX + 0.06, spanZ + 0.04, spanX, spanZ, 0.22, 0.025, CONCRETE_DARK, TILE.CONCRETE);
      // 4 dark-steel vertical H-beam support columns + open steel truss cross-bracing (2-10 look!)
      for (const sx of [-0.39, 0.39]) {
        for (const sz of [-0.39, 0.39]) {
          w.chamferBox(sx, 0.70, sz, 0.13, 1.02, 0.13, 0.016, RI_DARK, TILE.PLAIN_METAL);
        }
      }
      // Recessed dark steel core bulkhead inside truss bay so enemies can't walk/see gaps
      w.chamferBox(midX, 0.70, midZ, spanX - 0.12, 0.98, spanZ - 0.06, 0.02, '#2f3540', TILE.CORRUGATED);
      if (!hasW) {
        // West enemy-facing diagonal steel truss X-braces + angled ballistic armor apron
        w.chamferBox(-0.43, 0.70, 0, 0.05, 0.075, 0.88, 0.01, RI_CAUTION, TILE.PLAIN_METAL, 0, 0.82, 0);
        w.chamferBox(-0.43, 0.70, 0, 0.05, 0.075, 0.88, 0.01, RI_CAUTION, TILE.PLAIN_METAL, 0, -0.82, 0);
        w.slopedPrism(-0.46, 0.32, midZ, 0.18, spanZ - 0.02, 0.08, spanZ - 0.02, 0.42, 0.018, RI_SLATE, TILE.HEAVY_ARMOR);
      }
      // Top cantilevered chamfered precast concrete & steel-trimmed high-ground deck (y = WALL_TOP_Y = 1.38)
      w.chamferBox(midX, WALL_TOP_Y - 0.08, midZ, spanX + 0.04, 0.16, spanZ + 0.02, 0.022, RI_DARK, TILE.HEAVY_ARMOR);
      w.chamferBox(midX, WALL_TOP_Y - 0.015, midZ, spanX, 0.05, spanZ, 0.014, '#aeb6c2', TILE.CONCRETE);
      // Authentic Arknights [T] High-Ground Ranged Deployment Socket on top!
      w.tacticalPadT(0, WALL_TOP_Y - 0.01, 0, 0.82, 0.82, RI_SLATE, '#c3cbd6', RI_CAUTION);

      // Frontline West ballistic low parapet shield (protects ranged operators' feet without hiding Spine body!)
      if (!hasW) {
        w.slopedPrism(-0.455, WALL_TOP_Y + 0.13, midZ, 0.13, spanZ, 0.08, spanZ, 0.24, 0.016, RI_SLATE, TILE.HEAVY_ARMOR);
        w.chamferBox(-0.505, WALL_TOP_Y + 0.04, midZ, 0.035, 0.07, spanZ - 0.06, 0.006, RI_CAUTION, TILE.HAZARD);
        addEmissivePart(em, -0.51, WALL_TOP_Y + 0.16, 0, 0.024, 0.032, 0.56, RI_AMBER);
      }
      // Authentic 0-11 Yellow Tubular Safety Stanchions & Guardrails on exposed North / South ends!
      if (!hasN) w.guardrail(-0.38, WALL_TOP_Y, -0.44, 0.38, -0.44, 0.30, RI_CAUTION, RI_DARK);
      if (!hasS) w.guardrail(-0.38, WALL_TOP_Y, 0.44, 0.38, 0.44, 0.30, RI_CAUTION, RI_DARK);
      if (!hasE && (s.y % 3 === 0)) {
        w.ladder(0.50, 0.08, WALL_TOP_Y - 0.02, 0, 0.30, Math.PI * 0.5, RI_CAUTION);
      }
    } else {
      // 重装源石装甲高台 (7-18 / JT8-3 Monolithic Sloped Reactive-Armor High-Ground Bastion!)
      w.slopedPrism(midX, 0.14, midZ, spanX + 0.12, spanZ + 0.06, spanX + 0.04, spanZ + 0.02, 0.28, 0.03, RI_DARK, TILE.HEAVY_ARMOR);
      // Heavy sloped dark-titanium & composite armor core
      w.slopedPrism(midX, 0.74, midZ, spanX + 0.04, spanZ + 0.01, spanX - 0.02, spanZ, 0.98, 0.035, '#4c5462', TILE.HEAVY_ARMOR);
      // Rhodes clean off-white composite armor upper collar
      w.chamferBox(midX, WALL_TOP_Y - 0.11, midZ, spanX + 0.06, 0.22, spanZ + 0.02, 0.026, RI_LIGHT, TILE.RHODES_WHITE);
      w.chamferBox(midX, WALL_TOP_Y - 0.01, midZ, spanX + 0.02, 0.045, spanZ, 0.012, '#8b95a3', TILE.STEEL_DECK);
      w.tacticalPadT(0, WALL_TOP_Y - 0.005, 0, 0.84, 0.84, RI_DARK, RI_LIGHT, RI_CYAN);

      if (!hasW) {
        // Heavy sloped reactive-armor front shield + twin vertical buttress ribs + glowing Rhodes cyan strip!
        w.slopedPrism(-0.50, 0.56, 0, 0.18, 0.78, 0.08, 0.72, 0.74, 0.022, RI_DARK, TILE.HEAVY_ARMOR);
        for (const oz of [-0.30, 0.30]) {
          w.slopedPrism(-0.46, WALL_TOP_Y + 0.15, oz, 0.16, 0.28, 0.10, 0.24, 0.28, 0.018, RI_LIGHT, TILE.RHODES_WHITE);
        }
        w.chamferBox(-0.46, WALL_TOP_Y + 0.08, 0, 0.11, 0.14, 0.42, 0.014, RI_DARK, TILE.HEAVY_ARMOR);
        addEmissivePart(em, -0.54, WALL_TOP_Y - 0.10, 0, 0.03, 0.048, spanZ - 0.12, RI_CYAN);
      }
      if (!hasN) w.slopedPrism(0, WALL_TOP_Y + 0.13, -0.45, 0.82, 0.11, 0.74, 0.08, 0.24, 0.016, RI_SLATE, TILE.HEAVY_ARMOR);
      if (!hasS) w.slopedPrism(0, WALL_TOP_Y + 0.13, 0.45, 0.82, 0.11, 0.74, 0.08, 0.24, 0.016, RI_SLATE, TILE.HEAVY_ARMOR);
      if (!hasE) {
        for (const oz of [-0.28, 0.28]) {
          w.slopedPrism(0.49, 0.48, oz, 0.14, 0.16, 0.06, 0.14, 0.76, 0.015, RI_DARK, TILE.PLAIN_METAL);
        }
      }
    }

    const bodyMesh = weldMesh(w, pbrMat, true, true);
    swapMeshes.push(bodyMesh);
    g.add(bodyMesh);
    if (em.vertCount > 0) g.add(weldMesh(em, emissiveMat, false, false));

  // --------------------------------------------------------------------------
  // 5. GATE -> 罗德岛升降式液压防爆闸门 (1x2 Open-Sky Subterranean Hydraulic Blast Barrier)
  // Open-to-sky 1.56m wide central roadway (zero overhead roof blocking 36° top-down camera!)
  // + low-profile South hydraulic bollard + telescoping 1.38m subterranean armored blast wall!
  // --------------------------------------------------------------------------
  } else if (s.type === 'gate') {
    // Recessed heavy armored subterranean trench sill across the 1x2 passage
    w.chamferBox(0, 0.018, 0, 1.12, 0.036, 1.98, 0.012, RI_DARK, TILE.STEEL_DECK);
    w.chamferBox(-0.49, 0.028, 0, 0.11, 0.032, 1.54, 0.008, RI_CAUTION, TILE.HAZARD);
    w.chamferBox(0.49, 0.028, 0, 0.11, 0.032, 1.54, 0.008, RI_CAUTION, TILE.HAZARD);
    // Centerline floor guide strips marking the exact z=0 (y=s.cy) march axis
    for (const gx of [-0.34, 0, 0.34]) {
      addEmissivePart(em, gx, 0.040, 0, 0.18, 0.010, 0.065, RI_CYAN);
    }

    // North Wall-End Hydraulic Bulkhead (z = -0.89, background side: full 1.38m wall height, zero camera occlusion!)
    w.slopedPrism(0, 0.14, -0.89, 1.10, 0.24, 1.02, 0.22, 0.28, 0.02, RI_DARK, TILE.HEAVY_ARMOR);
    w.slopedPrism(0, 0.82, -0.89, 1.00, 0.22, 0.94, 0.20, 1.12, 0.022, RI_LIGHT, TILE.RHODES_WHITE);
    w.chamferBox(0, 0.72, -0.78, 0.26, 1.24, 0.04, 0.008, '#161a22', TILE.PLAIN_METAL);
    w.chamferBox(-0.50, 0.34, -0.89, 0.06, 0.32, 0.18, 0.008, RI_CAUTION, TILE.HAZARD);

    // South Low-Profile Hydraulic Actuator Bollard (z = +0.89, height 0.44m => zero 36°-camera occlusion on z=0 lane!)
    w.slopedPrism(0, 0.12, 0.89, 1.10, 0.24, 1.02, 0.22, 0.24, 0.02, RI_DARK, TILE.HEAVY_ARMOR);
    w.slopedPrism(0, 0.33, 0.89, 0.96, 0.20, 0.88, 0.18, 0.22, 0.018, RI_LIGHT, TILE.RHODES_WHITE);
    w.chamferBox(-0.48, 0.22, 0.89, 0.06, 0.18, 0.18, 0.008, RI_CAUTION, TILE.HAZARD);

    const bodyMesh = weldMesh(w, pbrMat, true, true);
    swapMeshes.push(bodyMesh);
    g.add(bodyMesh);
    if (em.vertCount > 0) g.add(weldMesh(em, emissiveMat, false, false));

    // Twin North & South gate status beacons (cyan when open, red when locked)
    const statusGeo = new GeoWelder()
      .chamferBox(0, 0.96, -0.89, 0.36, 0.055, 0.08, 0.008, '#ffffff', TILE.PLAIN_METAL)
      .chamferBox(0, 0.46, 0.89, 0.36, 0.055, 0.08, 0.008, '#ffffff', TILE.PLAIN_METAL)
      .build();
    const statusLight = new THREE.Mesh(statusGeo, s.gateOpen ? kit.gateOpenMat : kit.gateClosedMat);
    statusLight.userData.ownGeo = true;
    g.add(statusLight);

    // Telescoping Subterranean Armored Blast Barrier (rises to WALL_TOP_Y=1.38m when closed; retracts flush into trench when open!)
    const dw = new GeoWelder();
    dw.chamferBox(0, 0.68, 0, 0.84, 1.32, 1.54, 0.024, '#485260', TILE.HEAVY_ARMOR);
    dw.slopedPrism(-0.44, 0.38, 0, 0.14, 1.50, 0.06, 1.48, 0.64, 0.016, RI_SLATE, TILE.HEAVY_ARMOR);
    for (const hz of [-0.46, 0, 0.46]) {
      dw.chamferBox(0, 0.68, hz, 0.88, 1.28, 0.10, 0.012, RI_DARK, TILE.PLAIN_METAL);
    }
    dw.chamferBox(-0.44, 1.14, 0, 0.05, 0.16, 1.48, 0.008, RI_CAUTION, TILE.HAZARD);
    dw.chamferBox(0.43, 1.14, 0, 0.04, 0.14, 1.48, 0.008, RI_CAUTION, TILE.HAZARD);
    // Flush top [T] tactical plates (become drive-over steel trench plates at y=0.05m when retracted open!)
    dw.chamferBox(0, WALL_TOP_Y - 0.03, 0, 0.90, 0.06, 1.54, 0.014, '#9da6b4', TILE.STEEL_DECK);
    dw.tacticalPadT(0, WALL_TOP_Y - 0.005, -0.39, 0.72, 0.68, RI_SLATE, '#c3cbd6', RI_CAUTION);
    dw.tacticalPadT(0, WALL_TOP_Y - 0.005, 0.39, 0.72, 0.68, RI_SLATE, '#c3cbd6', RI_CAUTION);
    const blastDoor = weldMesh(dw, pbrMat, true, true);
    blastDoor.scale.y = s.gateOpen ? 0.032 : 1.0;
    blastDoor.position.y = s.gateOpen ? 0.004 : 0.0;
    g.add(blastDoor);

    g.userData.blastDoor = blastDoor;
    g.userData.statusLight = statusLight;

  // --------------------------------------------------------------------------
  // 6. TOWER_ARROW -> PRTS 哨戒防空速射塔 (2x2 Automated Twin-Rotary Sentinel Turret)
  // --------------------------------------------------------------------------
  } else if (s.type === 'tower_arrow') {
    // 2x2 octagonal chamfered tactical pad + 4 hydraulic stabilizer outriggers
    w.slopedPrism(0, 0.12, 0, 1.88, 1.88, 1.72, 1.72, 0.24, 0.04, CONCRETE_DARK, TILE.CONCRETE);
    for (let i = 0; i < 4; i++) {
      const a = (i * 0.5 + 0.25) * Math.PI;
      w.slopedPrism(Math.cos(a) * 0.74, 0.20, Math.sin(a) * 0.74, 0.34, 0.48, 0.22, 0.34, 0.32, 0.02, RI_DARK, TILE.HEAVY_ARMOR, -a);
      w.chamferBox(Math.cos(a) * 0.86, 0.07, Math.sin(a) * 0.86, 0.26, 0.10, 0.26, 0.014, RI_CAUTION, TILE.HAZARD, -a);
    }
    // Open steel lattice lower truss bay + Rhodes white armored electronics pylon
    w.trussBay(0, 0.72, 0, 1.24, 0.96, 1.24, 0.085, RI_DARK, true);
    w.slopedPrism(0, 0.96, 0, 1.06, 1.06, 0.94, 0.94, 1.44, 0.04, RI_LIGHT, TILE.RHODES_WHITE);
    w.chamferBox(0, 0.86, -0.49, 0.64, 0.56, 0.05, 0.01, RI_SLATE, TILE.VENT_LOUVER);
    w.chamferBox(0, 0.86, 0.49, 0.64, 0.56, 0.05, 0.01, RI_SLATE, TILE.VENT_LOUVER);
    // Upper rotary turret ring collar & service guardrail
    w.cylinder(0, 1.78, 0, 0.74, 0.82, 0.24, 16, RI_DARK, TILE.HEAVY_ARMOR);
    w.cylinder(0, 1.94, 0, 0.62, 0.66, 0.12, 16, RI_STEEL, TILE.PLAIN_METAL);
    addEmissivePart(em, -0.49, 1.34, 0, 0.04, 0.12, 0.58, RI_CYAN);
    addEmissivePart(em, 0, 1.34, 0.49, 0.44, 0.08, 0.04, RI_CYAN);

    const bodyMesh = weldMesh(w, pbrMat, true, true);
    swapMeshes.push(bodyMesh);
    g.add(bodyMesh, weldMesh(em, emissiveMat, false, false));

    // Articulated Unmanned PRTS Twin-Rotary Sentinel Turret
    const turret = new THREE.Group();
    turret.position.set(0, 2.18, 0);
    const tw = new GeoWelder();
    const tem = new GeoWelder();
    tw.slopedPrism(-0.08, 0.06, 0, 0.94, 0.78, 0.76, 0.66, 0.46, 0.035, RI_WHITE, TILE.RHODES_WHITE);
    tw.chamferBox(-0.24, 0.08, 0, 0.52, 0.36, 0.84, 0.024, RI_DARK, TILE.TECH_PANEL);
    // Side cylindrical ammunition drum + optical sensor pod
    tw.cylinder(-0.06, 0.04, 0.48, 0.22, 0.22, 0.26, 14, RI_SLATE, TILE.HEAVY_ARMOR, Math.PI * 0.5);
    tw.chamferBox(0.16, 0.34, -0.18, 0.34, 0.20, 0.26, 0.02, RI_DARK, TILE.TECH_PANEL);
    addEmissivePart(tem, 0.335, 0.34, -0.18, 0.03, 0.11, 0.16, RI_CYAN);
    // Whip telemetry antenna
    tw.cylinder(-0.34, 0.48, 0.24, 0.014, 0.022, 0.52, 8, RI_STEEL, TILE.PLAIN_METAL);
    turret.add(weldMesh(tw, pbrMat, true, true), weldMesh(tem, emissiveMat, false, false));

    const barrel = new THREE.Group();
    barrel.position.set(0.36, 0.05, 0);
    const bw = new GeoWelder();
    for (const oz of [-0.16, 0.16]) {
      // Perforated barrel cooling shroud + twin high-velocity rotary barrels + muzzle brake
      bw.cylinder(0.18, 0, oz, 0.085, 0.095, 0.52, 12, RI_DARK, TILE.VENT_LOUVER, 0, 0, Math.PI * 0.5);
      bw.cylinder(0.56, 0, oz, 0.044, 0.048, 0.64, 12, '#9aa5b4', TILE.PLAIN_METAL, 0, 0, Math.PI * 0.5);
      bw.chamferBox(0.88, 0, oz, 0.12, 0.11, 0.11, 0.014, RI_DARK, TILE.PLAIN_METAL);
    }
    barrel.add(weldMesh(bw, pbrMat, true, false));
    turret.add(barrel);
    turret.rotation.y = Math.PI;
    g.add(turret);
    g.userData.turret = turret;
    g.userData.barrel = barrel;
    g.userData.barrelBaseX = barrel.position.x;

  // --------------------------------------------------------------------------
  // 7. TOWER_BALLISTA -> 明日方舟重型攻坚弩炮 (2x2 Official Arknights Siege Ballista)
  // --------------------------------------------------------------------------
  } else if (s.type === 'tower_ballista') {
    // Brutalist dark-steel & concrete casemate emplacement with 4 corner anchor claws
    w.slopedPrism(0, 0.16, 0, 1.90, 1.90, 1.72, 1.72, 0.32, 0.04, RI_DARK, TILE.HEAVY_ARMOR);
    w.slopedPrism(0, 0.92, 0, 1.56, 1.56, 1.28, 1.28, 1.26, 0.045, '#46505e', TILE.HEAVY_ARMOR);
    // Corner armored buttress ribs & caution skirts
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        w.slopedPrism(sx * 0.66, 0.78, sz * 0.66, 0.32, 0.32, 0.22, 0.22, 1.18, 0.022, RI_DARK, TILE.PLAIN_METAL);
      }
    }
    w.chamferBox(-0.74, 0.38, 0, 0.08, 0.18, 1.06, 0.012, RI_CAUTION, TILE.HAZARD);
    // Rear spare armor-piercing bolt quiver rack
    w.chamferBox(0.72, 0.88, 0, 0.22, 0.56, 0.78, 0.02, RI_DARK, TILE.TECH_PANEL);
    for (const oz of [-0.22, 0, 0.22]) {
      w.cylinder(0.76, 1.26, oz, 0.025, 0.025, 0.52, 8, RI_STEEL, TILE.PLAIN_METAL);
      addEmissivePart(em, 0.76, 1.54, oz, 0.055, 0.10, 0.055, RI_CYAN);
    }
    // Top rotary armored turntable
    w.chamferBox(0, 1.62, 0, 1.44, 0.16, 1.44, 0.025, RI_LIGHT, TILE.RHODES_WHITE, 0, 0, 0, TILE.STEEL_DECK);
    w.cylinder(0, 1.76, 0, 0.66, 0.72, 0.16, 16, RI_DARK, TILE.HEAVY_ARMOR);
    addEmissivePart(em, -0.68, 1.18, 0, 0.04, 0.10, 0.76, RI_CYAN);

    const bodyMesh = weldMesh(w, pbrMat, true, true);
    swapMeshes.push(bodyMesh);
    g.add(bodyMesh, weldMesh(em, emissiveMat, false, false));

    // Articulated Arknights Heavy Mechanical Siege Ballista Carriage
    const turret = new THREE.Group();
    turret.position.set(0, 2.02, 0);
    const tw = new GeoWelder();
    const tem = new GeoWelder();
    // Heavy U-trunnion mount + rear ratcheting gear winch drum + laser rangefinder
    tw.slopedPrism(-0.08, 0.02, 0, 0.86, 0.76, 0.72, 0.64, 0.36, 0.028, RI_DARK, TILE.HEAVY_ARMOR);
    tw.cylinder(-0.42, 0.18, 0, 0.20, 0.20, 0.62, 14, '#7d8896', TILE.PLAIN_METAL, Math.PI * 0.5);
    tw.chamferBox(-0.14, 0.32, -0.26, 0.32, 0.18, 0.18, 0.018, RI_LIGHT, TILE.RHODES_WHITE);
    addEmissivePart(tem, 0.03, 0.32, -0.26, 0.03, 0.09, 0.09, '#ff3b48');
    turret.add(weldMesh(tw, pbrMat, true, true), weldMesh(tem, emissiveMat, false, false));

    const barrel = new THREE.Group();
    barrel.position.set(0.28, 0.16, 0);
    const bw = new GeoWelder();
    const bem = new GeoWelder();
    // Twin steel launch rails + swept dual-layer torsion composite bow limbs + cam pulleys + loaded cyan bolt!
    for (const oz of [-0.11, 0.11]) {
      bw.chamferBox(0.18, 0, oz, 1.38, 0.12, 0.075, 0.012, RI_STEEL, TILE.PLAIN_METAL);
    }
    bw.chamferBox(0.46, 0.02, 0, 0.26, 0.22, 0.44, 0.02, RI_DARK, TILE.HEAVY_ARMOR);
    for (const side of [-1, 1]) {
      // Upper & lower swept composite torsion bow arms
      for (const vy of [0.06, -0.05]) {
        bw.chamferBox(
          0.34, vy, side * 0.54,
          0.16, 0.065, 0.78, 0.012, RI_LIGHT, TILE.RHODES_WHITE, side * 0.36,
        );
      }
      // Mechanical pulley cam wheel at wingtip + steel tension bowstring
      bw.cylinder(0.18, 0.01, side * 0.88, 0.11, 0.11, 0.14, 12, RI_CAUTION, TILE.PLAIN_METAL);
      bw.cylinder(-0.14, 0.03, side * 0.45, 0.012, 0.012, 0.96, 6, '#cfd8e4', TILE.PLAIN_METAL, Math.PI * 0.5, side * 0.56, 0);
    }
    // Loaded glowing cyan armor-piercing heavy siege bolt!
    bw.cylinder(0.28, 0.08, 0, 0.032, 0.032, 1.18, 8, '#dce6f2', TILE.PLAIN_METAL, 0, 0, Math.PI * 0.5);
    addEmissivePart(bem, 0.92, 0.08, 0, 0.22, 0.085, 0.085, RI_CYAN, 0, 0.785, 0);
    barrel.add(weldMesh(bw, pbrMat, true, false), weldMesh(bem, emissiveMat, false, false));

    turret.add(barrel);
    turret.rotation.y = Math.PI;
    g.add(turret);
    g.userData.turret = turret;
    g.userData.barrel = barrel;
    g.userData.barrelBaseX = barrel.position.x;

  // --------------------------------------------------------------------------
  // 8. TOWER_ARTILLERY -> 城防源石重炮 (3x3 Heavy Originium Defense Siege Howitzer)
  // --------------------------------------------------------------------------
  } else if (s.type === 'tower_artillery') {
    // Monumental 3x3 octagonal armored casemate + 8 radial hydraulic recoil spades
    w.slopedPrism(0, 0.18, 0, 2.86, 2.86, 2.64, 2.64, 0.36, 0.05, CONCRETE_DARK, TILE.CONCRETE);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      w.slopedPrism(
        Math.cos(a) * 1.26, 0.24, Math.sin(a) * 1.26,
        0.42, 0.34, 0.24, 0.26, 0.42, 0.022, RI_DARK, TILE.HEAVY_ARMOR, -a,
      );
      if (i % 2 === 0) {
        w.chamferBox(Math.cos(a) * 1.38, 0.08, Math.sin(a) * 1.38, 0.22, 0.12, 0.32, 0.015, RI_CAUTION, TILE.HAZARD, -a);
      }
    }
    // Sloped octagonal armored bunker drum + Rhodes off-white composite armor casemate skirts
    w.cylinder(0, 1.08, 0, 1.08, 1.24, 1.48, 8, '#3f4754', TILE.HEAVY_ARMOR, 0, Math.PI / 8, 0, false);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5;
      w.slopedPrism(
        Math.cos(a) * 1.02, 0.96, Math.sin(a) * 1.02,
        0.34, 1.18, 0.20, 0.98, 1.12, 0.03, RI_LIGHT, TILE.RHODES_WHITE, -a,
      );
    }
    // Rear pressurized Originium propellant tanks & exhaust fan
    for (const oz of [-0.46, 0.46]) {
      w.cylinder(1.08, 0.94, oz, 0.20, 0.20, 1.04, 14, RI_WHITE, TILE.PLAIN_METAL);
      w.cylinder(1.08, 1.12, oz, 0.215, 0.215, 0.12, 14, RI_CAUTION, TILE.PLAIN_METAL);
    }
    w.cylinder(0, 1.92, 0, 1.04, 1.12, 0.24, 16, RI_DARK, TILE.STEEL_DECK);
    addEmissivePart(em, -1.16, 1.24, 0, 0.05, 0.14, 0.88, RI_AMBER);

    const bodyMesh = weldMesh(w, pbrMat, true, true);
    swapMeshes.push(bodyMesh);
    g.add(bodyMesh, weldMesh(em, emissiveMat, false, false));

    // Articulated Twin-Barrel Heavy Originium Siege Howitzer Turret
    const turret = new THREE.Group();
    turret.position.set(0, 2.34, 0);
    const tw = new GeoWelder();
    const tem = new GeoWelder();
    // Sloped angular armored turret house + rear autoloader bustle + rooftop HVAC fan + commander periscope!
    tw.slopedPrism(-0.14, 0.10, 0, 1.56, 1.32, 1.24, 1.08, 0.68, 0.045, RI_LIGHT, TILE.RHODES_WHITE);
    tw.chamferBox(-0.66, 0.14, 0, 0.72, 0.54, 1.16, 0.035, RI_DARK, TILE.TECH_PANEL);
    tw.hvacFanUnit(-0.62, 0.44, 0, 0.56, 0.12, 0.56, RI_SLATE, RI_DARK, RI_LIGHT, 'top');
    tw.chamferBox(0.18, 0.52, -0.28, 0.36, 0.22, 0.28, 0.02, RI_DARK, TILE.TECH_PANEL);
    addEmissivePart(tem, 0.365, 0.52, -0.28, 0.03, 0.10, 0.16, RI_AMBER);
    addEmissivePart(tem, -0.12, 0.16, 0.64, 0.62, 0.10, 0.03, RI_AMBER);
    addEmissivePart(tem, -0.12, 0.16, -0.64, 0.62, 0.10, 0.03, RI_AMBER);
    turret.add(weldMesh(tw, pbrMat, true, true), weldMesh(tem, emissiveMat, false, false));

    const barrel = new THREE.Group();
    barrel.position.set(0.48, 0.16, 0);
    const bw = new GeoWelder();
    const bem = new GeoWelder();
    // Mantlet shield + hydraulic elevation pistons + twin stepped siege barrels + slotted box muzzle brakes!
    bw.slopedPrism(-0.04, 0, 0, 0.36, 0.96, 0.28, 0.86, 0.44, 0.025, RI_DARK, TILE.HEAVY_ARMOR);
    for (const oz of [-0.26, 0.26]) {
      bw.cylinder(0.24, 0.18, oz, 0.055, 0.065, 0.62, 10, '#c89b3c', TILE.PLAIN_METAL, 0, 0, Math.PI * 0.46);
      bw.cylinder(0.32, 0, oz, 0.14, 0.155, 0.72, 16, RI_SLATE, TILE.PLAIN_METAL, 0, 0, Math.PI * 0.5);
      bw.cylinder(0.92, 0, oz, 0.105, 0.115, 0.84, 16, '#98a3b3', TILE.PLAIN_METAL, 0, 0, Math.PI * 0.5);
      // Slotted heavy artillery muzzle brake
      bw.chamferBox(1.38, 0, oz, 0.26, 0.22, 0.24, 0.022, RI_DARK, TILE.VENT_LOUVER);
      addEmissivePart(bem, 0.18, 0, oz, 0.18, 0.31, 0.31, '#ff9d2e');
    }
    barrel.add(weldMesh(bw, pbrMat, true, false), weldMesh(bem, emissiveMat, false, false));

    turret.add(barrel);
    turret.rotation.y = Math.PI;
    g.add(turret);
    g.userData.turret = turret;
    g.userData.barrel = barrel;
    g.userData.barrelBaseX = barrel.position.x;

  // --------------------------------------------------------------------------
  // 9. MAGIC_TOWER -> L-44“留声机”源石共鸣法术塔 (2x2 Official Arknights Gramophone Spire!)
  // Modeled directly after 头像_装置_R-45便携式_留声机_.png!
  // --------------------------------------------------------------------------
  } else if (def.isMagicTower) {
    const BRASS = '#c59e58';
    const ARTS_VIOLET = '#b47cff';
    // Stepped octagonal Leithanien dark-iron & brass resonance pedestal
    w.slopedPrism(0, 0.14, 0, 1.86, 1.86, 1.68, 1.68, 0.28, 0.04, RI_DARK, TILE.HEAVY_ARMOR);
    w.cylinder(0, 0.44, 0, 0.72, 0.84, 0.36, 8, '#2d313b', TILE.TECH_PANEL, 0, Math.PI / 8, 0, false);
    w.cylinder(0, 0.66, 0, 0.76, 0.76, 0.09, 16, BRASS, TILE.PLAIN_METAL);

    // 4 radial conduit stabilizer buttresses with glowing violet Arts channels
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5 + Math.PI * 0.25;
      w.slopedPrism(Math.cos(a) * 0.68, 0.38, Math.sin(a) * 0.68, 0.24, 0.46, 0.14, 0.32, 0.48, 0.018, RI_SLATE, TILE.HEAVY_ARMOR, -a);
      addEmissivePart(em, Math.cos(a) * 0.72, 0.46, Math.sin(a) * 0.72, 0.06, 0.26, 0.18, ARTS_VIOLET, -a);
    }

    // Iconic U-shaped Crescent Cradle Yoke (“留声机底座”!)
    w.chamferBox(0, 0.86, 0, 1.38, 0.16, 0.26, 0.024, RI_DARK, TILE.PLAIN_METAL);
    for (const sx of [-0.62, 0.62]) {
      w.slopedPrism(sx, 1.38, 0, 0.22, 0.28, 0.16, 0.22, 0.96, 0.02, RI_DARK, TILE.HEAVY_ARMOR);
      w.chamferBox(sx, 1.88, 0, 0.24, 0.12, 0.28, 0.016, BRASS, TILE.PLAIN_METAL);
    }
    // 4 swept angular geometric acoustic/Arts resonance horn wings (exact silhouette of R-45 / L-44!)
    for (const sx of [-1, 1]) {
      w.slopedPrism(sx * 0.46, 1.98, 0, 0.56, 0.16, 0.24, 0.12, 0.96, 0.02, RI_WHITE, TILE.RHODES_WHITE, 0, 0, -sx * 0.32);
      w.chamferBox(sx * 0.28, 2.38, 0, 0.14, 1.18, 0.20, 0.018, BRASS, TILE.PLAIN_METAL);
    }
    for (const sz of [-0.36, 0.36]) {
      w.slopedPrism(0, 1.86, sz, 0.36, 0.14, 0.20, 0.10, 0.88, 0.018, RI_LIGHT, TILE.TECH_PANEL, 0, sz > 0 ? 0.22 : -0.22, 0);
    }
    // Central hollow rectangular tuning tower frame at top
    w.chamferBox(0, 3.04, 0, 0.72, 0.10, 0.22, 0.014, RI_WHITE, TILE.PLAIN_METAL);
    addEmissivePart(em, 0, 0.66, 0, 0.62, 0.05, 0.62, ARTS_VIOLET);

    const bodyMesh = weldMesh(w, pbrMat, true, true);
    swapMeshes.push(bodyMesh);
    g.add(bodyMesh, weldMesh(em, emissiveMat, false, false));

    // Levitating rotating multi-shard Originium Arts Resonance Core
    const cw = new GeoWelder();
    cw.cylinder(0, 0.24, 0, 0.004, 0.24, 0.52, 6, '#d8b4ff', TILE.ORIGINIUM, 0, 0, 0, false);
    cw.cylinder(0, -0.24, 0, 0.24, 0.004, 0.52, 6, '#a05cff', TILE.ORIGINIUM, 0, 0, 0, false);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5;
      cw.cylinder(Math.cos(a) * 0.30, 0, Math.sin(a) * 0.30, 0.003, 0.065, 0.28, 5, '#ffd878', TILE.ORIGINIUM, 0, 0, 0, false);
    }
    const crystal = weldMesh(cw, emissiveMat, false, false);
    crystal.position.set(0, 2.25, 0);
    g.add(crystal);

    const runeRing = new THREE.Mesh(
      floorQuadGeo,
      new THREE.MeshBasicMaterial({
        map: kit.castTexture,
        color: 0xc896ff,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    runeRing.position.set(0, 2.22, 0);
    runeRing.scale.set(1.55, 1, 1.55);
    runeRing.layers.set(1);
    g.add(runeRing);
    g.userData.crystal = crystal;
    g.userData.runeRing = runeRing;

  // --------------------------------------------------------------------------
  // 10. KEEP -> 罗德岛陆行舰战术指挥中枢 + 官方3D蓝门保护目标 (3x3, Levels 1-4!)
  // --------------------------------------------------------------------------
  } else if (def.isKeep) {
    const lv = Math.max(1, Math.min(4, s.level || 1));
    const baseH = 1.65 + (lv - 1) * 0.26;

    // 3x3 heavy armored landship deck foundation + recessed perimeter anchor bolts
    w.slopedPrism(0.12, 0.16, 0, 2.94, 2.94, 2.78, 2.78, 0.32, 0.045, RI_DARK, TILE.HEAVY_ARMOR);
    w.chamferBox(-1.26, 0.06, 0, 0.32, 0.10, 2.54, 0.015, RI_CAUTION, TILE.HAZARD);

    // Lower sloped charcoal-navy armored hull bay (offset slightly East so the Blue Box docks cleanly on the West airlock!)
    w.slopedPrism(0.28, 0.32 + baseH * 0.28, 0, 2.42, 2.66, 2.24, 2.48, baseH * 0.58, 0.05, '#2b323e', TILE.HEAVY_ARMOR);
    // Clean Rhodes Island off-white modular composite upper superstructure
    w.slopedPrism(0.30, 0.32 + baseH * 0.74, 0, 2.28, 2.44, 2.08, 2.26, baseH * 0.48, 0.045, RI_WHITE, TILE.RHODES_WHITE);

    // West front airlock portal frame right behind the Blue Objective Box!
    w.chamferBox(-0.84, 0.88, 0, 0.28, 1.44, 1.62, 0.03, RI_DARK, TILE.HEAVY_ARMOR);
    w.chamferBox(-0.88, 0.84, 0, 0.14, 1.22, 1.32, 0.02, '#151a22', TILE.STEEL_DECK);
    addEmissivePart(em, -0.94, 1.48, 0, 0.05, 0.08, 1.24, RI_CYAN);
    for (const sz of [-0.68, 0.68]) {
      addEmissivePart(em, -0.94, 0.84, sz, 0.05, 1.18, 0.06, RI_CYAN);
    }

    // Side structural I-beam buttress ribs & deep cooling louver banks
    for (const sz of [-1.22, 1.22]) {
      for (const bx of [-0.35, 0.35, 1.05]) {
        w.slopedPrism(bx, 0.82, sz, 0.22, 0.22, 0.14, 0.14, 1.18, 0.018, RI_DARK, TILE.PLAIN_METAL);
      }
      w.chamferBox(0.35, 0.92, sz, 1.12, 0.48, 0.08, 0.012, RI_SLATE, TILE.VENT_LOUVER);
    }

    // Cantilevered Rhodes Island Command Bridge Deck on top (sloped armored visor + glowing cyan PRTS tactical windows!)
    const bridgeY = 0.34 + baseH + 0.28;
    w.slopedPrism(0.24, bridgeY, 0, 1.88, 2.02, 1.72, 1.84, 0.56, 0.04, RI_LIGHT, TILE.RHODES_WHITE);
    w.chamferBox(0.20, bridgeY + 0.31, 0, 1.84, 0.10, 1.94, 0.022, RI_DARK, TILE.ROOF_SLATE);
    // Wrap-around dark mullioned bridge window frame + glowing cyan tactical viewport
    w.chamferBox(-0.62, bridgeY + 0.02, 0, 0.12, 0.26, 1.48, 0.015, RI_DARK, TILE.PLAIN_METAL);
    addEmissivePart(em, -0.66, bridgeY + 0.02, 0, 0.05, 0.16, 1.34, RI_CYAN);
    for (const mx of [-0.42, 0, 0.42]) {
      w.chamferBox(-0.67, bridgeY + 0.02, mx, 0.07, 0.24, 0.05, 0.006, RI_DARK, TILE.PLAIN_METAL);
    }
    for (const sz of [-0.92, 0.92]) {
      addEmissivePart(em, 0.18, bridgeY + 0.02, sz, 1.12, 0.14, 0.05, RI_CYAN);
    }

    // Rooftop twin 7-blade HVAC turbine fans + pressurized coolant tank + safety rail!
    const roofY = bridgeY + 0.36;
    w.hvacFanUnit(0.68, roofY + 0.10, -0.48, 0.62, 0.20, 0.62, RI_SLATE, RI_DARK, RI_WHITE, 'top');
    w.hvacFanUnit(0.68, roofY + 0.10, 0.48, 0.62, 0.20, 0.62, RI_SLATE, RI_DARK, RI_WHITE, 'top');
    w.guardrail(-0.56, roofY, -0.84, -0.56, 0.84, 0.26, RI_CAUTION, RI_DARK, true);

    // Progressive visual upgrades for Keep Lv.2 - Lv.4!
    if (lv >= 2) {
      for (const sz of [-1.36, 1.36]) {
        w.slopedPrism(0.32, 0.68, sz, 1.62, 0.34, 1.38, 0.24, 0.86, 0.028, RI_LIGHT, TILE.RHODES_WHITE);
        addEmissivePart(em, 0.32, 0.82, sz + Math.sign(sz) * 0.15, 1.16, 0.07, 0.04, RI_CYAN);
      }
    }
    if (lv >= 3) {
      w.slopedPrism(0.05, roofY + 0.22, 0, 0.88, 0.96, 0.72, 0.80, 0.42, 0.028, RI_DARK, TILE.TECH_PANEL);
      addEmissivePart(em, -0.36, roofY + 0.22, 0, 0.04, 0.16, 0.56, '#ffd258');
    }
    if (lv >= 4) {
      for (const sz of [-1.18, 1.18]) {
        w.cylinder(1.22, 1.18, sz, 0.18, 0.18, 1.56, 14, RI_WHITE, TILE.PLAIN_METAL);
        addEmissivePart(em, 1.22, 1.46, sz, 0.39, 0.14, 0.39, RI_CYAN);
      }
    }

    const bodyMesh = weldMesh(w, pbrMat, true, true);
    swapMeshes.push(bodyMesh);
    g.add(bodyMesh, weldMesh(em, emissiveMat, false, false));

    // Sleek Rotating Landship Phased-Array Radar Mast (angled slatted radar dish + feed horn, ZERO cross shape!)
    const radar = new THREE.Group();
    const radarY = roofY + (lv >= 3 ? 0.44 : 0.04);
    radar.position.set(-0.08, radarY, 0);
    const rw = new GeoWelder();
    const rem = new GeoWelder();
    rw.cylinder(0, 0.24, 0, 0.08, 0.13, 0.48, 8, RI_DARK, TILE.PLAIN_METAL, 0, 0, 0, false);
    // Angled planar phased-array radar wing + rear counterweight truss + feed boom
    rw.slopedPrism(0.04, 0.56, 0, 0.14, 1.18, 0.09, 1.04, 0.38, 0.016, RI_WHITE, TILE.TECH_PANEL, 0, 0, -0.22);
    rw.chamferBox(-0.12, 0.54, 0, 0.22, 0.18, 0.46, 0.015, RI_DARK, TILE.PLAIN_METAL);
    rw.cylinder(0.24, 0.58, 0, 0.02, 0.02, 0.36, 8, RI_STEEL, TILE.PLAIN_METAL, 0, 0, Math.PI * 0.5);
    addEmissivePart(rem, 0.11, 0.56, 0, 0.03, 0.10, 0.92, RI_CYAN, 0, 0, -0.22);
    addEmissivePart(rem, -0.08, 0.82, 0, 0.07, 0.07, 0.07, '#ff4848');
    radar.add(weldMesh(rw, pbrMat, true, false), weldMesh(rem, emissiveMat, false, false));
    g.add(radar);
    g.userData.radar = radar;

    // Docked Authentic Arknights 3D Holographic Blue Protection Box (蓝门 / 保护目标)!
    const blueBox = createArknightsHoloBox({ width: 1.26, height: 1.32, depth: 1.28, isRed: false, pbrMat });
    blueBox.position.set(-1.12, 0.02, 0);
    g.add(blueBox);
    g.userData.holoBox = blueBox;

  // --------------------------------------------------------------------------
  // 11. ENEMY_TENT & ENEMY_TENT_BIG -> 整合运动野战哨站 & 爱国者源石祭坛大营 (7-18 style!)
  // --------------------------------------------------------------------------
  } else if (s.camp === 2) {
    const isBig = s.type === 'enemy_tent_big';
    const span = def.gw - 0.12;
    const REUNION_DARK = '#262326';
    const REUNION_IRON = '#443e42';
    const REUNION_RUST = '#7a3428';
    const REUNION_ORANGE = '#e25b22';
    const SANDBAG_COL = '#8e806a';

    // Weathered concrete & steel floor apron + curved sandbag fortification berm
    w.slopedPrism(0, 0.10, 0, span + 0.12, span + 0.12, span, span, 0.20, 0.03, '#3c383a', TILE.CONCRETE);
    for (const side of [-1, 1]) {
      w.chamferBox(side * (span * 0.46), 0.26, -span * 0.22, 0.24, 0.28, span * 0.48, 0.04, SANDBAG_COL, TILE.SANDBAG);
      w.chamferBox(-span * 0.18, 0.26, side * (span * 0.46), span * 0.52, 0.28, 0.24, 0.04, SANDBAG_COL, TILE.SANDBAG);
    }

    if (!isBig) {
      // 2x2 Reunion Armored Field Command Shelter + Crates + Originium Shards + Banner Mast
      w.slopedPrism(-0.10, 0.68, -0.06, 1.38, 1.34, 1.26, 1.22, 0.96, 0.035, REUNION_DARK, TILE.CORRUGATED);
      // Asymmetric sloped corrugated iron & crimson tarpaulin roof canopy
      w.chamferBox(-0.10, 1.24, -0.24, 1.54, 0.11, 0.84, 0.02, REUNION_RUST, TILE.ROOF_SLATE, 0, -0.34, 0);
      w.chamferBox(-0.10, 1.24, 0.24, 1.54, 0.11, 0.84, 0.02, REUNION_IRON, TILE.ROOF_SLATE, 0, 0.34, 0);
      w.chamferBox(-0.10, 1.39, -0.04, 1.58, 0.12, 0.14, 0.018, REUNION_DARK, TILE.PLAIN_METAL);
      // Stacked military ordnance crates & fuel drum
      w.chamferBox(0.62, 0.36, 0.52, 0.46, 0.38, 0.44, 0.02, '#5c4b3b', TILE.WOOD_SLAT, 0.18);
      w.cylinder(0.66, 0.42, -0.52, 0.18, 0.18, 0.52, 12, REUNION_RUST, TILE.PLAIN_METAL);
      w.originiumCluster(-0.68, 0.16, 0.58, 0.52, 5, s.x + s.y, '#1a1518', '#d93824', null);
      addEmissivePart(em, 0.58, 0.78, -0.06, 0.04, 0.14, 0.56, REUNION_ORANGE);
    } else {
      // 3x3 Reunion Command Compound featuring PATRIOT'S ORIGINIUM SHRINE (爱国者的源石祭坛 from 7-18!)
      // Rear Ursus armored command bunker
      w.slopedPrism(-0.56, 0.78, -0.36, 1.56, 1.88, 1.36, 1.68, 1.18, 0.04, REUNION_DARK, TILE.HEAVY_ARMOR);
      w.chamferBox(-0.56, 1.44, -0.36, 1.48, 0.16, 1.78, 0.025, REUNION_IRON, TILE.ROOF_SLATE);
      addEmissivePart(em, 0.16, 0.92, -0.36, 0.05, 0.16, 0.92, REUNION_ORANGE);

      // Authentic 7-18 Patriot's Originium Shrine (爱国者的源石祭坛: octagonal iron crucible + 8 curved claws + blood-red Originium core!)
      const ax = 0.56, az = 0.42;
      w.chamferBox(ax, 0.22, az, 1.24, 0.12, 1.24, 0.02, '#4a2222', TILE.HEAVY_ARMOR);
      w.cylinder(ax, 0.44, az, 0.48, 0.56, 0.34, 8, '#2b2d34', TILE.HEAVY_ARMOR, 0, Math.PI / 8, 0, false);
      w.cylinder(ax, 0.62, az, 0.42, 0.46, 0.12, 8, '#181418', TILE.ORIGINIUM, 0, 0, 0, false);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        w.slopedPrism(
          ax + Math.cos(a) * 0.42, 0.76, az + Math.sin(a) * 0.42,
          0.11, 0.14, 0.05, 0.08, 0.42, 0.01, '#68707d', TILE.PLAIN_METAL, -a, 0, 0.32,
        );
      }
      w.originiumCluster(ax, 0.56, az, 0.76, 7, 718, '#261216', '#ff2a2a', null);
      addEmissivePart(em, ax, 0.88, az, 0.26, 0.48, 0.26, '#ff2626', 0.4, 0.2, 0.25);
      w.chamferBox(0.62, 0.36, -0.86, 0.54, 0.42, 0.48, 0.02, '#5c4b3b', TILE.WOOD_SLAT, -0.22);
    }

    // Steel radio/banner mast + animated Reunion crimson-orange banner
    const mx = isBig ? -0.95 : 0.52;
    const mz = isBig ? 0.85 : -0.52;
    w.cylinder(mx, 1.45, mz, 0.036, 0.048, 2.5, 10, '#6a707a', TILE.PLAIN_METAL);
    g.add(weldMesh(w, pbrMat, true, true));
    if (em.vertCount > 0) g.add(weldMesh(em, emissiveMat, false, false));

    const bw = new GeoWelder();
    bw.chamferBox(0, 0, 0.28, 0.04, 0.62, 0.56, 0.006, REUNION_ORANGE, TILE.SANDBAG);
    bw.chamferBox(0, 0, 0.28, 0.048, 0.16, 0.34, 0.004, '#f4ede4', TILE.PLAIN_METAL);
    const banner = weldMesh(bw, pbrMat, true, false);
    banner.position.set(mx, 2.28, mz);
    g.add(banner);
    g.userData.banner = banner;

  // --------------------------------------------------------------------------
  // 12. RIIC DORMITORIES & 5 TACTICAL WORKSHOPS (2x2 Modular Landship Facilities!)
  // --------------------------------------------------------------------------
  } else {
    const isDormSmall = s.type === 'house_small';
    const isDormLarge = s.type === 'house_large';
    const isDorm = isDormSmall || isDormLarge;

    // Distinct official Arknights RIIC department accent color!
    const deptHex = isDorm ? RI_CYAN
      : s.type === 'shop_melee' ? '#f5b82e'   // RIIC Manufacturing Gold
        : s.type === 'shop_range' ? '#36c8ff' // RIIC Processing Sky-Cyan
          : s.type === 'shop_armor' ? '#d98a3c' // Heavy Foundry Ochre
            : s.type === 'shop_speed' ? '#2ee6a8' // RIIC Power Plant Emerald
              : '#ff7828';                        // Closure Engineering Orange

    // Grounded 2x2 chamfered steel base skid & modular container corner castings
    w.slopedPrism(0, 0.11, 0, 1.90, 1.90, 1.80, 1.80, 0.22, 0.03, RI_DARK, TILE.HEAVY_ARMOR);
    w.chamferBox(-0.88, 0.07, 0, 0.12, 0.10, 1.54, 0.012, RI_CAUTION, TILE.HAZARD);

    // Main RIIC Iso-Container Module Body
    const bodyW = 1.66, bodyD = 1.68, bodyH = 1.04;
    w.chamferBox(0.04, 0.22 + bodyH * 0.5, 0, bodyW, bodyH, bodyD, 0.035, isDorm ? RI_WHITE : RI_LIGHT, isDorm ? TILE.RHODES_WHITE : TILE.CORRUGATED);
    // Dark structural corner posts & roof header frame
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        w.chamferBox(0.04 + sx * (bodyW * 0.48), 0.22 + bodyH * 0.5, sz * (bodyD * 0.48), 0.14, bodyH + 0.04, 0.14, 0.018, RI_DARK, TILE.PLAIN_METAL);
      }
    }
    const roofY = 0.22 + bodyH;
    w.chamferBox(0.04, roofY + 0.07, 0, bodyW + 0.10, 0.14, bodyD + 0.10, 0.024, RI_DARK, TILE.ROOF_SLATE);
    // Glowing RIIC department identification light bar along West & South brow!
    addEmissivePart(em, 0.04 - bodyW * 0.5 - 0.04, roofY + 0.07, 0, 0.04, 0.065, bodyD * 0.78, deptHex);
    addEmissivePart(em, 0.04, roofY + 0.07, bodyD * 0.5 + 0.04, bodyW * 0.72, 0.065, 0.04, deptHex);

    // Recessed armored entry door + cabin windows with sun-hoods
    w.chamferBox(0.04 - bodyW * 0.5 - 0.01, 0.62, -0.36, 0.08, 0.72, 0.46, 0.012, RI_SLATE, TILE.HEAVY_ARMOR);
    w.chamferBox(0.04 - bodyW * 0.5 - 0.01, 0.78, 0.34, 0.08, 0.38, 0.62, 0.012, RI_DARK, TILE.PLAIN_METAL);
    w.chamferBox(0.04 - bodyW * 0.5 - 0.07, 0.99, 0.34, 0.14, 0.05, 0.68, 0.008, RI_SLATE, TILE.PLAIN_METAL);
    addEmissivePart(em, 0.04 - bodyW * 0.5 - 0.04, 0.78, 0.34, 0.03, 0.24, 0.50, isDorm ? '#ffd89a' : deptHex);

    if (isDormSmall) {
      // Mk.I Dormitory: cozy warm South panoramic window + entry step + rooftop HVAC fan & solar panel
      w.chamferBox(0.04, 0.78, bodyD * 0.5 + 0.01, 0.96, 0.38, 0.08, 0.012, RI_DARK, TILE.PLAIN_METAL);
      addEmissivePart(em, 0.04, 0.78, bodyD * 0.5 + 0.04, 0.84, 0.24, 0.03, '#ffda9e');
      w.hvacFanUnit(0.36, roofY + 0.22, -0.36, 0.62, 0.18, 0.62, RI_SLATE, RI_DARK, RI_WHITE, 'top');
      w.chamferBox(-0.34, roofY + 0.18, 0.28, 0.64, 0.06, 0.82, 0.012, '#28384d', TILE.TECH_PANEL, 0, 0, -0.14);
    } else if (isDormLarge) {
      // Mk.II Double-Deck RIIC Dormitory: cantilevered 2nd-story cabin module + exterior steel stair & rail!
      const s2Y = roofY + 0.14;
      w.chamferBox(0.14, s2Y + 0.44, -0.06, 1.44, 0.86, 1.42, 0.032, RI_WHITE, TILE.RHODES_WHITE);
      w.chamferBox(0.14, s2Y + 0.91, -0.06, 1.52, 0.12, 1.50, 0.022, RI_DARK, TILE.ROOF_SLATE);
      addEmissivePart(em, 0.14 - 0.74, s2Y + 0.48, -0.06, 0.04, 0.26, 0.86, '#ffdca2');
      addEmissivePart(em, 0.14, s2Y + 0.48, 0.67, 0.86, 0.24, 0.04, '#ffdca2');
      addEmissivePart(em, 0.14 - 0.77, s2Y + 0.91, -0.06, 0.04, 0.055, 1.16, RI_CYAN);
      w.ladder(0.04, 0.22, s2Y + 0.04, 0.88, 0.30, 0, RI_CAUTION);
      w.hvacFanUnit(0.42, s2Y + 1.05, -0.34, 0.56, 0.16, 0.56, RI_SLATE, RI_DARK, RI_WHITE, 'top');
    } else if (s.type === 'shop_melee') {
      // RIIC Manufacturing Station (Arms): exterior overhead A-frame mini gantry crane + forge chimney + fan!
      w.ibeam(-0.24, roofY + 0.56, 0.36, 1.34, 0.14, 0.12, 0.028, 'x', RI_CAUTION);
      for (const gx of [-0.76, 0.32]) {
        w.chamferBox(gx, roofY + 0.34, 0.36, 0.10, 0.44, 0.10, 0.012, RI_DARK, TILE.PLAIN_METAL);
      }
      w.cylinder(0.48, roofY + 0.48, -0.44, 0.14, 0.17, 0.72, 12, RI_DARK, TILE.PLAIN_METAL);
      addEmissivePart(em, 0.48, roofY + 0.84, -0.44, 0.22, 0.05, 0.22, '#ff6820');
      w.hvacFanUnit(-0.26, roofY + 0.23, -0.38, 0.64, 0.18, 0.64, RI_SLATE, RI_DARK, RI_LIGHT, 'top');
    } else if (s.type === 'shop_range') {
      // RIIC Processing Station (Ballistics): rooftop optical tracking dome + calibration dish & ammo canisters!
      w.cylinder(-0.22, roofY + 0.28, -0.24, 0.34, 0.38, 0.28, 16, RI_WHITE, TILE.TECH_PANEL);
      w.slopedPrism(-0.22, roofY + 0.52, -0.24, 0.52, 0.14, 0.42, 0.10, 0.36, 0.016, RI_WHITE, TILE.TECH_PANEL, 0.4, 0, -0.35);
      addEmissivePart(em, -0.30, roofY + 0.52, -0.24, 0.04, 0.14, 0.32, RI_CYAN, 0.4);
      for (const oz of [0.22, 0.52]) {
        w.cylinder(0.48, roofY + 0.32, oz, 0.13, 0.13, 0.38, 12, RI_CAUTION, TILE.PLAIN_METAL);
      }
    } else if (s.type === 'shop_armor') {
      // Heavy Alloy Foundry: A-frame sloped reactive armor test rack + twin white 0-11 pressurized gas tanks + twin fans!
      w.slopedPrism(-0.34, roofY + 0.34, 0.32, 0.68, 0.52, 0.18, 0.46, 0.42, 0.02, RI_SLATE, TILE.HEAVY_ARMOR);
      w.cylinder(0.44, roofY + 0.28, 0.38, 0.16, 0.16, 0.82, 14, RI_WHITE, TILE.PLAIN_METAL, 0, 0, Math.PI * 0.5);
      w.cylinder(0.44, roofY + 0.28, 0.38, 0.172, 0.172, 0.12, 14, RI_DARK, TILE.PLAIN_METAL, 0, 0, Math.PI * 0.5);
      w.hvacFanUnit(-0.32, roofY + 0.22, -0.38, 0.54, 0.16, 0.54, RI_SLATE, RI_DARK, RI_LIGHT, 'top');
      w.hvacFanUnit(0.36, roofY + 0.22, -0.38, 0.54, 0.16, 0.54, RI_SLATE, RI_DARK, RI_LIGHT, 'top');
    } else if (s.type === 'shop_speed') {
      // RIIC Originium Power Plant: glowing emerald-cyan cylindrical Originium reactor core in steel cage + HV coils!
      w.cylinder(-0.18, roofY + 0.44, -0.18, 0.30, 0.30, 0.64, 16, RI_DARK, TILE.PLAIN_METAL);
      addEmissivePart(em, -0.18, roofY + 0.44, -0.18, 0.46, 0.46, 0.46, '#2ee6a8');
      for (const ry of [0.24, 0.44, 0.64]) {
        w.cylinder(-0.18, roofY + ry, -0.18, 0.35, 0.35, 0.055, 16, RI_STEEL, TILE.PLAIN_METAL);
      }
      for (const gx of [0.36, 0.62]) {
        w.cylinder(gx, roofY + 0.34, 0.32, 0.09, 0.11, 0.44, 12, '#8b96a6', TILE.VENT_LOUVER);
      }
    } else {
      // Closure Engineering Drone Hangar: elevated [H] drone pad + parked 4-rotor Rhodes Island Engineering Drone!
      w.chamferBox(0.04, roofY + 0.18, 0, 1.38, 0.08, 1.38, 0.018, RI_SLATE, TILE.TACTICAL_PAD);
      for (const sx of [-0.60, 0.60]) {
        for (const sz of [-0.60, 0.60]) {
          addEmissivePart(em, 0.04 + sx, roofY + 0.23, sz, 0.08, 0.04, 0.08, '#ff8828');
        }
      }
      // Parked 3D Rhodes Island Quad-Rotor Engineering Drone on the roof pad!
      const dy = roofY + 0.32;
      w.slopedPrism(0.04, dy, 0, 0.38, 0.28, 0.28, 0.22, 0.14, 0.018, RI_WHITE, TILE.RHODES_WHITE);
      addEmissivePart(em, -0.15, dy, 0, 0.04, 0.06, 0.14, RI_CYAN);
      for (const sx of [-0.28, 0.28]) {
        for (const sz of [-0.28, 0.28]) {
          w.chamferBox(0.04 + sx * 0.6, dy + 0.02, sz * 0.6, 0.28, 0.025, 0.035, 0.005, RI_DARK, TILE.PLAIN_METAL, sx * sz > 0 ? 0.785 : -0.785);
          w.cylinder(0.04 + sx, dy + 0.04, sz, 0.15, 0.15, 0.02, 12, '#ff8828', TILE.PLAIN_METAL);
          w.chamferBox(0.04 + sx, dy + 0.055, sz, 0.24, 0.012, 0.03, 0.003, RI_LIGHT, TILE.PLAIN_METAL, sx + sz);
        }
      }
    }

    const bodyMesh = weldMesh(w, pbrMat, true, true);
    swapMeshes.push(bodyMesh);
    g.add(bodyMesh);
    if (em.vertCount > 0) g.add(weldMesh(em, emissiveMat, false, false));
  }

  // Battle-damage PBR material swap registration
  if (swapMeshes.length > 0) {
    g.userData.damageSwap = { meshes: swapMeshes, intact: pbrMat, damaged: pbrDamagedMat };
  }

  // Floating 3D HP bar (Layer 1, shown when damaged or enemy tent during wave)
  if (!def.isTrap) {
    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(def.gw * 0.82, 0.16),
      new THREE.MeshBasicMaterial({ color: 0x11151c, depthTest: false }),
    );
    const hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(def.gw * 0.78, 0.11),
      new THREE.MeshBasicMaterial({ color: s.camp === 2 ? 0xff4d4d : 0x5ae6a8, depthTest: false }),
    );
    hpFill.position.z = 0.01;
    hpBg.add(hpFill);
    const hpHeight = def.isKeep ? 3.95 : def.isMagicTower ? 3.45 : def.isTower ? 3.25 : s.type === 'house_large' ? 2.65 : 2.05;
    hpBg.position.set(0, hpHeight, 0);
    hpBg.layers.set(1);
    hpFill.layers.set(1);
    hpBg.visible = s.camp === 2;
    g.add(hpBg);
    g.userData.hpBg = hpBg;
    g.userData.hpFill = hpFill;
  }

  g.position.set(s.cx, 0, s.cy);
  g.userData.level = s.level;
  g.userData.neighborMask = neighborMask;
  return g;
}
