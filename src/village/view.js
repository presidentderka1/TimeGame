// Draws the living village with the painted engine: positions come from the simulation, never from the renderer.
import { PaintedMonpazierEngine } from '../painted_world.js';

export class VillageView extends PaintedMonpazierEngine {
  constructor(opts) { super(opts); this.game = opts.game; }

  syncSchedules() { this.refresh(0); }
  syncSchedulesAt() {}
  updateNpcTransit(dt) { this.refresh(dt); }

  refresh(dt) {
    const g = this.game;
    if (!g?.village) return;
    for (const n of Object.values(g.village.npcs)) {
      const rt = this.npcRuntime[n.id];
      const w = g.village.where(n, g.time);
      rt.sceneId = w.scene;
      if (!w.scene) continue;
      let { x, y } = w;
      if (w.seg) [x, y] = this.along(w.seg, w.k);
      if (Math.abs(x - rt.x) > 0.25) rt.facing = x > rt.x ? 1 : -1;
      if (!w.moving) rt.facing = this.faceOf(n) ?? n.facing;
      rt.x = x; rt.y = y; rt.targetX = x; rt.targetY = y;
      rt.localPath = w.moving ? [1] : [];
      rt.phase += dt * (w.moving ? 8.4 * Math.min(3, g.speed) : 1.4);
    }
  }

  faceOf(n) {
    if (!n.enc) return null;
    const e = this.game.village.day.encounters.find((x) => x.id === n.enc);
    const other = e.who.find((id) => id !== n.id);
    return other ? (this.game.village.npcs[other].x >= n.x ? 1 : -1) : null;
  }

  // The simulation knows straight lines and durations; here people walk the real streets in that time.
  along(seg, k) {
    if (!seg.path) {
      const pts = [{ x: seg.a[0], y: seg.a[1] }, ...this.computeAStarInScene(seg.scene, seg.a[0], seg.a[1], seg.b[0], seg.b[1]), { x: seg.b[0], y: seg.b[1] }];
      const len = [0];
      for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
      Object.defineProperty(seg, 'path', { value: { pts, len }, enumerable: false });
    }
    const { pts, len } = seg.path; const want = len.at(-1) * k;
    let i = 1; while (i < len.length - 1 && len[i] < want) i++;
    const u = (want - len[i - 1]) / Math.max(0.001, len[i] - len[i - 1]);
    return [pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u];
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
