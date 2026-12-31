// Painted 2.5D Isometric Monpazier Exploration Engine (Disco Elysium style)
// Renders full-bleed painted oil scenes (Place des Cornières, Parvis St-Dominique, Intérieur St-Dominique)
// with perspective depth scaling, A* obstacle-avoiding pathfinding on polygonal cobblestone zones,
// transparent painted character sprites (Hero & Claire + drop-in .webp hooks for all NPCs),
// realistic directional ground shadows, smooth doorway transitions, & dynamic time-of-day lighting/lanterns.

import { getTimeBand, isWithinWindow } from './clock.js';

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

export function getNpcScheduleInWorld(npc, clockMinutes) {
  const list = npc.schedule || [];
  return list.find((s) => isWithinWindow(clockMinutes, s.start, s.end)) || list[0] || null;
}

export function getActiveEavesdropsInScene(worldData, sceneId, clockMinutes) {
  return (worldData.eavesdrops || []).filter(
    (ev) => ev.sceneId === sceneId && isWithinWindow(clockMinutes, ev.start, ev.end)
  );
}

export class PaintedMonpazierEngine {
  constructor({
    canvas,
    worldData,
    getState,
    isBlockedByUi,
    onTalkNpc,
    onEavesdrop,
    onHotspot,
    onSceneChanged,
    onProximityChanged
  }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.worldData = worldData;
    this.getState = getState;
    this.isBlockedByUi = isBlockedByUi;
    this.onTalkNpc = onTalkNpc;
    this.onEavesdrop = onEavesdrop;
    this.onHotspot = onHotspot;
    this.onSceneChanged = onSceneChanged;
    this.onProximityChanged = onProximityChanged;

    this.sceneId = worldData.startSceneId || 'place_cornieres';
    this.scene = worldData.scenes[this.sceneId];
    this.sceneImgs = new Map();
    this.spriteImgs = new Map();

    // Preload scene paintings & transparent sprites
    this.loadImage(this.scene.bgImage);
    Object.values(worldData.scenes).forEach((sc) => this.loadImage(sc.bgImage));
    ['hero_idle', 'hero_walk1', 'hero_back_idle', 'hero_back_walk1'].forEach((k) => {
      this.loadImage(`./assets/sprites/${k}.webp`);
    });
    Object.values(worldData.npcs).forEach((npc) => {
      if (npc.spriteSet?.idle) this.loadImage(npc.spriteSet.idle);
      if (npc.spriteSet?.walk) this.loadImage(npc.spriteSet.walk);
    });

    // Hero live state (feet coordinates in 1344x756 scene space)
    this.hero = {
      x: worldData.startPos.x,
      y: worldData.startPos.y,
      facing: 1, // 1 = right, -1 = left
      facingBack: false,
      walkPhase: 0,
      isMoving: false
    };
    this.path = [];
    this.pendingAction = null;
    this.clickRipple = null;
    this.portalCooldownUntil = 0;

    // Camera (scene-space center + zoom multiplier relative to cover-fit scale)
    this.cam = {
      x: this.hero.x,
      y: this.hero.y - 45,
      zoom: this.scene.defaultZoom || 1.38,
      targetZoom: this.scene.defaultZoom || 1.38
    };

    // Animated NPC runtime positions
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
        phase: Math.random() * 6
      };
    });

    // Gentle sunlit pollen motes
    this.motes = Array.from({ length: 34 }, (_, i) => ({
      x: (i * 197) % 1344,
      y: (i * 131) % 756,
      r: 1.1 + (i % 3) * 0.65,
      vx: 6 + (i % 5) * 2.2,
      phase: i * 0.9
    }));

    this.keys = { up: false, down: false, left: false, right: false };
    this.hoverEntity = null;
    this.nearestPrompt = null;
    this.fadeAlpha = 0;

    this.gridStep = 14;
    this.navGrids = new Map();
    Object.values(worldData.scenes).forEach((sc) => {
      this.navGrids.set(sc.id, this.buildNavGridForScene(sc));
    });

    this.running = false;
    this.lastTime = 0;
    this.animTime = 0;

    this.bindEvents();
    this.resize();
  }

  loadImage(src) {
    if (!src || this.spriteImgs.has(src)) return this.spriteImgs.get(src);
    const entry = { img: new Image(), ready: false, failed: false };
    entry.img.onload = () => { entry.ready = true; };
    entry.img.onerror = () => { entry.failed = true; };
    entry.img.src = src;
    this.spriteImgs.set(src, entry);
    return entry;
  }

  // ==================== POLYGONAL WALKABILITY & A* PATHFINDING ====================
  isPointWalkableInScene(scene, x, y) {
    if (x < 16 || y < 16 || x > scene.width - 16 || y > scene.height - 16) return false;
    const inAny = (scene.walkPolys || []).some((poly) => pointInPoly(x, y, poly));
    if (!inAny) return false;
    for (const ob of scene.obstacles || []) {
      if (x >= ob.x && x <= ob.x + ob.w && y >= ob.y && y <= ob.y + ob.h) return false;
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

  computeAStar(startX, startY, goalX, goalY) {
    const grid = this.navGrids.get(this.sceneId);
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
    const open = [sIdx];
    inOpen[sIdx] = 1;
    gScore[sIdx] = 0;
    fScore[sIdx] = Math.hypot(goal.col - start.col, goal.row - start.row);

    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414]
    ];

    let it = 0;
    while (open.length && it++ < 4200) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) {
        if (fScore[open[i]] < fScore[open[bi]]) bi = i;
      }
      const curr = open.splice(bi, 1)[0];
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
        // Light waypoint thinning for smoother diagonal movement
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
          if (!inOpen[nIdx]) { open.push(nIdx); inOpen[nIdx] = 1; }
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
  enterScene(targetSceneId, spawnX, spawnY, snapCamera = true) {
    const next = this.worldData.scenes[targetSceneId];
    if (!next) return;
    this.cancelAutoWalk();
    this.sceneId = targetSceneId;
    this.scene = next;
    this.hero.x = spawnX ?? (next.width * 0.5);
    this.hero.y = spawnY ?? (next.height * 0.72);
    this.portalCooldownUntil = performance.now() + 780; // Non-negotiable anti-bounceback cooldown!
    this.fadeAlpha = 0.85;

    this.cam.targetZoom = next.defaultZoom || 1.3;
    if (snapCamera) {
      this.cam.zoom = this.cam.targetZoom;
      this.cam.x = this.hero.x;
      this.cam.y = this.hero.y - 45;
    }

    const st = this.getState();
    if (st?.day) {
      st.day.sceneId = this.sceneId;
      st.day.locationId = this.sceneId;
      st.day.heroX = Math.round(this.hero.x);
      st.day.heroY = Math.round(this.hero.y);
    }

    this.syncSchedules(true);
    if (this.onSceneChanged) this.onSceneChanged(this.scene);
  }

  syncSchedules(snapImmediately = false) {
    const st = this.getState();
    const mins = st?.day?.clockMinutes ?? 580;
    Object.values(this.worldData.npcs).forEach((npc) => {
      const slot = getNpcScheduleInWorld(npc, mins);
      const rt = this.npcRuntime[npc.id];
      if (!slot || !rt) return;
      const changedScene = rt.sceneId !== slot.sceneId;
      rt.sceneId = slot.sceneId;
      rt.targetX = slot.x;
      rt.targetY = slot.y;
      rt.facing = slot.facing || 1;
      if (snapImmediately || changedScene) {
        rt.x = slot.x;
        rt.y = slot.y;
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

    // Safe keyboard guard: never swallow keys inside inputs, textareas, selects, or open modals!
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
    const maxZ = this.scene?.maxZoom || 2.0;
    this.cam.targetZoom = Math.max(minZ, Math.min(maxZ, this.cam.targetZoom + delta));
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.viewW = parent.clientWidth || window.innerWidth;
    this.viewH = parent.clientHeight || window.innerHeight;
    this.canvas.width = Math.round(this.viewW * dpr);
    this.canvas.height = Math.round(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  pickEntityAt(sx, sy) {
    const st = this.getState();
    const mins = st?.day?.clockMinutes ?? 580;

    // 1. Active eavesdrop bubbles
    for (const ev of getActiveEavesdropsInScene(this.worldData, this.sceneId, mins)) {
      const h = this.getActorHeightAtY(ev.y);
      if (Math.hypot(sx - ev.x, sy - (ev.y - h - 18)) <= 44) {
        return { kind: 'eavesdrop', id: ev.id, x: ev.x, y: ev.y, label: `👂 Écouter · ${ev.title}`, payload: ev };
      }
    }

    // 2. Present NPCs (full body bounding box!)
    for (const { npc, rt } of this.getPresentNpcs()) {
      const h = this.getActorHeightAtY(rt.y);
      const halfW = h * 0.25;
      if (sx >= rt.x - halfW && sx <= rt.x + halfW && sy >= rt.y - h && sy <= rt.y + 8) {
        return { kind: 'npc', id: npc.id, x: rt.x, y: rt.y, label: `💬 Parler à ${npc.name}`, payload: npc };
      }
    }

    // 3. Portals (Doorways / Street Exits)
    for (const p of this.scene.portals || []) {
      if (Math.hypot(sx - p.x, sy - p.y) <= (p.radius || 46)) {
        return { kind: 'portal', id: p.id, x: p.x, y: p.y, label: `${p.icon} ${p.label}`, payload: p };
      }
    }

    // 4. Hotspots
    for (const hs of this.scene.hotspots || []) {
      if (Math.hypot(sx - hs.x, sy - hs.y) <= 34) {
        return { kind: 'hotspot', id: hs.id, x: hs.x, y: hs.y, label: `${hs.icon} ${hs.prompt || hs.label}`, payload: hs };
      }
    }
    return null;
  }

  handleSceneClick(sx, sy) {
    const hit = this.pickEntityAt(sx, sy);
    if (hit) {
      this.clickRipple = { x: hit.x, y: hit.y, age: 0, gold: true };
      const dist = Math.hypot(this.hero.x - hit.x, this.hero.y - hit.y);
      if (dist <= 76) {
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
      if (st?.day && p.travelMinutes) {
        st.day.clockMinutes = Math.min(22 * 60 + 30, st.day.clockMinutes + p.travelMinutes);
      }
      this.enterScene(p.targetScene, p.spawnX, p.spawnY, true);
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
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.update(dt);
      this.render();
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

    const blocked = this.isBlockedByUi && this.isBlockedByUi();
    // Perspective-aware walk speed (slightly slower near horizon, crisp in foreground)
    const heightRatio = this.getActorHeightAtY(this.hero.y) / 150;
    const speed = 155 * Math.max(0.65, Math.min(1.25, heightRatio));

    let dx = 0, dy = 0;
    this.hero.isMoving = false;

    if (!blocked) {
      if (this.keys.left) dx -= 1;
      if (this.keys.right) dx += 1;
      if (this.keys.up) dy -= 1;
      if (this.keys.down) dy += 1;

      if (dx !== 0 || dy !== 0) {
        const len = Math.hypot(dx, dy);
        const mx = (dx / len) * speed * dt;
        const my = (dy / len) * speed * 0.72 * dt; // subtle isometric Y foreshortening
        if (this.isPointWalkableInScene(this.scene, this.hero.x + mx, this.hero.y)) this.hero.x += mx;
        if (this.isPointWalkableInScene(this.scene, this.hero.x, this.hero.y + my)) this.hero.y += my;
        this.hero.isMoving = true;
        this.hero.walkPhase += dt * 9.5;
        if (Math.abs(mx) > 0.2) this.hero.facing = mx > 0 ? 1 : -1;
        this.hero.facingBack = my < -0.45 && Math.abs(my) > Math.abs(mx) * 0.6;
      } else if (this.path.length) {
        const next = this.path[0];
        const px = next.x - this.hero.x;
        const py = next.y - this.hero.y;
        const dist = Math.hypot(px, py);
        const step = speed * dt;
        if (dist <= step + 2) {
          this.hero.x = next.x;
          this.hero.y = next.y;
          this.path.shift();
        } else {
          this.hero.x += (px / dist) * step;
          this.hero.y += (py / dist) * step;
        }
        this.hero.isMoving = true;
        this.hero.walkPhase += dt * 9.5;
        if (Math.abs(px) > 1) this.hero.facing = px > 0 ? 1 : -1;
        this.hero.facingBack = py < -1 && Math.abs(py) > Math.abs(px) * 0.6;

        if (this.pendingAction && Math.hypot(this.hero.x - this.pendingAction.x, this.hero.y - this.pendingAction.y) <= 72) {
          const act = this.pendingAction;
          this.cancelAutoWalk();
          this.triggerEntity(act);
        }
      } else if (this.pendingAction) {
        const act = this.pendingAction;
        this.pendingAction = null;
        if (Math.hypot(this.hero.x - act.x, this.hero.y - act.y) <= 95) {
          this.triggerEntity(act);
        }
      }
    }

    // Persist exact hero scene position into state.day for bookmarks & rewinds
    const st = this.getState();
    if (st?.day) {
      st.day.sceneId = this.sceneId;
      st.day.locationId = this.sceneId;
      st.day.heroX = Math.round(this.hero.x);
      st.day.heroY = Math.round(this.hero.y);
    }

    // Smoothly glide present NPCs when schedules shift within same scene
    for (const { rt } of this.getPresentNpcs()) {
      const ndx = rt.targetX - rt.x;
      const ndy = rt.targetY - rt.y;
      const nd = Math.hypot(ndx, ndy);
      if (nd > 2) {
        const ns = Math.min(nd, 88 * dt);
        rt.x += (ndx / nd) * ns;
        rt.y += (ndy / nd) * ns;
        rt.phase += dt * 7;
        if (Math.abs(ndx) > 1) rt.facing = ndx > 0 ? 1 : -1;
      } else {
        rt.phase += dt * 1.4; // subtle idle breathing
      }
    }

    // Click ripple & pollen motes
    if (this.clickRipple) {
      this.clickRipple.age += dt;
      if (this.clickRipple.age > 0.65) this.clickRipple = null;
    }
    for (const m of this.motes) {
      m.x = (m.x + m.vx * dt + 1344) % 1344;
      m.y = (m.y + Math.sin(this.animTime + m.phase) * 5 * dt + 756) % 756;
    }

    // Smooth camera follow clamped cleanly inside painted image bounds (ZERO black edges!)
    this.cam.zoom += (this.cam.targetZoom - this.cam.zoom) * Math.min(1, dt * 8);
    const scale = this.getTotalScale();
    const halfW = this.viewW / (2 * scale);
    const halfH = this.viewH / (2 * scale);
    const desiredX = this.hero.x;
    const desiredY = this.hero.y - 55;
    const clampedX = halfW >= this.scene.width / 2
      ? this.scene.width / 2
      : Math.max(halfW, Math.min(this.scene.width - halfW, desiredX));
    const clampedY = halfH >= this.scene.height / 2
      ? this.scene.height / 2
      : Math.max(halfH, Math.min(this.scene.height - halfH, desiredY));
    this.cam.x += (clampedX - this.cam.x) * Math.min(1, dt * 6);
    this.cam.y += (clampedY - this.cam.y) * Math.min(1, dt * 6);

    this.updateNearestPrompt();
  }

  updateNearestPrompt() {
    const st = this.getState();
    const mins = st?.day?.clockMinutes ?? 580;
    let best = null;
    let bestDist = 96;

    for (const ev of getActiveEavesdropsInScene(this.worldData, this.sceneId, mins)) {
      const d = Math.hypot(this.hero.x - ev.x, this.hero.y - ev.y);
      if (d < bestDist + 22) {
        bestDist = d - 16;
        best = { kind: 'eavesdrop', id: ev.id, x: ev.x, y: ev.y, label: `👂 Écouter · ${ev.title}`, payload: ev };
      }
    }
    for (const { npc, rt } of this.getPresentNpcs()) {
      const d = Math.hypot(this.hero.x - rt.x, this.hero.y - rt.y);
      if (d < bestDist) {
        bestDist = d;
        best = { kind: 'npc', id: npc.id, x: rt.x, y: rt.y, label: `💬 Parler à ${npc.name} (${npc.role})`, payload: npc };
      }
    }
    for (const p of this.scene.portals || []) {
      const d = Math.hypot(this.hero.x - p.x, this.hero.y - p.y);
      if (d < (p.radius || 52) + 28 && d < bestDist + 10) {
        bestDist = d;
        best = { kind: 'portal', id: p.id, x: p.x, y: p.y, label: `${p.icon} ${p.label}`, payload: p };
      }
    }
    for (const hs of this.scene.hotspots || []) {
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

    // 1. Painted Monpazier Environment Scene
    const bgEntry = this.loadImage(this.scene.bgImage);
    if (bgEntry && bgEntry.ready) {
      ctx.drawImage(bgEntry.img, 0, 0, this.scene.width, this.scene.height);
    } else {
      ctx.fillStyle = '#332920';
      ctx.fillRect(0, 0, this.scene.width, this.scene.height);
    }

    // 2. Subtle Glowing Portal & Hotspot Ground Markers
    for (const p of this.scene.portals || []) {
      const hovered = this.hoverEntity?.kind === 'portal' && this.hoverEntity.id === p.id;
      const pulse = 0.65 + Math.sin(this.animTime * 3.0) * 0.25;
      ctx.save();
      const grad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, hovered ? 42 : 34);
      grad.addColorStop(0, `rgba(250, 224, 162, ${hovered ? 0.65 : pulse * 0.42})`);
      grad.addColorStop(1, 'rgba(250, 224, 162, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, hovered ? 42 : 34, hovered ? 21 : 17, 0, 0, Math.PI * 2);
      ctx.fill();

      // Floating destination tag
      const tagY = p.y - 24 + Math.sin(this.animTime * 2.6) * 2.5;
      ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
      const txt = `${p.icon} ${p.label}`;
      const tw = ctx.measureText(txt).width + 18;
      ctx.fillStyle = hovered ? 'rgba(235, 192, 108, 0.96)' : 'rgba(20, 17, 30, 0.84)';
      ctx.strokeStyle = hovered ? '#ffffff' : 'rgba(235, 192, 108, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(p.x - tw / 2, tagY - 12, tw, 24, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hovered ? '#19120b' : '#fae0a2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, p.x, tagY);
      ctx.restore();
    }

    for (const hs of this.scene.hotspots || []) {
      const hovered = this.hoverEntity?.kind === 'hotspot' && this.hoverEntity.id === hs.id;
      const pulse = 0.55 + Math.sin(this.animTime * 2.8 + hs.x) * 0.25;
      ctx.save();
      ctx.fillStyle = hovered ? 'rgba(250, 224, 162, 0.42)' : `rgba(235, 192, 108, ${pulse * 0.24})`;
      ctx.beginPath();
      ctx.ellipse(hs.x, hs.y, hovered ? 22 : 16, hovered ? 11 : 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hs.icon, hs.x, hs.y - 6);
      ctx.restore();
    }

    // 3. Active Walk Path Breadcrumbs & Click Ripple
    if (this.path.length) {
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 224, 162, 0.56)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 7]);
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
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(this.clickRipple.x, this.clickRipple.y, 6 + t * 24, 3 + t * 12, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Y-Sorted Characters (Hero + Present NPCs)
    const actors = [
      {
        isHero: true,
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
        isHero: false,
        id: npc.id,
        npc,
        name: npc.name,
        x: rt.x,
        y: rt.y,
        facing: rt.facing,
        facingBack: false,
        isMoving: Math.hypot(rt.targetX - rt.x, rt.targetY - rt.y) > 2,
        phase: rt.phase
      });
    }
    actors.sort((a, b) => a.y - b.y);

    for (const actor of actors) {
      const hovered = !actor.isHero && this.hoverEntity?.kind === 'npc' && this.hoverEntity.id === actor.id;
      this.drawCharacterSprite(ctx, actor, hovered, band);
    }

    // 5. Eavesdrop Speech Ripples
    for (const ev of getActiveEavesdropsInScene(this.worldData, this.sceneId, mins)) {
      const hovered = this.hoverEntity?.kind === 'eavesdrop' && this.hoverEntity.id === ev.id;
      const h = this.getActorHeightAtY(ev.y);
      const bob = Math.sin(this.animTime * 3.4) * 3;
      const bx = ev.x, by = ev.y - h - 24 + bob;
      ctx.save();
      ctx.fillStyle = hovered ? 'rgba(32, 74, 114, 0.96)' : 'rgba(20, 38, 62, 0.92)';
      ctx.strokeStyle = hovered ? '#ffffff' : '#7ccbf5';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(bx - 52, by - 14, 104, 26, 13);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e0f4ff';
      ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👂 Écouter…', bx, by);
      ctx.restore();
    }

    // 6. Dynamic Time-of-Day Atmosphere Wash & Warm Evening Lanterns
    this.renderAtmosphere(ctx, band);

    ctx.restore();

    // Scene transition soft fade
    if (this.fadeAlpha > 0.01) {
      ctx.fillStyle = `rgba(14, 11, 22, ${this.fadeAlpha})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }
  }

  drawCharacterSprite(ctx, actor, hovered, band) {
    const h = this.getActorHeightAtY(actor.y);
    const x = actor.x, y = actor.y;
    const stepBob = actor.isMoving ? Math.abs(Math.sin(actor.phase)) * (h * 0.032) : Math.sin(this.animTime * 2 + x) * 1.1;
    const strideTilt = actor.isMoving ? Math.sin(actor.phase) * 0.028 : 0;

    // 1. Grounded contact + directional sunlit shadow
    ctx.save();
    const shDx = band === 'morning' ? -h * 0.14 : band === 'sunset' ? h * 0.22 : h * 0.08;
    const shAlpha = band === 'night' ? 0.45 : 0.34;
    ctx.fillStyle = `rgba(22, 16, 12, ${shAlpha})`;
    ctx.beginPath();
    ctx.ellipse(x + shDx * 0.45, y + 1, h * 0.21, h * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(16, 11, 9, ${shAlpha * 0.85})`;
    ctx.beginPath();
    ctx.ellipse(x, y + 1, h * 0.14, h * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();

    // Selection / hover ring on cobblestones
    if (hovered || actor.isHero) {
      ctx.strokeStyle = hovered ? 'rgba(250, 224, 162, 0.92)' : 'rgba(124, 203, 245, 0.42)';
      ctx.lineWidth = hovered ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.ellipse(x, y + 1, h * 0.19, h * 0.065, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Pick transparent painted WebP sprite if available!
    let spriteEntry = null;
    if (actor.isHero) {
      const useWalk = actor.isMoving && (Math.floor(actor.phase / 1.6) % 2 === 0);
      const backKey = useWalk ? './assets/sprites/hero_back_walk1.webp' : './assets/sprites/hero_back_idle.webp';
      const frontKey = useWalk ? './assets/sprites/hero_walk1.webp' : './assets/sprites/hero_idle.webp';
      const candidate = actor.facingBack ? this.spriteImgs.get(backKey) : null;
      spriteEntry = (candidate && candidate.ready) ? candidate : this.spriteImgs.get(frontKey);
    } else if (actor.npc?.spriteSet) {
      const useWalk = actor.isMoving && actor.npc.spriteSet.walk;
      const src = useWalk ? actor.npc.spriteSet.walk : actor.npc.spriteSet.idle;
      const entry = src ? this.spriteImgs.get(src) : null;
      if (entry && entry.ready) spriteEntry = entry;
    }

    ctx.save();
    ctx.translate(x, y - stepBob);
    ctx.rotate(strideTilt);
    if (actor.facing < 0) ctx.scale(-1, 1);

    if (spriteEntry && spriteEntry.ready) {
      const img = spriteEntry.img;
      const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const drawW = h * aspect;
      // Warm evening/night color-matching tint filter for unified look
      if (band === 'sunset') ctx.filter = 'sepia(0.18) saturate(1.12) brightness(0.95)';
      else if (band === 'night') ctx.filter = 'brightness(0.68) contrast(1.06) saturate(0.85)';
      ctx.drawImage(img, -drawW / 2, -h, drawW, h);
      ctx.filter = 'none';
    } else {
      // Proportionally matched realistic illustrated full-body figure (same silhouette scale as painted sprites!)
      this.drawRealisticPaintedFallbackFigure(ctx, actor.id, h, actor.isMoving ? actor.phase : 0, band);
    }
    ctx.restore();

    // 3. Clean floating nameplate pill for NPCs
    if (!actor.isHero) {
      ctx.save();
      ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
      const tw = ctx.measureText(actor.name).width + 14;
      const py = y - h - 10 - stepBob;
      ctx.fillStyle = hovered ? 'rgba(235, 192, 108, 0.96)' : 'rgba(18, 15, 28, 0.80)';
      ctx.strokeStyle = hovered ? '#ffffff' : 'rgba(235, 192, 108, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x - tw / 2, py - 9, tw, 18, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hovered ? '#19120b' : '#f6f2ea';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(actor.name, x, py);
      ctx.restore();
    }
  }

  // Realistic human-proportioned illustrated figure (NOT stubby chibi!) used only for NPCs without .webp sprites yet
  drawRealisticPaintedFallbackFigure(ctx, npcId, h, walkPhase, band) {
    const palettes = {
      benoit:   { hair: '#4a3d36', skin: '#e2ae86', shirt: '#e0d3ba', vest: '#5b5238', pants: '#453e34', shoe: '#3b2b22', hat: 'beret', apron: null, scarf: null, basket: true },
      lucas:    { hair: '#2a1f1c', skin: '#e7b590', shirt: '#f0e9db', vest: null, pants: '#232936', shoe: '#25262e', hat: null, apron: '#253852', scarf: null, basket: false },
      henri:    { hair: '#cfd4dc', skin: '#e8bca0', shirt: '#dfd9cf', vest: '#46354d', pants: '#2d282e', shoe: '#2b1e1b', hat: null, apron: null, scarf: '#5d84a6', basket: false },
      mathilde: { hair: '#756f6c', skin: '#e8b998', shirt: '#ede4d2', vest: '#9e8946', pants: '#2f3f59', shoe: '#362e2a', hat: null, apron: null, scarf: null, basket: true }
    };
    const p = palettes[npcId] || palettes.benoit;
    const s = h / 160; // normalized to 160px tall figure (feet at y=0, head top at y=-160)
    const swing = walkPhase ? Math.sin(walkPhase) * 7 * s : 0;

    ctx.save();
    if (band === 'night') ctx.filter = 'brightness(0.72)';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Legs & trousers (proportionally realistic: y=-72 to y=-8)
    ctx.fillStyle = p.pants;
    ctx.strokeStyle = '#211916';
    ctx.lineWidth = 1.6 * s;
    // Back leg
    ctx.beginPath();
    ctx.roundRect(-11 * s - swing * 0.6, -74 * s, 10.5 * s, 66 * s, 4 * s);
    ctx.fill(); ctx.stroke();
    // Front leg
    ctx.beginPath();
    ctx.roundRect(1.5 * s + swing * 0.6, -74 * s, 10.5 * s, 66 * s, 4 * s);
    ctx.fill(); ctx.stroke();

    // Shoes
    ctx.fillStyle = p.shoe;
    ctx.beginPath(); ctx.ellipse(-5 * s - swing * 0.6, -5 * s, 8 * s, 4.2 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(8 * s + swing * 0.6, -4 * s, 8.5 * s, 4.2 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Back arm
    ctx.fillStyle = p.shirt;
    ctx.beginPath(); ctx.roundRect(-20 * s, -120 * s, 8.5 * s, 44 * s, 4 * s); ctx.fill(); ctx.stroke();
    ctx.fillStyle = p.skin;
    ctx.beginPath(); ctx.arc(-16 * s, -74 * s, 4.5 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Torso / Jacket / Shirt
    ctx.fillStyle = p.shirt;
    ctx.beginPath();
    ctx.roundRect(-14 * s, -124 * s, 28 * s, 54 * s, 7 * s);
    ctx.fill(); ctx.stroke();

    if (p.vest) {
      ctx.fillStyle = p.vest;
      ctx.beginPath();
      ctx.roundRect(-15 * s, -124 * s, 30 * s, 52 * s, 6 * s);
      ctx.fill(); ctx.stroke();
      // Shirt V-opening
      ctx.fillStyle = p.shirt;
      ctx.beginPath();
      ctx.moveTo(-6 * s, -124 * s); ctx.lineTo(0, -96 * s); ctx.lineTo(6 * s, -124 * s); ctx.closePath();
      ctx.fill();
    }

    if (p.apron) {
      ctx.fillStyle = p.apron;
      ctx.beginPath();
      ctx.roundRect(-12 * s, -118 * s, 24 * s, 78 * s, 4 * s);
      ctx.fill(); ctx.stroke();
    }

    if (p.scarf) {
      ctx.fillStyle = p.scarf;
      ctx.beginPath();
      ctx.roundRect(-11 * s, -127 * s, 22 * s, 12 * s, 5 * s);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(1 * s, -118 * s, 7 * s, 24 * s, 3 * s);
      ctx.fill(); ctx.stroke();
    }

    // Front arm
    ctx.fillStyle = p.vest && npcId === 'henri' ? p.vest : p.shirt;
    ctx.beginPath(); ctx.roundRect(12 * s, -120 * s, 8.5 * s, 43 * s, 4 * s); ctx.fill(); ctx.stroke();
    ctx.fillStyle = p.skin;
    ctx.beginPath(); ctx.arc(16 * s, -75 * s, 4.5 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Wicker market basket for Benoît & Mathilde
    if (p.basket) {
      ctx.fillStyle = '#b98c4c';
      ctx.beginPath(); ctx.roundRect(12 * s, -94 * s, 19 * s, 18 * s, 5 * s); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#6e4c22';
      ctx.beginPath(); ctx.arc(21.5 * s, -94 * s, 7 * s, Math.PI, 0); ctx.stroke();
      ctx.strokeStyle = '#211916';
    }

    // Neck & Head
    ctx.fillStyle = p.skin;
    ctx.beginPath(); ctx.roundRect(-4.5 * s, -132 * s, 9 * s, 10 * s, 3 * s); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -142 * s, 10.5 * s, 12.5 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Hair
    ctx.fillStyle = p.hair;
    ctx.beginPath();
    ctx.arc(0, -145 * s, 11.2 * s, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();

    // Beret for Benoît
    if (p.hat === 'beret') {
      ctx.fillStyle = '#252124';
      ctx.beginPath(); ctx.ellipse(-1 * s, -153 * s, 14 * s, 5.5 * s, -0.14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Subtle facial features
    ctx.fillStyle = '#21191a';
    ctx.beginPath(); ctx.arc(-2 * s, -142 * s, 1.3 * s, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4.5 * s, -142 * s, 1.3 * s, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#753d38';
    ctx.lineWidth = 1.3 * s;
    ctx.beginPath(); ctx.arc(1.5 * s, -137 * s, 3.2 * s, 0.15, Math.PI - 0.25); ctx.stroke();

    ctx.restore();
  }

  renderAtmosphere(ctx, band) {
    // Drifting golden dust motes
    if (band !== 'night' || this.scene.isInterior) {
      ctx.fillStyle = this.scene.isInterior ? 'rgba(255, 224, 150, 0.26)' : 'rgba(255, 244, 206, 0.26)';
      for (const m of this.motes) {
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Time-of-day atmospheric color grade
    if (band === 'morning' && !this.scene.isInterior) {
      ctx.fillStyle = 'rgba(255, 236, 192, 0.06)';
      ctx.fillRect(0, 0, this.scene.width, this.scene.height);
    } else if (band === 'sunset') {
      ctx.fillStyle = this.scene.isInterior ? 'rgba(220, 118, 48, 0.16)' : 'rgba(228, 112, 48, 0.22)';
      ctx.fillRect(0, 0, this.scene.width, this.scene.height);
    } else if (band === 'night') {
      ctx.fillStyle = this.scene.isInterior ? 'rgba(18, 16, 44, 0.42)' : 'rgba(14, 18, 48, 0.54)';
      ctx.fillRect(0, 0, this.scene.width, this.scene.height);
    }

    // Warm Dordogne lanterns & candlelight at Sunset / Concert Night!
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
