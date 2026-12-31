// Painted Ken Burns Cutscene Player (Rewind Watch Reveal & Airplane -> Dordogne Arrival)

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

    const imgEl = document.getElementById('cutscene-img');
    const kickerEl = document.getElementById('cutscene-kicker');
    const captionEl = document.getElementById('cutscene-caption');
    const nextBtn = document.getElementById('cutscene-next-btn');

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
      nextBtn.textContent = panel.buttonLabel || (isLast ? 'Continue →' : 'Next →');
    }

    if (panel.sfx && this.audio) {
      if (panel.sfx === 'rewind_reveal') this.audio.playRewindCutsceneSfx();
      else if (panel.sfx === 'flight_takeoff') this.audio.playFlightCutsceneSfx('takeoff');
      else if (panel.sfx === 'flight_landing') this.audio.playFlightCutsceneSfx('landing');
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
    document.getElementById('cutscene-overlay')?.classList.add('hidden');
    if (this.audio) this.audio.stopCutsceneSfx();
    const cb = this.onDone;
    this.onDone = null;
    if (cb) cb();
  }
}

export const PROLOGUE_CUTSCENES = {
  rewind_watch_reveal: [
    {
      image: './assets/scenes/cutscene_rewind.webp?v=10',
      motion: 'kb-rewind-swirl',
      kicker: '12:10 PM · THE WATCH',
      caption: 'Too late to call her cousin… unless it isn’t noon yet. You lift your wrist and press the brass crown—the sunlit coffee shop shimmers and bends backward around you.',
      sfx: 'rewind_reveal',
      buttonLabel: 'Open Your Watch →'
    }
  ],
  airplane_to_france: [
    {
      image: './assets/scenes/cutscene_plane_clouds.webp?v=10',
      motion: 'kb-pan-right',
      kicker: '5:30 AM → OVER THE ATLANTIC',
      caption: 'Aunt Sylvie dropped you at departures with a hug and one last « Bon voyage ! ». High above a golden sea of clouds, English fades into the steady hum of the engines.',
      sfx: 'flight_takeoff',
      buttonLabel: 'Descend into France →'
    },
    {
      image: './assets/scenes/cutscene_plane_dordogne.webp?v=10',
      motion: 'kb-zoom-in',
      kicker: 'DORDOGNE, FRANCE · THURSDAY MORNING',
      caption: 'Rolling green valleys, honey limestone, terracotta rooftops—Monpazier gleams in the morning light below. From this moment on, it’s all in French.',
      sfx: 'flight_landing',
      buttonLabel: 'Step into Monpazier →'
    }
  ]
};
