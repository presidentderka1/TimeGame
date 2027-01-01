// How much French are we hearing? One number, 1 (gentle) to 3 (as they really speak), nudged by everything you do.
// It is an Elo-style estimate: a right answer on a hard line moves it a lot, a right answer on an easy one barely.
export const clamp = (x) => Math.max(1, Math.min(3, x));
export function evidence(k, difficulty, result, weight = 0.35) {
  const expected = 1 / (1 + 10 ** ((difficulty - k.lv) / 0.9));
  const early = k.lvN < 6 ? 1.6 : 1; // the first answers count for more: we know nothing yet
  k.lv = clamp(k.lv + weight * early * (result - expected)); k.lvN++;
  return k.lv;
}
// Three bands, with a little stickiness so that the village does not flicker between two ways of speaking
export function band(k) {
  if (k.pin) return k.pin;
  const edge = 0.08; const now = k.bandNow || (k.lv < 1.67 ? 1 : k.lv < 2.33 ? 2 : 3);
  let b = now;
  if (b === 1 && k.lv > 1.67 + edge) b = 2; else if (b === 2 && k.lv < 1.67 - edge) b = 1;
  if (b === 2 && k.lv > 2.33 + edge) b = 3; else if (b === 3 && k.lv < 2.33 - edge) b = 2;
  k.bandNow = b; return b;
}
export const RATE = { 1: 0.82, 2: 0.93, 3: 1 };
// What somebody typed or said, without an online judge: length, and whether it looks like French at all
export function judgeTyped(s) {
  const w = s.toLowerCase().match(/[a-zà-ÿœ']+/g) || []; if (!w.length) return 0;
  const fr = w.filter((x) => /[à-ÿœ]/.test(x) || /^(je|j'|tu|il|elle|on|nous|vous|le|la|les|l'|un|une|des|du|de|d'|et|est|c'est|dans|avec|pour|mon|ma|mes|que|qu'|qui|ne|n'|pas|aller|voir|parler|manger|visiter|veux|voudrais|aime|aimerais|envie|gens|village|marché)/.test(x)).length / w.length;
  return fr < 0.35 ? 0.1 : Math.min(1, 0.25 + fr * 0.25 + Math.min(w.length, 12) / 12 * 0.5);
}
