// Gemini Fenced AI + Google Cloud Chirp 3: HD TTS + Quota Safety Meter + Diagnostics

import { recordError } from './state.js';

const KEY_GEMINI = 'timegame_gemini_key_v1';
const KEY_CLOUD_TTS = 'timegame_cloud_tts_key_v1';
const KEY_VOICE_ENGINE = 'timegame_voice_engine_v1';
const KEY_TTS_QUOTA = 'timegame_cloud_tts_quota_v1';
const KEY_TTS_CAP_ENABLED = 'timegame_cloud_tts_cap_enabled_v1';
const KEY_SPEAKING_RATE = 'timegame_speaking_rate_v1';

export const CLOUD_TTS_MONTHLY_LIMIT = 900000; // 100k safety buffer under Google Cloud 1M free Chirp3-HD tier

// Editable working text model fallback chain
export const TEXT_MODEL_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-helium'
];

export const GEMINI_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts'
];

// 11 Proven Distinct fr-FR Chirp 3: HD Voices (Gender-Strict!)
export const CHIRP3_VOICES = {
  MALE: [
    'fr-FR-Chirp3-HD-Charon',
    'fr-FR-Chirp3-HD-Puck',
    'fr-FR-Chirp3-HD-Fenrir',
    'fr-FR-Chirp3-HD-Orus',
    'fr-FR-Chirp3-HD-Algenib',
    'fr-FR-Chirp3-HD-Enceladus'
  ],
  FEMALE: [
    'fr-FR-Chirp3-HD-Vindemiatrix',
    'fr-FR-Chirp3-HD-Kore',
    'fr-FR-Chirp3-HD-Aoede',
    'fr-FR-Chirp3-HD-Leda',
    'fr-FR-Chirp3-HD-Zephyr'
  ]
};

// Runtime sticky working model & cooldown maps
let stickyTextModel = TEXT_MODEL_CHAIN[0];
const modelCooldowns = new Map(); // model -> expiresAtMs
let cloudTts403Until = 0;

// ==================== SHARED KEY & SETTINGS STORAGE ====================
export function getGeminiKey() {
  return (localStorage.getItem(KEY_GEMINI) || '').trim();
}
export function setGeminiKey(key) {
  localStorage.setItem(KEY_GEMINI, (key || '').trim());
}
export function getCloudTtsKey() {
  return (localStorage.getItem(KEY_CLOUD_TTS) || '').trim();
}
export function setCloudTtsKey(key) {
  localStorage.setItem(KEY_CLOUD_TTS, (key || '').trim());
}
export function getEffectiveCloudTtsKey() {
  return getCloudTtsKey() || getGeminiKey();
}

export function getVoiceEngine() {
  const v = localStorage.getItem(KEY_VOICE_ENGINE);
  return ['cloud', 'device', 'gemini-fast'].includes(v) ? v : 'cloud';
}
export function setVoiceEngine(engine) {
  if (['cloud', 'device', 'gemini-fast'].includes(engine)) {
    localStorage.setItem(KEY_VOICE_ENGINE, engine);
  }
}

export function getSpeakingRate() {
  const n = parseFloat(localStorage.getItem(KEY_SPEAKING_RATE) || '1.0');
  return Number.isFinite(n) ? Math.max(0.5, Math.min(1.8, n)) : 1.0;
}
export function setSpeakingRate(rate) {
  const clamped = Math.max(0.5, Math.min(1.8, Number(rate) || 1.0));
  localStorage.setItem(KEY_SPEAKING_RATE, clamped.toFixed(2));
}

// ==================== MONTHLY CLOUD TTS QUOTA METER ====================
function currentMonthStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getCloudTtsQuota() {
  const month = currentMonthStr();
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY_TTS_QUOTA) || '{}');
    if (parsed.month === month && typeof parsed.chars === 'number') {
      return { month, chars: parsed.chars, limit: CLOUD_TTS_MONTHLY_LIMIT };
    }
  } catch (_) { /* ignore */ }
  const fresh = { month, chars: 0, limit: CLOUD_TTS_MONTHLY_LIMIT };
  localStorage.setItem(KEY_TTS_QUOTA, JSON.stringify({ month, chars: 0 }));
  return fresh;
}

