// Hybrid Preset-JSON + Fenced Gemini Dialogue & Eavesdrop Engine
// Features: Audio-first hidden text, 🎧 streak, shuffled 3-choice pragmatics, persistent English Nuance Coach,
// Fill-in-the-blank tile challenges, continuous fr-FR 🎤 mic, ✨ Simplifier lifebuoy, & 0/3 spaced repetition.

import {
  evaluateSpokenOrTypedReply,
  simplifyFrenchLine,
  generateOptionalSmallTalk,
  getGeminiKey
} from './api.js';
import { renderPortrait } from './art.js';
import { localizeText } from './localize.js';
import { deriveWorldPhase, getTimeBand } from './clock.js';
import { getNpcDelay, recordAction, setActionSource } from './history.js';
import { getNpcScheduleInWorld } from './painted_world.js';
import {
  renderTappableFrench,
  recordCleanEncounters,
  getActiveFlaggedWords
} from './vocab.js';
import {
  addItem,
  removeItem,
  hasItem,
  addMemoryNote,
  addSeenEvent,
  addLinguisticXp,
  createBookmark,
  propagateButterflyChange,
  applyNpcDelay,
  upsertLead,
  markLeadBlocked,
  markLeadSolved,
  reconcileLeads,
  checkStage1,
  hasMemory,
  pushDialogueLog,
  saveProfile,
  recordError
} from './state.js';

const MOOD_LABELS_FR = {
  warm: 'Chaleureux',
  amused: 'Amusé',
  neutral: 'Neutre',
  guarded: 'Réservé',
  skeptical: 'Sceptique',
  annoyed: 'Agacé',
  surprised: 'Surpris'
};

