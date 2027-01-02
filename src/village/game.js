// Thursday: ties the simulation, the painted view, the voices and the notebook together.
import { createDefaultSave } from '../state.js';
import { AudioManager } from '../audio.js';
import { DialogueController, forgivingEquals } from '../dialogue.js';
import { CutscenePlayer, getChapter1Cutscene } from '../cutscenes.js';
import { applyRomanceToWorldData } from '../localize.js';
import { renderTappableFrench, resolveTokenDefinition, flagWord } from '../vocab.js';
import { playRewindAnimation } from '../timeline.js';
import { getTimeBand } from '../clock.js';
import { getGeminiKey, setGeminiKey, getCloudTtsKey, setCloudTtsKey, getVoiceEngine, setVoiceEngine, getSpeakingRate, setSpeakingRate } from '../api.js';
import { VillageView } from './view.js';
import { Village, TICK, START, END, r1 } from './sim.js';
import { THURSDAY, FACTS, ATELIER, invited } from './thursday.js';
import { talk, hint, epilogue, time as fmt } from './talk.js';

const SAVE = 'contretemps_thursday_v1';
const DEBUG = new URLSearchParams(location.search).has('debug');
const $ = (id) => document.getElementById(id);
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
const clockLabel = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const SCENE_COLORS = { place_cornieres: '#e0a84a', cafe_cornieres: '#c8644b', rue_notre_dame: '#7fb3d9', porte_notre_dame: '#6f8f5f', rue_saint_jacques: '#d7c27a', carreyrou: '#8d8fa8', rue_justice: '#b98fc7', eglise_parvis: '#9ec7b4', eglise_interieur: '#5f9f9a', soiree_maison: '#f2d06b' };

const game = {
  village: null, time: START, speed: 1, k: null, st: null, world: null, view: null,
  seen: 0, gate: null, ff: null, trace: {}, listening: null, cost: 0, modal: null
};
window.__village = DEBUG ? game : undefined;

const audio = new AudioManager();
const speak = audio.speak.bind(audio);
audio.speak = (o) => (audioOff() ? Promise.resolve() : speak(o));
const cutscenes = new CutscenePlayer({ audio });
let dialogue = null;

// ---------- Knowledge survives every rewind ----------
const freshKnowledge = () => ({ facts: [], heard: {}, seen: {}, said: [], rewinds: 0, nudged: false, done: false, subs: 'auto' });
const knows = { has: (id) => game.k.facts.includes(id) };
function learn(id) {
  if (!id || knows.has(id)) return;
  game.k.facts.push(id);
  toast(`${FACTS[id][0]} ${txt(FACTS[id][1])}`, 'Noté dans le carnet');
  audio.playSfx('memory');
}

// <Élodie|Bastien>, {masculine|feminine}, {PLAYER}, {E}
function txt(raw) {
  const men = game.st.romancePreference === 'men'; const fem = game.st.playerGender === 'female';
  return String(raw)
    .replace(/<([^|<>]*)\|([^|<>]*)>/g, (_, a, b) => (men ? b : a))
    .replace(/\{([^|{}]*)\|([^|{}]*)\}/g, (_, a, b) => (fem ? b : a))
    .replace(/\{E\}/g, men ? 'Bastien' : 'Élodie')
    .replace(/\{PLAYER\}/g, game.st.displayName);
}
const gloss = (g = []) => g.map(([surface, meaning, note]) => ({ surface: txt(surface), lemma: txt(surface), pos: 'expression', meaning, note: note || '' }));
const npc = (id) => game.world.npcs[id];

// ---------- Small UI helpers ----------
function toast(title, sub = '') {
  const el = document.createElement('div');
  el.className = 'v-toast';
  el.innerHTML = '<small></small><strong></strong>';
  el.children[0].textContent = sub; el.children[1].textContent = title;
  $('v-toasts').append(el);
  while ($('v-toasts').childElementCount > 3) $('v-toasts').firstElementChild.remove();
  setTimeout(() => el.classList.add('out'), 4200); setTimeout(() => el.remove(), 4800);
}
function card(title, body, buttons = [['Fermer', null]]) {
  $('v-card-title').textContent = title;
  const b = $('v-card-body'); b.innerHTML = '';
  (Array.isArray(body) ? body : [body]).forEach((p) => { if (p instanceof Node) b.append(p); else { const e = document.createElement('p'); french(e, p); b.append(e); } });
  const row = $('v-card-actions'); row.innerHTML = '';
  buttons.forEach(([label, fn], i) => { const x = document.createElement('button'); x.className = i === buttons.length - 1 ? 'btn-primary' : 'btn-secondary'; x.textContent = label; x.onclick = () => { show('v-card', false); fn?.(); }; row.append(x); });
  show('v-card'); row.lastElementChild?.focus();
}
function french(el, text, g = []) { renderTappableFrench(el, text, { state: game.st, turnGlossary: g, onWordTap: openWord }); }
async function openWord({ surface, key, sentenceFr, turnGlossary }) {
  $('vocab-word-title').textContent = surface; $('vocab-pos').textContent = '…'; $('vocab-lemma').textContent = ''; $('vocab-meaning').textContent = '…'; $('vocab-note').textContent = ''; $('vocab-mastery-box').textContent = '';
  $('btn-vocab-speak').onclick = () => audio.speak({ text: surface, voiceName: 'fr-FR-Chirp3-HD-Aoede', gender: 'FEMALE', lang: 'fr-FR' });
  show('modal-vocab');
  const d = await resolveTokenDefinition({ surface, key, sentenceFr, turnGlossary });
  $('vocab-word-title').textContent = d.word || surface; $('vocab-pos').textContent = d.pos || 'mot';
  $('vocab-meaning').textContent = d.meaning; $('vocab-note').textContent = d.note || '';
  flagWord(game.st, d); save();
}
const blocked = () => dialogue?.active || cutscenes.active || Boolean(document.querySelector('.modal-backdrop:not(.hidden), .rewind-fx-overlay:not(.hidden)'));

