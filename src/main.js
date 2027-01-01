// Contretemps — Unified Multi-Act Controller (Prologue -> Watch Reveal -> Airplane Cutscene -> Monpazier)

import {
  getActiveProfileId,
  setActiveProfileId,
  loadProfile,
  saveProfile,
  flushSaveNow,
  createDefaultSave,
  hydrateSave,
  listAllProfiles,
  createBookmark,
  rewindToBookmark,
  previewJumpForward,
  jumpForwardToBookmark,
  reconcileLeads,
  addItem,
  removeItem,
  hasItem,
  addMemoryNote,
  upsertLead,
  transitionPrologueToMonpazier,
  lockChapter1AndSleep,
  resetToPrologue,
  hasMemory,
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
import { formatClock, getTimeBand, getTimeBandLabelFr, deriveWorldPhase } from './clock.js';
import { renderTappableFrench, resolveTokenDefinition, flagWord } from './vocab.js';
import { DialogueController } from './dialogue.js';
import { PaintedMonpazierEngine, getNpcScheduleInWorld } from './painted_world.js';
import { renderMapModal } from './map.js';
import { renderTimelineModal, renderLeadsBoardInto, playRewindAnimation } from './timeline.js';
import { applyUiLanguage, t } from './i18n.js';
import { CutscenePlayer, PROLOGUE_CUTSCENES, getChapter1Cutscene } from './cutscenes.js';
import { localizeText, applyRomanceToWorldData } from './localize.js';
import { applyRailEffect, getNpcDelay, railDueAt, recordAction, syncKnown } from './history.js';

// Add ?debug=1 to the URL for the time-preview buttons and the window.__contretemps test hook
const DEBUG = new URLSearchParams(window.location.search).has('debug');

let datasets = {
  prologue: { world: null, scenes: null },
  monpazier: { world: null, scenes: null }
};
let worldData = null;
let scenesData = null;
let state = null;
let worldEngine = null;
let selectedSlotId = getActiveProfileId();
let currentVocabLookupTerm = '';

const audio = new AudioManager();
const cutscenes = new CutscenePlayer({ audio });

const dialogue = new DialogueController({
  audio,
  getState: () => state,
  getWorldData: () => worldData,
  onWordTap: (info) => openVocabModal(info),
  onOpenJournal: () => openJournalModal(),
  onSceneFinished: () => {
    refreshHud();
    if (worldEngine) worldEngine.syncSchedules(false);
    audio.startAmbient(state.act === 'prologue' ? 'prologue' : getTimeBand(state.day.clockMinutes));
  },
  onCutsceneRequested: (cutId, afterNudge) => handleCutsceneTrigger(cutId, afterNudge),
  onWatchNudge: (nudge) => showWatchNudge(nudge),
  onWorldTimeChanged: () => evaluateWorldEvents({ silent: false }),
  onLaunchConcert: () => launchConcertExperience(),
  onTeleportRequested: (tp) => {
    if (worldEngine && tp?.sceneId) {
      worldEngine.enterScene(tp.sceneId, tp.x, tp.y, true);
    }
  },
  onHudRefresh: () => refreshHud(),
  onToast: (msg, kind) => showToast(msg, kind)
});

audio.onPreloadProgress = (ready, total, isDevice) => {
  const el = document.getElementById('hud-preload-status');
  if (!el) return;
  const lang = state?.uiLang === 'en' ? 'en' : 'fr';
  if (isDevice) el.textContent = t(lang, 'deviceReady');
  else if (!total) el.textContent = t(lang, 'audioReady');
  else if (ready < total) el.textContent = lang === 'en' ? `⏳ Voices ${ready}/${total}…` : `⏳ Voix ${ready}/${total}…`;
  else el.textContent = lang === 'en' ? `🔊 Voices ${ready}/${total} ready` : `🔊 Voix ${ready}/${total} prêtes`;
};
audio.onQuotaChanged = () => refreshQuotaUi();

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}


function showWatchNudge(nudge) {
  if (!nudge) return;
  const card = document.getElementById('watch-nudge-card');
  const txt = document.getElementById('watch-nudge-text');
  if (!card || !txt) return;
  const msg = typeof nudge === 'string' ? nudge : (nudge.text || '');
  txt.textContent = msg;
  card.classList.remove('hidden');
  audio.playSfx('memory');
}

function hideWatchNudge() {
  document.getElementById('watch-nudge-card')?.classList.add('hidden');
}

let lastPopupShownAt = 0;

function dismissAllToasts({ force = false } = {}) {
  if (!force && (performance.now() - lastPopupShownAt) < 360) return;
  const container = document.getElementById('toast-container');
  if (container && container.childElementCount > 0) {
    container.innerHTML = '';
  }
}

function showToast(message, kind = 'default', { replace = false, title = '', bodyLines = null } = {}) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  if (replace) container.innerHTML = '';

  const el = document.createElement('div');
  el.className = `toast ${kind === 'good' ? 'toast-good' : kind === 'memory' ? 'toast-memory' : ''}`;
  el.setAttribute('role', 'status');

  const isEn = state?.uiLang === 'en';
  const hintText = isEn ? 'Close (✕) or walk to continue' : 'Fermer (✕) ou marche pour continuer';

  if (Array.isArray(bodyLines) && bodyLines.length) {
    const safeTitle = title ? `<div class="toast-title">${escapeHtml(title)}</div>` : '';
    const safeLines = bodyLines.map((l) => `<div class="toast-line">${escapeHtml(l)}</div>`).join('');
    el.innerHTML = `
      <div class="toast-content">
        ${safeTitle}
        ${safeLines}
        <div class="toast-hint">${hintText}</div>
      </div>
      <button class="toast-close-btn" type="button" aria-label="Fermer">✕</button>
    `;
  } else {
    el.innerHTML = `
      <div class="toast-content">
        <div class="toast-line">${escapeHtml(message)}</div>
        <div class="toast-hint">${hintText}</div>
      </div>
      <button class="toast-close-btn" type="button" aria-label="Fermer">✕</button>
    `;
  }

  el.querySelector('.toast-close-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    el.remove();
  });

  while (container.childElementCount >= 3) {
    container.firstElementChild?.remove();
  }
  container.appendChild(el);
  lastPopupShownAt = performance.now();
}

function isAnyModalOpen() {
  if (dialogue.active || cutscenes.active) return true;
  const rfx = document.getElementById('rewind-fx');
  if (rfx && !rfx.classList.contains('hidden')) return true;
  const modals = document.querySelectorAll('.modal-backdrop');
  for (const m of modals) {
    if (!m.classList.contains('hidden')) return true;
  }
  return false;
}

function getTimeBandLabelEn(minutes) {
  const b = getTimeBand(minutes);
  if (b === 'morning') return 'Morning';
  if (b === 'afternoon') return 'Afternoon';
  if (b === 'sunset') return 'Evening';
  return 'Night';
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

  const [pwRes, psRes, mwRes, msRes] = await Promise.all([
    fetch('./data/prologue/world.json?v=18'),
    fetch('./data/prologue/scenes.json?v=18'),
    fetch('./data/monpazier/world.json?v=18'),
    fetch('./data/monpazier/scenes.json?v=18')
  ]);
  if (!pwRes.ok || !psRes.ok || !mwRes.ok || !msRes.ok) {
    throw new Error('Could not load Prologue or Monpazier world data.');
  }
  datasets.prologue.world = await pwRes.json();
  datasets.prologue.scenes = await psRes.json();
  datasets.monpazier.world = await mwRes.json();
  datasets.monpazier.scenes = await msRes.json();

  bindGlobalUi();
  renderProfileSlots();
  syncSettingsUi();
  refreshErrorLogUi();
}

function activateActData(act) {
  const pack = act === 'monpazier' ? datasets.monpazier : datasets.prologue;
  worldData = pack.world;
  scenesData = pack.scenes;
  if (act === 'monpazier' && state) {
    applyRomanceToWorldData(worldData, state);
    reconcileLeads(state);
  }
}

