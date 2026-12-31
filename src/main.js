// Contretemps — Main Application Controller (Profiles, HUD, Modals, Safe Keyboard, Error Log, Calibration)

import {
  getActiveProfileId,
  setActiveProfileId,
  loadProfile,
  saveProfile,
  createDefaultSave,
  hydrateSave,
  listAllProfiles,
  createBookmark,
  rewindToBookmark,
  getTierInfo,
  computeFrenchProfile,
  sleepAndLockPrologue,
  hasItem,
  hasMemory,
  recordError,
  getErrorLog,
  clearErrorLog
} from './state.js';
import {
  getGeminiKey,
  setGeminiKey,
  getCloudTtsKey,
  setCloudTtsKey,
  getVoiceEngine,
  setVoiceEngine,
  getSpeakingRate,
  setSpeakingRate,
  getCloudTtsQuota,
  resetCloudTtsQuota,
  isCloudTtsCapEnabled,
  setCloudTtsCapEnabled,
  runApiDiagnostics
} from './api.js';
import { AudioManager } from './audio.js';
import { formatClock, getTimeBandLabelFr } from './clock.js';
import {
  renderTappableFrench,
  resolveTokenDefinition,
  flagWord
} from './vocab.js';
import { DialogueController } from './dialogue.js';
import {
  renderLocationStage,
  computeObjectiveWhisper,
  getLocationById
} from './world.js';
import { renderMapModal } from './map.js';
import { renderTimelineModal, playRewindAnimation } from './timeline.js';

let worldData = null;
let scenesData = null;
let state = null;
let selectedSlotId = getActiveProfileId();
let currentVocabLookupTerm = '';

const audio = new AudioManager();

const dialogue = new DialogueController({
  audio,
  getState: () => state,
  getWorldData: () => worldData,
  onWordTap: (info) => openVocabModal(info),
  onOpenJournal: () => openJournalModal(),
  onSceneFinished: () => {
    refreshHud();
    renderCurrentScene();
  },
  onHudRefresh: () => refreshHud(),
  onToast: (msg, kind) => showToast(msg, kind)
});

audio.onPreloadProgress = (ready, total, isDevice) => {
  const el = document.getElementById('hud-preload-status');
  if (!el) return;
  if (isDevice) {
    el.textContent = '🔊 Voix locale prête';
  } else if (!total) {
    el.textContent = '🔊 Audio prêt';
  } else if (ready < total) {
    el.textContent = `⏳ Voix ${ready}/${total}…`;
  } else {
    el.textContent = `🔊 Voix ${ready}/${total} prêtes`;
  }
};

audio.onQuotaChanged = () => refreshQuotaUi();

// ==================== TOASTS & ESCAPING ====================
function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(message, kind = 'default') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${kind === 'good' ? 'toast-good' : kind === 'memory' ? 'toast-memory' : ''}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

// ==================== BOOT ====================
async function boot() {
  // Flush any early boot errors into persistent log
  if (Array.isArray(window.__TIMEGAME_EARLY_ERRORS__)) {
    window.__TIMEGAME_EARLY_ERRORS__.forEach((e) => recordError(e.msg, 'boot'));
    window.__TIMEGAME_EARLY_ERRORS__ = [];
  }
  window.addEventListener('error', (e) => recordError(e.message || 'Erreur JS', 'runtime'));
  window.addEventListener('unhandledrejection', (e) => {
    recordError((e.reason && e.reason.message) || String(e.reason || 'Promesse rejetée'), 'async');
  });

  // Load modular Prologue JSON data
  const [wRes, sRes] = await Promise.all([
    fetch('./data/prologue/world.json?v=1'),
    fetch('./data/prologue/scenes.json?v=1')
  ]);
  if (!wRes.ok || !sRes.ok) {
    throw new Error('Impossible de charger les fichiers de données du Prologue.');
  }
  worldData = await wRes.json();
  scenesData = await sRes.json();

  bindGlobalUi();
  renderProfileSlots();
  syncSettingsUi();
  refreshErrorLogUi();
}

