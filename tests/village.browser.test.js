// ⚠️ SPOILERS. Plays whole Thursdays in Chrome through the real interface.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const h = (a, b = 0) => a * 60 + b;

async function start({ gender = 'male', romance = 'women' } = {}) {
  const server = http.createServer(async (q, r) => { try { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); const b = await readFile(join(ROOT, p)); r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'text/plain' }).end(b); } catch { r.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : { channel: process.env.CHROME_CHANNEL || 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.route((u) => u.origin !== base, (r) => r.abort());
  const open = async () => { await page.goto(`${base}/thursday.html?debug=1`); await page.waitForFunction(() => !document.getElementById('v-new').disabled); };
  await open();
  await page.fill('#v-name', 'Alex'); await page.selectOption('#v-gender', gender); await page.selectOption('#v-romance', romance);
  await page.click('#v-new'); await page.evaluate(() => { __village.fast = true; });
  await page.click('#v-card-actions .btn-primary');
  const ev = (f, a) => page.evaluate(f, a);
  const idle = async () => { for (let i = 0; i < 600; i++) { // let travel, talk costs, cutscenes and cards finish
    const s = await ev(() => { const c = __village; const cut = !document.getElementById('cutscene-overlay').classList.contains('hidden'); if (cut) { document.getElementById('cutscene-next-btn').click(); return true; } return Boolean(c.ff?.busy) || !document.getElementById('rewind-fx').classList.contains('hidden'); });
    if (!s) return; await page.waitForTimeout(50); } throw new Error('never idle'); };
  const g = {
    page, errors, ev, idle, open,
    f: (x) => ev((n) => __village.village.f[n], x), item: (x) => ev((n) => __village.village.items[n], x), time: () => ev(() => __village.time),
    // Waits like a player, listening to whatever is said on the way
    until: async (t) => { for (let i = 0; i < 3000; i++) { await idle(); const s = await ev((m) => { const c = __village; if (!document.getElementById('v-card').classList.contains('hidden')) { document.querySelector('#v-card-actions button').click(); return false; } if (!document.getElementById('v-cue').classList.contains('hidden')) { document.getElementById('v-cue-skip').click(); return false; } if (c.time >= m - 0.01) return true; if (!c.ff && !c.gate) c.wait(m); return false; }, t); if (s) return; await page.waitForTimeout(25); } throw new Error(`stuck before ${t} at ${await g.time()}`); },
    go: async (scene) => { await idle(); if (await ev((s) => __village.view.sceneId === s, scene)) return; await page.click('#v-btn-map'); await page.click(`.v-dest[data-scene=${scene}]`); await idle(); assert.equal(await ev(() => __village.view.sceneId), scene); },
    talk: async (npc, says) => {
      await idle(); assert.ok(await ev((n) => __village.view.npcRuntime[n].sceneId === __village.view.sceneId, npc), `${npc} is not here at ${await g.time()}`);
      await ev((n) => __village.view.onTalkNpc(__village.world.npcs[n]), npc); await g.say(says); },
    say: async (says) => { for (const s of says) { const b = page.locator('#dlg-response-area .choice-btn:not(:disabled)', { hasText: s }).first(); for (let i = 0; i < 6 && !(await b.count()); i++) { await page.locator('#dlg-response-area .btn-primary').first().click({ timeout: 800 }).catch(() => {}); await page.waitForTimeout(80); } await b.click({ timeout: 3000 }); await page.waitForTimeout(600); } await page.click('#btn-dlg-close'); await idle(); },
    pick: async (id) => { await idle(); const ok = await ev((x) => { const c = __village; const hs = c.view.scene.hotspots.find((y) => y.id === x); if (!hs || !c.view.isHotspotVisible(hs)) return false; c.hotspot(hs); return true; }, id); assert.ok(ok, `${id} not there`); },
    ok: async () => { await page.locator('#v-card-actions button').last().click(); await page.waitForTimeout(50); },
    close: async () => { await browser.close(); server.close(); }
  };
  return g;
}
const run = (name, opt, fn) => test(name, { timeout: 240000 }, async () => { const g = await start(opt); try { await fn(g); assert.deepEqual(g.errors, []); } catch (e) { await g.page.screenshot({ path: '/tmp/village-fail.png' }); throw e; } finally { await g.close(); } });

for (const [name, opt] of [['Élodie', {}], ['Bastien', { gender: 'female', romance: 'men' }]]) {
  run(`a first day lost, then a second one won (${name})`, opt, async (g) => {
    await g.talk('elodie', ["Il n'y a pas de mal"]); assert.equal(await g.f('met'), true);
    await g.until(h(10)); await g.until(h(10, 8));
    await g.go('cafe_cornieres'); await g.until(h(11, 26));
    await g.until(h(13, 20)); await g.go('rue_justice'); await g.until(h(16, 26));
    await g.go('eglise_interieur'); await g.until(h(18, 30)); await g.until(h(19, 20)); await g.until(h(20, 58));
    assert.ok(!(await g.f('party_on')));
    const facts = await g.ev(() => __village.k.facts); for (const x of ['promise', 'leak', 'crash', 'rugby', 'lonely', 'parcel_wait', 'left_early']) assert.ok(facts.includes(x), x);

    await g.ev(() => __village.learn('goat')); // heard another day, under the Halle
    await g.ev(() => __village.rewind(606)); await g.page.waitForTimeout(2600); await g.idle();
    await g.go('place_cornieres'); await g.until(h(10, 9)); await g.talk('benoit', ["Vous n'avez pas oublié Henri"]);
    await g.go('porte_notre_dame'); await g.until(h(10, 47)); await g.talk('marc', ['Il paraît que']);
    await g.go('carreyrou'); await g.pick('capo'); await g.ok();
    await g.go('eglise_interieur'); await g.talk('julien', ['Ce ne serait pas à toi']);
    await g.until(h(11, 26)); await g.pick('colis'); await g.ok();
    await g.go('rue_notre_dame'); await g.pick('atelier'); await g.page.waitForTimeout(300); await g.say(['Je crois que ceci']);
    assert.equal(await g.item('colis'), 'elodie'); assert.ok(!(await g.f('leak'))); assert.equal(await g.f('van_help'), 'benoit');
    await g.go('eglise_interieur'); await g.until(h(19, 20)); await g.until(h(20, 58)); assert.ok(await g.f('encore')); assert.ok(await g.f('party_on'));
    await g.talk('elodie', ['On pourrait la fêter']);
    await g.until(h(21, 36)); await g.go('rue_justice');
    await g.ev(() => __village.usePortal(__village.world.scenes.rue_justice.portals.find((p) => p.targetScene === 'soiree_maison'))); await g.idle(); assert.equal(await g.ev(() => __village.view.sceneId), 'soiree_maison');
    await g.until(h(21, 42));
    await g.talk('elodie', ["Qu'est-ce que tu vois", "J'écoute", 'Pas demain']); assert.ok(await g.f('date'));
    await g.go('rue_justice'); await g.pick('gite');
    const end = await g.page.innerText('#v-card-body'); assert.match(end, /rendez-vous demain/); assert.doesNotMatch(end, /[<>{}|]/);
    await g.ok(); assert.equal(await g.ev(() => __village.k.done), true);
  });
}
run('save and reload brings back the same minute', {}, async (g) => {
  await g.go('cafe_cornieres'); await g.until(h(9, 52)); await g.ev(() => __village.save());
  const before = await g.ev(() => [Math.floor(__village.time), __village.view.sceneId, __village.k.facts.length]);
  await g.open(); await g.page.click('#v-continue'); await g.page.waitForTimeout(200);
  assert.deepEqual(await g.ev(() => [Math.floor(__village.time), __village.view.sceneId, __village.k.facts.length]), before);
});
run('people stand and walk where people can', {}, async (g) => {
  const bad = await g.ev(() => { const v = __village; const out = []; for (const [id, steps] of Object.entries(v.village.day.agendas)) for (const s of steps) if (s.to && !v.view.isPointWalkableInScene(v.world.scenes[s.to[0]], s.to[1], s.to[2])) out.push(`${id} ${s.at} ${s.to}`); for (const sc of Object.values(v.world.scenes)) for (const x of sc.hotspots) { const gr = v.view.findNearestWalkableCell(v.view.navGrids.get(sc.id), Math.floor(x.x / 14), Math.floor(x.y / 14)); if (!gr || Math.hypot(gr.col * 14 + 7 - x.x, gr.row * 14 + 7 - x.y) > 50) out.push(`hotspot ${sc.id} ${x.id}`); } return out; });
  assert.deepEqual(bad, []);
});