// ==================== TITLE SCREEN & PROFILES ====================
function renderProfileSlots() {
  const list = document.getElementById('profile-slots-list');
  if (!list) return;
  list.innerHTML = '';
  listAllProfiles().forEach((p) => {
    const btn = document.createElement('button');
    btn.className = `profile-slot ${p.profileId === selectedSlotId ? 'selected' : ''}`;
    const actLbl = p.act === 'monpazier' ? 'Monpazier (Jeudi)' : 'Prologue · Home';
    const statusStr = !p.initialized
      ? 'Empty Slot'
      : `⏳ ${actLbl} · ${formatClock(p.clockMinutes)} · ${p.linguisticXp} XP`;
    btn.innerHTML = `
      <div>
        <div class="profile-slot-name">Profile ${p.slotNumber} — ${p.initialized ? escapeHtml(p.displayName) : 'New Traveler'}</div>
        <div class="profile-slot-meta">${statusStr}${p.phoneticName ? ` · FR TTS: “${escapeHtml(p.phoneticName)}”` : ''}</div>
      </div>
      <span class="hud-pill">${p.profileId === selectedSlotId ? 'Selected' : 'Select'}</span>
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
  const genIn = document.getElementById('setup-gender');
  const romIn = document.getElementById('setup-romance');
  const outIn = document.getElementById('setup-outfit');
  if (nameIn) nameIn.value = existing.initialized ? existing.displayName : '';
  if (phonIn) phonIn.value = existing.phoneticName || '';
  if (paceIn) paceIn.value = existing.pace || 'normal';
  if (genIn) genIn.value = existing.playerGender || 'male';
  if (romIn) romIn.value = existing.romancePreference || 'women';
  if (outIn) outIn.value = existing.heroOutfit || 'travel';
  openModal('modal-setup');
  nameIn?.focus();
}

function resolveNpcScene(npcId) {
  const npc = worldData?.npcs?.[npcId];
  if (!npc) return null;
  const clock = state?.day?.clockMinutes ?? 580;
  const mins = clock - getNpcDelay(state?.day, npcId, clock); // someone running late is still doing the previous thing

  if (Array.isArray(npc.scenesByFlag)) {
    for (const rule of npc.scenesByFlag) {
      if (rule.requiresFlag && !state?.day?.dayFlags?.[rule.requiresFlag]) continue;
      if (rule.requiresNotFlag && state?.day?.dayFlags?.[rule.requiresNotFlag]) continue;
      if (rule.inScene && (state?.day?.sceneId || '') !== rule.inScene) continue;
      if (rule.requiresCompletedScene && !state?.day?.completedScenes?.[rule.requiresCompletedScene]) continue;
      if (rule.requiresNotCompletedScene && state?.day?.completedScenes?.[rule.requiresNotCompletedScene]) continue;
      if (rule.requiresItem && !hasItem(state, rule.requiresItem)) continue;
      if (rule.requiresNotItem && hasItem(state, rule.requiresNotItem)) continue;
      if (rule.requiresMemory && !hasMemory(state, rule.requiresMemory)) continue;
      if (rule.requiresNotMemory && hasMemory(state, rule.requiresNotMemory)) continue;
      if (typeof rule.afterMinutes === 'number' && mins < rule.afterMinutes) continue;
      if (typeof rule.beforeMinutes === 'number' && mins >= rule.beforeMinutes) continue;
      if (scenesData?.[rule.sceneId]) return scenesData[rule.sceneId];
    }
  }
  const key = npc.sceneKey;
  return key ? scenesData?.[key] || null : null;
}

function isNpcInOptionalSmallTalkMode(npc) {
  if (!npc || state?.act !== 'monpazier') return false;
  const sc = resolveNpcScene(npc.id);
  if (!sc) return true;
  if (sc.id === 'talia_afternoon_photo_quest' && !state?.day?.dayFlags?.talia_vouches) return false;
  if (sc.id === 'nadia_fromagerie' && !state?.day?.dayFlags?.bought_cabecou) return false;
  if (sc.id === 'elodie_soiree_too_fast' && !state?.day?.dayFlags?.courtyard_mingled) return false;
  return Boolean(state?.day?.completedScenes?.[sc.id]);
}

function enterGameWithCurrentSlot() {
  audio.unlock();
  state = loadProfile(selectedSlotId);
  if (!state.initialized) {
    openSetupModal();
    return;
  }

  activateActData(state.act);
  if (!state.bookmarks.length) {
    createBookmark(
      state,
      state.act === 'prologue' ? 'Morning at Home · Packing for France' : 'Arrivée Place des Cornières (Jeudi matin)',
      true
    );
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
      isNpcOptionalChat: (npc) => isNpcInOptionalSmallTalkMode(npc),
      onTalkNpc: (npc) => {
        if (isNpcInOptionalSmallTalkMode(npc)) {
          const slot = getNpcScheduleInWorld(npc, state?.day?.clockMinutes ?? 580, state);
          dialogue.startOptionalSmallTalk(npc, slot?.activity || '', formatClock(state?.day?.clockMinutes ?? 580));
          return;
        }
        const sc = resolveNpcScene(npc.id);
        if (sc) dialogue.startScene(sc);
      },
      onEavesdrop: (ev) => dialogue.startEavesdrop(ev),
      onHotspot: (hs) => handleHotspot(hs),
      onStrollerTap: (stObj) => {
        audio.playSfx('tap');
        const prefix = state.uiLang === 'en' ? '🚶 Local:' : '🚶 Habitant :';
        showToast(`${prefix} ${stObj.line}`);
      },
      onLockedToast: (msg) => {
        audio.playSfx('bad');
        showToast(`🔒 ${msg}`);
      },
      onPortalBookmark: (label) => {
        createBookmark(state, label);
      },
      onWorldTimeChanged: () => {
        evaluateWorldEvents({ silent: false });
      },
      onLiveClockTick: () => {
        evaluateWorldEvents({ silent: false });
        refreshHud();
      },
      onPlayerAction: () => {
        dismissAllToasts();
      },
      onHeroFootstep: (isInterior) => {
        audio.playFootstep(isInterior);
      },
      onSceneChanged: (sc) => {
        refreshHud();
        preloadPresentCastLines();
        // Trigger Cutscene #5 (Courtyard Arrival) the first time you step into the fairy-lit courtyard!
        if (state?.act === 'monpazier' && sc?.id === 'soiree_maison' && !state.day.dayFlags?.saw_courtyard_arrival) {
          if (state.day.clockMinutes < 1275) state.day.clockMinutes = 1275;
          state.day.dayFlags.saw_courtyard_arrival = true;
          worldEngine?.syncSchedules(true);
          createBookmark(state, '21:15 · Arrivée dans la cour privée', true);
          saveProfile(state);
          handleCutsceneTrigger('courtyard_arrival');
        }
      },
      onProximityChanged: (prompt) => updateProximityButton(prompt)
    });
    worldEngine.resize();
    worldEngine.enterScene(
      state.day.sceneId || worldData.startSceneId,
      state.day.heroX || worldData.startPos.x,
      state.day.heroY || worldData.startPos.y,
      true
    );
    worldEngine.start();
  } else {
    worldEngine.resize();
    worldEngine.loadWorld(
      worldData,
      state.day.sceneId || worldData.startSceneId,
      state.day.heroX || worldData.startPos.x,
      state.day.heroY || worldData.startPos.y
    );
    worldEngine.start();
  }

  applyUiLanguage(state.uiLang, false);
  evaluateWorldEvents({ silent: true });
  audio.startAmbient(state.act === 'prologue' ? 'prologue' : getTimeBand(state.day.clockMinutes));
  preloadPresentCastLines();
  syncSettingsUi();
  refreshHud();

  // Seamless recovery if loading an earlier save where the 12:10 PM snag fired before the Watch unlocked
  if (state.act === 'prologue' && state.day.dayFlags.hit_noon_snag && !state.watchUnlocked) {
    setTimeout(() => handleCutsceneTrigger('rewind_watch_reveal'), 380);
  }
}

function preloadPresentCastLines() {
  if (!worldData || !scenesData || !state || !worldEngine) return;
  const items = [];
  for (const { npc } of worldEngine.getPresentNpcs()) {
    const sc = resolveNpcScene(npc.id);
    const firstNode = sc?.nodes?.[sc.startNode];
    if (firstNode?.text) {
      items.push({
        text: localizeText(firstNode.text, state, { speakerNpcId: npc.id }),
        voiceName: npc.voiceName,
        gender: npc.gender,
        lang: firstNode.lang || npc.lang || 'fr-FR'
      });
    }
  }
  audio.preloadLines(items);
}

// ==================== PROLOGUE BREADCRUMBS & WATCH VISIBILITY ====================
function computeBreadcrumbText() {
  if (!state || !worldData) return '';
  if (state.act === 'prologue') {
    const f = state.day.dayFlags || {};
    const sid = state.day.sceneId;
    if (!f.met_hannah) {
      return 'Step 1 · Talk to your sister Hannah by the dining table (click her or walk up with WASD + E).';
    }
    if (!f.met_sylvie) {
      return 'Step 2 · Talk to Aunt Sylvie by the bookshelf — she’s insisting on French-only practice today! (Tap 👁️ to peek or tap words for definitions.)';
    }
    if (sid === 'home' && !f.prologue_resolved) {
      return 'Step 3 · Head out the front door on the right to meet Camille at The Corner Roast coffee shop.';
    }
    if (sid === 'cafe' && !f.hit_noon_snag && !f.prologue_resolved) {
      if (hasMemory(state, 'code_bastide_1284') && state.day.clockMinutes < 720) {
        return 'Step 5 · You’re back before 12:00 PM with code BASTIDE-1284! Talk to Camille by the window to save the room.';
      }
      return 'Step 4 · Grab a coffee from Sam, listen in (👂), and talk to Camille by the sunny window.';
    }
    if (f.hit_noon_snag && !f.prologue_resolved) {
      return '⏪ Your Watch is unlocked! Click ⏳ Timeline in the top bar and rewind to the Coffee Shop before 12:00 PM.';
    }
    if (f.prologue_resolved && sid === 'cafe') {
      return 'Room saved! Head back out the door to walk Home for the evening.';
    }
    if (f.prologue_resolved && !f.hannah_said_goodnight) {
      return 'Evening at Home · Say goodnight to Hannah, or head over to 🌙 Get Some Sleep when you’re ready for tomorrow’s flight.';
    }
    return 'All packed for France · Walk to 🌙 Get Some Sleep near the living room rug to turn in for the night.';
  }

  // Monpazier act: live phase-aware whisper
  const sc = worldData.scenes[state.day.sceneId || 'place_cornieres'];
  const ph = deriveWorldPhase(state.day.clockMinutes, state.day.dayFlags, state.day.triggeredEvents);
  if (state.day.dayFlags?.ch1_evening_complete) {
    return '🌙 Fin de soirée à Monpazier — Rentre à ton gîte (Rue de la Justice) pour dormir et clôturer le Chapitre 1.';
  }
  if (state.day.dayFlags?.invited_to_soiree && state.day.sceneId !== 'soiree_maison') {
    return '✨ Invité à la soirée privée ! Passe par la Rue de la Justice jusqu\'à la porte en bois au fond de la rue.';
  }
  if (ph.concertStatus === 'concert_live' && !state.day.dayFlags?.concert_attended) {
    return '🎻 19h30 — Le concert acoustique est EN COURS à l\'Église Saint-Dominique ! Entre dans la nef pour y assister.';
  }
  if (ph.concertStatus === 'pre_concert_imminent') {
    return '🔔 19h15 — Les portes de l\'Église Saint-Dominique sont ouvertes pour le concert de 19h30 !';
  }
  if (ph.concertStatus === 'post_concert' && !state.day.dayFlags?.invited_to_soiree) {
    return '🌙 Après-concert — Retrouve Élodie et les habitants sous les lanternes de Place des Cornières & du Café.';
  }
  return sc ? `${sc.name} — ${sc.subtitle}` : 'Monpazier · Marché du jeudi';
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

// ==================== CUTSCENE TRIGGERS & ACT TRANSITION ====================
function ensurePreNoonCafeBookmark() {
  if (!state) return null;
  let target = (state.bookmarks || []).find((b) => b.locationId === 'cafe' && b.clockMinutes < 720);
  if (!target) {
    // Guarantee a valid pre-noon Coffee Shop bookmark so the guided first rewind can NEVER dead-end!
    const snap = JSON.parse(JSON.stringify(state.day));
    snap.clockMinutes = 10 * 60 + 15; // 10:15 AM
    snap.sceneId = 'cafe';
    snap.locationId = 'cafe';
    snap.heroX = 540;
    snap.heroY = 565;
    delete snap.dayFlags.hit_noon_snag;
    delete snap.dayFlags.prologue_resolved;
    delete snap.completedScenes.camille_first_meet;
    target = {
      id: `bm_guided_${Date.now()}`,
      clockMinutes: snap.clockMinutes,
      timeLabel: formatClock(snap.clockMinutes),
      locationId: 'cafe',
      label: 'Coffee Shop · Meeting Camille',
      snapshot: snap
    };
    state.bookmarks.push(target);
    state.bookmarks.sort((a, b) => a.clockMinutes - b.clockMinutes);
    saveProfile(state);
  }
  return target;
}

function openChronoModal({ guidedTargetId = null, initialTab = 'timeline-bookmarks' } = {}) {
  if (!state?.watchUnlocked) return;
  hideWatchNudge();
  const modal = document.getElementById('modal-timeline');
  const activeTab = guidedTargetId ? 'timeline-bookmarks' : initialTab;
  modal?.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tab') === activeTab));
  modal?.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${activeTab}`));

  renderTimelineModal({
    worldData,
    state,
    guidedRewindTargetId: guidedTargetId,
    onJumpForward: (bm) => {
      closeModal('modal-timeline');
      const fromMins = state.day.clockMinutes;
      const plan = previewJumpForward(state, bm.id, worldData);
      if (!plan) return;
      audio.playTimeRewindTransitionSfx();
      playRewindAnimation(fromMins, plan.destMinutes, plan.destLabel, () => {
        const res = jumpForwardToBookmark(state, bm.id, worldData);
        if (!res) return;
        evaluateWorldEvents({ silent: true });
        if (worldEngine) {
          const sid = worldData.scenes[res.sceneId] ? res.sceneId : worldData.startSceneId;
          worldEngine.enterScene(sid, res.heroX ?? worldData.startPos.x, res.heroY ?? worldData.startPos.y, true);
          worldEngine.syncSchedules(true);
        }
        audio.startAmbient(state.act === 'prologue' ? 'prologue' : getTimeBand(state.day.clockMinutes));
        refreshHud();
        if (res.snappedTrigger) {
          showToast(`🦋 Saut arrêté juste avant « ${res.snappedTrigger.label} » pour ne pas rater le déclencheur !`, 'memory');
        } else {
          const destScName = worldData.scenes?.[res.sceneId]?.shortName || 'Monpazier';
          showToast(`⏩ Retour à ${bm.timeLabel} (${destScName}) — tes changements sont bien appliqués !`, 'good');
        }
      }, state.uiLang);
    },
    onRewind: (bm) => {
      closeModal('modal-timeline');
      const fromMins = state.day.clockMinutes;
      audio.playTimeRewindTransitionSfx();
      playRewindAnimation(fromMins, bm.clockMinutes, bm.label, () => {
        rewindToBookmark(state, bm.id, worldData);
        evaluateWorldEvents({ silent: true });
        if (worldEngine) {
          const sid = worldData.scenes[state.day.sceneId] ? state.day.sceneId : worldData.startSceneId;
          worldEngine.enterScene(sid, state.day.heroX || worldData.startPos.x, state.day.heroY || worldData.startPos.y, true);
        }
        audio.startAmbient(state.act === 'prologue' ? 'prologue' : getTimeBand(state.day.clockMinutes));
        refreshHud();
        showToast(
          state.uiLang === 'en'
            ? `⏪ Back to ${bm.timeLabel} — you still remember BASTIDE-1284! Talk to Camille now.`
            : `⏪ Revenu à ${bm.timeLabel} — toute la place est revenue en arrière !`,
          'memory'
        );
      }, state.uiLang);
    }
  });
  openModal('modal-timeline');
}


