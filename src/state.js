// Persistent 3-profile save engine, Timeline Bookmarks ("Since Last Sleep"), & French Calibration

import { formatClock } from './clock.js';

export const SCHEMA_VERSION = 1;
export const PROFILE_IDS = ['profile_1', 'profile_2', 'profile_3'];
const ACTIVE_PROFILE_KEY = 'timegame_active_profile';
const ERROR_LOG_KEY = 'timegame_error_log_v1';
const MAX_ERRORS = 25;

export function getActiveProfileId() {
  const saved = localStorage.getItem(ACTIVE_PROFILE_KEY);
  return PROFILE_IDS.includes(saved) ? saved : 'profile_1';
}

export function setActiveProfileId(profileId) {
  if (PROFILE_IDS.includes(profileId)) {
    localStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
  }
}

export function profileStorageKey(profileId) {
  return `timegame_save_${profileId}_v1`;
}

export function createDefaultSave(profileId, displayName = '', phoneticName = '', pace = 'normal') {
  return {
    schemaVersion: SCHEMA_VERSION,
    profileId,
    initialized: Boolean(displayName),
    displayName: displayName || 'Voyageur',
    phoneticName: phoneticName || '',
    chapterId: 'prologue',
    chapterCompleted: {},
    pace: ['lent', 'normal', 'rapide'].includes(pace) ? pace : 'normal',
    // Persistent learning & memory (SURVIVES REWINDS!)
    linguisticXp: 0,
    listenStreak: 0,
    bestListenStreak: 0,
    rewindCount: 0,
    flaggedVocab: {}, // wordLower -> { word, lemma, pos, meaning, note, mastery: 0..3, mastered: bool }
    memoryNotes: [],  // [{ id, title, text, timeFound, source }]
    seenEvents: {},   // locationId -> [string summaries]
    dialogueLog: [],  // newest-first [{ id, speaker, npcId, text, time, isPlayer, isEavesdrop }]
    calibration: {
      totalNpcTurns: 0,
      audioFirstAnswers: 0,
      wordLookups: 0,
      nuanceBest: 0,
      nuanceGood: 0,
      nuanceBad: 0,
      openEvaluations: [], // [{ score, levelEstimate, excerpt }]
      profileSummary: null
    },
    // Ephemeral waking-day state (RESETS ON REWIND!)
    day: createFreshPrologueDay(),
    // Timeline Bookmarks since last sleep
    bookmarks: [],
    updatedAt: Date.now()
  };
}

export function createFreshPrologueDay() {
  return {
    dayLabel: 'Mardi (Veille du départ)',
    clockMinutes: 9 * 60, // 09:00
    locationId: 'appartement',
    inventory: [
      { id: 'passeport', name: 'Passeport', icon: '🛂', desc: 'Ton passeport prêt pour le vol de demain matin.' }
    ],
    dayFlags: {},
    npcMoods: {
      camille: 'warm',
      enzo: 'warm',
      nadia: 'neutral',
      herve: 'warm'
    },
    npcRapport: {
      camille: 0,
      enzo: 0,
      nadia: 0,
      herve: 0
    },
    completedScenes: {},
    heardEavesdrops: {},
    derailments: {}
  };
}

export function hydrateSave(raw, profileId = 'profile_1') {
  const base = createDefaultSave(profileId);
  if (!raw || typeof raw !== 'object') return base;
  const merged = {
    ...base,
    ...raw,
    schemaVersion: SCHEMA_VERSION,
    profileId,
    chapterCompleted: { ...base.chapterCompleted, ...(raw.chapterCompleted || {}) },
    flaggedVocab: { ...base.flaggedVocab, ...(raw.flaggedVocab || {}) },
    memoryNotes: Array.isArray(raw.memoryNotes) ? raw.memoryNotes : [],
    seenEvents: { ...base.seenEvents, ...(raw.seenEvents || {}) },
    dialogueLog: Array.isArray(raw.dialogueLog) ? raw.dialogueLog.slice(0, 120) : [],
    calibration: {
      ...base.calibration,
      ...(raw.calibration || {}),
      openEvaluations: Array.isArray(raw.calibration?.openEvaluations) ? raw.calibration.openEvaluations : []
    },
    day: {
      ...createFreshPrologueDay(),
      ...(raw.day || {}),
      inventory: Array.isArray(raw.day?.inventory) ? raw.day.inventory : createFreshPrologueDay().inventory,
      dayFlags: { ...(raw.day?.dayFlags || {}) },
      npcMoods: { ...createFreshPrologueDay().npcMoods, ...(raw.day?.npcMoods || {}) },
      npcRapport: { ...createFreshPrologueDay().npcRapport, ...(raw.day?.npcRapport || {}) },
      completedScenes: { ...(raw.day?.completedScenes || {}) },
      heardEavesdrops: { ...(raw.day?.heardEavesdrops || {}) },
      derailments: { ...(raw.day?.derailments || {}) }
    },
    bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks : []
  };
  return merged;
}

