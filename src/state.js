// Persistent 3-profile save engine, Timeline Bookmarks ("Since Last Sleep"), & French Calibration

import { formatClock } from './clock.js';

export const SCHEMA_VERSION = 4;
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
  return `timegame_save_${profileId}_v4`;
}

export function createFreshMonpazierDay() {
  return {
    dayLabel: 'Jeudi · Marché de Monpazier',
    clockMinutes: 9 * 60 + 40, // 09:40 Thursday morning market!
    sceneId: 'place_cornieres',
    locationId: 'place_cornieres',
    heroX: 600,
    heroY: 612,
    inventory: [
      { id: 'carnet_dordogne', name: 'Carnet de Monpazier', icon: '📓', desc: 'Tes notes de voyage sur la bastide et le marché du jeudi.' }
    ],
    dayFlags: {},
    npcMoods: {
      benoit: 'warm',
      claire: 'warm',
      lucas: 'warm',
      mathilde: 'warm',
      henri: 'warm'
    },
    npcRapport: {
      benoit: 0,
      claire: 0,
      lucas: 0,
      mathilde: 0,
      henri: 0
    },
    completedScenes: {},
    heardEavesdrops: {}
  };
}

export function createDefaultSave(profileId, displayName = '', phoneticName = '', pace = 'normal') {
  return {
    schemaVersion: SCHEMA_VERSION,
    profileId,
    initialized: Boolean(displayName),
    displayName: displayName || 'Voyageur',
    phoneticName: phoneticName || '',
    chapterId: 'monpazier_painted_v3',
    chapterCompleted: {},
    pace: ['lent', 'normal', 'rapide'].includes(pace) ? pace : 'normal',
    linguisticXp: 0,
    listenStreak: 0,
    bestListenStreak: 0,
    rewindCount: 0,
    flaggedVocab: {},
    memoryNotes: [],
    seenEvents: {},
    dialogueLog: [],
    calibration: {
      totalNpcTurns: 0,
      audioFirstAnswers: 0,
      wordLookups: 0,
      nuanceBest: 0,
      nuanceGood: 0,
      nuanceBad: 0,
      openEvaluations: [],
      profileSummary: null
    },
    day: createFreshMonpazierDay(),
    bookmarks: [],
    updatedAt: Date.now()
  };
}

export function hydrateSave(raw, profileId = 'profile_1') {
  const base = createDefaultSave(profileId);
  if (!raw || typeof raw !== 'object') return base;
  const validScenes = ['place_cornieres', 'eglise_parvis', 'eglise_interieur'];
  const rawDay = raw.day || {};
  const sceneId = validScenes.includes(rawDay.sceneId) ? rawDay.sceneId : 'place_cornieres';
  return {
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
      ...createFreshMonpazierDay(),
      ...rawDay,
      sceneId,
      locationId: sceneId,
      inventory: Array.isArray(rawDay.inventory) ? rawDay.inventory : createFreshMonpazierDay().inventory,
      dayFlags: { ...(rawDay.dayFlags || {}) },
      npcMoods: { ...createFreshMonpazierDay().npcMoods, ...(rawDay.npcMoods || {}) },
      npcRapport: { ...createFreshMonpazierDay().npcRapport, ...(rawDay.npcRapport || {}) },
      completedScenes: { ...(rawDay.completedScenes || {}) },
      heardEavesdrops: { ...(rawDay.heardEavesdrops || {}) }
    },
    bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks : []
  };
}