// ==================== CENTRALIZED CLOCKWORK EVENT & CONCERT RUNNER ====================
function evaluateWorldEvents({ silent = false } = {}) {
  if (!state || !worldData || state.act !== 'monpazier') return;
  const events = worldData.worldEvents || [];
  if (!events.length) return;
  if (!Array.isArray(state.day.triggeredEvents)) state.day.triggeredEvents = [];

  recordAction(state.day); // whatever the player just did happened before these clock events
  const curMin = Number(state.day.clockMinutes) || 580;
  let firedAny = false;
  let playBell = false;
  let lastToast = '';

  // Threshold sweep (currentMinutes >= triggerMinutes) so room transitions, dialogue jumps, or time skips NEVER skip events!
  for (const ev of events) {
    if (curMin < railDueAt(state.day, ev)) continue;
    if (state.day.triggeredEvents.includes(ev.id)) continue;

    // Optional gate check with clear debug logging (mandatory clockwork events have no requiresFlag so they NEVER deadlock!)
    if (ev.requiresFlag && !state.day.dayFlags?.[ev.requiresFlag]) {
      console.debug(`[WorldEvents] Event '${ev.id}' waiting on missing flag '${ev.requiresFlag}' at ${formatClock(curMin)}`);
      continue;
    }

    state.day.triggeredEvents.push(ev.id);
    firedAny = true;

    // Silent background clockwork rail effects (never show early failure pop-ups!)
    if (applyRailEffect(state.day, ev)) syncKnown(state.day);

    if (ev.bell) playBell = true;
    if (ev.toast) lastToast = ev.toast;
    if (ev.bookmarkLabel && !silent) {
      createBookmark(state, ev.bookmarkLabel, false);
    }
    console.debug(`[WorldEvents] Triggered '${ev.id}' at ${formatClock(curMin)} (threshold ${ev.triggerMinutes})`);
  }

  if (firedAny) {
    saveProfile(state);
    if (!silent) {
      if (playBell) audio.playChurchBellSfx();
      if (lastToast) showToast(lastToast, 'memory');
    }
  }
}