export function loadProfile(profileId) {
  try {
    const str = localStorage.getItem(profileStorageKey(profileId));
    if (!str) return createDefaultSave(profileId);
    return hydrateSave(JSON.parse(str), profileId);
  } catch (e) {
    recordError(`Lecture sauvegarde ${profileId}: ${e.message}`);
    return createDefaultSave(profileId);
  }
}

export function saveProfile(state) {
  try {
    state.updatedAt = Date.now();
    localStorage.setItem(profileStorageKey(state.profileId), JSON.stringify(state));
  } catch (e) {
    recordError(`Écriture sauvegarde: ${e.message}`);
  }
}

export function listAllProfiles() {
  return PROFILE_IDS.map((id, idx) => {
    const st = loadProfile(id);
    return {
      profileId: id,
      slotNumber: idx + 1,
      initialized: st.initialized,
      displayName: st.displayName,
      phoneticName: st.phoneticName,
      chapterId: st.chapterId,
      clockMinutes: st.day.clockMinutes,
      linguisticXp: st.linguisticXp,
      completedPrologue: Boolean(st.chapterCompleted.prologue),
      updatedAt: st.updatedAt
    };
  });
}

// ==================== TIMELINE BOOKMARKS & REWIND ====================
export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function createBookmark(state, label, force = false) {
  const clock = state.day.clockMinutes;
  const loc = state.day.locationId;
  // Deduplicate if an identical timestamp + location bookmark already exists
  const existingIdx = state.bookmarks.findIndex(
    (b) => b.clockMinutes === clock && b.locationId === loc && !force
  );
  const entry = {
    id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    clockMinutes: clock,
    timeLabel: formatClock(clock),
    locationId: loc,
    label: label || `Passage à ${formatClock(clock)}`,
    snapshot: deepClone(state.day)
  };
  if (existingIdx >= 0) {
    state.bookmarks[existingIdx] = entry;
  } else {
    state.bookmarks.push(entry);
    // Sort chronologically ascending, cap at 18 bookmarks
    state.bookmarks.sort((a, b) => a.clockMinutes - b.clockMinutes);
    if (state.bookmarks.length > 18) {
      // Keep first bookmark (wake-up) + most recent 17
      state.bookmarks = [state.bookmarks[0], ...state.bookmarks.slice(-17)];
    }
  }
  saveProfile(state);
  return entry;
}

export function rewindToBookmark(state, bookmarkId) {
  const bm = state.bookmarks.find((b) => b.id === bookmarkId);
  if (!bm || !bm.snapshot) return null;
  // Restore ephemeral waking-day state ONLY — keep ALL vocab, memoryNotes, seenEvents, calibration, XP, dialogueLog!
  state.day = deepClone(bm.snapshot);
  // Drop bookmarks strictly AFTER the target timestamp so the new branch stays clean
  state.bookmarks = state.bookmarks.filter((b) => b.clockMinutes <= bm.clockMinutes);
  state.rewindCount = (state.rewindCount || 0) + 1;
  saveProfile(state);
  return bm;
}

// ==================== MEMORY & INVENTORY HELPERS ====================
export function addMemoryNote(state, { id, title, text, source = '' }) {
  if (!id || state.memoryNotes.some((n) => n.id === id)) return false;
  state.memoryNotes.unshift({
    id,
    title,
    text,
    timeFound: formatClock(state.day.clockMinutes),
    source
  });
  saveProfile(state);
  return true;
}

export function hasMemory(state, id) {
  return state.memoryNotes.some((n) => n.id === id);
}

export function addSeenEvent(state, locationId, summary) {
  if (!state.seenEvents[locationId]) state.seenEvents[locationId] = [];
  if (!state.seenEvents[locationId].includes(summary)) {
    state.seenEvents[locationId].push(summary);
    saveProfile(state);
  }
}

export function hasItem(state, itemId) {
  return state.day.inventory.some((i) => i.id === itemId);
}

export function addItem(state, item) {
  if (!item || !item.id || hasItem(state, item.id)) return false;
  state.day.inventory.push(item);
  saveProfile(state);
  return true;
}

export function removeItem(state, itemId) {
  const before = state.day.inventory.length;
  state.day.inventory = state.day.inventory.filter((i) => i.id !== itemId);
  if (state.day.inventory.length !== before) saveProfile(state);
}

