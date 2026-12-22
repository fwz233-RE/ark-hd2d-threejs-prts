import { BUILD_MAX_X, BUILD_MIN_X, GRID_H, GRID_W, PITCH_MAX_X, PITCH_MIN_X, STRUCTURES } from './data.js';

// Spatial grid & dual-layer pathfinding:
//   - Ground layer: melee/cavalry walk empty tiles & gates (allies pass gates; enemies are blocked by gates/walls).
//   - Wall-top layer: ranged units climb and traverse connected walls + gates for elevation bonus.
export class TacticalGrid {
  constructor(width = GRID_W, height = GRID_H) {
    this.w = width;
    this.h = height;
    this.cells = new Array(width * height).fill(null); // blocking/wall/building ref
    this.traps = new Array(width * height).fill(null); // pitch/pit ref
    this.structures = [];
    this.nextId = 1;
    this.version = 0;
  }

  idx(x, y) { return y * this.w + x; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }

  cellAt(x, y) {
    const gx = Math.floor(x), gy = Math.floor(y);
    return this.inBounds(gx, gy) ? this.cells[this.idx(gx, gy)] : null;
  }

  trapAt(x, y) {
    const gx = Math.floor(x), gy = Math.floor(y);
    return this.inBounds(gx, gy) ? this.traps[this.idx(gx, gy)] : null;
  }

  canPlace(typeId, gx, gy, ignoreZone = false) {
    const def = STRUCTURES[typeId];
    if (!def) return { ok: false, reason: '未知建筑' };
    if (gx < 0 || gy < 0 || gx + def.gw > this.w || gy + def.gh > this.h) {
      return { ok: false, reason: '超出战场范围' };
    }
    if (!ignoreZone) {
      if (def.zone === 'pitch') {
        if (gx < PITCH_MIN_X || gx + def.gw - 1 > PITCH_MAX_X) return { ok: false, reason: '陷阱需铺设在墙前橙框区' };
      } else if (def.zone === 'build') {
        if (gx < BUILD_MIN_X || gx + def.gw - 1 > BUILD_MAX_X) return { ok: false, reason: '防线建筑需建在右侧蓝框区' };
      }
      if (def.unique && this.structures.some(s => s.alive && s.type === typeId)) {
        return { ok: false, reason: `${def.name}每场只能建造一座` };
      }
    }
    for (let dy = 0; dy < def.gh; dy++) {
      for (let dx = 0; dx < def.gw; dx++) {
        const i = this.idx(gx + dx, gy + dy);
        if (def.isTrap) {
          if (this.traps[i] || this.cells[i]) return { ok: false, reason: '该格已被占用' };
        } else {
          if (this.cells[i] || this.traps[i]) return { ok: false, reason: '该格已被占用' };
        }
      }
    }
    return { ok: true };
  }

  place(typeId, gx, gy, extra = {}) {
    const def = STRUCTURES[typeId];
    const s = {
      uid: this.nextId++,
      type: typeId,
      def,
      x: gx,
      y: gy,
      gw: def.gw,
      gh: def.gh,
      cx: gx + def.gw * 0.5,
      cy: gy + def.gh * 0.5,
      camp: def.camp ?? 1,
      hp: extra.maxHp ?? def.maxHp,
      maxHp: extra.maxHp ?? def.maxHp,
      defense: extra.defense ?? def.defense ?? 0,
      alive: true,
      level: extra.level ?? 1,
      cooldown: 0,
      burning: 0,
      triggered: false,
      gateOpen: true,
      hitFlash: 0,
    };
    for (let dy = 0; dy < def.gh; dy++) {
      for (let dx = 0; dx < def.gw; dx++) {
        const i = this.idx(gx + dx, gy + dy);
        if (def.isTrap) this.traps[i] = s;
        else this.cells[i] = s;
      }
    }
    this.structures.push(s);
    this.version++;
    return s;
  }

