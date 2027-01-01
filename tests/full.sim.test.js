// ⚠️ SPOILERS. Full Build v2 without a browser: both days, the level model, and every line's easier twin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Village } from '../src/full/sim.js';
import { THURSDAY, FACTS, invited } from '../src/full/thursday.js';
import { talk, hint, epilogue } from '../src/full/talk.js';
import * as tue from '../src/full/tuesday.js';
import { LINES, SAYS } from '../src/full/simple.js';
import { WAYS } from '../src/full/ways.js';
import { NOTES } from '../src/full/notes.js';
import { FACTS_EN, UI, cardEn } from '../src/full/ui.js';
import { evidence, band, judgeTyped } from '../src/full/level.js';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const world = read('../data/monpazier/world.json'); const pro = read('../data/prologue/world.json');
Object.assign(world.scenes, pro.scenes); Object.assign(world.npcs, pro.npcs);
const h = (a, b = 0) => a * 60 + b; const all = { has: () => true }, none = { has: () => false };
const T = { day: THURSDAY, talk }, P = { day: tue.TUESDAY, talk: tue.talk };
function play({ day, talk: say }, plan, until, x = {}) {
  const v = new Village(world, day, []);
  for (const [t, who, topics, know = all] of plan) {
    v.run(t); if (who === 'take') { v.act({ a: 'take', item: topics }); continue; }
    v.act({ a: 'open', npc: who }); let cost = 0;
    for (const id of topics) { const c = say(v, know, who, x).topics.find((y) => y.id === id) || { id, cost: 1, loose: !/^(shop|tourte)_/.test(id) }; assert.ok(!c.loose, `${id} not offered by ${who} at ${t}`); v.act({ a: 'topic', npc: who, id }); if (c.fx && c.fx !== id) v.act({ a: 'topic', npc: who, id: c.fx }); cost += c.until ? c.until - v.t : c.cost; }
    v.act({ a: 'close', npc: who, cost });
  }
  return v.run(until);
}
const WIN = [[h(9, 45), 'elodie', ['met_elodie']], [h(9, 52), 'claire', ['buy_tourte', 'tourte_entiere']], [h(10, 8), 'benoit', ['remind_benoit']], [h(10, 46), 'marc', ['rugby']], [h(10, 58), 'take', 'capo'], [h(11, 2), 'julien', ['give_capo']], [h(11, 30), 'nadia', ['tell_nadia']], [h(11, 40), 'take', 'colis'], [h(11, 52), 'elodie', ['parcel_elodie']]];
const done = { checks: { sy1: true, sy2: true, ca1: true, ca2: true } };