// ==================== TITLE SCREEN & PROFILES ====================
function renderProfileSlots() {
  const list = document.getElementById('profile-slots-list');
  if (!list) return;
  list.innerHTML = '';
  const profiles = listAllProfiles();

  profiles.forEach((p) => {
    const btn = document.createElement('button');
    btn.className = `profile-slot ${p.profileId === selectedSlotId ? 'selected' : ''}`;
    const statusStr = !p.initialized
      ? 'Emplacement vide'
      : p.completedPrologue
      ? `✅ Prologue terminé · ${p.linguisticXp} XP`
      : `⏳ Prologue · ${formatClock(p.clockMinutes)} · ${p.linguisticXp} XP`;

    btn.innerHTML = `
      <div>
        <div class="profile-slot-name">Profil ${p.slotNumber} — ${p.initialized ? escapeHtml(p.displayName) : 'Nouveau voyageur'}</div>
        <div class="profile-slot-meta">${statusStr}${p.phoneticName ? ` · TTS : « ${escapeHtml(p.phoneticName)} »` : ''}</div>
      </div>
      <span class="hud-pill">${p.profileId === selectedSlotId ? 'Sélectionné' : 'Choisir'}</span>
    `;
    btn.addEventListener('click', () => {
      selectedSlotId = p.profileId;
      setActiveProfileId(selectedSlotId);
      renderProfileSlots();
    });
    list.appendChild(btn);
  });
}

function openSetupModal() {
  const existing = loadProfile(selectedSlotId);
  const nameIn = document.getElementById('setup-name');
  const phonIn = document.getElementById('setup-phonetic');
  const paceIn = document.getElementById('setup-pace');
  if (nameIn) nameIn.value = existing.initialized ? existing.displayName : '';
  if (phonIn) phonIn.value = existing.phoneticName || '';
  if (paceIn) paceIn.value = existing.pace || 'normal';
  openModal('modal-setup');
  nameIn?.focus();
}

function enterGameWithCurrentSlot() {
  audio.unlock();
  state = loadProfile(selectedSlotId);
  if (!state.initialized) {
    openSetupModal();
    return;
  }
  if (!state.bookmarks.length && !state.chapterCompleted.prologue) {
    createBookmark(state, "Réveil à l'appartement (Début du jour)", true);
  }
  audio.setPlayerNamePronunciation(state.displayName, state.phoneticName);

  document.getElementById('title-screen')?.classList.add('hidden');
  document.getElementById('game-shell')?.classList.remove('hidden');

  syncSettingsUi();
  refreshHud();
  renderCurrentScene();
}

// ==================== HUD & SCENE RENDERING ====================
function refreshHud() {
  if (!state || !worldData) return;
  const loc = getLocationById(worldData, state.day.locationId);
  const tierInfo = getTierInfo(state.linguisticXp);

  const clockEl = document.getElementById('hud-clock');
  const bandEl = document.getElementById('hud-clock-state');
  const locEl = document.getElementById('hud-location-name');
  const streakEl = document.getElementById('hud-streak-pill');
  const tierEl = document.getElementById('hud-tier-pill');

  if (clockEl) clockEl.textContent = formatClock(state.day.clockMinutes);
  if (bandEl) bandEl.textContent = getTimeBandLabelFr(state.day.clockMinutes);
  if (locEl) locEl.textContent = loc.shortName;
  if (streakEl) streakEl.textContent = `🎧 ×${state.listenStreak || 0}`;
  if (tierEl) tierEl.textContent = `Nv. ${tierInfo.tier}`;

  const obj = computeObjectiveWhisper(state);
  const objTxt = document.getElementById('objective-text');
  const rewindBtn = document.getElementById('btn-rewind-hint');
  const chronoBtn = document.getElementById('btn-hud-timeline');
  if (objTxt) objTxt.textContent = obj.text;
  if (rewindBtn) rewindBtn.classList.toggle('hidden', !obj.pulseWatch);
  if (chronoBtn) chronoBtn.classList.toggle('pulse-glow', obj.pulseWatch);
}

function renderCurrentScene() {
  if (!state || !worldData) return;
  renderLocationStage({
    worldData,
    scenesData,
    state,
    audio,
    onTalkNpc: (scene) => dialogue.startScene(scene),
    onEavesdrop: (ev) => dialogue.startEavesdrop(ev),
    onHotspot: (hs) => handleHotspot(hs)
  });
}

