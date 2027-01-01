// The village clockwork. Pure and deterministic: no DOM, no randomness, no wall clock.
//
// Everyone follows an agenda (rails). Scenes between villagers ("encounters") are not timers: they happen only when
// the people involved are really standing in the same place, free, at the right time. Hold somebody up and the
// encounter slips, changes or never happens, and whatever depended on it changes too.
//
// The player's actions are a log. The day at any minute = replay(log up to that minute), which is all rewinding is.

export const TICK = 0.1;            // game minutes
export const START = 9 * 60 + 40;
export const END = 23 * 60 + 30;
const PX_PER_MIN = 430;             // villagers' walking pace

export const r1 = (x) => Math.round(x * 10) / 10;

export class Village {
  constructor(world, day, log = []) {
    this.world = world;
    this.day = day;
    this.log = log;
    this.reset();
  }

  reset() {
    this.t = START;
    this.f = {};                    // facts about this version of the day
    this.items = { ...this.day.items };
    this.enc = {};                  // id -> { state: 'on'|'done'|'cut', t0, line }
    this.events = [];               // what happened, in order: { t, kind, id, ... }
    this.npcs = {};
    this._cursor = 0;
    for (const [id, steps] of Object.entries(this.day.agendas)) {
      const n = { id, plan: [...steps], i: 0, scene: null, x: 0, y: 0, facing: 1, mv: null, enc: null, busyUntil: 0, held: false, say: null, act: '' };
      this.npcs[id] = n;
      // Start the day wherever the agenda already has them
      let k = 0;
      while (k + 1 < n.plan.length && n.plan[k + 1].at <= START) k++;
      n.i = k;
      this.place(n, n.plan[k]);
    }
  }

  // ---------- Geography ----------
  place(n, step) {
    n.mv = null;
    n.act = step.act || '';
    if (step.off) { n.scene = null; n.door = step.off; return; }
    [n.scene, n.x, n.y] = step.to;
    n.facing = step.to[3] || 1;
  }

  route(from, to) {
    const scenes = this.world.scenes;
    const best = { [from]: 0 }; const prev = {}; const q = [from];
    while (q.length) {
      q.sort((a, b) => best[a] - best[b]);
      const at = q.shift();
      if (at === to) break;
      for (const p of scenes[at].portals) {
        const cost = best[at] + (p.travelMinutes || 1) + 1;
        if (best[p.targetScene] === undefined || cost < best[p.targetScene]) { best[p.targetScene] = cost; prev[p.targetScene] = p; q.push(p.targetScene); }
      }
    }
    const hops = [];
    let at = to;
    while (at !== from) {
      const p = prev[at];
      if (!p) return null;
      hops.unshift(p);
      at = Object.keys(scenes).find((s) => scenes[s].portals.includes(p));
    }
    return hops;
  }

  walkMinutes(scene, a, b, slow = 1) {
    return Math.max(0.1, (Math.hypot(a[0] - b[0], a[1] - b[1]) * 1.12 * slow) / (PX_PER_MIN * (this.world.scenes[scene].moveSpeedMultiplier || 1)));
  }

  send(n, step) {
    const goal = step.off || step.to;
    const from = n.scene || n.door[0];
    if (!n.scene) { n.scene = n.door[0]; n.x = n.door[1]; n.y = n.door[2]; }
    const hops = this.route(from, goal[0]) || [];
    const segs = []; let t = this.t; let pos = [n.x, n.y]; let sc = from;
    for (const p of hops) {
      const d = this.walkMinutes(sc, pos, [p.x, p.y], step.slow);
      segs.push({ scene: sc, a: pos, b: [p.x, p.y], t0: t, t1: t + d });
      t += d + (p.travelMinutes || 1) * 0.5;
      pos = [p.spawnX, p.spawnY]; sc = p.targetScene;
    }
    const d = this.walkMinutes(sc, pos, [goal[1], goal[2]], step.slow);
    segs.push({ scene: sc, a: pos, b: [goal[1], goal[2]], t0: t, t1: t + d });
    n.mv = { segs, step };
    n.act = step.walk || 'En chemin';
  }

  // Where somebody is right now (x, y only meaningful when scene is set)
  where(n, t = this.t) {
    if (!n.mv) return { scene: n.scene, x: n.x, y: n.y, moving: false, facing: n.facing };
    for (const s of n.mv.segs) {
      if (t < s.t0) return { scene: null, moving: true };
      if (t <= s.t1) {
        const k = (t - s.t0) / Math.max(0.0001, s.t1 - s.t0);
        return { scene: s.scene, x: s.a[0] + (s.b[0] - s.a[0]) * k, y: s.a[1] + (s.b[1] - s.a[1]) * k, k, seg: s, moving: true, facing: s.b[0] >= s.a[0] ? 1 : -1 };
      }
    }
    const last = n.mv.segs.at(-1);
    return { scene: last.scene, x: last.b[0], y: last.b[1], moving: false, facing: n.facing };
  }

  at(id, scene) { const n = this.npcs[id]; return !n.mv && n.scene === scene; }
  free(id) { const n = this.npcs[id]; return !n.mv && !n.enc && !n.held && n.busyUntil <= this.t; }

  // ---------- Time ----------
  run(until) { while (this.t < until - 1e-6) this.tick(); return this; }

