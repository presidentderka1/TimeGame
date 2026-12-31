// Chronologie (Watch) Overlay: Bilingual Bookmarks, One-Tap Rewind, Memory Notebook & Sealed Yesterday Sleep Barrier

import { formatClock } from './clock.js';
import { t } from './i18n.js';

export function renderTimelineModal({ worldData, state, onRewind }) {
  const bmList = document.getElementById('timeline-bookmarks-list');
  const memList = document.getElementById('timeline-memory-list');
  const lang = state?.uiLang === 'en' ? 'en' : 'fr';

  if (bmList) {
    bmList.innerHTML = '';
    if (!state.bookmarks.length) {
      bmList.innerHTML = `<p class="modal-intro">${lang === 'en' ? 'No bookmarks yet today.' : 'Aucun repère disponible pour cette journée.'}</p>`;
    } else {
      state.bookmarks.forEach((bm) => {
        const sc = worldData.scenes?.[bm.locationId] || { shortName: state.act === 'prologue' ? 'Home' : 'Monpazier' };
        const card = document.createElement('div');
        card.className = 'bookmark-card';
        const isCurrent = bm.clockMinutes === state.day.clockMinutes && bm.locationId === (state.day.sceneId || state.day.locationId);
        card.innerHTML = `
          <div class="bookmark-time">${bm.timeLabel}</div>
          <div class="bookmark-info">
            <div class="bookmark-title">${bm.label}</div>
            <div class="bookmark-sub">📍 ${sc.shortName}</div>
          </div>
          ${isCurrent ? `<span class="hud-pill">${t(lang, 'currentMoment')}</span>` : `<button class="btn-primary btn-rewind-go">${t(lang, 'rewindBtn')}</button>`}
        `;
        card.querySelector('.btn-rewind-go')?.addEventListener('click', () => onRewind(bm));
        bmList.appendChild(card);
      });
    }

    // Once in Monpazier (after sleeping), show yesterday's sealed Prologue bookmarks grayed out under the Sleep Barrier!
    if (state.act === 'monpazier' && Array.isArray(state.sealedPrologueBookmarks) && state.sealedPrologueBookmarks.length) {
      const divider = document.createElement('div');
      divider.className = 'sleep-barrier-divider';
      divider.innerHTML = `
        <div class="sleep-barrier-title">${t(lang, 'sealedHeading')}</div>
        <div class="sleep-barrier-sub">${t(lang, 'sealedSub')}</div>
      `;
      bmList.appendChild(divider);

      state.sealedPrologueBookmarks.forEach((bm) => {
        const card = document.createElement('div');
        card.className = 'bookmark-card bookmark-sealed';
        card.innerHTML = `
          <div class="bookmark-time">${bm.timeLabel}</div>
          <div class="bookmark-info">
            <div class="bookmark-title">${bm.label}</div>
            <div class="bookmark-sub">🔒 Hier · Scellé par le sommeil</div>
          </div>
          <span class="hud-pill">🔒 Verrouillé</span>
        `;
        bmList.appendChild(card);
      });
    }
  }

  if (memList) {
    memList.innerHTML = '';
    if (!state.memoryNotes.length) {
      memList.innerHTML = `<p class="modal-intro">${t(lang, 'emptyMemory')}</p>`;
    } else {
      state.memoryNotes.forEach((note) => {
        const card = document.createElement('div');
        card.className = 'memory-card';
        card.innerHTML = `
          <div class="memory-card-title">🧠 ${note.title} <span style="font-weight:400;color:#948aa8;">(${note.timeFound}${note.source ? ' · ' + note.source : ''})</span></div>
          <div class="memory-card-body">${note.text}</div>
        `;
        memList.appendChild(card);
      });
    }
  }
}

export function playRewindAnimation(targetMinutes, label, onMidpoint, lang = 'fr') {
  const overlay = document.getElementById('rewind-fx');
  const timeEl = document.getElementById('rewind-fx-time');
  const lblEl = document.getElementById('rewind-fx-label');
  if (!overlay) {
    if (onMidpoint) onMidpoint();
    return;
  }
  if (timeEl) timeEl.textContent = formatClock(targetMinutes);
  if (lblEl) {
    lblEl.textContent = lang === 'en'
      ? `Rewinding to “${label}” — your memories stay intact`
      : `Retour à « ${label} » — tes souvenirs restent intacts`;
  }
  overlay.classList.remove('hidden');

  setTimeout(() => { if (onMidpoint) onMidpoint(); }, 420);
  setTimeout(() => { overlay.classList.add('hidden'); }, 1150);
}