function handleHotspot(hs) {
  audio.playSfx('tap');
  if (hs.action === 'inspect_suitcase') {
    const items = state.day.inventory.map((i) => `${i.icon} ${i.name}`).join(', ');
    showToast(`🧳 Dans ta valise : ${items}`);
  } else if (hs.action === 'inspect_cafe_board') {
    showToast('📋 Ardoise : Espresso 2€, Allongé 2,50€, Noisette 2,40€, Croissant chaud 1,50€.');
  } else if (hs.action === 'inspect_shop_sign') {
    showToast('🪧 Vitrine : « Mardi : fermeture exceptionnelle à 12h00 pile (dentiste). »');
  } else if (hs.action === 'sleep') {
    openSleepModal();
  }
}

function travelToLocation(locId, minutesCost) {
  closeModal('modal-map');
  state.day.locationId = locId;
  state.day.clockMinutes = Math.min(22 * 60 + 30, state.day.clockMinutes + minutesCost);
  const loc = getLocationById(worldData, locId);
  createBookmark(state, `Arrivée · ${loc.shortName}`);
  saveProfile(state);
  audio.playSfx('tap');
  refreshHud();
  renderCurrentScene();
}

function waitMinutes(mins) {
  if (!state) return;
  state.day.clockMinutes = Math.min(22 * 60 + 30, state.day.clockMinutes + mins);
  saveProfile(state);
  audio.playSfx('tap');
  showToast(`⏳ Tu prends ${mins} minutes tranquilles (${formatClock(state.day.clockMinutes)}).`);
  refreshHud();
  renderCurrentScene();
}

// ==================== SLEEP LOCK-IN & CALIBRATION REPORT ====================
function openSleepModal() {
  const titleEl = document.getElementById('sleep-modal-title');
  const bodyEl = document.getElementById('sleep-modal-body');
  if (!titleEl || !bodyEl) return;

  const ready = Boolean(state.day.dayFlags.readyToSleep) ||
    (hasItem(state, 'dossier_adaptateur') && hasItem(state, 'carnet_dordogne'));

  if (!ready && !state.chapterCompleted.prologue) {
    titleEl.textContent = '🌙 Pas encore l\'heure de dormir';
    const missing = [];
    if (!hasItem(state, 'dossier_adaptateur')) missing.push('📁 Ton dossier de location & l\'adaptateur (chez Nadia avant 12h00)');
    if (!hasItem(state, 'carnet_dordogne')) missing.push('📓 Le carnet de Dordogne de Camille');
    bodyEl.innerHTML = `
      <p class="modal-intro">Tu ne peux pas encore fermer l'œil avant d'avoir terminé tes préparatifs pour la France !</p>
      <div class="memory-card">
        <div class="memory-card-title">Il te manque encore :</div>
        <div class="memory-card-body">${missing.map((m) => `• ${escapeHtml(m)}`).join('<br>')}</div>
      </div>
      <div class="modal-actions-end">
        <button class="btn-primary" id="btn-sleep-not-yet">D'accord, je m'en occupe</button>
      </div>
    `;
    bodyEl.querySelector('#btn-sleep-not-yet')?.addEventListener('click', () => closeModal('modal-sleep'));
    openModal('modal-sleep');
    return;
  }

  if (state.chapterCompleted.prologue) {
    renderCalibrationReportInSleepModal(computeFrenchProfile(state));
    openModal('modal-sleep');
    return;
  }

  titleEl.textContent = '🌙 Aller dormir — Verrouiller la journée';
  bodyEl.innerHTML = `
    <div class="timeline-rule-banner">
      <strong>Règle absolue du temps :</strong> Une fois que tu t'endors, cette journée est <strong>verrouillée à jamais</strong>. Tu ne pourras plus jamais rembobiner avant ton réveil de demain en France.
    </div>
    <p class="modal-intro">Ta valise est prête : Passeport, Dossier de location &amp; Adaptateur, et le Carnet de la Dordogne de Camille. Prêt à t'endormir et découvrir ton <strong>Profil de français</strong> ?</p>
    <div class="modal-actions-end">
      <button class="btn-secondary" id="btn-sleep-cancel">Pas encore</button>
      <button class="btn-primary" id="btn-sleep-confirm">🌙 Dormir et verrouiller</button>
    </div>
  `;
  bodyEl.querySelector('#btn-sleep-cancel')?.addEventListener('click', () => closeModal('modal-sleep'));
  bodyEl.querySelector('#btn-sleep-confirm')?.addEventListener('click', () => {
    const profile = sleepAndLockPrologue(state);
    // Apply recommended speaking rate & pace automatically (still editable in Settings)
    setSpeakingRate(profile.recommendedRate);
    state.pace = profile.recommendedPace;
    saveProfile(state);
    syncSettingsUi();
    audio.playSfx('memory');
    renderCalibrationReportInSleepModal(profile);
    refreshHud();
  });
  openModal('modal-sleep');
}

