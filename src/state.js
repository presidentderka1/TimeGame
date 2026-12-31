// Persistent 3-profile save engine (v7):
// Prologue -> Airplane -> Monpazier (10 locations, Non-Destructive Rewind & Jump Forward, Selective Butterfly Effect)

import { formatClock } from './clock.js';

export const SCHEMA_VERSION = 8;
export const PROFILE_IDS = ['profile_1', 'profile_2', 'profile_3'];
const ACTIVE_PROFILE_KEY = 'timegame_active_profile';
const ERROR_LOG_KEY = 'timegame_error_log_v1';
const MAX_ERRORS = 25;

export const CAUSAL_FLAGS = [
  'tipped_off_marc',
  'helped_henri_delivery',
  'returned_julien_capo',
  'bought_cabecou',
  'elodie_first_awkward',
  'elodie_warm_intro',
  'elodie_impressed_poetry',
  'invited_to_soiree',
  'concert_attended',
  'saw_julien_encore',
  'ch1_evening_complete',
  'impressed_talia',
  'talia_unimpressed'
];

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
  return `timegame_save_${profileId}_v8`;
}

export function createFreshPrologueDay() {
  return {
    dayLabel: 'Wednesday · Day Before France',
    clockMinutes: 9 * 60 + 30,
    sceneId: 'home',
    locationId: 'home',
    heroX: 755,
    heroY: 535,
    inventory: [
      { id: 'passport', name: 'Passport & Boarding Pass', icon: '🛂', desc: 'Ready for tomorrow morning’s 7:15 AM flight to France.' }
    ],
    dayFlags: {},
    npcMoods: { hannah: 'warm', sylvie: 'warm', sam: 'warm', camille: 'warm' },
    npcRapport: { hannah: 0, sylvie: 0, sam: 0, camille: 0 },
    completedScenes: {},
    heardEavesdrops: {},
    triggeredEvents: []
  };
}

export function createFreshMonpazierDay() {
  return {
    dayLabel: 'Jeudi · Marché de Monpazier',
    clockMinutes: 9 * 60 + 40, // 09:40 Thursday morning market
    sceneId: 'place_cornieres',
    locationId: 'place_cornieres',
    heroX: 620,
    heroY: 530,
    inventory: [
      { id: 'carnet_dordogne', name: 'Carnet de Monpazier', icon: '📓', desc: 'Tes notes de voyage sur la bastide et le marché du jeudi.' },
      { id: 'gite_confirmation', name: 'Confirmation du Gîte (BASTIDE-1284)', icon: '🔑', desc: 'Chambre avec vue sur les arcades de la Place des Cornières.' }
    ],
    dayFlags: {},
    npcMoods: {
      elodie: 'warm', claire: 'warm', benoit: 'warm', lucas: 'warm',
      mathilde: 'warm', henri: 'warm', julien: 'warm', sabine: 'warm',
      marc: 'neutral', nadia: 'warm', talia: 'skeptical'
    },
    npcRapport: {
      elodie: 0, claire: 0, benoit: 0, lucas: 0, mathilde: 0,
      henri: 0, julien: 0, sabine: 0, marc: 0, nadia: 0, talia: 0
    },
    completedScenes: {},
    heardEavesdrops: {},
    triggeredEvents: []
  };
}

export function createDefaultSave(profileId, displayName = '', phoneticName = '', pace = 'normal') {
  return {
    schemaVersion: SCHEMA_VERSION,
    profileId,
    initialized: Boolean(displayName),
    displayName: displayName || 'Traveler',
    phoneticName: phoneticName || '',
    act: 'prologue',
    uiLang: 'en',
    watchUnlocked: false,
    sleepBarrierDiscovered: false,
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
    day: createFreshPrologueDay(),
    bookmarks: [],
    sealedPrologueBookmarks: [],
    updatedAt: Date.now()
  };
}

