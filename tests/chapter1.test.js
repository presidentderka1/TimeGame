import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startGame } from './harness.js';
import { firstLoop, askElodie, courtyard, fixMorning } from './routes.js';

const game = (name, options, fn) => test(name, { timeout: 180000 }, async () => {
  const g = await startGame(options);
  try { await fn(g); assert.deepEqual(g.errors, []); } catch (e) { e.message += `\n  ${g.log.join('\n  ')}`; throw e; } finally { await g.close(); }
});

for (const [name, options] of [['Élodie, male hero', {}], ['Bastien, female hero', { romance: 'men', gender: 'female' }]]) {
  game(`golden path: lose, learn, rewind, jump, win (${name})`, options, async (g) => {
    await firstLoop(g); await askElodie(g);
    assert.equal(await g.flag('invited_to_soiree'), false, 'a flawless first loop must not win');
    await fixMorning(g);
    assert.equal(await g.flag('bought_cabecou'), true);
    assert.equal(await g.jump('Retour au présent'), 'snap_afterparty_invite');
    assert.equal(await g.clock(), 1240);
    assert.equal(await askElodie(g), 'elodie_stage1_verdict');
    assert.equal(await g.flag('invited_to_soiree'), true);
    await courtyard(g);
    assert.equal(await g.flag('elodie_date_agreed'), true);
    assert.ok(await g.get('s.rewindCount') >= 1);
  });
}

game('a save made right after the invite reloads', {}, async (g) => {
  await firstLoop(g); await askElodie(g); await fixMorning(g); await g.jump('Retour au présent'); await askElodie(g);
  await g.page.waitForTimeout(400); await g.open(); await g.page.click('#btn-start-game');
  assert.equal(await g.flag('invited_to_soiree'), true);
  await courtyard(g); assert.equal(await g.flag('elodie_date_agreed'), true);
});

game('tipping Marc off is undone by re-living that morning', {}, async (g) => {
  await firstLoop(g, { marc: 'mg2_tipped' }); await askElodie(g); await fixMorning(g);
  for (const bm of ['Après-concert', 'Retour au présent']) { await g.jump(bm); assert.equal(await g.flag('tipped_off_marc'), false); }
  await askElodie(g); assert.equal(await g.flag('invited_to_soiree'), true);
});

game('a fix made in a later loop survives rewinding to an older bookmark', {}, async (g) => {
  await firstLoop(g); await askElodie(g); await fixMorning(g); await g.jump('Retour au présent');
  await g.rewind('Série photo avec Talia|14h00');
  assert.equal(await g.flag('marc_derailed'), true); assert.equal(await g.flag('marc_overheard_cafe'), false);
  assert.equal(await g.flag('concert_attended'), false, 'evening events must not exist at 14:00');
  assert.equal(await g.get('d.inventory.some(i=>i.id==="plateau_cabecou")'), true);
});

game('returning the capo late in the plan re-opens the concert', {}, async (g) => {
  await g.go('cafe_cornieres'); await g.talk('julien'); await g.attendConcert();
  assert.equal(await g.flag('saw_julien_encore'), false);
  await g.rewind('10h55|Julien'); await g.waitUntil(662); await g.go('carreyrou'); assert.ok(await g.pick('carreyrou', 'hs_carreyrou_capo'));
  await g.waitUntil(672); await g.go('rue_notre_dame'); await g.talk('julien');
  assert.equal(await g.flag('returned_julien_capo'), true);
  assert.equal(await g.jump('Retour au présent'), 'snap_concert_doors');
  assert.equal(await g.flag('concert_attended'), false); assert.equal(await g.clock(), 1155);
  await g.attendConcert(); assert.equal(await g.flag('saw_julien_encore'), true);
});

game('typed answers count', {}, async (g) => {
  await g.waitUntil(672); await g.go('porte_notre_dame');
  await g.talk('henri', { say: 'Oui bien sûr, je vais vous aider' });
  assert.equal(await g.flag('helped_henri_delivery'), true);
});
game('typed refusals count too', {}, async (g) => {
  await g.waitUntil(672); await g.go('porte_notre_dame');
  await g.talk('henri', { say: "Désolé, j'ai la flemme, bon courage" });
  assert.equal(await g.flag('helped_henri_delivery'), false);
});

