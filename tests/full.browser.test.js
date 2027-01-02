// ⚠️ SPOILERS. Plays Full Build v2 in Chrome: opening, prologue loop, landing, first hours of Thursday.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const ROOT = fileURLToPath(new URL('..', import.meta.url)); const SHOTS = process.env.SHOTS;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const h = (a, b = 0) => a * 60 + b;
async function start(query = 'debug=1&fast=1') {
  const server = http.createServer(async (q, r) => { try { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); const b = await readFile(join(ROOT, p)); r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'text/plain' }).end(b); } catch { r.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : { channel: process.env.CHROME_CHANNEL || 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/net::|Failed to load/.test(m.text()) && errors.push(m.text()));
  await page.route((u) => u.origin !== base, (r) => r.abort());
  const open = async () => { await page.goto(`${base}/full.html?${query}`); await page.waitForFunction(() => !document.getElementById('v-new').disabled); }; await open();
  const ev = (f, a) => page.evaluate(f, a); const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
  const idle = async () => { for (let i = 0; i < 900; i++) { const s = await ev(() => { const c = __full; if (!document.getElementById('cutscene-overlay').classList.contains('hidden')) { document.getElementById('cutscene-next-btn').click(); return true; } return c.cinema.active || Boolean(c.ff?.busy) || !document.getElementById('rewind-fx').classList.contains('hidden'); }); if (!s) return; await page.waitForTimeout(40); } throw new Error('never idle'); };
  const g = { page, errors, ev, idle, open, shot, close: async () => { await browser.close(); server.close(); }, time: () => ev(() => __full.time), f: (x) => ev((n) => __full.village.f[n], x),
    until: async (t, stop = null) => { for (let i = 0; i < 4000; i++) { await idle(); const s = await ev(([m, sc]) => { const c = __full; const vis = (x) => !document.getElementById(x).classList.contains('hidden'); if (vis('v-card')) { if (sc && document.getElementById('v-card-title').textContent.includes(sc)) return true; document.querySelector('#v-card-actions button').click(); return false; } if (vis('v-cue')) { const s = document.getElementById('v-cue-skip'); (s.offsetParent ? s : document.querySelector('#v-cue-choices button:not(:disabled)'))?.click(); return false; } if (c.time >= m - 0.01) return true; if (!c.ff && !c.gate) c.wait(m); return false; }, [t, stop]); if (s) return; await page.waitForTimeout(15); } throw new Error(`stuck before ${t} at ${await g.time()}`); },
    go: async (sc) => { await idle(); if (await ev((s) => __full.view.sceneId === s, sc)) return; await page.click('#v-btn-map'); await page.click(`.v-dest[data-scene=${sc}]`); await idle(); assert.equal(await ev(() => __full.view.sceneId), sc); },
    talk: async (npc, says) => { await idle(); assert.ok(await ev((n) => __full.view.npcRuntime[n].sceneId === __full.view.sceneId, npc), `${npc} absent at ${await g.time()}`); await ev((n) => __full.view.onTalkNpc(__full.world.npcs[n]), npc); await g.say(says); },
    say: async (says) => { for (const s of says) { const b = page.locator('#dlg-response-area .choice-btn:not(:disabled)', { hasText: s }).first(); for (let i = 0; i < 12 && !(await b.count()); i++) { const c = page.locator('#dlg-response-area .btn-primary').first(); if (await c.count()) await c.click({ timeout: 500 }).catch(() => {}); await page.waitForTimeout(60); } await b.click({ timeout: 3000 }); await page.waitForTimeout(90); } },
    bye: async () => { await page.click('#btn-dlg-close'); await idle(); },
    buy: async (who, ids, how, name) => { await g.talk(who, ['Je peux regarder']); await page.waitForTimeout(150); const nx = page.locator('#dlg-response-area .btn-primary'); if (await nx.count()) await nx.click(); await page.waitForSelector('.f-shop', { timeout: 8000 }); for (const id of ids) await page.click(`.f-item[data-item=${id}]`); if (name) await shot(name); await page.locator('#v-card button', { hasText: how }).first().click(); await page.waitForTimeout(80); await idle(); },
    card: async (i = -1) => { await page.waitForSelector('#v-card:not(.hidden)', { timeout: 8000 }); const b = page.locator('#v-card-actions button, .f-levels button'); await (i < 0 ? b.last() : b.nth(i)).click(); await page.waitForTimeout(30); } };
  return g;
}
const run = (name, query, fn) => test(name, { timeout: 240000 }, async () => { const g = await start(query); try { await fn(g); assert.deepEqual(g.errors, []); } catch (e) { await g.page.screenshot({ path: '/tmp/full-fail.png' }); console.error(g.errors); throw e; } finally { await g.close(); } });