export function addCloudTtsChars(count) {
  const q = getCloudTtsQuota();
  q.chars += Math.max(0, Number(count) || 0);
  localStorage.setItem(KEY_TTS_QUOTA, JSON.stringify({ month: q.month, chars: q.chars }));
  return q;
}

export function resetCloudTtsQuota() {
  const month = currentMonthStr();
  localStorage.setItem(KEY_TTS_QUOTA, JSON.stringify({ month, chars: 0 }));
  return getCloudTtsQuota();
}

export function isCloudTtsCapEnabled() {
  const v = localStorage.getItem(KEY_TTS_CAP_ENABLED);
  return v === null ? true : v === 'true';
}
export function setCloudTtsCapEnabled(enabled) {
  localStorage.setItem(KEY_TTS_CAP_ENABLED, enabled ? 'true' : 'false');
}

// ==================== HARDENED JSON PARSER ====================
export function parseHardenedJson(rawText) {
  if (!rawText || typeof rawText !== 'string') throw new Error('Réponse JSON vide');
  let cleaned = rawText.trim();
  // Strip markdown code fences if present
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('JSON invalide retourné par Gemini');
  }
}

// ==================== GEMINI STRUCTURED JSON CLIENT ====================
async function fetchWithTimeout(url, options, timeoutMs = 10500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateStructuredJson({ systemInstruction, prompt, temperature = 0.5, timeoutMs = 10500 }) {
  const apiKey = getGeminiKey();
  if (!apiKey) {
    throw new Error("Aucune clé API Gemini configurée dans ⚙️ Réglages.");
  }

  const baseSticky = TEXT_MODEL_CHAIN.includes(stickyTextModel) ? stickyTextModel : TEXT_MODEL_CHAIN[0];
  const ordered = [baseSticky, ...TEXT_MODEL_CHAIN.filter((m) => m !== baseSticky)];
  const attempts = [];
  let sawTransient = false;

  const tryPass = async (ignoreCooldown = false) => {
    const now = Date.now();
    for (const model of ordered) {
      if (!ignoreCooldown && (modelCooldowns.get(model) || 0) > now) {
        attempts.push(`${model}: cooldown`);
        sawTransient = true;
        continue;
      }

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const body = {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature,
          responseMimeType: 'application/json'
        }
      };
      if (systemInstruction) {
        body.systemInstruction = { parts: [{ text: systemInstruction }] };
      }

      try {
        const t0 = performance.now();
        const res = await fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }, timeoutMs);

        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          if ([429, 500, 503].includes(res.status)) {
            sawTransient = true;
            modelCooldowns.set(model, Date.now() + 20000);
          }
          const shortMsg = errBody.replace(/\s+/g, ' ').slice(0, 80);
          attempts.push(`${model}: HTTP ${res.status}${shortMsg ? ` (${shortMsg})` : ''}`);
          continue;
        }

        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const data = parseHardenedJson(text);
        stickyTextModel = model;
        modelCooldowns.delete(model);
        return { data, model, latencyMs: Math.round(performance.now() - t0) };
      } catch (err) {
        if (err.name === 'AbortError') {
          sawTransient = true;
          modelCooldowns.set(model, Date.now() + 20000);
          attempts.push(`${model}: timeout`);
        } else {
          attempts.push(`${model}: ${err.message || 'erreur'}`);
        }
      }
    }
    return null;
  };

  // Pass 1: try all active free-tier models
  const firstHit = await tryPass(false);
  if (firstHit) return firstHit;

  // Pass 2: brief 1.2s backoff retry on transient 429/503/timeout bursts
  if (sawTransient) {
    await sleepMs(1200);
    attempts.length = 0;
    const retryHit = await tryPass(true);
    if (retryHit) return retryHit;
  }

  const summary = attempts.length
    ? `Échec après réessai — ${attempts.join(' | ')}`
    : 'Tous les modèles Gemini sont temporairement occupés.';
  const finalErr = new Error(summary);
  recordError(finalErr.message, 'gemini');
  throw finalErr;
}

