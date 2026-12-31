// Single-Channel Audio Manager: Chirp 3: HD + IndexedDB Cache + Preloading + Phonetic Guard + Web Audio Ambient

import {
  getVoiceEngine,
  getSpeakingRate,
  synthesizeCloudTts,
  synthesizeGeminiTts
} from './api.js';

const IDB_NAME = 'timegame_voice_cache_v1';
const IDB_STORE = 'clips';
const BGM_VOL_KEY = 'timegame_bgm_vol_v1';

// Gender-strict on-device voice matcher (Android / ChromeOS / macOS / Windows fr-FR voices)
const MALE_VOICE_HINTS = ['frb', 'frd', 'thomas', 'henri', 'paul', 'nicolas', 'alain', 'daniel', 'mathieu', 'antoine', 'claude', 'remy', 'rémy', 'male', 'homme'];
const FEMALE_VOICE_HINTS = ['fra', 'frc', 'amélie', 'amelie', 'audrey', 'denise', 'hortense', 'julie', 'léa', 'lea', 'céline', 'celine', 'virginie', 'claire', 'brigitte', 'marie', 'female', 'femme'];

function openVoiceDb() {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
}

async function idbGet(key) {
  const db = await openVoiceDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
}

async function idbSet(key, val) {
  const db = await openVoiceDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch (_) {
      resolve();
    }
  });
}

