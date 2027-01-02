// Cutscenes that move: painted sets, the real characters, a camera, and now and then something for you to do.
import { RATE } from './level.js';
import { t, setLang, UI } from './ui.js';

const S = (n) => `./assets/scenes/${n}.webp?v=14`;
const P = (n) => `./assets/sprites/${n}.webp?v=14`;
const $ = (id) => document.getElementById(id);
const W = 1344, H = 756;
const SKIP = Symbol('skip');
const CRACKS = ['0 0,46% 0,38% 52%,0 60%', '46% 0,100% 0,78% 44%,38% 52%', '78% 44%,100% 0,100% 62%,60% 70%', '0 60%,38% 52%,34% 100%,8% 100%', '38% 52%,60% 70%,58% 100%,34% 100%', '60% 70%,100% 62%,88% 100%,58% 100%', '38% 52%,78% 44%,60% 70%']; // the painted mug, in seven pieces
const SPILL = '<svg viewBox="0 0 130 46" width="64"><g fill="#5b3216" opacity=".5"><path d="M22 26c-9-5-4-12 9-12 9 0 11-6 25-6 12 0 14 4 25 3 14-1 31 2 29 10-1 6-13 5-19 9-8 6-20 3-29 5-14 4-20-2-26-3-5-1-9-3-14-6z"/><path d="M100 32c8-2 20 0 18 4s-16 3-18 0zM8 33c3-3 11-2 10 1s-10 3-10-1zM60 42c2-2 9-1 8 1s-8 2-8-1z"/></g><path d="M44 16c7-3 15-3 21-2M78 27c6 0 12-1 16-3" stroke="#f6dcae" stroke-width="1.6" fill="none" opacity=".5" stroke-linecap="round"/></svg>';
const DIAL = '<svg viewBox="0 0 160 160"><defs><radialGradient id="cF" cx="50%" cy="42%" r="58%"><stop offset="0%" stop-color="#fbf0d2"/><stop offset="100%" stop-color="#cfb27a"/></radialGradient></defs><rect x="146" y="72" width="13" height="16" rx="4" fill="#d49e46" class="cine-crown"/><circle cx="80" cy="80" r="68" fill="url(#cF)" stroke="#c98b2b" stroke-width="8"/>' + [...Array(12)].map((_, i) => `<line x1="80" y1="20" x2="80" y2="${i % 3 ? 26 : 32}" stroke="#5a3d14" stroke-width="3" transform="rotate(${i * 30} 80 80)"/>`).join('') + '<line id="cine-hh" x1="80" y1="84" x2="80" y2="50" stroke="#2c1c08" stroke-width="5" stroke-linecap="round"/><line id="cine-mh" x1="80" y1="86" x2="80" y2="32" stroke="#2c1c08" stroke-width="3" stroke-linecap="round"/><circle cx="80" cy="80" r="5" fill="#9c5a1c"/></svg>';