function renderCalibrationReportInSleepModal(profile) {
  const titleEl = document.getElementById('sleep-modal-title');
  const bodyEl = document.getElementById('sleep-modal-body');
  if (titleEl) titleEl.textContent = '✈️ Prologue terminé · En route pour Monpazier !';
  if (!bodyEl) return;

  bodyEl.innerHTML = `
    <div class="profile-report">
      <div class="report-hero">
        <div style="font-size:0.78rem;color:#ebc06c;font-weight:700;text-transform:uppercase;">Profil de français calibré</div>
        <div class="report-level">${escapeHtml(profile.cefr)}</div>
        <p style="margin:6px 0 0;font-size:0.88rem;line-height:1.48;">${escapeHtml(profile.summaryFr)}</p>
      </div>
      <div class="report-stats-grid">
        <div class="stat-tile"><div class="stat-tile-val">${profile.audioPct}%</div><div class="stat-tile-lbl">Réponses à l'oreille</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${profile.nuancePct}%</div><div class="stat-tile-lbl">Instinct de nuance</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${state.rewindCount || 0}</div><div class="stat-tile-lbl">Retours en arrière</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${profile.recommendedRate.toFixed(2)}x</div><div class="stat-tile-lbl">Vitesse vocale idéale</div></div>
      </div>
      <div class="memory-card">
        <div class="memory-card-title">🌅 Prochaine étape : Chapitre 1 — Mercredi à Monpazier</div>
        <div class="memory-card-body">Le marché aux champignons sous la halle de la Place des Cornières, la petite boulangerie de la rue Saint-Jacques, une vingtaine d'habitants sur leurs rails du mercredi et le concert du soir à l'Église Saint-Dominique t'attendent dans le prochain jalon !</div>
      </div>
      <div class="modal-actions-end">
        <button class="btn-secondary" id="btn-prologue-replay">🔄 Rejouer le Prologue</button>
        <button class="btn-primary" id="btn-prologue-close">Continuer l'exploration</button>
      </div>
    </div>
  `;

  bodyEl.querySelector('#btn-prologue-close')?.addEventListener('click', () => closeModal('modal-sleep'));
  bodyEl.querySelector('#btn-prologue-replay')?.addEventListener('click', () => {
    const keepName = state.displayName;
    const keepPhon = state.phoneticName;
    const keepPace = state.pace;
    const fresh = createDefaultSave(state.profileId, keepName, keepPhon, keepPace);
    fresh.flaggedVocab = state.flaggedVocab;
    fresh.linguisticXp = state.linguisticXp;
    state = fresh;
    createBookmark(state, "Réveil à l'appartement (Début du jour)", true);
    saveProfile(state);
    closeModal('modal-sleep');
    refreshHud();
    renderCurrentScene();
    showToast('🔄 Prologue relancé (ton vocabulaire et ton XP ont été conservés !)', 'good');
  });
}

// ==================== VOCAB POPOVER (z-index: 130, ABOVE JOURNAL) ====================
async function openVocabModal({ surface, key, sentenceFr, turnGlossary }) {
  currentVocabLookupTerm = surface;
  const titleEl = document.getElementById('vocab-word-title');
  const posEl = document.getElementById('vocab-pos');
  const lemmaEl = document.getElementById('vocab-lemma');
  const meaningEl = document.getElementById('vocab-meaning');
  const noteEl = document.getElementById('vocab-note');
  const masteryEl = document.getElementById('vocab-mastery-box');

  if (titleEl) titleEl.textContent = surface;
  if (posEl) posEl.textContent = '…';
  if (lemmaEl) lemmaEl.textContent = '';
  if (meaningEl) meaningEl.textContent = 'Recherche en contexte…';
  if (noteEl) noteEl.textContent = '';
  if (masteryEl) masteryEl.textContent = '';

  openModal('modal-vocab');

  const def = await resolveTokenDefinition({ surface, key, sentenceFr, turnGlossary });
  if (titleEl) titleEl.textContent = def.word || surface;
  if (posEl) posEl.textContent = def.pos || 'mot';
  if (lemmaEl) lemmaEl.textContent = def.lemma && def.lemma.toLowerCase() !== surface.toLowerCase() ? `Forme de base : ${def.lemma}` : '';
  if (meaningEl) meaningEl.textContent = def.meaning;
  if (noteEl) noteEl.textContent = def.note || '';

  if (state) {
    const rec = flagWord(state, def);
    if (masteryEl && rec) {
      masteryEl.textContent = rec.mastered
        ? '🌟 Mot maîtrisé (3/3) !'
        : `📌 Mot suivi (${rec.mastery}/3) — rencontre-le 3 fois sans le consulter pour le maîtriser.`;
    }
  }
}

