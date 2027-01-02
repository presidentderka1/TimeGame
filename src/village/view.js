// Draws the living village with the painted engine: positions come from the simulation, never from the renderer.
import { PaintedMonpazierEngine } from '../painted_world.js';
import { getTimeBand } from '../clock.js';

const WALK = 86;     // pixels a second: the simulation's pace, 430 a minute, at 5 seconds a minute
const ROOM = 0.58;   // how far apart people stand, as a share of their height
const FURNITURE = { cafe_cornieres: [[670, 690, 125, 60]] }; // painted tables that the walking map does not know: nobody is moved onto them

export class VillageView extends PaintedMonpazierEngine {
  constructor(opts) { super(opts); this.game = opts.game; this.walks = {}; this.spots = {}; }

  syncSchedules() { this.refresh(0, true); }
  syncSchedulesAt() {}
  updateNpcTransit(dt) { this.refresh(dt); }

  // The clock jumps ahead between two lines you overhear and at the end of a conversation. People must not:
  // on screen everyone walks at a walking pace and catches up with the simulation, along the same streets.
  refresh(dt, snap = false) {
    const g = this.game;
    if (!g?.village) return;
    const skipping = g.fast || g.holdFf || (g.ff && !g.ff.busy && !g.ff.listen); // the player asked for time to fly
    if (snap || skipping || g.village !== this._village || g.time < this._time) { this.walks = {}; snap = true; }
    if (g.village !== this._village || this.sceneId !== this._spotScene) { this.spots = {}; this._spotScene = this.sceneId; }
    this._village = g.village; this._time = g.time;
    const since = (n) => n.plan[n.i]?.at ?? 0; // whoever was there first keeps their place
    for (const n of Object.values(g.village.npcs).sort((a, b) => since(a) - since(b))) {
      const rt = this.npcRuntime[n.id];
      const w = this.shown(n, dt);
      const was = rt.sceneId === this.sceneId ? [rt.x, rt.y] : null;
      rt.sceneId = w.scene;
      if (w.scene !== this.sceneId) { if (!this.walks[n.id].list.length) delete this.spots[n.id]; if (w.scene) { rt.x = w.x; rt.y = w.y; } rt.localPath = []; continue; }
      let { x, y } = w;
      if (w.seg) [x, y] = this.along(w.seg, w.k); else [x, y] = this.settle(n.id, x, y);
      if (Math.abs(x - rt.x) > 0.25) rt.facing = x > rt.x ? 1 : -1;
      if (!w.moving) rt.facing = this.faceOf(n) ?? n.facing;
      const px = was && dt > 0 ? Math.hypot(x - was[0], y - was[1]) / dt : 0;
      rt.x = x; rt.y = y; rt.targetX = x; rt.targetY = y;
      const walks = w.moving && (px > 4 || dt === 0);
      rt.localPath = walks ? [1] : [];
      rt.phase += dt * (walks ? 8.4 * Math.max(0.5, Math.min(1.6, px / WALK)) : 1.4);
    }
  }

  // While somebody speaks the clock stands still, then jumps to their next line. Passers-by use the sentence to walk that minute.
  horizon() {
    const g = this.game; const s = g.gate && g.village.enc[g.gate.id];
    return s?.state === 'on' && s.line < s.lines.length - 1 ? Math.max(g.time, s.t0 + s.line + 1) : g.time;
  }

  // Where to draw somebody: where they are, or a little behind if the clock has just jumped
  shown(n, dt) {
    const g = this.game, v = g.village;
    const q = (this.walks[n.id] ||= { list: [], last: null, t: g.time });
    if (n.mv && n.mv !== q.last) { q.list.push({ id: n.id, mv: n.mv, vt: dt > 0 ? n.mv.segs[0].t0 : g.time }); q.last = n.mv; }
    for (const r of q.list) if (r.mv !== n.mv && r.end === undefined) r.end = Math.min(g.time, r.mv.segs.at(-1).t1); // arrived, or stopped on the way
    while (q.list.length > 2) q.list.shift();
    let left = dt * WALK * 1.25 * (this.scene.moveSpeedMultiplier || 1); // pixels somebody may cover in this frame
    while (q.list.length) {
      const r = q.list[0]; const end = r.end ?? this.horizon();
      while (r.vt < end - 1e-6) {
        const i = r.mv.segs.findIndex((s) => r.vt < s.t1 - 1e-6); const seg = r.mv.segs[i];
        if (!seg) { r.vt = end; break; }
        if (r.vt < seg.t0 || seg.scene !== this.sceneId) { r.vt = Math.min(end, r.vt < seg.t0 ? seg.t0 : seg.t1); continue; } // out of sight
        const perMin = this.pathOf(seg, r).len.at(-1) / Math.max(1e-4, seg.t1 - seg.t0);
        const step = Math.min(end - r.vt, seg.t1 - r.vt, left / Math.max(1, perMin));
        r.vt += step; left -= step * perMin;
        if (left <= 1e-6) break;
      }
      const done = r.end !== undefined && r.vt >= r.end - 1e-6;
      if (done) { q.list.shift(); continue; }
      const w = v.where({ mv: r.mv, facing: n.facing }, r.vt);
      if (w.seg && w.scene === this.sceneId) this.pathOf(w.seg, r);
      return w;
    }
    return v.where(n, g.time);
  }