  remove(s) {
    if (!s || !s.alive) return;
    s.alive = false;
    for (let dy = 0; dy < s.gh; dy++) {
      for (let dx = 0; dx < s.gw; dx++) {
        const i = this.idx(s.x + dx, s.y + dy);
        if (s.def.isTrap) {
          if (this.traps[i] === s) this.traps[i] = null;
        } else if (this.cells[i] === s) {
          this.cells[i] = null;
        }
      }
    }
    const idx = this.structures.indexOf(s);
    if (idx >= 0) this.structures.splice(idx, 1);
    this.version++;
  }

  isWallTop(gx, gy) {
    if (!this.inBounds(gx, gy)) return false;
    const s = this.cells[this.idx(gx, gy)];
    return Boolean(s && s.alive && s.camp === 1 && s.def.walkableWall);
  }

  isAlliedGroundPassable(gx, gy) {
    if (!this.inBounds(gx, gy)) return false;
    const s = this.cells[this.idx(gx, gy)];
    if (!s || !s.alive) return true;
    if (s.def.isGate) return s.camp === 1 && s.gateOpen;
    return !s.def.blocksGround;
  }

  isEnemyGroundPassable(gx, gy) {
    if (!this.inBounds(gx, gy)) return false;
    const s = this.cells[this.idx(gx, gy)];
    if (!s || !s.alive) return true;
    if (s.camp === 2) return true;
    return false;
  }

