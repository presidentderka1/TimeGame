// Persistent 3-profile save engine (v9 — Phase B Clockwork Engine):
// Prologue -> Airplane -> Monpazier (Physical Transit, NPC Delays, Leads/Pistes, Smart Jump-Forward "Snap Before Trigger")

import { formatClock } from './clock.js';
import { localizeText } from './localize.js';

export const SCHEMA_VERSION = 10;
export const PROFILE_IDS = ['profile_1', 'profile_2', 'profile_3'];
const ACTIVE_PROFILE_KEY = 'timegame_active_profile';
const ERROR_LOG_KEY = 'timegame_error_log_v1';
const MAX_ERRORS = 25;

export const CAUSAL_FLAGS = [
  'tipped_off_marc',
  'marc_derailed',
  'warned_lucas',
  'helped_henri_delivery',
  'returned_julien_capo',
  'mathilde_delayed',
  'benoit_delayed',
  'bought_cabecou',
  'got_claire_tourte',
  'elodie_first_awkward',
  'elodie_warm_intro',
  'elodie_impressed_poetry',
  'sabine_moved_cart',
  'sabine_exhibition_clue',
  'talia_artisan_shot',
  'impressed_talia',
  'talia_unimpressed',
  'talia_vouches',
  'invited_to_soiree',
  'concert_attended',
  'saw_julien_encore',
  'courtyard_mingled',
  'elodie_date_agreed',
  'ch1_evening_complete',
  'marc_overheard_cafe',
  'capo_at_sabine',
  'benoit_bought_cabecou',
  'claire_sold_out',
  'sabine_rapport',
  'courtyard_served_apero',
  'courtyard_chatted_julien',
  'courtyard_talia_icebreak',
  'elodie_morning_departed',
  'elodie_midday_departed',
  'elodie_evening_left',
  'elodie_courtyard_left',
  'julien_left_cafe',
  'marc_detour_rsj',
  'marc_left_gate_cafe',
  'mathilde_left_carreyrou',
  'mathilde_handed_capo'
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
  return `timegame_save_${profileId}_v10`;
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
    npcDelays: {},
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
    npcDelays: {},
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

export function createDefaultSave(
  profileId,
  displayName = '',
  phoneticName = '',
  pace = 'normal',
  playerGender = 'male',
  romancePreference = 'women',
  heroOutfit = 'travel'
) {
  return {
    schemaVersion: SCHEMA_VERSION,
    profileId,
    initialized: Boolean(displayName),
    displayName: displayName || 'Traveler',
    phoneticName: phoneticName || '',
    playerGender: playerGender === 'female' ? 'female' : 'male',
    romancePreference: romancePreference === 'men' ? 'men' : 'women',
    heroOutfit: ['travel', 'market', 'evening'].includes(heroOutfit) ? heroOutfit : 'travel',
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
    leads: [], // Persistent across rewinds: [{ id, title, status: 'active'|'blocked'|'solved', summary, diagnostic, rewindHint, timeWindow }]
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
    playerGender: raw.playerGender === 'female' ? 'female' : 'male',
    romancePreference: raw.romancePreference === 'men' ? 'men' : 'women',
    heroOutfit: ['travel', 'market', 'evening'].includes(raw.heroOutfit) ? raw.heroOutfit : 'travel',
    act,
    uiLang: act === 'monpazier' ? 'fr' : (raw.uiLang === 'fr' ? 'fr' : 'en'),
    watchUnlocked: act === 'monpazier' ? true : Boolean(raw.watchUnlocked),
    chapterCompleted: { ...base.chapterCompleted, ...(raw.chapterCompleted || {}) },
    flaggedVocab: { ...base.flaggedVocab, ...(raw.flaggedVocab || {}) },
    memoryNotes: Array.isArray(raw.memoryNotes) ? raw.memoryNotes : [],
    leads: Array.isArray(raw.leads) ? raw.leads : [],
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
      npcDelays: { ...(rawDay.npcDelays || {}) },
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
      const prevV9 = localStorage.getItem(`timegame_save_${profileId}_v9`);
      if (prevV9) {
        return hydrateSave(JSON.parse(prevV9), profileId);
      }
      const prev = localStorage.getItem(`timegame_save_${profileId}_v8`) ||
                   localStorage.getItem(`timegame_save_${profileId}_v7`) ||
                   localStorage.getItem(`timegame_save_${profileId}_v5`) ||
                   localStorage.getItem(`timegame_save_${profileId}_v4`);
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

let _pendingSaveState = null;
let _saveDebounceTimer = null;

export function flushSaveNow(explicitState = null) {
  const target = explicitState || _pendingSaveState;
  if (_saveDebounceTimer) {
    clearTimeout(_saveDebounceTimer);
    _saveDebounceTimer = null;
  }
  _pendingSaveState = null;
  if (!target || !target.profileId) return;
  try {
    target.updatedAt = Date.now();
    localStorage.setItem(profileStorageKey(target.profileId), JSON.stringify(target));
  } catch (e) {
    recordError(`Écriture sauvegarde: ${e.message}`);
  }
}

export function saveProfile(state, immediate = false) {
  if (!state || !state.profileId) return;
  if (immediate) {
    flushSaveNow(state);
    return;
  }
  _pendingSaveState = state;
  if (!_saveDebounceTimer) {
    _saveDebounceTimer = setTimeout(() => flushSaveNow(), 180);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flushSaveNow());
  window.addEventListener('beforeunload', () => flushSaveNow());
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

// ==================== LEADS (🔎 PISTES) — PERSISTENT ACROSS REWINDS ====================
export function upsertLead(state, { id, title, status = 'active', summary = '', diagnostic = '', rewindHint = '', timeWindow = '' }) {
  if (!state || !id) return null;
  if (!Array.isArray(state.leads)) state.leads = [];
  const idx = state.leads.findIndex((l) => l.id === id);
  const prev = idx >= 0 ? state.leads[idx] : {};
  const next = {
    id,
    title: title || prev.title || id,
    status: ['active', 'blocked', 'solved'].includes(status) ? status : (prev.status || 'active'),
    summary: summary || prev.summary || '',
    diagnostic: diagnostic !== undefined ? diagnostic : (prev.diagnostic || ''),
    rewindHint: rewindHint || prev.rewindHint || '',
    timeWindow: timeWindow || prev.timeWindow || '',
    updatedAt: formatClock(state.day?.clockMinutes ?? 580)
  };
  if (idx >= 0) {
    state.leads[idx] = next;
  } else {
    state.leads.unshift(next);
  }
  saveProfile(state);
  return next;
}

export function markLeadBlocked(state, id, info = {}) {
  return upsertLead(state, { ...info, id, status: 'blocked' });
}

export function markLeadSolved(state, id, summary = '', title = '') {
  return upsertLead(state, { id, title, status: 'solved', summary, diagnostic: '' });
}

// CENTRAL LEAD RECONCILER (Fixes orphaned / multi-step leads across ALL orders & rewinds!)
export function reconcileLeads(state) {
  if (!state || state.act !== 'monpazier') return;
  if (!Array.isArray(state.leads)) state.leads = [];
  const f = state.day?.dayFlags || {};
  const cs = state.day?.completedScenes || {};

  // Self-heal repeatable/multi-step scenes so existing saves are NEVER stuck in Optional Small Talk before turning in!
  if (!f.talia_vouches && cs.talia_afternoon_photo_quest) {
    delete cs.talia_afternoon_photo_quest;
  }
  if (!f.bought_cabecou && cs.nadia_fromagerie) {
    delete cs.nadia_fromagerie;
  }
  // Self-heal courtyard_mingled for existing saves where player already served the apéro & mingled in the soirée!
  const servedOrEmpty = Boolean(
    f.courtyard_served_apero ||
    cs.claire_soiree ||
    (f.invited_to_soiree && f.bought_cabecou && !hasInv('plateau_cabecou'))
  );
  if (servedOrEmpty) {
    f.courtyard_served_apero = true;
  }
  const mingledWithFriends = Boolean(
    f.courtyard_talia_icebreak ||
    f.courtyard_chatted_julien ||
    cs.talia_soiree ||
    cs.julien_soiree ||
    cs.lucas_soiree ||
    cs.sabine_soiree
  );
  if (f.courtyard_served_apero && mingledWithFriends) {
    f.courtyard_mingled = true;
  }
  if (!f.courtyard_mingled && cs.elodie_soiree_too_fast) {
    delete cs.elodie_soiree_too_fast;
  }
  if (f.talia_vouches) {
    f.impressed_talia = true;
    delete f.talia_unimpressed;
  }
  const inv = state.day?.inventory || [];
  const hasInv = (id) => inv.some((i) => i.id === id);
  const loc = (s) => localizeText(s, state);

  const findLead = (id) => state.leads.find((l) => l.id === id);
  const removeLead = (id) => {
    const idx = state.leads.findIndex((l) => l.id === id);
    if (idx >= 0) state.leads.splice(idx, 1);
  };
  const setLead = (id, patch) => {
    const existing = findLead(id);
    if (existing) {
      Object.assign(existing, patch, { updatedAt: formatClock(state.day?.clockMinutes ?? 580) });
    } else {
      state.leads.unshift({
        id,
        title: patch.title || id,
        status: patch.status || 'active',
        summary: patch.summary || '',
        diagnostic: patch.diagnostic || '',
        rewindHint: patch.rewindHint || '',
        timeWindow: patch.timeWindow || '',
        updatedAt: formatClock(state.day?.clockMinutes ?? 580)
      });
    }
  };

  // Merge redundant legacy lead_cabecou_saved into lead_apero_pairing
  if (findLead('lead_cabecou_saved')) {
    removeLead('lead_cabecou_saved');
    if (!findLead('lead_apero_pairing')) {
      setLead('lead_apero_pairing', {
        title: loc("Réunir le duo préféré d'Élodie avant midi"),
        status: 'active',
        timeWindow: 'Avant 11h45 / 12h00'
      });
    }
  }

  // 1. Apéro Pairing Lead (Nadia's Cabécou + Claire's warm rye tourte — works in ANY order!)
  const gotCabecou = Boolean(f.bought_cabecou || hasInv('plateau_cabecou') || f.courtyard_served_apero);
  const gotTourte = Boolean(f.got_claire_tourte || hasInv('tourte_seigle') || f.courtyard_served_apero);
  if (gotCabecou && gotTourte) {
    if (findLead('lead_apero_pairing') || findLead('lead_apero_missing') || gotCabecou) {
      setLead('lead_apero_pairing', {
        title: loc("Duo d'apéro préféré d'Élodie prêt !"),
        status: 'solved',
        summary: '✅ Cabécou aux noix de chez Nadia · ✅ Tourte de seigle chaude de Claire — prêt pour la soirée !',
        diagnostic: '',
        rewindHint: ''
      });
    }
    if (findLead('lead_apero_missing')) removeLead('lead_apero_missing');
  } else if (findLead('lead_apero_pairing') || findLead('lead_apero_missing') || gotCabecou || gotTourte) {
    const checkCab = gotCabecou ? '✅ Cabécou aux noix (Nadia)' : '⬜ Cabécou aux noix chez Nadia (avant 11h45)';
    const checkPain = gotTourte ? '✅ Tourte de seigle chaude (Claire)' : '⬜ Tourte de seigle chaude chez Claire (avant 12h00)';
    if (findLead('lead_apero_pairing')) {
      setLead('lead_apero_pairing', {
        title: loc("Réunir le duo préféré d'Élodie avant midi"),
        status: 'active',
        summary: `${checkCab} · ${checkPain}`,
        timeWindow: 'Avant 11h45 / 12h00'
      });
    }
    if (findLead('lead_apero_missing')) {
      const m = findLead('lead_apero_missing');
      m.summary = `${checkCab} · ${checkPain}`;
    }
  }

  // 2. Marc Neutralization (clears blocked lead_marc_crash)
  if ((f.marc_derailed || f.warned_lucas) && !f.tipped_off_marc) {
    if (findLead('lead_marc_crash')) {
      setLead('lead_marc_crash', {
        title: 'Marc neutralisé avant 11h15 !',
        status: 'solved',
        summary: "Marc n'a pas entendu Lucas parler de la cour privée — la soirée est en sécurité.",
        diagnostic: '',
        rewindHint: ''
      });
    }
  }

  // 3. Talia 2-Step Photo Favor + Veto Reconciliation
  const stepCart = Boolean(f.sabine_moved_cart);
  const stepArtisan = Boolean(f.talia_artisan_shot);
  if (f.talia_vouches) {
    if (findLead('lead_talia_favor') || findLead('lead_talia_veto')) {
      setLead('lead_talia_favor', {
        title: 'Talia est conquise et te soutient ce soir !',
        status: 'solved',
        summary: "✅ Chariot de Sabine déplacé · ✅ Cliché d'artisan Rue St-Jacques — Talia appuie ton invitation !",
        diagnostic: '',
        rewindHint: ''
      });
    }
    if (findLead('lead_talia_veto')) removeLead('lead_talia_veto');
  } else if (findLead('lead_talia_favor')) {
    const c1 = stepCart ? '✅ Chariot de Sabine rentré' : '⬜ Demander poliment à Sabine de rentrer son chariot (Rue ND)';
    const c2 = stepArtisan ? "✅ Piste d'artisan (Claire 15h00)" : '⬜ Trouver un artisan au travail (demander à Mathilde ou Claire)';
    setLead('lead_talia_favor', {
      status: 'active',
      summary: `${c1} · ${c2}`
    });
  }

  // 4. Concert Pillars (Henri crates + Julien capo + 19:30 concert)
  const gotHenri = Boolean(f.helped_henri_delivery);
  const gotCapo = Boolean(f.returned_julien_capo);
  const gotConcert = Boolean(f.concert_attended);
  if (gotCapo && findLead('lead_julien_capo')) {
    setLead('lead_julien_capo', {
      title: 'Capodastre rendu à Julien avant 14h30 !',
      status: 'solved',
      summary: loc("Julien pourra jouer son morceau surprise en rappel pour Élodie au concert de 19h30 !"),
      diagnostic: '',
      rewindHint: ''
    });
  }
  if (gotHenri && gotCapo && gotConcert) {
    if (findLead('lead_concert_fail')) {
      setLead('lead_concert_fail', {
        title: 'Concert de 19h30 réussi avec rappel surprise !',
        status: 'solved',
        summary: '✅ Caisses sono d’Henri · ✅ Capodastre de Julien · ✅ Rappel acoustique à Saint-Dominique.',
        diagnostic: '',
        rewindHint: ''
      });
    }
  } else if (findLead('lead_concert_fail')) {
    const p1 = gotHenri ? '✅ Caisses d’Henri (11h15)' : '⬜ Aider Henri à Porte Notre-Dame (11h15)';
    const p2 = gotCapo ? '✅ Capodastre de Julien' : '⬜ Rendre le capodastre de Julien avant 14h30';
    const p3 = gotConcert ? '✅ Concert 19h30' : '⬜ Assister au concert à 19h30';
    findLead('lead_concert_fail').summary = `${p1} · ${p2} · ${p3}`;
  }

  // 5. Stage 1 Invite & Courtyard Boss Leads
  if (f.invited_to_soiree) {
    ['lead_invite_denied', 'lead_marc_crash', 'lead_talia_veto', 'lead_concert_fail', 'lead_apero_missing'].forEach((id) => {
      const ld = findLead(id);
      if (ld && ld.status === 'blocked') removeLead(id);
    });
  }
  if (f.elodie_date_agreed) {
    ['lead_courtyard_elodie', 'lead_courtyard_art', 'lead_courtyard_guard', 'lead_courtyard_tell', 'lead_courtyard_prereq'].forEach((id) => {
      if (findLead(id)) removeLead(id);
    });
    setLead('lead_win_elodie', {
      title: loc("Rendez-vous confirmé demain matin avec Élodie !"),
      status: 'solved',
      summary: loc("Élodie a dit oui : café sous les arcades demain matin, puis balade vers le Château de Biron !"),
      diagnostic: '',
      rewindHint: ''
    });
  } else if (f.courtyard_mingled && findLead('lead_courtyard_elodie')) {
    setLead('lead_courtyard_elodie', {
      title: loc("Rejoins Élodie sur le banc sous les guirlandes"),
      status: 'active',
      summary: loc("✅ Apéro servi & tour du groupe fait — Élodie t'attend dehors sur le banc près de la bougie !")
    });
  }
}

// ==================== BOOKMARKS, NON-DESTRUCTIVE REWIND & SMART JUMP-FORWARD ====================
export function createBookmark(state, label, force = false, dependsOnFlags = []) {
  const clock = Math.round(state.day.clockMinutes);
  const loc = state.day.sceneId || state.day.locationId || 'home';
  const existingIdx = state.bookmarks.findIndex(
    (b) => Math.abs(b.clockMinutes - clock) <= 1 && b.locationId === loc && !force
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
    if (state.bookmarks.length > 26) {
      state.bookmarks = [state.bookmarks[0], ...state.bookmarks.slice(-25)];
    }
  }
  saveProfile(state);
  return entry;
}

export function rewindToBookmark(state, bookmarkId) {
  const bm = state.bookmarks.find((b) => b.id === bookmarkId);
  if (!bm || !bm.snapshot) return null;

  if (state.act === 'monpazier' && state.day.clockMinutes > bm.clockMinutes + 1) {
    createBookmark(state, `Retour au présent (${formatClock(state.day.clockMinutes)})`, false);
  }

  state.day = deepClone(bm.snapshot);
  if (!state.day.npcDelays) state.day.npcDelays = {};
  bm.butterflyModified = false;

  if (state.act === 'prologue') {
    state.bookmarks = state.bookmarks.filter((b) => b.clockMinutes <= bm.clockMinutes);
  }

  state.rewindCount = (state.rewindCount || 0) + 1;
  reconcileLeads(state);
  flushSaveNow(state);
  return bm;
}

// SMART JUMP-FORWARD ("SNAP BEFORE TRIGGER"):
// Jumps forward toward a later bookmark, carrying newly changed causal flags, items, and NPC delays.
// If any causal trigger window between now and the target bookmark was affected by your earlier change,
// snaps cleanly RIGHT BEFORE that trigger window so you never overshoot it!
export function previewJumpForward(state, bookmarkId, worldData = null) {
  const bm = state.bookmarks.find((b) => b.id === bookmarkId);
  if (!bm || !bm.snapshot) return null;

  const curMin = Math.round(state.day.clockMinutes);
  const targetMin = Math.round(bm.clockMinutes);

  const currentCausalFlags = {};
  const changedFlags = new Set();
  for (const fl of CAUSAL_FLAGS) {
    const curVal = state.day.dayFlags?.[fl];
    const snapVal = bm.snapshot.dayFlags?.[fl];
    if (curVal !== undefined) currentCausalFlags[fl] = curVal;
    if (Boolean(curVal) !== Boolean(snapVal)) changedFlags.add(fl);
  }

  const currentDelays = deepClone(state.day.npcDelays || {});
  const changedDelayNpcs = new Set();
  const snapDelays = bm.snapshot.npcDelays || {};
  for (const nid of new Set([...Object.keys(currentDelays), ...Object.keys(snapDelays)])) {
    if ((currentDelays[nid] || 0) !== (snapDelays[nid] || 0)) {
      changedDelayNpcs.add(nid);
    }
  }

  // Only snap before genuine downstream convergence triggers that still need player interaction!
  let snappedTrigger = null;
  if (state.act === 'monpazier' && worldData && Array.isArray(worldData.causalTriggerWindows) && (changedFlags.size > 0 || changedDelayNpcs.size > 0 || bm.butterflyModified)) {
    const candidates = worldData.causalTriggerWindows
      .filter((w) => w.snapMinutes > curMin && w.snapMinutes < targetMin)
      .sort((a, b) => a.snapMinutes - b.snapMinutes);
    for (const w of candidates) {
      if (Array.isArray(w.skipIfAnyFlag) && w.skipIfAnyFlag.some((fl) => Boolean(currentCausalFlags[fl]))) continue;
      if (w.skipIfFlag && currentCausalFlags[w.skipIfFlag]) continue;
      const flagHit = (w.watchFlags || []).some((fl) => changedFlags.has(fl));
      const npcHit = (w.watchNpcs || []).some((nid) => changedDelayNpcs.has(nid));
      if (flagHit || npcHit) {
        snappedTrigger = w;
        break;
      }
    }
  }

  // Always return the player to where they originally jumped back FROM (or the convergence scene if snapping)!
  const origScene = bm.snapshot.sceneId || bm.locationId || 'place_cornieres';
  const targetSceneId = (snappedTrigger && snappedTrigger.targetSceneId) ? snappedTrigger.targetSceneId : origScene;
  const targetX = (snappedTrigger && typeof snappedTrigger.targetX === 'number') ? snappedTrigger.targetX : bm.snapshot.heroX;
  const targetY = (snappedTrigger && typeof snappedTrigger.targetY === 'number') ? snappedTrigger.targetY : bm.snapshot.heroY;

  return {
    bookmark: bm,
    snappedTrigger,
    destMinutes: snappedTrigger ? snappedTrigger.snapMinutes : targetMin,
    destLabel: snappedTrigger ? snappedTrigger.label : bm.label,
    targetSceneId,
    targetX,
    targetY,
    currentCausalFlags,
    currentDelays
  };
}

export function jumpForwardToBookmark(state, bookmarkId, worldData = null) {
  const plan = previewJumpForward(state, bookmarkId, worldData);
  if (!plan) return null;
  const { bookmark: bm, snappedTrigger, currentCausalFlags, currentDelays, targetSceneId, targetX, targetY } = plan;

  const currentItems = deepClone(state.day.inventory || []);
  const nextDay = deepClone(bm.snapshot);
  nextDay.dayFlags = { ...(nextDay.dayFlags || {}), ...currentCausalFlags };
  nextDay.npcDelays = { ...(nextDay.npcDelays || {}), ...currentDelays };

  // Reconcile default negative rail flags if the player intervened earlier on this loop!
  if (nextDay.dayFlags.marc_derailed || nextDay.dayFlags.warned_lucas) {
    delete nextDay.dayFlags.marc_overheard_cafe;
  }
  if (nextDay.dayFlags.bought_cabecou || nextDay.dayFlags.benoit_delayed) {
    delete nextDay.dayFlags.benoit_bought_cabecou;
  }
  if (nextDay.dayFlags.got_claire_tourte) {
    delete nextDay.dayFlags.claire_sold_out;
  }
  if (nextDay.dayFlags.returned_julien_capo) {
    delete nextDay.dayFlags.capo_at_sabine;
  }

  const existingItemIds = new Set((nextDay.inventory || []).map((i) => i.id));
  for (const item of currentItems) {
    if (item && item.id && !existingItemIds.has(item.id)) {
      nextDay.inventory.push(item);
      existingItemIds.add(item.id);
    }
  }

  // Explicitly restore the original return location & hero position (never leave player where they fixed an earlier event!)
  nextDay.sceneId = targetSceneId;
  nextDay.locationId = targetSceneId;
  if (typeof targetX === 'number') nextDay.heroX = targetX;
  if (typeof targetY === 'number') nextDay.heroY = targetY;

  if (snappedTrigger) {
    nextDay.clockMinutes = snappedTrigger.snapMinutes;
    const evThresholds = new Map((worldData?.worldEvents || []).map((e) => [e.id, e.triggerMinutes]));
    nextDay.triggeredEvents = (nextDay.triggeredEvents || []).filter(
      (eid) => (evThresholds.get(eid) ?? 0) <= snappedTrigger.snapMinutes
    );
  } else {
    bm.butterflyModified = false;
  }

  state.day = nextDay;
  reconcileLeads(state);
  flushSaveNow(state);
  return { bookmark: bm, snappedTrigger, sceneId: targetSceneId, heroX: nextDay.heroX, heroY: nextDay.heroY };
}

// SELECTIVE BUTTERFLY EFFECT (🦋 Modifié): propagates causal flag changes to future bookmarks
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
        bm.butterflyModified = true;
        affected += 1;
      }
    }
  }
  saveProfile(state);
  return affected;
}

