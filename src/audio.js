// Single-Channel Audio Manager (v9.2):
// - Cached IndexedDB Voice Cache (zero connection churn)
// - Web Audio Decoded TTS Playback with 220ms Silence Tail Padding (fixes last-word cutoffs on tablets & Chromebooks!)
// - Bilingual Chirp 3: HD (fr-FR & en-US) + Phonetic Guard (FR only) + Gender-Strict Device Fallback
// - Real-Time French Acoustic Music Sequencer (Nylon Guitar, Accordion Pad & Concert Cello + Stereo Reverb)
// - Subtle Night Crickets, Cobblestone/Wood Footsteps, Watch Rewind & Cutscene SFX

import {
  getVoiceEngine,
  getSpeakingRate,
  synthesizeCloudTts,
  synthesizeGeminiTts
} from './api.js';

const IDB_NAME = 'timegame_voice_cache_v1';
const IDB_STORE = 'clips';
const BGM_VOL_KEY = 'timegame_bgm_vol_v1';

const MALE_VOICE_HINTS = ['frb', 'frd', 'thomas', 'henri', 'paul', 'nicolas', 'alain', 'daniel', 'mathieu', 'antoine', 'claude', 'remy', 'rémy', 'david', 'mark', 'alex', 'aaron', 'guy', 'ryan', 'male', 'homme'];
const FEMALE_VOICE_HINTS = ['fra', 'frc', 'amélie', 'amelie', 'audrey', 'denise', 'hortense', 'julie', 'léa', 'lea', 'céline', 'celine', 'virginie', 'claire', 'brigitte', 'marie', 'samantha', 'victoria', 'zira', 'jenny', 'aria', 'ava', 'female', 'femme'];

let _voiceDbPromise = null;
function openVoiceDb() {
  if (_voiceDbPromise) return _voiceDbPromise;
  _voiceDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { _voiceDbPromise = null; resolve(null); };
    } catch (_) {
      _voiceDbPromise = null;
      resolve(null);
    }
  });
  return _voiceDbPromise;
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

