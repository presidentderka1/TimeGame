import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const load = (f) => JSON.parse(readFileSync(new URL(`../data/monpazier/${f}.json`, import.meta.url)));
const world = load('world'); const scenes = load('scenes');
const nodes = Object.values(scenes).flatMap((s) => Object.entries(s.nodes).map(([id, n]) => ({ scene: s.id, id, n })));
const walk = (o, fn) => { if (o && typeof o === 'object') { fn(o); Object.values(o).forEach((v) => walk(v, fn)); } };

test('every scene link points somewhere', () => {
  for (const { scene, id, n } of nodes) {
    const targets = [n.next, n.openCheck?.next, n.tileChallenge?.next, ...(n.choices || []).map((c) => c.next), ...Object.entries(n).filter(([k]) => k.startsWith('branchBy')).flatMap(([, b]) => Object.values(b))];
    for (const t of targets) if (typeof t === 'string' && /_|\d/.test(t) && !/_(delivery|capo)$/.test(t)) assert.ok(scenes[scene].nodes[t], `${scene}.${id} -> ${t}`);
  }
});
test('no orphan or missing scenes', () => {
  const used = new Set(['concert_saint_dominique']);
  for (const npc of Object.values(world.npcs)) { used.add(npc.sceneKey); npc.scenesByFlag.forEach((r) => used.add(r.sceneId)); }
  assert.deepEqual(Object.keys(scenes).filter((s) => !used.has(s)), []);
  assert.deepEqual([...used].filter((s) => !scenes[s]), []);
});
test('every flag a gate waits for can be set', () => {
  const set = new Set(['courtyard_mingled']); const need = new Set();
  walk([scenes, world], (o) => {
    for (const k of ['setsFlag', 'causalFlag']) if (o[k]) set.add(o[k]);
    (o.setsFlags || []).forEach((x) => set.add(x));
    for (const k of ['requiresFlag', 'requiresNotFlag', 'skipIfFlag']) if (o[k]) need.add(o[k]);
    for (const k of ['unlessFlags', 'watchFlags', 'skipIfAnyFlag', 'requiresNotFlags', 'hideIfFlags']) (o[k] || []).forEach((x) => need.add(x));
  });
  assert.deepEqual([...need].filter((x) => !set.has(x)), []);
});
test('a first loop cannot win: what you need is only learnable after the moment to use it', () => {
  const MARC = 'mem_marc_overheard_lucas'; const LEAK = 675;
  // Both ways to stop Marc need the memory, and both close by 11:15
  const stop = nodes.flatMap(({ scene, n }) => (n.choices || []).filter((c) => ['marc_derailed', 'warned_lucas'].includes(c.setsFlag)).map((c) => ({ scene, c })));
  assert.equal(stop.length, 3);
  stop.forEach(({ c }) => assert.equal(c.requiresMemory, MARC));
  assert.ok(world.npcs.marc.schedule.filter((s) => s.sceneId === 'porte_notre_dame').every((s) => s.end < LEAK));
  assert.ok(world.npcs.lucas.scenesByFlag.find((r) => r.sceneId === 'lucas_warn_leak').beforeMinutes <= LEAK);
  // ...and nothing teaches it before 11:15
  assert.ok(world.eavesdrops.filter((e) => e.addsMemory?.id === MARC).every((e) => e.start >= LEAK));
  const teachers = new Set(nodes.filter(({ n }) => [n.addsMemory, ...(n.addsMemories || [])].some((m) => m?.id === MARC)).map((x) => x.scene));
  assert.deepEqual([...teachers].sort(), ['elodie_stage1_verdict', 'marc_cafe_overheard_boast']);
  // Same for the cheese: known from 11:50, gone by 11:45 (11:50 if you hold Benoît up)
  assert.equal(scenes.nadia_fromagerie.nodes.nf1.choices.find((c) => c.setsFlag === 'bought_cabecou').requiresMemory, 'mem_talia_food_clue');
  assert.ok(world.npcs.talia.scenesByFlag.find((r) => r.sceneId === 'talia_midday_food_clue').afterMinutes >= 710);
});