run('the prologue loop, the landing and the first morning', 'debug=1&fast=1', async (g) => {
  await g.page.fill('#v-name', 'Alex'); await g.page.click('#v-new'); await g.idle(); assert.equal(await g.ev(() => document.documentElement.lang), 'en');
  await g.ev(() => __full.view.onTalkNpc(__full.world.npcs.sylvie)); assert.ok(!(await g.ev(() => __full.talking)), 'listen first'); await g.until(h(9, 42)); assert.ok(await g.ev(() => __full.k.heard.p_keys?.whole), 'heard Hannah and Sylvie'); await g.shot('home');
  await g.talk('sylvie', ['She wants me to speak only']); await g.shot('check'); await g.say(["We have to leave, or I'll miss", 'Thank her for the ride']); await g.shot('ways'); await g.say(["Merci de m'emmener"]); await g.page.waitForTimeout(100); await g.bye();
  assert.ok(await g.ev(() => __full.k.facts.includes('gift_tip')));
  await g.go('cafe'); await g.ev(() => __full.view.onTalkNpc(__full.world.npcs.camille)); assert.ok(!(await g.ev(() => __full.talking)), 'listen first'); const came = await g.time(); await g.until(came + 7); assert.ok(await g.ev(() => __full.k.heard.p_lesson?.whole), 'heard on walking in'); await g.until(h(10, 30)); await g.talk('camille', ["It's being held for me", 'People there stay quiet']); await g.page.waitForTimeout(150); await g.shot('camille'); await g.say(["J'ai surtout envie"]); await g.page.waitForTimeout(150); await g.page.locator('#dlg-response-area .btn-primary').click(); await g.idle();
  assert.ok((await g.time()) >= h(12, 6)); await g.until(h(12, 20), 'Ten past'); await g.shot('tenpast'); await g.card(); await g.shot('watch');
  await g.page.click('#v-dial-go'); await g.page.waitForTimeout(2300); await g.idle(); assert.ok((await g.time()) < h(11, 2));
  await g.talk('camille', ['Give her the code', 'Camille, écris vite']); await g.say(["Disons que j'ai de l'intuition"]); await g.page.waitForTimeout(150); await g.page.locator('#dlg-response-area .btn-primary').click(); await g.idle();
  assert.equal(await g.ev(() => __full.view.sceneId), 'home'); assert.ok((await g.time()) >= h(19, 30)); assert.ok(await g.f('room_saved'));
  await g.ev(() => __full.bedtime()); await g.card(); await g.page.waitForSelector('.f-levels'); await g.shot('level'); await g.page.locator('.f-levels button').first().click(); await g.page.waitForSelector('#v-card:not(.hidden) #v-card-actions button', { timeout: 15000 });
  assert.equal(await g.ev(() => document.documentElement.lang), 'fr'); assert.equal(await g.page.innerText('#v-btn-book span'), 'Carnet'); await g.card();
  assert.deepEqual(await g.ev(() => __full.k.facts), ['adapter', 'gift']);
  await g.talk('elodie', ["Il n'y a pas de mal"]); await g.page.waitForTimeout(150); await g.page.locator('#dlg-response-area .btn-primary').click(); await g.idle(); assert.ok(await g.f('met')); await g.shot('place'); await g.until(await g.time() + 5); assert.notEqual(await g.ev(() => { const v = __full.village; return v.where(v.npcs.elodie).scene; }), 'place_cornieres', 'she said goodbye');
  await g.buy('claire', ['seigle'], "J'aimerais acheter", 'shop'); assert.deepEqual(await g.f('bag'), ['seigle']); await g.shot('bought'); await g.card();
  await g.until(h(10, 9)); await g.page.click('#v-btn-book'); await g.page.click('[data-vtab=french]'); await g.shot('french'); await g.page.click('[data-vtab=facts]'); await g.shot('facts'); await g.page.click('[data-close=v-modal-book]');
  await g.ev(() => __full.save()); const now = await g.ev(() => [Math.floor(__full.time), __full.view.sceneId]); await g.open(); await g.page.click('#v-continue'); await g.idle(); assert.deepEqual(await g.ev(() => [Math.floor(__full.time), __full.view.sceneId]), now);
});
run('story mode: after going back, your earlier self carries on', 'debug=1&fast=1', async (g) => {
  await g.page.click('#f-mode-story'); await g.page.selectOption('#v-romance', 'men'); await g.page.selectOption('#v-gender', 'female'); await g.page.click('#f-skip'); await g.page.waitForSelector('.f-levels'); await g.page.locator('.f-levels button').nth(3).click(); await g.page.waitForSelector('#v-card:not(.hidden) #v-card-actions button', { timeout: 15000 }); await g.card();
  await g.until(h(9, 43)); await g.talk('elodie', ["Il n'y a pas de mal"]); await g.page.waitForTimeout(150); await g.page.locator('#dlg-response-area .btn-primary').click(); await g.idle();
  await g.buy('claire', ['baguette', 'seigle'], 'Je vais prendre'); assert.deepEqual(await g.f('bag'), ['baguette', 'seigle']);
  await g.until(h(10, 8)); await g.ev(() => __full.learn('promise')); await g.talk('benoit', ["Vous n'avez pas oublié Henri"]); await g.page.waitForTimeout(150); await g.bye(); assert.ok(await g.f('benoit_remind'));
  await g.until(h(10, 20)); await g.ev(() => __full.rewind(585 - 4)); await g.page.waitForTimeout(2300); await g.idle(); assert.ok(!(await g.f('met')) && !(await g.f('benoit_remind')));
  await g.until(h(10, 16)); assert.ok(await g.f('met'), 'met again'); assert.ok(await g.f('benoit_remind'), 'reminded again'); assert.deepEqual(await g.f('bag'), ['seigle'], 'the right loaf again, not the wrong one'); assert.equal(await g.ev(() => __full.k.echo.length), 0);
  const label = await g.ev(() => __full.world.npcs.elodie.name); assert.equal(label, 'Bastien');
  await g.go('cafe_cornieres'); await g.until(h(11, 26)); await g.until(h(20, 56)); await g.until(h(21, 23), 'échappé'); await g.shot('missed'); assert.match(await g.page.innerText('#v-card-body'), /\?/); await g.card(); await g.page.waitForSelector('#v-modal-book:not(.hidden)'); await g.page.click('[data-vtab=facts]'); await g.shot('gaps'); assert.ok(await g.page.locator('.f-missed').count()); await g.page.click('[data-close=v-modal-book]'); assert.ok(await g.ev(() => __full.k.facts.length > 3)); await g.go('rue_justice'); await g.ev(() => __full.hotspot({ id: 'gite' })); await g.page.waitForTimeout(80); const end = await g.page.innerText('#v-card-body'); assert.doesNotMatch(end, /[<>{}|]/); await g.shot('night');
});
run('a Thursday won, from the market to the bench', 'debug=1&fast=1', async (g) => {
  const end = async () => { await g.page.waitForTimeout(150); const b = g.page.locator('#dlg-response-area .btn-primary'); if (await b.count()) { await b.click(); await g.idle(); } else await g.bye(); };
  await g.page.click('#f-mode-story'); await g.page.click('#f-skip'); await g.page.waitForSelector('.f-levels'); await g.page.locator('.f-levels button').nth(1).click(); await g.page.waitForSelector('#v-card:not(.hidden) #v-card-actions button', { timeout: 15000 }); await g.card();
  await g.ev(() => ['promise', 'rugby', 'goat', 'parcel_wait', 'photo_what', 'photo_where', 'photo_when', 'grandpere'].forEach(__full.learn)); await g.talk('elodie', ["Il n'y a pas de mal"]); await end(); await g.buy('claire', ['seigle'], 'Je vais prendre'); await g.go('rue_saint_jacques'); await g.buy('nadia', ['sec', 'noix'], 'Je vais prendre', 'nadia'); await g.go('place_cornieres');
  await g.until(h(10, 9)); await g.talk('benoit', ["Vous n'avez pas oublié Henri"]); await end(); await g.go('porte_notre_dame'); await g.until(h(10, 47)); await g.talk('marc', ['Il paraît que']); await end();
  await g.go('carreyrou'); const capo = () => __full.hotspot(__full.view.scene.hotspots.find((x) => x.id === 'capo')); await g.ev(capo); await g.card(); assert.equal(await g.ev(() => __full.village.items.capo), 'banc', 'means nothing yet'); await g.ev(() => __full.learn('capo_lost')); await g.ev(capo); await g.card(); assert.equal(await g.ev(() => __full.village.items.capo), 'player'); await g.go('eglise_interieur'); await g.talk('julien', ['Ce ne serait pas à toi']); await end();
  await g.until(h(11, 28)); await g.ev(() => __full.hotspot(__full.view.scene.hotspots.find((x) => x.id === 'colis'))); await g.card(); await g.go('rue_notre_dame'); await g.ev(() => __full.hotspot({ id: 'atelier' })); await g.say(['Je crois que ceci']); await end();
  await g.until(h(12, 16)); await g.go('cafe_cornieres'); await g.talk('talia', ["j'ai peut-être une idée", 'Au fournil de Claire', 'À cinq heures']); await g.page.waitForTimeout(150); await g.shot('ask'); await g.say(['À quinze heures']); await end(); assert.equal(await g.ev(() => __full.village.f.tip_h), 15); await g.go('rue_saint_jacques'); await g.until(h(14, 57)); await g.shot('photo'); await g.until(h(15, 2)); assert.ok(await g.f('photo'));
  await g.go('eglise_interieur'); await g.until(h(18, 59)); await g.ev(() => __full.hotspot({ id: 'siege' })); await g.page.waitForSelector('.f-levels button'); await g.shot('seats'); await g.page.locator('.f-levels button', { hasText: 'Élodie' }).click();
  for (let i = 0; i < 1500 && !(await g.ev(() => __full.k.atConcert)); i++) { await g.idle(); await g.page.waitForTimeout(25); } assert.ok(await g.ev(() => Boolean(__full.k.heard.e_pew_g?.whole && !__full.k.heard.e_pew_d)), 'left pew only'); await g.page.waitForSelector('#dlg-response-area .choice-btn'); await g.shot('whisper'); await g.say(['Tu viens souvent', 'Tu attends']); await end(); await g.until(h(20, 58)); assert.ok(await g.f('encore')); assert.ok(await g.f('party_on')); await g.talk('elodie', ['On pourrait la fêter']); await end(); assert.ok(!(await g.ev(() => __full.village.f.vouched))); await g.talk('talia', ['Vous faites quelque chose']); await end(); assert.ok(await g.f('vouched'));
  await g.go('rue_justice'); await g.until(h(21, 1)); await g.ev(() => __full.usePortal(__full.world.scenes.rue_justice.portals.find((p) => p.targetScene === 'soiree_maison'))); await g.idle(); assert.equal(await g.ev(() => __full.view.sceneId), 'soiree_maison'); await g.shot('courtyard'); assert.ok((await g.ev(() => Object.values(__full.village.npcs).filter((n) => __full.village.at(n.id, 'soiree_maison')).length)) >= 6, 'nobody waits alone'); await g.page.click('#v-btn-book'); await g.page.click('[data-vtab=missions]'); await g.shot('missions'); assert.ok((await g.page.locator('.f-mission.f-ok').count()) >= 5); assert.ok(await g.page.locator('.f-jump').count()); await g.page.click('[data-close=v-modal-book]');
  await g.talk('claire', ["j'ai apporté"]); await end(); assert.equal(await g.f('cadeau_donne'), true);
  await g.until(h(21, 42)); await g.talk('elodie', ["Qu'est-ce que tu vois", "J'écoute", 'Ton grand-père', 'Pas demain']); await end(); assert.ok(await g.f('date'));
  await g.go('rue_justice'); await g.ev(() => __full.hotspot({ id: 'gite' })); await g.page.waitForTimeout(80); assert.match(await g.page.innerText('#v-card-body'), /rendez-vous demain/); await g.card(); assert.equal(await g.ev(() => __full.k.done), true);
});

