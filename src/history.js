// Day history: an ordered record of what the player actually did, so the Watch can rebuild any moment
// of Thursday by replaying it (player actions + clockwork rails) instead of patching old snapshots.
//
// entry = { id, t, src, at, f:{flag:true|null}, c:{scene:true|null}, h:{eavesdrop:true}, add:[item], rem:[itemId], d:{npcId:minutes} }
// Rail effects (Marc overhears, Benoît buys...) are never stored: they are re-evaluated on every replay.

let actionSource = null;
let seq = 0;

export const DELAY_ABSORBED_AT = 1140; // 19:00 — everybody has caught up with their day before the concert

// Flags that record a mistake or a closed door. Re-living that moment without repeating it erases them.
const MISTAKE_FLAGS = ['tipped_off_marc', 'talia_unimpressed', 'elodie_first_awkward', 'elodie_evening_left', 'elodie_courtyard_left'];

export function setActionSource(src) { actionSource = src || null; }

export function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

export function getNpcDelay(day, npcId, clockMinutes = day?.clockMinutes ?? 0) {
  if (clockMinutes >= DELAY_ABSORBED_AT) return 0;
  return day?.npcDelays?.[npcId] || 0;
}

function summarize(day) {
  const on = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v).map(([k]) => [k, true]));
  return {
    f: on(day.dayFlags), c: on(day.completedScenes), h: on(day.heardEavesdrops),
    i: (day.inventory || []).map((x) => x.id), d: { ...(day.npcDelays || {}) }
  };
}

export function syncKnown(day) { day.known = summarize(day); }

function diffBools(prev, next) {
  const out = {};
  for (const k of Object.keys(next)) if (!prev[k]) out[k] = true;
  for (const k of Object.keys(prev)) if (!next[k]) out[k] = null;
  return out;
}

