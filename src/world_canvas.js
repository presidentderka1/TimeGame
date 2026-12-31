// Painterly Illustrated 2.5D Walkable Monpazier Engine
// Features: 60FPS HiDPI Canvas, pre-rendered honey-limestone Monpazier slice, overhead fading arcades & Halle roof,
// A* obstacle-avoiding click-to-walk + WASD/Arrows, deterministic NPC schedules, walk-up eavesdrops,
// dynamic time-of-day sunlight/lanterns, and RTX 3080 .webp map drop-in hooks.

import { getTimeBand, isWithinWindow } from './clock.js';

// Seeded PRNG so stone cobbles & roof tiles look hand-textured and never flicker
function mulberry32(seed) {
  let a = seed >>> 0;
  return function() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getZoneAt(worldData, x, y) {
  // Check specific sub-zones first (halle, cafe, boulangerie, eglise, carreyrou), fallback to place
  for (const z of worldData.zones) {
    const r = z.rect;
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return z;
  }
  return worldData.zones[worldData.zones.length - 1];
}

export function getNpcScheduledSlot(npc, clockMinutes) {
  return (npc.schedules || []).find((s) => isWithinWindow(clockMinutes, s.start, s.end)) || npc.schedules?.[0] || null;
}

export function getActiveEavesdrops(worldData, clockMinutes) {
  return (worldData.eavesdrops || []).filter((ev) => isWithinWindow(clockMinutes, ev.start, ev.end));
}

export class MonpazierWorldEngine {
  constructor({ canvas, worldData, getState, isBlockedByUi, onTalkNpc, onEavesdrop, onHotspot, onZoneChanged, onProximityChanged }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.worldData = worldData;
    this.getState = getState;
    this.isBlockedByUi = isBlockedByUi;
    this.onTalkNpc = onTalkNpc;
    this.onEavesdrop = onEavesdrop;
    this.onHotspot = onHotspot;
    this.onZoneChanged = onZoneChanged;
    this.onProximityChanged = onProximityChanged;

    this.W = worldData.worldWidth;
    this.H = worldData.worldHeight;
    this.T = worldData.tileSize || 32;
    this.cols = Math.floor(this.W / this.T);
    this.rows = Math.floor(this.H / this.T);

    // Hero live physics
    this.hero = { x: worldData.startPos.x, y: worldData.startPos.y, vx: 0, vy: 0, facing: 'down', walkPhase: 0 };
    this.path = [];
    this.pendingAction = null; // { kind: 'npc'|'eavesdrop'|'hotspot', id, x, y, payload }
    this.clickRipple = null;   // { x, y, age }

    // Camera with smooth follow & zoom
    this.cam = { x: this.hero.x, y: this.hero.y, zoom: 1.0, targetZoom: 1.0 };

    // Live animated NPC positions (smoothly glide when schedules shift; snap on rewind!)
    this.npcRuntime = {};
    for (const npc of Object.values(worldData.npcs)) {
      const slot = npc.schedules[0];
      this.npcRuntime[npc.id] = {
        x: slot.x, y: slot.y,
        targetX: slot.x, targetY: slot.y,
        facing: slot.facing || 'down',
        walkPhase: Math.random() * 6
      };
    }

    // Overhead roof smooth opacity states
    this.roofAlpha = {};
    (worldData.overheadRoofs || []).forEach((r) => { this.roofAlpha[r.id] = 1.0; });

    // Ambient floating dust motes / sunlit pollen
    const rng = mulberry32(1284);
    this.motes = Array.from({ length: 42 }, () => ({
      x: rng() * this.W,
      y: rng() * this.H,
      r: 1.2 + rng() * 2.2,
      vx: 5 + rng() * 10,
      vy: -2 + rng() * 4,
      phase: rng() * Math.PI * 2
    }));

    // Input state
    this.keys = { up: false, down: false, left: false, right: false };
    this.hoverEntity = null;
    this.nearestPrompt = null;
    this.currentZoneId = null;

    // Navigation grid & Offscreen painterly layers
    this.grid = this.buildNavGrid();
    this.groundLayer = this.buildPainterlyGroundCanvas();
    this.canopyLayer = this.buildPainterlyCanopyCanvas();
    this.customGroundImg = null;
    this.customCanopyImg = null;
    this.probeCustom3080Maps();

    this.running = false;
    this.lastTime = 0;
    this.animTime = 0;

    this.bindEvents();
    this.resize();
  }

  // ==================== RTX 3080 DROP-IN MAP PROBE ====================
  probeCustom3080Maps() {
    const gImg = new Image();
    gImg.onload = () => { this.customGroundImg = gImg; };
    gImg.src = './assets/maps/monpazier_ground.webp';

    const cImg = new Image();
    cImg.onload = () => { this.customCanopyImg = cImg; };
    cImg.src = './assets/maps/monpazier_canopy.webp';
  }

  // ==================== NAVIGATION GRID & A* PATHFINDING ====================
  buildNavGrid() {
    const grid = Array.from({ length: this.rows }, () => new Uint8Array(this.cols));
    const pad = 10;
    for (const c of this.worldData.colliders) {
      const c0 = Math.max(0, Math.floor((c.x - pad) / this.T));
      const c1 = Math.min(this.cols - 1, Math.floor((c.x + c.w + pad - 1) / this.T));
      const r0 = Math.max(0, Math.floor((c.y - pad) / this.T));
      const r1 = Math.min(this.rows - 1, Math.floor((c.y + c.h + pad - 1) / this.T));
      for (let r = r0; r <= r1; r++) {
        for (let col = c0; col <= c1; col++) {
          grid[r][col] = 1;
        }
      }
    }
    return grid;
  }

  isWalkableTile(col, row) {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return false;
    return this.grid[row][col] === 0;
  }

  isPointWalkable(x, y) {
    const pad = 12;
    for (const c of this.worldData.colliders) {
      if (x >= c.x - pad && x <= c.x + c.w + pad && y >= c.y - pad && y <= c.y + c.h + pad) {
        return false;
      }
    }
    return x >= 64 && x <= this.W - 64 && y >= 64 && y <= this.H - 64;
  }

  findNearestWalkableTile(col, row) {
    if (this.isWalkableTile(col, row)) return { col, row };
    for (let rad = 1; rad <= 6; rad++) {
      let best = null;
      let bestD = Infinity;
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          const nc = col + dc, nr = row + dr;
          if (this.isWalkableTile(nc, nr)) {
            const d = dc * dc + dr * dr;
            if (d < bestD) { bestD = d; best = { col: nc, row: nr }; }
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  computeAStarPath(startX, startY, goalX, goalY) {
    const sCol = Math.max(0, Math.min(this.cols - 1, Math.floor(startX / this.T)));
    const sRow = Math.max(0, Math.min(this.rows - 1, Math.floor(startY / this.T)));
    const gRawCol = Math.max(0, Math.min(this.cols - 1, Math.floor(goalX / this.T)));
    const gRawRow = Math.max(0, Math.min(this.rows - 1, Math.floor(goalY / this.T)));

    const start = this.findNearestWalkableTile(sCol, sRow);
    const goal = this.findNearestWalkableTile(gRawCol, gRawRow);
    if (!start || !goal) return [];
    if (start.col === goal.col && start.row === goal.row) {
      return [{ x: goal.col * this.T + this.T / 2, y: goal.row * this.T + this.T / 2 }];
    }

    const total = this.cols * this.rows;
    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const inOpen = new Uint8Array(total);

    const idx = (c, r) => r * this.cols + c;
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

    let iterations = 0;
    while (open.length && iterations++ < 2800) {
      let bestPos = 0;
      for (let i = 1; i < open.length; i++) {
        if (fScore[open[i]] < fScore[open[bestPos]]) bestPos = i;
      }
      const curr = open.splice(bestPos, 1)[0];
      inOpen[curr] = 0;

      if (curr === gIdx) {
        const pts = [];
        let k = curr;
        while (k !== -1 && k !== sIdx) {
          const c = k % this.cols;
          const r = Math.floor(k / this.cols);
          pts.push({ x: c * this.T + this.T / 2, y: r * this.T + this.T / 2 });
          k = cameFrom[k];
        }
        pts.reverse();
        return pts;
      }

      closed[curr] = 1;
      const cc = curr % this.cols;
      const cr = Math.floor(curr / this.cols);

      for (const [dc, dr, cost] of dirs) {
        const nc = cc + dc, nr = cr + dr;
        if (!this.isWalkableTile(nc, nr)) continue;
        // Prevent diagonal corner cutting through walls
        if (dc !== 0 && dr !== 0) {
          if (!this.isWalkableTile(cc + dc, cr) || !this.isWalkableTile(cc, cr + dr)) continue;
        }
        const nIdx = idx(nc, nr);
        if (closed[nIdx]) continue;
        const tentG = gScore[curr] + cost;
        if (tentG < gScore[nIdx]) {
          cameFrom[nIdx] = curr;
          gScore[nIdx] = tentG;
          fScore[nIdx] = tentG + Math.hypot(goal.col - nc, goal.row - nr);
          if (!inOpen[nIdx]) {
            open.push(nIdx);
            inOpen[nIdx] = 1;
          }
        }
      }
    }
    return [];
  }

  // ==================== PAINTERLY MONPAZIER GROUND RENDERER ====================
  buildPainterlyGroundCanvas() {
    const cv = document.createElement('canvas');
    cv.width = this.W;
    cv.height = this.H;
    const ctx = cv.getContext('2d');
    const rng = mulberry32(128401);

    // 1. Warm honey-limestone cobblestone base across entire bastide
    ctx.fillStyle = '#c8b38d';
    ctx.fillRect(0, 0, this.W, this.H);

    // Painterly subtle watercolor tone patches across the square & streets
    for (let i = 0; i < 160; i++) {
      const px = rng() * this.W;
      const py = rng() * this.H;
      const rx = 50 + rng() * 140;
      const ry = 35 + rng() * 100;
      const grad = ctx.createRadialGradient(px, py, 6, px, py, rx);
      const tone = rng() > 0.5 ? 'rgba(244, 224, 182, 0.16)' : 'rgba(138, 114, 82, 0.14)';
      grad.addColorStop(0, tone);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cobblestone grid texture (staggered honey flagstones)
    const stoneW = 28, stoneH = 20;
    for (let y = 64; y < this.H - 64; y += stoneH) {
      const offset = ((y / stoneH) % 2) * (stoneW * 0.5);
      for (let x = 64; x < this.W - 64; x += stoneW) {
        const v = (rng() - 0.5) * 18;
        ctx.fillStyle = `rgb(${Math.round(202 + v)}, ${Math.round(181 + v * 0.85)}, ${Math.round(142 + v * 0.7)})`;
        ctx.fillRect(x + offset + 1, y + 1, stoneW - 2, stoneH - 2);
        ctx.strokeStyle = 'rgba(92, 74, 52, 0.14)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + offset + 1, y + 1, stoneW - 2, stoneH - 2);
      }
    }

    // 2. Distinctive zone ground inlays
    // Place des Cornières warm sunlit central flagstones
    ctx.fillStyle = 'rgba(235, 214, 172, 0.34)';
    ctx.fillRect(448, 448, 928, 640);
    ctx.strokeStyle = 'rgba(140, 112, 76, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(448, 448, 928, 640);

    // Shaded cool stone walkways beneath the West & South Arcades (Cornières)
    ctx.fillStyle = 'rgba(72, 58, 48, 0.24)';
    ctx.fillRect(352, 384, 96, 832);
    ctx.fillRect(352, 1104, 1088, 112);

    // Shadowed narrow Carreyrou alley (west & north passages)
    ctx.fillStyle = 'rgba(66, 56, 50, 0.28)';
    ctx.fillRect(64, 640, 288, 96);
    ctx.fillRect(544, 64, 128, 320);

    // Église Saint-Dominique Parvis (large pale limestone slabs)
    ctx.fillStyle = 'rgba(226, 216, 196, 0.55)';
    ctx.fillRect(672, 224, 768, 160);
    ctx.strokeStyle = 'rgba(120, 106, 88, 0.35)';
    ctx.lineWidth = 2;
    for (let sx = 672; sx <= 1440; sx += 48) {
      ctx.beginPath(); ctx.moveTo(sx, 224); ctx.lineTo(sx, 384); ctx.stroke();
    }
    for (let sy = 224; sy <= 384; sy += 40) {
      ctx.beginPath(); ctx.moveTo(672, sy); ctx.lineTo(1440, sy); ctx.stroke();
    }

    // Rue Saint-Jacques warm sandy road stripe
    ctx.fillStyle = 'rgba(224, 200, 160, 0.28)';
    ctx.fillRect(1488, 64, 184, 1280);

    // La Halle raised timber-framed stone floor pad
    ctx.fillStyle = '#b49b76';
    ctx.fillRect(536, 504, 400, 256);
    ctx.strokeStyle = '#6c5339';
    ctx.lineWidth = 4;
    ctx.strokeRect(536, 504, 400, 256);

    // 3. Draw architectural buildings, church, boulangerie, market stalls & café tables
    for (const c of this.worldData.colliders) {
      if (c.kind === 'border') {
        ctx.fillStyle = '#2d2520';
        ctx.fillRect(c.x, c.y, c.w, c.h);
      } else if (c.kind === 'building') {
        this.drawBastideBuilding(ctx, c.x, c.y, c.w, c.h, rng, false);
      } else if (c.kind === 'boulangerie') {
        this.drawBoulangerie(ctx, c.x, c.y, c.w, c.h, rng);
      } else if (c.kind === 'church') {
        this.drawChurchFacade(ctx, c.x, c.y, c.w, c.h);
      } else if (c.kind === 'stall_mushrooms') {
        this.drawMarketStall(ctx, c.x, c.y, c.w, c.h, 'mushrooms');
      } else if (c.kind === 'stall_cheese') {
        this.drawMarketStall(ctx, c.x, c.y, c.w, c.h, 'cheese');
      } else if (c.kind === 'stall_flowers') {
        this.drawMarketStall(ctx, c.x, c.y, c.w, c.h, 'flowers');
      } else if (c.kind === 'table') {
        this.drawCafeTable(ctx, c.x, c.y, c.w, c.h);
      }
    }

    // 4. Draw stone arcade pillars & wooden Halle corner posts (visual depth)
    const westPillarsY = [408, 520, 632, 744, 856, 968, 1080];
    westPillarsY.forEach((py) => this.drawStonePillar(ctx, 434, py));
    const southPillarsX = [450, 580, 710, 840, 970, 1100, 1230, 1360];
    southPillarsX.forEach((px) => this.drawStonePillar(ctx, px, 1112));

    // La Halle wooden oak posts on stone plinths
    const hallePosts = [[546, 514], [736, 514], [924, 514], [546, 748], [736, 748], [924, 748]];
    hallePosts.forEach(([px, py]) => {
      ctx.fillStyle = 'rgba(30,22,15,0.35)';
      ctx.beginPath(); ctx.ellipse(px + 5, py + 7, 13, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#9c8b74';
      ctx.fillRect(px - 10, py - 10, 20, 20);
      ctx.fillStyle = '#5c3d26';
      ctx.fillRect(px - 7, py - 7, 14, 14);
    });

    // 5. Little atmospheric details: stone bench under west arcade, geranium planters, Votre Gîte doorway
    this.drawStoneBench(ctx, 386, 844);
    this.drawGiteDoorway(ctx, 1218, 1216);
    [[338, 632], [338, 742], [1682, 464], [1682, 720], [708, 224], [1392, 224]].forEach(([gx, gy]) => {
      this.drawGeraniumPot(ctx, gx, gy);
    });

    // Subtle painterly hand-drawn district captions inlaid softly on ground edges
    ctx.save();
    ctx.font = 'italic 600 15px Georgia, serif';
    ctx.fillStyle = 'rgba(72, 54, 36, 0.45)';
    ctx.textAlign = 'center';
    ctx.fillText('PLACE DES CORNIÈRES', 920, 842);
    ctx.fillText('RUE SAINT-JACQUES', 1580, 396);
    ctx.fillText('CARREYROU', 208, 692);
    ctx.restore();

    return cv;
  }

  drawBastideBuilding(ctx, x, y, w, h, rng) {
    // Cast drop shadow onto cobblestones
    ctx.fillStyle = 'rgba(28, 20, 14, 0.28)';
    ctx.fillRect(x + 12, y + 14, w, h);

    // Lower honey-limestone facade band (visible south wall face for 2.5D depth!)
    const wallH = Math.min(44, h * 0.28);
    ctx.fillStyle = '#d4b483';
    ctx.fillRect(x, y + h - wallH, w, wallH);
    ctx.strokeStyle = '#73583b';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y + h - wallH, w, wallH);

    // Shuttered French windows along south wall face
    for (let wx = x + 36; wx < x + w - 42; wx += 74) {
      ctx.fillStyle = '#384e5e'; // blue-grey shutters
      ctx.fillRect(wx - 8, y + h - wallH + 9, 8, 24);
      ctx.fillRect(wx + 20, y + h - wallH + 9, 8, 24);
      ctx.fillStyle = '#2d2420';
      ctx.fillRect(wx, y + h - wallH + 9, 20, 24);
      ctx.fillStyle = 'rgba(255, 224, 156, 0.35)';
      ctx.fillRect(wx + 2, y + h - wallH + 11, 16, 20);
    }

    // Terracotta Périgord tiled roof (top 72%)
    const roofH = h - wallH;
    const roofGrad = ctx.createLinearGradient(x, y, x, y + roofH);
    roofGrad.addColorStop(0, '#9c4c34');
    roofGrad.addColorStop(0.5, '#b85c3d');
    roofGrad.addColorStop(1, '#853c28');
    ctx.fillStyle = roofGrad;
    ctx.fillRect(x, y, w, roofH);

    // Subtle roof tile ribs
    ctx.strokeStyle = 'rgba(58, 24, 16, 0.22)';
    ctx.lineWidth = 1.5;
    for (let rx = x + 10; rx < x + w; rx += 14) {
      ctx.beginPath(); ctx.moveTo(rx, y); ctx.lineTo(rx, y + roofH); ctx.stroke();
    }
    // Roof ridge line
    ctx.strokeStyle = '#d4845a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + roofH * 0.48);
    ctx.lineTo(x + w - 8, y + roofH * 0.48);
    ctx.stroke();

    // Stone border trim
    ctx.strokeStyle = '#523828';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
  }

  drawBoulangerie(ctx, x, y, w, h, rng) {
    this.drawBastideBuilding(ctx, x, y, w, h, rng);
    // Warm striped bakery awning protruding on the west (Rue Saint-Jacques) facade!
    const ax = x - 22, ay = y + 76, aw = 26, ah = 136;
    ctx.fillStyle = 'rgba(30, 18, 12, 0.34)';
    ctx.fillRect(ax - 4, ay + 8, aw + 4, ah);
    for (let sy = 0; sy < ah; sy += 16) {
      ctx.fillStyle = (sy / 16) % 2 === 0 ? '#a83c32' : '#f5e8cf';
      ctx.fillRect(ax, ay + sy, aw, Math.min(16, ah - sy));
    }
    ctx.strokeStyle = '#5c241e';
    ctx.lineWidth = 2;
    ctx.strokeRect(ax, ay, aw, ah);

    // Warm golden glow spilling out onto Rue Saint-Jacques from the bakery window
    const glow = ctx.createRadialGradient(x - 10, y + 144, 6, x - 18, y + 144, 72);
    glow.addColorStop(0, 'rgba(255, 214, 122, 0.42)');
    glow.addColorStop(1, 'rgba(255, 214, 122, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 90, y + 60, 90, 170);

    // Roof plaque
    ctx.fillStyle = 'rgba(28, 20, 16, 0.82)';
    ctx.fillRect(x + 28, y + 24, w - 56, 36);
    ctx.strokeStyle = '#ebc06c';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 28, y + 24, w - 56, 36);
    ctx.fillStyle = '#fae0a2';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('LA PETITE BOULANGERIE', x + w / 2, y + 47);
  }

  drawChurchFacade(ctx, x, y, w, h) {
    // Shadow onto parvis
    ctx.fillStyle = 'rgba(28, 22, 18, 0.34)';
    ctx.fillRect(x + 8, y + h, w - 8, 18);

    // Grand weathered golden limestone masonry
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, '#bfa989');
    grad.addColorStop(1, '#d9c49e');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    // Stone courses
    ctx.strokeStyle = 'rgba(92, 76, 58, 0.25)';
    ctx.lineWidth = 1.5;
    for (let sy = y + 20; sy < y + h; sy += 22) {
      ctx.beginPath(); ctx.moveTo(x, sy); ctx.lineTo(x + w, sy); ctx.stroke();
    }

    // Gothic stone buttresses
    [x + 48, x + 220, x + w - 220, x + w - 48].forEach((bx) => {
      ctx.fillStyle = '#b39a76';
      ctx.fillRect(bx - 18, y + h - 54, 36, 58);
      ctx.strokeStyle = '#6e5b44';
      ctx.strokeRect(bx - 18, y + h - 54, 36, 58);
    });

    // Carved Gothic arched wooden church doors at center
    const cx = x + w / 2;
    ctx.fillStyle = '#5c4632';
    ctx.beginPath();
    ctx.moveTo(cx - 46, y + h);
    ctx.lineTo(cx - 46, y + h - 54);
    ctx.quadraticCurveTo(cx, y + h - 98, cx + 46, y + h - 54);
    ctx.lineTo(cx + 46, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#8f7759';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Rose window medallion above portal
    ctx.beginPath();
    ctx.arc(cx, y + 48, 26, 0, Math.PI * 2);
    ctx.fillStyle = '#2d3b5c';
    ctx.fill();
    ctx.strokeStyle = '#e3c68d';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Concert poster easel/board right beside door
    ctx.fillStyle = '#f5ebd6';
    ctx.fillRect(cx + 62, y + h - 46, 28, 36);
    ctx.strokeStyle = '#4f3524';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(cx + 62, y + h - 46, 28, 36);

    // Label
    ctx.fillStyle = '#3a2c20';
    ctx.font = 'bold 16px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('ÉGLISE SAINT-DOMINIQUE', cx, y + 24);
  }

  drawMarketStall(ctx, x, y, w, h, kind) {
    // Drop shadow
    ctx.fillStyle = 'rgba(24, 18, 12, 0.30)';
    ctx.fillRect(x + 6, y + 8, w, h);

    // Wooden market table base
    ctx.fillStyle = '#7c5334';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#472d1b';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, w, h);

    if (kind === 'mushrooms') {
      // Woven wicker baskets filled with brown Périgord cèpes & golden girolles!
      const baskets = [x + 24, x + 64, x + 104];
      baskets.forEach((bx, idx) => {
        ctx.fillStyle = '#c99f61';
        ctx.beginPath(); ctx.ellipse(bx, y + h / 2, 18, 20, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#7c592a'; ctx.lineWidth = 2; ctx.stroke();
        // Mushroom caps inside basket
        for (let k = 0; k < 7; k++) {
          const ang = (k / 7) * Math.PI * 2;
          const mx = bx + Math.cos(ang) * 7;
          const my = y + h / 2 + Math.sin(ang) * 8;
          ctx.fillStyle = idx === 1 ? '#f2b844' : '#7a4b2a'; // girolles gold in middle, cèpes brown on sides
          ctx.beginPath(); ctx.arc(mx, my, 5.2, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = idx === 1 ? '#ffe082' : '#a86f44';
          ctx.beginPath(); ctx.arc(mx - 1, my - 1, 2.5, 0, Math.PI * 2); ctx.fill();
        }
      });
    } else if (kind === 'cheese') {
      // Striped cream/sage awning half + golden cheese wheels & walnuts
      ctx.fillStyle = '#e8dec5';
      ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
      [x + 26, x + 62, x + 98].forEach((cx) => {
        ctx.fillStyle = '#e6c06c';
        ctx.beginPath(); ctx.arc(cx, y + h / 2, 14, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#9c7834'; ctx.lineWidth = 2; ctx.stroke();
      });
    } else {
      // Sunflowers & lavender bundles
      ctx.fillStyle = '#4e6b48';
      ctx.fillRect(x + 5, y + 5, w - 10, h - 10);
      for (let fx = x + 20; fx < x + w - 12; fx += 24) {
        ctx.fillStyle = fx % 48 === 0 ? '#f7c948' : '#9c78cc';
        ctx.beginPath(); ctx.arc(fx, y + 22, 9, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(fx + 6, y + 42, 9, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Small festive striped awning edge along top of stall
    for (let sx = 0; sx < w; sx += 16) {
      ctx.fillStyle = (sx / 16) % 2 === 0 ? (kind === 'mushrooms' ? '#8c3b2e' : '#3a6b58') : '#f6ebd4';
      ctx.fillRect(x + sx, y - 4, Math.min(16, w - sx), 12);
    }
  }

  drawCafeTable(ctx, x, y, w, h) {
    const cx = x + w / 2, cy = y + h / 2;
    // Shadow
    ctx.fillStyle = 'rgba(20, 14, 12, 0.28)';
    ctx.beginPath(); ctx.arc(cx + 5, cy + 6, 23, 0, Math.PI * 2); ctx.fill();
    // Little café chairs around table
    ctx.fillStyle = '#5c3c28';
    [[-22, 0], [22, 0], [0, -22], [0, 22]].forEach(([dx, dy]) => {
      ctx.beginPath(); ctx.arc(cx + dx, cy + dy, 7, 0, Math.PI * 2); ctx.fill();
    });
    // Round bistro marble tabletop
    ctx.fillStyle = '#f2e8d5';
    ctx.beginPath(); ctx.arc(cx, cy, 20, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#9c7b48';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Tiny espresso cup & saucer
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(cx - 5, cy - 3, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3d2417';
    ctx.beginPath(); ctx.arc(cx - 5, cy - 3, 2.5, 0, Math.PI * 2); ctx.fill();
  }

  drawStonePillar(ctx, x, y) {
    ctx.fillStyle = 'rgba(24, 18, 12, 0.35)';
    ctx.fillRect(x - 10, y - 8, 26, 24);
    ctx.fillStyle = '#d1b78e';
    ctx.fillRect(x - 12, y - 12, 24, 24);
    ctx.strokeStyle = '#735b3d';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 12, y - 12, 24, 24);
  }

  drawStoneBench(ctx, x, y) {
    ctx.fillStyle = 'rgba(20, 15, 10, 0.3)';
    ctx.fillRect(x + 3, y + 4, 26, 46);
    ctx.fillStyle = '#cbb799';
    ctx.fillRect(x, y, 24, 44);
    ctx.strokeStyle = '#6e5c45';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, 24, 44);
  }

  drawGiteDoorway(ctx, x, y) {
    ctx.fillStyle = '#4e3524';
    ctx.fillRect(x, y - 8, 60, 18);
    ctx.strokeStyle = '#ebc06c';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y - 8, 60, 18);
    ctx.fillStyle = '#fae0a2';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VOTRE GÎTE', x + 30, y + 4);
  }

  drawGeraniumPot(ctx, x, y) {
    ctx.fillStyle = '#9c4a32';
    ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3d6b3b';
    ctx.beginPath(); ctx.arc(x, y, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d9414e';
    ctx.beginPath(); ctx.arc(x - 3, y - 2, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 3, y + 1, 3, 0, Math.PI * 2); ctx.fill();
  }

  // ==================== OVERHEAD CANOPY / ARCADE ROOF LAYER ====================
  buildPainterlyCanopyCanvas() {
    // Individual roof pieces are drawn dynamically with proximity alpha in render()
    return null;
  }

  drawOverheadRoof(ctx, roof, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    if (roof.style === 'halle') {
      // Historic Monpazier wooden Halle roof (hipped weathered brown-ochre tiles & timber beams)
      const grad = ctx.createLinearGradient(roof.x, roof.y, roof.x, roof.y + roof.h);
      grad.addColorStop(0, '#784c32');
      grad.addColorStop(0.5, '#96613e');
      grad.addColorStop(1, '#663f28');
      ctx.fillStyle = grad;
      ctx.fillRect(roof.x, roof.y, roof.w, roof.h);
      // Exposed timber rafter lines
      ctx.strokeStyle = 'rgba(42, 24, 14, 0.35)';
      ctx.lineWidth = 2;
      for (let rx = roof.x + 24; rx < roof.x + roof.w; rx += 28) {
        ctx.beginPath(); ctx.moveTo(rx, roof.y); ctx.lineTo(rx, roof.y + roof.h); ctx.stroke();
      }
      // Ridge beam
      ctx.strokeStyle = '#c48d58';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(roof.x + 42, roof.y + roof.h / 2);
      ctx.lineTo(roof.x + roof.w - 42, roof.y + roof.h / 2);
      ctx.stroke();
      ctx.strokeStyle = '#3d2416';
      ctx.lineWidth = 4;
      ctx.strokeRect(roof.x, roof.y, roof.w, roof.h);
      // Caption on Halle roof
      ctx.fillStyle = 'rgba(250, 224, 162, 0.85)';
      ctx.font = 'bold 15px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('LA HALLE · MARCHÉ AUX CHAMPIGNONS', roof.x + roof.w / 2, roof.y + roof.h / 2 - 12);
    } else {
      // Stone arcade overhang eaves (Place des Cornières)
      ctx.fillStyle = '#9c5a3c';
      ctx.fillRect(roof.x, roof.y, roof.w, roof.h);
      ctx.strokeStyle = 'rgba(54, 26, 16, 0.32)';
      ctx.lineWidth = 2;
      if (roof.style === 'arcade_v') {
        for (let ry = roof.y + 16; ry < roof.y + roof.h; ry += 20) {
          ctx.beginPath(); ctx.moveTo(roof.x, ry); ctx.lineTo(roof.x + roof.w, ry); ctx.stroke();
        }
      } else {
        for (let rx = roof.x + 16; rx < roof.x + roof.w; rx += 20) {
          ctx.beginPath(); ctx.moveTo(rx, roof.y); ctx.lineTo(rx, roof.y + roof.h); ctx.stroke();
        }
      }
      ctx.strokeStyle = '#d9b98b';
      ctx.lineWidth = 3;
      ctx.strokeRect(roof.x, roof.y, roof.w, roof.h);
    }
    ctx.restore();
  }

  // ==================== INPUT & CAMERA EVENTS ====================
  bindEvents() {
    window.addEventListener('resize', () => this.resize());

    // SAFE KEYBOARD GUARD: never capture keys while typing in inputs or when dialogue/modals are open!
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

    // Click / Tap to walk or interact
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.isBlockedByUi && this.isBlockedByUi()) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const wp = this.screenToWorld(e.clientX, e.clientY);
      this.handleWorldClick(wp.x, wp.y);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.isBlockedByUi && this.isBlockedByUi()) {
        this.hoverEntity = null;
        this.canvas.style.cursor = 'default';
        return;
      }
      const wp = this.screenToWorld(e.clientX, e.clientY);
      this.hoverEntity = this.pickEntityAt(wp.x, wp.y);
      this.canvas.style.cursor = this.hoverEntity ? 'pointer' : 'crosshair';
    });

    // Smooth scroll-wheel zoom (0.78x .. 1.38x)
    this.canvas.addEventListener('wheel', (e) => {
      if (this.isBlockedByUi && this.isBlockedByUi()) return;
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.09 : 0.09;
      this.cam.targetZoom = Math.max(0.78, Math.min(1.38, this.cam.targetZoom + delta));
    }, { passive: false });
  }

  adjustZoom(delta) {
    this.cam.targetZoom = Math.max(0.78, Math.min(1.38, this.cam.targetZoom + delta));
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = parent.clientWidth || window.innerWidth;
    const h = parent.clientHeight || window.innerHeight;
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - this.viewW / 2) / this.cam.zoom + this.cam.x,
      y: (sy - this.viewH / 2) / this.cam.zoom + this.cam.y
    };
  }

  pickEntityAt(wx, wy) {
    const st = this.getState();
    const mins = st?.day?.clockMinutes ?? 580;

    // 1. Eavesdrop bubbles
    for (const ev of getActiveEavesdrops(this.worldData, mins)) {
      if (Math.hypot(wx - ev.x, wy - (ev.y - 34)) <= 34) {
        return { kind: 'eavesdrop', id: ev.id, x: ev.x, y: ev.y, label: `👂 Écouter ${ev.title}`, payload: ev };
      }
    }
    // 2. NPCs
    for (const npc of Object.values(this.worldData.npcs)) {
      const rt = this.npcRuntime[npc.id];
      if (Math.hypot(wx - rt.x, wy - (rt.y - 16)) <= 30) {
        return { kind: 'npc', id: npc.id, x: rt.x, y: rt.y, label: `💬 Parler à ${npc.name}`, payload: npc };
      }
    }
    // 3. Hotspots
    for (const hs of this.worldData.hotspots || []) {
      if (Math.hypot(wx - hs.x, wy - hs.y) <= 28) {
        return { kind: 'hotspot', id: hs.id, x: hs.x, y: hs.y, label: `${hs.icon} ${hs.label}`, payload: hs };
      }
    }
    return null;
  }

  handleWorldClick(wx, wy) {
    const hit = this.pickEntityAt(wx, wy);
    if (hit) {
      this.clickRipple = { x: hit.x, y: hit.y, age: 0, gold: true };
      const dist = Math.hypot(this.hero.x - hit.x, this.hero.y - hit.y);
      if (dist <= 74) {
        this.cancelAutoWalk();
        this.triggerEntity(hit);
      } else {
        this.pendingAction = hit;
        this.path = this.computeAStarPath(this.hero.x, this.hero.y, hit.x, hit.y);
      }
      return;
    }

    this.pendingAction = null;
    this.clickRipple = { x: wx, y: wy, age: 0, gold: false };
    this.path = this.computeAStarPath(this.hero.x, this.hero.y, wx, wy);
  }

  walkToPoint(wx, wy) {
    this.pendingAction = null;
    this.clickRipple = { x: wx, y: wy, age: 0, gold: false };
    this.path = this.computeAStarPath(this.hero.x, this.hero.y, wx, wy);
  }

  teleportHero(wx, wy, snapCamera = true) {
    this.cancelAutoWalk();
    this.hero.x = wx;
    this.hero.y = wy;
    if (snapCamera) {
      this.cam.x = wx;
      this.cam.y = wy;
    }
    this.syncZone();
  }

  syncSchedules(snapImmediately = false) {
    const st = this.getState();
    const mins = st?.day?.clockMinutes ?? 580;
    for (const npc of Object.values(this.worldData.npcs)) {
      const slot = getNpcScheduledSlot(npc, mins);
      const rt = this.npcRuntime[npc.id];
      if (!slot || !rt) continue;
      rt.targetX = slot.x;
      rt.targetY = slot.y;
      rt.facing = slot.facing || 'down';
      if (snapImmediately) {
        rt.x = slot.x;
        rt.y = slot.y;
      }
    }
  }

  cancelAutoWalk() {
    this.path = [];
    this.pendingAction = null;
  }

  triggerEntity(ent) {
    if (!ent) return;
    // Turn hero toward entity
    const dx = ent.x - this.hero.x;
    const dy = ent.y - this.hero.y;
    if (Math.abs(dx) > Math.abs(dy)) this.hero.facing = dx > 0 ? 'right' : 'left';
    else this.hero.facing = dy > 0 ? 'down' : 'up';

    if (ent.kind === 'npc' && this.onTalkNpc) this.onTalkNpc(ent.payload);
    else if (ent.kind === 'eavesdrop' && this.onEavesdrop) this.onEavesdrop(ent.payload);
    else if (ent.kind === 'hotspot' && this.onHotspot) this.onHotspot(ent.payload);
  }

  triggerNearestPrompt() {
    if (this.nearestPrompt) this.triggerEntity(this.nearestPrompt);
  }

  // ==================== MAIN 60FPS LOOP ====================
  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.syncSchedules(true);
    this.syncZone();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.update(dt);
      this.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
  }

  update(dt) {
    this.animTime += dt;
    const blocked = this.isBlockedByUi && this.isBlockedByUi();

    // Update Hero Movement
    const speed = 188; // crisp walking speed across Monpazier
    let dx = 0, dy = 0;

    if (!blocked) {
      if (this.keys.left) dx -= 1;
      if (this.keys.right) dx += 1;
      if (this.keys.up) dy -= 1;
      if (this.keys.down) dy += 1;

      if (dx !== 0 || dy !== 0) {
        const len = Math.hypot(dx, dy);
        dx = (dx / len) * speed * dt;
        dy = (dy / len) * speed * dt;
        if (this.isPointWalkable(this.hero.x + dx, this.hero.y)) this.hero.x += dx;
        if (this.isPointWalkable(this.hero.x, this.hero.y + dy)) this.hero.y += dy;
        this.hero.walkPhase += dt * 11;
        if (Math.abs(dx) > Math.abs(dy)) this.hero.facing = dx > 0 ? 'right' : 'left';
        else this.hero.facing = dy > 0 ? 'down' : 'up';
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
        this.hero.walkPhase += dt * 11;
        if (Math.abs(px) > Math.abs(py)) this.hero.facing = px > 0 ? 'right' : 'left';
        else this.hero.facing = py > 0 ? 'down' : 'up';

        // Check if close enough to pending target to trigger early smoothly
        if (this.pendingAction && Math.hypot(this.hero.x - this.pendingAction.x, this.hero.y - this.pendingAction.y) <= 68) {
          const act = this.pendingAction;
          this.cancelAutoWalk();
          this.triggerEntity(act);
        }
      } else if (this.pendingAction) {
        const act = this.pendingAction;
        this.pendingAction = null;
        if (Math.hypot(this.hero.x - act.x, this.hero.y - act.y) <= 88) {
          this.triggerEntity(act);
        }
      }
    }

    // Persist hero coordinates quietly into state.day so bookmarks/rewinds restore exact position!
    const st = this.getState();
    if (st && st.day) {
      st.day.heroX = Math.round(this.hero.x);
      st.day.heroY = Math.round(this.hero.y);
    }

    // Smoothly glide NPCs toward their scheduled Wednesday coordinates
    for (const npc of Object.values(this.worldData.npcs)) {
      const rt = this.npcRuntime[npc.id];
      const ndx = rt.targetX - rt.x;
      const ndy = rt.targetY - rt.y;
      const ndist = Math.hypot(ndx, ndy);
      if (ndist > 2) {
        const nstep = Math.min(ndist, 115 * dt);
        rt.x += (ndx / ndist) * nstep;
        rt.y += (ndy / ndist) * nstep;
        rt.walkPhase += dt * 8;
        if (Math.abs(ndx) > Math.abs(ndy)) rt.facing = ndx > 0 ? 'right' : 'left';
        else rt.facing = ndy > 0 ? 'down' : 'up';
      }
    }

    // Smooth roof proximity fade (step under Place des Cornières arcades or La Halle!)
    for (const r of this.worldData.overheadRoofs || []) {
      const under = this.hero.x >= r.x - 10 && this.hero.x <= r.x + r.w + 10 &&
                    this.hero.y >= r.y - 10 && this.hero.y <= r.y + r.h + 10;
      const target = under ? 0.24 : 0.96;
      this.roofAlpha[r.id] += (target - this.roofAlpha[r.id]) * Math.min(1, dt * 7);
    }

    // Click ripple decay
    if (this.clickRipple) {
      this.clickRipple.age += dt;
      if (this.clickRipple.age > 0.65) this.clickRipple = null;
    }

    // Ambient sunlit pollen motes
    for (const m of this.motes) {
      m.x = (m.x + m.vx * dt + this.W) % this.W;
      m.y = (m.y + Math.sin(this.animTime + m.phase) * 6 * dt + this.H) % this.H;
    }

    // Smooth damped camera follow clamped to world bounds
    this.cam.zoom += (this.cam.targetZoom - this.cam.zoom) * Math.min(1, dt * 8);
    const halfW = this.viewW / (2 * this.cam.zoom);
    const halfH = this.viewH / (2 * this.cam.zoom);
    const targetCamX = Math.max(halfW, Math.min(this.W - halfW, this.hero.x));
    const targetCamY = Math.max(halfH, Math.min(this.H - halfH, this.hero.y));
    this.cam.x += (targetCamX - this.cam.x) * Math.min(1, dt * 6.5);
    this.cam.y += (targetCamY - this.cam.y) * Math.min(1, dt * 6.5);

    this.syncZone();
    this.updateNearestPrompt();
  }

  syncZone() {
    const z = getZoneAt(this.worldData, this.hero.x, this.hero.y);
    if (z && z.id !== this.currentZoneId) {
      this.currentZoneId = z.id;
      const st = this.getState();
      if (st?.day) st.day.locationId = z.id;
      if (this.onZoneChanged) this.onZoneChanged(z);
    }
  }

  updateNearestPrompt() {
    const st = this.getState();
    const mins = st?.day?.clockMinutes ?? 580;
    let best = null;
    let bestDist = 86;

    for (const ev of getActiveEavesdrops(this.worldData, mins)) {
      const d = Math.hypot(this.hero.x - ev.x, this.hero.y - ev.y);
      if (d < bestDist + 24) {
        bestDist = d - 16; // slightly prioritize eavesdrop when standing near pair
        best = { kind: 'eavesdrop', id: ev.id, x: ev.x, y: ev.y, label: `👂 Écouter : ${ev.title}`, payload: ev };
      }
    }
    for (const npc of Object.values(this.worldData.npcs)) {
      const rt = this.npcRuntime[npc.id];
      const d = Math.hypot(this.hero.x - rt.x, this.hero.y - rt.y);
      if (d < bestDist) {
        bestDist = d;
        best = { kind: 'npc', id: npc.id, x: rt.x, y: rt.y, label: `💬 Parler à ${npc.name} (${npc.role})`, payload: npc };
      }
    }
    for (const hs of this.worldData.hotspots || []) {
      const d = Math.hypot(this.hero.x - hs.x, this.hero.y - hs.y);
      if (d < bestDist - 12) {
        bestDist = d;
        best = { kind: 'hotspot', id: hs.id, x: hs.x, y: hs.y, label: `${hs.icon} ${hs.label}`, payload: hs };
      }
    }

    const prevKey = this.nearestPrompt ? `${this.nearestPrompt.kind}:${this.nearestPrompt.id}` : '';
    const nextKey = best ? `${best.kind}:${best.id}` : '';
    this.nearestPrompt = best;
    if (prevKey !== nextKey && this.onProximityChanged) {
      this.onProximityChanged(best);
    }
  }

  // ==================== RENDER FRAME ====================
  render() {
    const ctx = this.ctx;
    const st = this.getState();
    const mins = st?.day?.clockMinutes ?? 580;
    const band = getTimeBand(mins);

    ctx.fillStyle = '#181422';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    ctx.save();
    ctx.translate(this.viewW / 2, this.viewH / 2);
    ctx.scale(this.cam.zoom, this.cam.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);

    // 1. Ground & Architecture (RTX 3080 custom image if dropped in, else painterly canvas)
    if (this.customGroundImg) {
      ctx.drawImage(this.customGroundImg, 0, 0, this.W, this.H);
    } else {
      ctx.drawImage(this.groundLayer, 0, 0);
    }

    // 2. Active A* path breadcrumbs & click ripple
    if (this.path.length) {
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 224, 162, 0.52)';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(this.hero.x, this.hero.y);
      for (const p of this.path) ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.restore();
    }
    if (this.clickRipple) {
      const t = this.clickRipple.age / 0.65;
      ctx.save();
      ctx.strokeStyle = this.clickRipple.gold
        ? `rgba(124, 203, 245, ${1 - t})`
        : `rgba(250, 224, 162, ${1 - t})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(this.clickRipple.x, this.clickRipple.y, 8 + t * 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Interactive Hotspots subtle ground gleam
    for (const hs of this.worldData.hotspots || []) {
      const hovered = this.hoverEntity?.kind === 'hotspot' && this.hoverEntity.id === hs.id;
      const pulse = 0.55 + Math.sin(this.animTime * 3.2) * 0.25;
      ctx.save();
      ctx.fillStyle = hovered ? 'rgba(250, 224, 162, 0.35)' : `rgba(235, 192, 108, ${pulse * 0.22})`;
      ctx.beginPath(); ctx.arc(hs.x, hs.y, hovered ? 20 : 15, 0, Math.PI * 2); ctx.fill();
      ctx.font = '18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hs.icon, hs.x, hs.y - 2);
      ctx.restore();
    }

    // 4. Y-Sorted Characters (Hero + 5 Monpazier NPCs)
    const actors = [
      {
        isHero: true,
        id: 'hero',
        name: st?.displayName || 'Toi',
        x: this.hero.x,
        y: this.hero.y,
        facing: this.hero.facing,
        walkPhase: this.hero.walkPhase,
        coatColor: '#305478',
        accentColor: '#e8b65d',
        hairColor: '#3b2820'
      }
    ];
    for (const npc of Object.values(this.worldData.npcs)) {
      const rt = this.npcRuntime[npc.id];
      actors.push({
        isHero: false,
        id: npc.id,
        name: npc.name,
        role: npc.role,
        x: rt.x,
        y: rt.y,
        facing: rt.facing,
        walkPhase: rt.walkPhase,
        coatColor: npc.coatColor,
        accentColor: npc.accentColor,
        hairColor: npc.hairColor
      });
    }
    actors.sort((a, b) => a.y - b.y);
    for (const a of actors) {
      const hovered = !a.isHero && this.hoverEntity?.kind === 'npc' && this.hoverEntity.id === a.id;
      this.drawIllustratedActor(ctx, a, hovered, band);
    }

    // 5. Overhead Canopy / Arcades & Halle Roof (smooth proximity fade!)
    if (this.customCanopyImg) {
      ctx.drawImage(this.customCanopyImg, 0, 0, this.W, this.H);
    } else {
      for (const r of this.worldData.overheadRoofs || []) {
        this.drawOverheadRoof(ctx, r, this.roofAlpha[r.id] ?? 0.95);
      }
    }

    // 6. Live Eavesdrop Speech Ripples (rendered above roofs so you spot conversations!)
    for (const ev of getActiveEavesdrops(this.worldData, mins)) {
      const hovered = this.hoverEntity?.kind === 'eavesdrop' && this.hoverEntity.id === ev.id;
      const bob = Math.sin(this.animTime * 3.5) * 3;
      const bx = ev.x, by = ev.y - 46 + bob;
      ctx.save();
      ctx.fillStyle = hovered ? 'rgba(32, 74, 114, 0.96)' : 'rgba(20, 38, 62, 0.90)';
      ctx.strokeStyle = hovered ? '#ffffff' : '#7ccbf5';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx - 54, by - 16, 108, 30, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e0f4ff';
      ctx.font = 'bold 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👂 Écouter…', bx, by - 1);
      ctx.restore();
    }

    // 7. Dynamic Time-of-Day Lighting Wash + Warm Sunset/Night Streetlamps & Pollen Motes
    this.renderAtmosphereLighting(ctx, band);

    ctx.restore();
  }

  drawIllustratedActor(ctx, a, hovered, band) {
    const bob = Math.abs(Math.sin(a.walkPhase)) * 3.2;
    const x = a.x, y = a.y;

    // Directional shadow shifts with time of day
    const shOffX = band === 'morning' ? -7 : band === 'sunset' ? 11 : 4;
    ctx.fillStyle = 'rgba(20, 14, 12, 0.34)';
    ctx.beginPath();
    ctx.ellipse(x + shOffX, y + 4, 15, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft hover / hero selection ring
    if (hovered || a.isHero) {
      ctx.strokeStyle = hovered ? '#fae0a2' : 'rgba(124, 203, 245, 0.65)';
      ctx.lineWidth = hovered ? 2.8 : 2;
      ctx.beginPath();
      ctx.ellipse(x, y + 3, 18, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Illustrated 2.5D coat / torso (crisp vector shading — NOT pixel art)
    ctx.fillStyle = a.coatColor;
    ctx.beginPath();
    ctx.roundRect(x - 11, y - 24 - bob, 22, 23, 8);
    ctx.fill();
    ctx.strokeStyle = '#1d1614';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Scarf / collar accent
    ctx.fillStyle = a.accentColor;
    ctx.beginPath();
    ctx.roundRect(x - 8, y - 24 - bob, 16, 6, 3);
    ctx.fill();

    // Head
    ctx.fillStyle = '#f2c8aa';
    ctx.beginPath();
    ctx.arc(x, y - 31 - bob, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#241a16';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Hair cap
    ctx.fillStyle = a.hairColor;
    ctx.beginPath();
    ctx.arc(x, y - 33 - bob, 10.6, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();

    // Tiny directional eyes so you see who they're looking at
    const ex = a.facing === 'left' ? -3.5 : a.facing === 'right' ? 3.5 : 0;
    const ey = a.facing === 'up' ? -4 : 0;
    if (a.facing !== 'up') {
      ctx.fillStyle = '#1d161a';
      ctx.beginPath(); ctx.arc(x - 3 + ex * 0.6, y - 30 - bob + ey, 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 3 + ex * 0.6, y - 30 - bob + ey, 1.5, 0, Math.PI * 2); ctx.fill();
    }

    // Crisp nameplate pill above NPCs
    if (!a.isHero) {
      ctx.save();
      ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
      const w = ctx.measureText(a.name).width + 14;
      ctx.fillStyle = hovered ? 'rgba(235, 192, 108, 0.95)' : 'rgba(20, 17, 30, 0.78)';
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - 60 - bob, w, 18, 8);
      ctx.fill();
      ctx.fillStyle = hovered ? '#19120b' : '#f6f2ea';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(a.name, x, y - 51 - bob);
      ctx.restore();
    }
  }

  renderAtmosphereLighting(ctx, band) {
    // Drifting sunlit pollen motes during daytime/sunset
    if (band !== 'night') {
      ctx.fillStyle = band === 'sunset' ? 'rgba(255, 206, 130, 0.35)' : 'rgba(255, 248, 220, 0.28)';
      for (const m of this.motes) {
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Subtle global color grade by time of day
    if (band === 'morning') {
      ctx.fillStyle = 'rgba(255, 234, 186, 0.08)';
      ctx.fillRect(0, 0, this.W, this.H);
    } else if (band === 'sunset') {
      ctx.fillStyle = 'rgba(230, 118, 56, 0.20)';
      ctx.fillRect(0, 0, this.W, this.H);
    } else if (band === 'night') {
      ctx.fillStyle = 'rgba(14, 18, 46, 0.56)';
      ctx.fillRect(0, 0, this.W, this.H);
    }

    // Warm glowing Dordogne lanterns at Sunset & Night!
    if (band === 'sunset' || band === 'night') {
      const alpha = band === 'night' ? 0.42 : 0.22;
      const lamps = [
        [1656, 592, 165], // La Petite Boulangerie warm window
        [864, 1008, 190], // Café des Cornières terrace glow
        [1056, 256, 185], // Église Saint-Dominique evening concert portal!
        [434, 688, 125],  // West Arcade lantern
        [1248, 1168, 130] // Votre Gîte warm porch lamp
      ];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const [lx, ly, rad] of lamps) {
        const g = ctx.createRadialGradient(lx, ly, 8, lx, ly, rad);
        g.addColorStop(0, `rgba(255, 208, 118, ${alpha})`);
        g.addColorStop(1, 'rgba(255, 160, 64, 0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(lx, ly, rad, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }
}