run('everyone stands where people can stand', 'debug=1&fast=1', async (g) => {
  await g.page.click('#f-mode-story'); await g.page.click('#f-skip'); await g.page.waitForSelector('.f-levels'); await g.page.locator('.f-levels button').nth(1).click(); await g.page.waitForSelector('#v-card:not(.hidden) #v-card-actions button', { timeout: 15000 });
  assert.deepEqual(await g.ev(() => { const v = __full; const out = []; for (const [id, steps] of Object.entries(v.village.day.agendas)) for (const s of steps) if (s.to && !v.view.isPointWalkableInScene(v.world.scenes[s.to[0]], s.to[1], s.to[2])) out.push(`${id} ${s.at} ${s.to}`); if (!v.view.isPointWalkableInScene(v.world.scenes.soiree_maison, 560, 600)) out.push('julien fire'); return out; }), []);
});

// At real speed: the fast mode used everywhere else skips exactly the kind of timing that once froze the opening.
run('the opening, read slowly: every Continue and Skip still answers', 'debug=1', async (g) => {
  const text = () => g.page.innerText('#cine-text').catch(() => ''); const line = (s) => g.page.waitForFunction((x) => !document.getElementById('cine-line').classList.contains('hidden') && document.getElementById('cine-text').textContent.includes(x), s, { timeout: 9000 });
  const next = async (s, hold = 0) => { await line(s); await g.page.waitForTimeout(hold); await g.page.click('#cine-next'); };
  await g.page.click('#v-new'); await next('undone'); await next('the mug'); await line('Careful'); assert.match(await text(), /Mom’s—$/); await g.page.waitForTimeout(1300); await g.shot('mug1'); await g.page.click('#cine-next'); await g.page.waitForTimeout(700); await g.shot('mug2');
  await next('That was', 300); await g.shot('mug3'); await next('my sister'); await next('sorry here'); await next('a watch'); await g.page.waitForTimeout(500); await g.shot('crown'); await g.page.click('#cine-act'); await g.page.waitForTimeout(700); await g.shot('mug4'); await line('Careful'); await g.shot('mug5');
  await g.page.click('#cine-act', { timeout: 9000 }); await line('How did you'); await g.page.waitForTimeout(400); await g.shot('mug6'); await next('How did you'); await next('doesn’t remember'); await next('for years');
  await next('One. It takes', 3400); await next('Two.'); await next('Three.'); await line('Four.'); await g.page.waitForTimeout(3400); await g.page.click('#cine-skip'); await g.page.waitForFunction(() => !__full.cinema.active, null, { timeout: 4000 });
});
run('the flight, read slowly: the watch sticks, the game does not', 'debug=1', async (g) => {
  const st = () => g.ev(() => { const on = (x) => !document.getElementById(x).classList.contains('hidden'); return { act: __full.act, on: __full.cinema.active, line: on('cine-line') && document.getElementById('cine-text').textContent, btn: on('cine-act'), lv: Boolean(document.querySelector('#v-card:not(.hidden) .f-levels button')) }; });
  await g.page.selectOption('#v-gender', 'female'); await g.page.click('#v-new'); await g.page.waitForTimeout(300); await g.page.click('#cine-skip'); await g.page.waitForFunction(() => !__full.cinema.active); if (await g.page.locator('#v-card:not(.hidden)').count()) await g.card();
  await g.ev(() => { __full.village.f.room_saved = true; __full.bedtime(); }); await g.card(); const seen = []; const t0 = Date.now();
  for (;;) { const s = await st(); assert.ok(Date.now() - t0 < 150000, `stuck after: ${seen.at(-1)}`); if (s.act === 'thursday' && !s.on) break; if (s.lv) await g.page.locator('.f-levels button').first().click(); else if (s.btn) { await g.page.waitForTimeout(200); await g.page.click('#cine-act'); await g.page.waitForTimeout(250); } else if (s.line && s.line !== seen.at(-1)) { seen.push(s.line); await g.page.waitForTimeout(/4:58/.test(s.line) ? 2500 : 250); await g.page.click('#cine-next'); } await g.page.waitForTimeout(60); }
  assert.ok(seen.length > 15, `${seen.length} lines`);
});