export function loadProfile(profileId) {
  try {
    const str = localStorage.getItem(profileStorageKey(profileId));
    if (!str) {
      // Seamless migration from v2 or v1 saves (keeps player name, phonetic override, vocab & XP!)
      const prev = localStorage.getItem(`timegame_save_${profileId}_v3`) ||
                   localStorage.getItem(`timegame_save_${profileId}_v2`) ||
                   localStorage.getItem(`timegame_save_${profileId}_v1`);
      if (prev) {
        const old = JSON.parse(prev);
        const migrated = createDefaultSave(profileId, old.displayName, old.phoneticName, old.pace);
        migrated.flaggedVocab = old.flaggedVocab || {};
        migrated.linguisticXp = old.linguisticXp || 0;
        migrated.bestListenStreak = old.bestListenStreak || 0;
        return migrated;
      }
      return createDefaultSave(profileId);
    }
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
      clockMinutes: st.day.clockMinutes,
      linguisticXp: st.linguisticXp,
      updatedAt: st.updatedAt
    };
  });
}

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function createBookmark(state, label, force = false) {
  const clock = state.day.clockMinutes;
  const loc = state.day.sceneId || state.day.locationId || 'place_cornieres';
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
    state.bookmarks.sort((a, b) => a.clockMinutes - b.clockMinutes);
    if (state.bookmarks.length > 18) {
      state.bookmarks = [state.bookmarks[0], ...state.bookmarks.slice(-17)];
    }
  }
  saveProfile(state);
  return entry;
}

export function rewindToBookmark(state, bookmarkId) {
  const bm = state.bookmarks.find((b) => b.id === bookmarkId);
  if (!bm || !bm.snapshot) return null;
  state.day = deepClone(bm.snapshot);
  state.bookmarks = state.bookmarks.filter((b) => b.clockMinutes <= bm.clockMinutes);
  state.rewindCount = (state.rewindCount || 0) + 1;
  saveProfile(state);
  return bm;
}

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

export function addSeenEvent(state, zoneId, summary) {
  if (!state.seenEvents[zoneId]) state.seenEvents[zoneId] = [];
  if (!state.seenEvents[zoneId].includes(summary)) {
    state.seenEvents[zoneId].push(summary);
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

export function pushDialogueLog(state, entry) {
  state.dialogueLog.unshift({
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    time: formatClock(state.day.clockMinutes),
    ...entry
  });
  if (state.dialogueLog.length > 120) state.dialogueLog = state.dialogueLog.slice(0, 120);
  saveProfile(state);
}

export function getTierInfo(xp) {
  const clamped = Math.max(0, Math.min(1000, Math.round(xp || 0)));
  const tier = Math.min(10, Math.floor(clamped / 100) + 1);
  return { tier, xp: clamped, progress: clamped % 100 };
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
  const openAvg = cal.openEvaluations?.length
    ? cal.openEvaluations.reduce((s, e) => s + (e.score || 0.6), 0) / cal.openEvaluations.length
    : nuanceScore;

  const composite = Math.round(
    audioRatio * 34 +
    Math.max(0, 1 - lookupsPerTurn / 2.2) * 24 +
    nuanceScore * 22 +
    openAvg * 20
  );

  let cefr = 'A2+ · Débutant avancé';
  let recommendedRate = 0.90;
  let recommendedPace = 'lent';
  let summaryFr = "Tu comprends bien l'essentiel avec un peu d'appui visuel. Débit clair recommandé (0.90x).";

  if (composite >= 74) {
    cefr = 'B2 · Indépendant avancé';
    recommendedRate = 1.05;
    recommendedPace = 'rapide';
    summaryFr = "Excellente oreille et belle aisance sur les nuances sociales ! Débit naturel (1.05x).";
  } else if (composite >= 50) {
    cefr = 'B1 · Intermédiaire';
    recommendedRate = 0.98;
    recommendedPace = 'normal';
    summaryFr = "Solide compréhension orale et bon instinct de conversation. Débit naturel (0.98x).";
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

export function recordError(message, source = 'app') {
  const text = String(message || 'Erreur inconnue').slice(0, 400);
  const entry = { ts: new Date().toLocaleTimeString('fr-FR'), source, msg: text };
  let list = getErrorLog();
  list.unshift(entry);
  list = list.slice(0, MAX_ERRORS);
  try { localStorage.setItem(ERROR_LOG_KEY, JSON.stringify(list)); } catch (_) {}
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