  // Nobody stands on top of anybody: take the nearest free place to where you meant to stand
  settle(id, gx, gy) {
    const mine = this.spots[id];
    if (mine && mine.gx === gx && mine.gy === gy) return [mine.x, mine.y];
    const others = Object.entries(this.spots).filter(([o]) => o !== id).map(([, s]) => s);
    const room = (x, y) => { const gap = Math.max(46, this.getActorHeightAtY(y) * ROOM); return Math.min(9, ...others.map((o) => Math.hypot(o.x - x, (o.y - y) * 1.15) / gap)); };
    let best = [gx, gy], most = room(gx, gy); const ring = Math.max(8, this.getActorHeightAtY(gy) * 0.08);
    for (let r = ring; most < 1 && r <= ring * 24; r += ring) for (let i = 0; i < 24 && most < 1; i++) {
      const a = ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 12 + (gx > this.scene.width / 2 ? 0 : Math.PI);
      const x = gx + Math.cos(a) * r, y = gy + Math.sin(a) * r * 0.7;
      if ((FURNITURE[this.sceneId] || []).some(([fx, fy, rx, ry]) => ((x - fx) / rx) ** 2 + ((y - fy) / ry) ** 2 < 1)) continue;
      if (this.isPointWalkableInScene(this.scene, x, y) && (room(x, y) >= 1 || room(x, y) > most + 0.15)) { best = [x, y]; most = room(x, y); } // if it is crowded, the best there is
    }
    this.spots[id] = { gx, gy, x: best[0], y: best[1] };
    return best;
  }

  faceOf(n) {
    if (!n.enc) return null;
    const e = this.game.village.day.encounters.find((x) => x.id === n.enc);
    const other = e.who.find((id) => id !== n.id);
    return other ? (this.game.village.npcs[other].x >= n.x ? 1 : -1) : null;
  }

  // The simulation knows straight lines and durations; here people walk the real streets in that time.
  pathOf(seg, r) {
    if (!seg.path) {
      const last = seg === r.mv.segs.at(-1) && !r.mv.step.off; const rt = this.npcRuntime[r.id];
      const near = rt.sceneId === seg.scene && Math.hypot(rt.x - seg.a[0], rt.y - seg.a[1]) < 500 && r.vt <= seg.t0 + 0.05;
      const a = near ? [rt.x, rt.y] : seg.a; delete this.spots[r.id];
      const b = last ? this.settle(r.id, seg.b[0], seg.b[1]) : seg.b;
      const pts = [{ x: a[0], y: a[1] }, ...this.computeAStarInScene(seg.scene, a[0], a[1], b[0], b[1]), { x: b[0], y: b[1] }];
      const len = [0];
      for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
      Object.defineProperty(seg, 'path', { value: { pts, len }, enumerable: false, configurable: true });
    }
    return seg.path;
  }

  along(seg, k) {
    const { pts, len } = seg.path; const want = len.at(-1) * k;
    let i = 1; while (i < len.length - 1 && len[i] < want) i++;
    const u = (want - len[i - 1]) / Math.max(0.001, len[i] - len[i - 1]);
    return [pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u];
  }