export class Cinema {
  constructor({ audio, audioOff, fast }) {
    Object.assign(this, { audio, audioOff, fast }); this.active = false; this.pending = null;
    $('cine-next').onclick = (e) => { e.stopPropagation(); this.advance(); };
    $('cine').onclick = (e) => { if (!e.target.closest('button')) this.advance(); };
    $('cine-skip').onclick = (e) => { e.stopPropagation(); this.skipping = true; this.pending?.(SKIP); };
    addEventListener('keydown', (e) => { if (this.active && !e.repeat && [' ', 'Enter', 'ArrowRight'].includes(e.key) && e.target.tagName !== 'BUTTON') { e.preventDefault(); this.advance(); } });
    addEventListener('resize', () => this.active && this.aim(...(this.cam || [W / 2, H / 2, 1, 0])));
  }
  advance() { if (this.promptOn) return; this.pending?.(); }
  async play(script) {
    this.active = true; this.skipping = false; this.promptOn = false; $('cine').classList.remove('hidden'); $('cine-line').classList.add('hidden'); $('cine-props').innerHTML = ''; $('cine-actors').innerHTML = ''; $('cine-clock').textContent = '';
    try { await script(this); } catch (e) { if (e !== SKIP) throw e; }
    this.audio.stopVoice?.(); this.audio.stopCutsceneSfx?.();
    $('cine-act').classList.add('hidden'); $('cine-dial').classList.add('hidden'); $('cine-dial').classList.remove('aside'); $('cine-chips').innerHTML = ''; $('cine-title').classList.add('hidden');
    this.active = false; $('cine').classList.remove('night', 'rewinding'); $('cine').classList.add('hidden'); this.pending = null;
  }
  wait(ms) { return new Promise((ok, no) => { if (this.skipping) { no(SKIP); return; } let me; const id = setTimeout(() => { if (this.pending === me) this.pending = null; ok(); }, this.fast() ? 1 : ms); me = (r) => { if (r === SKIP) { clearTimeout(id); no(SKIP); } }; this.pending = me; }); }
  until() { return new Promise((ok, no) => { if (this.skipping) { no(SKIP); return; } const done = (r) => { this.pending = null; if (r === SKIP) no(SKIP); else ok(); }; this.pending = done; if (this.fast()) setTimeout(done, 1); }); }
  set(bg, cam) { const el = $('cine-bg'); el.style.visibility = bg ? 'visible' : 'hidden'; if (bg) el.src = S(bg); if (cam) this.aim(cam[0], cam[1], cam[2], 0); }
  aim(x, y, z, ms = 0) {
    this.cam = [x, y, z, 0]; const w = innerWidth, h = innerHeight; const s = Math.max(w / W, h / H) * z;
    const tx = Math.min(0, Math.max(w - W * s, w / 2 - x * s)), ty = Math.min(0, Math.max(h - H * s, h / 2 - y * s));
    const el = $('cine-world'); el.style.transition = ms && !this.fast() ? `transform ${ms}ms cubic-bezier(.35,0,.3,1)` : 'none'; el.style.transform = `translate(${tx}px,${ty}px) scale(${s})`; void el.offsetWidth; // a cut is a cut: do not animate from the previous shot
  }
  actor(id, sprite, x, y, h, flip = false) {
    let el = $(`cine-a-${id}`); if (!el) { el = document.createElement('img'); el.id = `cine-a-${id}`; $('cine-actors').append(el); }
    el.src = P(sprite); el.style.cssText = `height:${h}px;left:${x}px;top:${y}px;transform:translate(-50%,-100%) scaleX(${flip ? -1 : 1})`; return el;
  }
  // who: null = your own thoughts. raw lines go through `say` in game.js for level and translation.
  async say(who, text, { voice = null, en = '', clock = null, kicker = null, ms = 0 } = {}) {
    if (clock) $('cine-clock').textContent = clock;
    $('cine-line').classList.remove('hidden'); $('cine-line').classList.toggle('thought', !who);
    $('cine-who').textContent = who || kicker || ''; $('cine-text').textContent = text; $('cine-en').textContent = en; $('cine-next').textContent = t('cont');
    if (voice && !this.audioOff(voice.lang)) this.audio.speak({ text, ...voice }).catch(() => {});
    if (ms) await this.wait(ms); else await this.until();
  }
  async prompt(label, watch = false) {
    const b = $('cine-act'); $('cine-dial').classList.toggle('ready', watch); b.textContent = label; b.classList.remove('hidden'); this.promptOn = true; $('cine-next').classList.add('hidden');
    try { await new Promise((ok, no) => { if (this.skipping) { no(SKIP); return; } this.pending = (r) => (r === SKIP ? no(SKIP) : ok()); b.onclick = (e) => { e.stopPropagation(); this.pending = null; ok(); }; if (this.fast()) setTimeout(ok, 1); }); }
    finally { this.promptOn = false; $('cine-dial').classList.remove('ready'); b.classList.add('hidden'); $('cine-next').classList.remove('hidden'); }
  }
  quiet() { $('cine-line').classList.add('hidden'); }
  black() { this.set(null); $('cine-actors').innerHTML = ''; $('cine-props').innerHTML = ''; }
  noise(kind) { // small sounds the game does not have yet
    const c = this.audio.ctx; if (!c || c.state !== 'running') return; const now = c.currentTime;
    const ping = (f, at, d, v, type = 'sine') => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, now + at); g.gain.exponentialRampToValueAtTime(0.0001, now + at + d); o.connect(g).connect(c.destination); o.start(now + at); o.stop(now + at + d); };
    if (kind === 'crash') [2100, 3300, 2700, 4100, 1700, 3700].forEach((f, i) => ping(f, i * 0.035, 0.28, 0.07, 'triangle'));
    if (kind === 'tick') ping(1900, 0, 0.03, 0.05, 'square');
    if (kind === 'clunk') { ping(95, 0, 0.3, 0.25); ping(480, 0, 0.06, 0.08, 'square'); }
    if (kind === 'horn') { ping(392, 0, 0.35, 0.07, 'sawtooth'); ping(494, 0, 0.35, 0.07, 'sawtooth'); ping(392, 0.45, 0.6, 0.07, 'sawtooth'); ping(494, 0.45, 0.6, 0.07, 'sawtooth'); }
  }
  // The watch itself: hands wind from one minute to another
  async dial(from, to, ms) {
    $('cine-dial').innerHTML = DIAL; $('cine-dial').classList.remove('hidden'); const hh = $('cine-hh'), mh = $('cine-mh');
    const put = (m) => { mh.setAttribute('transform', `rotate(${(m % 60) * 6} 80 80)`); hh.setAttribute('transform', `rotate(${(m % 720) * 0.5} 80 80)`); };
    put(from); if (this.fast()) { put(to); return; }
    const t0 = performance.now(); await new Promise((ok) => { const f = (n) => { const k = Math.min(1, (n - t0) / ms); put(from + (to - from) * (1 - (1 - k) ** 2)); if (k < 1 && !this.skipping) requestAnimationFrame(f); else ok(); }; requestAnimationFrame(f); });
    if (this.skipping) throw SKIP; // no wait here: the hands turn while a line is on screen, and that line must keep its Continue
  }
}

