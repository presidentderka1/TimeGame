// Plays the real game in headless Chrome through the ?debug=1 hook.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

export async function startGame({ romance = 'women', gender = 'male', save = null } = {}) {
  const server = http.createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    try {
      const body = await readFile(join(ROOT, path === '/' ? 'index.html' : path));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'text/html' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  // Uses installed Chrome; set CHROME_PATH, or run `npx playwright install chromium` and CHROME_CHANNEL=chromium
  const browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] }
    : { channel: process.env.CHROME_CHANNEL || 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route((u) => u.origin !== base, (r) => r.abort());
  const open = async () => { await page.goto(`${base}/index.html?debug=1`); await page.waitForFunction('window.__contretemps && window.__TIMEGAME_BOOTED__'); await page.waitForTimeout(300); };
  await open();
  if (save) {
    await page.evaluate((s) => localStorage.setItem('timegame_save_profile_1_v10', JSON.stringify(s)), save);
    await open();
    await page.click('#btn-start-game');
  } else {
    await page.evaluate((o) => window.__contretemps.newMonpazierGame(o), { romance, gender });
  }
  const g = new Game(page, errors, open);
  g.close = async () => { await browser.close(); server.close(); };
  return g;
}

class Game {
  constructor(page, errors, open) { Object.assign(this, { page, errors, open, log: [] }); }
  get(expr) { return this.page.evaluate(`(()=>{const c=window.__contretemps,s=c.state,d=s.day,f=d.dayFlags;return ${expr}})()`); }
  flag(name) { return this.get(`!!f.${name}`); }
  clock() { return this.get('d.clockMinutes'); }

