// Painted Ken Burns Cutscene Player (Prologue + All 6 Bespoke Chapter 1 Monpazier Cutscenes)

export class CutscenePlayer {
  constructor({ audio }) {
    this.audio = audio;
    this.active = false;
    this.panels = [];
    this.idx = 0;
    this.onDone = null;
    this._bound = false;
  }

  play({ panels, onDone }) {
    this.panels = panels || [];
    this.idx = 0;
    this.onDone = onDone || null;
    this.active = true;

    const overlay = document.getElementById('cutscene-overlay');
    if (!overlay || !this.panels.length) {
      this.finish();
      return;
    }

    overlay.classList.remove('hidden');
    this.bindControls();
    this.showPanel(0);
  }

  bindControls() {
    if (this._bound) return;
    this._bound = true;
    document.getElementById('cutscene-next-btn')?.addEventListener('click', () => this.next());
    document.getElementById('cutscene-skip-btn')?.addEventListener('click', () => this.finish());
  }

  showPanel(index) {
    const panel = this.panels[index];
    if (!panel) {
      this.finish();
      return;
    }

    const overlay = document.getElementById('cutscene-overlay');
    const imgEl = document.getElementById('cutscene-img');
    const kickerEl = document.getElementById('cutscene-kicker');
    const captionEl = document.getElementById('cutscene-caption');
    const nextBtn = document.getElementById('cutscene-next-btn');

    if (overlay) {
      overlay.classList.remove('fx-romantic-bloom', 'fx-watch-shimmer', 'fx-concert-glow');
      if (panel.fx === 'romantic_bloom') overlay.classList.add('fx-romantic-bloom');
      else if (panel.fx === 'watch_shimmer') overlay.classList.add('fx-watch-shimmer');
      else if (panel.fx === 'concert_glow') overlay.classList.add('fx-concert-glow');
    }

    if (imgEl) {
      imgEl.className = 'cutscene-img';
      imgEl.src = panel.image;
      void imgEl.offsetWidth;
      imgEl.classList.add(panel.motion || 'kb-zoom-in');
    }
    if (kickerEl) kickerEl.textContent = panel.kicker || '';
    if (captionEl) captionEl.textContent = panel.caption || '';
    if (nextBtn) {
      const isLast = index >= this.panels.length - 1;
      nextBtn.textContent = panel.buttonLabel || (isLast ? 'Continuer →' : 'Suivant →');
    }

    if (panel.sfx && this.audio) {
      if (panel.sfx === 'rewind_reveal') this.audio.playRewindCutsceneSfx();
      else if (panel.sfx === 'flight_takeoff') this.audio.playFlightCutsceneSfx('takeoff');
      else if (panel.sfx === 'flight_landing') this.audio.playFlightCutsceneSfx('landing');
      else if (panel.sfx === 'smitten_swell') this.audio.playSmittenSfx();
      else if (panel.sfx === 'concert_chord') this.audio.playConcertChordSfx();
    }
  }

  next() {
    if (!this.active) return;
    if (this.idx + 1 < this.panels.length) {
      this.idx += 1;
      this.showPanel(this.idx);
    } else {
      this.finish();
    }
  }

  finish() {
    this.active = false;
    const overlay = document.getElementById('cutscene-overlay');
    if (overlay) {
      overlay.classList.add('hidden');
      overlay.classList.remove('fx-romantic-bloom', 'fx-watch-shimmer', 'fx-concert-glow');
    }
    if (this.audio) this.audio.stopCutsceneSfx();
    const cb = this.onDone;
    this.onDone = null;
    if (cb) cb();
  }
}

export const PROLOGUE_CUTSCENES = {
  rewind_watch_reveal: [
    {
      image: './assets/scenes/cutscene_rewind.webp?v=13',
      motion: 'kb-rewind-swirl',
      fx: 'watch_shimmer',
      kicker: '12:10 PM · THE WATCH',
      caption: 'Too late to call her cousin… unless it isn’t noon yet. You lift your wrist and press the brass crown—the sunlit coffee shop shimmers and bends backward around you.',
      sfx: 'rewind_reveal',
      buttonLabel: 'Open Your Watch →'
    }
  ],
  airplane_to_france: [
    {
      image: './assets/scenes/cutscene_plane_clouds.webp?v=13',
      motion: 'kb-pan-right',
      kicker: '5:30 AM → OVER THE ATLANTIC',
      caption: 'Aunt Sylvie dropped you at departures with a hug and one last « Bon voyage ! ». High above a golden sea of clouds, English fades into the steady hum of the engines.',
      sfx: 'flight_takeoff',
      buttonLabel: 'Descend into France →'
    },
    {
      image: './assets/scenes/cutscene_plane_dordogne.webp?v=13',
      motion: 'kb-zoom-in',
      kicker: 'DORDOGNE, FRANCE · THURSDAY MORNING',
      caption: 'Rolling green valleys, honey limestone, terracotta rooftops—Monpazier gleams in the morning light below. From this moment on, it’s all in French.',
      sfx: 'flight_landing',
      buttonLabel: 'Step into Monpazier →'
    }
  ]
};

