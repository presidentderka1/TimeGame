// Partial captions: the middle level sees the difficult words and has to catch the rest by ear.
// (A known technique: partial and synchronized captioning, Mirzaei & Meshgi, ReCALL 2017.)
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
export function mask(text, glossary = []) {
  const keep = new Array(text.length).fill(false); const low = text.toLowerCase();
  for (const g of glossary) { const i = low.indexOf(String(g.surface).toLowerCase()); if (i >= 0) keep.fill(true, i, i + g.surface.length); }
  let out = ''; const re = /[\p{L}'’-]+|[^\p{L}'’-]+/gu;
  for (const m of text.matchAll(re)) {
    const w = m[0]; const word = /\p{L}/u.test(w); const name = m.index > 0 && /^\p{Lu}/u.test(w) && !/[.!?…«:]\s*$/.test(text.slice(0, m.index));
    out += !word || name || keep[m.index] || w.length > 9 ? esc(w) : `<i class="m">${'·'.repeat(Math.max(2, Math.min(7, w.length)))}</i>`;
  }
  return out;
}