// ==================== GOOGLE CLOUD CHIRP 3: HD TTS ====================
// CRITICAL: NEVER send pitch on Chirp3-HD voices (returns HTTP 400). Only send speakingRate!
export async function synthesizeCloudTts({ text, voiceName, gender = 'FEMALE', lang = null, speakingRate = 1.0 }) {
  const apiKey = getEffectiveCloudTtsKey();
  if (!apiKey) return { ok: false, reason: 'no_key' };

  if (Date.now() < cloudTts403Until) {
    return { ok: false, reason: 'cooldown_403' };
  }

  const quota = getCloudTtsQuota();
  if (isCloudTtsCapEnabled() && quota.chars + text.length > CLOUD_TTS_MONTHLY_LIMIT) {
    return { ok: false, reason: 'quota_cap' };
  }

  const languageCode = lang || (voiceName && voiceName.startsWith('en-') ? 'en-US' : 'fr-FR');
  const isEn = languageCode.startsWith('en');
  const ssmlGender = gender === 'MALE' ? 'MALE' : 'FEMALE';
  const fallbackChain = isEn
    ? (ssmlGender === 'MALE'
        ? [voiceName || 'en-US-Chirp3-HD-Puck', 'en-US-Chirp3-HD-Puck', 'en-US-Neural2-D', null]
        : [voiceName || 'en-US-Chirp3-HD-Kore', 'en-US-Chirp3-HD-Kore', 'en-US-Neural2-F', null])
    : (ssmlGender === 'MALE'
        ? [voiceName || 'fr-FR-Chirp3-HD-Charon', 'fr-FR-Chirp3-HD-Charon', 'fr-FR-Neural2-D', null]
        : [voiceName || 'fr-FR-Chirp3-HD-Aoede', 'fr-FR-Chirp3-HD-Aoede', 'fr-FR-Neural2-A', null]);

  // Deduplicate chain while preserving order
  const uniqueVoices = [];
  for (const v of fallbackChain) {
    if (!uniqueVoices.includes(v)) uniqueVoices.push(v);
  }

  const rate = Math.max(0.5, Math.min(1.8, Number(speakingRate) || 1.0));
  const url = `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(apiKey)}`;

  for (const candidateVoice of uniqueVoices) {
    const voiceObj = { languageCode, ssmlGender };
    if (candidateVoice) voiceObj.name = candidateVoice;

    // Never include pitch!
    const payload = {
      input: { text },
      voice: voiceObj,
      audioConfig: {
        audioEncoding: 'MP3',
        speakingRate: rate
      }
    };

    try {
      const t0 = performance.now();
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }, 6500);

      if (res.status === 403) {
        cloudTts403Until = Date.now() + 60000;
        recordError('Google Cloud TTS HTTP 403 (API non activée ou clé restreinte). Bascule sur voix locale pendant 60s.', 'tts');
        return { ok: false, reason: 'http_403' };
      }

      if (!res.ok) continue;

      const data = await res.json();
      if (data && data.audioContent) {
        addCloudTtsChars(text.length);
        return {
          ok: true,
          base64: data.audioContent,
          mimeType: 'audio/mpeg',
          usedVoice: candidateVoice || `default-${ssmlGender}`,
          latencyMs: Math.round(performance.now() - t0)
        };
      }
    } catch (_) {
      continue;
    }
  }
  return { ok: false, reason: 'cloud_failed' };
}

