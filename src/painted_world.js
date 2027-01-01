// Painted 2.5D Isometric Monpazier Exploration Engine (v4 — Disco Elysium Visual Lock)
// Features:
//  - Empty-stage painted Monpazier scenes (Place des Cornières, Parvis St-Dominique, Intérieur St-Dominique)
//  - Polygonal obstacle support (exact diagonal Halle roof & market stall footprints — zero roof-walking!)
//  - Realistic ~50% human perspective scale matching arches, stone well, umbrellas, & church doors
//  - Full painted transparent sprites for Hero (idle + 2 walk frames + back idle/walk), Claire, Benoît, Lucas, Henri, Mathilde
//  - Zero person-to-person collision so you glide cleanly past strolling crowds without snagging
//  - Living A* strolling Thursday-market locals scaling naturally by time of day (morning rush -> sunset -> concert evening)

import { getTimeBand, isWithinWindow } from './clock.js';
import { getNpcDelay } from './history.js';

function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-6) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getNpcScheduleInWorld(npc, clockMinutes, state = null) {
  const list = npc.schedule || [];
  const flags = state?.day?.dayFlags || {};
  const delay = getNpcDelay(state?.day, npc.id, clockMinutes);
  const effMinutes = clockMinutes - delay;
  for (const s of list) {
    if (!isWithinWindow(effMinutes, s.start, s.end)) continue;
    if (s.requiresFlag && !flags[s.requiresFlag]) continue;
    if (s.requiresNotFlag && flags[s.requiresNotFlag]) continue;
    if (Array.isArray(s.requiresNotFlags) && s.requiresNotFlags.some((fl) => Boolean(flags[fl]))) continue;
    if (Array.isArray(s.requiresAnyFlag) && !s.requiresAnyFlag.some((fl) => Boolean(flags[fl]))) continue;
    return s;
  }
  return null;
}

export function getActiveEavesdropsInScene(worldData, sceneId, clockMinutes, state = null) {
  const heard = state?.day?.heardEavesdrops || {};
  const flags = state?.day?.dayFlags || {};
  return (worldData.eavesdrops || []).filter((ev) => {
    if (ev.sceneId !== sceneId) return false;
    if (!isWithinWindow(clockMinutes, ev.start, ev.end)) return false;
    if (heard[ev.id]) return false;
    if (Array.isArray(ev.hideIfFlags) && ev.hideIfFlags.some((fl) => Boolean(flags[fl]))) return false;
    return true;
  });
}

const SHOPPER_SPRITES = [
  './assets/sprites/shopper1.webp?v=14',
  './assets/sprites/shopper2.webp?v=14',
  './assets/sprites/shopper3.webp?v=14',
  './assets/sprites/shopper4.webp?v=14'
];

export class PaintedMonpazierEngine {
  constructor({
    canvas,
    worldData,
    getState,
    isBlockedByUi,
    onTalkNpc,
    onEavesdrop,
    onHotspot,
    onStrollerTap,
    onSceneChanged,
    onProximityChanged,
    onLockedToast,
    onPortalBookmark,
    onWorldTimeChanged,
    onLiveClockTick,
    onPlayerAction,
    onHeroFootstep,
    isNpcOptionalChat
  }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.worldData = worldData;
    this.getState = getState;
    this.isBlockedByUi = isBlockedByUi;
    this.onTalkNpc = onTalkNpc;
    this.onEavesdrop = onEavesdrop;
    this.onHotspot = onHotspot;
    this.onStrollerTap = onStrollerTap;
    this.onSceneChanged = onSceneChanged;
    this.onProximityChanged = onProximityChanged;
    this.onLockedToast = onLockedToast;
    this.onPortalBookmark = onPortalBookmark;
    this.onWorldTimeChanged = onWorldTimeChanged;
    this.onLiveClockTick = onLiveClockTick;
    this.onPlayerAction = onPlayerAction;
    this.onHeroFootstep = onHeroFootstep;
    this._textWidthCache = new Map();
    this._lastPromptAt = 0;
    this._lastPromptX = -999;
    this._lastPromptY = -999;
    this._renderedWhileBlocked = false;
    this._lastFootstepPhase = 0;
    this.liveClockAccum = 0;
    this.isNpcOptionalChat = isNpcOptionalChat;

    this.sceneId = worldData.startSceneId || 'place_cornieres';
    this.scene = worldData.scenes[this.sceneId];
    this.spriteImgs = new Map();

    // Preload all scene paintings & transparent sprites
    Object.values(worldData.scenes).forEach((sc) => this.loadImage(sc.bgImage));
    [
      './assets/sprites/hero_idle.webp?v=14',
      './assets/sprites/hero_walk1.webp?v=14',
      './assets/sprites/hero_walk2.webp?v=14',
      './assets/sprites/hero_back_idle.webp?v=14',
      './assets/sprites/hero_back_walk1.webp?v=14',
      './assets/sprites/hero_m_market.webp?v=14',
      './assets/sprites/hero_m_evening.webp?v=14',
      './assets/sprites/hero_f_travel.webp?v=14',
      './assets/sprites/hero_f_market.webp?v=14',
      './assets/sprites/hero_f_evening.webp?v=14',
      './assets/sprites/bastien_idle.webp?v=14',
      ...SHOPPER_SPRITES
    ].forEach((src) => this.loadImage(src));
    Object.values(worldData.npcs).forEach((npc) => {
      if (npc.spriteSet?.idle) this.loadImage(npc.spriteSet.idle);
      if (npc.spriteSet?.walk) this.loadImage(npc.spriteSet.walk);
    });

    // Hero live state (feet coordinates in 1344x756 scene space — ZERO collision with NPCs/strollers!)
    this.hero = {
      x: worldData.startPos.x,
      y: worldData.startPos.y,
      facing: 1,
      facingBack: false,
      walkPhase: 0,
      isMoving: false
    };
    this.path = [];
    this.pendingAction = null;
    this.clickRipple = null;
    this.portalCooldownUntil = 0;

    // Camera
    this.cam = {
      x: this.hero.x,
      y: this.hero.y - 36,
      zoom: this.scene.defaultZoom || 1.48,
      targetZoom: this.scene.defaultZoom || 1.48
    };

    // Animated NPC runtime positions with physical portal-to-portal transit state
    this.npcRuntime = {};
    Object.values(worldData.npcs).forEach((npc) => {
      const sl = npc.schedule[0];
      this.npcRuntime[npc.id] = {
        sceneId: sl.sceneId,
        x: sl.x,
        y: sl.y,
        targetX: sl.x,
        targetY: sl.y,
        facing: sl.facing || 1,
        phase: Math.random() * 6,
        transitRoute: [],
        localPath: [],
        finalGoal: null,
        leavingMap: false,
        lastExitPortalId: sl.exitPortalId || null
      };
    });

    // Build polygonal A* nav grids & portal connectivity graph for every scene
    this.gridStep = 14;
    this.navGrids = new Map();
    Object.values(worldData.scenes).forEach((sc) => {
      this.navGrids.set(sc.id, this.buildNavGridForScene(sc));
    });
    this.portalGraph = this.buildPortalGraph(worldData);

    // Living strolling Thursday-market locals (no collision with player, smooth A* walking!)
    this.strollers = [];
    this.initStrollersForCurrentScene();

    // Gentle sunlit pollen motes
    this.motes = Array.from({ length: 34 }, (_, i) => ({
      x: (i * 197) % 1344,
      y: (i * 131) % 756,
      r: 1.0 + (i % 3) * 0.55,
      vx: 6 + (i % 5) * 2.0,
      phase: i * 0.9
    }));

    this.keys = { up: false, down: false, left: false, right: false };
    this.hoverEntity = null;
    this.nearestPrompt = null;
    this.fadeAlpha = 0;
    this.running = false;
    this.lastTime = 0;
    this.animTime = 0;

    this.bindEvents();
    this.resize();
  }