// ==================== JOURNAL MODAL (NEWEST-FIRST + VOCAB + PROFILE) ====================
function openJournalModal() {
  if (!state) return;
  const histEl = document.getElementById('journal-history-list');
  const vocabEl = document.getElementById('journal-vocab-list');
  const profEl = document.getElementById('journal-profile-content');

  // 1. Newest-first Dialogue History (scrollTop = 0)
  if (histEl) {
    histEl.innerHTML = '';
    if (!state.dialogueLog.length) {
      histEl.innerHTML = '<p class="modal-intro">Aucune conversation enregistrée pour le moment.</p>';
    } else {
      state.dialogueLog.forEach((entry) => {
        const card = document.createElement('div');
        card.className = 'journal-entry';
        const head = document.createElement('div');
        head.className = 'journal-entry-head';
        head.innerHTML = `<span><strong>${escapeHtml(entry.speaker)}</strong> · ${entry.time}${entry.isEavesdrop ? ' · 👂 Écoute' : ''}</span>`;

        const replayBtn = document.createElement('button');
        replayBtn.className = 'btn-mini';
        replayBtn.textContent = '🔊';
        replayBtn.title = 'Réécouter cette réplique';
        replayBtn.addEventListener('click', () => {
          const npc = entry.npcId ? worldData.npcs[entry.npcId] : null;
          audio.speak({
            text: entry.text,
            voiceName: npc?.voiceName || 'fr-FR-Chirp3-HD-Charon',
            gender: npc?.gender || 'MALE'
          });
        });
        head.appendChild(replayBtn);

        const body = document.createElement('div');
        body.className = 'journal-entry-text';
        renderTappableFrench(body, entry.text, {
          state,
          turnGlossary: [],
          onWordTap: (info) => openVocabModal(info)
        });

        card.appendChild(head);
        card.appendChild(body);
        histEl.appendChild(card);
      });
    }
    const pane = histEl.closest('.modal-body');
    if (pane) pane.scrollTop = 0;
  }

  // 2. Tracked Vocabulary (0/3 mastery)
  if (vocabEl) {
    vocabEl.innerHTML = '';
    const words = Object.values(state.flaggedVocab || {});
    if (!words.length) {
      vocabEl.innerHTML = '<p class="modal-intro">Appuie sur n\'importe quel mot en français dans un dialogue pour l\'ajouter ici.</p>';
    } else {
      words.sort((a, b) => Number(a.mastered) - Number(b.mastered)).forEach((w) => {
        const row = document.createElement('div');
        row.className = 'vocab-list-row';
        row.innerHTML = `
          <div class="settings-row-between">
            <strong>${escapeHtml(w.word)} <span style="color:#948aa8;font-weight:400;">(${escapeHtml(w.pos)})</span></strong>
            <span class="hud-pill">${w.mastered ? '🌟 Maîtrisé' : `${w.mastery || 0}/3`}</span>
          </div>
          <div style="margin-top:4px;color:#fae0a2;font-size:0.9rem;">${escapeHtml(w.meaning)}</div>
        `;
        vocabEl.appendChild(row);
      });
    }
  }

  // 3. Live French Calibration Profile
  if (profEl) {
    const profile = computeFrenchProfile(state);
    const tierInfo = getTierInfo(state.linguisticXp);
    profEl.innerHTML = `
      <div class="report-hero">
        <div style="font-size:0.75rem;color:#ebc06c;font-weight:700;">ESTIMATION ACTUELLE (PROLOGUE)</div>
        <div class="report-level">${escapeHtml(profile.cefr)}</div>
        <p style="margin:6px 0 0;font-size:0.86rem;line-height:1.45;">${escapeHtml(profile.summaryFr)}</p>
      </div>
      <div class="report-stats-grid">
        <div class="stat-tile"><div class="stat-tile-val">Nv. ${tierInfo.tier} (${tierInfo.xp} XP)</div><div class="stat-tile-lbl">Palier adaptatif</div></div>
        <div class="stat-tile"><div class="stat-tile-val">🎧 ×${state.bestListenStreak || 0}</div><div class="stat-tile-lbl">Meilleure série audio</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${profile.audioPct}%</div><div class="stat-tile-lbl">Compréhension à l'oreille</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${profile.nuancePct}%</div><div class="stat-tile-lbl">Pragmatique sociale</div></div>
      </div>
    `;
  }

  openModal('modal-journal');
}

