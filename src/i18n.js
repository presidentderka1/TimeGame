// Bilingual UI Dictionary (English during Prologue -> Animated Flip to French on Landing in France!)

export const UI_STRINGS = {
  en: {
    mapBtn: 'Map',
    timelineBtn: 'Timeline',
    bagBtn: 'Bag',
    journalBtn: 'Journal',
    mapTitle: '🗺️ Neighborhood Map',
    timelineTitle: '⏳ Timeline & Memory',
    bagTitle: '🎒 Travel Bag',
    journalTitle: '📜 Journal & French Notes',
    settingsTitle: '⚙️ Settings, API Keys & Voices',
    tabBookmarks: '⏪ Today\'s Bookmarks',
    tabMemory: '🧠 Memory Notebook',
    rewindBtn: '⏪ Rewind',
    currentMoment: 'Current moment',
    emptyMemory: 'Your Memory Notebook is still empty. Pay attention to details you hear around town!',
    emptyBag: 'Your bag is empty.',
    timelineBanner: '<strong>Your Watch:</strong> Jump back to any earlier moment today. The clock, people, and physical items reset—<strong>while your Memory Notebook and French stay with you</strong>.',
    sealedHeading: '🌙 Previous Day Sealed',
    sealedSub: 'Once you sleep, yesterday is locked for good.',
    audioReady: '🔊 Audio ready',
    deviceReady: '🔊 Device voice ready',
    waitBtn: '🕰️ +30m'
  },
  fr: {
    mapBtn: 'Carte',
    timelineBtn: 'Chrono',
    bagBtn: 'Sac',
    journalBtn: 'Journal',
    mapTitle: '🗺️ Plan de Monpazier (Bastide à 8 entrées)',
    timelineTitle: '⏳ Chronologie & Mémoire',
    bagTitle: '🎒 Sac de voyage',
    journalTitle: '📜 Journal & Français',
    settingsTitle: '⚙️ Réglages, Clés API & Voix',
    tabBookmarks: '⏪ Repères du jour',
    tabMemory: '🧠 Carnet de mémoire',
    rewindBtn: '⏪ Revenir',
    currentMoment: 'Moment actuel',
    emptyMemory: 'Ton Carnet de mémoire est encore vide. Écoute les conversations sur la place et parle aux habitants !',
    emptyBag: 'Ton sac est vide.',
    timelineBanner: '<strong>Règle du temps :</strong> Rembobine à n\'importe quel repère <em>depuis ton dernier réveil</em>. Le monde, l\'horloge et ton sac reviennent en arrière — <strong>mais tu gardes tout ton français et ton Carnet de mémoire</strong>.',
    sealedHeading: '🌙 Sommeil — Journée précédente scellée',
    sealedSub: 'Impossible de revenir avant ta dernière nuit de sommeil.',
    audioReady: '🔊 Audio prêt',
    deviceReady: '🔊 Voix locale prête',
    waitBtn: '🕰️ +30m'
  }
};

export function t(lang, key) {
  const dict = UI_STRINGS[lang === 'en' ? 'en' : 'fr'] || UI_STRINGS.fr;
  return dict[key] || UI_STRINGS.fr[key] || key;
}

export function applyUiLanguage(lang, animated = false) {
  const hudTargets = [
    ['btn-hud-map', '🗺️', 'mapBtn'],
    ['btn-hud-timeline', '⏳', 'timelineBtn'],
    ['btn-hud-bag', '🎒', 'bagBtn'],
    ['btn-hud-journal', '📜', 'journalBtn']
  ];
  hudTargets.forEach(([id, icon, key], idx) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    const span = btn.querySelector('span');
    const applyText = () => {
      if (span) span.textContent = t(lang, key);
      else btn.textContent = `${icon} ${t(lang, key)}`;
    };
    if (animated) {
      setTimeout(() => {
        btn.classList.remove('hud-lang-flip');
        void btn.offsetWidth;
        btn.classList.add('hud-lang-flip');
        setTimeout(applyText, 220);
      }, idx * 140);
    } else {
      applyText();
    }
  });

  // Update modal titles & tabs silently
  const setTxt = (id, key) => {
    const el = document.getElementById(id);
    if (el) el.textContent = t(lang, key);
  };
  setTxt('modal-map-title', 'mapTitle');
  setTxt('modal-timeline-title', 'timelineTitle');
  setTxt('modal-bag-title', 'bagTitle');
  setTxt('modal-journal-title', 'journalTitle');
  setTxt('modal-settings-title', 'settingsTitle');
  setTxt('tab-btn-bookmarks', 'tabBookmarks');
  setTxt('tab-btn-memory', 'tabMemory');

  const banner = document.getElementById('timeline-rule-banner');
  if (banner) banner.innerHTML = t(lang, 'timelineBanner');
}