// The whole Thursday, frame by frame at 60 images a second, in every street: nobody runs, nobody stands on anybody, the tour has tourists.
run('people walk, keep their distance, and come to the guided tour', 'debug=1', async (g) => {
  await g.page.click('#f-skip'); await g.page.waitForFunction(() => __full.cinema.active || document.querySelector('.f-levels button')); await g.page.waitForSelector('.f-levels button'); await g.page.locator('.f-levels button').nth(1).click(); await g.page.waitForTimeout(300); if (await g.ev(() => __full.cinema.active)) await g.page.click('#cine-skip'); await g.page.waitForFunction(() => !__full.cinema.active && __full.view); await g.page.waitForSelector('#v-card:not(.hidden)'); await g.card();
  const out = await g.ev(async () => {
    const c = __full, view = c.view; view.stop(); const bad = { fast: [], close: [], jump: [] }; let tourists = 0, top = 0, walkers = 0; const day = c.village.day, V = c.village.constructor;
    for (const sc of ['place_cornieres', 'cafe_cornieres', 'rue_notre_dame', 'rue_saint_jacques', 'eglise_interieur', 'porte_notre_dame', 'soiree_maison']) {
      const s = c.world.scenes[sc]; c.village = new V(c.world, day, []); c.time = c.village.t; c.seen = 0; c.gate = null; c.ff = null; c.view.enterScene(sc, s.width / 2, s.height * 0.8, true);
      let hold = 0, prev = {}; const still = {};
      for (let f = 0; f < 400000 && c.time < 1290; f++) {
        if (c.time >= 1169 && c.time < 1171) { c.village.run(1171); c.time = 1171; c.seen = c.village.events.length; c.gate = null; c.ff = null; }
        if (c.gate && ++hold > 200) { const id = c.gate.id; c.gate = null; hold = 0; const e = c.village.enc[id]; if (e?.state === 'on' && e.line < e.lines.length - 1) c.ff = { to: Math.round((e.t0 + e.line + 1) * 10) / 10, rate: 4, listen: true }; }
        view.update(1 / 60); document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach((m) => m.classList.add('hidden'));
        const here = Object.entries(view.npcRuntime).filter(([, r]) => r.sceneId === sc); const now = {};
        for (const [id, r] of here) { now[id] = [r.x, r.y]; const p = prev[id]; const d = p ? Math.hypot(r.x - p[0], r.y - p[1]) * 60 : 0; if (d > 0) walkers++; top = Math.max(top, d); if (d > 140) (d > 2000 ? bad.jump : bad.fast).push(`${sc} ${id} ${Math.round(d)} ${c.time}`); still[id] = d || view.walks[id]?.list.length ? 0 : (still[id] || 0) + 1; }
        prev = now;
        if (f % 30 === 0) for (const [a, x] of here) for (const [b, y] of here) if (a < b && still[a] > 5 && still[b] > 5) { const need = Math.max(40, view.getActorHeightAtY(y.y) * 0.45); if (Math.hypot(x.x - y.x, (x.y - y.y) * 1.15) < need) bad.close.push(`${sc} ${a}+${b} ${Math.round(Math.hypot(x.x - y.x, x.y - y.y))} ${Math.round(c.time)}`); }
        if (sc === 'place_cornieres' && Math.abs(c.time - 905) < 0.02) tourists = view.strollers.filter((q) => Math.hypot(q.x - view.npcRuntime.mathilde.x, q.y - view.npcRuntime.mathilde.y) < 130).length;
        if (sc === 'place_cornieres' && Math.abs(c.time - 945) < 0.02 && view.strollers.length > 3) bad.jump.push('tourists still there');
        if (f % 20000 === 0) await new Promise((r) => setTimeout(r));
      }
    }
    return { fast: [...new Set(bad.fast)].slice(0, 20), jump: [...new Set(bad.jump)].slice(0, 20), close: [...new Set(bad.close.map((x) => x.replace(/ \d+$/, '')))].slice(0, 30), tourists, top, walkers };
  });
  if (process.env.SHOW) console.log(out);
  assert.ok(out.walkers > 1000); assert.deepEqual([out.fast, out.jump, out.close], [[], [], []]); assert.equal(out.tourists, 4);
});

