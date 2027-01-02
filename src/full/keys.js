// Play without the mouse. Every list of answers is numbered; digits are read from the key's position, so AZERTY works without Shift.
const $ = (id) => document.getElementById(id);
const seen = (e) => Boolean(e && e.getClientRects().length);
const all = (sel) => [...document.querySelectorAll(sel)].filter((b) => seen(b) && !b.disabled);
function options() {
  if (seen($('v-card'))) return all('#v-card-body .f-item:is(button), #v-card-body .f-levels button, #v-card-body .f-outfits button, #v-card-actions button');
  const modal = [...document.querySelectorAll('.modal-backdrop:not(.hidden)')].filter(seen).at(-1);
  if (modal) return modal.id === 'v-modal-map' ? all('#v-map-list .v-dest') : [];
  if (seen($('v-cue'))) return all('#v-cue-choices button');
  return all('#dlg-response-area button');
}
function label() {
  const now = options().slice(0, 9);
  document.querySelectorAll('[data-key]').forEach((b) => { if (!now.includes(b)) delete b.dataset.key; });
  now.forEach((b, i) => { if (b.dataset.key !== String(i + 1)) b.dataset.key = i + 1; });
}
const LETTERS = { m: 'v-btn-map', c: 'v-btn-book', n: 'v-btn-book', b: 'v-btn-bag', j: 'f-resume', r: 'v-replay' };
const CLOSES = { m: 'v-modal-map', c: 'v-modal-book', n: 'v-modal-book' };
export function shortcuts() {
  let due = false; const soon = () => { if (due) return; due = true; requestAnimationFrame(() => { due = false; label(); }); };
  new MutationObserver(soon).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'disabled'] });
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing) return;
    const el = document.activeElement; const field = /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName || '');
    const digit = field ? (/^[1-9]$/.test(e.key) && el.tagName !== 'SELECT' && el.type !== 'range' && !el.value ? Number(e.key) : 0) : Number(e.code.match(/^(?:Digit|Numpad)([1-9])$/)?.[1] || (/^[1-9]$/.test(e.key) ? e.key : 0));
    if (digit) { const b = options()[digit - 1]; if (b) { e.preventDefault(); b.click(); } return; }
    if (field) return;
    if (e.key === 'Enter' || e.key === ' ') {
      if (el?.tagName === 'BUTTON' && seen(el) && options().includes(el)) return; // the browser presses it
      const b = options().filter((x) => x.classList.contains('btn-primary')).at(-1); if (b) { e.preventDefault(); b.click(); } return;
    }
    const k = e.key.toLowerCase(); if (!LETTERS[k]) return;
    if (seen($(CLOSES[k]))) { $(CLOSES[k]).classList.add('hidden'); return; }
    if (document.querySelector('.modal-backdrop:not(.hidden)') || all('#dlg-response-area button').length) return;
    const b = $(LETTERS[k]); if (seen(b)) { e.preventDefault(); b.click(); }
  });
}