// ==================== GEMINI FAST TTS (3.5s CEILING) ====================
export async function synthesizeGeminiTts({ text, voiceShortName = 'Aoede', timeoutMs = 3500 }) {
  const apiKey = getGeminiKey();
  if (!apiKey) return { ok: false, reason: 'no_key' };

  for (const model of GEMINI_TTS_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      contents: [{ parts: [{ text }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voiceShortName }
          }
        }
      }
    };
    try {
      const t0 = performance.now();
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }, timeoutMs);
      if (!res.ok) continue;
      const json = await res.json();
      const inline = json?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
      if (inline && inline.data) {
        return {
          ok: true,
          base64: inline.data,
          mimeType: inline.mimeType || 'audio/pcm',
          usedVoice: `${model}:${voiceShortName}`,
          latencyMs: Math.round(performance.now() - t0)
        };
      }
    } catch (_) {
      continue;
    }
  }
  return { ok: false, reason: 'gemini_tts_failed' };
}

// ==================== FENCED GEMINI LEARNING FEATURES ====================
export async function defineWordWithGemini({ word, sentenceFr }) {
  const systemInstruction = [
    "Tu es un dictionnaire français-anglais concis et moderne pour un apprenant anglophone en France.",
    "Donne la définition exacte en contexte, le lemme, la nature grammaticale en français court (ex. nom, verbe, expression), et une courte note d'usage naturel en anglais.",
    "Retourne STRICTEMENT ce JSON : {\"lemma\":\"...\",\"pos\":\"...\",\"meaning\":\"...\",\"note\":\"...\"}"
  ].join(' ');
  const prompt = `Mot ou expression : "${word}"\nPhrase de contexte : "${sentenceFr || ''}"`;
  const { data } = await generateStructuredJson({ systemInstruction, prompt, temperature: 0.2, timeoutMs: 9000 });
  return {
    word,
    lemma: data.lemma || word,
    pos: data.pos || 'mot',
    meaning: data.meaning || 'Contextual meaning unavailable',
    note: data.note || ''
  };
}

export async function simplifyFrenchLine({ lineFr, speakerName }) {
  const systemInstruction = [
    "Tu reformules une réplique française parlée en français quotidien un peu plus simple et direct (niveau A2/B1), SANS JAMAIS traduire en anglais et SANS perdre les faits ou indices importants.",
    "Retourne STRICTEMENT ce JSON : {\"simpleFr\":\"...\"}"
  ].join(' ');
  const prompt = `Personnage : ${speakerName}\nRéplique originale : "${lineFr}"`;
  const { data } = await generateStructuredJson({ systemInstruction, prompt, temperature: 0.3, timeoutMs: 9000 });
  return data.simpleFr || lineFr;
}

