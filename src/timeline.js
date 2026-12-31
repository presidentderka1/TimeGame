// Chronologie (Watch) Overlay:
// Bilingual Bookmarks, Non-Destructive Rewind (⏪) + Jump Forward (⏩), Selective Butterfly Effect (🦋 Modifié),
// Guided First-Rewind Demo, Rolling-Clock VFX & Sealed Yesterday Sleep Barrier

import { formatClock } from './clock.js';
import { t } from './i18n.js';

export function renderTimelineModal({ worldData, state, onRewind, onJumpForward, guidedRewindTargetId = null }) {
  const bmList = document.getElementById('timeline-bookmarks-list');
  const memList = document.getElementById('timeline-memory-list');
  const bannerEl = document.getElementById('timeline-rule-banner');
  const lang = state?.uiLang === 'en' ? 'en' : 'fr';

  if (bannerEl) {
    if (guidedRewindTargetId) {
      bannerEl.classList.add('guided-spotlight');
      bannerEl.innerHTML = `
        <strong>⏳ First Rewind — Guided Demonstration:</strong> It’s 12:10 PM, past the noon cutoff.
        Tap the glowing <strong>⏪ Rewind Before Noon</strong> button below to turn back the clock while keeping
        <strong>BASTIDE-1284</strong> in your memory!
      `;
    } else {
      bannerEl.classList.remove('guided-spotlight');
      bannerEl.innerHTML = lang === 'en'
        ? t('en', 'timelineBanner')
        : '<strong>Montre & Effet Papillon :</strong> Rembobine (⏪) pour corriger un moment, puis <strong>saute de nouveau en avant (⏩)</strong> sans refaire tes discussions réussies ! Les repères touchés par un changement affichent <strong>🦋 Modifié</strong>.';
    }
  }

  if (bmList) {
    bmList.innerHTML = '';
    if (!state.bookmarks.length) {
      bmList.innerHTML = `<p class="modal-intro">${lang === 'en' ? 'No bookmarks yet today.' : 'Aucun repère disponible pour cette journée.'}</p>`;
    } else {
      const curMin = state.day.clockMinutes;
      const curScene = state.day.sceneId || state.day.locationId;

      state.bookmarks.forEach((bm) => {
        const sc = worldData.scenes?.[bm.locationId] || { shortName: state.act === 'prologue' ? 'Home' : 'Monpazier' };
        const card = document.createElement('div');
        const isGuidedTarget = Boolean(guidedRewindTargetId && bm.id === guidedRewindTargetId);
        const isGuidedDimmed = Boolean(guidedRewindTargetId && bm.id !== guidedRewindTargetId);
        const isCurrent = !isGuidedTarget && bm.clockMinutes === curMin && bm.locationId === curScene;
        const isFuture = !isCurrent && bm.clockMinutes > curMin;
        const isButterfly = Boolean(bm.butterflyModified);

        card.className = `bookmark-card${isGuidedTarget ? ' bookmark-guided-target' : ''}${isGuidedDimmed ? ' bookmark-guided-dim' : ''}${isButterfly ? ' bookmark-butterfly' : ''}`;

        let actionHtml = '';
        if (isCurrent) {
          actionHtml = `<span class="hud-pill">${t(lang, 'currentMoment')}</span>`;
        } else if (isFuture && onJumpForward) {
          actionHtml = `<button class="btn-secondary btn-jump-fwd${isButterfly ? ' btn-butterfly-go' : ''}" ${isGuidedDimmed ? 'disabled' : ''}>⏩ ${isButterfly ? 'Voir 🦋' : 'Avancer'}</button>`;
        } else {
          const btnLabel = isGuidedTarget ? '⏪ Rewind Before Noon' : t(lang, 'rewindBtn');
          actionHtml = `<button class="btn-primary btn-rewind-go${isGuidedTarget ? ' pulse-glow' : ''}" ${isGuidedDimmed ? 'disabled' : ''}>${btnLabel}</button>`;
        }

        const butterflyTag = isButterfly ? '<span class="butterfly-pill">🦋 Modifié</span>' : '';

        card.innerHTML = `
          <div class="bookmark-time">${bm.timeLabel}</div>
          <div class="bookmark-info">
            <div class="bookmark-title">${bm.label} ${butterflyTag}</div>
            <div class="bookmark-sub">📍 ${sc.shortName}${isGuidedTarget ? ' · 🧠 Keeps BASTIDE-1284' : ''}${isFuture ? ' · Progression conservée' : ''}</div>
          </div>
          ${actionHtml}
        `;
        card.querySelector('.btn-rewind-go')?.addEventListener('click', () => onRewind(bm));
        card.querySelector('.btn-jump-fwd')?.addEventListener('click', () => onJumpForward && onJumpForward(bm));
        bmList.appendChild(card);
      });
    }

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

export function playRewindAnimation(fromMinutes, targetMinutes, label, onMidpoint, lang = 'fr') {
  const overlay = document.getElementById('rewind-fx');
  const timeEl = document.getElementById('rewind-fx-time');
  const lblEl = document.getElementById('rewind-fx-label');
  const subEl = document.getElementById('rewind-fx-sub');
  const flashEl = document.getElementById('rewind-fx-flash');
  const canvasEl = document.getElementById('world-canvas');

  if (!overlay) {
    if (onMidpoint) onMidpoint();
    return;
  }

  const startMin = typeof fromMinutes === 'number' ? fromMinutes : targetMinutes + 90;
  const endMin = typeof targetMinutes === 'number' ? targetMinutes : startMin;
  const isForward = endMin > startMin;

  if (timeEl) timeEl.textContent = formatClock(startMin);
  if (lblEl) {
    lblEl.textContent = isForward
      ? `Saut en avant vers « ${label} »…`
      : (lang === 'en' ? `Rewinding to “${label}”…` : `Retour vers « ${label} »…`);
  }
  if (subEl) {
    subEl.textContent = isForward
      ? '🦋 Tes changements antérieurs se propagent sur la journée'
      : (lang === 'en' ? '🧠 Your Memory Notebook stays intact' : '🧠 Ton Carnet de mémoire reste intact');
  }

  if (canvasEl) canvasEl.classList.add('canvas-rewind-warp');
  if (flashEl) flashEl.classList.remove('active');
  overlay.classList.remove('hidden');

  const rollDuration = isForward ? 980 : 1350;
  const t0 = performance.now();
  const stepClock = (now) => {
    const p = Math.min(1, (now - t0) / rollDuration);
    const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    const curMin = Math.round(startMin + (endMin - startMin) * eased);
    if (timeEl) timeEl.textContent = formatClock(curMin);
    if (p < 1) {
      requestAnimationFrame(stepClock);
    } else if (timeEl) {
      timeEl.textContent = formatClock(endMin);
      timeEl.classList.add('rewind-time-locked');
      setTimeout(() => timeEl.classList.remove('rewind-time-locked'), 550);
    }
  };
  requestAnimationFrame(stepClock);

  setTimeout(() => {
    if (flashEl) flashEl.classList.add('active');
    if (onMidpoint) onMidpoint();
  }, rollDuration + 60);

  setTimeout(() => {
    if (canvasEl) canvasEl.classList.remove('canvas-rewind-warp');
    overlay.classList.add('hidden');
    if (flashEl) flashEl.classList.remove('active');
  }, rollDuration + 720);
}