  loadImage(src) {
    if (!src) return null;
    if (this.spriteImgs.has(src)) return this.spriteImgs.get(src);
    const entry = { img: new Image(), ready: false, failed: false };
    entry.img.onload = () => { entry.ready = true; };
    entry.img.onerror = () => { entry.failed = true; };
    entry.img.src = src;
    this.spriteImgs.set(src, entry);
    return entry;
  }

  isHotspotVisible(hs) {
    if (!hs) return false;
    const st = this.getState();
    const mins = st?.day?.clockMinutes ?? 0;
    const flags = st?.day?.dayFlags || {};
    if (hs.requiresFlag && !flags[hs.requiresFlag]) return false;
    if (hs.hideIfFlag && flags[hs.hideIfFlag]) return false;
    if (Array.isArray(hs.hideIfFlags) && hs.hideIfFlags.some((fl) => Boolean(flags[fl]))) return false;
    if (hs.hideIfItem && (st?.day?.inventory || []).some((i) => i.id === hs.hideIfItem)) return false;
    if (typeof hs.minMinutes === 'number' && mins < hs.minMinutes) {
      if (!(hs.minMinutesOrFlag && flags[hs.minMinutesOrFlag])) return false;
    }
    if (typeof hs.maxMinutes === 'number' && mins > hs.maxMinutes) return false;
    return true;
  }

  loadWorld(newWorldData, targetSceneId, spawnX, spawnY) {
    this.cancelAutoWalk();
    this.worldData = newWorldData;
    Object.values(newWorldData.scenes).forEach((sc) => this.loadImage(sc.bgImage));
    Object.values(newWorldData.npcs).forEach((npc) => {
      if (npc.spriteSet?.idle) this.loadImage(npc.spriteSet.idle);
      if (npc.spriteSet?.walk) this.loadImage(npc.spriteSet.walk);
    });
    this.npcRuntime = {};
    Object.values(newWorldData.npcs).forEach((npc) => {
      const sl = npc.schedule[0];
      this.npcRuntime[npc.id] = {
        sceneId: sl.sceneId,
        x: sl.x,
        y: sl.y,
        targetX: sl.x,
        targetY: sl.y,
        facing: sl.facing || 1,
        phase: Math.random() * 6,
        transitRoute: [],
        localPath: [],
        finalGoal: null,
        leavingMap: false,
        lastExitPortalId: sl.exitPortalId || null
      };
    });
    this.navGrids.clear();
    Object.values(newWorldData.scenes).forEach((sc) => {
      this.navGrids.set(sc.id, this.buildNavGridForScene(sc));
    });
    this.portalGraph = this.buildPortalGraph(newWorldData);
    this.liveClockAccum = 0;
    const sid = targetSceneId && newWorldData.scenes[targetSceneId] ? targetSceneId : newWorldData.startSceneId;
    this.enterScene(sid, spawnX ?? newWorldData.startPos.x, spawnY ?? newWorldData.startPos.y, true);
  }

  // ==================== LIVING STROLLING MARKET CROWD (UNIQUE & COMPACT) ====================
  getDesiredStrollerCount(band) {
    if (this.sceneId === 'place_cornieres') {
      if (band === 'morning') return 3;
      if (band === 'afternoon') return 2;
      if (band === 'sunset') return 2;
      return 1;
    }
    if (['rue_notre_dame', 'rue_saint_jacques', 'porte_notre_dame', 'cafe_cornieres', 'rue_justice', 'eglise_parvis'].includes(this.sceneId)) {
      return band === 'night' ? 0 : 1;
    }
    if (this.sceneId === 'cafe') {
      return 1;
    }
    return 0;
  }

  initStrollersForCurrentScene() {
    const wps = this.scene.strollerWaypoints || [];
    if (!wps.length) {
      this.strollers = [];
      return;
    }
    // Strictly cap strollers <= unique sprite pool and <= unique waypoints (ZERO clones!)
    const sceneCap = this.sceneId === 'place_cornieres' ? 3 : 1;
    const maxCount = Math.min(sceneCap, SHOPPER_SPRITES.length, wps.length);
    const lines = this.worldData.strollerLines || ["« Bonjour ! »"];

    // Pick unique, well-separated sprites (Fisher-Yates shuffle on a copy)
    const uniqueSprites = [...SHOPPER_SPRITES];
    for (let k = uniqueSprites.length - 1; k > 0; k--) {
      const r = Math.floor(Math.random() * (k + 1));
      [uniqueSprites[k], uniqueSprites[r]] = [uniqueSprites[r], uniqueSprites[k]];
    }

    // Pick distinct, maximally spread-out starting waypoints so no two strollers ever spawn next to each other
    const pickedWps = [];
    const remaining = wps.map((p) => [p[0], p[1]]);
    if (remaining.length) {
      pickedWps.push(remaining.shift());
      while (pickedWps.length < maxCount && remaining.length) {
        let bestIdx = 0;
        let bestMinDist = -1;
        for (let r = 0; r < remaining.length; r++) {
          let minDist = Infinity;
          for (const chosen of pickedWps) {
            const d = Math.hypot(remaining[r][0] - chosen[0], remaining[r][1] - chosen[1]);
            if (d < minDist) minDist = d;
          }
          if (minDist > bestMinDist) {
            bestMinDist = minDist;
            bestIdx = r;
          }
        }
        pickedWps.push(remaining.splice(bestIdx, 1)[0]);
      }
    }

    this.strollers = [];
    for (let i = 0; i < pickedWps.length; i++) {
      const wp = pickedWps[i];
      this.strollers.push({
        id: `stroller_${this.sceneId}_${i}`,
        index: i,
        spriteSrc: uniqueSprites[i],
        x: wp[0],
        y: wp[1],
        facing: i % 2 === 0 ? 1 : -1,
        path: [],
        pauseTimer: 0.9 + i * 1.4,
        speed: 44 + i * 6,
        walkPhase: i * 1.7,
        isMoving: false,
        line: lines[i % lines.length]
      });
    }
  }

  updateStrollers(dt, band) {
    const activeCount = this.getDesiredStrollerCount(band);
    const wps = this.scene.strollerWaypoints || [];
    if (!activeCount || !wps.length) return;

    for (let i = 0; i < Math.min(activeCount, this.strollers.length); i++) {
      const st = this.strollers[i];
      if (st.path.length) {
        const next = st.path[0];
        const px = next.x - st.x;
        const py = next.y - st.y;
        const dist = Math.hypot(px, py);
        const heightRatio = Math.max(0.55, Math.min(1.15, this.getActorHeightAtY(st.y) / 86));
        const step = st.speed * heightRatio * dt;
        if (dist <= step + 1.5) {
          st.x = next.x;
          st.y = next.y;
          st.path.shift();
        } else {
          st.x += (px / dist) * step;
          st.y += (py / dist) * step;
        }
        st.isMoving = true;
        st.walkPhase += dt * 7.2;
        if (Math.abs(px) > 0.8) st.facing = px > 0 ? 1 : -1;
        if (!st.path.length) {
          st.isMoving = false;
          st.pauseTimer = 2.4 + Math.random() * 4.2;
        }
      } else {
        st.isMoving = false;
        st.pauseTimer -= dt;
        if (st.pauseTimer <= 0) {
          const targetWp = wps[Math.floor(Math.random() * wps.length)];
          if (Math.hypot(targetWp[0] - st.x, targetWp[1] - st.y) > 45) {
            st.path = this.computeAStar(st.x, st.y, targetWp[0], targetWp[1]);
          }
          if (!st.path.length) st.pauseTimer = 1.8;
        }
      }
    }
  }

  // ==================== POLYGONAL WALKABILITY & A* PATHFINDING ====================
  // Only environment boundaries, stalls, stone well, and diagonal Halle roof block walking.
  // People (NPCs & strolling shoppers) NEVER block the player!
  isPointWalkableInScene(scene, x, y) {
    if (x < 16 || y < 16 || x > scene.width - 16 || y > scene.height - 16) return false;
    const inAny = (scene.walkPolys || []).some((poly) => pointInPoly(x, y, poly));
    if (!inAny) return false;
    for (const ob of scene.obstacles || []) {
      if (x >= ob.x && x <= ob.x + ob.w && y >= ob.y && y <= ob.y + ob.h) return false;
    }
    for (const poly of scene.obstaclePolys || []) {
      if (pointInPoly(x, y, poly)) return false;
    }
    return true;
  }