const EN_M = { voiceName: 'en-US-Chirp3-HD-Kore', gender: 'FEMALE', lang: 'en-US' };
const TITLE = 'contretemps · [kɔ̃.tʁə.tɑ̃] · noun, masculine';

// ---------- 1. The mug ----------
export function coldOpen(hero) {
  return async (c) => {
    const heroSprite = hero.gender === 'female' ? 'hero_f_travel' : 'hero_idle';
    const mine = (s, o) => c.say(null, s, o);
    c.black(); for (let i = 0; i < 4; i++) { c.noise('tick'); await c.wait(520); }
    await mine('Somewhere in this story, I do something that can’t be undone.');
    await mine('This isn’t that part. This is the part with the mug.');
    c.quiet(); c.set('prologue_home', [672, 378, 1]); c.actor('hannah', 'hannah_idle', 598, 424, 205); c.actor('hero', heroSprite, 745, 452, 215, true);
    const props = document.getElementById('cine-props'); props.innerHTML = `<div id="cine-spill">${SPILL}</div><img id="cine-mug" alt="" src="${P('moms_mug')}">`; const mug = document.getElementById('cine-mug'), spill = document.getElementById('cine-spill');
    // She holds the cup she is painted with. When it leaves her hands, the same cup falls and her hands are empty.
    const held = (yes) => { c.actor('hannah', yes ? 'hannah_idle' : 'hannah_empty', 598, 424, 205); mug.style.visibility = yes ? 'hidden' : 'visible'; }; new Image().src = P('hannah_empty');
    held(true); c.aim(672, 352, 1.85, 3200); await c.wait(2000);
    const hannah = (s, o) => c.say('Hannah', s, { voice: EN_M, ...o });
    await hannah(`Morning, ${hero.name}. Look at you, packed a whole day early. Coffee? Careful, it’s Mom’s—`, { clock: 'Tuesday, 9:29 a.m.' });
    c.quiet(); held(false);
    const fall = mug.animate([{ transform: 'translate(0,0) rotate(0)' }, { transform: 'translate(26px,-9px) rotate(40deg)', offset: 0.3 }, { transform: 'translate(72px,120px) rotate(250deg)' }], { duration: c.fast() ? 1 : 1150, easing: 'cubic-bezier(.45,0,.9,.75)', fill: 'forwards' });
    await c.wait(1120); c.noise('crash'); mug.style.visibility = 'hidden';
    const bits = CRACKS.map((p, i) => { const d = document.createElement('i'); d.className = 'cine-bit'; d.style.cssText = `left:677px;top:411px;background-image:url(${P('moms_mug')});clip-path:polygon(${p})`; props.append(d); const a = i * 0.9 + 0.3; return d.animate([{ transform: 'translate(0,0) rotate(0)' }, { transform: `translate(${Math.cos(a) * (20 + (i % 3) * 9)}px,${Math.sin(a) * 13 + 2}px) rotate(${i * 67 - 150}deg) scale(1.15)` }], { duration: c.fast() ? 1 : 420, easing: 'ease-out', fill: 'both' }); });
    bits.push(spill.animate([{ transform: 'scale(.1)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: c.fast() ? 1 : 420, easing: 'ease-out', fill: 'both' }));
    await c.wait(1100);
    await hannah('…That was Mom’s.');
    await mine('Hi. That’s my sister Hannah. And that, on the floor, was the last thing our mother bought in Paris.');
    await mine('Most people would say sorry here, and mean it for the next ten years.');
    await mine('I have a watch.');
    c.quiet(); document.getElementById('cine-dial').classList.add('aside'); await c.dial(569, 569, 1); await c.prompt('⌚ Turn back time', true);
    c.audio.playTimeRewindTransitionSfx?.(); c.dial(569, 568, 1600).catch(() => {}); document.getElementById('cine').classList.add('rewinding');
    bits.forEach((b) => b.reverse()); await c.wait(430); mug.style.visibility = 'visible'; bits.forEach((b) => b.effect.target.remove()); fall.reverse(); fall.finished.then(() => held(true)).catch(() => {});
    document.getElementById('cine-clock').textContent = 'Tuesday, 9:28 a.m.'; await c.wait(1300); document.getElementById('cine-dial').classList.add('hidden'); document.getElementById('cine-dial').classList.remove('aside'); document.getElementById('cine').classList.remove('rewinding');
    await hannah(`Morning, ${hero.name}. Look at you, packed a whole day early. Coffee? Careful, it’s Mom’s—`, { ms: 2600 });
    mug.getAnimations().forEach((a) => a.cancel()); held(false);
    const slow = mug.animate([{ transform: 'translate(0,0) rotate(0)' }, { transform: 'translate(40px,48px) rotate(120deg)' }], { duration: c.fast() ? 1 : 5200, easing: 'ease-in', fill: 'forwards' });
    c.quiet(); await c.prompt('✋ Catch it'); slow.pause();
    mug.animate([{ transform: 'translate(40px,48px) rotate(120deg)' }, { transform: `translate(${hero.gender === 'female' ? '160px,50px' : '108px,46px'}) rotate(360deg)` }], { duration: c.fast() ? 1 : 300, fill: 'forwards' }); c.audio.playSfx('best'); await c.wait(500);
    await hannah('…Okay. How did you do that?');
    await mine('She doesn’t remember it breaking. For her, it never broke.');
    // The rules, each one shown and not only said
    c.quiet(); document.getElementById('cine-actors').innerHTML = ''; props.innerHTML = ''; document.getElementById('cine-clock').textContent = '';
    if (hero.gender === 'female') { c.set('prologue_cafe', [672, 340, 1.5]); } else { c.set('cutscene_rewind', [672, 378, 1]); c.aim(690, 430, 1.55, 9000); }
    await mine('I’ve had it for years. I’ve never told anyone. Here’s what I know about it.');
    c.set('prologue_home', [760, 420, 1.5]); document.getElementById('cine').classList.add('night'); await c.dial(569, 569, 1);
    c.dial(569, 380, 2600).catch(() => {}); await mine('One. It takes me back to any minute of today. Ten seconds ago, or breakfast.', { kicker: 'Rule one' });
    await mine('Two. Everyone else forgets. I don’t. Nothing comes back with me: no money, no objects. Only what I know.', { kicker: 'Rule two' });
    await mine('Three. People live the same day again, word for word, step for step. Until I get in the way.', { kicker: 'Rule three' });
    c.dial(380, 1439, 2600).catch(() => {}); await mine('Four. When I fall asleep, the day closes. After that, the watch can’t take me back into it. What’s done is done.', { kicker: 'Rule four' });
    await mine('I’ve tried to get around rule four. We don’t need to talk about that.');
    c.quiet(); document.getElementById('cine-dial').classList.add('hidden'); document.getElementById('cine').classList.remove('night'); c.black();
    const ti = document.getElementById('cine-title'); ti.classList.remove('hidden'); ti.innerHTML = '<h1>Contretemps</h1><p></p><small></small>'; ti.children[1].textContent = TITLE; ti.children[2].textContent = '1. a mishap that upsets your timing   2. in music: a note played against the beat';
    c.audio.playConcertChordSfx?.(); await c.until(); ti.classList.add('hidden');
  };
}

// ---------- 2. From Tuesday night to the landing ----------
export function departure(hero, chooseLevel) {
  return async (c) => {
    const mine = (s, o) => c.say(null, s, o);
    c.set('prologue_home', [900, 430, 1.7]); document.getElementById('cine').classList.add('night');
    c.noise('horn'); await c.say('Aunt Sylvie, outside', `${hero.name} ! Il est cinq heures ! On y va !`, { clock: 'Wednesday, 4:58 a.m.', voice: { voiceName: 'fr-FR-Chirp3-HD-Vindemiatrix', gender: 'FEMALE', lang: 'fr-FR' }, en: 'It’s five o’clock! Let’s go!' });
    await mine('I’m up. I’m up.'); await mine('Passport. Suitcase. Two shoes, possibly a pair.');
    c.quiet(); c.aim(245, 150, 3.1, 2600); document.getElementById('cine-props').innerHTML = '<div id="cine-plug">🔌</div>';
    await c.wait(1900); await mine('And that’s everything.', { clock: '' }); c.quiet(); await c.wait(1500);
    document.getElementById('cine').classList.remove('night'); document.getElementById('cine-props').innerHTML = '';
    c.set('cutscene_plane_clouds', [560, 378, 1.25]); c.aim(820, 378, 1.35, 16000); c.audio.playFlightCutsceneSfx?.('takeoff');
    await mine('Somewhere over the Atlantic. Phone at nine percent. I reach into my bag for the adapter.', { clock: 'Wednesday, 1:10 p.m.' });
    await mine('…'); await mine('It’s on the counter.');
    await mine('Fine. That’s what the watch is for. Back to last night, adapter in the bag, done.');
    c.quiet(); await c.dial(13 * 60 + 10, 13 * 60 + 10, 1); await c.prompt('⌚ Turn back time', true);
    c.audio.playTimeRewindTransitionSfx?.(); await c.dial(13 * 60 + 10, 4 * 60 + 58, 1900); c.noise('clunk'); document.getElementById('cine-dial').classList.add('stuck'); document.getElementById('cine-clock').textContent = 'Wednesday, 4:58 a.m.'; await c.wait(900);
    await mine('4:58. Further. Yesterday.'); c.quiet(); document.getElementById('cine-dial').classList.remove('stuck'); await c.prompt('⌚ Press harder', true);
    c.noise('clunk'); document.getElementById('cine-dial').classList.add('stuck'); await c.wait(700);
    await mine('4:58 is the minute I woke up. The watch won’t go past it. It never has.');
    await mine('Rule four. I slept, so Tuesday is closed. The adapter stays on that counter for good.');
    document.getElementById('cine-dial').classList.add('hidden');
    await mine('It’s only an adapter. I can live with losing an adapter.', { clock: '' });
    await mine('But I do wonder, sometimes, what I’d do if it were something that mattered.');
    c.quiet(); await chooseLevel();
    c.set('cutscene_plane_dordogne', [672, 378, 1]); c.aim(760, 420, 1.3, 14000);
    await mine('One night in an airport hotel, one more small plane. And then, under the wing: the Dordogne.', { clock: 'Thursday, 8:35 a.m.' });
    c.audio.playFlightCutsceneSfx?.('landing'); await mine('Here we go.'); c.quiet();
  };
}

// ---------- 3. The wheels touch down, and the language changes ----------
export const ARRIVAL = [
  ['Mesdames et messieurs, bienvenue à Bergerac. Il est huit heures quarante et il fait un temps magnifique.', 'Mesdames et messieurs, bienvenue à Bergerac. Il est huit heures quarante. Il fait beau.', 'Ladies and gentlemen, welcome to Bergerac. It is 8:40 and the weather is beautiful.'],
  ['Et voilà, Monpazier ! Vous tombez bien : le jeudi, c’est jour de marché. Allez, bon séjour !', 'Voilà, c’est Monpazier ! Le jeudi, il y a le marché. Bon séjour !', "Here we are, Monpazier! You've picked a good day: Thursday is market day. Right, enjoy your stay!"],
  ['Un village de cinq cents habitants. Dans une heure, ils sauront tous que je suis là.', 'Un petit village : cinq cents personnes. Dans une heure, tout le monde va savoir que je suis là.', 'A village of five hundred people. In an hour, every one of them will know I’m here.'],
  ['Moi, je ne connais personne. Pas encore.', 'Moi, je ne connais personne. Pas encore.', 'I don’t know anybody. Yet.']
];
export function arrival(band, onLand) {
  return async (c) => {
    const line = (i, who, voice) => { const b = band(); const [full, easy, en] = ARRIVAL[i]; return c.say(who, b === 1 ? easy : full, { en: b < 3 ? en : '', voice: voice && { lang: 'fr-FR', ...voice } }); };
    c.set('cutscene_plane_dordogne', [760, 420, 1.3]); c.aim(672, 520, 1.6, 9000);
    const chips = document.getElementById('cine-chips'); chips.innerHTML = '';
    const keys = ['book', 'map', 'settings', 'replay', 'say', 'now'];
    keys.forEach((k) => { const e = document.createElement('span'); e.textContent = UI.en[k]; chips.append(e); });
    await c.wait(700); setLang('fr', true); onLand();
    for (const [i, e] of [...chips.children].entries()) { e.classList.add('flip'); await c.wait(170); e.textContent = UI.fr[keys[i]]; e.classList.add('fr'); c.noise('tick'); }
    document.getElementById('cine-skip').textContent = t('skip');
    await line(0, 'Dans l’avion', { voiceName: 'fr-FR-Chirp3-HD-Leda', gender: 'FEMALE' });
    chips.innerHTML = '';
    c.set('porte_notre_dame', [672, 420, 1.05]); c.aim(760, 470, 1.5, 9000); await line(1, 'Le chauffeur', { voiceName: 'fr-FR-Chirp3-HD-Charon', gender: 'MALE' });
    c.set('place_aerial', [672, 300, 1]); c.aim(560, 420, 1.5, 11000); await line(2, null); await line(3, null);
  };
}
export { RATE };