// ==================== BAG MODAL ====================
function openBagModal() {
  const list = document.getElementById('bag-items-list');
  if (!list || !state) return;
  list.innerHTML = '';
  state.day.inventory.forEach((item) => {
    const card = document.createElement('div');
    card.className = 'bag-card';
    card.innerHTML = `
      <div style="font-weight:700;color:#fae0a2;">${item.icon || '📦'} ${escapeHtml(item.name)}</div>
      <div style="font-size:0.84rem;color:#c7bfd4;margin-top:4px;">${escapeHtml(item.desc || '')}</div>
    `;
    list.appendChild(card);
  });
  openModal('modal-bag');
}

// ==================== SETTINGS & QUOTA & ERROR LOG ====================
function syncSettingsUi() {
  const gIn = document.getElementById('set-gemini-key');
  const tIn = document.getElementById('set-tts-key');
  const eng = document.getElementById('set-voice-engine');
  const rate = document.getElementById('set-speaking-rate');
  const rateVal = document.getElementById('set-rate-val');
  const bgm = document.getElementById('set-bgm-vol');
  const bgmVal = document.getElementById('set-bgm-val');
  const cap = document.getElementById('set-tts-cap-enabled');
  const pace = document.getElementById('set-pace');
  const phon = document.getElementById('set-player-phonetic');

  if (gIn) gIn.value = getGeminiKey();
  if (tIn) tIn.value = getCloudTtsKey();
  if (eng) eng.value = getVoiceEngine();
  if (rate) rate.value = getSpeakingRate().toFixed(2);
  if (rateVal) rateVal.textContent = `${getSpeakingRate().toFixed(2)}x`;
  if (bgm) bgm.value = Math.round(audio.bgmVolume * 100);
  if (bgmVal) bgmVal.textContent = `${Math.round(audio.bgmVolume * 100)}%`;
  if (cap) cap.checked = isCloudTtsCapEnabled();
  if (pace && state) pace.value = state.pace || 'normal';
  if (phon && state) phon.value = state.phoneticName || '';
  refreshQuotaUi();
}

function refreshQuotaUi() {
  const q = getCloudTtsQuota();
  const pct = Math.min(100, Math.round((q.chars / q.limit) * 100));
  const mEl = document.getElementById('quota-month');
  const lEl = document.getElementById('quota-label');
  const fEl = document.getElementById('quota-bar-fill');
  if (mEl) mEl.textContent = q.month;
  if (lEl) lEl.textContent = `${q.chars.toLocaleString('fr-FR')} / ${q.limit.toLocaleString('fr-FR')} car.`;
  if (fEl) fEl.style.width = `${pct}%`;
}

function refreshErrorLogUi() {
  const el = document.getElementById('error-log-list');
  if (!el) return;
  const list = getErrorLog();
  if (!list.length) {
    el.textContent = 'Aucune erreur enregistrée.';
    return;
  }
  el.textContent = list.map((e) => `[${e.ts}] (${e.source}) ${e.msg}`).join('\n');
}

// ==================== MODAL HELPERS ====================
function openModal(id) {
  document.getElementById(id)?.classList.remove('hidden');
}
function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
}

