// ⚠️ SPOILERS. Full Build v2 without a browser: both days, the level model, and every line's easier twin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Village } from '../src/full/sim.js';
import { THURSDAY, FACTS, MISTAKES, invited, diagnose, allThere } from '../src/full/thursday.js';
import { PRODUCTS, PAIRING, inStock, purse, perfect } from '../src/full/shops.js';
import { talk, hint, epilogue, MISSED } from '../src/full/talk.js';
import * as tue from '../src/full/tuesday.js';
import { ALL_TIPS, DRINKS, ORDER, tip } from '../src/full/cafe.js';
import { SEATS, neighbours } from '../src/full/concert.js';
import { MISSIONS, missions } from '../src/full/missions.js';
import { smallReply } from '../src/full/chat.js';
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
    for (const id of topics) { const c = say(v, know, who, x).topics.find((y) => y.id === id) || { id, cost: 1, loose: !/^(at_cafe|(buy|shop|tip|verres|courses|disc)_)/.test(id) }; if (id.startsWith("buy_")) assert.ok(inStock(v, id.slice(4)), `${id} sold out at ${t}`); assert.ok(!c.loose, `${id} not offered by ${who} at ${t}`); v.act({ a: 'topic', npc: who, id }); if (c.fx && c.fx !== id) v.act({ a: 'topic', npc: who, id: c.fx }); cost += c.until ? c.until - v.t : c.cost; }
    v.act({ a: 'close', npc: who, cost });
  }
  return v.run(until);
}
const WIN = [[h(9, 45), 'elodie', ['met_elodie']], [h(9, 52), 'claire', ['buy_seigle']], [h(10, 2), 'nadia', ['buy_sec', 'buy_noix']], [h(10, 8), 'benoit', ['remind_benoit']], [h(10, 46), 'marc', ['rugby']], [h(10, 58), 'take', 'capo'], [h(11, 2), 'julien', ['give_capo']], [h(11, 30), 'nadia', ['tell_nadia']], [h(11, 40), 'take', 'colis'], [h(11, 52), 'elodie', ['parcel_elodie']], [h(12, 30), 'talia', ['ta_tip', 'tip_fournil', 'tip_15']]];
const GIFT = [h(21, 14), 'claire', ['cl_cadeau']];
const VOUCH = [h(20, 56), 'talia', ['ta_party']];
const done = { checks: { sy1: true, sy2: true, ca1: true, ca2: true } };