// ---------- The clock ----------
game.frame = (dt) => {
  if (!game.village || blocked()) return;
  if (game.gate) return; // someone is talking and you are listening: the world waits for the end of the sentence
  const v = game.village;
  let rate = (game.holdFf ? 8 : 1) / 5;
  if (game.ff) rate = game.ff.rate;
  game.speed = rate * 5;
  let target = game.time + dt * rate;
  if (game.ff) target = Math.min(target, game.ff.to);
  target = Math.min(target, END);
  while (v.t + TICK <= target + 1e-6) {
    v.tick();
    game.time = v.t;
    if (onTick()) { hud(); return; }
  }
  game.time = Math.max(game.time, target);
  if (game.ff && game.time >= game.ff.to - 1e-6) { const done = game.ff.done; game.ff = null; show('v-ff', false); done?.(); }
  hud();
};

// Everything that just happened in the village. Returns true when the world should stop and listen.
function onTick() {
  const v = game.village; let stop = false;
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
  if (!game.ff?.busy) {
    for (const n of Object.values(v.npcs)) {
      const w = v.where(n);
      if (w.scene === game.view.sceneId) (game.k.seen[n.id] ||= {})[Math.floor((m - 570) / 15)] = w.scene;
    }
  }
  for (const e of v.day.encounters) if (game.k.heard[e.id]?.whole && !v.enc[e.id] && Math.floor(e.to) + 1 === m) butterfly({ kind: 'miss', id: e.id });
  if (m === 1170) concert();
  if (m === 1274 && !v.f.party_on && !game.k.nudged) { game.k.nudged = true; card('⏳ Ta montre', "La place se vide. Chacun rentre chez soi, et la soirée n'aura pas lieu. Mais tant que tu n'as pas dormi, ce jeudi n'est pas fini. Ouvre ton carnet : tu peux revenir à n'importe quelle minute de la journée.", [["J'y pense", null], ['Ouvrir le carnet', () => openNotebook()]]); }
  if (m === 1262 && v.f.party_on && invited(v) && !v.f.told) { v.f.told = true; toast('La porte en bois, rue de la Justice, est ouverte.', 'On t’attend'); }
  game.st.day.clockMinutes = m;
  game.st.day.dayFlags.invited_to_soiree = Boolean(invited(v));
  const band = getTimeBand(m); if (band !== game.band) { game.band = band; audio.startAmbient(band); }
  if (m % 2 === 0) save();
}

function butterfly(e) {
  const h = game.k.heard[e.id];
  if (!h?.whole || e.kind === 'end' || h.flutter === game.k.rewinds) return;
  h.flutter = game.k.rewinds;
  toast(txt(game.village.day.encounters.find((x) => x.id === e.id).title), e.kind === 'cut' ? '🦋 Interrompu : la suite va changer' : '🦋 Cette fois, ça n’a pas eu lieu');
}

function wait(to, { rate = null, busy = false, done = null } = {}) {
  const mins = Math.max(0, to - game.time);
  game.ff = { to: Math.min(END, r1(to)), rate: rate || Math.max(1.2, mins / Math.min(7, 0.8 + mins * 0.12)), busy, done };
  $('v-ff').textContent = busy ? '⏱️ Le temps passe…' : '⏩ Tu attends… (clique pour arrêter)';
  show('v-ff');
}

// ---------- Listening ----------
const keyOf = (id, n) => `${id}:${n}`;
game.speakerOf = (n) => {
  if (n.say) return 'now';
  if (!n.enc) return null;
  const s = game.village.enc[n.enc]; const line = s.lines[s.line];
  return line?.who === n.id ? 'now' : 'quiet';
};

function overhear(e) {
  const v = game.village;
  if (e.scene !== game.view.sceneId || game.ff?.busy) return false;
  const line = e.kind === 'say' ? { who: e.who, text: e.text, learn: e.learn } : v.enc[e.id].lines[e.n];
  const sp = v.npcs[line.who]; const at = v.where(sp);
  if (at.scene !== e.scene || !game.view.earshot(at.x, at.y)) { if (game.listening === e.id) closeListen(); return false; }
  const id = e.kind === 'say' ? `say_${e.who}_${line.text.length}` : e.id; const n = e.n ?? 0;
  const h = (game.k.heard[id] ||= { n: {}, title: e.kind === 'say' ? npc(line.who).name : v.day.encounters.find((x) => x.id === id).title, t: Math.round(v.t), scene: e.scene, lines: {} });
  const before = h.n[n] || 0;
  if (game.ff && before && !game.ff.busy) { h.n[n] = before + 1; return false; }        // skipping ahead: known scenes don't stop you
  if (game.ff) { game.ff = null; show('v-ff', false); }
  h.n[n] = before + 1;
  h.lines[n] = { who: line.who, text: txt(line.text), g: gloss(line.g) };
  if (e.kind === 'line' && Object.keys(h.n).length >= v.enc[id].lines.length) h.whole = true;
  if (e.kind === 'say') h.whole = true;
  game.gate = { id };
  present({ id, n, line, before, last: e.kind === 'say' || n >= v.enc[id].lines.length - 1, encId: e.kind === 'line' ? e.id : null }).finally(() => {});
  return true;
}