  findNearestPassable(gx, gy, mode = 'ally_ground', maxRadius = 4, filter = null) {
    const passable = (x, y) => {
      if (!this.inBounds(x, y)) return false;
      if (filter && !filter(x, y)) return false;
      if (mode === 'wall') return this.isWallTop(x, y);
      if (mode === 'enemy_ground') return this.isEnemyGroundPassable(x, y);
      return this.isAlliedGroundPassable(x, y);
    };
    const cx = Math.max(0, Math.min(this.w - 1, Math.floor(gx)));
    const cy = Math.max(0, Math.min(this.h - 1, Math.floor(gy)));
    if (passable(cx, cy)) return { x: cx, y: cy };
    let best = null, bestD2 = Infinity;
    for (let r = 1; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const nx = cx + dx, ny = cy + dy;
          if (!passable(nx, ny)) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = { x: nx, y: ny };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  // BFS shortest path on either ground (allied) or connected wall-top tiles.
  // When allowAdjacent is true and the goal tile itself is occupied by a blocking structure
  // (e.g. an enemy tent, tower, or building), routes to the closest reachable passable tile
  // adjacent to that structure/goal — while still returning null if gates/walls cut off access!
  findPath(sx, sy, tx, ty, mode = 'ally_ground', options = {}) {
    const startX = Math.max(0, Math.min(this.w - 1, Math.floor(sx)));
    const startY = Math.max(0, Math.min(this.h - 1, Math.floor(sy)));
    const goalX = Math.max(0, Math.min(this.w - 1, Math.floor(tx)));
    const goalY = Math.max(0, Math.min(this.h - 1, Math.floor(ty)));
    const passable = (x, y) => {
      if (mode === 'wall') return this.isWallTop(x, y);
      if (mode === 'enemy_ground') return this.isEnemyGroundPassable(x, y);
      return this.isAlliedGroundPassable(x, y);
    };

    const goalPassable = passable(goalX, goalY);
    if (!goalPassable && !options.allowAdjacent) return null;
    if (goalPassable && startX === goalX && startY === goalY) {
      const gSame = mode === 'ally_ground' ? this.cells[this.idx(goalX, goalY)] : null;
      if (gSame && gSame.alive && gSame.def.isGate) {
        return [{ x: gSame.cx, y: gSame.cy }];
      }
      return [{ x: goalX + 0.5, y: goalY + 0.5 }];
    }

    const size = this.w * this.h;
    const parent = new Int32Array(size).fill(-1);
    const startIdx = this.idx(startX, startY);
    const goalIdx = this.idx(goalX, goalY);
    const queue = new Int32Array(size);
    let head = 0, tail = 0;
    queue[tail++] = startIdx;
    parent[startIdx] = startIdx;

    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (head < tail) {
      const cur = queue[head++];
      if (goalPassable && cur === goalIdx) break;
      const cx = cur % this.w, cy = (cur - cx) / this.w;
      for (const [dx, dy] of dirs) {
        const nx = cx + dx, ny = cy + dy;
        if (!this.inBounds(nx, ny)) continue;
        const ni = this.idx(nx, ny);
        if (parent[ni] !== -1) continue;
        if (!passable(nx, ny)) continue;
        parent[ni] = cur;
        queue[tail++] = ni;
      }
    }

    let targetIdx = goalPassable ? goalIdx : -1;
    if (!goalPassable) {
      // Collect candidate passable tiles around the blocking structure (or within snap radius).
      const blocker = this.cells[goalIdx];
      const candidates = [];
      if (blocker && blocker.alive) {
        for (let y = blocker.y - 1; y <= blocker.y + blocker.gh; y++) {
          for (let x = blocker.x - 1; x <= blocker.x + blocker.gw; x++) {
            if (!this.inBounds(x, y) || !passable(x, y)) continue;
            const idx = this.idx(x, y);
            if (parent[idx] !== -1) candidates.push({ x, y, idx });
          }
        }
      } else {
        const snapR = options.snapRadius ?? 2;
        for (let dy = -snapR; dy <= snapR; dy++) {
          for (let dx = -snapR; dx <= snapR; dx++) {
            const x = goalX + dx, y = goalY + dy;
            if (!this.inBounds(x, y) || !passable(x, y)) continue;
            const idx = this.idx(x, y);
            if (parent[idx] !== -1) candidates.push({ x, y, idx });
          }
        }
      }
      let bestD2 = Infinity;
      for (const c of candidates) {
        const d2 = (c.x + 0.5 - tx) ** 2 + (c.y + 0.5 - ty) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          targetIdx = c.idx;
        }
      }
    }

    if (targetIdx === -1 || parent[targetIdx] === -1) return null;
    if (targetIdx === startIdx) {
      const gSame = mode === 'ally_ground' ? this.cells[startIdx] : null;
      if (gSame && gSame.alive && gSame.def.isGate) {
        return [{ x: gSame.cx, y: gSame.cy }];
      }
      return [{ x: startX + 0.5, y: startY + 0.5 }];
    }

    const path = [];
    let cur = targetIdx;
    while (cur !== startIdx) {
      const cx = cur % this.w, cy = (cur - cx) / this.w;
      path.push({ x: cx + 0.5, y: cy + 0.5 });
      cur = parent[cur];
    }
    path.reverse();
    return mode === 'ally_ground' ? this._funnelGatePaths(sx, sy, path) : path;
  }

  // Funnel allied ground paths orthogonally down the exact centerline (y = gate.cy)
  // of every 1x2 blast gate so operators never clip North/South gate pillars or door seams.
  _funnelGatePaths(sx, sy, path) {
    if (!path.length) return path;
    const safeGateY = (gate, colX) => {
      const yN = gate.y;
      const yS = gate.y + gate.gh - 1;
      const nOpen = this.inBounds(colX, yN) && this.isAlliedGroundPassable(colX, yN);
      const sOpen = this.inBounds(colX, yS) && this.isAlliedGroundPassable(colX, yS);
      if (nOpen && sOpen) return gate.cy;
      if (nOpen) return gate.cy - 0.28;
      if (sOpen) return gate.cy + 0.28;
      return gate.cy;
    };

    const out = [];
    let i = 0;

    // If starting directly inside a gate cell and immediately exiting into an adjacent column,
    // center on gate.cy before stepping out so we never rub a pillar on departure.
    const startGate = this.cellAt(sx, sy);
    if (startGate && startGate.alive && startGate.def.isGate && this.cellAt(path[0].x, path[0].y) !== startGate) {
      const exitEast = path[0].x >= startGate.cx;
      const exitCol = exitEast ? (startGate.x + startGate.gw) : (startGate.x - 1);
      const exitX = exitEast ? (startGate.x + startGate.gw + 0.45) : (startGate.x - 0.45);
      if (Math.abs(sy - startGate.cy) > 0.12) {
        out.push({ x: sx, y: startGate.cy });
      }
      if (path.length > 1 && Math.floor(path[0].x) === exitCol && Math.abs(path[0].y - startGate.cy) < 1.1) {
        i = 1;
      }
      out.push({ x: exitX, y: safeGateY(startGate, exitCol) });
    }

    while (i < path.length) {
      const g = this.cellAt(path[i].x, path[i].y);
      if (!g || !g.alive || !g.def.isGate) {
        out.push(path[i]);
        i++;
        continue;
      }

      let m = i;
      while (m + 1 < path.length && this.cellAt(path[m + 1].x, path[m + 1].y) === g) {
        m++;
      }

      // Replace off-center approach tile (y = 8.5 or 9.5) right next to the gate with an aligned approach point.
      if (out.length > 0) {
        const last = out[out.length - 1];
        const lastCol = Math.floor(last.x);
        if ((lastCol === g.x + g.gw || lastCol === g.x - 1) && Math.abs(last.y - g.cy) < 1.1) {
          out.pop();
        }
      }

      const prevPt = out.length > 0 ? out[out.length - 1] : { x: sx, y: sy };
      const enterFromEast = prevPt.x >= g.cx;
      const appCol = enterFromEast ? (g.x + g.gw) : (g.x - 1);
      const exitCol = enterFromEast ? (g.x - 1) : (g.x + g.gw);
      const appX = enterFromEast ? (g.x + g.gw + 0.45) : (g.x - 0.45);
      const exitX = enterFromEast ? (g.x - 0.45) : (g.x + g.gw + 0.45);

      if (enterFromEast ? prevPt.x >= g.x + g.gw : prevPt.x <= g.x) {
        out.push({ x: appX, y: safeGateY(g, appCol) });
      }
      out.push({ x: g.cx, y: g.cy });

      if (m < path.length - 1) {
        const nextPt = path[m + 1];
        const crossesThrough = enterFromEast ? (nextPt.x < g.x) : (nextPt.x > g.x + g.gw);
        if (crossesThrough) {
          if (m + 1 < path.length - 1 && Math.floor(nextPt.x) === exitCol && Math.abs(nextPt.y - g.cy) < 1.1) {
            m++;
          }
          out.push({ x: exitX, y: safeGateY(g, exitCol) });
        }
      }

      i = m + 1;
    }

    return out;
  }

  // Flood-fill ignite all connected pitch tiles (8-connected so diagonal oil pools catch fire too).
  ignitePitchNear(wx, wy, radius = 2.6, duration = 10) {
    const seeds = [];
    for (const s of this.structures) {
      if (s.alive && s.def.trapKind === 'pitch') {
        const d = Math.hypot(s.cx - wx, s.cy - wy);
        if (d <= radius) seeds.push(s);
      }
    }
    if (!seeds.length) return 0;
    const visited = new Set(seeds);
    const queue = [...seeds];
    while (queue.length) {
      const cur = queue.shift();
      cur.burning = Math.max(cur.burning, duration);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const n = this.trapAt(cur.x + dx, cur.y + dy);
          if (n && n.alive && n.def.trapKind === 'pitch' && !visited.has(n)) {
            visited.add(n);
            queue.push(n);
          }
        }
      }
    }
    return visited.size;
  }

  // Distance to closest tile of a structure from world point (wx, wy).
  distanceToStructure(wx, wy, s) {
    const cx = Math.max(s.x, Math.min(s.x + s.gw, wx));
    const cy = Math.max(s.y, Math.min(s.y + s.gh, wy));
    return Math.hypot(wx - cx, wy - cy);
  }
}
