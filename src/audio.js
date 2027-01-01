// Single-Channel Audio Manager: Bilingual Chirp 3: HD (fr-FR & en-US) + IndexedDB Cache + Preloading
// + Phonetic Guard (FR only) + Web Audio Ambient + Painted Cutscene SFX (Watch Rewind & Flight/Dordogne)

import {
  getVoiceEngine,
  getSpeakingRate,
  synthesizeCloudTts,
  synthesizeGeminiTts
} from './api.js';

const IDB_NAME = 'timegame_voice_cache_v1';
const IDB_STORE = 'clips';
const BGM_VOL_KEY = 'timegame_bgm_vol_v1';

// Gender-strict on-device voice matchers (French & English)
const MALE_VOICE_HINTS = ['frb', 'frd', 'thomas', 'henri', 'paul', 'nicolas', 'alain', 'daniel', 'mathieu', 'antoine', 'claude', 'remy', 'rémy', 'david', 'mark', 'alex', 'aaron', 'guy', 'ryan', 'male', 'homme'];
const FEMALE_VOICE_HINTS = ['fra', 'frc', 'amélie', 'amelie', 'audrey', 'denise', 'hortense', 'julie', 'léa', 'lea', 'céline', 'celine', 'virginie', 'claire', 'brigitte', 'marie', 'samantha', 'victoria', 'zira', 'jenny', 'aria', 'ava', 'female', 'femme'];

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
    this.cutsceneNodes = [];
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

  applyPhoneticSubstitution(text, lang = 'fr-FR') {
    if (!text) return '';
    // Only substitute French phonetic spelling when speaking French!
    if (!String(lang || 'fr-FR').toLowerCase().startsWith('fr')) return text;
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

    const chords = {
      morning: [261.63, 329.63, 392.00, 493.88],
      afternoon: [293.66, 369.99, 440.00, 523.25],
      sunset: [220.00, 261.63, 329.63, 392.00],
      night: [196.00, 246.94, 293.66, 369.99],
      concert: [220.00, 277.18, 329.63, 440.00]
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

  // ==================== CRISP UI, REWIND & CUTSCENE SFX ====================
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
    } else if (type === 'flip') {
      [440, 554.37, 659.25, 880].forEach((f, i) => playTone(f, now + i * 0.09, 0.2, 0.07, 'sine'));
    } else {
      playTone(520, now, 0.06, 0.04, 'sine');
    }
  }


  playChurchBellSfx() {
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // Warm resonant distant stone church bell (Église Saint-Dominique)
    [0, 0.95].forEach((offset) => {
      const t = now + offset;
      [392.0, 784.0, 587.33].forEach((freq, idx) => {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(idx === 0 ? 0.075 : 0.028, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.65);
        o.connect(g);
        g.connect(this.ctx.destination);
        o.start(t);
        o.stop(t + 1.7);
      });
    });
  }


  playSmittenSfx() {
    this.unlock();
    this.stopCutsceneSfx();
    if (!this.ctx) return;
    this.duckBgm(true);
    const now = this.ctx.currentTime;

    // Gentle soft double heartbeat pulse
    [0.08, 0.34, 1.12, 1.38].forEach((offset, idx) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(idx % 2 === 0 ? 78 : 64, now + offset);
      g.gain.setValueAtTime(0.0001, now + offset);
      g.gain.linearRampToValueAtTime(0.11, now + offset + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.24);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(now + offset);
      o.stop(now + offset + 0.26);
      this.cutsceneNodes.push(o, g);
    });

    // Warm sunlit acoustic Fmaj9 arpeggio shimmer
    [349.23, 440.0, 523.25, 659.25, 783.99].forEach((freq, idx) => {
      const t = now + 0.45 + idx * 0.22;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + 2.45);
      this.cutsceneNodes.push(o, g);
    });
  }

  playConcertChordSfx() {
    this.unlock();
    this.stopCutsceneSfx();
    if (!this.ctx) return;
    this.duckBgm(true);
    const now = this.ctx.currentTime;
    // Resonant candlelit cello drone + warm acoustic guitar arpeggio
    [146.83, 220.0, 293.66, 369.99, 440.0, 554.37].forEach((freq, idx) => {
      const t = now + idx * 0.18;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = idx < 2 ? 'sine' : 'triangle';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(idx < 2 ? 0.065 : 0.045, t + 0.15);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + 3.3);
      this.cutsceneNodes.push(o, g);
    });
  }

  stopCutsceneSfx() {
    this.cutsceneNodes.forEach((n) => {
      try { if (n.stop) n.stop(); } catch (_) {}
      try { if (n.disconnect) n.disconnect(); } catch (_) {}
    });
    this.cutsceneNodes = [];
    this.duckBgm(false);
  }


  playTimeRewindTransitionSfx() {
    this.unlock();
    if (!this.ctx) return;
    this.duckBgm(true);
    const now = this.ctx.currentTime;

    // 1. Rapid reverse mechanical watch ticks accelerating across 1.5 seconds
    let t = now + 0.04;
    for (let i = 0; i < 20; i++) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = i % 2 === 0 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(1450 - i * 38, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.065, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + 0.055);
      t += Math.max(0.042, 0.11 - i * 0.0036);
    }

    // 2. Ethereal reverse-time whoosh sweep (filtered noise + harmonic swell)
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 1.9);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.04 * w) / 1.04;
      data[i] = last * 2.8;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.4, now);
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 1.25);
    filter.frequency.exponentialRampToValueAtTime(920, now + 1.75);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.11, now + 0.75);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);
    noise.connect(filter);
    filter.connect(ng);
    ng.connect(this.ctx.destination);
    noise.start(now);

    // 3. Crisp golden arrival chord when time locks back in at 1.55s
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      const st = now + 1.48 + idx * 0.04;
      o.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.055, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.65);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(st);
      o.stop(st + 0.7);
    });

    setTimeout(() => this.duckBgm(false), 2100);
  }

  playRewindCutsceneSfx() {
    this.unlock();
    this.stopCutsceneSfx();
    if (!this.ctx) return;
    this.duckBgm(true);
    const now = this.ctx.currentTime;

    // Accelerating reverse brass watch ticks + ethereal harmonic shimmer
    for (let i = 0; i < 14; i++) {
      const t = now + i * Math.max(0.055, 0.16 - i * 0.008);
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(1200 - i * 42, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.07, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + 0.06);
      this.cutsceneNodes.push(o, g);
    }

    // Golden-blue temporal sweep pad
    [392, 523.25, 659.25].forEach((freq, idx) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq * 1.15, now + 0.2);
      o.frequency.exponentialRampToValueAtTime(freq * 0.75, now + 2.6);
      g.gain.setValueAtTime(0.0001, now + 0.2);
      g.gain.linearRampToValueAtTime(0.05, now + 0.9 + idx * 0.15);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 3.1);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(now + 0.2);
      o.stop(now + 3.2);
      this.cutsceneNodes.push(o, g);
    });
  }

  playFlightCutsceneSfx(phase = 'takeoff') {
    this.unlock();
    this.stopCutsceneSfx();
    if (!this.ctx) return;
    this.duckBgm(true);
    const now = this.ctx.currentTime;

    // Create soft pink-filtered cabin/engine noise buffer
    const sr = this.ctx.sampleRate;
    const len = sr * 5;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.025 * white) / 1.025;
      data[i] = last * 3.0;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const gain = this.ctx.createGain();

    if (phase === 'takeoff') {
      // Classic gentle cabin ding-dong chime first!
      const chime = (f, t, dur) => {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.075, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g);
        g.connect(this.ctx.destination);
        o.start(t);
        o.stop(t + dur + 0.05);
        this.cutsceneNodes.push(o, g);
      };
      chime(659.25, now + 0.15, 0.55); // E5
      chime(523.25, now + 0.62, 0.75); // C5

      filter.frequency.setValueAtTime(160, now);
      filter.frequency.linearRampToValueAtTime(340, now + 3.2);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 1.8);
    } else {
      // Descent spool-down + distant French village church bell & gentle morning bird chirps!
      filter.frequency.setValueAtTime(280, now);
      filter.frequency.exponentialRampToValueAtTime(95, now + 2.4);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);

      // Warm distant stone church bell chime in Monpazier
      [now + 1.8, now + 3.1].forEach((bt) => {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(392.0, bt);
        g.gain.setValueAtTime(0.0001, bt);
        g.gain.linearRampToValueAtTime(0.055, bt + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, bt + 1.5);
        o.connect(g);
        g.connect(this.ctx.destination);
        o.start(bt);
        o.stop(bt + 1.55);
        this.cutsceneNodes.push(o, g);
      });

      // Soft morning birdsong chirps
      [now + 2.2, now + 2.42, now + 3.5].forEach((ct, idx) => {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(2100 + idx * 180, ct);
        o.frequency.exponentialRampToValueAtTime(2750 + idx * 120, ct + 0.11);
        g.gain.setValueAtTime(0.0001, ct);
        g.gain.linearRampToValueAtTime(0.025, ct + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ct + 0.13);
        o.connect(g);
        g.connect(this.ctx.destination);
        o.start(ct);
        o.stop(ct + 0.15);
        this.cutsceneNodes.push(o, g);
      });
    }

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    this.cutsceneNodes.push(src, filter, gain);
  }

  // ==================== SINGLE-CHANNEL BILINGUAL VOICE PLAYBACK ====================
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

  cacheKey(lang, gender, voiceName, text) {
    return `chirp3g::${lang || 'fr-FR'}::${gender || 'FEMALE'}::${voiceName || 'default'}::${text}`;
  }

  async fetchClip({ text, voiceName, gender = 'FEMALE', lang = null, rate = null }) {
    const resolvedLang = lang || (voiceName && voiceName.startsWith('en-') ? 'en-US' : 'fr-FR');
    const spokenText = this.applyPhoneticSubstitution(text, resolvedLang).trim();
    if (!spokenText) return null;
    const engine = getVoiceEngine();
    if (engine === 'device') return { engine: 'device', spokenText, lang: resolvedLang };

    const key = this.cacheKey(resolvedLang, gender, voiceName, spokenText);
    const cached = await idbGet(key);
    if (cached && cached.base64) {
      return { engine: 'cached', base64: cached.base64, mimeType: cached.mimeType || 'audio/mpeg', spokenText, lang: resolvedLang };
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
            lang: resolvedLang,
            speakingRate: rate || (resolvedLang.startsWith('en') ? 1.0 : getSpeakingRate())
          });
          if (res.ok) {
            await idbSet(key, { base64: res.base64, mimeType: res.mimeType });
            if (this.onQuotaChanged) this.onQuotaChanged();
            return { engine: 'cloud', base64: res.base64, mimeType: res.mimeType, spokenText, lang: resolvedLang };
          }
          return { engine: 'device', spokenText, lang: resolvedLang };
        } else {
          const wordCount = spokenText.split(/\s+/).filter(Boolean).length;
          const guarded = (resolvedLang.startsWith('fr') && wordCount <= 2) ? `En français : « ${spokenText} ».` : spokenText;
          const shortVoice = (voiceName || 'Aoede').split('-').pop();
          const res = await synthesizeGeminiTts({ text: guarded, voiceShortName: shortVoice });
          if (res.ok) {
            await idbSet(key, { base64: res.base64, mimeType: res.mimeType });
            return { engine: 'gemini-fast', base64: res.base64, mimeType: res.mimeType, spokenText, lang: resolvedLang };
          }
          return { engine: 'device', spokenText, lang: resolvedLang };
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

  async speak({ text, voiceName, gender = 'FEMALE', lang = null, slow = false, isolatedWord = false, forceRate = null }) {
    this.stopVoice();
    const mySession = this.playSessionId;
    const resolvedLang = lang || (voiceName && voiceName.startsWith('en-') ? 'en-US' : 'fr-FR');
    const baseRate = forceRate || (resolvedLang.startsWith('en') ? 1.0 : getSpeakingRate());
    const playbackRate = slow ? 0.8 : 1.0;

    const spokenRaw = this.applyPhoneticSubstitution(text, resolvedLang).trim();
    if (!spokenRaw) return;

    const clip = await this.fetchClip({
      text: spokenRaw,
      voiceName,
      gender,
      lang: resolvedLang,
      rate: baseRate
    });
    if (mySession !== this.playSessionId) return;

    if (clip && clip.base64) {
      await this.playBase64Audio(clip.base64, clip.mimeType, playbackRate, mySession);
    } else {
      await this.speakWithDevice(spokenRaw, gender, slow ? baseRate * 0.8 : baseRate, isolatedWord, mySession, resolvedLang);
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

  pickGenderStrictDeviceVoice(gender = 'FEMALE', lang = 'fr-FR') {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const prefix = lang.toLowerCase().startsWith('en') ? 'en' : 'fr';
    const langVoices = voices.filter((v) => (v.lang || '').toLowerCase().startsWith(prefix));
    if (!langVoices.length) return null;

    const hints = gender === 'MALE' ? MALE_VOICE_HINTS : FEMALE_VOICE_HINTS;
    const opposite = gender === 'MALE' ? FEMALE_VOICE_HINTS : MALE_VOICE_HINTS;

    const exact = langVoices.find((v) => {
      const n = `${v.name} ${v.voiceURI}`.toLowerCase();
      return hints.some((h) => n.includes(h));
    });
    if (exact) return exact;

    const nonOpposite = langVoices.find((v) => {
      const n = `${v.name} ${v.voiceURI}`.toLowerCase();
      return !opposite.some((h) => n.includes(h));
    });
    return nonOpposite || langVoices[0];
  }

  speakWithDevice(text, gender = 'FEMALE', rate = 1.0, isolatedWord = false, expectedSession = null, lang = 'fr-FR') {
    const mySession = expectedSession ?? this.playSessionId;
    if (!('speechSynthesis' in window)) return Promise.resolve();
    return new Promise((resolve) => {
      const isFr = lang.toLowerCase().startsWith('fr');
      const wordCount = text.split(/\s+/).filter(Boolean).length;
      const guarded = (isFr && (isolatedWord || wordCount <= 2)) ? `En français : « ${text} ».` : text;
      const utt = new SpeechSynthesisUtterance(guarded);
      utt.lang = isFr ? 'fr-FR' : 'en-US';
      utt.rate = Math.max(0.6, Math.min(1.5, rate));
      const voice = this.pickGenderStrictDeviceVoice(gender, utt.lang);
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
