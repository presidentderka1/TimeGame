// Full Build, version 2: the prologue and Thursday in one living game.
// Ties together the simulation, the painted view, the voices, the notebook and the level model.
import { createDefaultSave, recordError, getErrorLog, clearErrorLog } from '../state.js';
import { AudioManager } from '../audio.js';
import { forgivingEquals } from '../dialogue.js';
import { CutscenePlayer, getChapter1Cutscene } from '../cutscenes.js';
import { applyRomanceToWorldData } from '../localize.js';
import { renderTappableFrench, resolveTokenDefinition, flagWord, recordCleanEncounters } from '../vocab.js';
import { playRewindAnimation } from '../timeline.js';
import { getTimeBand } from '../clock.js';
import { getGeminiKey, setGeminiKey, getCloudTtsKey, setCloudTtsKey, getVoiceEngine, setVoiceEngine, getSpeakingRate, setSpeakingRate } from '../api.js';
import { VillageView } from '../village/view.js';
import { Village, TICK, r1 } from './sim.js';
import * as tue from './tuesday.js';
import { THURSDAY, FACTS, ATELIER, MISTAKES, invited, diagnose, allThere } from './thursday.js';
import { talk as thuTalk, hint as thuHint, epilogue, MISSED } from './talk.js';
import { LINES, SAYS } from './simple.js';
import { PRODUCTS, SHOPS, CLOSING, PAIRING, purse, inStock, basket } from './shops.js';
import { DRINKS, ORDER, ASK, serve, tip } from './cafe.js';
import { missions, missionOf } from './missions.js';
import { SEATS, neighbours, HUSH } from './concert.js';
import { shortcuts } from './keys.js';
import { profile, saveKey } from './profiles.js';
import { WAYS } from './ways.js';
import { NOTES } from './notes.js';
import { evidence, band as bandOf, RATE } from './level.js';
import { t, ui, setLang, fmtTime as fmt, fmtClock as clockLabel, FACTS_EN, cardEn } from './ui.js';
import { Cinema, coldOpen, departure, arrival } from './cinema.js';
import { FullDialogue } from './dialogue.js';
import { mask } from './caption.js';

const SAVE = saveKey(profile);
const MUTE = 'contretemps_full_mute';
const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const COLORS = { home: '#e0a84a', cafe: '#c8644b', place_cornieres: '#e0a84a', cafe_cornieres: '#c8644b', rue_notre_dame: '#7fb3d9', porte_notre_dame: '#6f8f5f', rue_saint_jacques: '#d7c27a', carreyrou: '#8d8fa8', rue_justice: '#b98fc7', eglise_parvis: '#9ec7b4', eglise_interieur: '#5f9f9a', soiree_maison: '#f2d06b' };
const DAYS = {
  tuesday: { day: tue.TUESDAY, facts: tue.FACTS, talk: tue.talk, hint: tue.hint, start: ['home', 790, 520], pins: { home: [30, 50], cafe: [70, 50] }, lang: 'en' },
  thursday: { day: THURSDAY, facts: FACTS, talk: thuTalk, hint: thuHint, start: ['place_cornieres', 620, 560], lang: 'fr',
    pins: { place_cornieres: [50, 50], cafe_cornieres: [33, 52], carreyrou: [68, 50], rue_saint_jacques: [34, 30], rue_notre_dame: [66, 38], porte_notre_dame: [67, 15], eglise_parvis: [77, 33], eglise_interieur: [82, 25], rue_justice: [50, 68] } }
};

const game = { act: 'tuesday', village: null, time: 0, speed: 1, k: null, st: null, world: null, view: null, seen: 0, gate: null, ff: null, trace: {}, listening: null, cost: 0, fast: params.has('fast') };
if (params.has('debug')) window.__full = game;
const cfg = () => DAYS[game.act];
const day = () => cfg().day;
const band = () => (game.k ? bandOf(game.k) : 2);
const learning = () => game.k.mode !== 'story';

// ---------- Voices ----------
const audio = new AudioManager();
const rawSpeak = audio.speak.bind(audio);
const muted = () => localStorage.getItem(MUTE) === '1';
const hasVoice = (l) => Boolean(window.speechSynthesis?.getVoices().some((x) => x.lang?.toLowerCase().startsWith(l)));
const audioOff = (lang = 'fr-FR') => muted() || (!getCloudTtsKey() && !getGeminiKey() && !hasVoice(lang.slice(0, 2))); // never ask anyone to listen to silence
audio.speak = (o) => {
  const lang = o.lang || (o.voiceName?.startsWith('en') ? 'en-US' : 'fr-FR'); if (audioOff(lang)) return Promise.resolve();
  return rawSpeak(lang.startsWith('fr') && !o.forceRate ? { ...o, forceRate: getSpeakingRate() * RATE[band()] } : o);
};
const cutscenes = new CutscenePlayer({ audio });
const cinema = new Cinema({ audio, audioOff, fast: () => game.fast });
let dialogue = null;

// ---------- What survives a rewind ----------
const freshKnowledge = () => ({ facts: [], heard: {}, seen: {}, said: [], rewinds: 0, nudged: false, done: false, subs: 'auto', lv: 1.8, lvN: 0, pin: null, mode: 'learn', checks: {}, noted: {}, best: {}, tips: {}, echo: [], costs: {}, missed: {} });
const knows = { has: (id) => game.k.facts.includes(id) };
function learn(id) {
  if (!id || knows.has(id) || !cfg().facts[id]) return;
  const known = new Set(game.k.facts); game.k.facts.push(id); const f = cfg().facts[id];
  const from = game.listening && game.k.heard[game.listening]; (game.k.when ||= {})[id] = { t: from ? from.t : Math.floor(game.time), scene: game.view?.sceneId };
  const m = game.act === 'thursday' && missionOf(id); if (m && !(m.needs || m.clues).some((c) => known.has(c))) setTimeout(() => toast(`${m.icon} ${txt(m.fr)}`, t('newMission')), 900); toast(`${f[0]} ${txt(f[1])}`, t('noted')); audio.playSfx('memory');
}

// <Élodie|Bastien>, {masculine|feminine}, {PLAYER}, {E}
function txt(raw) {
  const men = game.st.romancePreference === 'men'; const fem = game.st.playerGender === 'female';
  return String(raw).replace(/<([^|<>]*)\|([^|<>]*)>/g, (_, a, b) => (men ? b : a)).replace(/\{([^|{}]*)\|([^|{}]*)\}/g, (_, a, b) => (fem ? b : a)).replace(/\{E\}/g, men ? 'Bastien' : 'Élodie').replace(/\{PLAYER\}/g, game.st.displayName);
}
// The same line, as this player should hear it today
function voiced(raw) {
  const [easy, en] = LINES[raw] || ['', '']; const simple = easy ? txt(easy) : ''; const low = band() === 1 && simple;
  return { text: low ? simple : txt(raw), simple: low ? '' : simple, en: en ? txt(en) : '', low: Boolean(low) };
}
const gloss = (g = []) => g.map(([surface, meaning, note]) => ({ surface: txt(surface), lemma: txt(surface), pos: 'expression', meaning, note: note || '' }));
const npc = (id) => game.world.npcs[id];
const isFr = (id) => !String(npc(id).lang || 'fr').startsWith('en');

// ---------- Small interface helpers ----------
function toast(title, sub = '') {
  const el = document.createElement('div'); el.className = 'v-toast'; el.innerHTML = '<small></small><strong></strong>'; el.children[0].textContent = sub; el.children[1].textContent = title;
  $('v-toasts').append(el); while ($('v-toasts').childElementCount > 3) $('v-toasts').firstElementChild.remove();
  setTimeout(() => el.classList.add('out'), 4200); setTimeout(() => el.remove(), 4800);
}
function paragraph(p, raw = p) {
  const e = document.createElement('p'); if (ui.lang === 'en') { e.textContent = p; return e; }
  french(e, p); const en = cardEn(raw) || cardEn(String(p).replaceAll(txt('{E}'), '{E}'));
  if (en) { const s = document.createElement('small'); s.textContent = txt(en); s.className = band() === 1 ? '' : 'hidden'; s.dataset.en = '1'; e.append(s); }
  return e;
}
function card(title, body, buttons = [[t('close'), null]]) {
  $('v-card-title').textContent = title; const b = $('v-card-body'); b.innerHTML = '';
  (Array.isArray(body) ? body : [body]).forEach((p) => b.append(p instanceof Node ? p : paragraph(txt(p), p)));
  const row = $('v-card-actions'); row.innerHTML = '';
  if (b.querySelector('small.hidden[data-en]')) { const x = document.createElement('button'); x.className = 'btn-ghost-sm'; x.textContent = 'EN'; x.onclick = () => { b.querySelectorAll('[data-en]').forEach((s) => s.classList.remove('hidden')); x.remove(); }; row.append(x); }
  buttons.forEach(([label, fn], i) => { const x = document.createElement('button'); x.className = i === buttons.length - 1 ? 'btn-primary' : 'btn-secondary'; x.textContent = label; x.onclick = () => { show('v-card', false); fn?.(); }; row.append(x); });
  show('v-card'); row.lastElementChild?.focus();
}
function french(el, text, g = []) { renderTappableFrench(el, text, { state: game.st, turnGlossary: g, onWordTap: openWord }); }
async function openWord({ surface, key, sentenceFr, turnGlossary }) {
  $('vocab-word-title').textContent = surface; $('vocab-pos').textContent = '…'; $('vocab-lemma').textContent = ''; $('vocab-meaning').textContent = '…'; $('vocab-note').textContent = ''; $('vocab-mastery-box').textContent = '';
  $('btn-vocab-speak').onclick = () => audio.speak({ text: surface, voiceName: 'fr-FR-Chirp3-HD-Aoede', gender: 'FEMALE', lang: 'fr-FR' });
  show('modal-vocab');
  const d = await resolveTokenDefinition({ surface, key, sentenceFr, turnGlossary });
  $('vocab-word-title').textContent = d.word || surface; $('vocab-pos').textContent = d.source === 'offline' ? '' : d.pos || '';
  const en = game.meanings?.[sentenceFr]; // without an online dictionary, the sentence itself explains the word
  $('vocab-meaning').textContent = d.source === 'offline' ? (en ? `In this sentence: “${en}”` : 'Not in the built-in dictionary. Add a Gemini key in the settings to look up any word.') : d.meaning;
  $('vocab-note').textContent = d.source === 'offline' ? '' : d.note || '';
  if (d.source !== 'offline') { flagWord(game.st, d); evidence(game.k, game.k.lv, 0, 0.02); save(); }
}
const blocked = () => dialogue?.active || cutscenes.active || cinema.active || Boolean(document.querySelector('.modal-backdrop:not(.hidden), .rewind-fx-overlay:not(.hidden)'));