function launchConcertExperience() {
  if (!state || !scenesData?.concert_saint_dominique) return;
  if (state.day.clockMinutes < 1170) {
    state.day.clockMinutes = 1170;
    saveProfile(state);
  }
  evaluateWorldEvents({ silent: true });
  audio.startAmbient('concert');
  dialogue.startScene(scenesData.concert_saint_dominique);
}

function handleCutsceneTrigger(cutId, afterNudge = null) {
  if (cutId === 'rewind_watch_reveal') {
    cutscenes.play({
      panels: PROLOGUE_CUTSCENES.rewind_watch_reveal,
      onDone: () => {
        state.watchUnlocked = true;
        const guidedBm = ensurePreNoonCafeBookmark();
        saveProfile(state);
        audio.playSfx('memory');
        refreshHud();
        openChronoModal({ guidedTargetId: guidedBm?.id || null });
      }
    });
  } else if (cutId === 'airplane_to_france') {
    cutscenes.play({
      panels: PROLOGUE_CUTSCENES.airplane_to_france,
      onDone: () => completeFlightAndEnterMonpazier()
    });
  } else {
    const ch1Panels = getChapter1Cutscene(cutId, state);
    if (!ch1Panels) return;
    if ((cutId === 'smitten_elodie' || cutId === 'evening_setback') && worldEngine) {
      worldEngine.syncNpcImmediately('elodie');
    }
    cutscenes.play({
      panels: ch1Panels,
      onDone: () => {
        if ((cutId === 'smitten_elodie' || cutId === 'evening_setback') && worldEngine) {
          worldEngine.syncNpcImmediately('elodie');
        }
        if (cutId === 'smitten_elodie' && state) {
          upsertLead(state, {
            id: 'lead_win_elodie',
            title: localizeText('Retrouver Élodie ce soir (Concert 19h30 & Après-soirée)', state),
            status: 'active',
            summary: localizeText("Tu as eu un vrai coup de foudre sous les arcades ! Elle est à son atelier jusqu'au concert de 19h30 — gagne la confiance de son cercle d'ici là.", state),
            timeWindow: '19h30 · Église St-Dominique'
          });
          reconcileLeads(state);
          showToast('🔎 Nouvelle piste ajoutée dans ⏳ Chrono → Pistes !', 'memory');
        }
        if (afterNudge) {
          showWatchNudge(afterNudge);
        }
        refreshHud();
      }
    });
  }
}

function completeFlightAndEnterMonpazier() {
  const profile = transitionPrologueToMonpazier(state);
  // Apply recommended speaking rate & pace from Prologue French Calibration
  setSpeakingRate(profile.recommendedRate);
  state.pace = profile.recommendedPace;
  saveProfile(state);

  activateActData('monpazier');
  worldEngine.loadWorld(
    worldData,
    state.day.sceneId,
    state.day.heroX,
    state.day.heroY
  );
  audio.startAmbient(state.act === 'prologue' ? 'prologue' : getTimeBand(state.day.clockMinutes));

  // Signature Effect: Animated English -> French Menu Flip right across the top HUD!
  audio.playSfx('flip');
  applyUiLanguage('fr', true);
  syncSettingsUi();
  refreshHud();
  preloadPresentCastLines();

  // Organic Next-Day Sleep Barrier Reveal (NOT given away before sleeping!)
  setTimeout(() => {
    openSleepBarrierRealizationModal(profile);
  }, 1100);
}

function openSleepBarrierRealizationModal(profile) {
  state.sleepBarrierDiscovered = true;
  saveProfile(state);
  const titleEl = document.getElementById('sleep-modal-title');
  const bodyEl = document.getElementById('sleep-modal-body');
  if (!titleEl || !bodyEl) return;

  titleEl.textContent = '☀️ Bienvenue à Monpazier · Un détail oublié…';
  bodyEl.innerHTML = `
    <div class="profile-report">
      <div class="memory-card">
        <div class="memory-card-title">🔌 « Oh non… l'adaptateur de Hannah ! »</div>
        <div class="memory-card-body">
          En ouvrant ta valise à Monpazier, tu réalises que tu as laissé l'adaptateur électrique européen sur le comptoir de la cuisine hier soir.<br><br>
          Par réflexe, tu baisses les yeux vers ta montre… mais <strong>hier est scellé derrière ta nuit de sommeil</strong>. Tu peux rembobiner n'importe quel moment de <em>cette</em> journée, mais <strong>jamais avant ton dernier réveil</strong>.
          <br><span style="color:#948aa8;font-size:0.8rem;">(Ouvre ⏳ Chrono à tout moment pour voir la barrière du sommeil.)</span>
        </div>
      </div>
      <div class="report-hero">
        <div style="font-size:0.75rem;color:#ebc06c;font-weight:700;text-transform:uppercase;">Profil de français calibré (Prologue)</div>
        <div class="report-level">${escapeHtml(profile.cefr)}</div>
        <p style="margin:6px 0 0;font-size:0.86rem;line-height:1.45;">${escapeHtml(profile.summaryFr)}</p>
      </div>
      <div class="modal-actions-end">
        <button class="btn-primary" id="btn-arrival-go">Explorer Place des Cornières ▶</button>
      </div>
    </div>
  `;
  bodyEl.querySelector('#btn-arrival-go')?.addEventListener('click', () => closeModal('modal-sleep'));
  openModal('modal-sleep');
}

// ==================== HOTSPOTS & SLEEP (ZERO EARLY GIVEAWAY!) ====================
function handleHotspot(hs) {
  recordAction(state?.day);
  runHotspot(hs);
  recordAction(state?.day);
}

function runHotspot(hs) {
  dismissAllToasts({ force: true });
  audio.playSfx('tap');
  if (hs.action === 'sleep_prologue') {
    openPrologueSleepConfirmModal();
    return;
  }
  if (hs.action === 'sleep') {
    openGiteReportModal();
    return;
  }
  if (hs.action === 'time_skip') {
    openSmartTimeSkipModal();
    return;
  }
  if (hs.action === 'start_concert') {
    launchConcertExperience();
    return;
  }
  if (hs.action === 'wardrobe') {
    openWardrobeModal();
    return;
  }
  if (hs.action === 'serve_apero') {
    const f = state?.day?.dayFlags || {};
    if (!f.courtyard_served_apero && (hasItem(state, 'plateau_cabecou') || hasItem(state, 'tourte_seigle') || f.bought_cabecou)) {
      removeItem(state, 'plateau_cabecou');
      removeItem(state, 'tourte_seigle');
      state.day.dayFlags.courtyard_served_apero = true;
      reconcileLeads(state);
      flushSaveNow(state);
      audio.playSfx('best');
      const readyNow = Boolean(state.day.dayFlags.courtyard_mingled);
      showToast('', 'good', {
        replace: true,
        title: "🍷 Table d'apéro garnie !",
        bodyLines: [
          localizeText("Tu poses le Cabécou aux noix de Nadia et la tourte de seigle chaude de Claire au milieu de la table !", state),
          readyNow
            ? localizeText("✨ Élodie t'a remarqué à la table d'apéro — elle t'attend sur le banc sous les guirlandes !", state)
            : localizeText("Dis bonsoir à Talia ou Julien, puis file rejoindre Élodie dehors près de la bougie !", state)
        ]
      });
      refreshHud();
      return;
    }
  }

  const lines = [];
  let kind = 'default';

  if (hs.description) {
    lines.push(localizeText(hs.description, state));
  }
  if (hs.addsItem) {
    const got = addItem(state, hs.addsItem);
    if (got) {
      audio.playSfx('best');
      kind = 'good';
      lines.push(`🎒 Ajouté au sac : ${hs.addsItem.icon} ${hs.addsItem.name}`);
    }
  }
  if (hs.addsMemory) {
    const added = addMemoryNote(state, { ...hs.addsMemory, title: localizeText(hs.addsMemory.title || '', state), text: localizeText(hs.addsMemory.text || '', state), source: localizeText(hs.addsMemory.source || '', state) });
    if (added) {
      audio.playSfx('memory');
      kind = 'memory';
      lines.push(`🧠 Indice noté : ${hs.addsMemory.title}`);
    }
  }
  if (hs.upsertLead) {
    const locL = { ...hs.upsertLead, title: localizeText(hs.upsertLead.title || '', state), summary: localizeText(hs.upsertLead.summary || '', state) };
    upsertLead(state, locL);
    reconcileLeads(state);
    lines.push(`🔎 Piste mise à jour : ${locL.title}`);
  }
  if (hs.advancesMinutes) {
    advanceClockMinutes(hs.advancesMinutes);
  }

  const willPlayCutscene = Boolean(hs.triggerCutscene && !state.day.dayFlags?.[`cut_${hs.triggerCutscene}`]);
  if (willPlayCutscene) {
    state.day.dayFlags[`cut_${hs.triggerCutscene}`] = true;
    saveProfile(state);
    handleCutsceneTrigger(hs.triggerCutscene);
  }

  if (lines.length) {
    showToast('', kind, {
      replace: true,
      title: `${hs.icon || '🔎'} ${hs.label || ''}`.trim(),
      bodyLines: lines
    });
  }
}