// Store whatever changed since the last call as one timestamped action.
export function recordAction(day, atMinutes = null) {
  if (!day || !Array.isArray(day.history)) return null;
  const prev = day.known || summarize({});
  const next = summarize(day);
  const f = diffBools(prev.f, next.f);
  const c = diffBools(prev.c, next.c);
  const h = diffBools(prev.h, next.h);
  const add = (day.inventory || []).filter((x) => !prev.i.includes(x.id));
  const rem = prev.i.filter((id) => !next.i.includes(id));
  const d = {};
  for (const [k, v] of Object.entries(next.d)) if (v !== (prev.d[k] || 0)) d[k] = v - (prev.d[k] || 0);
  day.known = next;
  if (![f, c, h, d].some((o) => Object.keys(o).length) && !add.length && !rem.length) return null;
  const entry = {
    id: `h${Date.now().toString(36)}_${(seq++).toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    t: Math.round(atMinutes ?? day.clockMinutes), src: actionSource, at: day.sceneId || null,
    f, c, h, add: clone(add), rem, d
  };
  day.history.push(entry);
  return entry;
}

function applyEntry(day, e) {
  const put = (target, patch) => Object.entries(patch || {}).forEach(([k, v]) => { if (v) target[k] = true; else delete target[k]; });
  put(day.dayFlags, e.f);
  put(day.completedScenes, e.c);
  put(day.heardEavesdrops, e.h);
  for (const it of e.add || []) if (!day.inventory.some((x) => x.id === it.id)) day.inventory.push(clone(it));
  if (e.rem?.length) day.inventory = day.inventory.filter((x) => !e.rem.includes(x.id));
  for (const [k, v] of Object.entries(e.d || {})) day.npcDelays[k] = Math.max(0, (day.npcDelays[k] || 0) + v);
}

// ---------- Clockwork rails ----------
export function railDueAt(day, ev) {
  return ev.triggerMinutes + (ev.delayedByNpc ? getNpcDelay(day, ev.delayedByNpc, ev.triggerMinutes) : 0);
}

export function applyRailEffect(day, ev) {
  const se = ev.silentEffect;
  if (!se?.setsFlag) return false;
  if ((se.unlessFlags || []).some((fl) => day.dayFlags[fl])) return false;
  if (se.unlessItem && day.inventory.some((i) => i.id === se.unlessItem)) return false;
  const late = se.unlessNpcDelayed;
  if (late && getNpcDelay(day, late.npcId, ev.triggerMinutes) >= late.minutes) return false;
  day.dayFlags[se.setsFlag] = true;
  return true;
}

function runRails(day, events, untilMin) {
  for (const ev of events) {
    if (day.triggeredEvents.includes(ev.id) || railDueAt(day, ev) > untilMin) continue;
    if (ev.requiresFlag && !day.dayFlags[ev.requiresFlag]) continue;
    day.triggeredEvents.push(ev.id);
    applyRailEffect(day, ev);
  }
}

// ---------- Replay ----------
export function replayDay(freshDay, entries, events, untilMin) {
  const day = clone(freshDay);
  const ordered = entries.map((e, i) => ({ e, i })).sort((a, b) => a.e.t - b.e.t || a.i - b.i).map((x) => x.e);
  const rails = [...(events || [])].sort((a, b) => a.triggerMinutes - b.triggerMinutes);
  for (const e of ordered) { runRails(day, rails, e.t); applyEntry(day, e); }
  runRails(day, rails, untilMin);
  // Two timelines can both have handled the same object
  const f = day.dayFlags;
  const gone = [];
  if (f.returned_julien_capo) gone.push('capo_julien');
  if (f.courtyard_served_apero) gone.push('plateau_cabecou', 'tourte_seigle');
  day.inventory = day.inventory.filter((x) => !gone.includes(x.id));
  day.history = clone(ordered);
  day.clockMinutes = untilMin;
  syncKnown(day);
  return day;
}

const ids = (list) => new Set((list || []).map((e) => e.id));

// Actions from another version of the day that still stand once combined with the current one.
export function survivingActions(currentDay, otherDay) {
  const mine = ids(currentDay.history);
  const theirs = ids(otherDay.history);
  const now = currentDay.clockMinutes;
  const replayed = new Set();
  for (const e of currentDay.history) {
    if (!theirs.has(e.id) && e.src && e.c?.[e.src]) replayed.add(e.src);
  }
  return otherDay.history.filter((e) => {
    if (mine.has(e.id)) return false;
    if (e.src && replayed.has(e.src)) return false;                                  // had that conversation again
    if (e.t < now && MISTAKE_FLAGS.some((fl) => e.f?.[fl])) return false;             // lived through it without the mistake
    return true;
  });
}

// ---------- Saves made before v9.3 ----------
const CONCERT_FLAGS = ['concert_attended', 'saw_julien_encore']; // only visible in old saves once it ended at 20:45
export function ensureHistory(day, bookmarks, railFlags, startMin) {
  const days = [...(bookmarks || []).map((b) => b.snapshot), day].filter(Boolean);
  const old = days.filter((d) => !Array.isArray(d.history));
  if (!old.length) return;
  const firstSeen = new Map();
  const atoms = (d) => {
    const s = summarize(d);
    return [
      ...Object.keys(s.f).filter((k) => !railFlags.includes(k)).map((k) => ['f', k]),
      ...Object.keys(s.c).map((k) => ['c', k]), ...Object.keys(s.h).map((k) => ['h', k]),
      ...(d.inventory || []).map((it) => ['i', it.id, it]), ...Object.entries(s.d).map(([k, v]) => ['d', k, v])
    ];
  };
  [...old].sort((a, b) => a.clockMinutes - b.clockMinutes).forEach((d) => atoms(d).forEach(([k, key]) => {
    if (!firstSeen.has(k + key)) firstSeen.set(k + key, d.clockMinutes);
  }));
  old.forEach((d) => {
    d.history = atoms(d).map(([k, key, val]) => ({
      id: `old_${k}_${key}`, t: Math.max(startMin, Math.min(d.clockMinutes, firstSeen.get(k + key), CONCERT_FLAGS.includes(key) ? 1170 : Infinity)), src: k === 'c' ? key : null, at: null,
      f: k === 'f' ? { [key]: true } : {}, c: k === 'c' ? { [key]: true } : {}, h: k === 'h' ? { [key]: true } : {},
      add: k === 'i' ? [clone(val)] : [], rem: [], d: k === 'd' ? { [key]: val } : {}
    }));
    syncKnown(d);
  });
}