// ---------- The clock ----------
game.frame = (dt) => {
  if (!game.village || blocked() || game.gate) return; // someone is talking and you are listening: the world waits for the end of the sentence
  const v = game.village; let rate = (game.holdFf ? 8 : 1) / 5;
  if (game.ff) rate = game.ff.rate;
  game.speed = rate * 5;
  let target = game.time + dt * rate;
  if (game.ff) target = Math.min(target, game.ff.to);
  target = Math.min(target, day().end);
  while (v.t + TICK <= target + 1e-6) { v.tick(); game.time = v.t; if (onTick()) { hud(); return; } }
  game.time = Math.max(game.time, target);
  if (game.ff && game.time >= game.ff.to - 1e-6) { const done = game.ff.done; game.ff = null; show('v-ff', false); done?.(); }
  hud();
};
function onTick() {
  const v = game.village; let stop = false; echo();
  if (game.act === 'tuesday' && game.view.sceneId === 'cafe' && !v.f.at_cafe) v.act({ a: 'topic', npc: 'camille', id: 'at_cafe' });
  for (; game.seen < v.events.length; game.seen++) {
    const e = v.events[game.seen];
    if (e.kind === 'line' || e.kind === 'say') stop = overhear(e) || stop;
    else if (e.kind === 'end' || e.kind === 'cut') { if (game.listening === e.id) closeListen(); butterfly(e); }
    if (stop) { game.seen++; break; }
  }
  if (Math.abs(v.t - Math.round(v.t)) < 1e-6) everyMinute();
  return stop;
}
function everyMinute() {
  const v = game.village; const m = Math.round(v.t);
  game.trace[m] = [game.view.sceneId, Math.round(game.view.hero.x), Math.round(game.view.hero.y)];
  if (!game.ff?.busy) for (const n of Object.values(v.npcs)) { const w = v.where(n); if (w.scene === game.view.sceneId) (game.k.seen[n.id] ||= {})[Math.floor((m - 570) / 15)] = w.scene; }
  for (const e of v.day.encounters) if (game.k.heard[e.id]?.whole && !v.enc[e.id] && Math.floor(e.to) + 1 === m) butterfly({ kind: 'miss', id: e.id });
  (game.act === 'tuesday' ? tuesdayMinute : thursdayMinute)(v, m);
  game.st.day.clockMinutes = m; const b = getTimeBand(m); if (b !== game.band) { game.band = b; audio.startAmbient(b); }
  goal(); if (m % 2 === 0) save();
}
function listenFirst(id) {
  const e = game.act === 'tuesday' && tue.LISTEN_FIRST[id]; if (!e || game.k.heard[e]?.whole) return false; const v = game.village;
  return !['done', 'cut'].includes(v.enc[e]?.state) && v.t <= day().encounters.find((x) => x.id === e).to;
}
function tuesdayMinute(v, m) {
  if (v.f.room_lost && !game.k.tips.watch && !v.enc.p_phone?.on && m >= 731) {
    game.k.tips.watch = true; game.ff = null; show('v-ff', false);
    card('Ten past twelve', ['The room is gone. Camille feels terrible. Nobody in this café can fix it.', 'Except that you now know the code, and knowing things is exactly what you can carry back with you.', 'Pick any minute before noon when Camille is here, and tell her.'], [['⌚ Open the watch', () => openNotebook('agenda', 11 * 60)]]);
  }
}
function thursdayMinute(v, m) {
  if (m === 1170) concert();
  const k = game.k; if (k.seat && m < 1170) { // seated: you stay until it starts, unless you get up
    if (game.view.sceneId !== 'eglise_interieur' || Math.hypot(game.view.hero.x - SEATS[k.seat][0], game.view.hero.y - SEATS[k.seat][1]) > 40) k.seat = null;
    else if (!game.ff && !game.gate && !game.listening && !game.talking) setTimeout(() => { if (k.seat && !game.ff && !game.gate && !blocked()) wait(1170, { rate: 2.4 }); }, 0);
  }
  if (m === 1282 && !(v.f.party_on && invited(v)) && !v.f.missed) { v.f.missed = true; const codes = missed(diagnose(v)); card(t('missedTitle'), [...codes.map(question), 'Tant que tu n’as pas dormi, rien n’est perdu : tu peux revenir à n’importe quelle minute de la journée.'], [["J'y pense", null], ['⌚ Ouvrir le carnet', () => openNotebook()]]); }
  const slip = v.f.refus ? 'perso' : v.f.rate_repas ? 'repas' : null;
  if (slip && !v.f.missed) { v.f.missed = true; missed([slip]); toast(txt(question(slip)), t('missedTitle')); }
  if (game.walk && m >= 1254 && !game.talking) { const n = v.npcs[game.walk]; const w = v.where(n); if (w.scene === game.view.sceneId && !n.enc) { const id = game.walk; game.walk = null; game.ff = null; show('v-ff', false); toast(t('joins', npc(id).name)); setTimeout(() => { if (!blocked()) startTalk(id); }, 0); } else if (!w.scene || m > 1266) game.walk = null; }
  if (m >= 1262 && v.f.party_on && invited(v) && !v.f.told) { v.f.told = true; toast('La porte en bois, rue de la Justice, est ouverte.', "On t'attend"); }
  game.st.day.dayFlags.invited_to_soiree = Boolean(invited(v));
}
// « Ce qui m'a échappé » : at most two questions a night, more precise each time the same thing goes wrong
function missed(codes) { const c = codes.slice(0, 2); c.forEach((x) => { game.k.missed[x] = (game.k.missed[x] || 0) + 1; }); return c; }
const question = (code) => MISSED[code][Math.min(game.k.missed[code], 3) - 1];
// One line of guidance. Always there in the prologue, only for the first steps in France.
function goal() {
  const v = game.village, k = game.k; let g = '';
  if (game.act === 'tuesday') {
    const c = k.checks, home = game.view.sceneId === 'home';
    if (v.f.room_saved) g = home ? "It's late. Say goodnight if you like, then get some sleep 🌙 (by the sofa)." : 'The room is safe. Go home.';
    else if (k.facts.includes('code')) g = game.time >= 720 ? '⌚ Open your watch (top left) and go back to before noon.' : home ? 'You know the code. Get to Camille before noon.' : "It isn't noon yet. Tell Camille the code.";
    else if (home && !('sy2' in c)) g = listenFirst('sylvie') ? 'Hannah and Aunt Sylvie are talking. Stay close and you’ll hear them.' : 'Say good morning to Aunt Sylvie. Walk up and press E, or click her.';
    else if (home) g = 'Camille is waiting at The Corner Roast. The front door is on the right.';
    else if (listenFirst('camille')) g = 'Camille is teaching Sam some French. Listen in.';
    else g = v.f.chatted ? '' : 'Camille has the table by the window. Go and say hello.';
  } else if (!v.f.met && v.t < 600 && !k.rewinds) g = "Approche-toi des gens : si tu es assez près, tu entends tout. Quelqu'un regarde les cèpes, au milieu du marché…";
  if (!g && game.act === 'thursday' && k.lead && v.t < k.lead.until) g = `☕ Lucas : « ${txt(k.lead.fr)} »`;
  againBar(); $('f-goal').textContent = g; show('f-goal', Boolean(g));
}
function butterfly(e) {
  const h = game.k.heard[e.id]; if (!h?.whole || e.kind === 'end' || h.flutter === game.k.rewinds) return;
  h.flutter = game.k.rewinds; toast(txt(day().encounters.find((x) => x.id === e.id).title), e.kind === 'cut' ? t('cutBy') : t('missed'));
}
function wait(to, { rate = null, busy = false, done = null } = {}) {
  const mins = Math.max(0, to - game.time);
  game.ff = { to: Math.min(day().end, r1(to)), rate: rate || Math.max(1.2, mins / Math.min(7, 0.8 + mins * 0.12)), busy, done };
  $('v-ff').textContent = busy ? t('passing') : t('waiting'); show('v-ff');
}

// ---------- After going back, your earlier self carries on. You only do again what you want to do differently. ----------
const carriesOn = () => (game.act === 'thursday' ? !game.k.redo : !learning());
const isMistake = (x) => game.act === 'thursday' && MISTAKES.test(x);
function groups(log) {
  const out = []; let cur = null;
  for (const a of log) {
    if (a.a === 'open') cur = { t: a.t, npc: a.npc, scene: a.scene, topics: [], cost: 1 };
    else if (a.a === 'topic' && /^(shop_|lu_cafe$|cw_)/.test(a.id)) continue; // only looking
    else if (a.a === 'topic' && cur) { cur.topics.push(a.id); if (a.say) cur.say = cur.say ? (a.id.startsWith('buy_') ? `${cur.say}, ${a.say}` : cur.say) : a.say; }
    else if (a.a === 'close' && cur) {
      cur.cost = a.cost; if (!learning()) cur.topics = cur.topics.filter((x) => !x.startsWith('buy_') || PAIRING.includes(x.slice(4)));
      if (cur.topics.length && !cur.topics.some(isMistake) && !(cur.scene === 'soiree_maison' && cur.npc === 'elodie')) out.push(cur); cur = null; // the bench is always yours to play
    } else if (a.a === 'take') out.push({ t: a.t, item: a.item, scene: a.scene });
  }
  return out;
}
const TAKEN = { capo: 'Prendre la pince sur le banc', colis: 'Prendre le petit colis' };
const echoName = (g) => (g.item ? TAKEN[g.item] || g.item : `${npc(g.npc).name}${g.say ? ` : « ${txt(g.say)} »` : ''}`);
function echo() {
  const k = game.k; if (!k.echo.length || game.talking) return; const v = game.village; const waiting = [];
  while (k.echo.length && k.echo[0].t <= v.t + 1e-6) {
    const g = k.echo.shift(); if (g.off) continue; const r = again(g);
    if (r === 'done') { toast(echoName(g), t('asBefore')); continue; }
    if (r === 'wait' && v.t - g.t < 20) waiting.push(g); else if (r === 'wait') toast(echoName(g), t('notAgain'));
  }
  if (waiting.length) k.echo.unshift(...waiting);
}
// 'done', 'wait' (not possible at this minute) or 'skip' (you have already done it yourself)
function again(g) {
  const v = game.village;
  if (g.item) { if (v.log.some((a) => a.a === 'take' && a.item === g.item)) return 'skip'; const hs = game.world.scenes[g.scene]?.hotspots.find((x) => x.id === g.item); if (!hs?.show?.(v)) return 'wait'; v.act({ a: 'take', item: g.item, scene: g.scene }); return 'done'; }
  const n = v.npcs[g.npc]; if (!n) return 'skip'; const said = (id) => v.log.some((a) => a.a === 'topic' && a.id === id);
  const buys = g.topics[0].startsWith('buy_'); if (g.topics.every(said)) return 'skip';
  const w = v.where(n); if (n.held || (w.scene || n.door?.[0]) !== g.scene) return 'wait';
  const offered = () => cfg().talk(v, knows, g.npc, game.k).topics; if (buys ? !g.topics.some((x) => inStock(v, x.slice(4))) : !offered().some((x) => x.id === g.topics[0])) return 'wait';
  v.act({ a: 'open', npc: g.npc, scene: g.scene });
  for (const id of g.topics) { if (buys && !inStock(v, id.slice(4))) continue; const x = offered().find((y) => y.id === id); if (x || day().effects[id]) v.act({ a: 'topic', npc: g.npc, id, say: x?.say || (buys ? PRODUCTS[id.slice(4)].name : undefined) }); }
  v.act({ a: 'close', npc: g.npc, cost: g.cost }); return 'done';
}
// The two buttons at the top left after going back
function againBar() {
  const k = game.k; if (k.resume && game.time >= k.resume.t - 0.5) k.resume = null; const left = k.echo.filter((g) => !g.off).length; const on = Boolean(k.resume || k.echo.length) && !game.ff;
  show('f-again', on); if (!on) return; show('f-resume', Boolean(k.resume)); if (k.resume) $('f-resume').textContent = t('resume', fmt(k.resume.t)); show('f-plan', k.echo.length > 0); $('f-plan').textContent = t('plan', left);
}
function resumeDay() { const r = game.k.resume; if (!r || blocked() || game.ff?.busy) return; stopListening(); wait(r.t, { done: () => { game.k.resume = null; const ok = r.here[0] !== 'soiree_maison' || invited(game.village); game.view.enterScene(...(ok ? r.here : ['place_cornieres', 610, 600]), true); if (game.view.sceneId === 'soiree_maison') welcome(!game.k.court); goal(); save(); } }); show('f-again', false); }
function openPlan() {
  const box = document.createElement('div'); box.className = 'f-shop'; const p = document.createElement('p'); p.textContent = t('planBody'); box.append(p);
  for (const g of game.k.echo) { const b = document.createElement('button'); b.className = 'f-item'; b.innerHTML = '<strong></strong><em></em>'; const draw = () => { b.setAttribute('aria-pressed', !g.off); b.classList.toggle('f-off', Boolean(g.off)); b.children[0].textContent = echoName(g); b.children[1].textContent = fmt(Math.floor(g.t)); }; draw(); b.onclick = () => { g.off = !g.off; draw(); save(); goal(); }; box.append(b); }
  card(t('planTitle'), box);
}