function openSmartTimeSkipModal() {
  const titleEl = document.getElementById('sleep-modal-title');
  const bodyEl = document.getElementById('sleep-modal-body');
  if (!titleEl || !bodyEl || !state || !worldData) return;

  const curMin = state.day.clockMinutes;
  const upcoming = (worldData.timeSkipWindows || []).filter((w) => w.minutes > curMin);

  titleEl.textContent = '⏳ Passer le temps à Monpazier';
  const listHtml = upcoming.length
    ? upcoming.map((w) => `
        <button class="bookmark-card time-skip-opt" data-mins="${w.minutes}" data-label="${escapeHtml(w.label)}">
          <div class="bookmark-time">${formatClock(w.minutes)}</div>
          <div class="bookmark-info">
            <div class="bookmark-title">${escapeHtml(w.label)}</div>
            <div class="bookmark-sub">Sauter directement à ce moment de la journée</div>
          </div>
          <span class="btn-mini-gold">Avancer ⏩</span>
        </button>
      `).join('')
    : '<p class="modal-intro">Il est déjà tard dans la soirée ! Rentre à ton gîte Rue de la Justice pour dormir, ou ouvre ⏳ Chrono pour rembobiner plus tôt dans la journée.</p>';

  bodyEl.innerHTML = `
    <p class="modal-intro">Choisis directement le prochain créneau qui t'intéresse au lieu d'attendre minute par minute :</p>
    <div class="timeline-list">${listHtml}</div>
    <div class="settings-row" style="margin-top:8px;">
      <button class="btn-secondary" id="btn-skip-plus15">+15 min</button>
      <button class="btn-secondary" id="btn-skip-plus30">+30 min</button>
    </div>
  `;

  bodyEl.querySelectorAll('.time-skip-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = parseInt(btn.getAttribute('data-mins'), 10);
      const lbl = btn.getAttribute('data-label') || formatClock(m);
      closeModal('modal-sleep');
      jumpTimeBand(m, lbl);
    });
  });
  bodyEl.querySelector('#btn-skip-plus15')?.addEventListener('click', () => { closeModal('modal-sleep'); advanceClockMinutes(15); });
  bodyEl.querySelector('#btn-skip-plus30')?.addEventListener('click', () => { closeModal('modal-sleep'); advanceClockMinutes(30); });
  openModal('modal-sleep');
}

function openPrologueSleepConfirmModal() {
  const titleEl = document.getElementById('sleep-modal-title');
  const bodyEl = document.getElementById('sleep-modal-body');
  if (!titleEl || !bodyEl) return;

  // ZERO mention of any time-travel sleep barrier here! Just a natural pre-flight bedtime moment.
  titleEl.textContent = '🌙 Turn In for the Night';
  bodyEl.innerHTML = `
    <p class="modal-intro">Your suitcase is packed, your Monpazier room is confirmed, and Aunt Sylvie will be outside at 5:30 AM sharp to drive you to the airport.</p>
    <p class="modal-intro">Ready to get some sleep and catch your morning flight to France?</p>
    <div class="modal-actions-end">
      <button class="btn-secondary" id="btn-sleep-wait">Not yet</button>
      <button class="btn-primary" id="btn-sleep-confirm">🌙 Go to Sleep</button>
    </div>
  `;
  bodyEl.querySelector('#btn-sleep-wait')?.addEventListener('click', () => closeModal('modal-sleep'));
  bodyEl.querySelector('#btn-sleep-confirm')?.addEventListener('click', () => {
    closeModal('modal-sleep');
    handleCutsceneTrigger('airplane_to_france');
  });
  openModal('modal-sleep');
}

function advanceClockMinutes(mins) {
  if (!state) return;
  state.day.clockMinutes = Math.min(23 * 60 + 50, state.day.clockMinutes + mins);
  saveProfile(state);
  evaluateWorldEvents({ silent: false });
  audio.playSfx('tap');
  audio.startAmbient(state.act === 'prologue' ? 'prologue' : getTimeBand(state.day.clockMinutes));
  if (worldEngine) worldEngine.syncSchedules(false);
  refreshHud();
  const isEn = state.uiLang === 'en';
  showToast(
    isEn
      ? `⏳ ${formatClock(state.day.clockMinutes)} (${getTimeBandLabelEn(state.day.clockMinutes)})`
      : `⏳ ${formatClock(state.day.clockMinutes)} (${getTimeBandLabelFr(state.day.clockMinutes)})`
  );
}

function jumpTimeBand(targetMinutes, label) {
  if (!state) return;
  state.day.clockMinutes = targetMinutes;
  const sc = worldData.scenes[state.day.sceneId || worldData.startSceneId];
  createBookmark(state, `${label} · ${sc?.shortName || 'Monpazier'}`);
  saveProfile(state);
  evaluateWorldEvents({ silent: false });
  audio.playSfx('tap');
  audio.startAmbient(getTimeBand(targetMinutes));
  if (worldEngine) worldEngine.syncSchedules(false);
  refreshHud();
  preloadPresentCastLines();
  showToast(`☀️ Horloge réglée sur ${formatClock(targetMinutes)} (${label})`, 'memory');
}

function refreshHud() {
  if (!state || !worldData) return;
  const isEn = state.uiLang === 'en';
  const tierInfo = getTierInfo(state.linguisticXp);
  const sc = worldData.scenes[state.day.sceneId || worldData.startSceneId] || Object.values(worldData.scenes)[0];

  const clockEl = document.getElementById('hud-clock');
  const bandEl = document.getElementById('hud-clock-state');
  const watchIconEl = document.getElementById('hud-watch-icon');
  const watchBtn = document.getElementById('btn-hud-watch');
  const timelineBtn = document.getElementById('btn-hud-timeline');
  const streakEl = document.getElementById('hud-streak-pill');
  const tierEl = document.getElementById('hud-tier-pill');
  const locEl = document.getElementById('hud-location-name');
  const objEl = document.getElementById('objective-text');
  const timePreviewDock = document.getElementById('canvas-time-dock');

  if (clockEl) clockEl.textContent = formatClock(state.day.clockMinutes);
  if (bandEl) {
    bandEl.textContent = isEn
      ? `Wed · ${getTimeBandLabelEn(state.day.clockMinutes)}`
      : `Jeudi · ${getTimeBandLabelFr(state.day.clockMinutes)}`;
  }
  if (locEl && sc) locEl.textContent = sc.shortName;
  if (streakEl) streakEl.textContent = `🎧 ×${state.listenStreak || 0}`;
  if (tierEl) tierEl.textContent = isEn ? `Lv. ${tierInfo.tier}` : `Nv. ${tierInfo.tier}`;
  if (objEl) objEl.textContent = computeBreadcrumbText();

  // Hide Watch completely before the 12:10 PM Watch Cutscene reveal!
  const watchReady = Boolean(state.watchUnlocked);
  if (timelineBtn) {
    timelineBtn.classList.toggle('hidden', !watchReady);
    const shouldPulse = watchReady && state.act === 'prologue' && state.day.dayFlags.hit_noon_snag && !state.day.dayFlags.prologue_resolved;
    timelineBtn.classList.toggle('pulse-glow', shouldPulse);
  }
  if (watchIconEl) watchIconEl.textContent = watchReady ? '⏳' : '🕒';
  if (watchBtn) {
    watchBtn.classList.toggle('watch-locked-static', !watchReady);
    watchBtn.title = watchReady ? (isEn ? 'Open Timeline Watch' : 'Ouvrir la Chronologie (Montre)') : 'Current time';
  }

  // Hide Monpazier time-test dock during Prologue so story clock pacing stays tight & clean
  document.querySelector('.time-preview-group')?.classList.toggle('hidden', !DEBUG);
  if (timePreviewDock) {
    timePreviewDock.classList.toggle('hidden', state.act === 'prologue');
  }
}

