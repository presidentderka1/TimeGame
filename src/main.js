// Contretemps — Painted 2.5D Isometric Monpazier Main Controller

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
import { formatClock, getTimeBand, getTimeBandLabelFr } from './clock.js';
import { renderTappableFrench, resolveTokenDefinition, flagWord } from './vocab.js';
import { DialogueController } from './dialogue.js';
import { PaintedMonpazierEngine } from './painted_world.js';
import { renderMapModal } from './map.js';
import { renderTimelineModal, playRewindAnimation } from './timeline.js';

let worldData = null;
let scenesData = null;
let state = null;
let worldEngine = null;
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
    if (worldEngine) worldEngine.syncSchedules(false);
    audio.startAmbient(getTimeBand(state.day.clockMinutes));
  },
  onHudRefresh: () => refreshHud(),
  onToast: (msg, kind) => showToast(msg, kind)
});

audio.onPreloadProgress = (ready, total, isDevice) => {
  const el = document.getElementById('hud-preload-status');
  if (!el) return;
  if (isDevice) el.textContent = '🔊 Voix locale prête';
  else if (!total) el.textContent = '🔊 Audio prêt';
  else if (ready < total) el.textContent = `⏳ Voix ${ready}/${total}…`;
  else el.textContent = `🔊 Voix ${ready}/${total} prêtes`;
};
audio.onQuotaChanged = () => refreshQuotaUi();

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function showToast(message, kind = 'default') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${kind === 'good' ? 'toast-good' : kind === 'memory' ? 'toast-memory' : ''}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function isAnyModalOpen() {
  if (dialogue.active) return true;
  const modals = document.querySelectorAll('.modal-backdrop');
  for (const m of modals) {
    if (!m.classList.contains('hidden')) return true;
  }
  return false;
}