for (const mode of ['story', 'learn']) run(`Marc can be distracted again after going back (${mode}), and coffee is served`, 'debug=1&fast=1', async (g) => {
  await g.page.click(`#f-mode-${mode}`); await g.page.click('#f-skip'); await g.page.waitForSelector('.f-levels button'); await g.page.locator('.f-levels button').nth(1).click(); await g.page.waitForSelector('#v-card:not(.hidden) #v-card-actions button', { timeout: 15000 }); await g.card(); const learn = mode === 'learn';
  await g.ev(() => __full.learn('rugby')); let told = 0; const tell = async () => { await g.talk('marc', learn && told++ < 2 ? ['Lancer Marc', 'Il paraît que'] : ['Il paraît que']); await g.page.waitForTimeout(150); await g.bye(); };
  await g.go('porte_notre_dame'); await tell(); for (const [to, at] of [[645, 648], [590, 650]]) { await g.ev((m) => __full.rewind(m), to); await g.page.waitForTimeout(2300); await g.idle(); await g.until(at); await g.go('porte_notre_dame'); await tell(); await g.until(h(11, 30)); assert.ok(!(await g.f('leak'))); }
  await g.go('cafe_cornieres'); await g.ev(() => __full.hotspot({ id: 'table' })); await g.page.waitForSelector('.f-shop'); await g.page.click('.f-item[data-item=creme]'); await g.shot(`cafe_${mode}`); await g.page.locator('#v-card button', { hasText: "Un grand crème, s'il te plaît" }).click(); await g.page.waitForTimeout(60); await g.shot(`served_${mode}`); assert.match(await g.page.innerText('#v-card-body'), /Lucas/); await g.card(0); await g.idle(); assert.equal(await g.f('cafe'), 3);
  await g.ev(() => { __full.village.items.colis = 'player'; }); await g.page.click('#v-btn-bag'); await g.shot('bag'); assert.match(await g.page.innerText('#v-card-body'), /colis[\s\S]*17 €/); await g.card();
  if (learn) return; await g.talk('lucas', ["Un café, s'il te plaît"]); await g.page.waitForTimeout(150); await g.page.locator('#dlg-response-area .btn-primary').click(); await g.page.waitForSelector('.f-shop'); await g.page.locator('#v-card button', { hasText: 'Juste' }).click(); await g.card(0);
  await g.go('rue_notre_dame'); await g.talk('sabine', ['Que me conseillez', 'un adaptateur']); await g.page.waitForTimeout(150);
  for (const s of ['Merci beaucoup !', 'Vous aimez les poèmes ?']) { await g.page.click('#f-chat'); await g.page.fill('#dlg-free-input', s); await g.page.keyboard.press('Enter'); await g.page.waitForTimeout(250); } await g.shot('chat'); assert.match(await g.page.innerText('#dlg-french-text'), /question|village/); await g.page.locator('#dlg-response-area .btn-primary').click(); await g.idle();
});

