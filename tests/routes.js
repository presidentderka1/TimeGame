// A curious player's first Thursday: does everything well, but without any knowledge from the future.
export async function firstLoop(g, { marc = 'mg2_safe' } = {}) {
  await g.talk('elodie');
  await g.talk('talia');
  await g.talk('claire');
  await g.go('porte_notre_dame'); await g.talk('marc', { prefer: [marc] });
  await g.go('rue_saint_jacques'); await g.talk('nadia');
  await g.go('cafe_cornieres'); await g.talk('julien');
  await g.waitUntil(662); await g.go('carreyrou'); await g.pick('carreyrou', 'hs_carreyrou_capo');
  await g.waitUntil(672); await g.go('porte_notre_dame'); await g.talk('henri');
  await g.go('rue_notre_dame'); await g.talk('julien');
  await g.waitUntil(715); await g.go('cafe_cornieres'); await g.talk('talia'); await g.talk('claire');
  await g.waitUntil(840); await g.go('rue_notre_dame'); await g.talk('sabine'); await g.talk('talia');
  await g.attendConcert();
}
export async function askElodie(g) { await g.waitUntil(1245); await g.go('place_cornieres'); return g.talk('elodie'); }
export async function courtyard(g) { await g.go('soiree_maison'); await g.talk('claire'); await g.talk('talia'); await g.talk('elodie'); }
// With what was learned: stop Marc, then get the cheese
export async function fixMorning(g) {
  await g.rewind('Arrivée Place');
  await g.go('porte_notre_dame'); await g.talk('marc', { prefer: ['mg2_derailed'] });
  await g.go('rue_saint_jacques'); await g.talk('nadia');
}