export function hydrateSave(raw, profileId = 'profile_1') {
  const base = createDefaultSave(profileId);
  if (!raw || typeof raw !== 'object') return base;
  const act = raw.act === 'monpazier' ? 'monpazier' : 'prologue';
  const freshDay = act === 'monpazier' ? createFreshMonpazierDay() : createFreshPrologueDay();
  const validScenes = act === 'monpazier'
    ? ['place_cornieres', 'cafe_cornieres', 'rue_notre_dame', 'porte_notre_dame', 'rue_saint_jacques', 'carreyrou', 'rue_justice', 'eglise_parvis', 'eglise_interieur', 'soiree_maison']
    : ['home', 'cafe'];
  const rawDay = raw.day || {};
  const sceneId = validScenes.includes(rawDay.sceneId) ? rawDay.sceneId : freshDay.sceneId;

  return {
    ...base,
    ...raw,
    schemaVersion: SCHEMA_VERSION,
    profileId,
    act,
    uiLang: act === 'monpazier' ? 'fr' : (raw.uiLang === 'fr' ? 'fr' : 'en'),
    watchUnlocked: act === 'monpazier' ? true : Boolean(raw.watchUnlocked),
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
      ...freshDay,
      ...rawDay,
      sceneId,
      locationId: sceneId,
      inventory: Array.isArray(rawDay.inventory) ? rawDay.inventory : freshDay.inventory,
      dayFlags: { ...(rawDay.dayFlags || {}) },
      npcMoods: { ...freshDay.npcMoods, ...(rawDay.npcMoods || {}) },
      npcRapport: { ...freshDay.npcRapport, ...(rawDay.npcRapport || {}) },
      completedScenes: { ...(rawDay.completedScenes || {}) },
      heardEavesdrops: { ...(rawDay.heardEavesdrops || {}) },
      triggeredEvents: Array.isArray(rawDay.triggeredEvents) ? rawDay.triggeredEvents : []
    },
    bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks : [],
    sealedPrologueBookmarks: Array.isArray(raw.sealedPrologueBookmarks) ? raw.sealedPrologueBookmarks : []
  };
}

export function loadProfile(profileId) {
  try {
    const str = localStorage.getItem(profileStorageKey(profileId));
    if (!str) {
      // Seamless migration from v6/v5/v4: preserves name, phonetic override, vocab, XP, and act!
      const prev = localStorage.getItem(`timegame_save_${profileId}_v7`) ||
                   localStorage.getItem(`timegame_save_${profileId}_v5`) ||
                   localStorage.getItem(`timegame_save_${profileId}_v4`) ||
                   localStorage.getItem(`timegame_save_${profileId}_v3`);
      if (prev) {
        const old = JSON.parse(prev);
        const migrated = createDefaultSave(profileId, old.displayName, old.phoneticName, old.pace);
        migrated.flaggedVocab = old.flaggedVocab || {};
        migrated.linguisticXp = old.linguisticXp || 0;
        migrated.bestListenStreak = old.bestListenStreak || 0;
        if (old.act === 'monpazier') {
          migrated.act = 'monpazier';
          migrated.uiLang = 'fr';
          migrated.watchUnlocked = true;
          migrated.sleepBarrierDiscovered = true;
          migrated.day = createFreshMonpazierDay();
          migrated.sealedPrologueBookmarks = old.sealedPrologueBookmarks || [];
        }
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
      act: st.act,
      clockMinutes: st.day.clockMinutes,
      linguisticXp: st.linguisticXp,
      updatedAt: st.updatedAt
    };
  });
}

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function createBookmark(state, label, force = false, dependsOnFlags = []) {
  const clock = state.day.clockMinutes;
  const loc = state.day.sceneId || state.day.locationId || 'home';
  const existingIdx = state.bookmarks.findIndex(
    (b) => b.clockMinutes === clock && b.locationId === loc && !force
  );
  const entry = {
    id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    clockMinutes: clock,
    timeLabel: formatClock(clock),
    locationId: loc,
    label: label || `Repère · ${formatClock(clock)}`,
    dependsOnFlags: Array.isArray(dependsOnFlags) ? dependsOnFlags : [],
    butterflyModified: false,
    snapshot: deepClone(state.day)
  };
  if (existingIdx >= 0) {
    entry.id = state.bookmarks[existingIdx].id;
    state.bookmarks[existingIdx] = entry;
  } else {
    state.bookmarks.push(entry);
    state.bookmarks.sort((a, b) => a.clockMinutes - b.clockMinutes);
    if (state.bookmarks.length > 22) {
      state.bookmarks = [state.bookmarks[0], ...state.bookmarks.slice(-21)];
    }
  }
  saveProfile(state);
  return entry;
}

// NON-DESTRUCTIVE REWIND: Saves your current later moment before jumping back,
// so you can ⏩ Jump Forward afterward without redoing unrelated conversations!
export function rewindToBookmark(state, bookmarkId) {
  const bm = state.bookmarks.find((b) => b.id === bookmarkId);
  if (!bm || !bm.snapshot) return null;

  // In Monpazier, preserve the current moment as a future bookmark before jumping backward!
  if (state.act === 'monpazier' && state.day.clockMinutes > bm.clockMinutes) {
    createBookmark(state, `Position sauvegardée (${formatClock(state.day.clockMinutes)})`, false);
  }

  state.day = deepClone(bm.snapshot);
  bm.butterflyModified = false;

  // In the Prologue tutorial, trim later bookmarks cleanly; in Monpazier, KEEP all later bookmarks for ⏩ Jump Forward!
  if (state.act === 'prologue') {
    state.bookmarks = state.bookmarks.filter((b) => b.clockMinutes <= bm.clockMinutes);
  }

  state.rewindCount = (state.rewindCount || 0) + 1;
  saveProfile(state);
  return bm;
}