  async skipCutscene() {
    for (let i = 0; i < 40 && await this.get('c.cutscenes.active'); i++) {
      await this.page.evaluate(() => {
        const b = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && /cut/i.test(x.id + x.className));
        (b.find((x) => /skip|pass/i.test(x.id + x.textContent)) || b.at(-1))?.click();
      });
      await this.page.waitForTimeout(150);
    }
  }

  // Shortest route on foot: portal minutes plus 1 minute of walking per street
  async go(sceneId) {
    await this.page.evaluate((target) => {
      const c = window.__contretemps, d = c.state.day;
      if (d.sceneId === target) return;
      const best = { [d.sceneId]: 0 }; const queue = [d.sceneId];
      while (queue.length) {
        queue.sort((a, b) => best[a] - best[b]);
        const at = queue.shift();
        for (const p of c.world.scenes[at].portals) {
          if (p.requiresFlag && !d.dayFlags[p.requiresFlag]) continue;
          const cost = best[at] + (p.travelMinutes || 1) + 1;
          if (!(p.targetScene in best) || cost < best[p.targetScene]) { best[p.targetScene] = cost; queue.push(p.targetScene); }
        }
      }
      if (!(target in best)) throw new Error(`no open route to ${target}`);
      d.clockMinutes += best[target];
      c.evaluateWorldEvents();
      const sc = c.world.scenes[target];
      c.engine.enterScene(target, sc.width / 2, sc.height * 0.75);
    }, sceneId);
    await this.skipCutscene();
  }

  async waitUntil(min) {
    await this.page.evaluate((m) => { const c = window.__contretemps; c.state.day.clockMinutes = Math.max(c.state.day.clockMinutes, m); c.evaluateWorldEvents(); c.engine.syncSchedules(true); }, min);
  }

  present(npcId) { return this.get(`c.engine.npcRuntime.${npcId}.sceneId===d.sceneId`); }

  async pick(sceneId, hotspotId) {
    const ok = await this.page.evaluate(([s, h]) => {
      const c = window.__contretemps; const hs = c.world.scenes[s].hotspots.find((x) => x.id === h);
      if (c.state.day.sceneId !== s || !c.engine.isHotspotVisible(hs)) return false;
      c.handleHotspot(hs); return true;
    }, [sceneId, hotspotId]);
    await this.skipCutscene();
    return ok;
  }

  async listen(id) {
    const ok = await this.page.evaluate((x) => {
      const c = window.__contretemps, d = c.state.day; const ev = c.world.eavesdrops.find((e) => e.id === x);
      if (d.sceneId !== ev.sceneId || d.clockMinutes < ev.start || d.clockMinutes > ev.end) return false;
      c.dialogue.startEavesdrop(ev); return true;
    }, id);
    await this.play();
    return ok;
  }

  // prefer: node ids to steer towards; otherwise the best available answer. say: type this instead of clicking.
  async talk(npcId, { prefer = [], say = null } = {}) {
    if (!await this.present(npcId)) { this.log.push(`${npcId} absent`); return null; }
    const info = await this.page.evaluate((n) => { const c = window.__contretemps; return [c.resolveNpcScene(n)?.id, c.isSmallTalk(c.world.npcs[n])]; }, npcId);
    this.log.push(`${await this.clock()} ${info.join(' ')}`);
    await this.page.evaluate((n) => { const c = window.__contretemps; c.engine.onTalkNpc(c.world.npcs[n]); }, npcId);
    await this.play(prefer, say);
    return info[1] ? 'small_talk' : info[0];
  }

  async play(prefer = [], say = null) {
    let lastSig = ''; let same = 0;
    for (let i = 0; i < 120; i++) {
      if (!await this.get('c.dialogue.active')) { await this.skipCutscene(); if (!await this.get('c.dialogue.active')) return; }
      if (await this.page.locator('#dlg-free-input-wrap:not(.hidden)').count()) {
        await this.page.fill('#dlg-free-input', say || "J'ai aimé prendre le temps avec les gens du village");
        await this.page.click('#btn-free-send');
        say = null;
      } else {
        await this.page.evaluate(([pref, speak]) => {
          const d = window.__contretemps.dialogue; const node = d.currentScene?.nodes?.[d.currentNodeId];
          const btns = [...document.querySelectorAll('#dlg-response-area .choice-btn')].filter((b) => !b.disabled);
          if (btns.length && speak) { [...document.querySelectorAll('#dlg-response-area .btn-ghost-sm')].find((b) => /librement/.test(b.textContent)).click(); return; }
          if (btns.length) {
            const npcId = d.currentScene.npcId;
            const opts = btns.map((b) => ({ b, c: node.choices.find((c) => b.textContent.endsWith(d.hydrateText(c.text, { speakerNpcId: npcId, isChoice: true }))) }));
            const hit = pref.map((n) => opts.find((o) => o.c?.next === n)).find(Boolean) || opts.find((o) => o.c?.tier === 'best') || opts.find((o) => o.c?.tier === 'good') || opts[0];
            hit.b.click(); return;
          }
          if (node?.tileChallenge && document.querySelector('.tile-box')) {
            for (const w of node.tileChallenge.answers) [...document.querySelectorAll('.tile-chip:not(.used)')].find((x) => x.textContent === w)?.click();
          }
          document.querySelector('#dlg-response-area .btn-primary:not(:disabled)')?.click();
        }, [prefer, say]);
      }
      await this.page.waitForTimeout(70);
      const sig = await this.get(`[c.dialogue.currentNodeId,c.dialogue.eavesdropIdx,document.getElementById('dlg-response-area').textContent,document.getElementById('dlg-free-input-wrap').className].join('|')`);
      same = sig === lastSig ? same + 1 : 0; lastSig = sig;
      if (same > 25) throw new Error(`dialogue frozen at ${sig.slice(0, 80)} :: ${this.errors.join(' / ')}`);
    }
    throw new Error('dialogue never ended');
  }

  bookmark(pattern) { return this.get(`s.bookmarks.filter(b=>new RegExp(${JSON.stringify(pattern)}).test(b.label)).at(-1)?.id`); }
  async rewind(pattern) { const id = await this.bookmark(pattern); if (!id) throw new Error(`no bookmark ${pattern}`); await this.page.evaluate((x) => window.__contretemps.rewind(x), id); await this.skipCutscene(); }
  async jump(pattern) {
    const id = await this.bookmark(pattern); if (!id) throw new Error(`no bookmark ${pattern}`);
    const r = await this.page.evaluate((x) => window.__contretemps.jump(x).snappedTrigger?.id || null, id);
    await this.skipCutscene(); return r;
  }
  async attendConcert() { await this.waitUntil(1155); await this.go('eglise_interieur'); await this.talk('henri'); for (let i = 0; i < 4; i++) { await this.page.waitForTimeout(150); await this.play(); } }
}