test('prologue: the room is lost if nobody acts, and can be saved with what you learned', () => {
  const lost = new Village(world, tue.TUESDAY).run(h(12, 30)); assert.equal(lost.enc.p_phone.state, 'done'); assert.ok(lost.f.room_lost); for (const e of ['p_keys', 'p_lesson']) assert.equal(lost.enc[e].state, 'done', e);
  const chat = play(P, [[h(10, 30), 'camille', ['chat'], none]], h(12, 30), done); assert.ok(chat.f.room_lost, 'chatting does not stop the phone');
  const back = Village.replay(world, tue.TUESDAY, chat.log, h(11)); assert.ok(tue.talk(back, all, 'camille', done).topics.some((x) => x.id === 'send_code'));
  const saved = play(P, [[h(11), 'camille', ['send_code', 'saved']]], h(20), done); assert.ok(saved.f.room_saved); assert.equal(saved.enc.p_phone, undefined); assert.equal(saved.enc.p_soir.state, 'done');
  assert.ok(!tue.talk(new Village(world, tue.TUESDAY).run(h(11)), none, 'camille', done).topics.some((x) => x.id === 'send_code'), 'not before you know it');
});
test('Thursday still goes wrong alone, and right when planned; a gift reaches the table', () => {
  const a = new Village(world, THURSDAY).run(h(22)); assert.ok(!a.f.party_on && a.f.leak);
  const w = play(T, [...WIN, [h(21, 12), 'claire', ['cl_cadeau']], [h(21, 40), 'elodie', ['b1_voir', 'b2_ecoute', 'b3_cafe']]], h(22)); assert.ok(w.f.party_on && invited(w) && w.f.couple && w.f.cadeau_donne && w.f.date);
  assert.ok(play(T, [[h(11, 50), 'sabine', ['sa_adapt']]], h(12)).f.adapter);
});
test('every French line has an English meaning and, when it is hard, an easier version', () => {
  const missing = new Set(); const need = (raw, who) => { if (!raw || String(world.npcs[who]?.lang || 'fr').startsWith('en')) return; if (!LINES[raw]?.[1]) missing.add(`${who}: ${raw}`); };
  const scan = (D, plans, from, to, xs) => { for (const plan of plans) for (let t = from; t < to; t += 15) { const v = play(D, plan.filter((p) => p[0] < t), t, done); for (const id of Object.keys(v.npcs)) for (const k of [all, none]) for (const x of xs) { const d = D.talk(v, k, id, x); need(d.open, id); d.topics.forEach((y) => { need(y.reply, id); (y.more || []).forEach((z) => need(z.reply, id)); assert.ok(y.say, y.id); }); } for (const [id, e] of Object.entries(v.enc)) e.lines.forEach((l) => need(l.text, l.who)); v.events.filter((e) => e.kind === 'say').forEach((e) => need(e.text, e.who)); assert.ok((D === T ? hint : tue.hint)(v, all)); } };
  scan(T, [[], WIN, [[h(9, 46), 'elodie', ['rude_elodie']], [h(12, 40), 'claire', ['claire_marc']]]], h(9, 40), h(22), [{}]);
  scan(P, [[], [[h(10, 30), 'camille', ['chat'], none]], [[h(11), 'camille', ['send_code', 'saved']]]], h(9, 30), h(21), [{}, done, { checks: { sy1: false, ca1: false } }, { checks: { sy1: true, ca1: true } }]);
  assert.deepEqual([...missing], []);
});
test('easier lines stay easy: no longer than the original, and no half-finished markup', () => {
  for (const [raw, [easy, en]] of Object.entries(LINES)) { assert.ok(en, raw); if (easy) assert.ok(easy.split(/\s+/).length <= raw.split(/\s+/).length + 6, `${raw} -> ${easy}`); for (const s of [easy, en]) assert.equal((s.match(/[<{]/g) || []).length, (s.match(/[>}]/g) || []).length, s); }
});
test('ways, notes, facts and both interface languages are complete', () => {
  const src = ['tuesday', 'talk'].map((f) => readFileSync(new URL(`../src/full/${f}.js`, import.meta.url), 'utf8')).join('\n');
  for (const [id, w] of Object.entries(WAYS)) { assert.ok(src.includes(`id: '${id}'`), id); assert.ok(w[0] && w[1]?.length === 2 && w[3], id); }
  const ids = [...THURSDAY.encounters, ...tue.TUESDAY.encounters].map((e) => e.id); for (const id of Object.keys(NOTES)) assert.ok(ids.includes(id) && NOTES[id].no.length === 2, id);
  for (const id of Object.keys(FACTS)) assert.ok(FACTS_EN[id], id); assert.deepEqual(Object.keys(UI.en).sort(), Object.keys(UI.fr).sort());
  for (const v of [new Village(world, THURSDAY).run(h(22)), play(T, WIN, h(22))]) epilogue(v).forEach(([, l]) => assert.ok(cardEn(l), l)); assert.ok(Object.keys(SAYS).length > 80);
});
test('the level follows the player, and settles', () => {
  const k = { lv: 1.8, lvN: 0 }; for (const d of [1.2, 2.1, 1.9, 2.9]) evidence(k, d, 1, 0.4); assert.equal(band(k), 3);
  const w = { lv: 1.8, lvN: 0 }; for (const d of [1.2, 1.1, 1.9, 1.3]) evidence(w, d, 0, 0.4); assert.equal(band(w), 1);
  w.pin = 2; assert.equal(band(w), 2);
  assert.ok(judgeTyped("J'ai envie de voir le marché et de parler avec les gens du village") > 0.7); assert.ok(judgeTyped('I want to see the market') < 0.3); assert.equal(judgeTyped('???'), 0);
});