run('going back to change one thing: the rest of the day looks after itself, and the keyboard is enough', 'debug=1&fast=1', async (g) => {
  const key = async (k) => { await g.page.keyboard.press(k); await g.page.waitForTimeout(120); };
  await g.page.click('#f-skip'); await g.page.waitForSelector('.f-levels button[data-key="2"]'); await key('2'); await g.page.waitForSelector('#v-card:not(.hidden) #v-card-actions button', { timeout: 15000 }); await key('Enter');
  await g.talk('elodie', []); await g.page.waitForSelector('#dlg-response-area [data-key="1"]'); await g.shot('numbers'); const first = await g.page.innerText('#dlg-response-area [data-key="1"]'); await key('Digit1'); assert.ok(first); await g.page.waitForTimeout(150); if (!(await g.f('met'))) { const b = await g.page.locator('#dlg-response-area button[data-key]').allInnerTexts(); await key(`Digit${1 + b.findIndex((x) => x.includes("Il n'y a pas de mal"))}`); await g.page.waitForTimeout(150); } assert.ok(await g.f('met')); await key('Enter'); await g.idle();
  await g.buy('claire', ['baguette'], 'Je vais prendre'); await g.card(); await g.until(h(10, 6)); await g.ev(() => __full.learn('promise')); await g.talk('benoit', ['Lui rappeler sa promesse', "Vous n'avez pas oublié Henri"]); await g.page.waitForTimeout(150); await g.bye();
  await g.go('carreyrou'); await g.until(h(10, 56)); await g.ev(() => { __full.learn('capo_lost'); __full.hotspot(__full.view.scene.hotspots.find((x) => x.id === 'capo')); }); await g.card(); await g.go('eglise_interieur'); await g.talk('julien', ['Lui rendre son capodastre', 'Ce ne serait pas']); await g.page.waitForTimeout(150); await g.bye(); await g.until(h(13));
  await g.ev(() => __full.rewind(580)); await g.page.waitForTimeout(2300); await g.idle(); assert.ok(!(await g.f('met')));
  await g.page.click('#f-plan'); await g.shot('plan'); const rows = await g.page.locator('.f-shop .f-item').allInnerTexts(); assert.equal(rows.length, 5, rows.join('|')); await g.page.locator('.f-shop .f-item', { hasText: 'baguette' }).click(); await g.card(); await g.shot('again');
  for (let i = 0; i < 400 && (await g.time()) < h(12, 59); i++) { await g.idle(); if (await g.ev(() => !__full.ff && !__full.gate && !document.getElementById('f-resume').classList.contains('hidden'))) await key('j'); if (await g.ev(() => !document.getElementById('v-cue').classList.contains('hidden'))) await key('Digit1'); await g.page.waitForTimeout(40); }
  await g.page.waitForTimeout(100); assert.equal(await g.ev(() => __full.view.sceneId), 'eglise_interieur'); assert.ok(await g.f('met')); assert.ok(await g.f('benoit_remind')); assert.equal(await g.ev(() => __full.village.items.capo), 'julien'); assert.equal(await g.f('bag'), undefined, 'the baguette was crossed out');
  await key('b'); assert.match(await g.page.innerText('#v-card-title'), /sac/); await key('Enter'); await key('m'); assert.ok(await g.page.locator('#v-modal-map:not(.hidden)').count()); await key('Digit1'); await g.idle(); assert.equal(await g.ev(() => __full.view.sceneId), 'place_cornieres');
});