// ---------- Listening ----------
const keyOf = (id, n) => `${id}:${n}`;
game.speakerOf = (n) => { if (n.say) return 'now'; if (!n.enc) return null; const s = game.village.enc[n.enc]; return s.lines[s.line]?.who === n.id ? 'now' : 'quiet'; };
function overhear(e) {
  const v = game.village; if (e.scene !== game.view.sceneId || game.ff?.busy) return false;
  const line = e.kind === 'say' ? { who: e.who, text: e.text, learn: e.learn } : v.enc[e.id].lines[e.n];
  const at = v.where(v.npcs[line.who]);
  const near = e.id && day().encounters.find((x) => x.id === e.id)?.near; // in the pews you only hear your neighbours
  const close = near ? Math.hypot(game.view.hero.x - at.x, game.view.hero.y - at.y) <= near : game.view.earshot(at.x, at.y);
  if (at.scene !== e.scene || !close) { if (game.listening === e.id) closeListen(); return false; }
  const id = e.kind === 'say' ? `say_${e.who}_${line.text.length}` : e.id; const n = e.n ?? 0;
  const h = (game.k.heard[id] ||= { n: {}, title: e.kind === 'say' ? npc(line.who).name : day().encounters.find((x) => x.id === id).title, t: Math.round(v.t), scene: e.scene, lines: {} });
  const before = h.n[n] || 0;
  if (game.ff && before && !game.ff.busy) { h.n[n] = before + 1; return false; } // skipping ahead: known scenes don't stop you
  if (game.ff) { game.ff = null; show('v-ff', false); }
  const fresh = !h.whole; h.n[n] = before + 1; const say = voiced(line.text);
  h.lines[n] = { who: line.who, text: say.text, en: say.en, g: gloss(line.g) };
  if (e.kind === 'say' || Object.keys(h.n).length >= v.enc[id].lines.length) h.whole = true;
  game.gate = { id };
  present({ id, n, line, before, encId: e.kind === 'line' ? e.id : null, ask: fresh && h.whole });
  return true;
}
async function present({ id, n, line, before, encId, ask }) {
  const gate = game.gate; const sp = npc(line.who); const fr = isFr(line.who); const g = gloss(line.g); let say = voiced(line.text);
  if (game.listening !== id) { game.listening = id; $('v-lines').innerHTML = ''; $('v-listen-title').textContent = txt(game.k.heard[id].title); }
  show('v-listen');
  const cueOk = line.cue && learning() && before && encId && !game.k.said.includes(keyOf(id, n)) && say.text.toLowerCase().includes(txt(line.cue[0]).toLowerCase());
  if (cueOk) { const r = await sayItFirst(id, n, line, sp); if (game.gate !== gate) return; if (r === 'talk') { game.gate = null; startTalk(line.who); return; } }
  const row = document.createElement('div'); row.className = 'v-line'; const who = document.createElement('b'); who.textContent = sp.name; const body = document.createElement('span'); const en = document.createElement('small');
  row.append(who, body, en); $('v-lines').append(row); while ($('v-lines').childElementCount > 4) $('v-lines').firstElementChild.remove();
  (game.meanings ||= {})[say.text] = say.en; en.textContent = game.k.en && fr ? say.en : '';
  const lv = band(); let open = false;
  const reveal = () => { open = true; row.classList.remove('hush'); if (fr) french(body, say.text, g); else body.textContent = say.text; };
  if (!fr || before || game.k.subs === 'on' || audioOff() || lv === 1) reveal();
  else { row.classList.add('hush'); if (lv === 2) body.innerHTML = mask(say.text, g); else body.textContent = t('listen'); row.onclick = () => { if (!open) { if (lv === 3) evidence(game.k, 2.5, 0, 0.04); reveal(); } }; }
  const speak = () => audio.speak({ text: say.text, voiceName: sp.voiceName, gender: sp.gender, lang: fr ? 'fr-FR' : 'en-US' }).catch(() => {});
  game.replay = speak;
  game.current = fr && { en: () => { en.textContent = en.textContent ? '' : say.en; }, easier: () => { if (!say.simple) return false; say = { ...say, text: say.simple, simple: '' }; game.meanings[say.text] = say.en; reveal(); speak(); return true; } };
  $('f-easy').disabled = !fr || !say.simple;
  const off = audioOff(fr ? 'fr-FR' : 'en-US'); const min = Math.min(9500, 1100 + say.text.length * (off ? 66 : 34));
  await Promise.all([Promise.race([speak(), sleep(game.fast ? 5 : 17000)]), sleep(game.fast ? 5 : min)]);
  while (game.paused && game.gate === gate) await sleep(120);
  if (game.gate !== gate) return;
  reveal(); learn(typeof line.learn === 'function' ? line.learn(game.village) : line.learn);
  if (fr) recordCleanEncounters(game.st, say.text);
  await sleep(game.fast ? 0 : 450);
  if (game.gate !== gate) return;
  const note = NOTES[id]; if (ask && note && learning() && !game.k.noted[id] && (!note.when || note.when(game.village))) { await takeNote(id, note); if (game.gate !== gate) return; }
  game.gate = null;
  const s = encId && game.village.enc[encId];
  if (s?.state === 'on' && s.line < s.lines.length - 1) { const next = r1(s.t0 + s.line + 1); if (next > game.time) game.ff = { to: next, rate: 4, listen: true }; }
  else if (!encId) setTimeout(() => { if (game.listening === id) closeListen(); }, 2200);
}
function closeListen() { game.listening = null; game.paused = false; game.current = null; $('v-pause').textContent = '⏸'; show('v-listen', false); }
function stopListening() { game.gate = null; if (game.listening) { audio.stopVoice(); closeListen(); } show('v-cue', false); }