function base64ToArrayBuffer(base64) {
  const bin = atob(base64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function pcmBase64ToWavArrayBuffer(base64, sampleRate = 24000) {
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
  return buf;
}

function midiHz(n) {
  return 440 * Math.pow(2, (n - 69) / 12);
}

const MUSIC_THEMES = {
  prologue: {
    tempoMs: 520,
    style: 'fingerpick',
    chords: [
      { bass: 48, notes: [60, 64, 67, 71, 67, 64] },
      { bass: 45, notes: [57, 60, 64, 67, 64, 60] },
      { bass: 41, notes: [53, 57, 60, 64, 60, 57] },
      { bass: 43, notes: [55, 59, 62, 64, 62, 59] }
    ]
  },
  morning: {
    tempoMs: 390,
    style: 'waltz',
    chords: [
      { bass: 43, notes: [59, 62, 67, 71, 67, 62] },
      { bass: 40, notes: [55, 59, 64, 67, 64, 59] },
      { bass: 48, notes: [60, 64, 67, 71, 67, 64] },
      { bass: 50, notes: [57, 62, 66, 69, 66, 62] }
    ]
  },
  afternoon: {
    tempoMs: 470,
    style: 'pastoral',
    chords: [
      { bass: 50, notes: [62, 66, 69, 74, 69, 66] },
      { bass: 47, notes: [59, 62, 66, 69, 66, 62] },
      { bass: 43, notes: [55, 59, 62, 66, 62, 59] },
      { bass: 45, notes: [57, 61, 64, 69, 64, 61] }
    ]
  },
  sunset: {
    tempoMs: 560,
    style: 'ballad',
    chords: [
      { bass: 45, notes: [57, 60, 64, 69, 71, 64] },
      { bass: 41, notes: [53, 57, 60, 64, 69, 60] },
      { bass: 50, notes: [57, 60, 65, 69, 65, 60] },
      { bass: 40, notes: [56, 59, 64, 68, 64, 59] }
    ]
  },
  concert: {
    tempoMs: 490,
    style: 'concert',
    chords: [
      { bass: 38, cello: 57, notes: [57, 62, 65, 69, 65, 62] },
      { bass: 46, cello: 58, notes: [58, 62, 65, 69, 65, 62] },
      { bass: 43, cello: 55, notes: [55, 58, 62, 67, 62, 58] },
      { bass: 45, cello: 61, notes: [57, 61, 64, 69, 64, 61] }
    ]
  },
  night: {
    tempoMs: 620,
    style: 'nocturne',
    chords: [
      { bass: 40, notes: [55, 59, 62, 66, 62, 59] },
      { bass: 48, notes: [55, 60, 64, 67, 64, 60] },
      { bass: 45, notes: [57, 60, 64, 67, 64, 60] },
      { bass: 47, notes: [54, 59, 63, 66, 63, 59] }
    ]
  }
};

// What is written is not all meant to be said: voices read quotation marks and stage directions aloud
export function spokenOnly(written) {
  return String(written || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[«»“”"]/g, ' ')
    .replace(/[\s\u00a0\u202f]+/g, ' ')
    .replace(/ ([.,…])/g, '$1')
    .replace(/(?:…[ .…]*){2,}/g, '… ')
    .replace(/([.!?])\s*…/g, '$1')
    .replace(/^[\s.,…]+/, '')
    .trim();
}

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.bgmGain = null;
    this.bgmDryGain = null;
    this.reverbNode = null;
    this.voiceGain = null;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.bgmAudioEl = null;
    this.bgmTrackId = null;
    this.bgmVolume = this.loadBgmVolume();
    this.isDucked = false;
    this.activeVoiceEl = null;
    this.activeVoiceSource = null;
    this.activeBlobUrl = null;
    this.cutsceneNodes = [];
    this.playSessionId = 0;
    this.preloadGen = 0;
    this.inFlightFetches = new Map();
    this.playerDisplayName = '';
    this.playerPhoneticName = '';
    this.onPreloadProgress = null;
    this.onQuotaChanged = null;
    this.lastFootstepAt = 0;
  }

  loadBgmVolume() {
    const n = parseFloat(localStorage.getItem(BGM_VOL_KEY) || '0.35');
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.35;
  }

  setBgmVolume(vol) {
    this.bgmVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    localStorage.setItem(BGM_VOL_KEY, this.bgmVolume.toFixed(2));
    this.applyBgmGain(this.isDucked ? this.bgmVolume * 0.22 : this.bgmVolume, 0.2);
  }

  setPlayerNamePronunciation(displayName, phoneticName) {
    this.playerDisplayName = (displayName || '').trim();
    this.playerPhoneticName = (phoneticName || '').trim();
  }

  applyPhoneticSubstitution(written, lang = 'fr-FR') {
    const text = spokenOnly(written);
    if (!text) return '';
    if (!String(lang || 'fr-FR').toLowerCase().startsWith('fr')) return text;
    if (!this.playerDisplayName || !this.playerPhoneticName) return text;
    if (this.playerDisplayName.toLowerCase() === this.playerPhoneticName.toLowerCase()) return text;
    const escaped = this.playerDisplayName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`\\b${escaped}\\b`, 'gi');
    return text.replace(rx, this.playerPhoneticName);
  }

  createWarmReverb(ctx, seconds = 1.55) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const decay = Math.pow(1 - i / len, 2.6);
        const white = (Math.random() * 2 - 1) * decay;
        lp = lp * 0.72 + white * 0.28;
        data[i] = lp * 0.5;
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = buf;
    return conv;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.setValueAtTime(this.bgmVolume * 0.38, this.ctx.currentTime);
        this.bgmGain.connect(this.ctx.destination);

        this.bgmDryGain = this.ctx.createGain();
        this.bgmDryGain.gain.setValueAtTime(0.75, this.ctx.currentTime);
        this.bgmDryGain.connect(this.bgmGain);

        this.reverbNode = this.createWarmReverb(this.ctx, 1.55);
        const wetGain = this.ctx.createGain();
        wetGain.gain.setValueAtTime(0.32, this.ctx.currentTime);
        this.reverbNode.connect(wetGain);
        wetGain.connect(this.bgmGain);

        this.voiceGain = this.ctx.createGain();
        this.voiceGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
        this.voiceGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  playGuitarPluck(freq, time, dur = 1.15, vol = 0.14) {
    if (!this.ctx || !this.bgmDryGain) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3400, freq * 6.5), time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.9), time + dur * 0.65);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.012);
    g.gain.exponentialRampToValueAtTime(vol * 0.35, time + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.24, time);

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(g);
    g.connect(this.bgmDryGain);
    if (this.reverbNode) g.connect(this.reverbNode);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.04);
    osc2.stop(time + dur + 0.04);
  }

  playBowedVoice(freq, time, dur = 2.2, vol = 0.085, isAccordion = false) {
    if (!this.ctx || !this.bgmDryGain) return;
    const osc = this.ctx.createOscillator();
    const oscDet = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'sawtooth';
    oscDet.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    oscDet.frequency.setValueAtTime(freq * (isAccordion ? 1.003 : 0.998), time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isAccordion ? 920 : 680, time);
    filter.Q.setValueAtTime(1.1, time);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + (isAccordion ? 0.18 : 0.38));
    g.gain.setValueAtTime(vol * 0.85, time + dur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    oscDet.connect(filter);
    filter.connect(g);
    g.connect(this.bgmDryGain);
    if (this.reverbNode) g.connect(this.reverbNode);

    osc.start(time);
    oscDet.start(time);
    osc.stop(time + dur + 0.05);
    oscDet.stop(time + dur + 0.05);
  }

  playNightCricket(time) {
    if (!this.ctx || !this.bgmDryGain) return;
    for (let i = 0; i < 3; i++) {
      const t = time + i * 0.055;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(4250 + (i % 2) * 140, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.011, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
      o.connect(g);
      g.connect(this.bgmDryGain);
      o.start(t);
      o.stop(t + 0.048);
    }
  }

  startAmbient(band = 'morning') {
    this.unlock();
    if (!this.ctx || !this.bgmGain) return;
    const key = MUSIC_THEMES[band] ? band : 'morning';
    if (this.bgmTrackId === key && this.bgmTimer) return;
    this.stopAmbient();
    this.bgmTrackId = key;
    this.bgmStep = 0;

    const theme = MUSIC_THEMES[key];
    const scheduleTick = () => {
      if (!this.ctx || this.ctx.state !== 'running' || this.bgmVolume <= 0.01) return;
      const now = this.ctx.currentTime + 0.04;
      const stepInBar = this.bgmStep % 6;
      const barIdx = Math.floor(this.bgmStep / 6) % theme.chords.length;
      const chord = theme.chords[barIdx];

      if (stepInBar === 0) {
        this.playGuitarPluck(midiHz(chord.bass), now, 1.85, 0.16);
        if (theme.style === 'waltz') {
          this.playBowedVoice(midiHz(chord.notes[1]), now + 0.05, 1.6, 0.036, true);
        } else if (theme.style === 'concert' && chord.cello) {
          this.playBowedVoice(midiHz(chord.cello), now, 2.75, 0.088, false);
        }
      }

      const noteMidi = chord.notes[stepInBar % chord.notes.length];
      const accent = stepInBar === 0 ? 0.13 : (stepInBar === 3 ? 0.11 : 0.085);
      this.playGuitarPluck(midiHz(noteMidi), now, theme.style === 'nocturne' ? 1.65 : 1.15, accent);

      if (stepInBar === 4 && (barIdx % 2 === 1)) {
        this.playGuitarPluck(midiHz(noteMidi + 12), now + 0.02, 1.35, 0.055);
      }

      if (key === 'night' && stepInBar === 5 && Math.random() < 0.45) {
        this.playNightCricket(now + 0.12);
      }

      this.bgmStep += 1;
    };

    scheduleTick();
    this.bgmTimer = setInterval(scheduleTick, theme.tempoMs);
    this.applyBgmGain(this.isDucked ? this.bgmVolume * 0.22 : this.bgmVolume, 0.5);
  }

  stopAmbient() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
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
      this.bgmGain.gain.linearRampToValueAtTime(Math.max(0.0001, targetVol * 0.38), now + rampSec);
    }
    if (this.bgmAudioEl) {
      this.bgmAudioEl.volume = Math.max(0, Math.min(1, targetVol));
    }
  }

  duckBgm(isDucked) {
    this.isDucked = Boolean(isDucked);
    const target = this.isDucked ? this.bgmVolume * 0.22 : this.bgmVolume;
    this.applyBgmGain(target, 0.18);
  }

  playFootstep(isInterior = false) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const nowMs = performance.now();
    if (nowMs - this.lastFootstepAt < 280) return;
    this.lastFootstepAt = nowMs;

    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.055);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.26));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isInterior ? (260 + Math.random() * 80) : (640 + Math.random() * 220), now);
    filter.Q.setValueAtTime(1.4, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isInterior ? 0.045 : 0.036, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
  }

  playSfx(type = 'tap') {
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const beep = (freq, start, dur, vol = 0.08, wave = 'sine') => {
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
      beep(523.25, now, 0.14, 0.075, 'triangle');
      beep(659.25, now + 0.08, 0.18, 0.08, 'triangle');
      beep(783.99, now + 0.16, 0.28, 0.085, 'triangle');
    } else if (type === 'good') {
      beep(440, now, 0.12, 0.06, 'sine');
      beep(554.37, now + 0.08, 0.2, 0.065, 'sine');
    } else if (type === 'bad') {
      beep(246.94, now, 0.18, 0.07, 'triangle');
      beep(196.0, now + 0.12, 0.26, 0.065, 'triangle');
    } else if (type === 'rewind') {
      beep(784, now, 0.12, 0.07, 'sine');
      beep(587.3, now + 0.09, 0.14, 0.07, 'sine');
      beep(440, now + 0.18, 0.24, 0.08, 'sine');
    } else if (type === 'memory') {
      beep(659.25, now, 0.14, 0.07, 'sine');
      beep(880, now + 0.1, 0.28, 0.075, 'sine');
    } else if (type === 'wardrobe') {
      beep(587.33, now, 0.11, 0.065, 'triangle');
      beep(783.99, now + 0.07, 0.18, 0.07, 'triangle');
    } else if (type === 'portal') {
      beep(349.23, now, 0.12, 0.05, 'sine');
      beep(440.0, now + 0.06, 0.16, 0.05, 'sine');
    } else if (type === 'bell') {
      const bellPartials = [523.25, 1046.5, 1568.0];
      [0, 0.55].forEach((offset) => {
        bellPartials.forEach((f, idx) => {
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = 'sine';
          const t = now + offset;
          o.frequency.setValueAtTime(f, t);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(idx === 0 ? 0.085 : 0.032 / idx, t + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 1.65);
          o.connect(g);
          g.connect(this.ctx.destination);
          o.start(t);
          o.stop(t + 1.7);
        });
      });
    } else {
      beep(540, now, 0.07, 0.04, 'sine');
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
        g.gain.linearRampToValueAtTime(idx === 0 ? 0.08 : 0.03, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.65);
        o.connect(g);
        g.connect(this.ctx.destination);
        if (this.reverbNode) g.connect(this.reverbNode);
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
    const now = this.ctx.currentTime;
    this.duckBgm(true);

    let t = now + 0.04;
    for (let i = 0; i < 18; i++) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(1150 + i * 75, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.065, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + 0.055);
      t += Math.max(0.032, 0.115 - i * 0.0048);
    }

    const dur = 1.65;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const p = i / data.length;
      data[i] = (Math.random() * 2 - 1) * Math.sin(p * Math.PI) * (0.25 + 0.75 * p);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.6, now);
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 1.25);
    filter.frequency.exponentialRampToValueAtTime(420, now + 1.62);

    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.11, now + 1.15);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    noise.connect(filter);
    filter.connect(ng);
    ng.connect(this.ctx.destination);
    noise.start(now);

    const notes = [880.0, 659.25, 587.33, 440.0, 523.25];
    notes.forEach((f, idx) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const st = now + 0.25 + idx * 0.24;
      o.type = 'sine';
      o.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(idx === 4 ? 0.085 : 0.055, st + 0.06);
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

    for (let i = 0; i < 14; i++) {
      const t = now + i * 0.14;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(1400 - i * 45, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + 0.06);
      this.cutsceneNodes.push(o, g);
    }

    const shimmer = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(293.66, now + 0.3);
    shimmer.frequency.exponentialRampToValueAtTime(587.33, now + 2.5);
    sg.gain.setValueAtTime(0.0001, now + 0.3);
    sg.gain.linearRampToValueAtTime(0.07, now + 1.1);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 3.1);
    shimmer.connect(sg);
    sg.connect(this.ctx.destination);
    shimmer.start(now + 0.3);
    shimmer.stop(now + 3.2);
    this.cutsceneNodes.push(shimmer, sg);
  }

  playFlightCutsceneSfx(phase = 'takeoff') {
    this.unlock();
    this.stopCutsceneSfx();
    if (!this.ctx) return;
    this.duckBgm(true);
    const now = this.ctx.currentTime;

    const dur = 4.2;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 2.4;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(phase === 'takeoff' ? 240 : 190, now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.09, now + 0.6);
    ng.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.ctx.destination);
    src.start(now);
    this.cutsceneNodes.push(src, lp, ng);

    const freqs = phase === 'takeoff' ? [196, 293.66, 392] : [261.63, 329.63, 392, 523.25];
    freqs.forEach((f, idx) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      const t = now + 0.25 + idx * 0.22;
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.04, t + 0.45);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + 3.25);
      this.cutsceneNodes.push(o, g);
    });

    if (phase === 'landing') {
      [1.2, 2.2].forEach((offset) => {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'sine';
        const bt = now + offset;
        o.frequency.setValueAtTime(523.25, bt);
        g.gain.setValueAtTime(0.0001, bt);
        g.gain.linearRampToValueAtTime(0.048, bt + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, bt + 1.5);
        o.connect(g);
        g.connect(this.ctx.destination);
        o.start(bt);
        o.stop(bt + 1.55);
        this.cutsceneNodes.push(o, g);
      });
    }
  }

  stopVoice() {
    this.playSessionId += 1;
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.onended = null;
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch (_) {}
      this.activeVoiceSource = null;
    }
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
          const guarded = (resolvedLang.startsWith('fr') && wordCount <= 2) ? `En français : ${spokenText}` : spokenText;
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
    this.unlock();

    if (this.ctx && typeof this.ctx.decodeAudioData === 'function') {
      try {
        if (this.ctx.state === 'suspended') {
          await this.ctx.resume().catch(() => {});
        }
        const rawBuf = (mimeType || '').includes('pcm')
          ? pcmBase64ToWavArrayBuffer(base64)
          : base64ToArrayBuffer(base64);
        const decoded = await this.ctx.decodeAudioData(rawBuf.slice(0));
        if (mySession !== this.playSessionId) return;

        // 220ms silence tail prevents hardware/mobile audio buffers from clipping the final word
        const padSamples = Math.round(decoded.sampleRate * 0.22);
        const padded = this.ctx.createBuffer(
          decoded.numberOfChannels,
          decoded.length + padSamples,
          decoded.sampleRate
        );
        for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
          padded.getChannelData(ch).set(decoded.getChannelData(ch), 0);
        }

        return await new Promise((resolve) => {
          const src = this.ctx.createBufferSource();
          src.buffer = padded;
          src.playbackRate.value = playbackRate;
          src.connect(this.voiceGain || this.ctx.destination);
          this.activeVoiceSource = src;
          this.duckBgm(true);

          const finish = () => {
            if (mySession === this.playSessionId) {
              this.duckBgm(false);
              this.activeVoiceSource = null;
            }
            resolve();
          };
          src.onended = finish;
          src.start(0);
        });
      } catch (_) {
        if (mySession !== this.playSessionId) return;
      }
    }

    return new Promise((resolve) => {
      let srcUrl = '';
      if ((mimeType || '').includes('pcm')) {
        const blob = new Blob([pcmBase64ToWavArrayBuffer(base64)], { type: 'audio/wav' });
        srcUrl = URL.createObjectURL(blob);
        this.activeBlobUrl = srcUrl;
      } else {
        srcUrl = `data:${mimeType || 'audio/mpeg'};base64,${base64}`;
      }
      const audio = new Audio(srcUrl);
      audio.playbackRate = playbackRate;
      this.activeVoiceEl = audio;
      this.duckBgm(true);

      const finish = () => {
        setTimeout(() => {
          if (mySession === this.playSessionId) {
            this.duckBgm(false);
            this.activeVoiceEl = null;
          }
          resolve();
        }, 180);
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
      const guarded = (isFr && (isolatedWord || wordCount <= 2)) ? `En français : ${text}` : text;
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
