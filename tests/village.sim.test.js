// ⚠️ SPOILERS. Runs Thursday without a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Village, START } from '../src/village/sim.js';
import { THURSDAY, FACTS, invited, encoreOk } from '../src/village/thursday.js';
import { talk, hint, epilogue } from '../src/village/talk.js';

const world = JSON.parse(readFileSync(new URL('../data/monpazier/world.json', import.meta.url)));
const h = (a, b = 0) => a * 60 + b;
const all = { has: () => true }; const none = { has: () => false };
// plan: [minute, npc | take, [topics], cost]
function play(plan, until = h(21, 40)) {
  const v = new Village(world, THURSDAY, []);
  for (const [t, who, topics] of plan) {
    v.run(t);
    if (who === 'take') { v.act({ a: 'take', item: topics }); continue; }
    v.act({ a: 'open', npc: who }); let cost = 0;
    for (const id of topics) {
      const x = talk(v, all, who).topics.find((y) => y.id === id);
      assert.ok(x, `${id} not offered by ${who} at ${t}`);
      v.act({ a: 'topic', npc: who, id }); if (x.fx && x.fx !== id) v.act({ a: 'topic', npc: who, id: x.fx }); cost += x.cost;
    }
    v.act({ a: 'close', npc: who, cost });
  }
  return v.run(until);
}
const PERFECT = [
  [h(9, 45), 'elodie', ['met_elodie']],
  [h(10, 8), 'benoit', ['remind_benoit']],
  [h(10, 46), 'marc', ['rugby']],
  [h(10, 58), 'take', 'capo'],
  [h(11, 2), 'julien', ['give_capo']],
  [h(11, 30), 'nadia', ['tell_nadia']],
  [h(11, 40), 'take', 'colis'],
  [h(11, 52), 'elodie', ['parcel_elodie']]
];

test('left alone, the day goes quietly wrong, the same way every time', () => {
  const a = new Village(world, THURSDAY).run(h(22)); const b = new Village(world, THURSDAY).run(h(22));
  assert.deepEqual(a.events.map((e) => [e.t, e.kind, e.id]), b.events.map((e) => [e.t, e.kind, e.id]));
  assert.equal(a.f.encore, false); assert.ok(a.f.leak); assert.ok(!a.f.party_on); assert.equal(a.items.capo, 'sabine');
  for (const id of ['e_marche', 'e_projet', 'e_promesse', 'e_rien', 'e_tel_julien', 'e_recette', 'e_fuite', 'e_tel_marc', 'e_trouvaille', 'e_fromage', 'e_chevre', 'e_capo_cafe', 'e_commeres', 'e_dejeuner', 'e_librairie', 'e_rugby', 'e_essais', 'e_photo', 'e_message', 'e_adieu', 'e_decision']) assert.equal(a.enc[id]?.state, 'done', id);
  for (const id of ['e_sante', 'e_banc', 'e_fourgon']) assert.equal(a.enc[id], undefined, id);
});
test('a well-planned day puts everything right', () => {
  const v = play(PERFECT);
  assert.equal(v.f.van_help, 'benoit'); assert.ok(!v.f.leak); assert.ok(v.f.encore); assert.ok(v.f.couple); assert.ok(v.f.party_on); assert.ok(invited(v));
  assert.equal(v.where(v.npcs.elodie).scene, 'soiree_maison'); assert.equal(v.enc.e_sante.state, 'done');
});
test('the courtyard conversation can be won, and lost', () => {
  const good = play([...PERFECT, [h(21, 40), 'elodie', ['b1_voir', 'b2_ecoute', 'b3_cafe']]], h(22)); assert.ok(good.f.date);
  const bad = play([...PERFECT, [h(21, 40), 'elodie', ['b1_non', 'b2_sais']]], h(22)); assert.ok(!bad.f.date); assert.equal(talk(bad, all, 'elodie').topics.length, 0);
});
test('other ways through: invite Marc, warn Lucas, hold Mathilde, help Henri yourself', () => {
  const inv = play([[h(12, 40), 'claire', ['claire_marc']]]); assert.ok(inv.f.marc_friend);
  assert.ok(!play([[h(10, 30), 'lucas', ['warn_lucas']]]).f.leak);
  const m = play([[h(11, 3), 'mathilde', ['ma_recette']]]); assert.equal(m.f.van_help, 'benoit', 'Benoît is free to go');
  const late = play([[h(11, 26) + 0.0, 'mathilde', ['ma_banc']]], h(12)); assert.ok(['julien', 'sabine'].includes(late.items.capo));
  assert.equal(play([[h(11, 17), 'henri', ['help_henri']]]).f.van_help, 'player');
  assert.equal(play([[h(11, 45), 'sabine', ['sabine_gives']], [h(12, 20), 'julien', ['give_capo']]]).items.capo, 'julien');
  assert.equal(play([[h(11, 50), 'julien', ['tell_julien_sabine']]]).items.capo, 'julien');
});
test('cutting a scene stops what depended on it', () => {
  const v = play([[h(11, 10), 'mathilde', []]]);
  assert.equal(v.enc.e_recette.state, 'cut'); assert.equal(v.f.van_help, 'benoit');
});
test('rewinding is exact: replaying the log gives the same village', () => {
  const v = play(PERFECT, h(15)); const r = Village.replay(world, THURSDAY, v.log, h(15));
  const snap = (x) => JSON.stringify([x.t, x.f, x.items, Object.values(x.npcs).map((n) => [n.id, x.where(n).scene, Math.round(x.where(n).x || 0), n.act])]);
  assert.equal(snap(r), snap(v));
});
test('a first loop cannot stop the leak: nothing that prevents it can be known in time', () => {
  const fresh = new Set(); // everything teachable before 11:09
  for (const e of THURSDAY.encounters) if (e.from < h(11, 9) && typeof e.lines !== 'function') e.lines.forEach((l) => l.learn && fresh.add(l.learn));
  const k = { has: (id) => fresh.has(id) };
  for (let t = START; t < h(11, 9); t += 5) { const v = new Village(world, THURSDAY).run(t); for (const id of ['marc', 'lucas', 'claire']) for (const x of talk(v, k, id).topics) assert.ok(!['rugby', 'warn_lucas', 'claire_marc'].includes(x.id)); }
});
test('everyone always has something to say, and every fact exists', () => {
  const ids = []; const look = (o) => { if (o?.learn && typeof o.learn === 'string') ids.push(o.learn); };
  for (const plan of [[], PERFECT]) for (let t = START; t < h(22); t += 15) {
    const v = play(plan.filter((p) => p[0] < t), t);
    for (const id of Object.keys(v.npcs)) for (const k of [all, none]) { const x = talk(v, k, id); assert.ok(x.open.length > 5); look(x); x.topics.forEach((y) => { look(y); assert.ok(y.say && y.reply, y.id); if (y.fx) assert.ok(THURSDAY.effects[y.fx], y.fx); }); }
    Object.values(v.enc).forEach((e) => e.lines.forEach(look)); assert.ok(hint(v, all).length); assert.equal(epilogue(v).length, 6);
  }
  ids.forEach((i) => assert.ok(FACTS[i], i));
});