  tick() {
    while (this._cursor < this.log.length && this.log[this._cursor].t <= this.t + 1e-6) this.apply(this.log[this._cursor++]);
    for (const [at, fn] of this.day.clock || []) if (r1(this.t) === at) fn(this);
    for (const n of Object.values(this.npcs)) this.moveAlong(n);
    for (const e of this.day.encounters) this.tryStart(e);
    for (const e of this.day.encounters) if (this.enc[e.id]?.state === 'on') this.progress(e);
    this.t = r1(this.t + TICK);
  }

  moveAlong(n) {
    if (n.say && n.say.t1 <= this.t) n.say = null;
    if (n.enc || n.held || n.busyUntil > this.t) return;
    if (n.mv) {
      if (this.t < n.mv.segs.at(-1).t1) return;
      const step = n.mv.step;
      this.place(n, step);
      step.on?.(this, n);
      return;
    }
    if (n.paused) { const s = n.paused; n.paused = null; this.send(n, s); return; }
    const cur = n.plan[n.i];
    // Waiting for someone: patient until `until`, then gives up, out loud
    if (cur.meet && !this.enc[cur.meet] && n.gave !== cur) {
      if (this.t < cur.until) return;
      n.gave = cur;
      cur.onMiss?.(this, n);
      if (cur.miss && (!cur.missIf || cur.missIf(this))) { this.mutter(n.id, cur.miss, cur.missLearn); return; }
    }
    let j = n.i + 1;
    while (j < n.plan.length && ((n.plan[j].if && !n.plan[j].if(this)) || (n.plan[j].skipAfter && this.t > n.plan[j].skipAfter))) {
      if (n.plan[j].at > this.t) return; // not decided yet
      j++;
    }
    const next = n.plan[j];
    if (!next || next.at > this.t || n.say) return;
    n.i = j;
    this.send(n, next);
  }

  // ---------- Encounters ----------
  tryStart(e) {
    if (this.enc[e.id] || this.t < e.from || this.t > e.to) return;
    for (const id of e.who) { const n = this.npcs[id]; if (n.mv || n.scene !== e.scene || n.enc || n.held || n.busyUntil > this.t) return; }
    if (e.if && !e.if(this)) return;
    this.enc[e.id] = { state: 'on', t0: this.t, line: -1, lines: typeof e.lines === 'function' ? e.lines(this) : e.lines };
    for (const id of e.who) { this.npcs[id].enc = e.id; this.npcs[id].say = null; }
    this.events.push({ t: this.t, kind: 'start', id: e.id, scene: e.scene });
  }

  progress(e) {
    const s = this.enc[e.id];
    const k = Math.floor((this.t - s.t0) / 1 + 1e-6);
    while (s.line < Math.min(k, s.lines.length - 1)) {
      s.line++;
      const line = s.lines[s.line];
      line.fx?.(this);
      this.events.push({ t: this.t, kind: 'line', id: e.id, n: s.line, scene: e.scene });
    }
    if (this.t - s.t0 >= Math.max(s.lines.length, e.lasts || 0) - 1e-6) {
      s.state = 'done';
      for (const id of e.who) this.npcs[id].enc = null;
      e.after?.(this);
      this.events.push({ t: this.t, kind: 'end', id: e.id, scene: e.scene });
    }
  }

  cut(encId, by) {
    const e = this.day.encounters.find((x) => x.id === encId); const s = this.enc[encId];
    if (!e || s?.state !== 'on') return;
    s.state = 'cut';
    for (const id of e.who) this.npcs[id].enc = null;
    e.cut?.(this, s.line);
    this.events.push({ t: this.t, kind: 'cut', id: encId, scene: e.scene, by });
  }

  mutter(id, text, learn = null) {
    const n = this.npcs[id];
    n.say = { text, learn, t0: this.t, t1: this.t + 1 };
    this.events.push({ t: this.t, kind: 'say', who: id, text, learn, scene: n.scene });
  }

  // ---------- The player ----------
  act(entry) { const e = { ...entry, t: this.t }; this.log.push(e); this._cursor = this.log.length; this.apply(e); return e; }

  apply(a) {
    const n = a.npc ? this.npcs[a.npc] : null;
    if (a.a === 'open') {
      if (n.enc) this.cut(n.enc, a.npc);
      if (n.mv) { const p = this.where(n); n.paused = n.mv.step; n.mv = null; if (p.scene) { n.scene = p.scene; n.x = p.x; n.y = p.y; } }
      n.held = true; n.say = null;
    } else if (a.a === 'close') {
      n.held = false; n.busyUntil = Math.max(n.busyUntil, this.t + (a.cost || 0));
    } else if (a.a === 'topic') {
      this.day.effects[a.id]?.(this, a);
    } else if (a.a === 'take') {
      this.items[a.item] = 'player'; this.day.taken?.(this, a.item);
    }
  }

  // Give somebody something new to do, right after what they are doing now
  redirect(id, steps) {
    const n = this.npcs[id];
    n.paused = null;
    n.plan.splice(n.i + 1, 0, ...steps.map((s) => ({ at: this.t, ...s })));
  }

  static replay(world, day, log, until) {
    return new Village(world, day, log.filter((a) => a.t < until - 1e-6)).run(until);
  }
}