run('the menu: three profiles, three saved games, all in the new version', 'debug=1&fast=1', async (g) => {
  const menu = g.page.url().replace(/full\.html.*/, 'index.html'); const names = ['Ann', 'Bob', 'Cleo'];
  await g.ev(() => localStorage.setItem('contretemps_full_v2', JSON.stringify({ v: 2, act: 'tuesday', k: { done: false }, log: [], t: 600, hero: { name: 'Before', gender: 'male', romance: 'women' } })));
  await g.page.goto(menu); await g.shot('menu'); assert.match(await g.page.innerText('[data-profile="1"]'), /Before/); assert.match(await g.page.innerText('[data-profile="2"]'), /New game/); await g.ev(() => localStorage.clear());
  for (const n of [1, 2, 3]) { await g.page.goto(menu); await g.page.click(`[data-profile="${n}"]`); await g.page.waitForFunction(() => !document.getElementById('v-new').disabled); assert.match(await g.page.innerText('#f-profile'), new RegExp(n)); await g.page.fill('#v-name', names[n - 1]); await g.page.click('#v-new'); await g.page.waitForSelector('#cine:not(.hidden)'); await g.page.click('#cine-skip'); await g.page.waitForSelector('#v-shell:not(.hidden)'); await g.page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('contretemps_full_v2'))); await g.page.waitForTimeout(400); }
  await g.page.goto(menu); await g.shot('menu'); for (const n of [1, 2, 3]) assert.match(await g.page.innerText(`[data-profile="${n}"]`), new RegExp(names[n - 1]));
  await g.page.click('[data-profile="2"]'); await g.page.waitForSelector('#v-continue:not(.hidden)'); assert.equal(await g.page.inputValue('#v-name'), 'Bob'); await g.shot('profile');
});

