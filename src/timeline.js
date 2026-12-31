// Chronologie (Watch) Overlay: Waking-day Bookmarks, One-Tap Rewind & Memory Notebook

import { getLocationById } from './world.js';
import { formatClock } from './clock.js';

export function renderTimelineModal({ worldData, state, onRewind }) {
  const bmList = document.getElementById('timeline-bookmarks-list');
  const memList = document.getElementById('timeline-memory-list');

  if (bmList) {
    bmList.innerHTML = '';
    if (!state.bookmarks.length) {
      bmList.innerHTML = '<p class="modal-intro">Aucun repère disponible pour cette journée.</p>';
    } else {
      state.bookmarks.forEach((bm) => {
        const loc = getLocationById(worldData, bm.locationId);
        const card = document.createElement('div');
        card.className = 'bookmark-card';

        const isCurrentMoment = bm.clockMinutes === state.day.clockMinutes && bm.locationId === state.day.locationId;
        const btnHtml = isCurrentMoment
          ? `<span class="hud-pill">Moment actuel</span>`
          : `<button class="btn-primary btn-rewind-go">⏪ Revenir</button>`;

        card.innerHTML = `
          <div class="bookmark-time">${bm.timeLabel}</div>
          <div class="bookmark-info">
            <div class="bookmark-title">${bm.label}</div>
            <div class="bookmark-sub">📍 ${loc.shortName}</div>
          </div>
          ${btnHtml}
        `;

        const goBtn = card.querySelector('.btn-rewind-go');
        if (goBtn) {
          goBtn.addEventListener('click', () => onRewind(bm));
        }
        bmList.appendChild(card);
      });
    }
  }

  if (memList) {
    memList.innerHTML = '';
    if (!state.memoryNotes.length) {
      memList.innerHTML = '<p class="modal-intro">Ton Carnet de mémoire est encore vide. Écoute les discussions autour de toi et explore le quartier !</p>';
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

export function playRewindAnimation(targetMinutes, label, onMidpoint) {
  const overlay = document.getElementById('rewind-fx');
  const timeEl = document.getElementById('rewind-fx-time');
  const lblEl = document.getElementById('rewind-fx-label');
  if (!overlay) {
    if (onMidpoint) onMidpoint();
    return;
  }
  if (timeEl) timeEl.textContent = formatClock(targetMinutes);
  if (lblEl) lblEl.textContent = `Retour à « ${label} » — tes souvenirs restent intacts`;
  overlay.classList.remove('hidden');

  setTimeout(() => {
    if (onMidpoint) onMidpoint();
  }, 420);

  setTimeout(() => {
    overlay.classList.add('hidden');
  }, 1150);
}