export async function evaluateSpokenOrTypedReply({
  npcName,
  npcRole,
  register,
  npcLastLine,
  playerText,
  sceneContext,
  worldStateBlock = '',
  flaggedWords = [],
  options = []
}) {
  const systemInstruction = [
    "Tu es le moteur d'évaluation bienveillant de français parlé d'un RPG situé en France aujourd'hui (apprenant anglophone B1).",
    "BARÈME IMPORTANT POUR L'APPRENANT : Donne 'best' (vert) dès que la réponse est claire, pertinente, polie dans le bon registre (tu/vous) et compréhensible par un Français — MÊME s'il y a de petites fautes d'accents, d'orthographe ou de genre !",
    "Garde 'good' pour une réponse un peu hésitante/incomplète mais compréhensible, et 'bad' uniquement si c'est hors-sujet, impoli ou incompréhensible.",
    "Propose toujours dans reformulationFr une version encore plus fluide si utile, et explique en anglais encourageant dans toneCoachEn.",
    "IMPORTANT : Ne crée AUCUN nouvel indice d'intrigue. Réponds dans le personnage en 1 à 2 phrases naturelles en français moderne.",
    options.length
      ? "INTENTION : indique dans matchedOption le numéro de l'intention listée la plus proche de ce que le joueur VEUT DIRE (pas de la qualité de son français), ou -1 si aucune ne correspond. Ta réplique replyFr doit être cohérente avec cette intention."
      : '',
    "Retourne STRICTEMENT ce JSON :",
    options.length ? "(ajoute aussi la clé \"matchedOption\": nombre entier)" : '',
    "{\"tier\":\"best|good|bad\",\"score\":0.0,\"levelEstimate\":\"A2|B1|B2\",\"replyFr\":\"...\",\"reformulationFr\":\"...\",\"toneCoachEn\":\"...\",\"glossary\":[{\"surface\":\"...\",\"lemma\":\"...\",\"pos\":\"...\",\"meaning\":\"...\"}]}"
  ].join(' ');

  const prompt = [
    worldStateBlock || '',
    `Personnage : ${npcName} (${npcRole}), registre attendu : ${register}.`,
    `Contexte de scène : ${sceneContext}`,
    `Dernière phrase du PNJ : "${npcLastLine}"`,
    `Réponse du joueur : "${playerText}"`,
    options.length ? `Intentions possibles :\n${options.map((o, i) => `${i}. ${o}`).join('\n')}` : '',
    flaggedWords.length ? `Mots à réutiliser naturellement si possible : ${flaggedWords.slice(0, 4).join(', ')}` : ''
  ].filter(Boolean).join('\n');

  const { data } = await generateStructuredJson({ systemInstruction, prompt, temperature: 0.55, timeoutMs: 10500 });
  return {
    tier: ['best', 'good', 'bad'].includes(data.tier) ? data.tier : 'good',
    score: typeof data.score === 'number' ? Math.max(0, Math.min(1, data.score)) : 0.72,
    levelEstimate: data.levelEstimate || 'B1',
    replyFr: data.replyFr || "D'accord, je vois ce que tu veux dire !",
    reformulationFr: data.reformulationFr || '',
    toneCoachEn: data.toneCoachEn || 'Clear and understandable French response!',
    glossary: Array.isArray(data.glossary) ? data.glossary : [],
    matchedOption: Number.isInteger(data.matchedOption) ? data.matchedOption : -1
  };
}

// ==================== API DIAGNOSTICS (🔌 Tester ma clé API) ====================
export async function runApiDiagnostics(audioManager) {
  const lines = [];
  const geminiKey = getGeminiKey();
  const ttsKey = getEffectiveCloudTtsKey();
  const engine = getVoiceEngine();

  lines.push(`🔎 Test 1/2 : Modèle texte & JSON Gemini…`);
  if (!geminiKey) {
    lines.push(`⚠️ Aucune clé Gemini enregistrée (les scènes prédéfinies restent 100% jouables hors-ligne).`);
  } else {
    try {
      const res = await generateStructuredJson({
        systemInstruction: 'Retourne un JSON simple.',
        prompt: 'Retourne {"ok": true, "greeting": "Prêt pour le voyage en Dordogne !"}',
        temperature: 0.1,
        timeoutMs: 9000
      });
      lines.push(`✅ Texte OK — ${res.model} (${res.latencyMs} ms)`);
      lines.push(`   Réponse : "${res.data?.greeting || 'OK'}"`);
    } catch (e) {
      lines.push(`❌ Texte KO — ${e.message}`);
    }
  }

  lines.push(`\n🔎 Test 2/2 : Moteur vocal actif (${engine})…`);
  const sampleFr = "Bonjour ! Tout est prêt pour demain matin.";
  if (engine === 'device') {
    lines.push(`✅ Voix locale de l'appareil (0 ms · 0 caractère API).`);
    if (audioManager) await audioManager.speak({ text: sampleFr, voiceName: 'fr-FR-Chirp3-HD-Aoede', gender: 'FEMALE', forceRate: 1.0 });
  } else if (engine === 'cloud') {
    if (!ttsKey) {
      lines.push(`⚠️ Aucune clé Cloud TTS / Gemini enregistrée → bascule automatique sur voix locale.`);
    } else {
      const tts = await synthesizeCloudTts({
        text: sampleFr,
        voiceName: 'fr-FR-Chirp3-HD-Aoede',
        gender: 'FEMALE',
        speakingRate: getSpeakingRate()
      });
      if (tts.ok) {
        lines.push(`✅ Chirp 3: HD OK — ${tts.usedVoice} (${tts.latencyMs} ms, ${tts.mimeType})`);
        if (audioManager) await audioManager.playBase64Audio(tts.base64, tts.mimeType);
        lines.push(`🔊 Lecture audio confirmée.`);
      } else {
        lines.push(`⚠️ Cloud TTS indisponible (${tts.reason}) → repli auto sur voix locale fr-FR.`);
      }
    }
  } else {
    const gtts = await synthesizeGeminiTts({ text: sampleFr, voiceShortName: 'Aoede' });
    if (gtts.ok) {
      lines.push(`✅ Gemini TTS OK — ${gtts.usedVoice} (${gtts.latencyMs} ms)`);
      if (audioManager) await audioManager.playBase64Audio(gtts.base64, gtts.mimeType);
    } else {
      lines.push(`⚠️ Gemini TTS indisponible (${gtts.reason}) → repli auto sur voix locale.`);
    }
  }

  return lines.join('\n');
}