  // ---------- People who come to listen (a guided tour needs somebody to guide) ----------
  audience() {
    const v = this.game?.village; if (!v) return null;
    const e = v.day.encounters.find((x) => x.crowd && x.scene === this.sceneId); if (!e) return null;
    const n = v.npcs[e.who[0]]; const step = n.mv ? n.mv.step : n.plan[n.i];
    return step?.meet === e.id || (!v.enc[e.id] && v.t >= e.from - 10 && v.t < e.from) ? { e, n } : null;
  }
  getDesiredStrollerCount(band) { return this.tour ? this.strollers.length : super.getDesiredStrollerCount(band); }
  initStrollersForCurrentScene() { this.tour = null; super.initStrollersForCurrentScene(); if (this.game) this.gather(true); }
  updateStrollers(dt, band) {
    this.gather(Boolean(this.game.fast || (this.game.ff && !this.game.ff.busy && !this.game.ff.listen)));
    super.updateStrollers(dt, band);
    if (!this.tour) return;
    for (const s of this.strollers) if (!s.path.length) { s.pauseTimer = 9; s.isMoving = false; if (!s.leaving) s.facing = this.tour.x >= s.x ? 1 : -1; }
    if (this.tour.over) { this.strollers = this.strollers.filter((s) => !s.leaving || s.path.length); if (!this.strollers.some((s) => s.leaving)) { this.tour = null; this.strollers.forEach((s) => { s.pauseTimer = 1; }); } }
  }
  gather(now) {
    const a = this.audience();
    if (a && (!this.tour || this.tour.over)) {
      const shown = this.strollers.slice(0, super.getDesiredStrollerCount(getTimeBand(Math.floor(this.game.time)))); const doors = this.scene.portals;
      const spare = [1, 2, 3, 4].map((i) => `./assets/sprites/shopper${i}.webp?v=14`).filter((s) => !shown.some((x) => x.spriteSrc === s));
      while (shown.length < a.e.crowd.length && spare.length) { const d = doors[shown.length % doors.length]; shown.push({ id: `visitor_${shown.length}`, spriteSrc: spare.shift(), x: d.x, y: d.y, facing: 1, path: [], pauseTimer: 9, speed: 62 + shown.length * 4, walkPhase: shown.length, isMoving: false, line: '' }); }
      this.strollers = shown; this.tour = { x: a.n.plan.find((s) => s.meet === a.e.id).to[1] };
      shown.forEach((s, i) => { s.leaving = false; const [x, y] = a.e.crowd[i]; if (now) { s.x = x; s.y = y; s.path = []; } else s.path = this.computeAStar(s.x, s.y, x, y); });
    } else if (!a && this.tour && !this.tour.over) {
      if (now) { this.tour = null; super.initStrollersForCurrentScene(); return; }
      this.tour.over = true; const stay = super.getDesiredStrollerCount(getTimeBand(Math.floor(this.game.time)));
      this.strollers.forEach((s, i) => { if (i < stay) return; s.leaving = true; const d = this.scene.portals[i % this.scene.portals.length]; s.path = this.computeAStar(s.x, s.y, d.x, d.y); });
    }
  }

  earshot(x, y) {
    const r = Math.max(300, this.getActorHeightAtY(y) * 4);
    return Math.hypot(this.hero.x - x, this.hero.y - y) <= r;
  }

  isHotspotVisible(hs) { return !hs.show || hs.show(this.game.village); }

  triggerEntity(ent) {
    if (ent?.kind !== 'portal') { super.triggerEntity(ent); return; }
    if (performance.now() < this.portalCooldownUntil) return;
    this.game.usePortal(ent.payload);
  }

  update(dt) { this.game.frame(dt); super.update(dt); }

  render() {
    super.render();
    const g = this.game; if (!g?.village) return;
    const ctx = this.ctx; const s = this.getTotalScale();
    ctx.save();
    ctx.translate(this.viewW / 2, this.viewH / 2); ctx.scale(s, s); ctx.translate(-this.cam.x, -this.cam.y);
    for (const n of Object.values(g.village.npcs)) {
      const rt = this.npcRuntime[n.id];
      if (rt.sceneId !== this.sceneId) continue;
      const speaking = g.speakerOf(n);
      if (!speaking) continue;
      const hgt = this.getActorHeightAtY(rt.y); const bob = Math.sin(this.animTime * 4) * 1.5;
      const bx = rt.x + hgt * 0.34, by = rt.y - hgt * 1.02 + bob;
      ctx.fillStyle = speaking === 'now' ? '#fff6de' : 'rgba(255,246,222,0.62)';
      ctx.strokeStyle = speaking === 'now' ? '#c98b2b' : 'rgba(201,139,43,0.5)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.roundRect(bx, by - 9, 24, 15, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#3a2a14';
      for (let i = 0; i < 3; i++) { ctx.globalAlpha = speaking === 'now' ? 0.35 + 0.65 * Math.abs(Math.sin(this.animTime * 3 + i * 0.7)) : 0.6; ctx.beginPath(); ctx.arc(bx + 7 + i * 5, by - 1.5, 1.5, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
}