// ORGANIC NPC SCHEDULE DELAY (e.g. holding an NPC in conversation past their departure, or sending Marc on a detour!)
export function applyNpcDelay(state, npcId, deltaMinutes = 5) {
  if (!state || !npcId || !deltaMinutes) return 0;
  if (!state.day.npcDelays) state.day.npcDelays = {};
  const nextVal = Math.max(0, (state.day.npcDelays[npcId] || 0) + deltaMinutes);
  state.day.npcDelays[npcId] = nextVal;

  const nowMin = state.day.clockMinutes;
  let affected = 0;
  for (const bm of state.bookmarks || []) {
    if (bm.clockMinutes > nowMin && bm.snapshot) {
      bm.snapshot.npcDelays = bm.snapshot.npcDelays || {};
      if ((bm.snapshot.npcDelays[npcId] || 0) !== nextVal) {
        bm.snapshot.npcDelays[npcId] = nextVal;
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
  state.chapterCompleted.chapter1ElodieDate = Boolean(state.day?.dayFlags?.elodie_date_agreed);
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
  state.leads = [];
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

export function removeItem(state, itemId) {
  if (!state?.day?.inventory || !itemId) return false;
  const before = state.day.inventory.length;
  state.day.inventory = state.day.inventory.filter((i) => i.id !== itemId);
  if (state.day.inventory.length !== before) {
    saveProfile(state);
    return true;
  }
  return false;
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