// ==================== EVENT BINDING (WITH SAFE KEYBOARD HANDLING!) ====================
function bindGlobalUi() {
  // Error banner
  document.getElementById('btn-error-dismiss')?.addEventListener('click', () => {
    document.getElementById('error-banner')?.classList.add('hidden');
  });
  document.getElementById('btn-error-open-log')?.addEventListener('click', () => {
    refreshErrorLogUi();
    openModal('modal-settings');
  });

  // Title screen
  document.getElementById('btn-start-game')?.addEventListener('click', () => enterGameWithCurrentSlot());
  document.getElementById('btn-new-profile-setup')?.addEventListener('click', () => openSetupModal());
  document.getElementById('btn-title-settings')?.addEventListener('click', () => {
    syncSettingsUi();
    refreshErrorLogUi();
    openModal('modal-settings');
  });

  // Setup confirmation
  document.getElementById('btn-setup-confirm')?.addEventListener('click', () => {
    const name = (document.getElementById('setup-name')?.value || '').trim();
    const phonetic = (document.getElementById('setup-phonetic')?.value || '').trim();
    const pace = document.getElementById('setup-pace')?.value || 'normal';
    if (!name) {
      showToast('Entre un prénom pour ton personnage !');
      return;
    }
    const fresh = createDefaultSave(selectedSlotId, name, phonetic, pace);
    createBookmark(fresh, "Réveil à l'appartement (Début du jour)", true);
    saveProfile(fresh);
    closeModal('modal-setup');
    renderProfileSlots();
    enterGameWithCurrentSlot();
  });

  // HUD buttons
  document.getElementById('btn-hud-map')?.addEventListener('click', () => {
    renderMapModal({ worldData, state, onTravel: (id, mins) => travelToLocation(id, mins) });
    openModal('modal-map');
  });

  const openChrono = () => {
    renderTimelineModal({
      worldData,
      state,
      onRewind: (bm) => {
        closeModal('modal-timeline');
        audio.playSfx('rewind');
        playRewindAnimation(bm.clockMinutes, bm.label, () => {
          rewindToBookmark(state, bm.id);
          refreshHud();
          renderCurrentScene();
          showToast(`⏪ Revenu à ${bm.timeLabel} — ton Carnet de mémoire est intact !`, 'memory');
        });
      }
    });
    openModal('modal-timeline');
  };
  document.getElementById('btn-hud-watch')?.addEventListener('click', openChrono);
  document.getElementById('btn-hud-timeline')?.addEventListener('click', openChrono);
  document.getElementById('btn-rewind-hint')?.addEventListener('click', openChrono);

  document.getElementById('btn-hud-bag')?.addEventListener('click', () => openBagModal());
  document.getElementById('btn-hud-journal')?.addEventListener('click', () => openJournalModal());
  document.getElementById('btn-hud-settings')?.addEventListener('click', () => {
    syncSettingsUi();
    refreshErrorLogUi();
    openModal('modal-settings');
  });

  // Wait buttons
  document.getElementById('btn-wait-15')?.addEventListener('click', () => waitMinutes(15));
  document.getElementById('btn-wait-30')?.addEventListener('click', () => waitMinutes(30));

  // Vocab modal speak button (with isolated word guard!)
  document.getElementById('btn-vocab-speak')?.addEventListener('click', () => {
    if (!currentVocabLookupTerm) return;
    audio.speak({
      text: currentVocabLookupTerm,
      voiceName: 'fr-FR-Chirp3-HD-Aoede',
      gender: 'FEMALE',
      isolatedWord: true
    });
  });

  // Generic modal close buttons & tabs
  document.querySelectorAll('.modal-close, [data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-close');
      if (target) closeModal(target);
    });
  });

  document.querySelectorAll('.modal-tabs').forEach((bar) => {
    bar.addEventListener('click', (e) => {
      const tabBtn = e.target.closest('.tab-btn');
      if (!tabBtn) return;
      const targetId = tabBtn.getAttribute('data-tab');
      const modal = bar.closest('.modal-panel');
      bar.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === tabBtn));
      modal?.querySelectorAll('.tab-pane').forEach((p) => {
        p.classList.toggle('hidden', p.id !== `tab-${targetId}`);
      });
    });
  });

  // Settings controls
  document.getElementById('btn-save-keys')?.addEventListener('click', () => {
    setGeminiKey(document.getElementById('set-gemini-key')?.value || '');
    setCloudTtsKey(document.getElementById('set-tts-key')?.value || '');
    showToast('💾 Clés API enregistrées pour les 3 profils !', 'good');
  });

  document.getElementById('btn-test-api')?.addEventListener('click', async () => {
    setGeminiKey(document.getElementById('set-gemini-key')?.value || '');
    setCloudTtsKey(document.getElementById('set-tts-key')?.value || '');
    const out = document.getElementById('api-diag-output');
    if (out) {
      out.classList.remove('hidden');
      out.textContent = '⏳ Diagnostics en cours…';
    }
    const report = await runApiDiagnostics(audio);
    if (out) out.textContent = report;
    refreshQuotaUi();
  });

  document.getElementById('set-voice-engine')?.addEventListener('change', (e) => {
    setVoiceEngine(e.target.value);
    showToast(`🗣️ Moteur vocal : ${e.target.value}`);
  });

  document.getElementById('set-speaking-rate')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    setSpeakingRate(val);
    const lbl = document.getElementById('set-rate-val');
    if (lbl) lbl.textContent = `${val.toFixed(2)}x`;
  });

  document.getElementById('set-bgm-vol')?.addEventListener('input', (e) => {
    const pct = parseInt(e.target.value, 10);
    audio.setBgmVolume(pct / 100);
    const lbl = document.getElementById('set-bgm-val');
    if (lbl) lbl.textContent = `${pct}%`;
  });

  document.getElementById('set-tts-cap-enabled')?.addEventListener('change', (e) => {
    setCloudTtsCapEnabled(e.target.checked);
  });

  document.getElementById('btn-reset-quota')?.addEventListener('click', () => {
    resetCloudTtsQuota();
    refreshQuotaUi();
    showToast('Compteur mensuel Cloud TTS remis à zéro.');
  });

  document.getElementById('set-pace')?.addEventListener('change', (e) => {
    if (!state) return;
    state.pace = e.target.value;
    saveProfile(state);
  });

  document.getElementById('set-player-phonetic')?.addEventListener('change', (e) => {
    if (!state) return;
    state.phoneticName = (e.target.value || '').trim();
    audio.setPlayerNamePronunciation(state.displayName, state.phoneticName);
    saveProfile(state);
    showToast('Prononciation TTS mise à jour.');
  });

  // JSON Save Export / Import (using hydrateSave!)
  document.getElementById('btn-export-save')?.addEventListener('click', () => {
    const target = state || loadProfile(selectedSlotId);
    const blob = new Blob([JSON.stringify(target, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `contretemps-${target.profileId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  const fileInput = document.getElementById('import-save-file');
  document.getElementById('btn-import-save')?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      state = hydrateSave(parsed, selectedSlotId);
      saveProfile(state);
      audio.setPlayerNamePronunciation(state.displayName, state.phoneticName);
      renderProfileSlots();
      refreshHud();
      renderCurrentScene();
      showToast('⬆️ Sauvegarde importée avec succès !', 'good');
    } catch (err) {
      recordError(`Import JSON: ${err.message}`, 'save');
      showToast('❌ Fichier JSON invalide.');
    } finally {
      fileInput.value = '';
    }
  });

  document.getElementById('btn-back-title')?.addEventListener('click', () => {
    closeModal('modal-settings');
    dialogue.close(false);
    audio.stopAmbient();
    document.getElementById('game-shell')?.classList.add('hidden');
    document.getElementById('title-screen')?.classList.remove('hidden');
    renderProfileSlots();
  });

  // Error log copy / clear
  document.getElementById('btn-copy-errors')?.addEventListener('click', async () => {
    const txt = document.getElementById('error-log-list')?.textContent || '';
    try {
      await navigator.clipboard.writeText(txt);
      showToast('📋 Journal d\'erreurs copié !');
    } catch (_) {
      showToast('Impossible de copier automatiquement.');
    }
  });
  document.getElementById('btn-clear-errors')?.addEventListener('click', () => {
    clearErrorLog();
    refreshErrorLogUi();
    document.getElementById('error-banner')?.classList.add('hidden');
    showToast('Journal d\'erreurs effacé.');
  });

  // CRITICAL SAFE KEYBOARD GUARD: never capture keys when an <input> or <textarea> is focused!
  window.addEventListener('keydown', (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'Escape') {
      // Close topmost open modal only (Vocab -> Sleep -> others)
      const order = ['modal-vocab', 'modal-sleep', 'modal-settings', 'modal-journal', 'modal-timeline', 'modal-map', 'modal-bag', 'modal-setup'];
      for (const id of order) {
        const el = document.getElementById(id);
        if (el && !el.classList.contains('hidden')) {
          closeModal(id);
          return;
        }
      }
    }
  });
}

boot().catch((err) => {
  recordError(err.message || String(err), 'boot');
});