// ==================== GÎTE / CALIBRATION MODAL ====================
function openGiteReportModal() {
  const titleEl = document.getElementById('sleep-modal-title');
  const bodyEl = document.getElementById('sleep-modal-body');
  if (!titleEl || !bodyEl) return;
  const profile = computeFrenchProfile(state);
  const canSleep = (state.day.clockMinutes >= 1245) || Boolean(state.day.dayFlags?.ch1_evening_complete);
  const gotSoiree = Boolean(state.day.dayFlags?.invited_to_soiree);
  const gotDate = Boolean(state.day.dayFlags?.elodie_date_agreed);

  titleEl.textContent = canSleep ? '🏠 Ton Gîte · Fin du Jeudi à Monpazier' : '🏠 Ton Gîte à Monpazier · Bilan du jeudi';
  const sleepHint = !canSleep
    ? `<p class="modal-intro">La journée ne fait que commencer ! Profite du marché, des ruelles et du concert de 19h30 à l'Église Saint-Dominique avant de venir dormir ce soir.</p>`
    : gotDate
    ? `<div class="memory-card"><div class="memory-card-title">${localizeText('💛 Rendez-vous confirmé demain matin avec Élodie !', state)}</div><div class="memory-card-body">Café sous les arcades puis route vers le Château de Biron demain matin. <strong>Attention :</strong> dormir clôt définitivement le Chapitre 1 et scelle ce jeudi derrière la barrière du sommeil.</div></div>`
    : gotSoiree
    ? `<div class="memory-card"><div class="memory-card-title">${localizeText("✨ Tu es entré dans la cour — mais Élodie n'a pas encore dit oui pour demain", state)}</div><div class="memory-card-body">Tu peux dormir et clôturer jeudi tel quel, <strong>ou</strong> ouvrir <strong>⏳ Chrono → 🔎 Pistes</strong> pour rembobiner jusqu'à ton arrivée dans la cour (21h15) et décrocher ton rendez-vous de vendredi !</div></div>`
    : `<div class="memory-card"><div class="memory-card-title">⏳ Dormir maintenant ou rembobiner ?</div><div class="memory-card-body">Tu peux dormir pour clôturer le Chapitre 1 tel quel, <strong>ou</strong> ouvrir <strong>⏳ Chrono → 🔎 Pistes</strong> pour voir ce qui t'a empêché d'être invité et rembobiner !</div></div>`;

  bodyEl.innerHTML = `
    <div class="profile-report">
      <div class="report-hero">
        <div style="font-size:0.76rem;color:#ebc06c;font-weight:700;text-transform:uppercase;">Profil de français actuel</div>
        <div class="report-level">${escapeHtml(profile.cefr)}</div>
        <p style="margin:6px 0 0;font-size:0.88rem;line-height:1.45;">${escapeHtml(profile.summaryFr)}</p>
      </div>
      <div class="report-stats-grid">
        <div class="stat-tile"><div class="stat-tile-val">${profile.audioPct}%</div><div class="stat-tile-lbl">Réponses à l'oreille</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${profile.nuancePct}%</div><div class="stat-tile-lbl">Instinct de nuance</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${state.rewindCount || 0}</div><div class="stat-tile-lbl">Retours en arrière</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${state.memoryNotes.length}</div><div class="stat-tile-lbl">Notes de mémoire</div></div>
      </div>
      ${sleepHint}
      <div class="modal-actions-end">
        <button class="btn-secondary" id="btn-gite-close">Continuer à explorer</button>
        ${canSleep ? '<button class="btn-primary" id="btn-gite-sleep-ch1">🌙 Dormir &amp; Clôturer le Chapitre 1</button>' : ''}
      </div>
    </div>
  `;
  bodyEl.querySelector('#btn-gite-close')?.addEventListener('click', () => closeModal('modal-sleep'));
  bodyEl.querySelector('#btn-gite-sleep-ch1')?.addEventListener('click', () => {
    const finalProfile = lockChapter1AndSleep(state);
    audio.playSfx('best');
    titleEl.textContent = '🌟 Chapitre 1 Terminé — Vendredi matin…';
    bodyEl.innerHTML = `
      <div class="profile-report">
        <div class="report-hero">
          <div style="font-size:0.76rem;color:#6be0a4;font-weight:700;text-transform:uppercase;">Chapitre 1 verrouillé par le sommeil ✓</div>
          <div class="report-level">${escapeHtml(finalProfile.cefr)}</div>
          <p style="margin:6px 0 0;font-size:0.9rem;line-height:1.5;">
            ${gotDate
              ? localizeText("Tu t'endors sous les toits de Monpazier avec le sourire et un vrai rendez-vous demain matin avec Élodie vers le Château de Biron. Jeudi est désormais gravé dans le marbre… À suivre dans le Chapitre 2 !", state)
              : "Tu t'endors paisiblement dans ton gîte de Monpazier. Jeudi est désormais verrouillé derrière ton sommeil — tu peux encore rejouer depuis un nouveau profil ou attendre le Chapitre 2 !"}
          </p>
        </div>
        <div class="report-stats-grid">
          <div class="stat-tile"><div class="stat-tile-val">🎧 ×${state.bestListenStreak || 0}</div><div class="stat-tile-lbl">Meilleure série audio</div></div>
          <div class="stat-tile"><div class="stat-tile-val">${Object.values(state.flaggedVocab || {}).filter((v) => v.mastered).length}</div><div class="stat-tile-lbl">Mots maîtrisés (3/3)</div></div>
          <div class="stat-tile"><div class="stat-tile-val">${state.linguisticXp} XP</div><div class="stat-tile-lbl">XP Linguistique</div></div>
          <div class="stat-tile"><div class="stat-tile-val">${state.rewindCount || 0}</div><div class="stat-tile-lbl">Allers-retours montre</div></div>
        </div>
        <div class="modal-actions-end">
          <button class="btn-primary" id="btn-ch1-done-close">Rester en mode balade libre</button>
        </div>
      </div>
    `;
    bodyEl.querySelector('#btn-ch1-done-close')?.addEventListener('click', () => closeModal('modal-sleep'));
  });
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
  if (meaningEl) meaningEl.textContent = 'Looking up in context…';
  if (noteEl) noteEl.textContent = '';
  if (masteryEl) masteryEl.textContent = '';
  openModal('modal-vocab');

  const def = await resolveTokenDefinition({ surface, key, sentenceFr, turnGlossary });
  if (titleEl) titleEl.textContent = def.word || surface;
  if (posEl) posEl.textContent = def.pos || 'mot';
  if (lemmaEl) lemmaEl.textContent = def.lemma && def.lemma.toLowerCase() !== surface.toLowerCase() ? `Base form: ${def.lemma}` : '';
  if (meaningEl) meaningEl.textContent = def.meaning;
  if (noteEl) noteEl.textContent = def.note || '';

  if (state) {
    const rec = flagWord(state, def);
    if (masteryEl && rec) {
      masteryEl.textContent = rec.mastered
        ? '🌟 Mastered (3/3)!'
        : `📌 Tracked (${rec.mastery}/3) — recognize it 3 times naturally without looking it up to master it.`;
    }
  }
}