// Forgiving Levenshtein distance for French tile/typing checks
export function levenshtein(a, b) {
  const s = (a || '').toLowerCase().trim();
  const t = (b || '').toLowerCase().trim();
  const m = s.length, n = t.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function stripAccents(str) {
  return (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function forgivingEquals(a, b) {
  const x = stripAccents(a);
  const y = stripAccents(b);
  if (x === y) return true;
  if (y.length >= 5 && levenshtein(x, y) <= 1) return true;
  return false;
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const STOP_WORDS = new Set('avec vous nous pour dans votre notre mais est une des les pas que qui sur tres bien bonjour merci plait plus tout suis avez peux peut etre cette'.split(' '));
const contentWords = (str) => new Set(stripAccents(str).split(/[^a-z]+/).filter((w) => w.length > 2 && !STOP_WORDS.has(w)));

// Which authored answer is closest to what the player said? Without a clear match, take the neutral one
// so an unusual sentence never costs (or wins) anything by accident.
export function matchChoice(playerText, choices, tier = 'good') {
  const said = contentWords(playerText);
  let best = null;
  let bestScore = 0;
  for (const c of choices) {
    const score = [...contentWords(c.text)].filter((w) => said.has(w)).length;
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return best || choices.find((c) => c.tier === tier) || choices.find((c) => c.tier === 'good') ||
    choices.find((c) => c.tier === 'best') || choices[0];
}

export class DialogueController {
  constructor({ audio, getState, getWorldData, onWordTap, onOpenJournal, onSceneFinished, onCutsceneRequested, onWorldTimeChanged, onLaunchConcert, onTeleportRequested, onWatchNudge, onHudRefresh, onToast }) {
    this.audio = audio;
    this.getState = getState;
    this.getWorldData = getWorldData;
    this.onWordTap = onWordTap;
    this.onOpenJournal = onOpenJournal;
    this.onSceneFinished = onSceneFinished;
    this.onCutsceneRequested = onCutsceneRequested;
    this.onWorldTimeChanged = onWorldTimeChanged;
    this.onLaunchConcert = onLaunchConcert;
    this.onTeleportRequested = onTeleportRequested;
    this.onWatchNudge = onWatchNudge;
    this.pendingWatchNudge = null;
    this.sceneStartClock = null;
    this.pendingLaunchConcert = false;
    this.pendingTeleport = null;
    this.sceneScore = 0;
    this.trippedLandmines = new Set();
    this.pendingCutscene = null;
    this.currentLineLang = 'fr-FR';
    this.onHudRefresh = onHudRefresh;
    this.onToast = onToast;

    this.active = false;
    this.conversationId = 0;
    this.mode = 'scene'; // 'scene' | 'eavesdrop'
    this.currentScene = null;
    this.currentNodeId = null;
    this.currentEavesdrop = null;
    this.eavesdropIdx = 0;

    this.currentLineText = '';
    this.currentSpeakerNpc = null;
    this.currentGlossary = [];
    this.textRevealed = false;
    this.lookedUpThisTurn = new Set();
    this.inputLocked = false;
    this.pendingOpenCallback = null;

    // Continuous fr-FR Web Speech API mic state
    this.recognition = null;
    this.isRecording = false;
    this.finalTranscript = '';

    this.bindControls();
  }

  bindControls() {
    document.getElementById('btn-dlg-replay')?.addEventListener('click', () => this.replayCurrentLine(false));
    document.getElementById('btn-dlg-slow')?.addEventListener('click', () => this.replayCurrentLine(true));
    document.getElementById('btn-dlg-reveal')?.addEventListener('click', () => this.toggleTextVisibility());
    document.getElementById('dlg-hidden-prompt')?.addEventListener('click', () => this.revealText());
    document.getElementById('btn-dlg-simplify')?.addEventListener('click', () => this.handleSimplifyLine());
    document.getElementById('btn-dlg-journal')?.addEventListener('click', () => {
      if (this.onOpenJournal) this.onOpenJournal();
    });
    document.getElementById('btn-dlg-close')?.addEventListener('click', () => this.close(false));

    // Accent chip bar for free typing
    document.getElementById('dlg-accent-bar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.accent-chip');
      if (!btn) return;
      const ch = btn.getAttribute('data-char') || '';
      const input = document.getElementById('dlg-free-input');
      if (!input) return;
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? input.value.length;
      input.value = input.value.slice(0, start) + ch + input.value.slice(end);
      input.focus();
      input.setSelectionRange(start + ch.length, start + ch.length);
    });

    // Continuous fr-FR Mic Toggle
    document.getElementById('btn-mic-toggle')?.addEventListener('click', () => this.toggleMic());
    document.getElementById('btn-free-send')?.addEventListener('click', () => this.submitFreeInput());
  }

  hydrateText(raw, options = {}) {
    return localizeText(raw || '', this.getState(), options);
  }

  applyDialogueBackdrop() {
    const overlay = document.getElementById('dialogue-overlay');
    const bgImg = document.getElementById('dlg-backdrop-img');
    const st = this.getState();
    const world = this.getWorldData();
    const sid = st?.day?.sceneId || world?.startSceneId;
    const sc = world?.scenes?.[sid];
    const band = getTimeBand(st?.day?.clockMinutes ?? 580);
    if (overlay) {
      overlay.setAttribute('data-band', band);
      overlay.setAttribute('data-interior', sc?.isInterior ? 'true' : 'false');
    }
    if (bgImg) {
      const src = sc?.dialogueBackdrop || sc?.bgImage || '';
      if (src) {
        bgImg.src = src;
        bgImg.classList.remove('hidden');
      } else {
        bgImg.classList.add('hidden');
      }
    }
  }

  // ==================== START PRESET SCENE ====================
  startScene(scene) {
    this.stopMic();
    this.audio.stopVoice();
    this.conversationId += 1;
    this.active = true;
    this.mode = 'scene';
    this.currentScene = scene;
    this.currentEavesdrop = null;
    this.pendingCutscene = null;
    this.pendingLaunchConcert = false;
    this.pendingTeleport = null;
    this.pendingWatchNudge = null;
    this.sceneScore = 0;
    this.trippedLandmines = new Set();
    this.sceneStartClock = this.getState()?.day?.clockMinutes ?? 580;
    recordAction(this.getState()?.day);
    setActionSource(scene.id);
    this.inputLocked = false;
    this.applyDialogueBackdrop();

    this.hideNuanceCoach();
    this.hideSimpleBox();
    this.hideFreeInput();

    const overlay = document.getElementById('dialogue-overlay');
    const modeBadge = document.getElementById('dlg-mode-badge');
    const secPortrait = document.getElementById('dlg-portrait-secondary-wrap');
    if (modeBadge) { modeBadge.classList.add('hidden'); modeBadge.classList.remove('badge-optional'); modeBadge.textContent = '👂 Écoute discrète'; }
    if (secPortrait) secPortrait.classList.add('hidden');
    if (overlay) overlay.classList.remove('hidden');

    this.showNode(scene.startNode);
  }

  // ==================== START EAVESDROP (NPC-TO-NPC) ====================
  startEavesdrop(eavesdrop) {
    this.stopMic();
    this.audio.stopVoice();
    this.conversationId += 1;
    this.active = true;
    this.mode = 'eavesdrop';
    this.currentScene = null;
    this.currentEavesdrop = eavesdrop;
    this.eavesdropIdx = 0;
    this.sceneStartClock = this.getState()?.day?.clockMinutes ?? 580;
    this.inputLocked = false;
    this.applyDialogueBackdrop();

    this.hideNuanceCoach();
    this.hideSimpleBox();
    this.hideFreeInput();

    const overlay = document.getElementById('dialogue-overlay');
    const modeBadge = document.getElementById('dlg-mode-badge');
    const secPortrait = document.getElementById('dlg-portrait-secondary-wrap');
    if (modeBadge) modeBadge.classList.remove('hidden');
    if (secPortrait) secPortrait.classList.remove('hidden');
    if (overlay) overlay.classList.remove('hidden');

    this.showEavesdropLine(0);
  }

  showEavesdropLine(idx) {
    const ev = this.currentEavesdrop;
    const world = this.getWorldData();
    const st = this.getState();
    const line = ev.lines[idx];
    if (!line) {
      this.finishEavesdrop();
      return;
    }

    this.eavesdropIdx = idx;
    const npcA = world.npcs[ev.participants[0]];
    const npcB = world.npcs[ev.participants[1]];
    const speaker = world.npcs[line.speaker] || npcA;

    const p1 = document.getElementById('dlg-portrait-primary');
    const p2 = document.getElementById('dlg-portrait-secondary');
    const mA = line.speaker === npcA.id ? (line.mood || 'neutral') : 'neutral';
    const mB = line.speaker === npcB.id ? (line.mood || 'neutral') : 'neutral';
    renderPortrait(p1, npcA.portraitId || npcA.id, mA, line.speaker === npcA.id);
    renderPortrait(p2, npcB.portraitId || npcB.id, mB, line.speaker === npcB.id);
    const p1Cap = document.getElementById('dlg-portrait-primary-caption');
    const p2Cap = document.getElementById('dlg-portrait-secondary-caption');
    if (p1Cap) p1Cap.textContent = `${npcA.name} · ${MOOD_LABELS_FR[mA] || mA}`;
    if (p2Cap) p2Cap.textContent = `${npcB.name} · ${MOOD_LABELS_FR[mB] || mB}`;
    p1?.classList.toggle('dimmed', line.speaker !== npcA.id);
    p2?.classList.toggle('dimmed', line.speaker !== npcB.id);

    const textLine = this.hydrateText(line.text, { speakerNpcId: line.speaker });
    const lineLang = line.lang || speaker.lang || 'fr-FR';
    this.renderSpeakerHeader(speaker, line.mood || 'neutral', lineLang);
    this.presentAudioFirstLine(speaker, textLine, line.glossary || [], true, lineLang);

    const area = document.getElementById('dlg-response-area');
    if (area) {
      area.innerHTML = '';
      const btn = document.createElement('button');
      btn.className = 'btn-primary';
      const isLast = idx >= ev.lines.length - 1;
      const uiEn = st?.uiLang === 'en';
      btn.textContent = isLast ? (uiEn ? '👂 Finish listening' : '👂 Terminer l\'écoute') : (uiEn ? 'Keep listening ▶' : 'Continuer à écouter ▶');
      btn.addEventListener('click', () => {
        if (lineLang.startsWith('fr')) this.recordTurnCompletion(true);
        this.showEavesdropLine(idx + 1);
      });
      area.appendChild(btn);
    }

    pushDialogueLog(st, {
      speaker: speaker.name,
      npcId: speaker.id,
      text: textLine,
      lang: lineLang,
      isPlayer: false,
      isEavesdrop: true
    });
  }

  finishEavesdrop() {
    const ev = this.currentEavesdrop;
    const st = this.getState();
    if (ev) {
      st.day.heardEavesdrops[ev.id] = true;
      if (ev.addsMemory) {
        const added = addMemoryNote(st, ev.addsMemory);
        if (added && this.onToast) {
          this.audio.playSfx('memory');
          this.onToast(`🧠 Mémoire ajoutée : ${ev.addsMemory.title}`, 'memory');
        }
      }
      if (ev.seenSummary) {
        addSeenEvent(st, ev.location || st.day.locationId || 'place', ev.seenSummary);
      }
      addLinguisticXp(st, 10);
      reconcileLeads(st);
      saveProfile(st);
    }
    this.close(true);
  }


  // ==================== TAGGED OPTIONAL SMALL TALK (☕ PRATIQUE LIBRE) ====================
  async startOptionalSmallTalk(npc, activity = '', timeLabel = '') {
    this.stopMic();
    this.audio.stopVoice();
    this.conversationId += 1;
    const myConv = this.conversationId;
    this.active = true;
    this.mode = 'optional_chat';
    this.currentScene = null;
    this.currentEavesdrop = null;
    this.pendingCutscene = null;
    this.pendingLaunchConcert = false;
    this.pendingTeleport = null;
    this.pendingWatchNudge = null;
    this.sceneScore = 0;
    this.trippedLandmines = new Set();
    this.sceneStartClock = this.getState()?.day?.clockMinutes ?? 580;
    this.inputLocked = false;
    this.applyDialogueBackdrop();

    this.hideNuanceCoach();
    this.hideSimpleBox();
    this.hideFreeInput();

    const overlay = document.getElementById('dialogue-overlay');
    const modeBadge = document.getElementById('dlg-mode-badge');
    const secPortrait = document.getElementById('dlg-portrait-secondary-wrap');
    if (secPortrait) secPortrait.classList.add('hidden');
    if (modeBadge) {
      modeBadge.textContent = '☕ Discussion libre · Pratique (Optionnel)';
      modeBadge.classList.add('badge-optional');
      modeBadge.classList.remove('hidden');
    }
    if (overlay) overlay.classList.remove('hidden');

    const st = this.getState();
    const mood = st.day.npcMoods[npc.id] || 'warm';
    const p1 = document.getElementById('dlg-portrait-primary');
    p1?.classList.remove('dimmed');
    renderPortrait(p1, npc.portraitId || npc.id, mood, true);
    const p1Cap = document.getElementById('dlg-portrait-primary-caption');
    if (p1Cap) p1Cap.textContent = `${npc.name} · Pratique libre`;
    this.renderSpeakerHeader(npc, mood, 'fr-FR');

    const area = document.getElementById('dlg-response-area');
    if (area) area.innerHTML = '<div class="field-hint">☕ Préparation d\'un petit bavardage en français…</div>';

    let openingFr = `Quelle belle journée à Monpazier, ${st.displayName || ''} ! Tu profites bien du village ?`;
    let glossary = [];

    if (getGeminiKey()) {
      try {
        const phaseInfo = deriveWorldPhase(st?.day?.clockMinutes ?? 580, st?.day?.dayFlags, st?.day?.triggeredEvents);
        // Filter recent log to only same-phase entries so stale morning/pre-concert turns never bleed into 22:00 chat!
        const recentPhaseHistory = (st.dialogueLog || [])
          .filter((h) => h.npcId === npc.id && (!h.worldPhase || h.worldPhase === phaseInfo.phase))
          .slice(0, 3);
        const res = await generateOptionalSmallTalk({
          npcName: npc.name,
          npcRole: npc.role,
          personaHint: npc.personaHint || '',
          register: npc.register || 'vous',
          activity,
          timeLabel,
          worldStateBlock: phaseInfo.stateBlock,
          recentPhaseHistory,
          playerName: st.displayName,
          flaggedWords: getActiveFlaggedWords(st, 4)
        });
        if (myConv !== this.conversationId || !this.active) return;
        openingFr = res.lineFr;
        glossary = res.glossary || [];
      } catch (_) {
        // Clean offline fallback
      }
    } else {
      const phaseInfo = deriveWorldPhase(st?.day?.clockMinutes ?? 580, st?.day?.dayFlags, st?.day?.triggeredEvents);
      const offlinePrompts = phaseInfo.concertStatus === 'post_concert'
        ? [
            `Quelle belle soirée après ce concert à Saint-Dominique, ${st.displayName || ''} ! Tu as aimé la musique ?`,
            `L'ambiance sur la place sous les lanternes est magique ce soir, non ?`
          ]
        : phaseInfo.concertStatus === 'concert_live'
        ? [
            `Le concert vient de commencer à Saint-Dominique ! Tu vas écouter le trio ?`
          ]
        : [
            `Tu profites bien de ton jeudi à Monpazier, ${st.displayName || ''} ? Qu'est-ce qui te plaît le plus ici ?`,
            `Avec ce beau soleil sur la bastide, c'est agréable de flâner un peu ! Tu as déjà goûté les spécialités du Périgord ?`,
            `Ça fait plaisir de te recroiser ! Tu comptes aller au concert de 19h30 ce soir ?`
          ];
      openingFr = offlinePrompts[Math.floor(Math.random() * offlinePrompts.length)];
    }

    if (myConv !== this.conversationId || !this.active) return;
    this.presentAudioFirstLine(npc, openingFr, glossary, false, 'fr-FR');
    const curPhase = deriveWorldPhase(st?.day?.clockMinutes ?? 580, st?.day?.dayFlags, st?.day?.triggeredEvents).phase;
    pushDialogueLog(st, { speaker: `${npc.name} (☕)`, npcId: npc.id, lang: 'fr-FR', worldPhase: curPhase, text: openingFr, isPlayer: false, isEavesdrop: false });

    if (area) {
      area.innerHTML = '';
      const closeBtn = document.createElement('button');
      closeBtn.className = 'btn-ghost-sm';
      closeBtn.textContent = 'Terminer le bavardage ✓';
      closeBtn.addEventListener('click', () => this.close(false));
      area.appendChild(closeBtn);
    }

    this.openFreeInputBox({
      promptFr: `☕ Bavardage libre avec ${npc.name} (🎤 ou clavier — aucune conséquence sur l'histoire) :`,
      onSubmit: async (playerText) => {
        await this.evaluateAndContinueFreeReply({
          npc,
          npcLineFr: openingFr,
          playerText,
          sceneContext: `Casual optional French small talk with ${npc.name} (${npc.role}) in Monpazier. Activity: ${activity}. No plot clues.`,
          offlineFallbackReply: `Haha, c'est super sympa de discuter avec toi, ${st.displayName || ''} ! Profite bien de ta journée à Monpazier !`,
          fallbackNext: '__END_OPTIONAL__',
          bestNext: '__END_OPTIONAL__',
          badNext: '__END_OPTIONAL__',
          isCalibrationPoint: false
        });
      }
    });
  }

  // ==================== SHOW SCENE NODE ====================
  showNode(nodeId) {
    if (nodeId === '__END_OPTIONAL__') { this.close(false); return; }
    const scene = this.currentScene;
    const world = this.getWorldData();
    const st = this.getState();
    const node = scene?.nodes?.[nodeId];
    if (!node) {
      this.finishScene();
      return;
    }

    this.currentNodeId = nodeId;
    this.inputLocked = false;
    this.hideSimpleBox();
    this.hideFreeInput();

    const npc = world.npcs[scene.npcId];
    const mood = node.mood || st.day.npcMoods[npc.id] || 'neutral';
    st.day.npcMoods[npc.id] = mood;

    // Apply node-level flags / memories immediately on reaching the node
    if (node.setsFlag) st.day.dayFlags[node.setsFlag] = true;
    if (Array.isArray(node.setsFlags)) node.setsFlags.forEach((fl) => { st.day.dayFlags[fl] = true; });
    if (node.causalFlag) propagateButterflyChange(st, node.causalFlag, true);
    if (typeof node.setClockMinutes === 'number') {
      recordAction(st.day);
      st.day.clockMinutes = node.setClockMinutes;
      saveProfile(st);
      if (this.onWorldTimeChanged) this.onWorldTimeChanged();
      if (this.onHudRefresh) this.onHudRefresh();
    }
    if (node.afterSceneTeleport) {
      this.pendingTeleport = node.afterSceneTeleport;
    }
    if (node.triggerCutscene) {
      this.pendingCutscene = node.triggerCutscene;
    }
    const locLead = (l) => ({
      ...l,
      title: localizeText(l.title || '', st),
      summary: localizeText(l.summary || '', st),
      diagnostic: l.diagnostic ? localizeText(l.diagnostic, st) : l.diagnostic,
      rewindHint: l.rewindHint ? localizeText(l.rewindHint, st) : l.rewindHint
    });
    if (node.upsertLead) {
      const ll = locLead(node.upsertLead);
      upsertLead(st, ll);
      reconcileLeads(st);
      if (this.onToast) this.onToast(`🔎 Piste : ${ll.title}`, 'memory');
    }
    if (node.blockLead) {
      markLeadBlocked(st, node.blockLead.id, locLead(node.blockLead));
    }
    if (node.solveLead) {
      const ll = locLead(node.solveLead);
      markLeadSolved(st, ll.id, ll.summary || '', ll.title || '');
      reconcileLeads(st);
      if (this.onToast) this.onToast(`✅ Piste résolue : ${ll.title || ll.id}`, 'good');
    }
    if (node.watchNudge) {
      this.pendingWatchNudge = typeof node.watchNudge === 'string'
        ? localizeText(node.watchNudge, st)
        : { ...node.watchNudge, text: localizeText(node.watchNudge.text || '', st) };
    }
    if (node.removeItem) removeItem(st, node.removeItem);
    if (node.addsItem) {
      const got = addItem(st, node.addsItem);
      if (got && this.onToast) {
        this.audio.playSfx('best');
        this.onToast(`🎒 Reçu : ${node.addsItem.icon} ${node.addsItem.name}`, 'good');
      }
    }
    if (Array.isArray(node.addsMemories)) {
      node.addsMemories.forEach((mObj) => {
        const locM = { ...mObj, title: localizeText(mObj.title || '', st), text: localizeText(mObj.text || '', st), source: localizeText(mObj.source || '', st) };
        addMemoryNote(st, locM);
      });
    }
    if (node.addsMemory) {
      const locMem = {
        ...node.addsMemory,
        title: localizeText(node.addsMemory.title || '', st),
        text: localizeText(node.addsMemory.text || '', st),
        source: localizeText(node.addsMemory.source || '', st)
      };
      const added = addMemoryNote(st, locMem);
      if (added && this.onToast) {
        this.audio.playSfx('memory');
        this.onToast(`🧠 Mémoire ajoutée : ${node.addsMemory.title}`, 'memory');
      }
    }

    const p1 = document.getElementById('dlg-portrait-primary');
    p1?.classList.remove('dimmed');
    renderPortrait(p1, npc.portraitId || npc.id, mood, true);
    const p1Cap = document.getElementById('dlg-portrait-primary-caption');
    if (p1Cap) p1Cap.textContent = `${npc.name} · ${MOOD_LABELS_FR[mood] || mood}`;
    const lineLang = node.lang || npc.lang || 'fr-FR';
    this.renderSpeakerHeader(npc, mood, lineLang);

    const textFr = this.hydrateText(node.text, { speakerNpcId: npc.id });
    this.presentAudioFirstLine(npc, textFr, node.glossary || [], false, lineLang);

    pushDialogueLog(st, {
      speaker: npc.name,
      npcId: npc.id,
      text: textFr,
      lang: lineLang,
      isPlayer: false,
      isEavesdrop: false
    });

    // Render appropriate response mode
    if (node.tileChallenge) {
      this.renderTileChallenge(node.tileChallenge);
    } else if (node.openCheck) {
      this.renderOpenCheck(node.openCheck, npc, textFr);
    } else if (Array.isArray(node.choices) && node.choices.length) {
      this.renderSocialChoices(node.choices, npc, textFr, lineLang);
    } else {
      this.renderContinueButton(node, lineLang);
    }
  }

  renderSpeakerHeader(npc, mood, lang = 'fr-FR') {
    const nameEl = document.getElementById('dlg-speaker-name');
    const roleEl = document.getElementById('dlg-speaker-role');
    const moodEl = document.getElementById('dlg-mood-badge');
    const isEn = String(lang || 'fr-FR').startsWith('en');
    const MOOD_LABELS_EN = { warm: 'Warm', amused: 'Amused', neutral: 'Calm', guarded: 'Thoughtful', skeptical: 'Skeptical', annoyed: 'Annoyed', surprised: 'Surprised' };
    if (nameEl) nameEl.textContent = npc.name;
    if (roleEl) roleEl.textContent = npc.role;
    if (moodEl) moodEl.textContent = isEn ? (MOOD_LABELS_EN[mood] || mood) : (MOOD_LABELS_FR[mood] || mood);
  }

  presentAudioFirstLine(npc, textLine, glossary = [], isEavesdrop = false, lang = 'fr-FR') {
    const isEn = String(lang || 'fr-FR').startsWith('en');
    this.currentSpeakerNpc = npc;
    this.currentLineText = textLine;
    this.currentLineLang = lang || 'fr-FR';
    this.currentGlossary = glossary;
    this.textRevealed = isEn;
    this.lookedUpThisTurn = new Set();

    const promptEl = document.getElementById('dlg-hidden-prompt');
    const frEl = document.getElementById('dlg-french-text');
    const revealBtn = document.getElementById('btn-dlg-reveal');
    const simplifyBtn = document.getElementById('btn-dlg-simplify');
    const slowBtn = document.getElementById('btn-dlg-slow');

    if (isEn) {
      // English lines (Prologue home/barista): display text immediately, hide French-only tools!
      if (promptEl) promptEl.classList.add('hidden');
      if (revealBtn) revealBtn.classList.add('hidden');
      if (simplifyBtn) simplifyBtn.classList.add('hidden');
      if (slowBtn) slowBtn.classList.add('hidden');
      if (frEl) {
        frEl.classList.remove('hidden');
        frEl.textContent = textLine;
      }
    } else {
      // French lines: full audio-first listening, idiom tapping, 🐢 slow, ✨ Simplifier!
      if (promptEl) promptEl.classList.remove('hidden');
      if (revealBtn) revealBtn.classList.remove('hidden');
      if (simplifyBtn) simplifyBtn.classList.remove('hidden');
      if (slowBtn) slowBtn.classList.remove('hidden');
      if (frEl) {
        frEl.classList.add('hidden');
        renderTappableFrench(frEl, textLine, {
          state: this.getState(),
          turnGlossary: glossary,
          onWordTap: (info) => {
            this.lookedUpThisTurn.add(info.key);
            if (this.onWordTap) this.onWordTap(info);
          }
        });
      }
    }

    this.audio.speak({
      text: textLine,
      voiceName: npc.voiceName,
      gender: npc.gender,
      lang: this.currentLineLang,
      slow: false
    });
  }

  replayCurrentLine(slow = false) {
    if (!this.currentLineText || !this.currentSpeakerNpc) return;
    this.audio.speak({
      text: this.currentLineText,
      voiceName: this.currentSpeakerNpc.voiceName,
      gender: this.currentSpeakerNpc.gender,
      lang: this.currentLineLang || 'fr-FR',
      slow
    });
  }

  revealText() {
    if (this.textRevealed) return;
    this.textRevealed = true;
    const st = this.getState();
    // Revealing text resets audio-first listening streak
    st.listenStreak = 0;
    saveProfile(st);
    if (this.onHudRefresh) this.onHudRefresh();

    document.getElementById('dlg-hidden-prompt')?.classList.add('hidden');
    document.getElementById('dlg-french-text')?.classList.remove('hidden');
  }

  toggleTextVisibility() {
    if (this.textRevealed) {
      document.getElementById('dlg-hidden-prompt')?.classList.remove('hidden');
      document.getElementById('dlg-french-text')?.classList.add('hidden');
      this.textRevealed = false;
    } else {
      this.revealText();
    }
  }

  // ==================== ✨ SIMPLIFIER LIFEBUOY (FR -> SIMPLER FR) ====================
  async handleSimplifyLine() {
    if (!this.currentLineText || !this.currentSpeakerNpc) return;
    const box = document.getElementById('dlg-simple-box');
    const txtEl = document.getElementById('dlg-simple-text');
    const btn = document.getElementById('btn-dlg-simplify');
    if (!box || !txtEl) return;

    box.classList.remove('hidden');
    if (!getGeminiKey()) {
      txtEl.textContent = "Ajoute ta clé API Gemini dans ⚙️ Réglages pour activer la reformulation en français plus simple.";
      return;
    }

    if (btn) btn.disabled = true;
    txtEl.textContent = "⏳ Reformulation en français plus simple…";
    try {
      const simple = await simplifyFrenchLine({
        lineFr: this.currentLineText,
        speakerName: this.currentSpeakerNpc.name
      });
      renderTappableFrench(txtEl, simple, {
        state: this.getState(),
        turnGlossary: this.currentGlossary,
        onWordTap: (info) => {
          this.lookedUpThisTurn.add(info.key);
          if (this.onWordTap) this.onWordTap(info);
        }
      });
    } catch (err) {
      txtEl.textContent = `Impossible de simplifier pour le moment (${err.message}).`;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  hideSimpleBox() {
    document.getElementById('dlg-simple-box')?.classList.add('hidden');
  }

  // ==================== PERSISTENT ENGLISH NUANCE COACH ====================
  showNuanceCoach({ tier = 'good', why = '', reformulation = '' }) {
    const box = document.getElementById('dlg-nuance-coach');
    const badge = document.getElementById('coach-badge');
    const refEl = document.getElementById('coach-reformulation');
    const body = document.getElementById('coach-body');
    if (!box || !badge || !body) return;

    box.className = `dlg-nuance-coach tier-${tier}`;
    const labels = {
      best: '✨ Spot-On French Nuance',
      good: '👍 Polite & Clear (Slightly Reserved)',
      bad: '⚠️ Awkward Social Nuance in Context'
    };
    badge.textContent = labels[tier] || labels.good;
    if (refEl) {
      refEl.textContent = reformulation ? `Natural phrasing: « ${reformulation} »` : '';
    }
    body.textContent = why || '';
    box.classList.remove('hidden');
  }

  hideNuanceCoach() {
    document.getElementById('dlg-nuance-coach')?.classList.add('hidden');
  }

  // ==================== AUDIO-FIRST STREAK & SPACED REPETITION ====================
  recordTurnCompletion(countTowardStreak = true) {
    const st = this.getState();
    st.calibration.totalNpcTurns = (st.calibration.totalNpcTurns || 0) + 1;

    if (countTowardStreak && !this.textRevealed) {
      st.listenStreak = (st.listenStreak || 0) + 1;
      st.calibration.audioFirstAnswers = (st.calibration.audioFirstAnswers || 0) + 1;
      if (st.listenStreak > (st.bestListenStreak || 0)) {
        st.bestListenStreak = st.listenStreak;
      }
    }

    // Organic spaced repetition: words in the line NOT looked up advance mastery toward 3/3
    const newlyMastered = recordCleanEncounters(st, this.currentLineText, this.lookedUpThisTurn);
    if (newlyMastered.length && this.onToast) {
      this.onToast(`🌟 Mot maîtrisé : ${newlyMastered.join(', ')}`, 'good');
    }

    saveProfile(st);
    if (this.onHudRefresh) this.onHudRefresh();
  }

  // ==================== 3-CHOICE SUBTLE SOCIAL PRAGMATICS ====================
  // Everything a choice does to the world. Used by clicked, typed and spoken answers alike.
  applyChoiceEffects(choice) {
    const st = this.getState();
    choice.run?.(); // living-village conversations
    if (choice.setsFlag) st.day.dayFlags[choice.setsFlag] = true;
    if (typeof choice.sceneScoreDelta === 'number') this.sceneScore += choice.sceneScoreDelta;
    if (choice.launchConcert) this.pendingLaunchConcert = true;
    if (choice.tripsLandmine) this.trippedLandmines.add(choice.tripsLandmine);
    if (choice.removeItem) removeItem(st, choice.removeItem);
    if (choice.delayNpc && choice.delayNpc.npcId) {
      const rippled = applyNpcDelay(st, choice.delayNpc.npcId, choice.delayNpc.minutes || 15);
      if (rippled > 0 && this.onToast) {
        this.onToast(`🦋 Emploi du temps décalé (${rippled} moment(s) modifié(s))`, 'memory');
      }
    }
    if (choice.upsertLead) {
      upsertLead(st, this.localizeLead(choice.upsertLead));
    }
    if (choice.solveLead) {
      const ll = this.localizeLead(choice.solveLead);
      markLeadSolved(st, ll.id, ll.summary || '', ll.title || '');
    }
    if (choice.causalFlag) {
      const rippled = propagateButterflyChange(st, choice.causalFlag, true);
      if (rippled > 0 && this.onToast) {
        this.onToast(`🦋 Effet papillon : ${rippled} moment(s) plus tard dans la journée ont été modifiés !`, 'memory');
      }
    }
    if (choice.addsItem) {
      const got = addItem(st, choice.addsItem);
      if (got && this.onToast) {
        this.audio.playSfx('best');
        this.onToast(`🎒 Reçu : ${choice.addsItem.icon} ${choice.addsItem.name}`, 'good');
      }
    }
    if (choice.addsMemory) {
      const added = addMemoryNote(st, this.localizeLead(choice.addsMemory));
      if (added && this.onToast) {
        this.audio.playSfx('memory');
        this.onToast(`🧠 Mémoire ajoutée : ${choice.addsMemory.title}`, 'memory');
      }
    }
  }

  localizeLead(obj) {
    const st = this.getState();
    return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, k !== 'id' && typeof v === 'string' ? localizeText(v, st) : v]));
  }

  renderSocialChoices(choices, npc, npcLineFr, lineLang = 'fr-FR') {
    const isEn = String(lineLang || 'fr-FR').startsWith('en');
    const area = document.getElementById('dlg-response-area');
    if (!area) return;
    area.innerHTML = '';
    const st = this.getState();

    // Filter choices by requiresMemory if specified
    const eligible = choices.filter((c) => {
      if (c.requiresMemory && !hasMemory(st, c.requiresMemory)) return false;
      if (c.requiresNotMemory && hasMemory(st, c.requiresNotMemory)) return false;
      if (c.requiresFlag && !st?.day?.dayFlags?.[c.requiresFlag]) return false;
      if (c.requiresNotFlag && st?.day?.dayFlags?.[c.requiresNotFlag]) return false;
      if (c.requiresItem && !hasItem(st, c.requiresItem)) return false;
      if (typeof c.afterMinutes === 'number' && st.day.clockMinutes < c.afterMinutes) return false;
      return true;
    });
    const shuffled = shuffleArray(eligible);

    shuffled.forEach((choice) => {
      const btn = document.createElement('button');
      btn.className = 'choice-btn';
      if (choice.isMemoryChoice) btn.classList.add('choice-memory');

      if (choice.isMemoryChoice) {
        const tag = document.createElement('span');
        tag.className = 'choice-memory-tag';
        tag.textContent = '🧠 Mémoire';
        btn.appendChild(tag);
      }
      btn.appendChild(document.createTextNode(this.hydrateText(choice.text, { speakerNpcId: npc.id, isChoice: true })));

      btn.addEventListener('click', () => {
        if (this.inputLocked) return;
        this.inputLocked = true;
        const myConv = this.conversationId;

        btn.classList.add(`choice-${choice.tier}`);
        area.querySelectorAll('button').forEach((b) => { b.disabled = true; });

        if (!isEn) {
          this.recordTurnCompletion(true);
          this.audio.playSfx(choice.tier);
          if (choice.tier === 'best') {
            st.calibration.nuanceBest += 1;
            st.day.npcRapport[npc.id] = (st.day.npcRapport[npc.id] || 0) + 2;
            addLinguisticXp(st, 18);
          } else if (choice.tier === 'good') {
            st.calibration.nuanceGood += 1;
            st.day.npcRapport[npc.id] = (st.day.npcRapport[npc.id] || 0) + 1;
            addLinguisticXp(st, 12);
          } else {
            st.calibration.nuanceBad += 1;
            st.day.npcRapport[npc.id] = (st.day.npcRapport[npc.id] || 0) - 2;
            addLinguisticXp(st, 6);
          }
        } else {
          this.audio.playSfx('tap');
        }

        pushDialogueLog(st, {
          speaker: st.displayName,
          npcId: null,
          lang: lineLang,
          text: this.hydrateText(choice.text, { speakerNpcId: npc.id, isChoice: true }),
          isPlayer: true,
          isEavesdrop: false
        });

        this.applyChoiceEffects(choice);
        if (choice.why) {
          this.showNuanceCoach({ tier: choice.tier, why: choice.why });
        } else {
          this.hideNuanceCoach();
        }

        setTimeout(() => {
          if (myConv !== this.conversationId || !this.active) return;
          this.showNode(choice.next);
        }, 520);
      });

      area.appendChild(btn);
    });

    // Optional 🎤 Répondre à l'oral toggle on French MCQ turns!
    if (isEn) return;
    const subRow = document.createElement('div');
    subRow.className = 'dlg-sub-actions';
    const speakBtn = document.createElement('button');
    speakBtn.className = 'btn-ghost-sm';
    speakBtn.textContent = '🎤 Répondre librement à l\'oral / écrit';
    speakBtn.addEventListener('click', () => {
      this.openFreeInputBox({
        promptFr: `Réponds librement à ${npc.name} (en gardant le registre « ${npc.register} ») :`,
        onSubmit: async (playerText) => {
          await this.evaluateAndContinueFreeReply({
            npc,
            npcLineFr,
            playerText,
            sceneContext: `Conversation with ${npc.name} (${npc.role}).`,
            choices: eligible
          });
        }
      });
    });
    subRow.appendChild(speakBtn);
    area.appendChild(subRow);
  }

  // ==================== FILL-IN-THE-BLANK WORD TILE CHALLENGE ====================
  renderTileChallenge(tc) {
    const area = document.getElementById('dlg-response-area');
    if (!area) return;
    area.innerHTML = '';

    const box = document.createElement('div');
    box.className = 'tile-box';

    const prompt = document.createElement('div');
    prompt.className = 'tile-prompt';
    prompt.textContent = tc.promptFr;
    box.appendChild(prompt);

    const parts = tc.template.split('___');
    const filled = new Array(tc.answers.length).fill(null);

    const sentEl = document.createElement('div');
    sentEl.className = 'tile-sentence';

    const bankEl = document.createElement('div');
    bankEl.className = 'tile-bank';
    const shuffledBank = shuffleArray(tc.bank);

    const renderSlots = () => {
      sentEl.innerHTML = '';
      parts.forEach((part, idx) => {
        sentEl.appendChild(document.createTextNode(part));
        if (idx < tc.answers.length) {
          const slot = document.createElement('span');
          slot.className = 'tile-slot';
          slot.textContent = filled[idx] || '______';
          slot.addEventListener('click', () => {
            if (!filled[idx]) return;
            filled[idx] = null;
            renderSlots();
            renderBank();
          });
          sentEl.appendChild(slot);
        }
      });
    };

    const renderBank = () => {
      bankEl.innerHTML = '';
      shuffledBank.forEach((word) => {
        const chip = document.createElement('button');
        chip.className = 'tile-chip';
        chip.textContent = word;
        if (filled.includes(word)) chip.classList.add('used');
        chip.addEventListener('click', () => {
          const emptyIdx = filled.indexOf(null);
          if (emptyIdx === -1) return;
          filled[emptyIdx] = word;
          this.audio.playSfx('tap');
          renderSlots();
          renderBank();
        });
        bankEl.appendChild(chip);
      });
    };

    renderSlots();
    renderBank();
    box.appendChild(sentEl);
    box.appendChild(bankEl);

    const actions = document.createElement('div');
    actions.className = 'dlg-sub-actions';

    const submitBtn = document.createElement('button');
    submitBtn.className = 'btn-primary';
    submitBtn.textContent = '✅ Valider ma phrase';
    submitBtn.addEventListener('click', () => {
      if (filled.some((x) => !x)) {
        if (this.onToast) this.onToast('Remplis tous les trous avant de valider !');
        return;
      }
      const allCorrect = tc.answers.every((ans, idx) => forgivingEquals(filled[idx], ans));
      const fullSentence = parts.reduce((acc, p, i) => acc + p + (filled[i] || ''), '');
      const st = this.getState();

      this.recordTurnCompletion(true);
      pushDialogueLog(st, { speaker: st.displayName, npcId: null, text: fullSentence, isPlayer: true, isEavesdrop: false });

      if (allCorrect) {
        this.audio.playSfx('best');
        addLinguisticXp(st, 22);
        this.showNuanceCoach({ tier: 'best', why: tc.whyBest || 'Natural French phrasing!' });
        this.showNode(tc.next);
      } else {
        this.audio.playSfx('bad');
        this.showNuanceCoach({
          tier: 'bad',
          reformulation: parts.reduce((acc, p, i) => acc + p + (tc.answers[i] || ''), ''),
          why: `Almost! ${tc.whyBest || 'Try swapping the missing words and submit again, or click Continuer.'}`
        });
        // Allow retry OR continue smoothly
        const skipBtn = document.createElement('button');
        skipBtn.className = 'btn-secondary';
        skipBtn.textContent = 'Continuer quand même ▶';
        skipBtn.addEventListener('click', () => this.showNode(tc.next));
        if (!actions.querySelector('.btn-skip-tile')) {
          skipBtn.classList.add('btn-skip-tile');
          actions.appendChild(skipBtn);
        }
      }
    });

    actions.appendChild(submitBtn);
    box.appendChild(actions);
    area.appendChild(box);
  }

  // ==================== OPEN-ENDED / SPOKEN CALIBRATION CHECKPOINT ====================
  renderOpenCheck(oc, npc, npcLineFr) {
    const area = document.getElementById('dlg-response-area');
    if (area) {
      area.innerHTML = '';
      const skipWrap = document.createElement('div');
      skipWrap.className = 'dlg-sub-actions';
      const hint = document.createElement('span');
      hint.className = 'field-hint';
      hint.textContent = '💡 Astuce : parle librement avec 🎤 ou écris une phrase simple en français.';
      skipWrap.appendChild(hint);
      area.appendChild(skipWrap);
    }

    this.openFreeInputBox({
      promptFr: oc.promptFr,
      onSubmit: async (playerText) => {
        await this.evaluateAndContinueFreeReply({
          npc,
          npcLineFr,
          playerText,
          sceneContext: oc.sceneContext,
          offlineFallbackReply: oc.offlineFallbackReply,
          fallbackNext: oc.next,
          bestNext: oc.next,
          badNext: oc.next,
          isCalibrationPoint: true,
          badLandmine: oc.badLandmine || null
        });
      }
    });
  }

  openFreeInputBox({ promptFr, onSubmit }) {
    const wrap = document.getElementById('dlg-free-input-wrap');
    const promptEl = document.getElementById('dlg-free-prompt');
    const input = document.getElementById('dlg-free-input');
    const status = document.getElementById('dlg-mic-status');
    if (!wrap || !input) return;

    this.pendingOpenCallback = onSubmit;
    if (promptEl) promptEl.textContent = promptFr || 'Réponds en français :';
    input.value = '';
    this.finalTranscript = '';
    if (status) status.textContent = '';
    wrap.classList.remove('hidden');
    input.focus();
  }

  hideFreeInput() {
    this.stopMic();
    this.pendingOpenCallback = null;
    document.getElementById('dlg-free-input-wrap')?.classList.add('hidden');
  }

  async submitFreeInput() {
    const input = document.getElementById('dlg-free-input');
    const sendBtn = document.getElementById('btn-free-send');
    if (!input || !this.pendingOpenCallback) return;
    this.stopMic();
    const text = input.value.trim();
    if (!text) {
      if (this.onToast) this.onToast('Écris ou dicte une petite phrase en français d\'abord !');
      return;
    }
    const cb = this.pendingOpenCallback;
    this.pendingOpenCallback = null;
    if (sendBtn) sendBtn.disabled = true;
    try {
      await cb(text);
    } finally {
      if (sendBtn) sendBtn.disabled = false;
    }
  }

  async evaluateAndContinueFreeReply({
    npc,
    npcLineFr,
    playerText,
    sceneContext,
    offlineFallbackReply,
    fallbackNext,
    bestNext,
    badNext,
    isCalibrationPoint = false,
    badLandmine = null,
    choices = null
  }) {
    const st = this.getState();
    const myConv = this.conversationId;
    this.hideFreeInput();

    this.recordTurnCompletion(true);
    pushDialogueLog(st, { speaker: st.displayName, npcId: null, text: playerText, isPlayer: true, isEavesdrop: false });

    const area = document.getElementById('dlg-response-area');
    if (area) area.innerHTML = '<div class="field-hint">⏳ Réaction en cours…</div>';

    if (!getGeminiKey()) {
      // Clean offline path (never dead-ends without an API key)
      this.audio.playSfx('best');
      addLinguisticXp(st, 20);
      if (isCalibrationPoint) {
        st.calibration.openEvaluations.push({ score: 0.72, levelEstimate: 'B1', excerpt: playerText.slice(0, 60) });
        saveProfile(st);
      }
      const wordCount = (playerText || '').trim().split(/\s+/).filter(Boolean).length;
      const offlineTier = wordCount >= 3 ? 'best' : 'good';
      if (offlineTier === 'best') { st.calibration.nuanceBest += 1; this.sceneScore += 2; }
      else { st.calibration.nuanceGood += 1; this.sceneScore += 1; }
      this.showNuanceCoach({
        tier: offlineTier,
        why: offlineTier === 'best'
          ? 'Great job expressing yourself in French! (Add a Gemini API key in ⚙️ Réglages for live AI reformulations.)'
          : 'Good start! Try writing a full short sentence in French next time.'
      });
      if (choices) {
        this.followChoice(matchChoice(playerText, choices));
      } else if (offlineFallbackReply) {
        this.presentAudioFirstLine(npc, offlineFallbackReply, [], false);
        this.renderContinueButton({ next: fallbackNext });
      } else {
        this.showNode(fallbackNext);
      }
      return;
    }

    try {
      const phaseInfo = deriveWorldPhase(st?.day?.clockMinutes ?? 580, st?.day?.dayFlags, st?.day?.triggeredEvents);
      const ev = await evaluateSpokenOrTypedReply({
        npcName: npc.name,
        npcRole: npc.role,
        register: npc.register,
        npcLastLine: npcLineFr,
        playerText,
        sceneContext,
        worldStateBlock: phaseInfo.stateBlock,
        flaggedWords: getActiveFlaggedWords(st, 5),
        options: (choices || []).map((c) => this.hydrateText(c.text, { speakerNpcId: npc.id, isChoice: true }))
      });
      if (myConv !== this.conversationId || !this.active) return;

      this.audio.playSfx(ev.tier);
      if (ev.tier === 'best') this.sceneScore += 2;
      else if (ev.tier === 'good') this.sceneScore += 1;
      else if (ev.tier === 'bad' && badLandmine) this.trippedLandmines.add(badLandmine);
      addLinguisticXp(st, ev.tier === 'best' ? 24 : ev.tier === 'good' ? 16 : 10);
      if (isCalibrationPoint) {
        st.calibration.openEvaluations.push({
          score: ev.score,
          levelEstimate: ev.levelEstimate,
          excerpt: playerText.slice(0, 60)
        });
        saveProfile(st);
      }

      this.showNuanceCoach({
        tier: ev.tier,
        reformulation: ev.reformulationFr,
        why: ev.toneCoachEn
      });

      let targetNext = ev.tier === 'best' ? bestNext : ev.tier === 'bad' ? badNext : fallbackNext;
      if (choices) {
        const picked = choices[ev.matchedOption] || matchChoice(playerText, choices, ev.tier);
        this.applyChoiceEffects(picked);
        targetNext = picked.next;
      }
      this.presentAudioFirstLine(npc, ev.replyFr, ev.glossary || [], false);
      pushDialogueLog(st, { speaker: npc.name, npcId: npc.id, text: ev.replyFr, isPlayer: false, isEavesdrop: false });
      this.renderContinueButton({ next: targetNext });
    } catch (err) {
      if (myConv !== this.conversationId || !this.active) return;
      recordError(`Évaluation libre: ${err.message}`, 'dialogue');
      this.showNuanceCoach({
        tier: 'good',
        why: 'Your French reply was logged! (Gemini was briefly busy, continuing the scene smoothly.)'
      });
      if (choices) this.followChoice(matchChoice(playerText, choices));
      else this.showNode(fallbackNext);
    }
  }

  followChoice(choice) {
    this.applyChoiceEffects(choice);
    this.showNode(choice.next);
  }

  // ==================== CONTINUOUS fr-FR WEB SPEECH API MIC ====================
  toggleMic() {
    if (this.isRecording) {
      this.stopMic();
    } else {
      this.startMic();
    }
  }

  startMic() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const status = document.getElementById('dlg-mic-status');
    const btn = document.getElementById('btn-mic-toggle');
    const input = document.getElementById('dlg-free-input');

    if (!SpeechRec) {
      if (status) status.textContent = "⚠️ Dictée vocale non prise en charge par ce navigateur (fonctionne sur Chrome).";
      return;
    }

    this.audio.stopVoice();
    this.audio.duckBgm(true);

    try {
      const rec = new SpeechRec();
      rec.lang = 'fr-FR';
      // CRITICAL FIX: continuous + interimResults so Chrome never cuts off after a 3-word pause!
      rec.continuous = true;
      rec.interimResults = true;

      this.finalTranscript = input && input.value.trim() ? `${input.value.trim()} ` : '';
      this.isRecording = true;
      this.recognition = rec;

      if (btn) {
        btn.classList.add('recording');
        btn.textContent = '🔴';
      }
      if (status) status.textContent = '🎙️ Écoute en français… Appuie sur 🔴 pour arrêter quand tu as fini.';

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            this.finalTranscript += piece + ' ';
          } else {
            interim += piece;
          }
        }
        if (input) {
          input.value = (this.finalTranscript + interim).trim();
        }
      };

      rec.onerror = (e) => {
        if (e.error !== 'no-speech' && e.error !== 'aborted') {
          if (status) status.textContent = `⚠️ Micro : ${e.error}`;
        }
      };

      rec.onend = () => {
        this.isRecording = false;
        this.recognition = null;
        this.audio.duckBgm(false);
        if (btn) {
          btn.classList.remove('recording');
          btn.textContent = '🎤';
        }
        if (status && status.textContent.startsWith('🎙️')) {
          status.textContent = '✅ Dictée terminée — tu peux corriger le texte ou cliquer sur 📨 Envoyer.';
        }
      };

      rec.start();
    } catch (err) {
      this.stopMic();
      if (status) status.textContent = `⚠️ Erreur micro : ${err.message}`;
    }
  }

  stopMic() {
    if (this.recognition) {
      try { this.recognition.stop(); } catch (_) {}
      this.recognition = null;
    }
    this.isRecording = false;
    this.audio.duckBgm(false);
    const btn = document.getElementById('btn-mic-toggle');
    if (btn) {
      btn.classList.remove('recording');
      btn.textContent = '🎤';
    }
  }

  // ==================== CONTINUE & FINISH ====================
  renderContinueButton(node, lineLang = 'fr-FR') {
    const area = document.getElementById('dlg-response-area');
    if (!area) return;
    area.innerHTML = '';
    const st = this.getState();
    const isEn = String(lineLang || 'fr-FR').startsWith('en') || st?.uiLang === 'en';
    const btn = document.createElement('button');
    btn.className = 'btn-primary';
    btn.textContent = node.end
      ? (isEn ? 'Finish conversation ✓' : 'Terminer la discussion ✓')
      : (isEn ? 'Continue ▶' : 'Continuer ▶');
    btn.addEventListener('click', () => {
      if (!node.end) {
        if (!String(lineLang || 'fr-FR').startsWith('en')) this.recordTurnCompletion(false);
        let targetNode = node.next;
        if (node.branchByFlag) {
          const bf = node.branchByFlag;
          targetNode = st?.day?.dayFlags?.[bf.flag] ? bf.ifTrue : bf.ifFalse;
        } else if (node.branchByStage1Check) {
          // Strict 4-Pillar Stage 1 After-Party Invite Gate (20:45 · Place des Cornières)
          const b1 = node.branchByStage1Check;
          const flags = st?.day?.dayFlags || {};
          const { marcCrashes, taliaReady, concertSaved, aperoReady } = checkStage1(flags);
          console.debug('[Stage1 Invite Check]', { marcCrashes, taliaReady, concertSaved, aperoReady });

          if (marcCrashes) targetNode = b1.marcCrashNode;
          else if (!taliaReady) targetNode = b1.taliaVetoNode;
          else if (!concertSaved) targetNode = b1.concertFailNode;
          else if (!aperoReady) targetNode = b1.aperoFailNode;
          else targetNode = b1.winNode;
        } else if (node.branchByCourtyardCheck) {
          // Stage 2 Courtyard Boss Fight Evaluation (Élodie Friday Date)
          const b2 = node.branchByCourtyardCheck;
          const flags = st?.day?.dayFlags || {};
          const trippedArt = this.trippedLandmines.has('art');
          const trippedGuard = this.trippedLandmines.has('guard');
          const trippedTell = this.trippedLandmines.has('tell');
          const hasPrereqs = Boolean(flags.saw_julien_encore && flags.courtyard_served_apero);
          console.debug('[Stage2 Courtyard Boss Check]', { trippedArt, trippedGuard, trippedTell, hasPrereqs });

          if (trippedArt) targetNode = b2.failArtNode;
          else if (trippedGuard) targetNode = b2.failGuardNode;
          else if (trippedTell) targetNode = b2.failTellNode;
          else if (!hasPrereqs) targetNode = b2.failPrereqNode;
          else targetNode = b2.winDateNode;
        }
        this.showNode(targetNode);
      } else {
        if (!String(lineLang || 'fr-FR').startsWith('en')) this.recordTurnCompletion(false);
        this.finishScene();
      }
    });
    area.appendChild(btn);
  }

  finishScene() {
    const scene = this.currentScene;
    const st = this.getState();
    if (scene) {
      const endNode = scene.nodes?.[this.currentNodeId];
      if (endNode?.keepRepeatable) {
        delete st.day.completedScenes[scene.id];
      } else {
        st.day.completedScenes[scene.id] = true;
      }
      if (scene.setsFlag) st.day.dayFlags[scene.setsFlag] = true;
      if (scene.addsItem) {
        const added = addItem(st, scene.addsItem);
        if (added && this.onToast) {
          this.audio.playSfx('best');
          this.onToast(`🎒 Reçu : ${scene.addsItem.icon} ${scene.addsItem.name}`, 'good');
        }
      }
      // Standard 5-minute conversation jump in Monpazier (unless overridden by scene.advancesMinutes or setClockMinutes)
      const jumpMins = typeof scene.advancesMinutes === 'number'
        ? scene.advancesMinutes
        : (st.act === 'monpazier' ? 5 : 0);
      if (jumpMins > 0) {
        const t0 = typeof this.sceneStartClock === 'number' ? this.sceneStartClock : st.day.clockMinutes;
        const t1 = Math.min(23 * 60 + 50, st.day.clockMinutes + jumpMins);
        recordAction(st.day, t0);

        // Organic Delay Rule: If the NPC you were talking to had a scheduled departure inside (t0, t1],
        // holding them in conversation makes them miss that trigger and depart late right after the 5-min jump!
        if (st.act === 'monpazier' && scene.npcId) {
          const npcObj = this.getWorldData()?.npcs?.[scene.npcId];
          if (npcObj && Array.isArray(npcObj.schedule)) {
            const slot = getNpcScheduleInWorld(npcObj, t0, st);
            const departAt = slot ? slot.end + getNpcDelay(st.day, npcObj.id, t0) : null;
            const missedDeparture = departAt !== null && departAt >= t0 && departAt <= t1;
            if (missedDeparture) {
              applyNpcDelay(st, npcObj.id, jumpMins);
              console.debug(`[OrganicDelay] Held ${npcObj.id} past departure during chat -> +${jumpMins}m delay`);
            }
          }
        }

        st.day.clockMinutes = t1;
        if (this.onWorldTimeChanged) this.onWorldTimeChanged();
      }
      if (scene.forceClockMinAtLeast && st.day.clockMinutes < scene.forceClockMinAtLeast) {
        st.day.clockMinutes = scene.forceClockMinAtLeast;
      }
      if (scene.bookmarkLabel) {
        createBookmark(st, scene.bookmarkLabel, false, scene.dependsOnFlags || []);
      }
      // Auto-mark courtyard_mingled once player hands over the apéro and mingles with the circle
      if (st?.day?.dayFlags?.courtyard_served_apero && (st.day.dayFlags.courtyard_talia_icebreak || st.day.dayFlags.courtyard_chatted_julien || st.day.completedScenes?.lucas_soiree || st.day.completedScenes?.sabine_soiree)) {
        if (!st.day.dayFlags.courtyard_mingled) {
          st.day.dayFlags.courtyard_mingled = true;
          if (this.onToast) this.onToast(localizeText("✨ Élodie t'a remarqué à la table d'apéro — elle t'attend sur le banc sous les guirlandes !", st), 'good');
        }
      }
      reconcileLeads(st);
      saveProfile(st);
    }
    this.close(true);
  }

  close(completed = false) {
    this.stopMic();
    this.audio.stopVoice();
    this.conversationId += 1;
    this.active = false;
    this.pendingOpenCallback = null;
    const cut = this.pendingCutscene;
    const doConcert = this.pendingLaunchConcert;
    const tp = this.pendingTeleport;
    const nudge = this.pendingWatchNudge;
    recordAction(this.getState()?.day);
    setActionSource(null);
    this.pendingCutscene = null;
    this.pendingLaunchConcert = false;
    this.pendingTeleport = null;
    this.pendingWatchNudge = null;
    document.getElementById('dialogue-overlay')?.classList.add('hidden');
    if (tp && this.onTeleportRequested) {
      this.onTeleportRequested(tp);
    }
    if (this.onSceneFinished) this.onSceneFinished(completed);
    if (cut && this.onCutsceneRequested) {
      this.onCutsceneRequested(cut, nudge);
    } else {
      if (nudge && this.onWatchNudge) this.onWatchNudge(nudge);
      if (doConcert && this.onLaunchConcert) this.onLaunchConcert();
    }
  }
}
