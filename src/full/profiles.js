// Three players, three saved games. Profile 1 keeps the name used before there were profiles.
export const profile = (() => { const n = Number(new URLSearchParams(globalThis.location?.search || '').get('profile')); return [1, 2, 3].includes(n) ? n : 1; })();
export const saveKey = (n) => `contretemps_full_v2${n > 1 ? `_${n}` : ''}`;