async function present({ id, n, line, before, encId }) {
  const gate = game.gate; const sp = npc(line.who); const text = txt(line.text); const g = gloss(line.g);
  if (game.listening !== id) { game.listening = id; $('v-lines').innerHTML = ''; $('v-listen-title').textContent = txt(game.k.heard[id].title); }
  show('v-listen');
  if (line.cue && before && !game.k.said.includes(keyOf(id, n)) && encId) {
    const r = await sayItFirst(id, n, line, sp);
    if (game.gate !== gate) return;
    if (r === 'talk') { game.gate = null; startTalk(line.who); return; }
  }
  const row = document.createElement('div'); row.className = 'v-line';
  const who = document.createElement('b'); who.textContent = sp.name; const body = document.createElement('span');
  row.append(who, body); $('v-lines').append(row);
  while ($('v-lines').childElementCount > 4) $('v-lines').firstElementChild.remove();
  const reveal = () => { row.classList.remove('hush'); french(body, text, g); };
  if (before || game.k.subs === 'on' || audioOff()) reveal();
  else { row.classList.add('hush'); body.textContent = '🎧 écoute… (clique pour lire)'; row.onclick = () => { if (row.classList.contains('hush')) reveal(); }; }
  game.replay = () => audio.speak({ text, voiceName: sp.voiceName, gender: sp.gender, lang: 'fr-FR' }).catch(() => {});
  const min = Math.min(8500, 1100 + text.length * (audioOff() ? 62 : 34));
  await Promise.all([Promise.race([game.replay(), sleep(16000)]), sleep(game.fast ? 10 : min)]);
  while (game.paused && game.gate === gate) await sleep(120);
  if (game.gate !== gate) return;
  reveal();
  learn(typeof line.learn === 'function' ? line.learn(game.village) : line.learn);
  await sleep(game.fast ? 0 : 350);
  if (game.gate !== gate) return;
  game.gate = null;
  const s = encId && game.village.enc[encId];
  if (s?.state === 'on' && s.line < s.lines.length - 1) { const next = r1(s.t0 + s.line + 1); if (next > game.time) game.ff = { to: next, rate: 4, listen: true }; }
  else if (!encId) setTimeout(() => { if (game.listening === id) closeListen(); }, 2200);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MUTE = 'contretemps_thursday_mute';
const muted = () => localStorage.getItem(MUTE) === '1';
const hasFrenchVoice = () => Boolean(window.speechSynthesis?.getVoices().some((x) => x.lang?.toLowerCase().startsWith('fr')));
const audioOff = () => muted() || (!getCloudTtsKey() && !getGeminiKey() && !hasFrenchVoice()); // never ask someone to listen to silence
function closeListen() { game.listening = null; game.paused = false; $('v-pause').textContent = '⏸'; show('v-listen', false); }

// The Groundhog Day moment: you have heard this line before. Say it before they do.
function sayItFirst(id, n, line, sp) {
  return new Promise((resolve) => {
    const box = $('v-cue'); const gate = game.gate; const answer = txt(line.cue[0]);
    const end = (r) => { show('v-cue', false); resolve(r); };
    $('v-cue-title').textContent = `Tu sais ce que ${sp.name} va dire…`;
    const input = $('v-cue-input'); input.value = '';
    const row = $('v-cue-choices'); row.innerHTML = '';
    const good = () => {
      game.k.said.push(keyOf(id, n)); game.st.linguisticXp += 20; audio.playSfx('best');
      $('v-cue-title').textContent = `${sp.name} te regarde, bouche bée : « … Comment tu sais ça ?! »`;
      show('v-cue-form', false); row.innerHTML = '';
      [["Sourire, et laisser continuer", 'go'], [`Parler à ${sp.name}`, 'talk']].forEach(([t, r]) => { const b = document.createElement('button'); b.className = 'btn-secondary'; b.textContent = t; b.onclick = () => end(r); row.append(b); });
      if (game.gate !== gate) end('go');
    };
    const bad = (el) => { audio.playSfx('bad'); el?.classList.add('choice-bad'); $('v-cue-title').textContent = 'Pas tout à fait… Écoute encore une fois.'; setTimeout(() => end('go'), game.fast ? 0 : 900); };
    [answer, ...line.cue.slice(1).map(txt)].sort((a, b) => a.length % 7 - b.length % 7 || a.localeCompare(b)).forEach((c) => {
      const b = document.createElement('button'); b.className = 'btn-secondary'; b.textContent = `« ${c} »`; b.onclick = () => (c === answer ? good() : bad(b)); row.append(b);
    });
    const typed = () => { const s = input.value.trim(); if (!s) return; const clean = (x) => x.replace(/[«».,!?…’']/g, ' ').replace(/\s+/g, ' ').trim(); (forgivingEquals(clean(s), clean(answer)) || clean(s).toLowerCase().includes(clean(answer).toLowerCase()) ? good() : bad()); };
    $('v-cue-send').onclick = typed; input.onkeydown = (e) => { if (e.key === 'Enter') typed(); };
    $('v-cue-skip').onclick = () => end('go');
    $('v-cue-mic').onclick = () => {
      const Rec = window.SpeechRecognition || window.webkitSpeechRecognition; if (!Rec) { input.focus(); return; }
      const rec = new Rec(); rec.lang = 'fr-FR'; $('v-cue-mic').textContent = '🔴'; rec.onresult = (e) => { input.value = e.results[0][0].transcript; typed(); }; rec.onend = () => { $('v-cue-mic').textContent = '🎤'; }; rec.start();
    };
    show('v-cue-form'); show('v-cue');
  });
}

// ---------- Talking ----------
function startTalk(id) {
  stopListening();
  const v = game.village; const wasBusy = v.npcs[id].enc;
  v.act({ a: 'open', npc: id });
  game.seen = v.events.length;
  if (wasBusy) butterfly({ kind: 'cut', id: wasBusy });
  game.talking = id; game.cost = 0; game.after = null; game.moveTo = null;
  const vous = npc(id).register === 'vous';
  const nodes = {}; let count = 0;
  const choicesFor = (t) => {
    const list = t.topics.map((x) => ({ tier: x.tier || 'good', text: txt(x.say) + (x.cost >= 12 && game.k.costs?.[x.id] ? `  (⏱ ${x.cost} min)` : ''), why: x.why, next: `r${++count}`, run: runTopic(x, `r${count}`) }));
    const q = t.topics.some((x) => x.then || x.retry);
    if (!q) list.unshift({ tier: 'good', text: vous ? 'Je vous laisse. Bonne journée !' : 'Je te laisse. À plus tard !', next: '__END_OPTIONAL__' });
    return list;
  };
  const openNode = (name) => {
    const t = talk(v, knows, id); learn(t.learn);
    const wasCut = wasBusy && name === 'start' && !v.f.concert ? (vous ? 'Oui ? Nous étions en train de parler… ' : 'Oui ? On était en train de parler… ') : '';
    nodes[name] = { mood: t.mood, text: wasCut + txt(t.open), glossary: gloss(t.g), ...(t.topics.length ? { choices: choicesFor(t) } : { end: true }) };
  };
  const runTopic = (x, name) => () => {
    v.act({ a: 'topic', npc: id, id: x.id });
    if (x.fx && x.fx !== x.id) v.act({ a: 'topic', npc: id, id: x.fx });
    game.seen = v.events.length;
    game.cost += x.cost || 1;
    if (x.cost >= 12) (game.k.costs ||= {})[x.id] = true;
    learn(x.learn);
    if (x.cutscene) game.after = x.cutscene;
    if (x.move) game.moveTo = x.move;
    const node = { mood: x.mood || 'warm', text: txt(x.reply), glossary: gloss(x.g) };
    if (x.end) node.end = true;
    else if (x.then || x.retry) { openNode(`${name}q`); node.next = `${name}q`; }
    else { const t = talk(v, knows, id); if (t.topics.length) node.choices = choicesFor(t); else node.end = true; }
    nodes[name] = node;
  };
  openNode('start');
  dialogue.startScene({ id: `v_${id}`, npcId: id, startNode: 'start', advancesMinutes: 0, nodes });
}

function endTalk() {
  if (!game.talking) return;
  const id = game.talking; game.talking = null;
  const cost = Math.max(1, game.cost); const cut = game.after; const move = game.moveTo;
  game.village.act({ a: 'close', npc: id, cost });
  const finish = () => {
    if (move) game.view.enterScene(move[0], move[1], move[2], true);
    if (cut === 'smitten') playCut('smitten');
    if (cut === 'finale') playCut('finale');
    save();
  };
  wait(game.time + cost, { busy: true, rate: cost / Math.min(2.6, 0.5 + cost * 0.13), done: finish });
}

const painted = (name) => `./assets/scenes/${name}.webp?v=14`;
function playCut(name) {
  const old = { smitten: 'smitten_elodie', finale: 'courtyard_finale', encore: 'concert_encore', courtyard: 'courtyard_arrival' }[name];
  const panels = (getChapter1Cutscene(old, game.st) || []).map((p) => ({ ...p }));
  const text = {
    smitten: [['PLACE DES CORNIÈRES', "{E} disparaît sous les arcades, puis se retourne, une demi-seconde."], ['JEUDI MATIN', "Le bruit du marché s'éloigne. Ton café refroidit. Tu connais ce genre de matin : celui qu'on voudrait revivre. Toi, justement, tu peux."]],
    encore: [["19H30 · ÉGLISE SAINT-DOMINIQUE", "Après le dernier morceau, Julien reste seul sur scène. Il pose une petite pince en laiton sur sa guitare. Au troisième rang, {E} porte la main à sa bouche."]],
    courtyard: [['RUE DE LA JUSTICE', "La porte en bois grince un peu. Derrière : des guirlandes, un feu, et quelques amis qui parlent à voix basse."]],
    finale: [['JEUDI SOIR', "Les bougies s'éteignent une à une. Ta montre est dans ta poche, et pour une fois, tu n'as aucune envie d'y toucher."]]
  }[name];
  panels.forEach((p, i) => { if (text[i]) { p.kicker = text[i][0]; p.caption = txt(text[i][1]); } p.buttonLabel = 'Continuer →'; });
  cutscenes.play({ panels, onDone: () => { if (name === 'encore') afterConcert(); } });
}

function concert() {
  if (game.view.sceneId !== 'eglise_interieur') return;
  stopListening(); game.ff = null; show('v-ff', false);
  if (game.village.f.encore) { playCut('encore'); return; }
  cutscenes.play({ panels: [{ image: painted('eglise_interieur'), motion: 'kb-zoom-in', fx: 'concert_glow', sfx: 'concert_chord', kicker: '19H30 · ÉGLISE SAINT-DOMINIQUE', caption: txt("La guitare, le violoncelle, une voix. C'est beau, et c'est court. Quand le public réclame une autre chanson, Julien secoue la tête et range sa guitare. Deux rangs devant toi, {E} regarde l'heure."), buttonLabel: 'Continuer →' }], onDone: () => { learn('no_encore'); afterConcert(); } });
}
function afterConcert() { game.view.enterScene('place_cornieres', 610, 600, true); wait(20 * 60 + 46, { busy: true, rate: 30 }); }

// ---------- Moving around ----------
game.usePortal = (p) => {
  if (p.targetScene === 'soiree_maison' && !(invited(game.village) && game.time >= 1261)) { audio.playSfx('bad'); toast(game.time > 1261 ? 'La porte reste fermée ce soir.' : 'Une lourde porte en bois. Fermée.', '🔒'); return; }
  stopListening();
  const first = p.targetScene === 'soiree_maison' && !game.k.court;
  const go = () => { game.view.enterScene(p.targetScene, p.spawnX, p.spawnY, true); if (first) { game.k.court = true; playCut('courtyard'); } };
  wait(game.time + (p.travelMinutes || 1) * 0.5, { busy: true, rate: 8, done: go });
};
function stopListening() { game.gate = null; if (game.listening) { audio.stopVoice(); closeListen(); } show('v-cue', false); }

function travelCost(to) {
  const hops = game.village.route(game.view.sceneId, to) || [];
  return Math.max(1, Math.round(hops.reduce((s, p) => s + (p.travelMinutes || 1) * 0.5 + 1, 0)));
}
const PINS = { place_cornieres: [50, 50], cafe_cornieres: [33, 52], carreyrou: [68, 50], rue_saint_jacques: [34, 30], rue_notre_dame: [66, 38], porte_notre_dame: [67, 15], eglise_parvis: [77, 33], eglise_interieur: [82, 25], rue_justice: [50, 68] };
function openMap() {
  const wrap = $('v-map'); const list = $('v-map-list'); wrap.innerHTML = ''; list.innerHTML = '';
  Object.entries(PINS).forEach(([id, [x, y]], i) => {
    const s = game.world.scenes[id]; const here = id === game.view.sceneId; const cost = here ? 0 : travelCost(id);
    const go = () => { show('v-modal-map', false); stopListening(); const z = game.world.zones.find((q) => q.sceneId === id); wait(game.time + cost, { busy: true, rate: 7, done: () => game.view.enterScene(id, z?.x ?? s.width / 2, z?.y ?? s.height * 0.8, true) }); };
    const pin = document.createElement('button'); pin.className = 'v-pin'; pin.style.left = `${x}%`; pin.style.top = `${y}%`; pin.textContent = i + 1; pin.title = s.shortName; pin.disabled = here; pin.onclick = go;
    const row = document.createElement('button'); row.className = 'v-dest'; row.disabled = here; row.onclick = go; row.dataset.scene = id;
    row.innerHTML = '<i></i><span></span><small></small>'; row.children[0].textContent = i + 1; row.children[1].textContent = s.shortName; row.children[2].textContent = here ? 'tu es ici' : `${cost} min`;
    row.onmouseenter = () => pin.classList.add('hot'); row.onmouseleave = () => pin.classList.remove('hot');
    wrap.append(pin); list.append(row);
  });
  show('v-modal-map');
}

function hotspot(hs) {
  const v = game.village; audio.playSfx('tap');
  if (hs.id === 'capo') { v.act({ a: 'take', item: 'capo' }); learn('capo_bench'); card('🎸 Sur le banc', "Une petite pince en laiton, posée sur une partition. En haut, au crayon : « Rappel — pour {E} ».".replace('{E}', txt('{E}'))); }
  else if (hs.id === 'colis') { v.act({ a: 'take', item: 'colis' }); learn('parcel_found'); card('📬 Un petit colis', txt("Il est coincé entre deux câbles. L'étiquette est un peu déchirée, mais on lit encore : « {E} — Atelier, rue Notre-Dame ».")); }
  else if (hs.id === 'atelier') knock();
  else if (hs.id === 'gite') openSleep();
  else if (hs.id === 'siege') { if (game.time < 1170) wait(1170, { rate: 14 }); }
  else if (hs.id === 'banc') openWait();
  else { learn(hs.learn); card(`${hs.icon} ${hs.label}`, txt(hs.text)); }
}
function knock() {
  const v = game.village; const e = v.npcs.elodie; const inside = !e.scene && game.time < 19 * 60;
  if (!inside) { card("🚪 L'atelier", "C'est fermé à clé. Personne ne répond."); return; }
  if (v.items.colis !== 'player') { card("🚪 L'atelier", txt("Tu entends une radio, et quelqu'un qui fredonne. Un mot est collé sur la porte : « Je travaille ! Merci de ne pas déranger — sauf si vous apportez mon colis. »"), [['Ne pas déranger', () => learn('parcel_wait')]]); return; }
  startTalk('elodie');
}

// ---------- Notebook: what everybody does all day ----------
function openNotebook(tab = 'agenda') {
  stopListening();
  document.querySelectorAll('[data-vtab]').forEach((b) => b.classList.toggle('active', b.dataset.vtab === tab));
  ['agenda', 'facts', 'scenes'].forEach((x) => show(`v-tab-${x}`, x === tab));
  renderAgenda(); renderFacts(); renderScenes(); setDial(Math.round(game.time));
  show('v-modal-book');
}
const COLS = 56;
function renderAgenda() {
  const g = $('v-agenda'); g.innerHTML = '';
  const head = document.createElement('div'); head.className = 'v-row v-head'; head.innerHTML = '<span></span>';
  for (let c = 0; c < COLS; c += 4) { const s = document.createElement('i'); s.style.gridColumn = `${c + 2} / span 4`; s.textContent = `${9 + Math.floor((30 + c * 15) / 60)}h${(30 + c * 15) % 60 || ''}`; head.append(s); }
  g.append(head);
  const now = Math.floor((game.time - 570) / 15);
  for (const id of Object.keys(game.village.npcs)) {
    const row = document.createElement('div'); row.className = 'v-row';
    const name = document.createElement('span'); name.textContent = npc(id).name; row.append(name);
    const seen = game.k.seen[id] || {};
    for (let c = 0; c < COLS; c++) {
      const b = document.createElement('button'); b.style.gridColumn = c + 2; const sc = seen[c];
      const t = 570 + c * 15;
      if (sc) { b.style.background = SCENE_COLORS[sc]; b.title = `${npc(id).name}, ${fmt(t)} : ${game.world.scenes[sc].shortName}`; } else b.title = `${npc(id).name}, ${fmt(t)} : ?`;
      if (c === now) b.classList.add('now');
      if (Object.entries(game.k.heard).some(([eid, h]) => Math.floor((h.t - 570) / 15) === c && Object.values(h.lines).some((l) => l.who === id))) b.textContent = '👂';
      b.onclick = () => { setDial(Math.max(START, t)); $('v-cell').textContent = b.title; };
      row.append(b);
    }
    g.append(row);
  }
  const lg = $('v-legend'); lg.innerHTML = '';
  Object.entries(SCENE_COLORS).forEach(([s, c]) => { const e = document.createElement('span'); e.innerHTML = `<i style="background:${c}"></i>`; e.append(game.world.scenes[s].shortName); if (s !== 'soiree_maison') lg.append(e); });
}
function setDial(t) {
  const d = $('v-dial'); d.min = START; d.max = END; d.value = t; t = Number(d.value);
  $('v-dial-label').textContent = clockLabel(t);
  const b = $('v-dial-go'); const now = Math.round(game.time);
  b.disabled = t === now || game.k.done; b.textContent = t < now ? `⏪ Revenir à ${fmt(t)}` : t > now ? `⏩ Attendre jusqu'à ${fmt(t)}` : 'Maintenant';
  b.onclick = () => { show('v-modal-book', false); if (t < now) rewind(t); else wait(t); };
}
function renderFacts() {
  const el = $('v-facts'); el.innerHTML = '';
  if (!game.k.facts.length) el.innerHTML = '<p class="modal-intro">Rien encore. Écoute les gens : ici, tout se dit à voix haute.</p>';
  [...game.k.facts].reverse().forEach((id) => { const f = FACTS[id]; const c = document.createElement('article'); c.className = 'v-fact'; const b = document.createElement('strong'); b.textContent = `${f[0]} ${txt(f[1])}`; const p = document.createElement('p'); french(p, txt(f[2])); c.append(b, p); el.append(c); });
}
function renderScenes() {
  const el = $('v-scenes'); el.innerHTML = '';
  const list = Object.entries(game.k.heard).sort((a, b) => a[1].t - b[1].t);
  if (!list.length) el.innerHTML = '<p class="modal-intro">Les conversations que tu entends arrivent ici. Tu peux les réécouter.</p>';
  list.forEach(([id, h]) => {
    const d = document.createElement('details'); d.className = 'v-scene'; const s = document.createElement('summary');
    const mastered = game.k.said.some((x) => x.startsWith(`${id}:`));
    s.textContent = `${fmt(h.t)} · ${txt(h.title)}${h.whole ? '' : ' (incomplet)'}${mastered ? ' ✨' : ''}`; d.append(s);
    Object.values(h.lines).forEach((l) => { const p = document.createElement('p'); const b = document.createElement('button'); b.className = 'btn-mini'; b.textContent = '🔊'; b.onclick = () => audio.speak({ text: l.text, voiceName: npc(l.who).voiceName, gender: npc(l.who).gender, lang: 'fr-FR' }); const n = document.createElement('b'); n.textContent = ` ${npc(l.who).name} : `; const t = document.createElement('span'); french(t, l.text, l.g); p.append(b, n, t); d.append(p); });
    el.append(d);
  });
}
function openWait() {
  const t = game.time; const opts = [15, 30, 60].map((m) => [`+${m} min`, () => wait(t + m)]);
  card('⏳ Attendre', "Tu t'assieds et tu regardes passer les gens. S'il se dit quelque chose de nouveau près de toi, tu l'entendras.", [['Annuler', null], ...opts]);
}

function rewind(t) {
  stopListening(); game.ff = null; show('v-ff', false);
  const from = Math.round(game.time);
  game.k.rewinds++;
  audio.playTimeRewindTransitionSfx();
  playRewindAnimation(from, t, fmt(t), () => {
    const log = game.village.log.filter((a) => a.t < t - 1e-6);
    load(log, t);
    const keys = Object.keys(game.trace).map(Number).filter((m) => m <= t).sort((a, b) => a - b);
    const [sc, x, y] = game.trace[keys.at(-1)] || ['place_cornieres', 620, 530];
    Object.keys(game.trace).forEach((m) => { if (Number(m) > t) delete game.trace[m]; });
    game.view.enterScene(sc, x, y, true);
    save();
  }, 'fr');
  $('rewind-fx-label').textContent = `Retour à ${fmt(t)}…`; $('rewind-fx-sub').textContent = '🧠 Toi, tu te souviens de tout';
}
function load(log, t) {
  game.village = Village.replay(game.world, THURSDAY, log.map((a) => ({ ...a })), t);
  game.village.log = game.village.log.slice(); game.time = game.village.t; game.seen = game.village.events.length;
  game.st.day.clockMinutes = Math.round(t); game.st.day.dayFlags.invited_to_soiree = Boolean(invited(game.village)); game.band = null;
}

function openSleep() {
  const v = game.village;
  if (game.time < 20 * 60 + 56) { card('🏠 Ton gîte', "Il est trop tôt pour dormir. Et puis, quand tu dors, la journée est finie pour de bon : même ta montre ne peut plus y revenir."); return; }
  const body = document.createElement('div');
  epilogue(v).forEach(([id, line]) => { const p = document.createElement('p'); p.className = 'v-epi'; french(p, txt(line)); body.append(p); });
  card('🌙 Ce jeudi, tel que tu le laisses', [body, 'Dormir, c’est garder cette journée telle quelle. Pour toujours.'], [['Pas encore', null], ['⏪ Ouvrir le carnet', () => openNotebook()], ['🌙 Dormir', () => {
    game.k.done = true; save();
    card('Vendredi n’existe pas encore.', [`Tu as dormi. Ce jeudi est à toi, ${game.st.displayName}, exactement comme il s'est passé.`, `${game.k.rewinds} retour(s) en arrière · ${Object.keys(game.k.heard).length} scènes entendues · ${game.k.said.length} réplique(s) dite(s) avant les autres.`], [['Revivre un nouveau jeudi', () => { localStorage.removeItem(SAVE); location.reload(); }]]);
  }]]);
}

// ---------- HUD, saving, boot ----------
function hud() { const c = clockLabel(game.time); if ($('v-clock').textContent !== c) $('v-clock').textContent = c; }
function save() {
  const s = game.st;
  try { localStorage.setItem(SAVE, JSON.stringify({ v: 1, k: game.k, log: game.village.log, t: r1(Math.floor(game.time)), trace: game.trace, hero: { name: s.displayName, gender: s.playerGender, romance: s.romancePreference, outfit: s.heroOutfit }, here: [game.view.sceneId, game.view.hero.x, game.view.hero.y], vocab: s.flaggedVocab, xp: s.linguisticXp })); } catch { /* private mode: play without saving */ }
}
const readSave = () => { try { return JSON.parse(localStorage.getItem(SAVE)); } catch { return null; } };

const HOTSPOTS = {
  place_cornieres: [{ id: 'banc', icon: '⏳', label: 'Banc sous les arcades', prompt: "S'asseoir et attendre", x: 556, y: 488 }, { id: 'ardoise', icon: '🍄', label: 'Les cèpes', prompt: 'Lire l’ardoise', x: 640, y: 612, text: "« Cèpes du matin, ramassés par Benoît. Ne pas demander où. »" }],
  carreyrou: [{ id: 'capo', icon: '🎸', label: 'Le banc', prompt: 'Regarder ce qui brille sur le banc', x: 548, y: 558, show: (v) => v.items.capo === 'banc' && v.where(v.npcs.julien).scene !== 'carreyrou' }],
  rue_notre_dame: [{ id: 'atelier', icon: '🚪', label: 'Un atelier', prompt: "Frapper à la porte de l'atelier", x: ATELIER[1], y: ATELIER[2] }, { id: 'vitrine', icon: '📚', label: 'La vitrine de Sabine', prompt: 'Lire le petit mot', x: 562, y: 560, learn: 'char', text: "« Ouvert quand je suis là. Objets trouvés : demandez, on a de tout. — PS : {E}, ton René Char est arrivé ! »" }],
  porte_notre_dame: [{ id: 'colis', icon: '📦', label: 'Le fourgon', prompt: 'Regarder les caisses', x: 918, y: 690, show: (v) => v.items.colis === 'porte' }],
  eglise_interieur: [{ id: 'colis', icon: '📦', label: 'Les caisses', prompt: 'Regarder les caisses de plus près', x: 800, y: 495, show: (v) => v.items.colis === 'eglise' }, { id: 'siege', icon: '🪑', label: 'Une place', prompt: "S'installer pour le concert", x: 664, y: 575, show: (v) => v.t >= 1135 && v.t < 1170 }],
  eglise_parvis: [{ id: 'affiche', icon: '🎶', label: 'L’affiche', prompt: "Lire l'affiche", x: 735, y: 640, text: "« CE SOIR, 19h30 — Trio acoustique. Guitare : Julien. Essais à 14h30. Entrée libre. »" }],
  cafe_cornieres: [{ id: 'banc', icon: '⏳', label: 'Une table libre', prompt: "S'installer et attendre", x: 960, y: 600 }],
  rue_justice: [{ id: 'gite', icon: '🏠', label: 'Ton gîte', prompt: 'Rentrer au gîte', x: 730, y: 596 }, { id: 'banc', icon: '⏳', label: 'Un banc', prompt: "S'asseoir et attendre", x: 800, y: 620 }],
  rue_saint_jacques: [{ id: 'pancarte', icon: '🧀', label: 'La fromagerie', prompt: 'Lire la pancarte', x: 575, y: 600, text: "« Fromagerie Nadia — ouverte le matin. Le Cabécou : petit, rond, redoutable. »" }],
  soiree_maison: []
};

async function boot() {
  const world = await (await fetch('./data/monpazier/world.json?v=18')).json();
  Object.values(world.scenes).forEach((s) => { s.hotspots = HOTSPOTS[s.id] || []; });
  const gate = world.scenes.rue_justice.portals.find((p) => p.targetScene === 'soiree_maison');
  delete gate.requiresFlag; gate.label = 'Une porte en bois'; gate.icon = '🚪';
  world.eavesdrops = []; game.world = world;
  world.strollerLines = world.strollerLines || [];
  const s = readSave();
  if (s?.hero) { $('v-name').value = s.hero.name; $('v-gender').value = s.hero.gender; $('v-romance').value = s.hero.romance; show('v-continue', !s.k.done); $('v-continue').textContent = `▶ Continuer (${clockLabel(s.t)})`; }
  $('v-continue').onclick = () => enter(readSave());
  $('v-new').onclick = () => enter(null);
  syncSettings();
  $('v-boot').textContent = ''; $('v-new').disabled = false;
}

function enter(s) {
  stopListening(); game.ff = null;
  const h = s?.hero || { name: $('v-name').value.trim() || 'Alex', gender: $('v-gender').value, romance: $('v-romance').value, outfit: 'travel' };
  const st = createDefaultSave('profile_1', h.name, '', 'normal', h.gender, h.romance, h.outfit);
  st.profileId = null; st.act = 'village'; st.uiLang = 'fr'; st.flaggedVocab = s?.vocab || {}; st.linguisticXp = s?.xp || 0;
  st.day = { clockMinutes: START, sceneId: 'place_cornieres', locationId: 'place_cornieres', heroX: 620, heroY: 560, dayFlags: {}, npcMoods: {}, npcRapport: {}, completedScenes: {}, heardEavesdrops: {}, inventory: [], npcDelays: {}, triggeredEvents: [] };
  game.st = st; game.k = { ...freshKnowledge(), ...(s?.k || {}) }; game.trace = s?.trace || {};
  applyRomanceToWorldData(game.world, st);
  audio.unlock(); audio.setPlayerNamePronunciation(h.name, '');
  load(s?.log || [], s?.t || START);
  dialogue = dialogue || new DialogueController({ audio, getState: () => game.st, getWorldData: () => game.world, onWordTap: openWord, onOpenJournal: () => {}, onSceneFinished: endTalk, onCutsceneRequested: () => {}, onHudRefresh: () => {}, onToast: () => {} });
  const present1 = Object.getPrototypeOf(dialogue).presentAudioFirstLine;
  dialogue.presentAudioFirstLine = function (...a) { present1.apply(this, a); if (audioOff() || game.k.subs === 'on') this.revealText(); };
  show('v-title', false); show('v-shell');
  const here = s?.here || ['place_cornieres', 620, 560];
  if (!game.view) {
    game.view = new VillageView({
      game, canvas: $('world-canvas'), worldData: game.world, getState: () => game.st, isBlockedByUi: blocked,
      onTalkNpc: (n) => { if (!game.ff?.busy) startTalk(n.id); }, onEavesdrop: () => {}, onHotspot: (x) => { if (!game.ff?.busy) { stopListening(); hotspot(x); } },
      onStrollerTap: () => {}, onLockedToast: () => {}, onPortalBookmark: () => {}, onWorldTimeChanged: () => {}, onLiveClockTick: () => {}, onPlayerAction: () => {},
      onHeroFootstep: (i) => audio.playFootstep(i), onSceneChanged: (sc) => { $('v-place').textContent = sc.shortName; },
      onProximityChanged: (p) => { show('btn-proximity-interact', Boolean(p)); if (p) $('btn-proximity-interact').textContent = `[E] ${p.kind === 'npc' ? `💬 ${p.payload.name} — ${txt(game.village.npcs[p.id].act || '')}` : p.label}`; }
    });
  }
  game.view.resize(); game.view.enterScene(here[0], here[1], here[2], true); game.view.start();
  game.time = Math.max(game.time, game.village.t); everyMinute(); hud();
  if (!s) intro();
}

function intro() {
  card('Jeudi, 9h40 — Monpazier', [
    `${game.st.displayName}, tu viens d'arriver. Le marché, les arcades, le soleil. Tu ne connais personne.`,
    'Tu as une montre un peu spéciale. Tu le sais depuis longtemps, et tu n’en parles jamais : elle te ramène à n’importe quelle minute de la journée. Le village oublie. Toi, non. Une seule limite : quand tu dors, la journée est finie.'
  ], [['How to play (English)', howTo], ['Entrer dans la journée', null]]);
}
function howTo() {
  const d = document.createElement('div'); d.className = 'v-how';
  d.innerHTML = `<p><b>The village runs without you.</b> Everyone has their own day. They meet, talk, wait, carry things. Nothing waits for you.</p>
  <p><b>👂 Listen.</b> Stand near people who are talking. The first time, you get sound only; click a line to read it. The second time you hear a scene, the text is shown.</p>
  <p><b>🗣️ Say it first.</b> When you've heard a line before, you can say it before they do.</p>
  <p><b>💬 Talk.</b> Press E or click someone. Talking takes time, for them too. If you hold someone up, they will be late, and their day changes.</p>
  <p><b>⏳ Notebook.</b> It records where you have seen everyone, what you heard and what you know. Use it to rewind to any minute, or to wait. Going back undoes everything you did after that minute, but you keep what you learned.</p>
  <p>There is no quest list. Watch how the day ends first, then decide what you would change.</p>
  <p>Move with a click, WASD or the arrow keys.</p>`;
  card('How to play', d, [['Entrer dans la journée', null]]);
}

function syncSettings() {
  $('v-set-gemini').value = getGeminiKey(); $('v-set-tts').value = getCloudTtsKey(); $('v-set-engine').value = getVoiceEngine(); $('v-set-rate').value = getSpeakingRate(); $('v-set-bgm').value = Math.round(audio.bgmVolume * 100); $('v-set-mute').checked = muted();
}
function bind() {
  $('v-btn-book').onclick = () => { if (!blocked()) openNotebook(); }; $('v-watch').onclick = $('v-btn-book').onclick;
  $('v-btn-map').onclick = () => { if (!blocked() && !game.ff?.busy) openMap(); };
  $('v-btn-set').onclick = () => { syncSettings(); show('v-modal-set'); }; $('v-title-set').onclick = () => { syncSettings(); show('v-modal-set'); };
  $('v-btn-help').onclick = () => { if (!blocked()) howTo(); };
  document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => show(b.dataset.close, false); });
  document.querySelectorAll('[data-vtab]').forEach((b) => { b.onclick = () => openNotebook(b.dataset.vtab); });
  $('v-dial').oninput = (e) => setDial(Number(e.target.value));
  document.querySelectorAll('[data-nudge]').forEach((b) => { b.onclick = () => setDial(Number($('v-dial').value) + Number(b.dataset.nudge)); });
  $('v-hint').onclick = () => { const p = $('v-hint-text'); french(p, txt(hint(game.village, knows))); show('v-hint-text'); };
  $('btn-proximity-interact').onclick = () => game.view.triggerNearestPrompt();
  $('v-ff').onclick = () => { if (game.ff && !game.ff.busy) { game.ff = null; show('v-ff', false); } };
  const hold = (on) => (e) => { e.preventDefault(); game.holdFf = on; $('v-speed').classList.toggle('on', on); };
  $('v-speed').onpointerdown = hold(true); ['pointerup', 'pointerleave', 'pointercancel'].forEach((x) => $('v-speed').addEventListener(x, hold(false)));
  $('v-replay').onclick = () => game.replay?.(); $('v-pause').onclick = () => { game.paused = !game.paused; $('v-pause').textContent = game.paused ? '▶' : '⏸'; };
  $('v-subs').onclick = () => { game.k.subs = game.k.subs === 'on' ? 'auto' : 'on'; $('v-subs').classList.toggle('on', game.k.subs === 'on'); };
  $('btn-zoom-in').onclick = () => game.view.adjustZoom(0.14); $('btn-zoom-out').onclick = () => game.view.adjustZoom(-0.14);
  $('v-set-save').onclick = () => { setGeminiKey($('v-set-gemini').value); setCloudTtsKey($('v-set-tts').value); setVoiceEngine($('v-set-engine').value); setSpeakingRate(Number($('v-set-rate').value)); localStorage.setItem(MUTE, $('v-set-mute').checked ? '1' : '0'); show('v-modal-set', false); };
  $('v-set-bgm').oninput = (e) => audio.setBgmVolume(Number(e.target.value) / 100);
  addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; const m = [...document.querySelectorAll('.modal-backdrop:not(.hidden)')].at(-1); if (m && m.id !== 'v-card') m.classList.add('hidden'); });
  addEventListener('pagehide', () => { if (game.village && !game.k.done) save(); });
}
Object.assign(game, { startTalk, rewind, wait, hotspot, card, openNotebook, learn, txt, hint: () => hint(game.village, knows), enter, save });
bind();
boot().catch((e) => { $('v-boot').textContent = `Erreur : ${e.message}`; });