export function pushDialogueLog(state, entry) {
  state.dialogueLog.unshift({
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    time: formatClock(state.day.clockMinutes),
    ...entry
  });
  if (state.dialogueLog.length > 120) {
    state.dialogueLog = state.dialogueLog.slice(0, 120);
  }
  saveProfile(state);
}

// ==================== ADAPTIVE TIER & FRENCH CALIBRATION ====================
export function getTierInfo(xp) {
  const clamped = Math.max(0, Math.min(1000, Math.round(xp || 0)));
  const tier = Math.min(10, Math.floor(clamped / 100) + 1);
  const progress = clamped % 100;
  return { tier, xp: clamped, progress };
}

export function addLinguisticXp(state, amount) {
  state.linguisticXp = Math.max(0, Math.min(1000, (state.linguisticXp || 0) + amount));
  saveProfile(state);
  return getTierInfo(state.linguisticXp);
}

export function computeFrenchProfile(state) {
  const cal = state.calibration || {};
  const turns = Math.max(1, cal.totalNpcTurns || 0);
  const audioRatio = Math.min(1, (cal.audioFirstAnswers || 0) / turns);
  const lookupsPerTurn = (cal.wordLookups || 0) / turns;
  const nuanceTotal = Math.max(1, (cal.nuanceBest || 0) + (cal.nuanceGood || 0) + (cal.nuanceBad || 0));
  const nuanceScore = ((cal.nuanceBest || 0) * 1.0 + (cal.nuanceGood || 0) * 0.6) / nuanceTotal;

  const openAvg = cal.openEvaluations && cal.openEvaluations.length
    ? cal.openEvaluations.reduce((s, e) => s + (e.score || 0.6), 0) / cal.openEvaluations.length
    : nuanceScore;

  // Composite score 0..100
  const composite = Math.round(
    audioRatio * 34 +
    Math.max(0, 1 - lookupsPerTurn / 2.2) * 24 +
    nuanceScore * 22 +
    openAvg * 20
  );

  let cefr = 'A2+ · Débutant avancé';
  let recommendedRate = 0.90;
  let recommendedPace = 'lent';
  let summaryFr = "Tu comprends bien l'essentiel avec un peu d'appui visuel. Le Chapitre 1 démarrera à un rythme clair (0.90x) avec des reformulations accessibles.";

  if (composite >= 74) {
    cefr = 'B2 · Indépendant avancé';
    recommendedRate = 1.05;
    recommendedPace = 'rapide';
    summaryFr = "Excellente oreille et belle aisance sur les nuances sociales ! Le Chapitre 1 te proposera un débit naturel (1.05x) et davantage de prises de parole libres.";
  } else if (composite >= 50) {
    cefr = 'B1 · Intermédiaire';
    recommendedRate = 0.98;
    recommendedPace = 'normal';
    summaryFr = "Solide compréhension orale et bon instinct de conversation. Le Chapitre 1 gardera un débit naturel (0.98x) avec un mélange équilibré de choix subtils et d'expression libre.";
  }

  const profile = {
    cefr,
    composite,
    audioPct: Math.round(audioRatio * 100),
    nuancePct: Math.round(nuanceScore * 100),
    lookups: cal.wordLookups || 0,
    recommendedRate,
    recommendedPace,
    summaryFr
  };
  state.calibration.profileSummary = profile;
  saveProfile(state);
  return profile;
}

export function sleepAndLockPrologue(state) {
  const profile = computeFrenchProfile(state);
  state.chapterCompleted.prologue = true;
  // Sleep = permanent lock-in! Clear waking-day bookmarks so you can never rewind past sleep.
  state.bookmarks = [];
  saveProfile(state);
  return profile;
}

// ==================== PERSISTENT ERROR LOG ====================
export function recordError(message, source = 'app') {
  const text = String(message || 'Erreur inconnue').slice(0, 400);
  const entry = { ts: new Date().toLocaleTimeString('fr-FR'), source, msg: text };
  let list = getErrorLog();
  list.unshift(entry);
  list = list.slice(0, MAX_ERRORS);
  try {
    localStorage.setItem(ERROR_LOG_KEY, JSON.stringify(list));
  } catch (_) { /* ignore storage quota */ }
  const banner = document.getElementById('error-banner');
  const bannerTxt = document.getElementById('error-banner-text');
  if (banner && bannerTxt) {
    bannerTxt.textContent = `⚠️ [${source}] ${text}`;
    banner.classList.remove('hidden');
  }
  return entry;
}

export function getErrorLog() {
  try {
    const raw = localStorage.getItem(ERROR_LOG_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

export function clearErrorLog() {
  localStorage.removeItem(ERROR_LOG_KEY);
}