test('prologue: the room is lost if nobody acts, and can be saved with what you learned', () => {
  const walkIn = (t) => [{ a: 'topic', npc: 'camille', id: 'at_cafe', t }]; const lost = new Village(world, tue.TUESDAY, walkIn(h(9, 50))).run(h(12, 30)); assert.equal(lost.enc.p_keys.t0, h(9, 31)); assert.ok(lost.enc.p_lesson.t0 - h(9, 50) < 0.2, 'they start as you walk in'); assert.equal(new Village(world, tue.TUESDAY).run(h(11)).enc.p_lesson, undefined);
  for (const t of [h(9, 35), h(11, 30)]) { const v = new Village(world, tue.TUESDAY, walkIn(t)).run(h(12, 30)); assert.equal(v.enc.p_lesson.state, 'done'); assert.ok(v.f.room_lost); }
  assert.equal(lost.enc.p_phone.state, 'done'); assert.ok(lost.f.room_lost); for (const e of ['p_keys', 'p_lesson']) assert.equal(lost.enc[e].state, 'done', e);
  const chat = play(P, [[h(10, 30), 'camille', ['chat'], none]], h(12, 30), done); assert.ok(chat.f.room_lost, 'chatting does not stop the phone');
  const back = Village.replay(world, tue.TUESDAY, chat.log, h(11)); assert.ok(tue.talk(back, all, 'camille', done).topics.some((x) => x.id === 'send_code'));
  const saved = play(P, [[h(11), 'camille', ['send_code', 'saved']]], h(20), done); assert.ok(saved.f.room_saved); assert.equal(saved.enc.p_phone, undefined); assert.equal(saved.enc.p_soir.state, 'done');
  assert.ok(!tue.talk(new Village(world, tue.TUESDAY).run(h(11)), none, 'camille', done).topics.some((x) => x.id === 'send_code'), 'not before you know it');
});
test('Thursday still goes wrong alone, and right when planned; a gift reaches the table', () => {
  const a = new Village(world, THURSDAY).run(h(22)); assert.ok(!a.f.party_on && a.f.leak);
  const w = play(T, [...WIN, VOUCH, GIFT, [h(21, 40), 'elodie', ['b1_voir', 'b2_ecoute', 'bp_gp', 'b3_cafe']]], h(22)); assert.ok(w.f.party_on && invited(w) && w.f.couple && w.f.cadeau_donne && w.f.date);
  assert.ok(play(T, [[h(11, 50), 'sabine', ['sa_adapt']]], h(12)).f.adapter);
});
test('every French line has an English meaning and, when it is hard, an easier version', () => {
  const missing = new Set(); const need = (raw, who) => { if (!raw || String(world.npcs[who]?.lang || 'fr').startsWith('en')) return; if (!LINES[raw]?.[1]) missing.add(`${who}: ${raw}`); };
  const scan = (D, plans, from, to, xs) => { const deep = (ys, id, x, n = 0) => ys.forEach((y) => { need(y.reply, id); assert.ok(y.say && y.say.length < 90, y.id); if (y.more && n < 4) deep(y.more, id, x, n + 1); }); for (const plan of plans) for (let t = from; t < to; t += 15) { const v = play(D, plan.filter((p) => p[0] < t), t, done); for (const id of Object.keys(v.npcs)) for (const k of [all, none]) for (const x of xs) { const d = D.talk(v, k, id, x); need(d.open, id); deep(d.topics, id, x); } for (const [id, e] of Object.entries(v.enc)) e.lines.forEach((l) => need(l.text, l.who)); v.events.filter((e) => e.kind === 'say').forEach((e) => need(e.text, e.who)); assert.ok((D === T ? hint : tue.hint)(v, all)); } };
  scan(T, [[], [...WIN, VOUCH], [...WIN, VOUCH, GIFT, [h(21, 40), 'elodie', ['b1_voir', 'b2_ecoute', 'bp_metier', 'b3_refus']]], [[h(9, 46), 'elodie', ['rude_elodie']], [h(10), 'mathilde', ['ma_courses']], [h(11, 20), 'nadia', ['na_courses', 'courses_inv']], [h(12, 15), 'claire', ['claire_marc']], [h(12, 30), 'talia', ['ta_tip', 'tip_fournil', 'tip_13']], [h(14), 'claire', ['cl_verres']], [h(14, 10), 'lucas', ['lu_verres', 'verres_deux']]],
    [...WIN.slice(0, -1), [h(12, 30), 'talia', ['ta_tip', 'tip_stand', 'tip_15']], [h(14), 'claire', ['cl_verres']], [h(14, 10), 'lucas', ['lu_verres', 'verres_ok']], [h(15, 20), 'henri', ['he_discours', 'disc_merci']]], [...WIN, [h(14), 'claire', ['cl_verres']], [h(14, 10), 'lucas', ['lu_verres', 'verres_tard']], VOUCH]], h(9, 40), h(22), [{}, { mode: 'story' }]);
  const foods = [['buy_sec', 'buy_noisettes', 'buy_campagne'], ['buy_frais', 'buy_seigle'], ['buy_cepes'], ['buy_chocolatine'], ['buy_brebis']];
  scan(T, [WIN.filter((p) => !['claire', 'nadia'].includes(p[1]) || p[2][0] === 'tell_nadia'), ...foods.map((f) => [...WIN.filter((p) => !p[2][0].startsWith?.('buy_')), [h(10, 20), 'nadia', f], VOUCH, GIFT, [h(21, 40), 'elodie', ['el_tantpis']]].sort((a, b) => a[0] - b[0]))], h(11, 30), h(22), [{}]);
  scan(P, [[], [[h(9, 40), 'camille', ['at_cafe']]], [[h(10, 30), 'camille', ['chat'], none]], [[h(11), 'camille', ['send_code', 'saved']]]], h(9, 30), h(21), [{}, done, { checks: { sy1: false, ca1: false } }, { checks: { sy1: true, ca1: true } }]);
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

test('the full afternoon really happens, and nobody misses an appointment', () => {
  const v = new Village(world, THURSDAY).run(h(22)); const on = ['e_livre', 'e_visite', 'e_discours', 'e_bois', 'e_aveu', 'e_pause', 'e_toast', 'e_veste', 'e_cles', 'e_pew_g', 'e_pew_d', 'e_retour', 'e_rugby', 'e_essais', 'e_message', 'e_commeres', 'e_dejeuner', 'e_adieu', 'e_decision'];
  for (const id of on) assert.equal(v.enc[id]?.state, 'done', id); assert.equal(v.enc.e_photo, undefined, 'left alone, Talia misses her photo');
  const w = play(T, [...WIN, VOUCH], h(22)); for (const id of on) assert.equal(w.enc[id]?.state, id === 'e_capo_cafe' ? undefined : 'done', id); assert.equal(w.enc.e_photo.state, 'done');
});
test('Talia goes where and when she was told, and only the truth earns the door', () => {
  for (const place of ['fournil', 'stand', 'eglise']) for (const hour of [13, 15, 17]) {
    const plan = [...WIN.slice(0, -1), [h(12, 30), 'talia', ['ta_tip', `tip_${place}`, `tip_${hour}`]]]; const v = play(T, plan, h(20, 57)); const right = place === 'fournil' && hour === 15;
    assert.equal(Boolean(v.f.photo), right, `${place} ${hour}`); assert.equal(Boolean(v.f.photo_rate), !right, `${place} ${hour}`); assert.ok(v.f.party_on);
    const ids = talk(v, all, 'talia').topics.map((x) => x.id); assert.ok(ids.includes(right ? 'ta_party' : 'ta_non')); assert.ok(!invited(v)); assert.equal(diagnose(v)[0], right ? undefined : 'photo');
  }
  const friendly = play(T, [[h(9, 50), 'claire', ['claire_ami']], ...WIN.slice(0, -1).filter((p) => p[1] !== 'claire')], h(20, 57)); assert.ok(friendly.f.party_on && !invited(friendly), 'a compliment no longer opens the door');
  const late = play(T, [[h(13, 10), 'talia', ['ta_tip', 'tip_fournil', 'tip_16']]], h(16, 30)); assert.ok(late.f.photo_rate);
});
test('no date without having learned something about them, and no cheating', () => {
  const end = (ids) => play(T, [...WIN, VOUCH, GIFT, [h(21, 40), 'elodie', ids]], h(22));
  assert.ok(!end(['b1_voir', 'b2_ecoute', 'bp_metier', 'b3_refus']).f.date); assert.ok(end(['b1_voir', 'b2_ecoute', 'bp_gp', 'b3_cafe']).f.date);
  const cut = play(T, [...WIN, [h(16, 16), 'elodie', []], VOUCH, GIFT, [h(21, 40), 'elodie', ['b1_voir', 'b2_ecoute']]], h(22)); assert.equal(cut.enc.e_pause.state, 'cut'); const ids = talk(cut, all, 'elodie').topics.map((x) => x.id); assert.ok(ids.includes('bp_trop') && !ids.includes('bp_gp'), 'nobody told you today');
});
test('story mode asks again instead of letting a mistake through, and every clue has two sources', () => {
  const v = new Village(world, THURSDAY).run(h(12, 30)); const tip = (mode) => talk(v, all, 'talia', { mode }).topics.find((x) => x.id === 'ta_tip').more;
  assert.ok(tip('learn').every((x) => !x.id.endsWith('_q'))); const q = tip('story').find((x) => x.id === 'tip_stand_q'); assert.ok(q && q.more.length === 2); assert.ok(MISTAKES.test('tip_13') && !MISTAKES.test('tip_15') && !MISTAKES.test('tip_stand_q'));
  const src = { photo_what: 0, photo_where: 0, photo_when: 0, grandpere: 0, vouch: 0 }; const all2 = [new Village(world, THURSDAY).run(h(22)), play(T, WIN, h(21, 2))]; const where = {};
  for (const x of all2) for (const [id, e] of Object.entries(x.enc)) e.lines.forEach((l) => { if (l.learn in src) (where[l.learn] ||= new Set()).add(id); });
  for (const t of [h(10), h(12, 30), h(16, 18), h(20, 57)]) for (const plan of [[], WIN, [[h(9, 50), 'mathilde', ['ma_courses']], [h(11, 20), 'nadia', ['na_courses', 'courses_ok']]]]) { const x = play(T, plan.filter((p) => p[0] < t), t); for (const id of Object.keys(x.npcs)) talk(x, all, id).topics.forEach((y) => { if (y.learn in src) (where[y.learn] ||= new Set()).add(y.id); }); }
  for (const f of Object.keys(src)) assert.ok(where[f]?.size >= 2, `${f}: ${[...(where[f] || [])]}`);
  for (const [c, qs] of Object.entries(MISSED)) { assert.equal(qs.length, 3); qs.forEach((x) => assert.ok(cardEn(x), `${c}: ${x}`)); }
});

test('food: it sells out, money runs out, and the wrong thing only shows in the evening', () => {
  const at = (t, plan = []) => play(T, plan, t); const has = (v) => Object.keys(PRODUCTS).filter((id) => inStock(v, id));
  for (const id of PAIRING) assert.ok(has(at(h(10))).includes(id), `${id} at ten`);
  for (const t of [h(12, 41), h(14)]) for (const id of PAIRING) assert.ok(!has(at(t)).includes(id), `${id} at ${t}`);
  assert.ok(!has(at(h(11, 58))).includes('sec'), 'Benoît bought the last one'); assert.ok(has(at(h(11, 58), WIN.filter((p) => p[1] !== 'claire' && p[2][0] !== 'buy_sec'))).includes('sec'), 'unless he speaks up'); assert.ok(!has(at(h(11, 46))).includes('seigle'));
  const pair = PAIRING.reduce((s, id) => s + PRODUCTS[id].price, 0); assert.ok(pair <= 20 && pair + PRODUCTS.cepes.price > 20); assert.equal(purse(at(h(10, 30), [[h(10), 'nadia', ['buy_brebis', 'buy_noix', 'buy_sec', 'buy_frais']]])), 2);
  const rest = WIN.filter((p) => !p[2][0].startsWith?.('buy_')); const empty = at(h(20, 57), rest); assert.ok(empty.f.party_on && empty.f.photo); const ids = talk(empty, all, 'talia').topics.map((x) => x.id); assert.ok(ids.includes('ta_vide') && !ids.includes('ta_party')); assert.deepEqual(diagnose(empty), ['vide']);
  const wrong = at(h(21, 40), [...rest, [h(10, 20), 'nadia', ['buy_frais', 'buy_noix', 'buy_seigle']], VOUCH, GIFT].sort((a, b) => a[0] - b[0])); assert.ok(invited(wrong) && !perfect(wrong)); assert.deepEqual(talk(wrong, all, 'elodie').topics.map((x) => x.id), ['el_tantpis']);
  const heard = new Set(); for (const [t, who, know] of [[h(10), 'claire'], [h(10), 'nadia']]) for (const x of talk(at(t, [WIN[0]]), all, who).topics) if (x.learn === 'gout') heard.add(x.id); assert.ok(heard.size >= 2, 'the shopkeepers know');
});

test('goodbyes are real: whoever says they are leaving, leaves', () => {
  const where = (v) => v.where(v.npcs.elodie).scene;
  for (const t of [h(9, 42), h(9, 57), h(10, 20)]) for (const id of ['met_elodie', 'rude_elodie']) {
    const v = play(T, [[t, 'elodie', [id]]], t + 8); assert.notEqual(where(v), 'place_cornieres', `${id} at ${t}`);
    for (let x = t + 8; x < h(12, 18); x += 2) { v.run(x); assert.notEqual(where(v), 'place_cornieres'); } v.run(h(12, 35)); assert.ok(v.enc.e_librairie, 'and the rest of the day goes on');
  }
  assert.equal(where(new Village(world, THURSDAY).run(h(10, 15))), 'place_cornieres', 'left alone, she stays until 10:24');
  const tired = play(T, [[h(20, 52), 'elodie', ['el_reste']]], h(21)); assert.notEqual(where(tired), 'place_cornieres', 'no parcel, home at once');
  const night = (ids) => play(T, [...WIN, VOUCH, GIFT, [h(21, 40), 'elodie', ids]], h(21, 55));
  for (const ids of [['b1_voir', 'b2_ecoute', 'bp_gp', 'b3_cafe'], ['b1_voir', 'b2_ecoute', 'bp_metier', 'b3_refus'], ['b1_voir', 'b2_ecoute', 'bp_gp', 'b3_no'], ['b1_non', 'b2_sais']]) assert.notEqual(where(night(ids)), 'soiree_maison', ids.at(-1));
});

test('Marc: bringing up rugby works all morning, and can always be tried again', () => {
  for (let t = h(9, 42); t < h(11, 9); t += 4) { const v = play(T, [[t, 'marc', ['rugby']]], h(12)); assert.ok(!v.f.leak, `told at ${t}`); v.act({ a: 'open', npc: 'marc' }); assert.ok(talk(v, all, 'marc').topics.some((x) => x.id === 'rugby')); }
  const v = play(T, [[h(10), 'marc', ['rugby']]], h(22)); for (const e of ['e_rien', 'e_rugby', 'e_message', 'e_toast']) assert.equal(v.enc[e]?.state, 'done', e);
  for (const id of ['ma_recette', 'rugby']) { const who = id === 'rugby' ? 'marc' : 'mathilde'; const w = new Village(world, THURSDAY, []).run(h(10)); w.act({ a: 'open', npc: who }); w.act({ a: 'topic', npc: who, id }); assert.ok(!talk(w, all, who).topics.some((x) => x.id === id), 'not twice in a row'); }
});
test('the café: every tip is useful now, in both languages, and nobody is answered with nothing', () => {
  for (const x of ALL_TIPS) for (const s of [x.soft, x.clear].filter(Boolean)) assert.ok(s[0] && s[1] && s[0].length < 150, x.id);
  const a = new Village(world, THURSDAY, []); const ids = new Set(); while (a.t < h(19)) { a.run(a.t + 10); for (const k of [none, all]) { const x = tip(a, k, k === all); ids.add(x.id); assert.ok(x.fr && x.en && (!x.until || x.until >= a.t)); } } assert.ok(ids.size > 9, [...ids].join());
  const v = new Village(world, THURSDAY, []).run(h(10)); v.act({ a: 'topic', npc: 'lucas', id: 'cafe_creme' }); assert.equal(purse(v), 17); assert.ok(DRINKS.eau.price === 0 && ORDER.length === 3);
  for (const s of ['Merci beaucoup !', 'Où est la gare ?', 'blabla', 'À ce soir !']) assert.ok(smallReply(s, true).text && smallReply(s, false).en);
  for (const who of ['talia', 'sabine', 'elodie']) { const say = talk(new Village(world, THURSDAY, [{ a: 'open', npc: who, t: h(9, 50) }, { a: 'close', npc: who, cost: 1, t: h(9, 50) }]).run(h(10)), none, who); assert.ok(say.topics.length || !/\?$/.test(say.open), who); }
  const src = readFileSync(new URL('../src/full/talk.js', import.meta.url), 'utf8'); for (const l of src.match(/const AGAIN = \{([\s\S]*?)\n\};/)[1].matchAll(/"(.*)"/g)) assert.ok(LINES[l[1]]?.[1], l[1]);
});

test('the concert: every seat has something to say, win or lose, and it is translated', () => {
  for (const plan of [[], WIN, WIN.filter((p) => p[2] !== 'capo' && p[2][0] !== 'give_capo')]) { const v = play(T, plan, h(19, 30)); const who = neighbours(v); assert.deepEqual(who.sort(), Object.keys(SEATS).sort());
    for (const id of who) { const d = talk(v, all, id, { atConcert: id }); assert.ok(LINES[d.open]?.[1], d.open); assert.equal(d.topics.length, 2); for (const x of d.topics) { assert.ok(LINES[x.reply]?.[1], x.reply); assert.ok(SAYS[x.say], x.say); assert.ok(!x.learn || FACTS[x.learn], x.learn); } } }
});
test('missions: none before a clue, settled when it is settled', () => {
  const lost = new Village(world, THURSDAY, []).run(h(22)), won = play(T, [...WIN, VOUCH, GIFT, [h(21, 40), 'elodie', ['b1_voir', 'b2_ecoute', 'bp_gp', 'b3_cafe']]], h(22)); assert.equal(missions(lost, none).length, 0);
  assert.equal(missions(won, all).length, MISSIONS.length); assert.deepEqual(missions(won, all).filter((m) => m.state !== 'ok').map((m) => m.id), ['adaptateur']); assert.deepEqual(missions(lost, all).filter((m) => m.state === 'ok').map((m) => m.id), []);
  for (const m of MISSIONS) { for (const c of m.clues) assert.ok(FACTS[c], c); assert.ok(m.todo[0] && m.todo[1], m.id); for (const s of m.ask ? MISSED[m.ask] : []) assert.ok(cardEn(s), s); }
});
test('the courtyard: everybody is there within a few minutes of the door opening', () => { const v = play(T, [...WIN, VOUCH], h(21, 1)); assert.ok(!allThere(v)); while (!allThere(v) && v.t < h(21, 30)) v.tick(); if (!allThere(v)) console.log(Object.values(v.npcs).map((n) => `${n.id} ${n.scene} ${Boolean(n.mv)}`).join("; ")); assert.ok(v.t < h(21, 20), String(v.t)); });

test('voices get words only: no quotation marks, no stage directions, and never nothing', async () => {
  const { spokenOnly } = await import('../src/audio.js');
  assert.equal(spokenOnly('Quand il dit « ça va, ça va » deux fois, c\'est que ça ne va pas.'), "Quand il dit ça va, ça va deux fois, c'est que ça ne va pas."); assert.equal(spokenOnly('(tout bas) Pas ici.'), 'Pas ici.'); assert.equal(spokenOnly('Pour servir, on dit « voilà ».'), 'Pour servir, on dit voilà.');
  for (const [raw, [easy]] of Object.entries(LINES)) for (const x of [raw, easy].filter(Boolean)) { const y = spokenOnly(x); assert.ok(/\p{L}/u.test(y), x); assert.doesNotMatch(y, /[«»“”"()]|  | [.,…]/, x); }
});

test('no conversation goes round in circles: what you have just said is not offered again', () => {
  const loops = new Set(); let asked = 0;
  for (const [D, plans, from, to, xs] of [[T, [[], WIN, [...WIN, VOUCH], [...WIN, VOUCH, GIFT], [[h(9, 45), 'elodie', ['met_elodie']]]], h(9, 40), h(22), [{}, { mode: 'story' }]], [P, [[]], h(9, 30), h(21), [done]]]) for (const plan of plans) for (let t = from; t < to; t += 30) for (const k of [all, none]) for (const x of xs) {
    const v = play(D, plan.filter((p) => p[0] < t), t, done); for (const npc of Object.keys(v.npcs)) {
      v.act({ a: 'open', npc }); const gone = new Set();
      for (let n = 0; n < 40; n++) { // keep pressing 1
        const q = D.talk(v, k, npc, x).topics.find((y) => !y.end && !y.retry); if (!q) break; if (gone.has(q.id)) { loops.add(`${npc}: ${q.id}`); break; } gone.add(q.id); asked++;
        let y = q; while (y) { v.act({ a: 'topic', npc, id: y.id }); if (y.fx && y.fx !== y.id) v.act({ a: 'topic', npc, id: y.fx }); if (y.end) break; y = y.more?.[0]; }
      }
      v.act({ a: 'close', npc, cost: 1 });
    }
  }
  assert.ok(asked > 500, String(asked)); assert.deepEqual([...loops], []);
});