// ==================== FENCED OPTIONAL SMALL TALK (☕ PRATIQUE LIBRE) ====================
export async function generateOptionalSmallTalk({
  npcName,
  npcRole,
  personaHint,
  register,
  activity,
  timeLabel,
  worldStateBlock = '',
  recentPhaseHistory = [],
  playerName,
  flaggedWords = []
}) {
  const systemInstruction = [
    "Tu génères une courte ouverture de bavardage optionnel (1 à 2 phrases) en français moderne quotidien à Monpazier (Dordogne).",
    "RÈGLE TEMPORELLE ABSOLUE : Respecte STRICTEMENT le bloc [CURRENT WORLD STATE] ci-dessous (heure actuelle, phase, concert fini ou à venir). Ne parle JAMAIS au futur d'un événement déjà passé !",
    "RÈGLE STRICTE : C'est de la pratique libre (small talk). N'invente AUCUN nouvel indice d'intrigue, aucun secret, aucun rendez-vous.",
    "Reste 100% fidèle à ce que fait le personnage à cette heure-là et termine par une question légère pour faire pratiquer le joueur.",
    "Retourne STRICTEMENT ce JSON : {\"lineFr\":\"...\",\"glossary\":[{\"surface\":\"...\",\"lemma\":\"...\",\"pos\":\"...\",\"meaning\":\"...\"}]}"
  ].join(' ');

  const histLine = recentPhaseHistory.length
    ? `Échanges récents dans cette phase : ${recentPhaseHistory.map((h) => `[${h.time}] ${h.speaker}: ${h.text}`).join(' | ')}`
    : '';

  const prompt = [
    worldStateBlock || `Heure actuelle : ${timeLabel}`,
    `Personnage : ${npcName} (${npcRole}). ${personaHint || ''}`,
    `Registre : ${register || 'vous'}. Activité actuelle : ${activity || 'sur la place'}.`,
    `Prénom du joueur : ${playerName || 'Voyageur'}.`,
    histLine,
    flaggedWords.length ? `Si c'est naturel, glisse un de ces mots à réviser : ${flaggedWords.slice(0, 3).join(', ')}` : ''
  ].filter(Boolean).join('\n');

  const { data } = await generateStructuredJson({ systemInstruction, prompt, temperature: 0.7, timeoutMs: 8500 });
  return {
    lineFr: data.lineFr || `Quelle belle journée à Monpazier, ${playerName || ''} ! Tu profites bien de ta balade ?`,
    glossary: Array.isArray(data.glossary) ? data.glossary : []
  };
}