test('errors: shown, dismissed, and kept in a log you can read and copy', { timeout: 60000 }, async () => {
  const g = await start('debug=1&fast=1'); try {
    await g.page.click('#f-skip'); await g.page.waitForSelector('.f-levels button'); await g.page.locator('.f-levels button').nth(1).click(); await g.page.waitForSelector('#v-card:not(.hidden) #v-card-actions button', { timeout: 15000 }); await g.card();
    await g.ev(() => { setTimeout(() => { throw new Error('test boom'); }, 0); }); await g.page.waitForSelector('#error-banner:not(.hidden)'); assert.match(await g.page.innerText('#error-banner-text'), /test boom/); await g.shot('error');
    await g.page.click('#f-err-close'); assert.ok(!(await g.page.isVisible('#error-banner'))); await g.ev(() => { Promise.reject(new Error('second boom')); }); await g.page.waitForSelector('#error-banner:not(.hidden)'); await g.page.click('#f-err-log'); const log = await g.page.innerText('#f-log'); assert.match(log, /second boom[\s\S]*test boom/); assert.match(log, /place_cornieres/); await g.shot('log');
    await g.open(); await g.page.click('#v-title-set'); assert.match(await g.page.innerText('#f-log'), /test boom/, 'still there after a reload'); await g.page.click('#f-log-clear'); assert.doesNotMatch(await g.page.innerText('#f-log'), /boom/);
  } finally { await g.close(); }
});