// JUMP FORWARD (⏩): Snap back to a later bookmark while keeping every unrelated completed scene
// AND carrying forward any newly changed causal flags & physical items from your earlier rewind!
export function jumpForwardToBookmark(state, bookmarkId) {
  const bm = state.bookmarks.find((b) => b.id === bookmarkId);
  if (!bm || !bm.snapshot) return null;

  const currentCausalFlags = {};
  for (const fl of CAUSAL_FLAGS) {
    if (state.day.dayFlags?.[fl] !== undefined) {
      currentCausalFlags[fl] = state.day.dayFlags[fl];
    }
  }
  const currentItems = deepClone(state.day.inventory || []);

  // Restore the future moment (keeping all unrelated completed scenes & progress from that hour!)
  const nextDay = deepClone(bm.snapshot);
  nextDay.dayFlags = { ...(nextDay.dayFlags || {}), ...currentCausalFlags };

  // Merge any newly acquired items into the future bag without duplicating
  const existingItemIds = new Set((nextDay.inventory || []).map((i) => i.id));
  for (const item of currentItems) {
    if (item && item.id && !existingItemIds.has(item.id)) {
      nextDay.inventory.push(item);
      existingItemIds.add(item.id);
    }
  }

  state.day = nextDay;
  bm.butterflyModified = false;
  saveProfile(state);
  return bm;
}

// SELECTIVE BUTTERFLY EFFECT (🦋 Modifié):
// When you alter a causal flag at an earlier hour, propagate it to future bookmarks and flag affected ones!
export function propagateButterflyChange(state, causalFlag, value = true) {
  if (!state || !causalFlag) return 0;
  state.day.dayFlags[causalFlag] = value;
  const nowMin = state.day.clockMinutes;
  let affected = 0;

  for (const bm of state.bookmarks || []) {
    if (bm.clockMinutes > nowMin && bm.snapshot) {
      const prevVal = bm.snapshot.dayFlags?.[causalFlag];
      if (prevVal !== value) {
        bm.snapshot.dayFlags = bm.snapshot.dayFlags || {};
        bm.snapshot.dayFlags[causalFlag] = value;
        // Flag this future bookmark as 🦋 Modifié so the player sees the causal ripple!
        bm.butterflyModified = true;
        affected += 1;
      }
    }
  }
  saveProfile(state);
  return affected;
}

export function transitionPrologueToMonpazier(state) {
  const profile = computeFrenchProfile(state);
  state.chapterCompleted.prologue = true;
  state.sealedPrologueBookmarks = (state.bookmarks || []).map((b) => ({
    timeLabel: b.timeLabel,
    label: b.label,
    locationId: b.locationId
  }));
  state.act = 'monpazier';
  state.uiLang = 'fr';
  state.watchUnlocked = true;
  state.sleepBarrierDiscovered = false;
  state.day = createFreshMonpazierDay();
  state.bookmarks = [];
  createBookmark(state, 'Arrivée Place des Cornières (Jeudi matin)', true);
  saveProfile(state);
  return profile;
}


export function lockChapter1AndSleep(state) {
  const profile = computeFrenchProfile(state);
  state.chapterCompleted.chapter1 = true;
  state.chapterCompleted.chapter1EndedWithSoiree = Boolean(state.day?.dayFlags?.invited_to_soiree);
  state.day.dayFlags.chapter1_slept = true;
  saveProfile(state);
  return profile;
}

export function resetToPrologue(state) {
  state.act = 'prologue';
  state.uiLang = 'en';
  state.watchUnlocked = false;
  state.sleepBarrierDiscovered = false;
  state.day = createFreshPrologueDay();
  state.bookmarks = [];
  state.sealedPrologueBookmarks = [];
  state.memoryNotes = state.memoryNotes.filter((n) => !['code_bastide_1284', 'camille_cousin_gite', 'sylvie_market_tip'].includes(n.id));
  createBookmark(state, 'Morning at Home · Packing for France', true);
  saveProfile(state);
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
    ? cal.openEvaluations.reduce((s, e) => s + (e.score || 0.7), 0) / cal.openEvaluations.length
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