function pcmBase64ToWavDataUrl(base64, sampleRate = 24000) {
  const bin = atob(base64);
  const pcmLen = bin.length;
  const buf = new ArrayBuffer(44 + pcmLen);
  const view = new DataView(buf);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmLen, true);
  const bytes = new Uint8Array(buf, 44);
  for (let i = 0; i < pcmLen; i++) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([buf], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.bgmGain = null;
    this.bgmOscs = [];
    this.bgmAudioEl = null;
    this.bgmTrackId = null;
    this.bgmVolume = this.loadBgmVolume();
    this.activeVoiceEl = null;
    this.activeBlobUrl = null;
    this.playSessionId = 0;
    this.preloadGen = 0;
    this.inFlightFetches = new Map();
    this.playerDisplayName = '';
    this.playerPhoneticName = '';
    this.onPreloadProgress = null;
    this.onQuotaChanged = null;
  }

  loadBgmVolume() {
    const n = parseFloat(localStorage.getItem(BGM_VOL_KEY) || '0.35');
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.35;
  }

  setBgmVolume(vol) {
    this.bgmVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    localStorage.setItem(BGM_VOL_KEY, this.bgmVolume.toFixed(2));
    this.applyBgmGain(this.bgmVolume, 0.2);
  }

  setPlayerNamePronunciation(displayName, phoneticName) {
    this.playerDisplayName = (displayName || '').trim();
    this.playerPhoneticName = (phoneticName || '').trim();
  }

  applyPhoneticSubstitution(text) {
    if (!text) return '';
    if (!this.playerDisplayName || !this.playerPhoneticName) return text;
    if (this.playerDisplayName.toLowerCase() === this.playerPhoneticName.toLowerCase()) return text;
    const escaped = this.playerDisplayName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`\\b${escaped}\\b`, 'gi');
    return text.replace(rx, this.playerPhoneticName);
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.setValueAtTime(this.bgmVolume * 0.14, this.ctx.currentTime);
        this.bgmGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  // ==================== PLACEHOLDER WEB AUDIO AMBIENT + BGM DUCKING ====================
  startAmbient(band = 'morning') {
    this.unlock();
    if (!this.ctx || !this.bgmGain) return;
    if (this.bgmTrackId === band && this.bgmOscs.length) return;
    this.stopAmbient();
    this.bgmTrackId = band;

    // Gentle warm acoustic chord frequencies per time of day (placeholder until Chapter 1 soundtrack pass)
    const chords = {
      morning: [261.63, 329.63, 392.00, 493.88],   // Cmaj7 warm sunlit
      afternoon: [293.66, 369.99, 440.00, 523.25], // D7/9 bright café
      sunset: [220.00, 261.63, 329.63, 392.00],    // Am7 golden hour
      night: [196.00, 246.94, 293.66, 369.99]      // Gmaj7 calm night
    };
    const freqs = chords[band] || chords.morning;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, this.ctx.currentTime);
    filter.connect(this.bgmGain);

    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.5, this.ctx.currentTime);
      g.gain.setValueAtTime(idx === 0 ? 0.28 : 0.14, this.ctx.currentTime);
      osc.connect(g);
      g.connect(filter);
      osc.start();
      this.bgmOscs.push({ osc, g });
    });
    this.applyBgmGain(this.bgmVolume, 0.6);
  }

  stopAmbient() {
    this.bgmOscs.forEach(({ osc }) => {
      try { osc.stop(); osc.disconnect(); } catch (_) {}
    });
    this.bgmOscs = [];
    if (this.bgmAudioEl) {
      try { this.bgmAudioEl.pause(); } catch (_) {}
      this.bgmAudioEl = null;
    }
  }

  applyBgmGain(targetVol, rampSec = 0.22) {
    if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, now);
      this.bgmGain.gain.linearRampToValueAtTime(Math.max(0.0001, targetVol * 0.14), now + rampSec);
    }
    if (this.bgmAudioEl) {
      this.bgmAudioEl.volume = Math.max(0, Math.min(1, targetVol));
    }
  }

  duckBgm(isDucked) {
    const target = isDucked ? this.bgmVolume * 0.22 : this.bgmVolume;
    this.applyBgmGain(target, 0.18);
  }

  // ==================== CRISP UI & REWIND SFX ====================
  playSfx(type = 'tap') {
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const playTone = (freq, start, dur, vol = 0.08, wave = 'sine') => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = wave;
      o.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(vol, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(start);
      o.stop(start + dur + 0.02);
    };

    if (type === 'best') {
      playTone(523.25, now, 0.16, 0.09, 'triangle');
      playTone(659.25, now + 0.08, 0.22, 0.09, 'triangle');
    } else if (type === 'good') {
      playTone(440, now, 0.16, 0.07, 'sine');
    } else if (type === 'bad') {
      playTone(235, now, 0.18, 0.08, 'sawtooth');
      playTone(196, now + 0.1, 0.22, 0.07, 'sawtooth');
    } else if (type === 'memory') {
      playTone(587.33, now, 0.14, 0.08, 'sine');
      playTone(880.0, now + 0.09, 0.26, 0.08, 'sine');
    } else if (type === 'rewind') {
      [784, 659, 523, 392, 523].forEach((f, i) => playTone(f, now + i * 0.08, 0.18, 0.08, 'triangle'));
    } else {
      playTone(520, now, 0.06, 0.04, 'sine');
    }
  }

  // ==================== SINGLE-CHANNEL VOICE PLAYBACK ====================
  stopVoice() {
    this.playSessionId += 1;
    if (this.activeVoiceEl) {
      try {
        this.activeVoiceEl.onended = null;
        this.activeVoiceEl.onerror = null;
        this.activeVoiceEl.pause();
        this.activeVoiceEl.src = '';
      } catch (_) {}
      this.activeVoiceEl = null;
    }
    if (this.activeBlobUrl) {
      URL.revokeObjectURL(this.activeBlobUrl);
      this.activeBlobUrl = null;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
    this.duckBgm(false);
  }

  cacheKey(gender, voiceName, text) {
    return `chirp3g::${gender || 'FEMALE'}::${voiceName || 'default'}::${text}`;
  }

  // Fetch or load cached clip without playing (used by preload & speak)
  async fetchClip({ text, voiceName, gender = 'FEMALE', rate = null }) {
    const spokenText = this.applyPhoneticSubstitution(text).trim();
    if (!spokenText) return null;
    const engine = getVoiceEngine();
    if (engine === 'device') return { engine: 'device', spokenText };

    const key = this.cacheKey(gender, voiceName, spokenText);
    const cached = await idbGet(key);
    if (cached && cached.base64) {
      return { engine: 'cached', base64: cached.base64, mimeType: cached.mimeType || 'audio/mpeg', spokenText };
    }

    if (this.inFlightFetches.has(key)) {
      return this.inFlightFetches.get(key);
    }

    const promise = (async () => {
      try {
        if (engine === 'cloud') {
          const res = await synthesizeCloudTts({
            text: spokenText,
            voiceName,
            gender,
            speakingRate: rate || getSpeakingRate()
          });
          if (res.ok) {
            await idbSet(key, { base64: res.base64, mimeType: res.mimeType });
            if (this.onQuotaChanged) this.onQuotaChanged();
            return { engine: 'cloud', base64: res.base64, mimeType: res.mimeType, spokenText };
          }
          return { engine: 'device', spokenText };
        } else {
          // gemini-fast with isolated word guard
          const wordCount = spokenText.split(/\s+/).filter(Boolean).length;
          const guarded = wordCount <= 2 ? `En français : « ${spokenText} ».` : spokenText;
          const shortVoice = (voiceName || 'Aoede').split('-').pop();
          const res = await synthesizeGeminiTts({ text: guarded, voiceShortName: shortVoice });
          if (res.ok) {
            await idbSet(key, { base64: res.base64, mimeType: res.mimeType });
            return { engine: 'gemini-fast', base64: res.base64, mimeType: res.mimeType, spokenText };
          }
          return { engine: 'device', spokenText };
        }
      } finally {
        this.inFlightFetches.delete(key);
      }
    })();

    this.inFlightFetches.set(key, promise);
    return promise;
  }

  async preloadLines(items = []) {
    this.preloadGen += 1;
    const gen = this.preloadGen;
    const engine = getVoiceEngine();
    const total = items.length;
    if (!total || engine === 'device') {
      if (this.onPreloadProgress) this.onPreloadProgress(total, total, engine === 'device');
      return;
    }

    let ready = 0;
    if (this.onPreloadProgress) this.onPreloadProgress(0, total, false);

    // Concurrency cap = 2
    const queue = [...items];
    const worker = async () => {
      while (queue.length && gen === this.preloadGen) {
        const item = queue.shift();
        await this.fetchClip(item);
        if (gen !== this.preloadGen) return;
        ready += 1;
        if (this.onPreloadProgress) this.onPreloadProgress(ready, total, false);
      }
    };
    await Promise.all([worker(), worker()]);
  }

  async speak({ text, voiceName, gender = 'FEMALE', slow = false, isolatedWord = false, forceRate = null }) {
    this.stopVoice();
    const mySession = this.playSessionId;
    const baseRate = forceRate || getSpeakingRate();
    const playbackRate = slow ? 0.8 : 1.0;

    const spokenRaw = this.applyPhoneticSubstitution(text).trim();
    if (!spokenRaw) return;

    const clip = await this.fetchClip({
      text: spokenRaw,
      voiceName,
      gender,
      rate: baseRate
    });
    if (mySession !== this.playSessionId) return;

    if (clip && clip.base64) {
      await this.playBase64Audio(clip.base64, clip.mimeType, playbackRate, mySession);
    } else {
      await this.speakWithDevice(spokenRaw, gender, slow ? baseRate * 0.8 : baseRate, isolatedWord, mySession);
    }
  }

  async playBase64Audio(base64, mimeType = 'audio/mpeg', playbackRate = 1.0, expectedSession = null) {
    const mySession = expectedSession ?? ++this.playSessionId;
    return new Promise((resolve) => {
      let srcUrl = '';
      if ((mimeType || '').includes('pcm')) {
        srcUrl = pcmBase64ToWavDataUrl(base64);
        this.activeBlobUrl = srcUrl;
      } else {
        srcUrl = `data:${mimeType || 'audio/mpeg'};base64,${base64}`;
      }
      const audio = new Audio(srcUrl);
      audio.playbackRate = playbackRate;
      this.activeVoiceEl = audio;
      this.duckBgm(true);

      const finish = () => {
        if (mySession === this.playSessionId) {
          this.duckBgm(false);
          this.activeVoiceEl = null;
        }
        resolve();
      };
      audio.onended = finish;
      audio.onerror = finish;
      audio.play().catch(finish);
    });
  }

  pickGenderStrictDeviceVoice(gender = 'FEMALE') {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const frVoices = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('fr'));
    if (!frVoices.length) return null;

    const hints = gender === 'MALE' ? MALE_VOICE_HINTS : FEMALE_VOICE_HINTS;
    const opposite = gender === 'MALE' ? FEMALE_VOICE_HINTS : MALE_VOICE_HINTS;

    const exact = frVoices.find((v) => {
      const n = `${v.name} ${v.voiceURI}`.toLowerCase();
      return hints.some((h) => n.includes(h));
    });
    if (exact) return exact;

    const nonOpposite = frVoices.find((v) => {
      const n = `${v.name} ${v.voiceURI}`.toLowerCase();
      return !opposite.some((h) => n.includes(h));
    });
    return nonOpposite || frVoices[0];
  }

  speakWithDevice(text, gender = 'FEMALE', rate = 1.0, isolatedWord = false, expectedSession = null) {
    const mySession = expectedSession ?? this.playSessionId;
    if (!('speechSynthesis' in window)) return Promise.resolve();
    return new Promise((resolve) => {
      const wordCount = text.split(/\s+/).filter(Boolean).length;
      const guarded = (isolatedWord || wordCount <= 2) ? `En français : « ${text} ».` : text;
      const utt = new SpeechSynthesisUtterance(guarded);
      utt.lang = 'fr-FR';
      utt.rate = Math.max(0.6, Math.min(1.5, rate));
      const voice = this.pickGenderStrictDeviceVoice(gender);
      if (voice) utt.voice = voice;

      this.duckBgm(true);
      const done = () => {
        if (mySession === this.playSessionId) this.duckBgm(false);
        resolve();
      };
      utt.onend = done;
      utt.onerror = done;
      try {
        window.speechSynthesis.speak(utt);
      } catch (_) {
        done();
      }
    });
  }
}