export const CHAPTER1_CUTSCENES = {
  smitten_elodie: [
    {
      image: './assets/scenes/cutscene_smitten_walk.webp?v=13',
      motion: 'kb-zoom-in',
      fx: 'romantic_bloom',
      kicker: 'PLACE DES CORNIÈRES · JEUDI MATIN',
      caption: "Tu gardes ton calme pendant qu'elle s'éloigne sous les arcades dorées. Juste avant de disparaître vers son atelier, Élodie se retourne une demi-seconde avec ce sourire effortless…",
      sfx: 'smitten_swell',
      buttonLabel: 'Suivant →'
    },
    {
      image: './assets/scenes/cutscene_smitten_hero.webp?v=13',
      motion: 'kb-zoom-in',
      fx: 'romantic_bloom',
      kicker: 'COUP DE FOUDRE · OBJECTIF DU CHAPITRE 1',
      caption: "Le brouhaha du marché s'efface d'un seul coup. Ton café refroidit dans ta main, le cœur battant : tu viens officiellement de tomber sous le charme. Ne gâche pas ta chance — gagne sa confiance (et celle de ses amis) avant de t'endormir ce soir !",
      buttonLabel: 'Explorer Monpazier →'
    }
  ],
  midday_capo: [
    {
      image: './assets/scenes/cutscene_carreyrou_capo.webp?v=13',
      motion: 'kb-pan-right',
      kicker: 'LE CARREYROU · UN DÉTAIL OUBLIÉ',
      caption: "Sur le vieux banc en pierre, un capodastre en laiton brille sur une feuille de partitions griffonnée, tandis que Julien s'éloigne déjà au bout de la ruelle sans rien remarquer…",
      buttonLabel: 'Continuer →'
    }
  ],
  concert_encore: [
    {
      image: './assets/scenes/cutscene_concert_encore.webp?v=13',
      motion: 'kb-zoom-in',
      fx: 'concert_glow',
      kicker: '19H30 · ÉGLISE SAINT-DOMINIQUE · LE RAPPEL',
      caption: "Sous les voûtes éclairées à la bougie, les notes du violoncelle et de la guitare de Julien emplissent toute la nef. Au premier rang, Élodie se tourne vers toi, les yeux brillants — ce soir, quelque chose d'unique vient de naître.",
      sfx: 'concert_chord',
      buttonLabel: 'Vers la Place des Cornières →'
    }
  ],
  evening_setback: [
    {
      image: './assets/scenes/cutscene_evening_setback.webp?v=13',
      motion: 'kb-rewind-swirl',
      fx: 'watch_shimmer',
      kicker: '20H45 · CONTRETEMPS SOUS LES ARCADES',
      caption: "La soirée vient de t'échapper sous les lanternes… Dans l'ombre d'un pilier, tu baisses les yeux vers ta montre en laiton. Tant que tu n'as pas dormi, jeudi n'est pas encore figé.",
      sfx: 'rewind_reveal',
      buttonLabel: 'Consulter ta Montre →'
    }
  ],
  courtyard_arrival: [
    {
      image: './assets/scenes/cutscene_courtyard_arrival.webp?v=13',
      motion: 'kb-zoom-in',
      fx: 'concert_glow',
      kicker: '21H15 · COUR PRIVÉE · RUE DE LA JUSTICE',
      caption: "La lourde porte en bois s'ouvre sur une cour cachée baignée de guirlandes dorées. Dedans, Julien gratte sa guitare près du feu ; dehors, Talia et Élodie se tournent vers toi avec un grand sourire.",
      sfx: 'smitten_swell',
      buttonLabel: 'Entrer dans la cour →'
    }
  ],
  courtyard_finale: [
    {
      image: './assets/scenes/cutscene_courtyard_finale.webp?v=13',
      motion: 'kb-zoom-in',
      fx: 'romantic_bloom',
      kicker: '22H45 · RENDEZ-VOUS DEMAIN MATIN',
      caption: "Les rires s'apaisent sous les étoiles de Monpazier. Demain matin : un café sous les arcades, puis la route vers le Château de Biron avec Élodie. Cette fois, tu n'as plus aucune envie de rembobiner.",
      sfx: 'smitten_swell',
      buttonLabel: 'Finir la soirée →'
    }
  ]
};