// « Tu notes quoi ? » : what you write in the notebook shows whether you followed
function takeNote(id, note) {
  return new Promise((done) => {
    const row = $('v-cue-choices'); row.innerHTML = ''; row.classList.add('stack'); show('v-cue-form', false); $('v-cue-title').textContent = t('noteQ');
    const order = [note.ok, ...note.no].map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    order.forEach((x) => { const b = document.createElement('button'); b.className = 'btn-secondary'; b.textContent = txt(x); b.onclick = () => {
      const ok = x === note.ok; game.k.noted[id] = ok ? 1 : -1; evidence(game.k, band() + 0.1, ok ? 1 : 0, 0.22); audio.playSfx(ok ? 'best' : 'bad'); if (ok) game.st.linguisticXp += 15;
      row.querySelectorAll('button').forEach((y) => { y.disabled = true; }); b.classList.add(ok ? 'choice-good' : 'choice-bad'); $('v-cue-title').textContent = ok ? t('noteOk') : t('noteNo', txt(note.ok));
      setTimeout(() => { show('v-cue', false); row.classList.remove('stack'); done(); }, game.fast ? 1 : ok ? 900 : 3200);
    }; row.append(b); });
    show('v-cue');
  });
}
// You have heard this line before. Say it before they do.
function sayItFirst(id, n, line, sp) {
  return new Promise((resolve) => {
    const gate = game.gate; const answer = txt(line.cue[0]); const end = (r) => { show('v-cue', false); resolve(r); }; const lv = band();
    $('v-cue-title').textContent = t('youKnow', sp.name); const input = $('v-cue-input'); input.value = ''; const row = $('v-cue-choices'); row.innerHTML = ''; row.classList.remove('stack');
    const good = (typed) => {
      game.k.said.push(keyOf(id, n)); game.st.linguisticXp += typed ? 25 : 15; evidence(game.k, typed ? 2.4 : 1.7, 1, typed ? 0.18 : 0.08); audio.playSfx('best');
      $('v-cue-title').textContent = t('stunned', sp.name); show('v-cue-form', false); row.innerHTML = '';
      [[t('smile'), 'go'], [t('talkTo', sp.name), 'talk']].forEach(([x, r]) => { const b = document.createElement('button'); b.className = 'btn-secondary'; b.textContent = x; b.onclick = () => end(r); row.append(b); });
      if (game.gate !== gate) end('go');
    };
    const bad = (el) => { audio.playSfx('bad'); evidence(game.k, 1.8, 0, 0.06); el?.classList.add('choice-bad'); $('v-cue-title').textContent = t('notQuite'); setTimeout(() => end('go'), game.fast ? 0 : 900); };
    const choices = () => { row.innerHTML = ''; [answer, ...line.cue.slice(1).map(txt)].sort((a, b) => a.length % 7 - b.length % 7 || a.localeCompare(b)).forEach((c) => { const b = document.createElement('button'); b.className = 'btn-secondary'; b.textContent = `« ${c} »`; b.onclick = () => (c === answer ? good(false) : bad(b)); row.append(b); }); };
    const typed = () => { const s = input.value.trim(); if (!s) return; const clean = (x) => x.replace(/[«».,!?…’']/g, ' ').replace(/\s+/g, ' ').trim(); (forgivingEquals(clean(s), clean(answer)) || clean(s).toLowerCase().includes(clean(answer).toLowerCase()) ? good(true) : bad()); };
    if (lv < 3) choices(); else { const b = document.createElement('button'); b.className = 'btn-ghost-sm'; b.textContent = t('showChoices'); b.onclick = choices; row.append(b); }
    $('v-cue-send').onclick = typed; input.onkeydown = (e) => { if (e.key === 'Enter') typed(); }; $('v-cue-skip').onclick = () => end('go');
    $('v-cue-mic').onclick = () => {
      const Rec = window.SpeechRecognition || window.webkitSpeechRecognition; if (!Rec) { input.focus(); return; }
      const rec = new Rec(); rec.lang = 'fr-FR'; $('v-cue-mic').textContent = '🔴'; rec.onresult = (e) => { input.value = e.results[0][0].transcript; typed(); }; rec.onend = () => { $('v-cue-mic').textContent = '🎤'; }; rec.start();
    };
    show('v-cue-form'); show('v-cue');
  });
}

// ---------- Talking ----------
function startTalk(id) {
  stopListening(); const v = game.village; if (!v.npcs[id]) return; const wasBusy = v.npcs[id].enc; const fr = isFr(id);
  v.act({ a: 'open', npc: id, scene: v.where(v.npcs[id]).scene || v.npcs[id].door?.[0] });
  game.seen = v.events.length; if (wasBusy) butterfly({ kind: 'cut', id: wasBusy });
  Object.assign(game, { talking: id, cost: 0, after: null, moveTo: null, then: null });
  const vous = npc(id).register === 'vous'; const nodes = {}; let count = 0;
  const choice = (x) => {
    const name = `r${++count}`; const w = learning() && WAYS[x.id]; const best = { tier: 'best', text: txt(x.say), why: w?.[3] || x.why };
    const c = { tier: x.tier || (fr ? 'good' : 'tap'), text: best.text + (x.cost >= 12 && game.k.costs[x.id] ? `  (⏱ ${x.cost} min)` : ''), en: SAYS[x.say] ? txt(SAYS[x.say]) : '', why: x.why, next: name, free: x.free, run: () => run(x, name) };
    if (w && (game.k.best[x.id] || 0) < 2) { c.text = best.text; c.label = txt(w[0]); c.ways = [best, w[1] && { tier: 'good', text: txt(w[1][0]), why: w[1][1] }, w[2] && { tier: 'bad', text: txt(w[2][0]), why: w[2][1] }].filter(Boolean); }
    x.choice = c; return c;
  };
  const list = (topics, leave = true) => { const l = topics.map(choice); if (leave && !topics.some((x) => x.then || x.retry || x.free || x.home)) l.push({ leave: true, tier: 'good', text: game.k.atConcert ? HUSH : fr ? (vous ? 'Je vous laisse. Bonne journée !' : 'Je te laisse. À plus tard !') : t('bye'), next: '__END_OPTIONAL__' }); return l; };
  const open = (name) => {
    const d = cfg().talk(v, knows, id, game.k); learn(d.learn); const say = voiced(d.open); (game.meanings ||= {})[say.text] = say.en;
    const cut = wasBusy && name === 'start' && !v.f.concert ? (fr ? (vous ? 'Oui ? Nous étions en train de parler… ' : 'Oui ? On était en train de parler… ') : t('busy1')) : '';
    const node = { mood: d.mood, text: cut + say.text, glossary: gloss(d.g), help: say };
    if (d.check) { const c = d.check; node.check = c; const next = `q${++count}`; const mk = (text, ok) => ({ tier: ok ? 'best' : 'bad', text, check: c, why: c.why, next, run: () => { game.k.checks[c.id] = ok; open(next); } }); node.choices = [mk(c.ok, true), ...c.no.map((x) => mk(x, false)), mk("Honestly? I didn't catch that.", false)]; }
    else if (d.topics.length) node.choices = list(d.topics); else node.end = true;
    nodes[name] = node;
  };
  const run = (x, name) => {
    const way = x.choice.picked; if (way?.tier === 'best') game.k.best[x.id] = (game.k.best[x.id] || 0) + 1;
    v.act({ a: 'topic', npc: id, id: x.id, say: x.say }); if (x.fx && x.fx !== x.id) v.act({ a: 'topic', npc: id, id: x.fx });
    game.seen = v.events.length; game.cost += x.until ? Math.max(3, x.until - game.time) : x.cost || 1; if (x.cost >= 12) game.k.costs[x.id] = true;
    learn(x.learn); if (x.cutscene) game.after = x.cutscene; if (x.move) game.moveTo = x.move; if (x.home) game.then = goHome; if (x.shop) game.then = () => openShop(x.shop); if (x.cafe) game.then = openCafe; if (x.watch) game.then = () => openNotebook('agenda', 11 * 60);
    const say = voiced(x.reply); (game.meanings ||= {})[say.text] = say.en; const node = { mood: x.mood || 'warm', text: say.text, glossary: gloss(x.g), help: say };
    if (x.more) node.choices = list(x.more, false); else if (x.end) { node.end = true; node.noFree = Boolean(x.shop || x.cafe || x.move); } else if (x.then || x.retry) { open(`${name}q`); node.next = `${name}q`; }
    else { const d = cfg().talk(v, knows, id, game.k); if (d.topics.length && !d.check) node.choices = list(d.topics); else node.end = true; }
    nodes[name] = node;
  };
  open('start'); dialogue.startScene({ id: `f_${id}`, npcId: id, startNode: 'start', advancesMinutes: 0, nodes });
}
function endTalk() {
  if (!game.talking) return; const id = game.talking; game.talking = null; const cost = Math.max(1, r1(game.cost)); const { after: cut, moveTo: move, then } = game;
  game.village.act({ a: 'close', npc: id, cost });
  const finish = () => { if (move) game.view.enterScene(move[0], move[1], move[2], true); if (cut) playCut(cut); then?.(); save(); };
  wait(game.time + cost, { busy: true, rate: cost / Math.min(2.6, 0.5 + cost * 0.13), done: finish });
}
function goHome() { wait(19 * 60 + 30, { busy: true, rate: 130, done: () => { game.view.enterScene('home', 980, 520, true); save(); } }); }

// ---------- The backpack ----------
function carried() {
  const v = game.village, i = v.items;
  if (game.act === 'tuesday') return [['⌚', 'Your watch', 'It goes back to any minute since you woke up.'], ['📱', 'Your phone', 'Fully charged, for now.']];
  return [
    i.capo === 'player' && ['🎸', knows.has('capo_lost') || knows.has('song') ? 'Le capodastre de Julien, et sa partition' : 'Une pince en laiton, et une partition', "Julien's capo (a clip for his guitar) and his sheet music"],
    i.colis === 'player' && ['📬', 'Le colis de {E}', "{E}'s parcel"],
    ...(v.f.cadeau_donne ? [] : basket(v).map((x) => ['🧺', PRODUCTS[x].name, PRODUCTS[x].en])),
    v.f.adapter ? ['🔌', "L'adaptateur de Sabine", "Sabine's adapter: your phone works again"] : ['📱', 'Ton téléphone, sans batterie', 'Your phone, with no battery: you need an adapter'],
    ['💶', `${purse(v)} €`, v.f.adapter ? 'Your money' : 'Your money: cash only, until your phone works'],
    ['⌚', 'Ta montre', 'Your watch']
  ].filter(Boolean);
}
function openBag() {
  const box = document.createElement('div'); box.className = 'f-shop';
  for (const [icon, name, en] of carried()) { const d = document.createElement('div'); d.className = 'f-item'; d.innerHTML = '<strong></strong><em></em><small></small>'; d.children[0].textContent = `${icon} ${txt(name)}`; d.children[2].textContent = txt(en); if (ui.lang === 'fr') { d.children[2].dataset.en = '1'; if (band() > 1) d.children[2].className = 'hidden'; } box.append(d); }
  const p = document.createElement('p'); p.className = 'f-purse'; p.textContent = ui.lang === 'fr' ? 'Quand tu reviens en arrière, les objets retournent à leur place.' : 'When you go back in time, things go back where they were.'; box.append(p);
  card(ui.lang === 'fr' ? '🎒 Ton sac' : '🎒 Your backpack', box);
}

// ---------- At the stall ----------
function openShop(id) {
  const v = game.village, shop = SHOPS[id]; if (!shop.open(v)) return; const mine = new Set(); let en = band() === 1; const fr = npc(id);
  const say = (text) => audio.speak({ text, voiceName: fr.voiceName, gender: fr.gender, lang: 'fr-FR' }).catch(() => {});
  const total = () => [...mine].reduce((s, x) => s + PRODUCTS[x].price, 0);
  const draw = () => {
    const box = document.createElement('div'); box.className = 'f-shop'; const left = purse(v) - total();
    for (const [pid, p] of Object.entries(PRODUCTS)) {
      if (p.shop !== id) continue; const had = basket(v).includes(pid), gone = !had && !inStock(v, pid);
      const b = document.createElement('button'); b.className = 'f-item'; b.dataset.item = pid; b.disabled = had || gone || (!mine.has(pid) && p.price > left); b.setAttribute('aria-pressed', mine.has(pid));
      b.innerHTML = '<strong></strong><em></em><span></span><small></small>'; b.children[0].textContent = p.name; b.children[1].textContent = had ? 'dans ton panier' : gone ? (p.soon?.(v) ? 'pas encore cuite' : 'il n’y en a plus') : `${p.price} €`; b.children[2].textContent = p.text; b.children[3].textContent = en ? p.en : '';
      b.onclick = () => { if (mine.delete(pid)) audio.playSfx('tap'); else { mine.add(pid); say(`${p.name}. Et avec ceci ?`); } draw(); }; box.append(b);
    }
    const foot = document.createElement('p'); foot.className = 'f-purse'; foot.textContent = `${mine.size ? `Ça fait ${total()} €. ` : ''}Il te reste ${left} €${v.f.adapter ? '.' : ' en liquide : ton téléphone n’a plus de batterie.'}`; box.append(foot);
    const tr = [en ? 'Sans l’anglais' : 'EN', () => { en = !en; if (en) evidence(game.k, game.k.lv, 0, 0.04); draw(); }];
    if (!mine.size) { card(`🧺 ${shop.title}`, box, [tr, ['Rien pour l’instant, merci.', null]]); return; }
    if (!learning()) { card(`🧺 ${shop.title}`, box, [tr, ['Laisser', null], [CLOSING[0].text(shop.vous), () => pay()]]); return; }
    const how = document.createElement('div'); how.className = 'f-levels'; const q = document.createElement('p'); q.className = 'f-how'; q.textContent = t('howSay'); how.append(q);
    order.forEach((c) => { const b = document.createElement('button'); b.className = 'btn-secondary'; b.textContent = c.text(shop.vous); b.onclick = () => { evidence(game.k, c.tier === 'bad' ? 1.5 : 2, c.tier === 'best' ? 1 : c.tier === 'good' ? 0.45 : 0, 0.06); show('v-card', false); pay(c); }; how.append(b); }); box.append(how);
    card(`🧺 ${shop.title}`, box, [tr, ['Laisser', null]]);
  };
  const order = CLOSING.map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const pay = (c) => {
    const sum = total(); v.act({ a: 'open', npc: id, scene: v.where(v.npcs[id]).scene }); for (const x of mine) v.act({ a: 'topic', npc: id, id: `buy_${x}`, say: PRODUCTS[x].name }); v.act({ a: 'close', npc: id, cost: 1 }); game.seen = v.events.length;
    audio.playSfx(c?.tier || 'best'); say(`Ça fait ${sum} euro${sum > 1 ? 's' : ''}, s'il ${shop.vous ? 'vous' : 'te'} plaît. Merci, bonne journée !`); toast([...mine].map((x) => PRODUCTS[x].name).join(', '), `🧺 Ton panier · −${sum} €`); save();
    if (c) { const p = document.createElement('p'); p.textContent = `${t(`${c.tier}Label`)}. ${c.why}`; const body = [p]; if (c.tier !== 'best') { const n = document.createElement('p'); n.textContent = t('naturally', CLOSING[0].text(shop.vous)); body.push(n); } card(`« Merci, bonne journée ! »`, body); }
  };
  draw();
}

// ---------- A table at the café ----------
function bilingual([fr, en]) { const p = document.createElement('p'); french(p, txt(fr)); const s = document.createElement('small'); s.textContent = txt(en); s.dataset.en = '1'; if (band() > 1) s.className = 'hidden'; p.append(s); return p; }
function openCafe() {
  const v = game.village, lucas = npc('lucas'); if (v.npcs.lucas.scene !== 'cafe_cornieres' || game.time >= 19 * 60) { openWait(); return; }
  Object.assign(game.view.hero, { x: 930, y: 610 }); let pick = null, en = band() === 1;
  const say = (x) => audio.speak({ text: txt(x), voiceName: lucas.voiceName, gender: lucas.gender, lang: 'fr-FR' }).catch(() => {}); say(ASK[0]);
  const order = ORDER.map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const draw = () => {
    const box = document.createElement('div'); box.className = 'f-shop'; box.append(bilingual([`Lucas : « ${ASK[0]} »`, ASK[1]]));
    for (const [id, d] of Object.entries(DRINKS)) {
      if (pick && pick !== id) continue; // one drink chosen: make room for how to order it
      const b = document.createElement('button'); b.className = 'f-item'; b.dataset.item = id; b.disabled = d.price > purse(v); b.setAttribute('aria-pressed', pick === id); b.innerHTML = '<strong></strong><em></em><span></span><small></small>';
      b.children[0].textContent = d.name; b.children[1].textContent = d.price ? `${d.price} €` : 'gratuit'; b.children[2].textContent = d.text; b.children[3].textContent = en ? d.en : ''; b.onclick = () => { pick = pick ? null : id; audio.playSfx('tap'); draw(); }; box.append(b);
    }
    const foot = document.createElement('p'); foot.className = 'f-purse'; foot.textContent = `Il te reste ${purse(v)} €.`; box.append(foot);
    const tr = [en ? 'Sans l’anglais' : 'EN', () => { en = !en; if (en) evidence(game.k, game.k.lv, 0, 0.04); draw(); }]; const out = pick ? ['← Autre chose', () => { pick = null; draw(); }] : ['Juste m’asseoir', openWait];
    if (!pick) { card('☕ Une table en terrasse', box, [tr, out]); return; }
    if (!learning()) { card('☕ Une table en terrasse', box, [tr, out, [ORDER[0].text(DRINKS[pick]), () => drink()]]); return; }
    const how = document.createElement('div'); how.className = 'f-levels'; const q = document.createElement('p'); q.className = 'f-how'; q.textContent = t('howSay'); how.append(q);
    order.forEach((c) => { const b = document.createElement('button'); b.className = 'btn-secondary'; b.textContent = c.text(DRINKS[pick]); b.onclick = () => { evidence(game.k, c.tier === 'bad' ? 1.5 : 2, c.tier === 'best' ? 1 : c.tier === 'good' ? 0.45 : 0, 0.06); show('v-card', false); drink(c); }; how.append(b); }); box.append(how);
    card('☕ Une table en terrasse', box, [tr, out]);
  };
  const drink = (c) => {
    v.act({ a: 'topic', npc: 'lucas', id: `cafe_${pick}` }); audio.playSfx(c?.tier || 'best'); const d = DRINKS[pick];
    const stuck = game.k.rewinds >= 3 || Object.values(game.k.missed || {}).some(Boolean); const x = tip(v, knows, stuck); const s = serve(v);
    game.k.lead = x.until ? { fr: x.fr, until: x.until } : null; say(`${s[0]} ${x.fr}`); const body = [bilingual([`Lucas : « ${s[0]} ${x.fr} »`, `${s[1]} ${x.en}`])];
    if (c) { const p = document.createElement('p'); p.textContent = `${t(`${c.tier}Label`)}. ${c.why}`; body.push(p); if (c.tier !== 'best') { const n = document.createElement('p'); n.textContent = t('naturally', ORDER[0].text(d)); body.push(n); } }
    const stay = (m) => () => { goal(); save(); wait(game.time + m, m > 5 ? {} : { busy: true, rate: 2 }); };
    card(`☕ ${d.name}`, body, [['Boire vite et repartir', stay(2)], ['Rester un peu (10 min)', stay(10)]]);
  };
  draw();
}

// ---------- Painted cutscenes of Thursday ----------
const painted = (n) => `./assets/scenes/${n}.webp?v=14`;
const caption = (s) => { const en = cardEn(s); return txt(s) + (en && band() === 1 ? `\n(${txt(en)})` : ''); };
const CUT = {
  smitten: ['smitten_elodie', [['PLACE DES CORNIÈRES', '{E} disparaît sous les arcades, puis se retourne, une demi-seconde.'], ['JEUDI MATIN', "Le bruit du marché s'éloigne. Ton café refroidit. Tu connais ce genre de matin : celui qu'on voudrait revivre. Toi, justement, tu peux."]]],
  encore: ['concert_encore', [['19H30 · ÉGLISE SAINT-DOMINIQUE', 'Après le dernier morceau, Julien reste seul sur scène. Il pose une petite pince en laiton sur sa guitare. Au troisième rang, {E} relève la tête.']]],
  courtyard: ['courtyard_arrival', [['RUE DE LA JUSTICE', 'La porte en bois grince un peu. Derrière : des guirlandes, un feu, et quelques amis qui parlent à voix basse.']]],
  finale: ['courtyard_finale', [['JEUDI SOIR', "Les bougies s'éteignent une à une. Ta montre est dans ta poche, et pour une fois, tu n'as aucune envie d'y toucher."]]]
};
function playCut(name, before = [], after = []) {
  const [old, text] = CUT[name]; const panels = (getChapter1Cutscene(old, game.st) || []).slice(0, text.length).map((p, i) => ({ ...p, kicker: text[i][0], caption: caption(text[i][1]), buttonLabel: 'Continuer →' }));
  $('cutscene-skip-btn').textContent = t('skip'); cutscenes.play({ panels: [...before, ...panels, ...after], onDone: () => { if (name === 'encore') afterConcert(); } });
}
// Sit down next to somebody. Before the concert you overhear them; between two songs, they talk to you.
function chooseSeat() {
  const v = game.village; if (game.time >= 1170) return; const here = neighbours(v); const who = Object.keys(SEATS);
  const box = document.createElement('div'); box.className = 'f-levels'; const p = paragraph(txt(SEAT_Q), SEAT_Q); box.append(p);
  who.forEach((id) => { const b = document.createElement('button'); b.className = 'btn-secondary'; b.textContent = npc(id).name + (here.includes(id) ? '' : ' (arrive bientôt)'); b.onclick = () => { show('v-card', false); sit(id); save(); wait(1170, { rate: 2.4 }); }; box.append(b); });
  card('🪑 Une place', box, [[t('cancel'), null]]);
}
const SEAT_Q = 'À côté de qui est-ce que tu t’assieds ? Entre deux chansons, on se parle tout bas.';
function sit(id) { game.k.seat = id; game.view.cancelAutoWalk(); [game.view.hero.x, game.view.hero.y] = SEATS[id]; }
function concert() {
  if (game.view.sceneId !== 'eglise_interieur') return; stopListening(); game.ff = null; show('v-ff', false);
  const v = game.village, place = '19H30 · ÉGLISE SAINT-DOMINIQUE', here = neighbours(v); const hero = game.view.hero; const far = (id) => { const n = v.npcs[id]; return Math.hypot(n.x - hero.x, n.y - hero.y); };
  const seat = here.includes(game.k.seat) ? game.k.seat : here.sort((a, b) => far(a) - far(b))[0]; game.k.seat = null;
  const panel = (raw, x = {}) => ({ image: painted('eglise_interieur'), motion: 'kb-zoom-in', kicker: place, caption: caption(raw), buttonLabel: 'Continuer →', ...x });
  const start = [panel(v.f.discours === 'court' ? "Henri monte sur l'estrade. « Merci d'être là. » Et il s'assied. Toute l'église applaudit." : "Henri monte sur l'estrade et déplie six pages. Au premier rang, quelqu'un s'endort à la troisième.", { motion: 'kb-pan-right' }),
    panel('La guitare commence, toute seule. Puis le violoncelle, puis une voix. Plus personne ne bouge.', { fx: 'concert_glow', sfx: 'concert_chord' })];
  if (seat) start.push(panel('Entre deux chansons, tout le monde tousse un peu. Quelqu’un se penche vers toi.'));
  const name = seat ? npc(seat).name : 'Quelqu’un';
  const end = () => {
    if (v.f.encore) { playCut('encore', [], [panel(`Toute l'église se lève. ${name} a les larmes aux yeux, et toi aussi, un peu.`)]); return; }
    cutscenes.play({ panels: [panel("La guitare, le violoncelle, une voix. C'est beau, et c'est court. Quand le public réclame une autre chanson, Julien secoue la tête et range sa guitare. Deux rangs devant toi, {E} regarde l'heure."), panel(`« C'est déjà fini ? » murmure ${name}. Les gens attendent encore un peu, puis ils se lèvent.`)], onDone: () => { learn('no_encore'); afterConcert(); } });
  };
  $('cutscene-skip-btn').textContent = t('skip');
  cutscenes.play({ panels: start, onDone: () => { if (!seat) { end(); return; } game.k.atConcert = seat; startTalk(seat); game.then = () => { game.k.atConcert = null; end(); }; } });
}
function afterConcert() {
  game.view.enterScene('place_cornieres', 610, 600, true);
  const go = (who) => () => { game.walk = who; wait(20 * 60 + 46, { busy: true, rate: 30 }); };
  card(t('walkTitle'), 'Tout le monde sort doucement. On parle dans le noir, et c’est facile de marcher à côté de quelqu’un. Avec qui ?', [[txt(t('alone')), go(null)], ...['mathilde', 'elodie', 'julien', 'talia'].map((id) => [npc(id).name, go(id)])]);
}

// ---------- Moving around ----------
game.usePortal = (p) => {
  if (p.targetScene === 'soiree_maison' && !(invited(game.village) && game.time >= 1261)) { audio.playSfx('bad'); toast(game.time > 1261 ? 'La porte reste fermée ce soir.' : 'Une lourde porte en bois. Fermée.', '🔒'); return; }
  stopListening(); const first = p.targetScene === 'soiree_maison' && !game.k.court;
  const go = () => { game.view.enterScene(p.targetScene, p.spawnX, p.spawnY, true); if (p.targetScene === 'soiree_maison') welcome(first); goal(); };
  let to = game.time + (p.travelMinutes || 1) * 0.5;
  if (p.targetScene === 'soiree_maison') { const c = Village.replay(game.world, day(), game.village.log.map((a) => ({ ...a })), game.time); while (c.t < to || (!allThere(c) && c.t < 1282)) c.tick(); to = c.t; } // you push the door when they are all there
  wait(to, { busy: true, rate: Math.max(8, (to - game.time) / 1.6), done: go });
};
function welcome(first) { if (!game.village.f.arrivee) game.village.act({ a: 'topic', npc: 'claire', id: 'arrivee' }); save(); if (first) { game.k.court = true; playCut('courtyard'); } }
const travelCost = (to) => Math.max(1, Math.round((game.village.route(game.view.sceneId, to) || []).reduce((s, p) => s + (p.travelMinutes || 1) * 0.5 + 1, 0)));
function openMap() {
  const wrap = $('v-map'), list = $('v-map-list'); wrap.innerHTML = ''; list.innerHTML = ''; show('v-map', game.act === 'thursday'); $('v-map-title').textContent = game.act === 'thursday' ? '🗺️ Monpazier' : '🗺️ Around home';
  Object.entries(cfg().pins).forEach(([id, [x, y]], i) => {
    const s = game.world.scenes[id]; const here = id === game.view.sceneId; const cost = here ? 0 : travelCost(id);
    const go = () => { show('v-modal-map', false); stopListening(); const z = game.world.zones.find((q) => q.sceneId === id); wait(game.time + cost, { busy: true, rate: 7, done: () => { game.view.enterScene(id, z?.x ?? s.width / 2, z?.y ?? s.height * 0.8, true); goal(); } }); };
    const pin = document.createElement('button'); pin.className = 'v-pin'; pin.style.left = `${x}%`; pin.style.top = `${y}%`; pin.textContent = i + 1; pin.title = s.shortName; pin.disabled = here; pin.onclick = go;
    const row = document.createElement('button'); row.className = 'v-dest'; row.disabled = here; row.onclick = go; row.dataset.scene = id; row.innerHTML = '<i></i><span></span><small></small>'; row.children[0].textContent = i + 1; row.children[1].textContent = s.shortName; row.children[2].textContent = here ? t('here') : `${cost} ${t('min')}`;
    row.onmouseenter = () => pin.classList.add('hot'); row.onmouseleave = () => pin.classList.remove('hot'); wrap.append(pin); list.append(row);
  });
  show('v-modal-map');
}
function hotspot(hs) {
  const v = game.village; audio.playSfx('tap');
  if (hs.id === 'capo' && !['capo_lost', 'song', 'capo_bench', 'capo_sabine'].some(knows.has)) { learn('metal'); card('🔩 Sur le banc', 'Un petit morceau de métal, posé sur une feuille. Quelqu’un a dû l’oublier. Tu ne sais pas à qui il est, alors tu le laisses là.'); }
  else if (hs.id === 'colis' && !['parcel_wait', 'parcel_found'].some(knows.has)) { learn('paquet'); card('📦 Entre les câbles', 'Un petit paquet, coincé entre deux câbles. Il n’est pas à toi, et personne ne t’en a parlé. Tu le laisses là.'); }
  else if (hs.id === 'capo') { v.act({ a: 'take', item: 'capo', scene: 'carreyrou' }); learn('capo_bench'); card('🎸 Sur le banc', txt('Une petite pince en laiton, posée sur une partition. En haut, au crayon : « Rappel — pour {E} ».')); }
  else if (hs.id === 'colis') { v.act({ a: 'take', item: 'colis', scene: game.view.sceneId }); learn('parcel_found'); card('📬 Un petit colis', txt("Il est coincé entre deux câbles. L'étiquette est un peu déchirée, mais on lit encore : « {E} — Atelier, rue Notre-Dame ».")); }
  else if (hs.id === 'atelier') knock(); else if (hs.id === 'gite') openSleep(); else if (hs.id === 'siege') chooseSeat();
  else if (hs.id === 'table') openCafe(); else if (hs.id === 'banc') openWait(); else if (hs.id === 'mirror') wardrobe(); else if (hs.id === 'bed') bedtime();
  else { learn(hs.learn); card(`${hs.icon} ${hs.label}`, txt(hs.text)); }
}
function knock() {
  const v = game.village; const e = v.npcs.elodie;
  if (e.scene || game.time >= 19 * 60) { card("🚪 L'atelier", "C'est fermé à clé. Personne ne répond."); return; }
  if (v.items.colis !== 'player') { card("🚪 L'atelier", txt("Tu entends une radio, et quelqu'un qui fredonne. Un mot est collé sur la porte : « Je travaille ! Merci de ne pas déranger — sauf si vous apportez mon colis. »"), [['Ne pas déranger', () => learn('parcel_wait')]]); return; }
  startTalk('elodie');
}
function wardrobe() {
  const box = document.createElement('div'); box.className = 'f-outfits'; const fem = game.st.playerGender === 'female'; const fr = ui.lang === 'fr';
  for (const [id, en, f] of [['travel', 'For the road', 'Voyage'], ['market', 'Market day', 'Jour de marché'], ['evening', 'Evening', 'Soirée']]) {
    const b = document.createElement('button'); b.innerHTML = '<img alt="" /><span></span>'; b.firstChild.src = `./assets/sprites/${fem ? `hero_f_${id}` : id === 'travel' ? 'hero_idle' : `hero_m_${id}`}.webp?v=14`; b.lastChild.textContent = fr ? f : en; b.setAttribute('aria-pressed', game.st.heroOutfit === id);
    b.onclick = () => { game.st.heroOutfit = id; box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); audio.playSfx('wardrobe'); save(); }; box.append(b);
  }
  card(fr ? '🪞 Ta tenue' : '🪞 What to wear', box);
}

// ---------- Notebook ----------
function openNotebook(tab = 'agenda', preset = null) {
  stopListening(); document.querySelectorAll('[data-vtab]').forEach((b) => b.classList.toggle('active', b.dataset.vtab === tab)); ['agenda', 'missions', 'facts', 'scenes', 'french'].forEach((x) => show(`v-tab-${x}`, x === tab));
  show('v-hint-text', false); renderAgenda(); renderMissions(); renderFacts(); renderScenes(); renderFrench(); setDial(preset ?? Math.round(game.time)); show('v-modal-book');
}
const COLS = 56;
function renderAgenda() {
  const g = $('v-agenda'); g.innerHTML = ''; const head = document.createElement('div'); head.className = 'v-row v-head'; head.innerHTML = '<span></span>';
  for (let c = 0; c < COLS; c += 4) { const s = document.createElement('i'); s.style.gridColumn = `${c + 2} / span 4`; s.textContent = fmt(570 + c * 15).replace(/ [ap]\.m\./, ''); head.append(s); }
  g.append(head); const now = Math.floor((game.time - 570) / 15);
  for (const id of Object.keys(game.village.npcs)) {
    const row = document.createElement('div'); row.className = 'v-row'; const name = document.createElement('span'); name.textContent = npc(id).name.replace('Aunt ', ''); row.append(name); const seen = game.k.seen[id] || {};
    for (let c = 0; c < COLS; c++) {
      const b = document.createElement('button'); b.style.gridColumn = c + 2; const sc = seen[c]; const at = 570 + c * 15;
      if (sc) b.style.background = COLORS[sc]; b.title = `${npc(id).name}, ${fmt(at)} : ${sc ? game.world.scenes[sc].shortName : '?'}`; if (c === now) b.classList.add('now');
      if (Object.values(game.k.heard).some((h) => Math.floor((h.t - 570) / 15) === c && Object.values(h.lines).some((l) => l.who === id))) b.textContent = '👂';
      b.onclick = () => { setDial(Math.max(day().start, at)); $('v-cell').textContent = b.title; }; row.append(b);
    }
    g.append(row);
  }
  const lg = $('v-legend'); lg.innerHTML = ''; Object.keys(cfg().pins).forEach((s) => { const e = document.createElement('span'); e.innerHTML = `<i style="background:${COLORS[s]}"></i>`; e.append(game.world.scenes[s].shortName); lg.append(e); });
}
function setDial(m) {
  const d = $('v-dial'); d.min = day().start; d.max = day().end; d.value = m; m = Number(d.value); $('v-dial-label').textContent = clockLabel(m); const b = $('v-dial-go'); const now = Math.round(game.time);
  b.disabled = m === now || game.k.done; b.textContent = m < now ? t('back', fmt(m)) : m > now ? t('wait', fmt(m)) : t('now'); b.onclick = () => { show('v-modal-book', false); if (m < now) rewind(m); else wait(m); };
}
// Missions: what is open, what is settled today, and the minute you learned each thing, one click away
function renderMissions() {
  const el = $('v-missions'); el.innerHTML = ''; const fr = ui.lang === 'fr'; const list = game.act === 'thursday' ? missions(game.village, knows) : [];
  if (!list.length) { el.innerHTML = '<p class="modal-intro"></p>'; el.firstChild.textContent = t('noMissions'); return; }
  const jump = (m, label) => { const b = document.createElement('button'); b.className = 'btn-mini f-jump'; const now = Math.round(game.time); m = Math.max(day().start, Math.min(day().end, m)); b.disabled = m === now || game.k.done; b.textContent = `${m < now ? '⏪' : '⏩'} ${label || fmt(m)}`; b.onclick = () => { show('v-modal-book', false); if (m < now) rewind(m); else wait(m); }; return b; };
  for (const m of list) {
    const c = document.createElement('article'); c.className = `v-fact f-mission f-${m.state}`; const head = document.createElement('strong'); head.textContent = `${m.icon} ${txt(m.fr)}`; const tag = document.createElement('em'); tag.textContent = t(`m_${m.state}`); head.append(tag); c.append(head);
    if (m.state !== 'ok') { const n = Math.min(game.k.missed?.[m.ask] || 0, 3); const raw = n ? MISSED[m.ask][n - 1] : m.todo[0]; const en = n ? cardEn(raw) : m.todo[1]; const p = document.createElement('p'); french(p, txt(raw)); c.append(p); if (en) { const s = document.createElement('small'); if (band() === 1) s.textContent = txt(en); else { s.textContent = 'EN'; s.style.cursor = 'pointer'; s.onclick = () => { s.textContent = txt(en); }; } c.append(s); } }
    for (const id of m.found) { const f = cfg().facts[id], w = game.k.when?.[id] || heardWhen(id); const row = document.createElement('div'); row.className = 'f-clue'; const at = document.createElement('time'); at.textContent = w ? fmt(w.t) : '–'; const x = document.createElement('span'); x.textContent = `${f[0]} ${txt(f[1])}${w?.scene && game.world.scenes[w.scene] ? ` · ${game.world.scenes[w.scene].shortName}` : ''}`; x.title = txt(f[2]); row.append(at, x); if (w) row.append(jump(Math.floor(w.t) - 1)); c.append(row); }
    el.append(c);
  }
}
// Games saved before missions existed: find the scene in which you heard it
function heardWhen(id) { for (const e of day().encounters) { const h = game.k.heard[e.id]; if (h && Array.isArray(e.lines) && e.lines.some((l, i) => l.learn === id && h.n[i])) return { t: h.t, scene: h.scene }; } return null; }
function renderFacts() {
  const el = $('v-facts'); el.innerHTML = ''; const facts = game.k.facts.filter((id) => cfg().facts[id]);
  if (!facts.length) { el.innerHTML = '<p class="modal-intro"></p>'; el.firstChild.textContent = t('noFacts'); }
  if (game.act === 'thursday') { const c = document.createElement('article'); c.className = 'v-fact'; const b = document.createElement('strong'); b.textContent = '🧺 Ton panier'; const p = document.createElement('p'); p.textContent = `${basket(game.village).map((x) => PRODUCTS[x].name).join(', ') || 'Vide'}. Il te reste ${purse(game.village)} €.`; c.append(b, p); el.append(c); }
  const gaps = game.act === 'thursday' ? Object.keys(game.k.missed || {}).filter((c) => game.k.missed[c] && MISSED[c]) : [];
  if (gaps.length) { const c = document.createElement('article'); c.className = 'v-fact f-missed'; const b = document.createElement('strong'); b.textContent = t('missedTitle'); c.append(b); gaps.forEach((g) => { const q = paragraph(txt(question(g)), question(g)); const e = q.querySelector('small.hidden'); if (e) { const full = e.textContent; e.textContent = 'EN'; e.className = ''; e.style.cursor = 'pointer'; e.onclick = () => { e.textContent = full; }; } c.append(q); }); el.append(c); }
  facts.reverse().forEach((id) => { const f = cfg().facts[id]; const c = document.createElement('article'); c.className = 'v-fact'; const b = document.createElement('strong'); b.textContent = `${f[0]} ${txt(f[1])}`; const p = document.createElement('p'); if (ui.lang === 'fr') french(p, txt(f[2])); else p.textContent = txt(f[2]); c.append(b, p);
    if (ui.lang === 'fr' && FACTS_EN[id]) { const s = document.createElement('small'); if (band() === 1) s.textContent = txt(FACTS_EN[id]); else { s.textContent = 'EN'; s.style.cursor = 'pointer'; s.onclick = () => { s.textContent = txt(FACTS_EN[id]); }; } c.append(s); } el.append(c); });
}
function renderScenes() {
  const el = $('v-scenes'); el.innerHTML = ''; const all = Object.entries(game.k.heard).sort((a, b) => a[1].t - b[1].t); if (!all.length) { el.innerHTML = '<p class="modal-intro"></p>'; el.firstChild.textContent = t('noScenes'); }
  all.forEach(([id, h]) => {
    const d = document.createElement('details'); d.className = 'v-scene'; const s = document.createElement('summary'); const star = game.k.said.some((x) => x.startsWith(`${id}:`)) ? ' ✨' : ''; const ok = game.k.noted[id] === 1 ? ' 📓' : '';
    s.textContent = `${fmt(h.t)} · ${txt(h.title)}${h.whole ? '' : t('incomplete')}${ok}${star}`; d.append(s);
    Object.values(h.lines).forEach((l) => { const fr = isFr(l.who); const p = document.createElement('p'); const b = document.createElement('button'); b.className = 'btn-mini'; b.textContent = '🔊'; b.onclick = () => audio.speak({ text: l.text, voiceName: npc(l.who).voiceName, gender: npc(l.who).gender, lang: fr ? 'fr-FR' : 'en-US' }); const n = document.createElement('b'); n.textContent = ` ${npc(l.who).name} : `; const x = document.createElement('span'); if (fr) french(x, l.text, l.g); else x.textContent = l.text; p.append(b, n, x);
      if (fr && l.en) { const e = document.createElement('button'); e.className = 'btn-mini'; e.textContent = 'EN'; e.onclick = () => { const q = document.createElement('small'); q.textContent = ` ${l.en}`; e.replaceWith(q); }; p.append(' ', e); } d.append(p); });
    el.append(d);
  });
}
const LEVELS = { en: { 0: '🎚️ Adjusts to me', 1: 'Gentle', 2: 'Natural, with help', 3: 'As they really speak' }, fr: { 0: "🎚️ S'adapte à moi", 1: 'Doucement', 2: 'Naturel, avec de l’aide', 3: 'Comme chez eux' } };
const ABOUT = { en: { 1: 'Simpler sentences, slower voices, text shown right away.', 2: 'Real sentences, a little slower. Only the hard words are shown until the line is over.', 3: 'Full speed, sound first. You ask for the text if you need it.' }, fr: { 1: 'Des phrases plus simples, des voix plus lentes, le texte tout de suite.', 2: "Les vraies phrases, un peu plus lentes. D'abord, tu ne vois que les mots difficiles.", 3: "À vitesse normale, le son d'abord. Tu demandes le texte si tu en as besoin." } };
function renderFrench() {
  const el = $('f-french'); el.innerHTML = ''; const k = game.k, fr = ui.lang === 'fr'; const L = LEVELS[ui.lang];
  const add = (tag, text, cls = '') => { const e = document.createElement(tag); e.textContent = text; e.className = cls; el.append(e); return e; };
  add('strong', fr ? `Les gens te parlent : ${L[band()].toLowerCase()}` : `People speak to you: ${L[band()].toLowerCase()}`); add('p', ABOUT[ui.lang][band()], 'v-cell');
  const bar = add('div', '', 'f-bar'); bar.innerHTML = `<i style="width:${Math.round((k.lv - 1) * 50)}%"></i>`;
  const row = add('div', '', 'f-lv'); [0, 1, 2, 3].forEach((n) => { const b = document.createElement('button'); b.className = 'btn-secondary'; b.textContent = L[n]; b.setAttribute('aria-pressed', (k.pin || 0) === n); b.onclick = () => { k.pin = n || null; save(); renderFrench(); }; row.append(b); });
  add('strong', fr ? 'Quand tu reviens en arrière' : 'When you go back in time');
  const pair = (rows, on, set) => { const r = add('div', '', 'f-lv'); rows.forEach(([m, x]) => { const b = document.createElement('button'); b.className = 'btn-secondary'; b.textContent = x; b.setAttribute('aria-pressed', on === m); b.onclick = () => { set(m); save(); goal(); renderFrench(); }; r.append(b); }); };
  pair([[false, fr ? '↻ Ce que j’ai déjà fait recommence tout seul' : '↻ What I already did happens by itself'], [true, fr ? '💪 Je refais tout moi-même' : '💪 I redo everything myself']], Boolean(k.redo), (m) => { k.redo = m; if (m) k.echo = []; });
  add('strong', fr ? 'Quand je parle' : 'When I talk');
  pair([['learn', fr ? '💬 Je choisis comment le dire' : '💬 I choose how to say it'], ['story', fr ? '📖 Moins d’exercices' : '📖 Fewer exercises']], k.mode, (m) => { k.mode = m; });
  const ok = Object.values(k.noted).filter((x) => x === 1).length, n = Object.keys(k.noted).length, w = k.ways || { best: 0, good: 0, bad: 0 }; const total = w.best + w.good + w.bad;
  add('p', fr ? `📓 ${ok} notes justes sur ${n} · ✨ ${w.best} réponses naturelles sur ${total} · 🗣️ ${k.said.length} répliques dites avant les autres` : `📓 ${ok} of ${n} notes right · ✨ ${w.best} of ${total} answers the natural way · 🗣️ ${k.said.length} lines said before they were`);
  const words = Object.values(game.st.flaggedVocab || {}); add('strong', fr ? `Mes mots (${words.length})` : `My words (${words.length})`); if (!words.length) add('p', fr ? 'Clique sur un mot dans une phrase pour le garder ici.' : 'Click a word in any French sentence to keep it here.', 'v-cell');
  const box = add('div', '', 'f-words'); words.reverse().forEach((x) => { const d = document.createElement('div'); const b = document.createElement('b'); b.textContent = `${x.word} ${x.mastered ? '🌟' : '●'.repeat(x.mastery || 0) + '○'.repeat(3 - (x.mastery || 0))}`; const m = document.createElement('span'); m.textContent = ` ${x.meaning}`; d.append(b, m); box.append(d); });
}
function openWait() { const now = game.time; card(t('waitTitle'), t('waitBody'), [[t('cancel'), null], ...[15, 30, 60].map((m) => [`+${m} min`, () => wait(now + m)])]); }

function rewind(m) {
  stopListening(); game.ff = null; show('v-ff', false); const from = Math.round(game.time); game.k.rewinds++; const old = game.village.log;
  const k = game.k; if (game.act === 'thursday') { const late = Math.min(from, from >= 1170 ? 1268 : 1165); if (from - m >= 10 && late > (k.resume?.t || 0)) k.resume = { t: late, here: late === from || from < 1170 ? [game.view.sceneId, Math.round(game.view.hero.x), Math.round(game.view.hero.y)] : ['place_cornieres', 610, 600] }; if (k.resume?.t <= m) k.resume = null; }
  if (carriesOn()) game.k.echo = [...groups(old.filter((a) => a.t >= m - 1e-6)), ...game.k.echo].sort((a, b) => a.t - b.t);
  audio.playTimeRewindTransitionSfx();
  playRewindAnimation(from, m, fmt(m), () => {
    load(old.filter((a) => a.t < m - 1e-6), m); const keys = Object.keys(game.trace).map(Number).filter((x) => x <= m).sort((a, b) => a - b); const [sc, x, y] = game.trace[keys.at(-1)] || cfg().start;
    Object.keys(game.trace).forEach((q) => { if (Number(q) > m) delete game.trace[q]; }); game.view.enterScene(sc, x, y, true); goal(); save();
  }, ui.lang);
  $('rewind-fx-label').textContent = t('rewinding', fmt(m)); $('rewind-fx-sub').textContent = t('remember');
}
function load(log, m) {
  // A conversation that had already begun before this minute is closed again, politely
  const open = log.filter((a) => a.a === 'open').length - log.filter((a) => a.a === 'close').length; const clean = log.map((a) => ({ ...a })); if (open > 0) clean.push({ a: 'close', npc: clean.findLast((a) => a.a === 'open').npc, cost: 0, t: Math.max(clean.at(-1).t, r1(m - TICK)) });
  game.village = Village.replay(game.world, day(), clean, m); game.time = game.village.t; game.seen = game.village.events.length; game.st.day.clockMinutes = Math.round(m); game.st.day.dayFlags.invited_to_soiree = Boolean(invited(game.village)); game.band = null;
  if (game.view) for (const [id, rt] of Object.entries(game.view.npcRuntime)) if (!game.village.npcs[id]) rt.sceneId = null;
}

// ---------- Nights ----------
function bedtime() {
  if (!game.village.f.room_saved) { card('🌙 Bed', ['Not yet. If you sleep, today closes for good.', 'And today isn’t quite right yet.']); return; }
  card('🌙 Sleep?', ['When you wake up it will be Wednesday, and Tuesday will be closed. You won’t be able to change anything about it.', 'The adapter is still on the counter. You’ll grab it in the morning.'], [['Not yet', null], ['🌙 Sleep', () => { game.k.tuesdayRewinds = game.k.rewinds; leave(); }]]);
}
async function leave() { game.chosen = false; stopListening(); await cinema.play(departure(hero(), chooseLevel)); if (!game.chosen) await chooseLevel(); await land(); }
async function land() { await cinema.play(arrival(band, () => {})); setLang('fr'); startThursday(); }
const hero = () => ({ name: game.st.displayName, gender: game.st.playerGender });
function chooseLevel() {
  return new Promise((done) => {
    const box = document.createElement('div'); box.className = 'f-levels'; const guess = band(); const tested = Object.keys(game.k.checks).length > 1; game.chosen = true;
    const p = document.createElement('p'); p.textContent = tested ? `In a few minutes this plane lands in France, and English stays on board. Going by how you got on with Aunt Sylvie and Camille, people will start by speaking to you like this: “${LEVELS.en[guess]}”.` : 'From here on, everything is in French. How should people speak to you at first?'; box.append(p);
    const pick = (n) => { game.k.pin = null; if (n) { game.k.pin = n; game.k.lv = { 1: 1.3, 2: 2, 3: 2.7 }[n]; game.k.bandNow = n; } show('v-card', false); save(); done(); };
    const mk = (n, title, sub, cls) => { const b = document.createElement('button'); b.className = cls; b.innerHTML = '<strong></strong><br><small></small>'; b.firstChild.textContent = title; b.lastChild.textContent = sub; b.onclick = () => pick(n); box.append(b); };
    mk(0, tested ? '🎚️ Sounds right. Keep adjusting as I play.' : '🎚️ Watch how I do, and adjust.', ABOUT.en[guess], 'btn-primary'); [1, 2, 3].forEach((n) => mk(n, `Stay on: ${LEVELS.en[n]}`, ABOUT.en[n], 'btn-secondary'));
    card('🛬 One last thing in English', box, []);
  });
}
function startThursday() {
  const gift = game.k.facts.includes('gift_tip'); game.act = 'thursday'; Object.assign(game.k, { facts: ['adapter', ...(gift ? ['gift'] : [])], heard: {}, seen: {}, echo: [], resume: null, when: { adapter: { t: 580, scene: 'place_cornieres' } }, seat: null, missed: {}, lead: null, rewinds: 0 }); game.trace = {}; game.st.uiLang = 'fr';
  show('v-shell'); load([], day().start); enterView(cfg().start); save();
  card('Jeudi, 9h40 — Monpazier', [`${game.st.displayName}, tu es {arrivé|arrivée}. Le marché, les arcades, le soleil.`].map(txt).concat('Le village vit sa journée, avec ou sans toi. Écoute, parle, regarde. Et souviens-toi : tant que tu ne dors pas, tu peux revenir à n’importe quelle minute.'), [['How to play (English)', howTo], ['Entrer dans la journée', null]]);
}
function openSleep() {
  const v = game.village;
  if (game.time < 20 * 60 + 56) { card('🏠 Ton gîte', "Il est trop tôt pour dormir. Et puis, quand tu dors, la journée est finie pour de bon : même ta montre ne peut plus y revenir.", [['🪞 Changer de tenue', wardrobe], [t('close'), null]]); return; }
  const body = document.createElement('div'); epilogue(v).forEach(([, line]) => { const p = paragraph(txt(line)); const en = cardEn(line); if (en && !p.querySelector('small')) { const s = document.createElement('small'); s.textContent = txt(en); s.dataset.en = '1'; if (band() > 1) s.className = 'hidden'; p.append(s); } p.className = 'v-epi'; body.append(p); });
  if (v.f.cadeau_donne) { const p = paragraph('La grand-mère de Claire a trouvé ton cadeau sur la table, ce matin. Il n’en reste rien.'.replace('ce matin', 'dans la nuit')); p.className = 'v-epi'; body.append(p); }
  card('🌙 Ce jeudi, tel que tu le laisses', [body, 'Dormir, c’est garder cette journée telle quelle. Pour toujours.'], [['Pas encore', null], ['⏪ Ouvrir le carnet', () => openNotebook()], ['🌙 Dormir', () => {
    game.k.done = true; save(); const ok = Object.values(game.k.noted).filter((x) => x === 1).length;
    card("Vendredi n'existe pas encore.", [txt(`Tu as dormi. Ce jeudi est à toi, ${game.st.displayName}, exactement comme il s'est passé.`), `${game.k.rewinds} retour(s) en arrière · ${Object.keys(game.k.heard).length} scènes entendues · ${ok} note(s) juste(s) · ${game.k.said.length} réplique(s) dite(s) avant les autres.`], [['Revivre un nouveau jeudi', () => { game.k.done = false; startThursday(); }], ['Écran titre', () => location.reload()]]);
  }]]);
}

// ---------- HUD, saving, boot ----------
function hud() { const c = clockLabel(game.time); if ($('v-clock').textContent !== c) $('v-clock').textContent = c; }
function save() {
  const s = game.st; if (!game.village) return;
  try { localStorage.setItem(SAVE, JSON.stringify({ v: 2, act: game.act, k: game.k, log: game.village.log, t: r1(Math.floor(game.time)), trace: game.trace, hero: { name: s.displayName, gender: s.playerGender, romance: s.romancePreference, outfit: s.heroOutfit }, here: [game.view.sceneId, game.view.hero.x, game.view.hero.y], vocab: s.flaggedVocab, xp: s.linguisticXp })); } catch { /* private mode: play without saving */ }
}
const readSave = () => { try { return JSON.parse(localStorage.getItem(SAVE)); } catch { return null; } };
const HOTSPOTS = {
  home: [{ id: 'suitcase', icon: '🧳', label: 'Your suitcase', prompt: 'Check your suitcase', x: 508, y: 565, text: "Passport, linen shirt, notebook, walking shoes. Everything except the adapter: Hannah is charging her tablet with it, on the kitchen counter." }, { id: 'map_fr', icon: '🗺️', label: 'Map of France', prompt: 'Look at the map of France', x: 855, y: 395, text: "A brass pin marks Monpazier, in the Dordogne: a market town laid out in 1284, about five hundred people. You fly tomorrow and get there on Thursday morning. Market day." }, { id: 'mirror', icon: '🪞', label: 'Mirror', prompt: 'Change clothes', x: 625, y: 545 }, { id: 'bed', icon: '🌙', label: 'Sleep', prompt: 'Turn in for the night', x: 585, y: 648, show: () => game.time > 1100 }],
  cafe: [{ id: 'pastry', icon: '🥐', label: 'Pastry case', prompt: 'Look at the pastries', x: 625, y: 455, text: 'Almond croissants and something labelled “pain au chocolat”. Aunt Sylvie says that where you’re going, people have strong feelings about that name.' }, { id: 'banc', icon: '⏳', label: 'A free stool', prompt: 'Sit down and wait', x: 720, y: 610 }],
  place_cornieres: [{ id: 'banc', icon: '⏳', label: 'Banc sous les arcades', prompt: "S'asseoir et attendre", x: 556, y: 488 }, { id: 'ardoise', icon: '🍄', label: 'Les cèpes', prompt: 'Lire l’ardoise', x: 640, y: 612, text: '« Cèpes du matin, ramassés par Benoît. Ne pas demander où. »' }],
  carreyrou: [{ id: 'capo', icon: '🎸', label: 'Le banc', prompt: 'Regarder le banc', x: 548, y: 558, show: (v) => v.items.capo === 'banc' && v.where(v.npcs.julien).scene !== 'carreyrou' }],
  rue_notre_dame: [{ id: 'atelier', icon: '🚪', label: 'Un atelier', prompt: "Frapper à la porte de l'atelier", x: ATELIER[1], y: ATELIER[2] }, { id: 'vitrine', icon: '📚', label: 'La vitrine de Sabine', prompt: 'Lire le petit mot', x: 562, y: 560, learn: 'char', text: '« Ouvert quand je suis là. Objets trouvés : demandez, on a de tout. — PS : {E}, ton René Char est arrivé ! »' }],
  porte_notre_dame: [{ id: 'colis', icon: '📦', label: 'Le fourgon', prompt: 'Regarder les caisses', x: 918, y: 690, show: (v) => v.items.colis === 'porte' }],
  eglise_interieur: [{ id: 'colis', icon: '📦', label: 'Les caisses', prompt: 'Regarder les caisses de plus près', x: 800, y: 495, show: (v) => v.items.colis === 'eglise' }, { id: 'siege', icon: '🪑', label: 'Une place', prompt: "S'installer pour le concert", x: 664, y: 575, show: (v) => v.t >= 1135 && v.t < 1170 }],
  eglise_parvis: [{ id: 'affiche', icon: '🎶', label: 'L’affiche', prompt: "Lire l'affiche", x: 735, y: 640, text: '« CE SOIR, 19h30 — Trio acoustique. Guitare : Julien. Essais à 14h30. Entrée libre. »' }],
  cafe_cornieres: [{ id: 'table', icon: '☕', label: 'Une table libre', prompt: "S'asseoir et commander", x: 960, y: 600 }],
  rue_justice: [{ id: 'gite', icon: '🏠', label: 'Ton gîte', prompt: 'Rentrer au gîte', x: 730, y: 596 }, { id: 'banc', icon: '⏳', label: 'Un banc', prompt: "S'asseoir et attendre", x: 800, y: 620 }],
  rue_saint_jacques: [{ id: 'pancarte', icon: '🧀', label: 'La fromagerie', prompt: 'Lire la pancarte', x: 575, y: 600, text: '« Fromagerie Nadia — ouverte le matin. Le Cabécou : petit, rond, irrésistible. »' }],
  soiree_maison: []
};
async function boot() {
  const [world, pro] = await Promise.all(['monpazier', 'prologue'].map(async (x) => (await fetch(`./data/${x}/world.json?v=18`)).json()));
  Object.assign(world.scenes, pro.scenes); Object.assign(world.npcs, pro.npcs); world.zones.push(...pro.zones); world.eavesdrops = []; world.strollerLines ||= [];
  Object.values(world.scenes).forEach((s) => { s.hotspots = HOTSPOTS[s.id] || []; s.portals.forEach((p) => { delete p.requiresFlag; delete p.lockedToast; }); });
  Object.assign(world.scenes.rue_justice.portals.find((p) => p.targetScene === 'soiree_maison'), { label: 'Une porte en bois', icon: '🚪' }); game.world = world;
  const s = readSave(); let mode = s?.k?.mode || 'learn'; const setMode = (m) => { mode = m; $('f-mode-learn').setAttribute('aria-checked', m === 'learn'); $('f-mode-story').setAttribute('aria-checked', m === 'story'); };
  setMode(mode); $('f-mode-learn').onclick = () => setMode('learn'); $('f-mode-story').onclick = () => setMode('story');
  if (s?.hero) { $('v-name').value = s.hero.name; $('v-gender').value = s.hero.gender; $('v-romance').value = s.hero.romance; show('v-continue', !s.k.done); $('v-continue').textContent = `▶ Continue (${s.act === 'thursday' ? 'Thursday' : 'Tuesday'}, ${clockLabel(s.t)})`; }
  const sure = (fn) => () => { if (s && !s.k.done && s.t > 600 && !confirm('Start over? This replaces your saved game in this version.')) return; fn(); };
  $('v-continue').onclick = () => { const x = readSave(); x.k.mode = mode; resume(x); };
  $('v-new').onclick = sure(async () => { prepare(null, mode); game.act = 'tuesday'; setLang('en'); await cinema.play(coldOpen(hero())); load([], day().start); enterView(cfg().start); save(); });
  $('f-skip').onclick = sure(async () => { prepare(null, mode); await chooseLevel(); await land(); });
  $('f-profile').textContent = `PROFILE ${profile}`; syncSettings(); $('v-boot').textContent = ''; $('v-new').disabled = false; $('f-skip').disabled = false; setLang('en');
}
function prepare(s, mode) {
  stopListening(); game.ff = null; const h = s?.hero || { name: $('v-name').value.trim() || 'Alex', gender: $('v-gender').value, romance: $('v-romance').value, outfit: 'travel' };
  const st = createDefaultSave('profile_1', h.name, '', 'normal', h.gender, h.romance, h.outfit); st.profileId = null; st.act = 'village'; st.flaggedVocab = s?.vocab || {}; st.linguisticXp = s?.xp || 0;
  st.day = { clockMinutes: 580, sceneId: 'home', locationId: 'home', heroX: 790, heroY: 520, dayFlags: {}, npcMoods: {}, npcRapport: {}, completedScenes: {}, heardEavesdrops: {}, inventory: [], npcDelays: {}, triggeredEvents: [] };
  game.st = st; game.k = { ...freshKnowledge(), ...(s?.k || {}), mode: s?.k?.mode || mode }; game.trace = s?.trace || {}; game.act = s?.act || 'tuesday'; st.uiLang = cfg().lang; applyRomanceToWorldData(game.world, st);
  audio.unlock(); audio.setPlayerNamePronunciation(h.name, '');
  dialogue ||= new FullDialogue({ audio, getState: () => game.st, getWorldData: () => game.world, onWordTap: openWord, onOpenJournal: () => {}, onSceneFinished: endTalk, onCutsceneRequested: () => {}, onHudRefresh: () => {}, onToast: (m) => toast(m), full: { k: () => game.k, band, audioOff, fast: () => game.fast, chatted: () => { game.cost += 1; }, touch: matchMedia('(pointer: coarse)').matches } });
  show('v-title', false); show('v-shell');
}
function resume(s) { prepare(s, s.k.mode); setLang(cfg().lang); load(s.log || [], s.t || day().start); enterView(s.here || cfg().start); }
function enterView(here) {
  if (!game.view) game.view = new VillageView({
    game, canvas: $('world-canvas'), worldData: game.world, getState: () => game.st, isBlockedByUi: blocked, onTalkNpc: (n) => { if (game.ff?.busy) return; if (listenFirst(n.id)) { toast(t('listenFirstTalk')); return; } const v = game.village; if (v.where(v.npcs[n.id]).scene !== game.view.sceneId) { toast(t('gone', n.name)); return; } startTalk(n.id); }, onEavesdrop: () => {}, onHotspot: (x) => { if (!game.ff?.busy) { stopListening(); hotspot(x); } },
    onStrollerTap: () => {}, onLockedToast: () => {}, onPortalBookmark: () => {}, onWorldTimeChanged: () => {}, onLiveClockTick: () => {}, onPlayerAction: () => {}, onHeroFootstep: (i) => audio.playFootstep(i), onSceneChanged: (sc) => { $('v-place').textContent = sc.shortName; },
    onProximityChanged: (p) => { show('btn-proximity-interact', Boolean(p)); if (p) $('btn-proximity-interact').textContent = `[E] ${p.kind === 'npc' ? `💬 ${p.payload.name} — ${txt(game.village.npcs[p.id]?.act || '')}` : p.label}`; }
  });
  for (const [id, rt] of Object.entries(game.view.npcRuntime)) if (!game.village.npcs[id]) rt.sceneId = null;
  game.view.resize(); game.view.enterScene(here[0], here[1], here[2], true); game.view.start(); everyMinute(); hud();
}
function howTo() {
  const d = document.createElement('div'); d.className = 'v-how';
  d.innerHTML = `<p><b>People live their day without you.</b> They meet, talk, wait, carry things. Nothing waits for you.</p><p><b>👂 Listen.</b> Stand near people who are talking. <b>EN</b> shows the meaning, <b>${t('simpler')}</b> rephrases it. Using them is fine: the game simply adjusts.</p><p><b>📓 Take notes.</b> After a new scene, pick what you understood.</p><p><b>🗣️ Say it first.</b> When you have heard a line before, you can say it before they do.</p><p><b>💬 Talk.</b> Press E or click someone. Choose what you want to say, then how. Talking takes time, for them too: hold someone up and their day changes.</p><p><b>⌚ Watch and notebook.</b> Go back to any minute of today. You keep what you know; everything else starts again.</p><p><b>🎚️ Level.</b> In the notebook, under “${t('tabFrench').replace('💬 ', '')}”, you can see and change how people speak to you.</p><p><b>↻ After going back,</b> what you already did happens again by itself. “↻” at the top lists it, so you can cross out what you want to do differently, and ⏭ takes you back to where you were.</p><p><b>⌨️ Keys:</b> arrows or WASD to move, E to talk, 1–9 to pick an answer, Enter to continue, C notebook, B bag, M map, J to jump back to where you were.</p>`;
  card('How to play', d, [[ui.lang === 'fr' ? 'Entrer dans la journée' : 'Got it', null]]);
}
// ---------- The error log ----------
const logText = () => getErrorLog().map((e) => `[${e.ts}] (${e.source}) ${e.msg}${e.at ? ` · ${e.at}` : ''}`).join('\n');
function renderLog() { $('f-log').textContent = logText() || t('logEmpty'); }
function bindLog() {
  let timer = 0; const hide = () => { clearTimeout(timer); show('error-banner', false); };
  window.__errorContext = () => `${t('logProfile')} ${profile}${game.village ? `, ${game.act}, ${clockLabel(game.time)}, ${game.view?.sceneId || ''}${game.talking ? `, ${game.talking}` : ''}` : ''}`;
  addEventListener('timegame:error', () => { renderLog(); clearTimeout(timer); timer = setTimeout(hide, 12000); });
  addEventListener('error', (e) => { if (e.message && !/ResizeObserver/.test(e.message)) recordError(`${e.message}${e.filename ? ` (${e.filename.split('/').pop().split('?')[0]}:${e.lineno})` : ''}`, 'game'); });
  addEventListener('unhandledrejection', (e) => recordError(e.reason?.message || String(e.reason), 'game'));
  $('f-err-close').onclick = hide; $('f-err-log').onclick = () => { hide(); syncSettings(); show('v-modal-set'); $('f-log').scrollIntoView({ block: 'nearest' }); };
  $('f-log-copy').onclick = async () => { try { await navigator.clipboard.writeText(logText()); $('f-log-copy').textContent = '✓'; } catch { getSelection().selectAllChildren($('f-log')); } setTimeout(() => { $('f-log-copy').textContent = t('logCopy'); }, 1500); };
  $('f-log-clear').onclick = () => { clearErrorLog(); renderLog(); hide(); };
}
function syncSettings() { renderLog(); $('v-set-gemini').value = getGeminiKey(); $('v-set-tts').value = getCloudTtsKey(); $('v-set-engine').value = getVoiceEngine(); $('v-set-rate').value = getSpeakingRate(); $('v-set-bgm').value = Math.round(audio.bgmVolume * 100); $('v-set-mute').checked = muted(); }
function bind() {
  $('v-btn-book').onclick = () => { if (!blocked() && !game.ff?.busy) openNotebook(); }; $('v-watch').onclick = $('v-btn-book').onclick; $('f-resume').onclick = resumeDay; $('f-plan').onclick = () => { if (!blocked()) openPlan(); }; $('v-btn-bag').onclick = () => { if (!blocked() && !game.ff?.busy) { stopListening(); openBag(); } }; $('v-btn-map').onclick = () => { if (!blocked() && !game.ff?.busy) openMap(); };
  $('v-btn-set').onclick = () => { syncSettings(); show('v-modal-set'); }; $('v-title-set').onclick = $('v-btn-set').onclick; $('v-btn-help').onclick = () => { if (!blocked()) howTo(); };
  document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => show(b.dataset.close, false); }); document.querySelectorAll('[data-vtab]').forEach((b) => { b.onclick = () => openNotebook(b.dataset.vtab, Number($('v-dial').value)); });
  $('v-dial').oninput = (e) => setDial(Number(e.target.value)); document.querySelectorAll('[data-nudge]').forEach((b) => { b.onclick = () => setDial(Number($('v-dial').value) + Number(b.dataset.nudge)); });
  $('v-hint').onclick = () => { const p = $('v-hint-text'); const raw = cfg().hint(game.village, knows); if (ui.lang === 'fr') { french(p, txt(raw)); const s = document.createElement('small'); s.textContent = ` ${txt(cardEn(raw))}`; if (band() === 1) p.append(s); } else p.textContent = raw; show('v-hint-text'); };
  $('btn-proximity-interact').onclick = () => game.view.triggerNearestPrompt(); $('v-ff').onclick = () => { if (game.ff && !game.ff.busy) { game.ff = null; game.k.seat = null; show('v-ff', false); } };
  const hold = (on) => (e) => { e.preventDefault(); game.holdFf = on; $('v-speed').classList.toggle('on', on); }; $('v-speed').onpointerdown = hold(true); ['pointerup', 'pointerleave', 'pointercancel'].forEach((x) => $('v-speed').addEventListener(x, hold(false)));
  $('v-replay').onclick = () => game.replay?.(); $('v-pause').onclick = () => { game.paused = !game.paused; $('v-pause').textContent = game.paused ? '▶' : '⏸'; };
  $('v-subs').onclick = () => { game.k.subs = game.k.subs === 'on' ? 'auto' : 'on'; $('v-subs').classList.toggle('on', game.k.subs === 'on'); };
  $('f-en').onclick = () => { game.k.en = !game.k.en; $('f-en').classList.toggle('on', game.k.en); if (game.k.en) evidence(game.k, game.k.lv, 0, 0.06); game.current?.en?.(); };
  $('f-easy').onclick = () => { if (game.current?.easier?.()) { evidence(game.k, game.k.lv, 0, 0.1); $('f-easy').disabled = true; } };
  $('btn-zoom-in').onclick = () => game.view.adjustZoom(0.14); $('btn-zoom-out').onclick = () => game.view.adjustZoom(-0.14);
  $('v-set-save').onclick = () => { setGeminiKey($('v-set-gemini').value); setCloudTtsKey($('v-set-tts').value); setVoiceEngine($('v-set-engine').value); setSpeakingRate(Number($('v-set-rate').value)); localStorage.setItem(MUTE, $('v-set-mute').checked ? '1' : '0'); show('v-modal-set', false); }; $('v-set-bgm').oninput = (e) => audio.setBgmVolume(Number(e.target.value) / 100);
  addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; const m = [...document.querySelectorAll('.modal-backdrop:not(.hidden)')].at(-1); if (m && m.id !== 'v-card') m.classList.add('hidden'); }); addEventListener('pagehide', () => { if (game.view && game.village && !game.k.done) save(); });
}
Object.assign(game, { startTalk, rewind, wait, hotspot, card, openNotebook, learn, txt, save, band, bedtime, cinema, hint: () => cfg().hint(game.village, knows), heard: LINES });
bindLog(); bind(); shortcuts();
boot().catch((e) => { $('v-boot').textContent = `Error: ${e.message}`; recordError(e.message, 'boot'); console.error(e); });