// ==================== BOOT ====================
async function boot() {
  if (Array.isArray(window.__TIMEGAME_EARLY_ERRORS__)) {
    window.__TIMEGAME_EARLY_ERRORS__.forEach((e) => recordError(e.msg, 'boot'));
    window.__TIMEGAME_EARLY_ERRORS__ = [];
  }
  window.addEventListener('error', (e) => recordError(e.message || 'Erreur JS', 'runtime'));
  window.addEventListener('unhandledrejection', (e) => {
    recordError((e.reason && e.reason.message) || String(e.reason || 'Promesse rejetée'), 'async');
  });

  const [wRes, sRes] = await Promise.all([
    fetch('./data/monpazier/world.json?v=4'),
    fetch('./data/monpazier/scenes.json?v=4')
  ]);
  if (!wRes.ok || !sRes.ok) {
    throw new Error('Impossible de charger les données de Monpazier.');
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
  listAllProfiles().forEach((p) => {
    const btn = document.createElement('button');
    btn.className = `profile-slot ${p.profileId === selectedSlotId ? 'selected' : ''}`;
    const statusStr = !p.initialized
      ? 'Emplacement vide'
      : `⏳ Monpazier (Jeudi) · ${formatClock(p.clockMinutes)} · ${p.linguisticXp} XP`;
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

function resolveNpcScene(npcId) {
  const npc = worldData?.npcs?.[npcId];
  const key = npc?.sceneKey;
  return key ? scenesData?.[key] || null : null;
}

function enterGameWithCurrentSlot() {
  audio.unlock();
  state = loadProfile(selectedSlotId);
  if (!state.initialized) {
    openSetupModal();
    return;
  }
  if (!state.bookmarks.length) {
    createBookmark(state, 'Arrivée Place des Cornières (Jeudi matin)', true);
  }
  audio.setPlayerNamePronunciation(state.displayName, state.phoneticName);

  document.getElementById('title-screen')?.classList.add('hidden');
  document.getElementById('game-shell')?.classList.remove('hidden');

  if (!worldEngine) {
    worldEngine = new PaintedMonpazierEngine({
      canvas: document.getElementById('world-canvas'),
      worldData,
      getState: () => state,
      isBlockedByUi: () => isAnyModalOpen(),
      onTalkNpc: (npc) => {
        const sc = resolveNpcScene(npc.id);
        if (sc) dialogue.startScene(sc);
      },
      onEavesdrop: (ev) => dialogue.startEavesdrop(ev),
      onHotspot: (hs) => handleHotspot(hs),
      onStrollerTap: (stObj) => { audio.playSfx('tap'); showToast(`🚶 Habitant : ${stObj.line}`); },
      onSceneChanged: (sc) => {
        refreshHud();
        const descEl = document.getElementById('objective-text');
        if (descEl) descEl.textContent = `${sc.name} — ${sc.subtitle}`;
        preloadPresentCastLines();
      },
      onProximityChanged: (prompt) => updateProximityButton(prompt)
    });
  }

  worldEngine.resize();
  const targetScene = worldData.scenes[state.day.sceneId] ? state.day.sceneId : worldData.startSceneId;
  worldEngine.enterScene(
    targetScene,
    state.day.heroX || worldData.startPos.x,
    state.day.heroY || worldData.startPos.y,
    true
  );
  worldEngine.start();

  audio.startAmbient(getTimeBand(state.day.clockMinutes));
  preloadPresentCastLines();
  syncSettingsUi();
  refreshHud();
}

function preloadPresentCastLines() {
  if (!worldData || !scenesData || !state || !worldEngine) return;
  const items = [];
  for (const { npc } of worldEngine.getPresentNpcs()) {
    const sc = resolveNpcScene(npc.id);
    const first = sc?.nodes?.[sc.startNode]?.text;
    if (first) {
      items.push({
        text: first.replace(/\{PLAYER\}/g, state.displayName || 'Voyageur'),
        voiceName: npc.voiceName,
        gender: npc.gender
      });
    }
  }
  audio.preloadLines(items);
}

function updateProximityButton(prompt) {
  const pill = document.getElementById('btn-proximity-interact');
  if (!pill) return;
  if (!prompt) {
    pill.classList.add('hidden');
  } else {
    pill.textContent = `[E] ${prompt.label}`;
    pill.classList.remove('hidden');
  }
}

function handleHotspot(hs) {
  audio.playSfx('tap');
  if (hs.action === 'sleep') {
    openGiteReportModal();
    return;
  }
  if (hs.advancesMinutes) {
    advanceClockMinutes(hs.advancesMinutes);
  }
  if (hs.description) {
    showToast(`${hs.icon} ${hs.description}`);
  }
}

function advanceClockMinutes(mins) {
  if (!state) return;
  state.day.clockMinutes = Math.min(22 * 60 + 30, state.day.clockMinutes + mins);
  saveProfile(state);
  audio.playSfx('tap');
  audio.startAmbient(getTimeBand(state.day.clockMinutes));
  if (worldEngine) worldEngine.syncSchedules(false);
  refreshHud();
  showToast(`⏳ ${formatClock(state.day.clockMinutes)} (${getTimeBandLabelFr(state.day.clockMinutes)}) — les habitants suivent leur jeudi à Monpazier !`);
}

function jumpTimeBand(targetMinutes, label) {
  if (!state) return;
  state.day.clockMinutes = targetMinutes;
  const sc = worldData.scenes[state.day.sceneId || 'place_cornieres'];
  createBookmark(state, `${label} · ${sc?.shortName || 'Monpazier'}`);
  saveProfile(state);
  audio.playSfx('tap');
  audio.startAmbient(getTimeBand(targetMinutes));
  if (worldEngine) worldEngine.syncSchedules(false);
  refreshHud();
  preloadPresentCastLines();
  showToast(`☀️ Horloge réglée sur ${formatClock(targetMinutes)} (${label})`, 'memory');
}

function refreshHud() {
  if (!state || !worldData) return;
  const tierInfo = getTierInfo(state.linguisticXp);
  const sc = worldData.scenes[state.day.sceneId || 'place_cornieres'] || worldData.scenes.place_cornieres;
  const clockEl = document.getElementById('hud-clock');
  const bandEl = document.getElementById('hud-clock-state');
  const streakEl = document.getElementById('hud-streak-pill');
  const tierEl = document.getElementById('hud-tier-pill');
  const locEl = document.getElementById('hud-location-name');

  if (clockEl) clockEl.textContent = formatClock(state.day.clockMinutes);
  if (bandEl) bandEl.textContent = `Jeudi · ${getTimeBandLabelFr(state.day.clockMinutes)}`;
  if (streakEl) streakEl.textContent = `🎧 ×${state.listenStreak || 0}`;
  if (tierEl) tierEl.textContent = `Nv. ${tierInfo.tier}`;
  if (locEl && sc) locEl.textContent = sc.shortName;
}

// ==================== GÎTE / CALIBRATION MODAL ====================
function openGiteReportModal() {
  const titleEl = document.getElementById('sleep-modal-title');
  const bodyEl = document.getElementById('sleep-modal-body');
  if (!titleEl || !bodyEl) return;
  const profile = computeFrenchProfile(state);

  titleEl.textContent = '🏠 Ton Gîte à Monpazier · Bilan du jeudi';
  bodyEl.innerHTML = `
    <div class="profile-report">
      <div class="report-hero">
        <div style="font-size:0.76rem;color:#ebc06c;font-weight:700;text-transform:uppercase;">Estimation actuelle du français</div>
        <div class="report-level">${escapeHtml(profile.cefr)}</div>
        <p style="margin:6px 0 0;font-size:0.88rem;line-height:1.45;">${escapeHtml(profile.summaryFr)}</p>
      </div>
      <div class="report-stats-grid">
        <div class="stat-tile"><div class="stat-tile-val">${profile.audioPct}%</div><div class="stat-tile-lbl">Réponses à l'oreille</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${profile.nuancePct}%</div><div class="stat-tile-lbl">Instinct de nuance</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${state.rewindCount || 0}</div><div class="stat-tile-lbl">Retours en arrière</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${state.memoryNotes.length}</div><div class="stat-tile-lbl">Notes de mémoire</div></div>
      </div>
      <p class="modal-intro">Ce prototype peint réunit Place des Cornières, le Parvis et l'Intérieur de l'Église Saint-Dominique, ainsi que la vraie carte à 8 entrées de Monpazier. Dis-moi comment ça rend sur ton écran avant qu'on écrive l'intrigue complète du Chapitre 1 !</p>
      <div class="modal-actions-end">
        <button class="btn-primary" id="btn-gite-close">Retourner explorer Monpazier</button>
      </div>
    </div>
  `;
  bodyEl.querySelector('#btn-gite-close')?.addEventListener('click', () => closeModal('modal-sleep'));
  openModal('modal-sleep');
}

// ==================== VOCAB POPOVER (z-index: 130) ====================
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

// ==================== JOURNAL MODAL ====================
function openJournalModal() {
  if (!state) return;
  const histEl = document.getElementById('journal-history-list');
  const vocabEl = document.getElementById('journal-vocab-list');
  const profEl = document.getElementById('journal-profile-content');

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
        replayBtn.addEventListener('click', () => {
          const npc = entry.npcId ? worldData.npcs[entry.npcId] : null;
          audio.speak({ text: entry.text, voiceName: npc?.voiceName || 'fr-FR-Chirp3-HD-Charon', gender: npc?.gender || 'MALE' });
        });
        head.appendChild(replayBtn);

        const body = document.createElement('div');
        body.className = 'journal-entry-text';
        renderTappableFrench(body, entry.text, { state, turnGlossary: [], onWordTap: (info) => openVocabModal(info) });
        card.appendChild(head);
        card.appendChild(body);
        histEl.appendChild(card);
      });
    }
    const pane = histEl.closest('.modal-body');
    if (pane) pane.scrollTop = 0;
  }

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

  if (profEl) {
    const profile = computeFrenchProfile(state);
    const tierInfo = getTierInfo(state.linguisticXp);
    profEl.innerHTML = `
      <div class="report-hero">
        <div style="font-size:0.75rem;color:#ebc06c;font-weight:700;">PROFIL DE FRANÇAIS</div>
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

// ==================== SETTINGS, QUOTA & ERROR LOG ====================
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
  el.textContent = list.length ? list.map((e) => `[${e.ts}] (${e.source}) ${e.msg}`).join('\n') : 'Aucune erreur enregistrée.';
}

function openModal(id) { document.getElementById(id)?.classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id)?.classList.add('hidden'); }

// ==================== GLOBAL UI BINDING ====================
function bindGlobalUi() {
  document.getElementById('btn-error-dismiss')?.addEventListener('click', () => document.getElementById('error-banner')?.classList.add('hidden'));
  document.getElementById('btn-error-open-log')?.addEventListener('click', () => { refreshErrorLogUi(); openModal('modal-settings'); });

  document.getElementById('btn-start-game')?.addEventListener('click', () => enterGameWithCurrentSlot());
  document.getElementById('btn-new-profile-setup')?.addEventListener('click', () => openSetupModal());
  document.getElementById('btn-title-settings')?.addEventListener('click', () => { syncSettingsUi(); refreshErrorLogUi(); openModal('modal-settings'); });

  document.getElementById('btn-setup-confirm')?.addEventListener('click', () => {
    const name = (document.getElementById('setup-name')?.value || '').trim();
    const phonetic = (document.getElementById('setup-phonetic')?.value || '').trim();
    const pace = document.getElementById('setup-pace')?.value || 'normal';
    if (!name) { showToast('Entre un prénom pour ton personnage !'); return; }
    const fresh = createDefaultSave(selectedSlotId, name, phonetic, pace);
    createBookmark(fresh, 'Arrivée Place des Cornières (Jeudi matin)', true);
    saveProfile(fresh);
    closeModal('modal-setup');
    renderProfileSlots();
    enterGameWithCurrentSlot();
  });

  document.getElementById('btn-proximity-interact')?.addEventListener('click', () => {
    if (worldEngine) worldEngine.triggerNearestPrompt();
  });

  // Canvas overlay controls: Zoom & Time-of-Day Test Bar
  document.getElementById('btn-zoom-in')?.addEventListener('click', () => worldEngine?.adjustZoom(0.16));
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => worldEngine?.adjustZoom(-0.16));
  document.getElementById('btn-wait-30')?.addEventListener('click', () => advanceClockMinutes(30));
  document.getElementById('btn-time-morning')?.addEventListener('click', () => jumpTimeBand(580, 'Matin au marché'));
  document.getElementById('btn-time-afternoon')?.addEventListener('click', () => jumpTimeBand(840, 'Après-midi en terrasse'));
  document.getElementById('btn-time-sunset')?.addEventListener('click', () => jumpTimeBand(1110, 'Heure dorée'));
  document.getElementById('btn-time-night')?.addEventListener('click', () => jumpTimeBand(1230, 'Soirée concert'));

  // HUD Modals
  document.getElementById('btn-hud-map')?.addEventListener('click', () => {
    renderMapModal({
      worldData,
      state,
      onJumpToScene: (sceneId) => {
        closeModal('modal-map');
        const z = worldData.zones.find((item) => item.sceneId === sceneId);
        if (worldEngine && z) {
          state.day.clockMinutes = Math.min(22 * 60 + 30, state.day.clockMinutes + 2);
          worldEngine.enterScene(sceneId, z.x, z.y, true);
          saveProfile(state);
          refreshHud();
        }
      }
    });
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
          if (worldEngine) {
            const sid = worldData.scenes[state.day.sceneId] ? state.day.sceneId : worldData.startSceneId;
            worldEngine.enterScene(sid, state.day.heroX || worldData.startPos.x, state.day.heroY || worldData.startPos.y, true);
          }
          audio.startAmbient(getTimeBand(state.day.clockMinutes));
          refreshHud();
          showToast(`⏪ Revenu à ${bm.timeLabel} — toute la place est revenue en arrière !`, 'memory');
        });
      }
    });
    openModal('modal-timeline');
  };
  document.getElementById('btn-hud-watch')?.addEventListener('click', openChrono);
  document.getElementById('btn-hud-timeline')?.addEventListener('click', openChrono);
  document.getElementById('btn-hud-bag')?.addEventListener('click', () => openBagModal());
  document.getElementById('btn-hud-journal')?.addEventListener('click', () => openJournalModal());
  document.getElementById('btn-hud-settings')?.addEventListener('click', () => { syncSettingsUi(); refreshErrorLogUi(); openModal('modal-settings'); });

  document.getElementById('btn-vocab-speak')?.addEventListener('click', () => {
    if (!currentVocabLookupTerm) return;
    audio.speak({ text: currentVocabLookupTerm, voiceName: 'fr-FR-Chirp3-HD-Aoede', gender: 'FEMALE', isolatedWord: true });
  });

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
      modal?.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${targetId}`));
    });
  });

  // Settings
  document.getElementById('btn-save-keys')?.addEventListener('click', () => {
    setGeminiKey(document.getElementById('set-gemini-key')?.value || '');
    setCloudTtsKey(document.getElementById('set-tts-key')?.value || '');
    showToast('💾 Clés API enregistrées pour les 3 profils !', 'good');
  });

  document.getElementById('btn-test-api')?.addEventListener('click', async () => {
    setGeminiKey(document.getElementById('set-gemini-key')?.value || '');
    setCloudTtsKey(document.getElementById('set-tts-key')?.value || '');
    const out = document.getElementById('api-diag-output');
    if (out) { out.classList.remove('hidden'); out.textContent = '⏳ Diagnostics en cours…'; }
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
  document.getElementById('set-tts-cap-enabled')?.addEventListener('change', (e) => setCloudTtsCapEnabled(e.target.checked));
  document.getElementById('btn-reset-quota')?.addEventListener('click', () => { resetCloudTtsQuota(); refreshQuotaUi(); showToast('Compteur Cloud TTS remis à zéro.'); });
  document.getElementById('set-pace')?.addEventListener('change', (e) => { if (!state) return; state.pace = e.target.value; saveProfile(state); });
  document.getElementById('set-player-phonetic')?.addEventListener('change', (e) => {
    if (!state) return;
    state.phoneticName = (e.target.value || '').trim();
    audio.setPlayerNamePronunciation(state.displayName, state.phoneticName);
    saveProfile(state);
    showToast('Prononciation TTS mise à jour.');
  });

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
      state = hydrateSave(JSON.parse(await file.text()), selectedSlotId);
      saveProfile(state);
      audio.setPlayerNamePronunciation(state.displayName, state.phoneticName);
      if (worldEngine) {
        worldEngine.enterScene(state.day.sceneId || worldData.startSceneId, state.day.heroX || worldData.startPos.x, state.day.heroY || worldData.startPos.y, true);
      }
      renderProfileSlots();
      refreshHud();
      showToast('⬆️ Sauvegarde importée !', 'good');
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
    worldEngine?.stop();
    audio.stopAmbient();
    document.getElementById('game-shell')?.classList.add('hidden');
    document.getElementById('title-screen')?.classList.remove('hidden');
    renderProfileSlots();
  });

  document.getElementById('btn-copy-errors')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(document.getElementById('error-log-list')?.textContent || '');
      showToast('📋 Journal d\'erreurs copié !');
    } catch (_) { showToast('Impossible de copier automatiquement.'); }
  });
  document.getElementById('btn-clear-errors')?.addEventListener('click', () => {
    clearErrorLog();
    refreshErrorLogUi();
    document.getElementById('error-banner')?.classList.add('hidden');
    showToast('Journal d\'erreurs effacé.');
  });

  // Safe Escape handler (never captures while typing!)
  window.addEventListener('keydown', (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'Escape') {
      const order = ['modal-vocab', 'modal-sleep', 'modal-settings', 'modal-journal', 'modal-timeline', 'modal-map', 'modal-bag', 'modal-setup'];
      for (const id of order) {
        const el = document.getElementById(id);
        if (el && !el.classList.contains('hidden')) { closeModal(id); return; }
      }
      if (dialogue.active) dialogue.close(false);
    }
  });
}

boot().catch((err) => recordError(err.message || String(err), 'boot'));