  buildNavGridForScene(scene) {
    const step = this.gridStep;
    const cols = Math.ceil(scene.width / step);
    const rows = Math.ceil(scene.height / step);
    const cells = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      const cy = r * step + step * 0.5;
      for (let c = 0; c < cols; c++) {
        const cx = c * step + step * 0.5;
        cells[r * cols + c] = this.isPointWalkableInScene(scene, cx, cy) ? 0 : 1;
      }
    }
    return { cols, rows, step, cells };
  }

  findNearestWalkableCell(grid, col, row) {
    const { cols, rows, cells } = grid;
    const clampC = Math.max(0, Math.min(cols - 1, col));
    const clampR = Math.max(0, Math.min(rows - 1, row));
    if (cells[clampR * cols + clampC] === 0) return { col: clampC, row: clampR };
    for (let rad = 1; rad <= 12; rad++) {
      let best = null, bestD = Infinity;
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          const nc = clampC + dc, nr = clampR + dr;
          if (nc >= 0 && nr >= 0 && nc < cols && nr < rows && cells[nr * cols + nc] === 0) {
            const d = dc * dc + dr * dr;
            if (d < bestD) { bestD = d; best = { col: nc, row: nr }; }
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  buildPortalGraph(wData) {
    const graph = new Map();
    Object.values(wData.scenes || {}).forEach((sc) => {
      const edges = (sc.portals || []).map((p) => ({
        fromScene: sc.id,
        targetScene: p.targetScene,
        exitX: p.x,
        exitY: p.y,
        spawnX: p.spawnX ?? 640,
        spawnY: p.spawnY ?? 540,
        requiresFlag: p.requiresFlag || null
      }));
      graph.set(sc.id, edges);
    });
    return graph;
  }

  findSceneRoute(fromId, toId, state = null) {
    if (!fromId || !toId || fromId === toId) return [];
    const flags = state?.day?.dayFlags || {};
    const visited = new Set([fromId]);
    const queue = [[fromId, []]];
    while (queue.length) {
      const [curr, path] = queue.shift();
      const edges = this.portalGraph?.get(curr) || [];
      for (const e of edges) {
        if (e.requiresFlag && !flags[e.requiresFlag]) continue;
        if (visited.has(e.targetScene)) continue;
        const nextPath = [...path, e];
        if (e.targetScene === toId) return nextPath;
        visited.add(e.targetScene);
        queue.push([e.targetScene, nextPath]);
      }
    }
    return [];
  }

  computeAStar(startX, startY, goalX, goalY) {
    return this.computeAStarInScene(this.sceneId, startX, startY, goalX, goalY);
  }

  computeAStarInScene(sceneId, startX, startY, goalX, goalY) {
    const grid = this.navGrids.get(sceneId);
    if (!grid) return [];
    const { cols, rows, step, cells } = grid;
    const start = this.findNearestWalkableCell(grid, Math.floor(startX / step), Math.floor(startY / step));
    const goal = this.findNearestWalkableCell(grid, Math.floor(goalX / step), Math.floor(goalY / step));
    if (!start || !goal) return [];
    if (start.col === goal.col && start.row === goal.row) {
      return [{ x: goal.col * step + step * 0.5, y: goal.row * step + step * 0.5 }];
    }

    const total = cols * rows;
    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const inOpen = new Uint8Array(total);

    const idx = (c, r) => r * cols + c;
    const sIdx = idx(start.col, start.row);
    const gIdx = idx(goal.col, goal.row);
    const heap = [sIdx];
    const heapPush = (node) => {
      heap.push(node);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (fScore[heap[i]] >= fScore[heap[p]]) break;
        const tmp = heap[i]; heap[i] = heap[p]; heap[p] = tmp;
        i = p;
      }
    };
    const heapPop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        const len = heap.length;
        while (true) {
          let sm = i;
          const l = (i << 1) + 1, r = l + 1;
          if (l < len && fScore[heap[l]] < fScore[heap[sm]]) sm = l;
          if (r < len && fScore[heap[r]] < fScore[heap[sm]]) sm = r;
          if (sm === i) break;
          const tmp = heap[i]; heap[i] = heap[sm]; heap[sm] = tmp;
          i = sm;
        }
      }
      return top;
    };

    inOpen[sIdx] = 1;
    gScore[sIdx] = 0;
    fScore[sIdx] = Math.hypot(goal.col - start.col, goal.row - start.row);

    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414]
    ];

    let it = 0;
    while (heap.length && it++ < 4200) {
      const curr = heapPop();
      if (closed[curr]) continue;
      inOpen[curr] = 0;
      if (curr === gIdx) {
        const raw = [];
        let k = curr;
        while (k !== -1 && k !== sIdx) {
          const c = k % cols;
          const r = Math.floor(k / cols);
          raw.push({ x: c * step + step * 0.5, y: r * step + step * 0.5 });
          k = cameFrom[k];
        }
        raw.reverse();
        return raw.filter((_, i) => i === raw.length - 1 || i % 2 === 0);
      }
      closed[curr] = 1;
      const cc = curr % cols;
      const cr = Math.floor(curr / cols);
      for (const [dc, dr, cost] of dirs) {
        const nc = cc + dc, nr = cr + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const nIdx = idx(nc, nr);
        if (cells[nIdx] !== 0 || closed[nIdx]) continue;
        if (dc !== 0 && dr !== 0) {
          if (cells[idx(cc + dc, cr)] !== 0 || cells[idx(cc, cr + dr)] !== 0) continue;
        }
        const tg = gScore[curr] + cost;
        if (tg < gScore[nIdx]) {
          cameFrom[nIdx] = curr;
          gScore[nIdx] = tg;
          fScore[nIdx] = tg + Math.hypot(goal.col - nc, goal.row - nr);
          heapPush(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
    return [];
  }

  // ==================== PERSPECTIVE SCALING & CAMERA MATH ====================
  getActorHeightAtY(y) {
    const sc = this.scene;
    const t = Math.max(0, Math.min(1, (y - sc.scaleYMin) / Math.max(1, sc.scaleYMax - sc.scaleYMin)));
    return sc.heightMin + t * (sc.heightMax - sc.heightMin);
  }

  getBaseCoverScale() {
    const sx = this.viewW / this.scene.width;
    const sy = this.viewH / this.scene.height;
    return Math.max(sx, sy);
  }

  getTotalScale() {
    return this.getBaseCoverScale() * this.cam.zoom;
  }

  screenToScene(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const scale = this.getTotalScale();
    return {
      x: (sx - this.viewW / 2) / scale + this.cam.x,
      y: (sy - this.viewH / 2) / scale + this.cam.y
    };
  }

  // ==================== SCENE TRANSITIONS & SCHEDULES ====================
  enterScene(targetSceneId, spawnX, spawnY, snapCamera = true, snapNpcs = true) {
    const next = this.worldData.scenes[targetSceneId];
    if (!next) return;
    this.cancelAutoWalk();
    this._renderedWhileBlocked = false;
    this.sceneId = targetSceneId;
    this.scene = next;
    this.hero.x = spawnX ?? (next.width * 0.5);
    this.hero.y = spawnY ?? (next.height * 0.72);
    // Guarantee spawn is on valid walkable stone
    if (!this.isPointWalkableInScene(next, this.hero.x, this.hero.y)) {
      const grid = this.navGrids.get(targetSceneId);
      const cell = this.findNearestWalkableCell(grid, Math.floor(this.hero.x / grid.step), Math.floor(this.hero.y / grid.step));
      if (cell) {
        this.hero.x = cell.col * grid.step + grid.step * 0.5;
        this.hero.y = cell.row * grid.step + grid.step * 0.5;
      }
    }
    this.portalCooldownUntil = performance.now() + 780;
    this.fadeAlpha = 0.85;

    this.cam.targetZoom = next.defaultZoom || 1.4;
    if (snapCamera) {
      this.cam.zoom = this.cam.targetZoom;
      this.cam.x = this.hero.x;
      this.cam.y = this.hero.y - 36;
    }

    const st = this.getState();
    if (st?.day) {
      st.day.sceneId = this.sceneId;
      st.day.locationId = this.sceneId;
      st.day.heroX = Math.round(this.hero.x);
      st.day.heroY = Math.round(this.hero.y);
    }

    this.syncSchedules(snapNpcs);
    this.initStrollersForCurrentScene();
    if (this.onSceneChanged) this.onSceneChanged(this.scene);
  }

  // snapImmediately: put everyone on their marks (loading, rewinding, skipping ahead).
  // Otherwise villagers walk, and any minutes the clock just jumped are played out at 5 s per game minute.
  syncSchedules(snapImmediately = false) {
    const now = this.getState()?.day?.clockMinutes ?? 580;
    const from = this.simMinutes ?? now;
    const gap = now - from;
    this.simMinutes = now;
    if (snapImmediately || gap < 0 || gap > 20) { this.syncSchedulesAt(now, true); return; }
    for (let m = from + 1; m <= now; m++) {
      this.syncSchedulesAt(m, false);
      for (let i = 0; i < 20; i++) this.updateNpcTransit(0.25);
    }
    this.syncSchedulesAt(now, false);
  }

  syncSchedulesAt(mins, snapImmediately) {
    const st = this.getState();
    Object.values(this.worldData.npcs).forEach((npc) => {
      const rt = this.npcRuntime[npc.id];
      if (!rt) return;
      const slot = getNpcScheduleInWorld(npc, mins, st);

      if (!slot) {
        if (snapImmediately || !rt.sceneId) {
          rt.sceneId = null;
          rt.transitRoute = [];
          rt.localPath = [];
          rt.finalGoal = null;
          rt.leavingMap = false;
        } else if (!rt.leavingMap) {
          // Physically walk out the geographically logical exit archway/portal before going off-screen!
          const sc = this.worldData.scenes[rt.sceneId];
          const exitP = (rt.lastExitPortalId && sc?.portals?.find((p) => p.id === rt.lastExitPortalId)) || sc?.portals?.[0];
          if (exitP) {
            rt.leavingMap = true;
            rt.transitRoute = [];
            rt.finalGoal = null;
            rt.localPath = this.computeAStarInScene(rt.sceneId, rt.x, rt.y, exitP.x, exitP.y);
            if (!rt.localPath.length) rt.localPath = [{ x: exitP.x, y: exitP.y }];
          } else {
            rt.sceneId = null;
          }
        }
        return;
      }

      rt.leavingMap = false;
      rt.lastExitPortalId = slot.exitPortalId || null;
      if (snapImmediately || !rt.sceneId) {
        rt.sceneId = slot.sceneId;
        rt.x = slot.x;
        rt.y = slot.y;
        rt.targetX = slot.x;
        rt.targetY = slot.y;
        rt.facing = slot.facing || 1;
        rt.transitRoute = [];
        rt.localPath = [];
        rt.finalGoal = null;
        return;
      }

      // Live schedule change: physically walk portal-to-portal via A* instead of teleporting!
      if (rt.sceneId !== slot.sceneId) {
        if (rt.finalGoal && rt.finalGoal.sceneId === slot.sceneId) return; // already walking there!
        const route = this.findSceneRoute(rt.sceneId, slot.sceneId, st);
        if (route.length > 0) {
          rt.transitRoute = route;
          rt.finalGoal = { sceneId: slot.sceneId, x: slot.x, y: slot.y, facing: slot.facing || 1 };
          const hop = route[0];
          rt.localPath = this.computeAStarInScene(rt.sceneId, rt.x, rt.y, hop.exitX, hop.exitY);
          if (!rt.localPath.length) rt.localPath = [{ x: hop.exitX, y: hop.exitY }];
        } else {
          // No direct open portal path: snap safely
          rt.sceneId = slot.sceneId;
          rt.x = slot.x;
          rt.y = slot.y;
          rt.targetX = slot.x;
          rt.targetY = slot.y;
          rt.facing = slot.facing || 1;
          rt.transitRoute = [];
          rt.localPath = [];
          rt.finalGoal = null;
        }
      } else if (!rt.transitRoute.length) {
        const moved = Math.hypot(slot.x - rt.targetX, slot.y - rt.targetY) > 8;
        if (moved) {
          rt.targetX = slot.x;
          rt.targetY = slot.y;
          rt.facing = slot.facing || 1;
          rt.localPath = this.computeAStarInScene(rt.sceneId, rt.x, rt.y, slot.x, slot.y);
        }
      }
    });
  }


  syncNpcImmediately(npcId) {
    const st = this.getState();
    const mins = st?.day?.clockMinutes ?? 580;
    const npc = this.worldData?.npcs?.[npcId];
    const rt = this.npcRuntime?.[npcId];
    if (!npc || !rt) return;
    const slot = getNpcScheduleInWorld(npc, mins, st);
    if (!slot) {
      rt.sceneId = null;
      rt.transitRoute = [];
      rt.localPath = [];
      rt.finalGoal = null;
      rt.leavingMap = false;
      return;
    }
    rt.sceneId = slot.sceneId;
    rt.x = slot.x;
    rt.y = slot.y;
    rt.targetX = slot.x;
    rt.targetY = slot.y;
    rt.facing = slot.facing || 1;
    rt.lastExitPortalId = slot.exitPortalId || null;
    rt.transitRoute = [];
    rt.localPath = [];
    rt.finalGoal = null;
    rt.leavingMap = false;
  }

  updateNpcTransit(dt) {
    Object.values(this.worldData.npcs).forEach((npc) => {
      const rt = this.npcRuntime[npc.id];
      if (!rt || !rt.sceneId) return;
      const sc = this.worldData.scenes[rt.sceneId];
      if (!sc) return;

      if (rt.localPath && rt.localPath.length) {
        const next = rt.localPath[0];
        const ndx = next.x - rt.x;
        const ndy = next.y - rt.y;
        const nd = Math.hypot(ndx, ndy);
        const midH = ((sc.heightMin || 70) + (sc.heightMax || 120)) * 0.5;
        const locMult = typeof sc.moveSpeedMultiplier === 'number' ? sc.moveSpeedMultiplier : 1.0;
        const step = 84 * locMult * Math.max(0.75, Math.min(1.2, (midH / 92))) * dt;
        if (nd <= step + 2.0) {
          rt.x = next.x;
          rt.y = next.y;
          rt.localPath.shift();
        } else {
          rt.x += (ndx / nd) * step;
          rt.y += (ndy / nd) * step;
        }
        rt.phase += dt * 8.4;
        if (Math.abs(ndx) > 0.6) rt.facing = ndx > 0 ? 1 : -1;

        if (!rt.localPath.length) {
          if (rt.leavingMap) {
            rt.sceneId = null;
            rt.leavingMap = false;
            return;
          }
          if (rt.transitRoute && rt.transitRoute.length) {
            const hop = rt.transitRoute.shift();
            rt.sceneId = hop.targetScene;
            rt.x = hop.spawnX;
            rt.y = hop.spawnY;
            if (rt.transitRoute.length) {
              const nextHop = rt.transitRoute[0];
              rt.localPath = this.computeAStarInScene(rt.sceneId, rt.x, rt.y, nextHop.exitX, nextHop.exitY);
              if (!rt.localPath.length) rt.localPath = [{ x: nextHop.exitX, y: nextHop.exitY }];
            } else if (rt.finalGoal && rt.finalGoal.sceneId === rt.sceneId) {
              rt.targetX = rt.finalGoal.x;
              rt.targetY = rt.finalGoal.y;
              rt.facing = rt.finalGoal.facing || 1;
              rt.localPath = this.computeAStarInScene(rt.sceneId, rt.x, rt.y, rt.finalGoal.x, rt.finalGoal.y);
              rt.finalGoal = null;
            }
          }
        }
      } else {
        // Gentle idle glide if slight offset remains
        const ndx = rt.targetX - rt.x;
        const ndy = rt.targetY - rt.y;
        const nd = Math.hypot(ndx, ndy);
        if (nd > 2) {
          const ns = Math.min(nd, 72 * dt);
          rt.x += (ndx / nd) * ns;
          rt.y += (ndy / nd) * ns;
          rt.phase += dt * 7;
          if (Math.abs(ndx) > 0.8) rt.facing = ndx > 0 ? 1 : -1;
        } else {
          rt.phase += dt * 1.4;
        }
      }
    });
  }

  getPresentNpcs() {
    const list = [];
    for (const npc of Object.values(this.worldData.npcs)) {
      const rt = this.npcRuntime[npc.id];
      if (rt && rt.sceneId === this.sceneId) list.push({ npc, rt });
    }
    return list;
  }

  // ==================== INPUT & INTERACTION ====================
  bindEvents() {
    window.addEventListener('resize', () => this.resize());

    // Safe keyboard guard: never capture keys while typing in inputs or when dialogue/modals are open!
    window.addEventListener('keydown', (e) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (this.isBlockedByUi && this.isBlockedByUi()) return;

      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') { this.keys.up = true; this.cancelAutoWalk(); }
      else if (k === 's' || k === 'arrowdown') { this.keys.down = true; this.cancelAutoWalk(); }
      else if (k === 'a' || k === 'arrowleft') { this.keys.left = true; this.cancelAutoWalk(); }
      else if (k === 'd' || k === 'arrowright') { this.keys.right = true; this.cancelAutoWalk(); }
      else if (k === 'e' || k === ' ') {
        if (this.nearestPrompt) {
          e.preventDefault();
          this.triggerEntity(this.nearestPrompt);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') this.keys.up = false;
      else if (k === 's' || k === 'arrowdown') this.keys.down = false;
      else if (k === 'a' || k === 'arrowleft') this.keys.left = false;
      else if (k === 'd' || k === 'arrowright') this.keys.right = false;
    });

    window.addEventListener('blur', () => {
      this.keys = { up: false, down: false, left: false, right: false };
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.isBlockedByUi && this.isBlockedByUi()) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const pt = this.screenToScene(e.clientX, e.clientY);
      this.handleSceneClick(pt.x, pt.y);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.isBlockedByUi && this.isBlockedByUi()) {
        this.hoverEntity = null;
        this.canvas.style.cursor = 'default';
        return;
      }
      const pt = this.screenToScene(e.clientX, e.clientY);
      this.hoverEntity = this.pickEntityAt(pt.x, pt.y);
      this.canvas.style.cursor = this.hoverEntity ? 'pointer' : 'crosshair';
    });

    this.canvas.addEventListener('wheel', (e) => {
      if (this.isBlockedByUi && this.isBlockedByUi()) return;
      e.preventDefault();
      this.adjustZoom(e.deltaY > 0 ? -0.1 : 0.1);
    }, { passive: false });
  }

  adjustZoom(delta) {
    const minZ = this.scene?.minZoom || 1.0;
    const maxZ = this.scene?.maxZoom || 2.15;
    this.cam.targetZoom = Math.max(minZ, Math.min(maxZ, this.cam.targetZoom + delta));
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.viewW = parent.clientWidth || window.innerWidth;
    this.viewH = parent.clientHeight || window.innerHeight;
    this.canvas.width = Math.round(this.viewW * dpr);
    this.canvas.height = Math.round(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  pickEntityAt(sx, sy) {
    const st = this.getState();
    const mins = st?.day?.clockMinutes ?? 580;
    const band = getTimeBand(mins);

    // 1. Active eavesdrop bubbles
    for (const ev of getActiveEavesdropsInScene(this.worldData, this.sceneId, mins, st)) {
      const h = this.getActorHeightAtY(ev.y);
      if (Math.hypot(sx - ev.x, sy - (ev.y - h - 14)) <= 36) {
        return { kind: 'eavesdrop', id: ev.id, x: ev.x, y: ev.y, label: `${st?.uiLang === 'en' ? '👂 Listen in ·' : '👂 Écouter ·'} ${ev.title}`, payload: ev };
      }
    }

    // 2. Named NPCs
    for (const { npc, rt } of this.getPresentNpcs()) {
      const h = this.getActorHeightAtY(rt.y);
      const halfW = Math.max(16, h * 0.30);
      if (sx >= rt.x - halfW && sx <= rt.x + halfW && sy >= rt.y - h - 6 && sy <= rt.y + 6) {
        const isOpt = this.isNpcOptionalChat ? this.isNpcOptionalChat(npc) : false;
        return { kind: 'npc', id: npc.id, x: rt.x, y: rt.y, label: isOpt ? `☕ Bavarder · ${npc.name} (Optionnel)` : `💬 Parler à ${npc.name}`, payload: npc };
      }
    }

    // 3. Portals
    for (const p of this.scene.portals || []) {
      if (Math.hypot(sx - p.x, sy - p.y) <= (p.radius || 44)) {
        return { kind: 'portal', id: p.id, x: p.x, y: p.y, label: `${p.icon} ${p.label}`, payload: p };
      }
    }

    // 4. Hotspots (only visible ones!)
    for (const hs of (this.scene.hotspots || []).filter((h) => this.isHotspotVisible(h))) {
      if (Math.hypot(sx - hs.x, sy - hs.y) <= 28) {
        return { kind: 'hotspot', id: hs.id, x: hs.x, y: hs.y, label: `${hs.icon} ${hs.prompt || hs.label}`, payload: hs };
      }
    }

    // 5. Strolling market locals (quick ambient French remark on click!)
    const activeCount = this.getDesiredStrollerCount(band);
    for (let i = 0; i < Math.min(activeCount, this.strollers.length); i++) {
      const stObj = this.strollers[i];
      const h = this.getActorHeightAtY(stObj.y);
      const halfW = Math.max(12, h * 0.25);
      if (sx >= stObj.x - halfW && sx <= stObj.x + halfW && sy >= stObj.y - h && sy <= stObj.y + 4) {
        return { kind: 'stroller', id: stObj.id, x: stObj.x, y: stObj.y, label: '💬 Habitant du marché', payload: stObj };
      }
    }
    return null;
  }

  handleSceneClick(sx, sy) {
    if (this.onPlayerAction) this.onPlayerAction('scene_click');
    const hit = this.pickEntityAt(sx, sy);
    if (hit) {
      if (hit.kind === 'stroller') {
        if (this.onStrollerTap) this.onStrollerTap(hit.payload);
        return;
      }
      this.clickRipple = { x: hit.x, y: hit.y, age: 0, gold: true };
      const dist = Math.hypot(this.hero.x - hit.x, this.hero.y - hit.y);
      if (dist <= 62) {
        this.cancelAutoWalk();
        this.triggerEntity(hit);
      } else {
        this.pendingAction = hit;
        this.path = this.computeAStar(this.hero.x, this.hero.y, hit.x, hit.y);
      }
      return;
    }

    this.pendingAction = null;
    this.clickRipple = { x: sx, y: sy, age: 0, gold: false };
    this.path = this.computeAStar(this.hero.x, this.hero.y, sx, sy);
  }

  cancelAutoWalk() {
    this.path = [];
    this.pendingAction = null;
  }

  triggerEntity(ent) {
    if (!ent) return;
    const dx = ent.x - this.hero.x;
    if (Math.abs(dx) > 4) this.hero.facing = dx >= 0 ? 1 : -1;

    if (ent.kind === 'portal') {
      if (performance.now() < this.portalCooldownUntil) return;
      const p = ent.payload;
      const st = this.getState();
      if (p.requiresFlag && !st?.day?.dayFlags?.[p.requiresFlag]) {
        if (this.onLockedToast) this.onLockedToast(p.lockedToast || 'Not quite yet!');
        return;
      }
      if (st?.day && p.travelMinutes) {
        st.day.clockMinutes = Math.min(23 * 60 + 50, st.day.clockMinutes + p.travelMinutes);
        if (this.onWorldTimeChanged) this.onWorldTimeChanged();
      }
      this.enterScene(p.targetScene, p.spawnX, p.spawnY, true, false); // villagers keep walking while you change street
      if (p.bookmarkLabel && this.onPortalBookmark) {
        this.onPortalBookmark(p.bookmarkLabel);
      }
    } else if (ent.kind === 'npc' && this.onTalkNpc) {
      this.onTalkNpc(ent.payload);
    } else if (ent.kind === 'eavesdrop' && this.onEavesdrop) {
      this.onEavesdrop(ent.payload);
    } else if (ent.kind === 'hotspot' && this.onHotspot) {
      this.onHotspot(ent.payload);
    }
  }

  triggerNearestPrompt() {
    if (this.nearestPrompt) this.triggerEntity(this.nearestPrompt);
  }

  // ==================== 60FPS LOOP ====================
  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.syncSchedules(true);
    const tick = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.10, Math.max(0, (now - this.lastTime) / 1000));
      this.lastTime = now;
      const blocked = Boolean(this.isBlockedByUi && this.isBlockedByUi());
      if (blocked) {
        if (!this._renderedWhileBlocked) {
          this.render();
          this._renderedWhileBlocked = true;
        }
      } else {
        this._renderedWhileBlocked = false;
        this.update(dt);
        this.render();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
  }

  update(dt) {
    this.animTime += dt;
    if (this.fadeAlpha > 0) this.fadeAlpha = Math.max(0, this.fadeAlpha - dt * 2.8);

    const st = this.getState();
    const band = getTimeBand(st?.day?.clockMinutes ?? 580);
    const blocked = this.isBlockedByUi && this.isBlockedByUi();

    // Per-location perspective-aware walk speed (normalized to each scene's midpoint height + moveSpeedMultiplier)
    const midH = ((this.scene.heightMin || 70) + (this.scene.heightMax || 120)) * 0.5;
    const localPersp = Math.max(0.75, Math.min(1.25, this.getActorHeightAtY(this.hero.y) / Math.max(30, midH)));
    const locMult = typeof this.scene.moveSpeedMultiplier === 'number' ? this.scene.moveSpeedMultiplier : 1.0;
    const speed = 124 * locMult * localPersp;

    let dx = 0, dy = 0;
    this.hero.isMoving = false;

    if (!blocked) {
      if (this.keys.left) dx -= 1;
      if (this.keys.right) dx += 1;
      if (this.keys.up) dy -= 1;
      if (this.keys.down) dy += 1;

      if (dx !== 0 || dy !== 0) {
        if (this.onPlayerAction) this.onPlayerAction('walk_key');
        const len = Math.hypot(dx, dy);
        const mx = (dx / len) * speed * dt;
        const my = (dy / len) * speed * 0.82 * dt;
        if (this.isPointWalkableInScene(this.scene, this.hero.x + mx, this.hero.y)) this.hero.x += mx;
        if (this.isPointWalkableInScene(this.scene, this.hero.x, this.hero.y + my)) this.hero.y += my;
        this.hero.isMoving = true;
        this.hero.walkPhase += dt * 10.5;
        if (Math.abs(mx) > 0.15) this.hero.facing = mx > 0 ? 1 : -1;
        this.hero.facingBack = my < -0.35 && Math.abs(my) > Math.abs(mx) * 0.55;
      } else if (this.path.length) {
        let budget = speed * dt;
        while (this.path.length && budget > 0) {
          const next = this.path[0];
          const px = next.x - this.hero.x;
          const py = next.y - this.hero.y;
          const effDist = Math.hypot(px, py / 0.82);
          if (effDist <= budget) {
            this.hero.x = next.x;
            this.hero.y = next.y;
            this.path.shift();
            budget -= effDist;
          } else {
            const ratio = budget / Math.max(0.0001, effDist);
            this.hero.x += px * ratio;
            this.hero.y += py * ratio;
            budget = 0;
          }
          if (Math.abs(px) > 0.8) this.hero.facing = px > 0 ? 1 : -1;
          this.hero.facingBack = py < -0.8 && Math.abs(py) > Math.abs(px) * 0.55;
        }
        this.hero.isMoving = true;
        this.hero.walkPhase += dt * 10.5;

        if (this.pendingAction && Math.hypot(this.hero.x - this.pendingAction.x, this.hero.y - this.pendingAction.y) <= 58) {
          const act = this.pendingAction;
          this.cancelAutoWalk();
          this.triggerEntity(act);
        }
      } else if (this.pendingAction) {
        const act = this.pendingAction;
        this.pendingAction = null;
        if (Math.hypot(this.hero.x - act.x, this.hero.y - act.y) <= 78) {
          this.triggerEntity(act);
        }
      }

      if (this.hero.isMoving && this.onHeroFootstep) {
        const stepIdx = Math.floor(this.hero.walkPhase / Math.PI);
        if (stepIdx !== this._lastFootstepPhase) {
          this._lastFootstepPhase = stepIdx;
          this.onHeroFootstep(Boolean(this.scene?.isInterior));
        }
      }
    }

    // Persist hero scene coords ONLY while actively playing (NEVER overwrite during rewind/jump-forward!)
    if (!blocked && st?.day) {
      st.day.sceneId = this.sceneId;
      st.day.locationId = this.sceneId;
      st.day.heroX = Math.round(this.hero.x);
      st.day.heroY = Math.round(this.hero.y);
    }

    // Update physical portal-to-portal NPC transit, strolling locals, & gentle live clock (ALL pause 100% in dialogue/menus!)
    if (!blocked) {
      this.updateNpcTransit(dt);
      this.updateStrollers(dt, band);

      // Gentle live Monpazier exploration clock: +1 game minute every 5 real seconds while strolling
      if (st?.act === 'monpazier' && st?.day) {
        this.liveClockAccum += dt;
        if (this.liveClockAccum >= 5.0) {
          this.liveClockAccum -= 5.0;
          if (st.day.clockMinutes < 23 * 60 + 50) {
            st.day.clockMinutes += 1;
            this.simMinutes = st.day.clockMinutes; // these 5 s were already walked frame by frame
            this.syncSchedulesAt(st.day.clockMinutes, false);
            if (this.onLiveClockTick) this.onLiveClockTick();
          }
        }
      }
    }

    // Click ripple & sunlit motes
    if (this.clickRipple) {
      this.clickRipple.age += dt;
      if (this.clickRipple.age > 0.65) this.clickRipple = null;
    }
    for (const m of this.motes) {
      m.x = (m.x + m.vx * dt + 1344) % 1344;
      m.y = (m.y + Math.sin(this.animTime + m.phase) * 5 * dt + 756) % 756;
    }

    // Smooth camera clamped cleanly inside painted scene bounds
    this.cam.zoom += (this.cam.targetZoom - this.cam.zoom) * Math.min(1, dt * 8);
    const scale = this.getTotalScale();
    const halfW = this.viewW / (2 * scale);
    const halfH = this.viewH / (2 * scale);
    const desiredX = this.hero.x;
    const desiredY = this.hero.y - 36;
    const clampedX = halfW >= this.scene.width / 2
      ? this.scene.width / 2
      : Math.max(halfW, Math.min(this.scene.width - halfW, desiredX));
    const clampedY = halfH >= this.scene.height / 2
      ? this.scene.height / 2
      : Math.max(halfH, Math.min(this.scene.height - halfH, desiredY));
    this.cam.x += (clampedX - this.cam.x) * Math.min(1, dt * 6);
    this.cam.y += (clampedY - this.cam.y) * Math.min(1, dt * 6);

    const nowMs = performance.now();
    if (nowMs - this._lastPromptAt >= 110 || Math.hypot(this.hero.x - this._lastPromptX, this.hero.y - this._lastPromptY) > 4) {
      this._lastPromptAt = nowMs;
      this._lastPromptX = this.hero.x;
      this._lastPromptY = this.hero.y;
      this.updateNearestPrompt();
    }
  }

  updateNearestPrompt() {
    const st = this.getState();
    const mins = st?.day?.clockMinutes ?? 580;
    let best = null;
    let bestDist = 76;

    for (const ev of getActiveEavesdropsInScene(this.worldData, this.sceneId, mins, st)) {
      const d = Math.hypot(this.hero.x - ev.x, this.hero.y - ev.y);
      if (d < bestDist + 18) {
        bestDist = d - 14;
        best = { kind: 'eavesdrop', id: ev.id, x: ev.x, y: ev.y, label: `${st?.uiLang === 'en' ? '👂 Listen in ·' : '👂 Écouter ·'} ${ev.title}`, payload: ev };
      }
    }
    for (const { npc, rt } of this.getPresentNpcs()) {
      const d = Math.hypot(this.hero.x - rt.x, this.hero.y - rt.y);
      if (d < bestDist) {
        bestDist = d;
        best = { kind: 'npc', id: npc.id, x: rt.x, y: rt.y, label: (this.isNpcOptionalChat && this.isNpcOptionalChat(npc)) ? `☕ Bavarder avec ${npc.name} (Optionnel)` : `${st?.uiLang === 'en' ? '💬 Talk to' : '💬 Parler à'} ${npc.name} (${npc.role})`, payload: npc };
      }
    }
    for (const p of this.scene.portals || []) {
      const d = Math.hypot(this.hero.x - p.x, this.hero.y - p.y);
      if (d < (p.radius || 46) + 22 && d < bestDist + 10) {
        bestDist = d;
        best = { kind: 'portal', id: p.id, x: p.x, y: p.y, label: `${p.icon} ${p.label}`, payload: p };
      }
    }
    for (const hs of (this.scene.hotspots || []).filter((h) => this.isHotspotVisible(h))) {
      const d = Math.hypot(this.hero.x - hs.x, this.hero.y - hs.y);
      if (d < bestDist - 8) {
        bestDist = d;
        best = { kind: 'hotspot', id: hs.id, x: hs.x, y: hs.y, label: `${hs.icon} ${hs.prompt || hs.label}`, payload: hs };
      }
    }

    const prevKey = this.nearestPrompt ? `${this.nearestPrompt.kind}:${this.nearestPrompt.id}` : '';
    const nextKey = best ? `${best.kind}:${best.id}` : '';
    this.nearestPrompt = best;
    if (prevKey !== nextKey && this.onProximityChanged) {
      this.onProximityChanged(best);
    }
  }

  // ==================== RENDER ====================
  render() {
    const ctx = this.ctx;
    const st = this.getState();
    const mins = st?.day?.clockMinutes ?? 580;
    const band = getTimeBand(mins);
    const scale = this.getTotalScale();

    ctx.fillStyle = '#14111c';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    ctx.save();
    ctx.translate(this.viewW / 2, this.viewH / 2);
    ctx.scale(scale, scale);
    ctx.translate(-this.cam.x, -this.cam.y);

    // 1. Clean Empty-Stage Painted Monpazier Environment
    const bgEntry = this.loadImage(this.scene.bgImage);
    if (bgEntry && bgEntry.ready) {
      ctx.drawImage(bgEntry.img, 0, 0, this.scene.width, this.scene.height);
    } else {
      ctx.fillStyle = '#332920';
      ctx.fillRect(0, 0, this.scene.width, this.scene.height);
    }

    // 2. Portals & Hotspots
    for (const p of this.scene.portals || []) {
      const hovered = this.hoverEntity?.kind === 'portal' && this.hoverEntity.id === p.id;
      const pulse = 0.65 + Math.sin(this.animTime * 3.0) * 0.25;
      ctx.save();
      const grad = ctx.createRadialGradient(p.x, p.y, 3, p.x, p.y, hovered ? 34 : 26);
      grad.addColorStop(0, `rgba(250, 224, 162, ${hovered ? 0.65 : pulse * 0.42})`);
      grad.addColorStop(1, 'rgba(250, 224, 162, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, hovered ? 34 : 26, hovered ? 16 : 13, 0, 0, Math.PI * 2);
      ctx.fill();

      const tagY = p.y - 20 + Math.sin(this.animTime * 2.6) * 2;
      ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
      const txt = `${p.icon} ${p.label}`;
      let tw = this._textWidthCache.get('p:' + txt); if (tw === undefined) { tw = ctx.measureText(txt).width + 16; this._textWidthCache.set('p:' + txt, tw); }
      ctx.fillStyle = hovered ? 'rgba(235, 192, 108, 0.96)' : 'rgba(20, 17, 30, 0.85)';
      ctx.strokeStyle = hovered ? '#ffffff' : 'rgba(235, 192, 108, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(p.x - tw / 2, tagY - 10, tw, 20, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hovered ? '#19120b' : '#fae0a2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, p.x, tagY);
      ctx.restore();
    }

    for (const hs of (this.scene.hotspots || []).filter((h) => this.isHotspotVisible(h))) {
      const hovered = this.hoverEntity?.kind === 'hotspot' && this.hoverEntity.id === hs.id;
      const pulse = 0.55 + Math.sin(this.animTime * 2.8 + hs.x) * 0.25;
      ctx.save();
      ctx.fillStyle = hovered ? 'rgba(250, 224, 162, 0.42)' : `rgba(235, 192, 108, ${pulse * 0.22})`;
      ctx.beginPath();
      ctx.ellipse(hs.x, hs.y, hovered ? 18 : 13, hovered ? 9 : 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hs.icon, hs.x, hs.y - 5);
      ctx.restore();
    }

    // 3. Active Walk Path & Click Ripple
    if (this.path.length) {
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 224, 162, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(this.hero.x, this.hero.y);
      for (const pt of this.path) ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.restore();
    }
    if (this.clickRipple) {
      const t = this.clickRipple.age / 0.65;
      ctx.save();
      ctx.strokeStyle = this.clickRipple.gold
        ? `rgba(124, 203, 245, ${1 - t})`
        : `rgba(250, 224, 162, ${1 - t})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(this.clickRipple.x, this.clickRipple.y, 4 + t * 18, 2 + t * 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Unified Y-Sorted Render Queue: Hero + Named NPCs + Living Strolling Market Locals!
    const actors = [
      {
        kind: 'hero',
        id: 'hero',
        name: st?.displayName || 'Toi',
        x: this.hero.x,
        y: this.hero.y,
        facing: this.hero.facing,
        facingBack: this.hero.facingBack,
        isMoving: this.hero.isMoving,
        phase: this.hero.walkPhase
      }
    ];
    for (const { npc, rt } of this.getPresentNpcs()) {
      actors.push({
        kind: 'npc',
        id: npc.id,
        npc,
        name: npc.name,
        x: rt.x,
        y: rt.y,
        facing: rt.facing,
        facingBack: false,
        isMoving: Boolean((rt.localPath && rt.localPath.length) || Math.hypot(rt.targetX - rt.x, rt.targetY - rt.y) > 2),
        phase: rt.phase
      });
    }
    const activeStrollers = this.getDesiredStrollerCount(band);
    for (let i = 0; i < Math.min(activeStrollers, this.strollers.length); i++) {
      const stObj = this.strollers[i];
      actors.push({
        kind: 'stroller',
        id: stObj.id,
        spriteSrc: stObj.spriteSrc,
        x: stObj.x,
        y: stObj.y,
        facing: stObj.facing,
        facingBack: false,
        isMoving: stObj.isMoving,
        phase: stObj.walkPhase
      });
    }
    actors.sort((a, b) => a.y - b.y);

    for (const actor of actors) {
      const hovered = actor.kind !== 'hero' && this.hoverEntity?.kind === actor.kind && this.hoverEntity.id === actor.id;
      this.drawCharacterSprite(ctx, actor, hovered, band);
    }

    // 5. Eavesdrop Speech Ripples
    for (const ev of getActiveEavesdropsInScene(this.worldData, this.sceneId, mins, st)) {
      const hovered = this.hoverEntity?.kind === 'eavesdrop' && this.hoverEntity.id === ev.id;
      const h = this.getActorHeightAtY(ev.y);
      const bob = Math.sin(this.animTime * 3.4) * 2.2;
      const bx = ev.x, by = ev.y - h - 18 + bob;
      ctx.save();
      ctx.fillStyle = hovered ? 'rgba(32, 74, 114, 0.96)' : 'rgba(20, 38, 62, 0.92)';
      ctx.strokeStyle = hovered ? '#ffffff' : '#7ccbf5';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(bx - 46, by - 12, 92, 23, 11);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e0f4ff';
      ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st?.uiLang === 'en' ? '👂 Listen in…' : '👂 Écouter…', bx, by);
      ctx.restore();
    }

    // 6. Dynamic Time-of-Day Atmosphere Wash & Warm Evening Lanterns
    this.renderAtmosphere(ctx, band);

    ctx.restore();

    if (this.fadeAlpha > 0.01) {
      ctx.fillStyle = `rgba(14, 11, 22, ${this.fadeAlpha})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }
  }

  drawCharacterSprite(ctx, actor, hovered, band) {
    const h = this.getActorHeightAtY(actor.y);
    const x = actor.x, y = actor.y;
    const stepBob = actor.isMoving
      ? Math.abs(Math.sin(actor.phase)) * (h * 0.036)
      : Math.sin(this.animTime * 1.9 + x) * 0.7;
    const strideTilt = actor.isMoving ? Math.sin(actor.phase) * 0.032 : 0;

    // Grounded contact + directional sunlit shadow
    ctx.save();
    const shDx = band === 'morning' ? -h * 0.14 : band === 'sunset' ? h * 0.22 : h * 0.08;
    const shAlpha = band === 'night' ? 0.44 : 0.32;
    ctx.fillStyle = `rgba(22, 16, 12, ${shAlpha})`;
    ctx.beginPath();
    ctx.ellipse(x + shDx * 0.45, y + 1, h * 0.22, h * 0.072, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(16, 11, 9, ${shAlpha * 0.85})`;
    ctx.beginPath();
    ctx.ellipse(x, y + 1, h * 0.14, h * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();

    if (hovered || actor.kind === 'hero') {
      ctx.strokeStyle = hovered ? 'rgba(250, 224, 162, 0.92)' : 'rgba(124, 203, 245, 0.46)';
      ctx.lineWidth = hovered ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.ellipse(x, y + 1, h * 0.19, h * 0.065, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Select painted transparent sprite frame
    let spriteEntry = null;
    if (actor.kind === 'hero') {
      const stNow = this.getState();
      const gender = stNow?.playerGender === 'female' ? 'female' : 'male';
      const outfit = stNow?.heroOutfit || 'travel';
      if (gender === 'female') {
        const fMap = {
          travel: './assets/sprites/hero_f_travel.webp?v=14',
          market: './assets/sprites/hero_f_market.webp?v=14',
          evening: './assets/sprites/hero_f_evening.webp?v=14'
        };
        spriteEntry = this.spriteImgs.get(fMap[outfit] || fMap.travel);
      } else if (outfit === 'market') {
        spriteEntry = this.spriteImgs.get('./assets/sprites/hero_m_market.webp?v=14');
      } else if (outfit === 'evening') {
        spriteEntry = this.spriteImgs.get('./assets/sprites/hero_m_evening.webp?v=14');
      } else if (actor.facingBack) {
        const useBackWalk = actor.isMoving && (Math.floor(actor.phase / 1.5) % 2 === 0);
        spriteEntry = this.spriteImgs.get(useBackWalk
          ? './assets/sprites/hero_back_walk1.webp?v=14'
          : './assets/sprites/hero_back_idle.webp?v=14');
      } else if (actor.isMoving) {
        const frame = Math.floor(actor.phase / 1.35) % 3;
        const keys = [
          './assets/sprites/hero_walk1.webp?v=14',
          './assets/sprites/hero_idle.webp?v=14',
          './assets/sprites/hero_walk2.webp?v=14'
        ];
        spriteEntry = this.spriteImgs.get(keys[frame]);
      } else {
        spriteEntry = this.spriteImgs.get('./assets/sprites/hero_idle.webp?v=14');
      }
    } else if (actor.kind === 'npc' && actor.npc?.spriteSet) {
      const useWalk = actor.isMoving && actor.npc.spriteSet.walk && (Math.floor(actor.phase / 1.5) % 2 === 0);
      const src = useWalk ? actor.npc.spriteSet.walk : actor.npc.spriteSet.idle;
      if (src && !this.spriteImgs.has(src)) this.loadImage(src);
      spriteEntry = src ? this.spriteImgs.get(src) : null;
    } else if (actor.kind === 'stroller') {
      spriteEntry = this.spriteImgs.get(actor.spriteSrc);
    }

    ctx.save();
    ctx.translate(x, y - stepBob);
    ctx.rotate(strideTilt);
    if (actor.facing < 0) ctx.scale(-1, 1);

    if (spriteEntry && spriteEntry.ready) {
      const img = spriteEntry.img;
      const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const drawW = h * aspect;
      ctx.drawImage(img, -drawW / 2, -h, drawW, h);
    }
    ctx.restore();

    // Compact nameplate pill for named NPCs ONLY (strolling locals stay clean & unlabelled!)
    if (actor.kind === 'npc') {
      ctx.save();
      ctx.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
      const isOptPill = actor.npc && this.isNpcOptionalChat && this.isNpcOptionalChat(actor.npc);
      const pillLabel = isOptPill ? `${actor.name} · ☕` : actor.name;
      let tw = this._textWidthCache.get('npc:' + pillLabel); if (tw === undefined) { tw = ctx.measureText(pillLabel).width + 12; this._textWidthCache.set('npc:' + pillLabel, tw); }
      const py = y - h - 8 - stepBob;
      ctx.fillStyle = hovered ? 'rgba(235, 192, 108, 0.96)' : 'rgba(18, 15, 28, 0.80)';
      ctx.strokeStyle = hovered ? '#ffffff' : 'rgba(235, 192, 108, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x - tw / 2, py - 8, tw, 16, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hovered ? '#19120b' : '#f6f2ea';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pillLabel, x, py);
      ctx.restore();
    }
  }

  renderAtmosphere(ctx, band) {
    if (band !== 'night' || this.scene.isInterior) {
      ctx.fillStyle = this.scene.isInterior ? 'rgba(255, 224, 150, 0.24)' : 'rgba(255, 244, 206, 0.24)';
      for (const m of this.motes) {
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
      }
    }

    if (band === 'morning' && !this.scene.isInterior) {
      ctx.fillStyle = 'rgba(255, 236, 192, 0.05)';
      ctx.fillRect(0, 0, this.scene.width, this.scene.height);
    } else if (band === 'sunset') {
      ctx.fillStyle = this.scene.isInterior ? 'rgba(220, 118, 48, 0.16)' : 'rgba(228, 112, 48, 0.22)';
      ctx.fillRect(0, 0, this.scene.width, this.scene.height);
    } else if (band === 'night') {
      ctx.fillStyle = this.scene.isInterior ? 'rgba(18, 16, 44, 0.42)' : 'rgba(14, 18, 48, 0.54)';
      ctx.fillRect(0, 0, this.scene.width, this.scene.height);
    }

    if (band === 'sunset' || band === 'night') {
      const alpha = band === 'night' ? 0.44 : 0.22;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const l of this.scene.lanterns || []) {
        const g = ctx.createRadialGradient(l.x, l.y, 8, l.x, l.y, l.r);
        g.addColorStop(0, `rgba(255, 212, 128, ${alpha})`);
        g.addColorStop(1, 'rgba(255, 160, 64, 0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }
}