// ==================== JOURNAL MODAL ====================
function openJournalModal() {
  if (!state) return;
  const histEl = document.getElementById('journal-history-list');
  const leadsEl = document.getElementById('journal-leads-list');
  if (leadsEl) renderLeadsBoardInto(leadsEl, state, state.uiLang === 'en' ? 'en' : 'fr');
  const vocabEl = document.getElementById('journal-vocab-list');
  const profEl = document.getElementById('journal-profile-content');

  if (histEl) {
    histEl.innerHTML = '';
    if (!state.dialogueLog.length) {
      histEl.innerHTML = '<p class="modal-intro">No conversations recorded yet.</p>';
    } else {
      state.dialogueLog.forEach((entry) => {
        const card = document.createElement('div');
        card.className = 'journal-entry';
        const head = document.createElement('div');
        head.className = 'journal-entry-head';
        head.innerHTML = `<span><strong>${escapeHtml(entry.speaker)}</strong> · ${entry.time}${entry.isEavesdrop ? ' · 👂' : ''}</span>`;
        const replayBtn = document.createElement('button');
        replayBtn.className = 'btn-mini';
        replayBtn.textContent = '🔊';
        replayBtn.addEventListener('click', () => {
          const npc = entry.npcId ? (datasets.prologue.world.npcs[entry.npcId] || datasets.monpazier.world.npcs[entry.npcId]) : null;
          audio.speak({
            text: entry.text,
            voiceName: npc?.voiceName || 'fr-FR-Chirp3-HD-Charon',
            gender: npc?.gender || 'MALE',
            lang: entry.lang || npc?.lang || 'fr-FR'
          });
        });
        head.appendChild(replayBtn);

        const body = document.createElement('div');
        body.className = 'journal-entry-text';
        const isEn = String(entry.lang || 'fr-FR').startsWith('en');
        if (isEn) {
          body.textContent = entry.text;
        } else {
          renderTappableFrench(body, entry.text, { state, turnGlossary: [], onWordTap: (info) => openVocabModal(info) });
        }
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
      vocabEl.innerHTML = '<p class="modal-intro">Tap any French word in dialogue to track and master it here.</p>';
    } else {
      words.sort((a, b) => Number(a.mastered) - Number(b.mastered)).forEach((w) => {
        const row = document.createElement('div');
        row.className = 'vocab-list-row';
        row.innerHTML = `
          <div class="settings-row-between">
            <strong>${escapeHtml(w.word)} <span style="color:#948aa8;font-weight:400;">(${escapeHtml(w.pos)})</span></strong>
            <span class="hud-pill">${w.mastered ? '🌟 Mastered' : `${w.mastery || 0}/3`}</span>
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
        <div class="stat-tile"><div class="stat-tile-val">Nv. ${tierInfo.tier} (${tierInfo.xp} XP)</div><div class="stat-tile-lbl">Adaptive Tier</div></div>
        <div class="stat-tile"><div class="stat-tile-val">🎧 ×${state.bestListenStreak || 0}</div><div class="stat-tile-lbl">Best Listening Streak</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${profile.audioPct}%</div><div class="stat-tile-lbl">Audio-First Rate</div></div>
        <div class="stat-tile"><div class="stat-tile-val">${profile.nuancePct}%</div><div class="stat-tile-lbl">Social Pragmatics</div></div>
      </div>
    `;
  }
  openModal('modal-journal');
}


// ==================== WARDROBE, GENDER & ROMANCE APPEARANCE (v9.2) ====================
const OUTFIT_CATALOG = {
  male: [
    { id: 'travel',  title: '🎒 Voyageur', desc: 'Surchemise olive & sacoche en toile', img: './assets/sprites/hero_idle.webp?v=14' },
    { id: 'market',  title: '☀️ Marché d’été', desc: 'Chemise en lin bleu ciel & chino sable', img: './assets/sprites/hero_m_market.webp?v=14' },
    { id: 'evening', title: '✨ Soirée & Concert', desc: 'Blazer bleu nuit & polo ivoire', img: './assets/sprites/hero_m_evening.webp?v=14' }
  ],
  female: [
    { id: 'travel',  title: '🎒 Voyageuse', desc: 'Surchemise olive, jean & sacoche en cuir', img: './assets/sprites/hero_f_travel.webp?v=14' },
    { id: 'market',  title: '☀️ Marché d’été', desc: 'Robe portefeuille en lin & cardigan rouille', img: './assets/sprites/hero_f_market.webp?v=14' },
    { id: 'evening', title: '✨ Soirée & Concert', desc: 'Blazer émeraude, soie ivoire & pochette', img: './assets/sprites/hero_f_evening.webp?v=14' }
  ]
};

function applyAppearanceChange({ gender = null, romance = null, outfit = null } = {}) {
  if (!state) return;
  let romanceChanged = false;
  if (gender && ['male', 'female'].includes(gender)) state.playerGender = gender;
  if (romance && ['women', 'men'].includes(romance) && state.romancePreference !== romance) {
    state.romancePreference = romance;
    romanceChanged = true;
  }
  if (outfit && ['travel', 'market', 'evening'].includes(outfit)) state.heroOutfit = outfit;

  if (state.act === 'monpazier' && worldData) {
    applyRomanceToWorldData(worldData, state);
    reconcileLeads(state);
  }
  flushSaveNow(state);
  syncSettingsUi();
  if (worldEngine) {
    worldEngine._renderedWhileBlocked = false;
    worldEngine._textWidthCache?.clear();
    worldEngine.render();
  }
  if (romanceChanged) {
    preloadPresentCastLines();
    showToast(
      state.romancePreference === 'men'
        ? '✨ Intérêt amoureux changé : Bastien est désormais à Monpazier !'
        : '✨ Intérêt amoureux changé : Élodie est désormais à Monpazier !',
      'good'
    );
  }
}

function renderWardrobeOutfits() {
  const grid = document.getElementById('wardrobe-outfits-grid');
  if (!grid || !state) return;
  const gSel = document.getElementById('wardrobe-gender');
  const rSel = document.getElementById('wardrobe-romance');
  if (gSel) gSel.value = state.playerGender || 'male';
  if (rSel) rSel.value = state.romancePreference || 'women';

  const gender = state.playerGender === 'female' ? 'female' : 'male';
  const curOutfit = state.heroOutfit || 'travel';
  grid.innerHTML = '';

  OUTFIT_CATALOG[gender].forEach((opt) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `wardrobe-card ${curOutfit === opt.id ? 'active' : ''}`;
    btn.innerHTML = `
      <img class="wardrobe-preview-img" src="${opt.img}" alt="${escapeHtml(opt.title)}" />
      <div class="wardrobe-card-title">${escapeHtml(opt.title)}</div>
      <div class="wardrobe-card-desc">${escapeHtml(opt.desc)}</div>
    `;
    btn.addEventListener('click', () => {
      audio.playSfx('wardrobe');
      applyAppearanceChange({ outfit: opt.id });
      renderWardrobeOutfits();
    });
    grid.appendChild(btn);
  });
}

function openWardrobeModal() {
  if (!state) return;
  renderWardrobeOutfits();
  openModal('modal-wardrobe');
}

function openBagModal() {
  const list = document.getElementById('bag-items-list');
  if (!list || !state) return;
  list.innerHTML = '';
  if (!state.day.inventory.length) {
    list.innerHTML = `<p class="modal-intro">${t(state.uiLang, 'emptyBag')}</p>`;
  } else {
    state.day.inventory.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'bag-card';
      card.innerHTML = `
        <div style="font-weight:700;color:#fae0a2;">${item.icon || '📦'} ${escapeHtml(item.name)}</div>
        <div style="font-size:0.84rem;color:#c7bfd4;margin-top:4px;">${escapeHtml(item.desc || '')}</div>
      `;
      list.appendChild(card);
    });
  }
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
  const sg = document.getElementById('set-player-gender');
  const sr = document.getElementById('set-romance-pref');
  if (sg && state) sg.value = state.playerGender || 'male';
  if (sr && state) sr.value = state.romancePreference || 'women';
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
  el.textContent = list.length ? list.map((e) => `[${e.ts}] (${e.source}) ${e.msg}`).join('\n') : 'No errors recorded.';
}

function openModal(id) { dismissAllToasts({ force: true }); document.getElementById(id)?.classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id)?.classList.add('hidden'); }

// ==================== GLOBAL UI BINDING ====================
function bindGlobalUi() {
  document.getElementById('btn-error-dismiss')?.addEventListener('click', () => document.getElementById('error-banner')?.classList.add('hidden'));
  document.getElementById('btn-watch-nudge-open')?.addEventListener('click', () => openChronoModal({ initialTab: 'timeline-leads' }));
  document.getElementById('btn-watch-nudge-dismiss')?.addEventListener('click', () => hideWatchNudge());
  document.getElementById('btn-error-open-log')?.addEventListener('click', () => { refreshErrorLogUi(); openModal('modal-settings'); });

  document.getElementById('btn-start-game')?.addEventListener('click', () => enterGameWithCurrentSlot());
  document.getElementById('btn-new-profile-setup')?.addEventListener('click', () => openSetupModal());
  document.getElementById('btn-title-replay-prologue')?.addEventListener('click', () => {
    const existing = loadProfile(selectedSlotId);
    if (!existing.initialized) { openSetupModal(); return; }
    resetToPrologue(existing);
    flushSaveNow(existing); // enterGameWithCurrentSlot() reads it straight back
    renderProfileSlots();
    enterGameWithCurrentSlot();
    showToast('🔄 Starting fresh Prologue from 09:30 AM!', 'good');
  });
  document.getElementById('btn-title-settings')?.addEventListener('click', () => { syncSettingsUi(); refreshErrorLogUi(); openModal('modal-settings'); });

  document.getElementById('btn-setup-confirm')?.addEventListener('click', () => {
    const name = (document.getElementById('setup-name')?.value || '').trim();
    const phonetic = (document.getElementById('setup-phonetic')?.value || '').trim();
    const pace = document.getElementById('setup-pace')?.value || 'normal';
    const gender = document.getElementById('setup-gender')?.value || 'male';
    const romance = document.getElementById('setup-romance')?.value || 'women';
    const outfit = document.getElementById('setup-outfit')?.value || 'travel';
    if (!name) { showToast('Enter a first name for your character!'); return; }
    const fresh = createDefaultSave(selectedSlotId, name, phonetic, pace, gender, romance, outfit);
    createBookmark(fresh, 'Morning at Home · Packing for France', true);
    flushSaveNow(fresh);
    closeModal('modal-setup');
    renderProfileSlots();
    enterGameWithCurrentSlot();
  });

  document.getElementById('btn-proximity-interact')?.addEventListener('click', () => {
    if (worldEngine) worldEngine.triggerNearestPrompt();
  });

  // Canvas overlay controls
  document.getElementById('btn-zoom-in')?.addEventListener('click', () => worldEngine?.adjustZoom(0.14));
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => worldEngine?.adjustZoom(-0.14));
  document.getElementById('btn-wait-30')?.addEventListener('click', () => state?.act === 'monpazier' ? openSmartTimeSkipModal() : advanceClockMinutes(30));
  document.getElementById('btn-time-morning')?.addEventListener('click', () => jumpTimeBand(580, 'Matin au marché'));
  document.getElementById('btn-time-afternoon')?.addEventListener('click', () => jumpTimeBand(840, 'Après-midi en terrasse'));
  document.getElementById('btn-time-sunset')?.addEventListener('click', () => jumpTimeBand(1160, '19h20 · Concert St-Dominique'));
  document.getElementById('btn-time-night')?.addEventListener('click', () => jumpTimeBand(1250, '20h50 · Après-concert'));

  // HUD Modals
  document.getElementById('btn-hud-map')?.addEventListener('click', () => {
    renderMapModal({
      worldData,
      state,
      onJumpToScene: (sceneId) => {
        if (state.act === 'prologue' && sceneId === 'cafe' && !state.day.dayFlags.met_sylvie) {
          showToast('🔒 Check in with Hannah and Aunt Sylvie first before heading out!');
          return;
        }
        closeModal('modal-map');
        const z = worldData.zones.find((item) => item.sceneId === sceneId);
        if (worldEngine && z) {
          state.day.clockMinutes = Math.max(state.day.clockMinutes, Math.min(23 * 60 + 50, state.day.clockMinutes + (state.act === 'prologue' ? 10 : 2)));
          evaluateWorldEvents({ silent: false });
          worldEngine.enterScene(sceneId, z.x, z.y, true);
          if (state.act === 'prologue' && sceneId === 'cafe') {
            createBookmark(state, 'Coffee Shop · Meeting Camille');
          }
          saveProfile(state);
          refreshHud();
        }
      }
    });
    openModal('modal-map');
  });

  const handleHudWatchClick = () => {
    if (!state?.watchUnlocked) return;
    // If still in the first guided Prologue rewind window, keep highlighting the pre-noon Coffee Shop bookmark!
    let guidedId = null;
    if (state.act === 'prologue' && state.day.dayFlags.hit_noon_snag && !state.day.dayFlags.prologue_resolved) {
      guidedId = ensurePreNoonCafeBookmark()?.id || null;
    }
    openChronoModal({ guidedTargetId: guidedId });
  };
  document.getElementById('btn-hud-watch')?.addEventListener('click', handleHudWatchClick);
  document.getElementById('btn-hud-timeline')?.addEventListener('click', handleHudWatchClick);
  document.getElementById('btn-hud-wardrobe')?.addEventListener('click', () => openWardrobeModal());
  document.getElementById('btn-hud-bag')?.addEventListener('click', () => openBagModal());
  document.getElementById('wardrobe-gender')?.addEventListener('change', (e) => {
    audio.playSfx('wardrobe');
    applyAppearanceChange({ gender: e.target.value });
    renderWardrobeOutfits();
  });
  document.getElementById('wardrobe-romance')?.addEventListener('change', (e) => {
    audio.playSfx('tap');
    applyAppearanceChange({ romance: e.target.value });
  });
  document.getElementById('set-player-gender')?.addEventListener('change', (e) => {
    applyAppearanceChange({ gender: e.target.value });
  });
  document.getElementById('set-romance-pref')?.addEventListener('change', (e) => {
    applyAppearanceChange({ romance: e.target.value });
  });
  document.getElementById('btn-hud-journal')?.addEventListener('click', () => openJournalModal());
  document.getElementById('btn-hud-settings')?.addEventListener('click', () => { syncSettingsUi(); refreshErrorLogUi(); openModal('modal-settings'); });

  document.getElementById('btn-vocab-speak')?.addEventListener('click', () => {
    if (!currentVocabLookupTerm) return;
    audio.speak({ text: currentVocabLookupTerm, voiceName: 'fr-FR-Chirp3-HD-Aoede', gender: 'FEMALE', lang: 'fr-FR', isolatedWord: true });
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

  // Settings & Playtest Act Shortcuts
  document.getElementById('btn-save-keys')?.addEventListener('click', () => {
    setGeminiKey(document.getElementById('set-gemini-key')?.value || '');
    setCloudTtsKey(document.getElementById('set-tts-key')?.value || '');
    showToast('💾 API keys saved across all 3 profiles!', 'good');
  });

  document.getElementById('btn-test-api')?.addEventListener('click', async () => {
    setGeminiKey(document.getElementById('set-gemini-key')?.value || '');
    setCloudTtsKey(document.getElementById('set-tts-key')?.value || '');
    const out = document.getElementById('api-diag-output');
    if (out) { out.classList.remove('hidden'); out.textContent = '⏳ Running diagnostics…'; }
    const report = await runApiDiagnostics(audio);
    if (out) out.textContent = report;
    refreshQuotaUi();
  });

  document.getElementById('btn-replay-prologue')?.addEventListener('click', () => {
    if (!state) return;
    closeModal('modal-settings');
    dialogue.close(false);
    resetToPrologue(state);
    activateActData('prologue');
    applyUiLanguage('en', false);
    if (worldEngine) worldEngine.loadWorld(worldData, 'home', worldData.startPos.x, worldData.startPos.y);
    refreshHud();
    showToast('🔄 Restarted Prologue (Home · Wednesday 09:30 AM)', 'good');
  });

  document.getElementById('btn-skip-to-monpazier')?.addEventListener('click', () => {
    if (!state) return;
    closeModal('modal-settings');
    dialogue.close(false);
    handleCutsceneTrigger('airplane_to_france');
  });

  document.getElementById('set-voice-engine')?.addEventListener('change', (e) => {
    setVoiceEngine(e.target.value);
    showToast(`🗣️ Voice engine: ${e.target.value}`);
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
  document.getElementById('btn-reset-quota')?.addEventListener('click', () => { resetCloudTtsQuota(); refreshQuotaUi(); showToast('Monthly Cloud TTS meter reset.'); });
  document.getElementById('set-pace')?.addEventListener('change', (e) => { if (!state) return; state.pace = e.target.value; saveProfile(state); });
  document.getElementById('set-player-phonetic')?.addEventListener('change', (e) => {
    if (!state) return;
    state.phoneticName = (e.target.value || '').trim();
    audio.setPlayerNamePronunciation(state.displayName, state.phoneticName);
    saveProfile(state);
    showToast('French TTS name pronunciation updated.');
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
      activateActData(state.act);
      audio.setPlayerNamePronunciation(state.displayName, state.phoneticName);
      applyUiLanguage(state.uiLang, false);
      if (worldEngine) {
        worldEngine.loadWorld(worldData, state.day.sceneId || worldData.startSceneId, state.day.heroX || worldData.startPos.x, state.day.heroY || worldData.startPos.y);
      }
      renderProfileSlots();
      refreshHud();
      showToast('⬆️ Save imported!', 'good');
    } catch (err) {
      recordError(`Import JSON: ${err.message}`, 'save');
      showToast('❌ Invalid JSON file.');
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
      showToast('📋 Error log copied!');
    } catch (_) { showToast('Could not copy automatically.'); }
  });
  document.getElementById('btn-clear-errors')?.addEventListener('click', () => {
    clearErrorLog();
    refreshErrorLogUi();
    document.getElementById('error-banner')?.classList.add('hidden');
    showToast('Error log cleared.');
  });

  // Safe Escape handler (never captures while typing!)
  window.addEventListener('keydown', (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'Escape') {
      const tc = document.getElementById('toast-container');
      if (tc && tc.childElementCount > 0 && !isAnyModalOpen()) {
        dismissAllToasts({ force: true });
        return;
      }
      const order = ['modal-vocab', 'modal-sleep', 'modal-settings', 'modal-journal', 'modal-timeline', 'modal-map', 'modal-wardrobe', 'modal-bag', 'modal-setup'];
      for (const id of order) {
        const el = document.getElementById(id);
        if (el && !el.classList.contains('hidden')) { closeModal(id); return; }
      }
      if (dialogue.active) dialogue.close(false);
    }
  });
}

if (DEBUG) {
  window.__contretemps = {
    get state() { return state; },
    get world() { return worldData; },
    get scenes() { return scenesData; },
    get engine() { return worldEngine; },
    dialogue, cutscenes, resolveNpcScene, evaluateWorldEvents, handleHotspot, enterGameWithCurrentSlot,
    isSmallTalk: isNpcInOptionalSmallTalkMode, getNpcScheduleInWorld,
    newMonpazierGame(options = {}) {
      const s = createDefaultSave(selectedSlotId, 'Alex', '', 'normal', options.gender, options.romance);
      transitionPrologueToMonpazier(s);
      flushSaveNow(s);
      enterGameWithCurrentSlot();
    },
    rewind(id) { rewindToBookmark(state, id, worldData); evaluateWorldEvents({ silent: true }); worldEngine.enterScene(state.day.sceneId, state.day.heroX, state.day.heroY); },
    jump(id) { const r = jumpForwardToBookmark(state, id, worldData); evaluateWorldEvents({ silent: true }); worldEngine.enterScene(r.sceneId, r.heroX, r.heroY); return r; }
  };
}

boot().catch((err) => recordError(err.message || String(err), 'boot'));