game('an unreachable Gemini still lets a typed answer count', {}, async (g) => {
  await g.page.evaluate(async () => (await import('./src/api.js')).setGeminiKey('test'));
  await g.waitUntil(672); await g.go('porte_notre_dame');
  await g.talk('henri', { say: 'Oui bien sûr, je vais vous aider' });
  assert.equal(await g.flag('helped_henri_delivery'), true);
  g.errors.length = 0;
});

game('the capo is refused after 14:30', {}, async (g) => {
  await g.waitUntil(662); await g.go('carreyrou'); await g.pick('carreyrou', 'hs_carreyrou_capo');
  await g.waitUntil(880); await g.go('eglise_interieur');
  assert.equal(await g.talk('julien'), 'julien_capo_too_late'); assert.equal(await g.flag('returned_julien_capo'), false);
});

game('holding Benoît up delays his cheese run', {}, async (g) => {
  await g.waitUntil(692); await g.talk('benoit');
  assert.equal(await g.get('d.npcDelays.benoit'), 5);
  await g.waitUntil(706); assert.equal(await g.flag('benoit_bought_cabecou'), false);
  await g.waitUntil(710); assert.equal(await g.flag('benoit_bought_cabecou'), true);
});

game('Mathilde, kept talking, leaves the capo on the bench', {}, async (g) => {
  await g.waitUntil(668); await g.talk('mathilde', { prefer: ['n2_recipe'] });
  await g.waitUntil(720); assert.equal(await g.flag('capo_at_sabine'), false); assert.equal(await g.present('mathilde'), false);
  await g.go('carreyrou'); assert.ok(await g.pick('carreyrou', 'hs_carreyrou_capo'));
});

game('villagers walk between streets instead of teleporting', {}, async (g) => {
  const henri = (min, snap) => g.page.evaluate(([m, sn]) => {
    const c = window.__contretemps; c.state.day.clockMinutes = m; c.engine.syncSchedules(sn); return c.engine.npcRuntime.henri.sceneId;
  }, [min, snap]);
  assert.equal(await henri(655, true), 'eglise_parvis');
  assert.notEqual(await henri(657, false), 'porte_notre_dame', 'still on his way');
  assert.equal(await henri(665, false), 'porte_notre_dame');
});

game('Restart Prologue really restarts, and its guided rewind works', {}, async (g) => {
  await g.page.waitForTimeout(400); await g.open(); await g.page.click('#btn-title-replay-prologue'); await g.page.waitForTimeout(500);
  assert.equal(await g.get('s.act'), 'prologue');
  await g.talk('hannah'); await g.talk('sylvie');
  await g.page.evaluate(() => { const c = window.__contretemps; c.state.day.clockMinutes = 615; c.engine.enterScene('cafe', 540, 565); });
  await g.talk('camille'); await g.page.waitForTimeout(400); await g.skipCutscene(); await g.page.waitForTimeout(400);
  assert.equal(await g.get('s.watchUnlocked'), true);
  await g.page.click('.btn-rewind-go:not(:disabled)'); await g.page.waitForTimeout(2600);
  assert.ok(await g.clock() < 720);
  await g.talk('camille'); assert.equal(await g.flag('prologue_resolved'), true);
});

game('saves from v9.2.3 keep working', { save: JSON.parse(readFileSync(new URL('./fixtures/v9.2.3-lost-evening.json', import.meta.url))) }, async (g) => {
  await g.page.waitForTimeout(400); await fixMorning(g);
  assert.equal(await g.jump('Retour au présent'), 'snap_afterparty_invite');
  await askElodie(g); assert.equal(await g.flag('invited_to_soiree'), true);
});

game('the save frozen by v9.2.3 opens and can be finished', { save: JSON.parse(readFileSync(new URL('./fixtures/v9.2.3-frozen-invite.json', import.meta.url))) }, async (g) => {
  await g.page.waitForTimeout(400); assert.equal(await g.flag('invited_to_soiree'), true);
  await courtyard(g); assert.equal(await g.flag('elodie_date_agreed'), true);
});
