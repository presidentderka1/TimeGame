// Expressive Painterly Portraits (3-Tier: <npc>_<mood>.webp -> <npc>.webp oil painting -> SVG fallback)
// Automatically upgrades when you drop additional mood .webp portraits into assets/portraits/!

export function renderPortrait(containerEl, npcId, mood = 'neutral', animatePop = false) {
  if (!containerEl) return;

  const prevKey = containerEl.getAttribute('data-portrait-key');
  const nextKey = `${npcId}:${mood}`;
  if (prevKey === nextKey && containerEl.childElementCount > 0) return;
  containerEl.setAttribute('data-portrait-key', nextKey);

  // Set mood attribute so CSS applies subtle expressive lighting rim/glow even on single-image oil portraits
  containerEl.setAttribute('data-mood', mood || 'neutral');

  containerEl.innerHTML = '';
  const fallbackSvg = buildPortraitSvg(npcId, mood);
  const moodPath = `./assets/portraits/${npcId}_${mood}.webp?v=14`;
  const basePath = `./assets/portraits/${npcId}.webp?v=14`;

  const img = document.createElement('img');
  img.alt = npcId;
  img.src = moodPath;
  img.onerror = () => {
    if (img.getAttribute('data-tried-base') !== '1') {
      img.setAttribute('data-tried-base', '1');
      img.src = basePath;
    } else {
      containerEl.innerHTML = fallbackSvg;
    }
  };
  containerEl.appendChild(img);

  if (animatePop) {
    containerEl.classList.remove('portrait-react');
    void containerEl.offsetWidth;
    containerEl.classList.add('portrait-react');
  }
}

function buildPortraitSvg(npcId, mood = 'neutral') {
  const specs = {
    benoit: {
      name: 'Benoît',
      bgTop: '#473624', bgBot: '#1c1510', rim: '#f5c76b',
      skin: '#e7b590', skinShade: '#c78f69',
      hair: '#4d3b31', hairHi: '#786050', hairStyle: 'wavy-short',
      outfit: '#5a4632', collar: '#e8d8be', scarf: '#b85b35',
      beard: 'full', glasses: false, hat: 'beret', eyeColor: '#3d2a1d'
    },
    claire: {
      name: 'Claire',
      bgTop: '#57363a', bgBot: '#1e141c', rim: '#ffd996',
      skin: '#f4ccb0', skinShade: '#d9a482',
      hair: '#5a3122', hairHi: '#8c523b', hairStyle: 'messy-bun',
      outfit: '#ede2d0', collar: '#b85542', scarf: '#d67458',
      beard: 'none', glasses: false, hat: 'none', eyeColor: '#3c5e4d'
    },
    lucas: {
      name: 'Lucas',
      bgTop: '#243a54', bgBot: '#121826', rim: '#8ad4f5',
      skin: '#e9ba96', skinShade: '#c9936d',
      hair: '#241c1a', hairHi: '#4a3a35', hairStyle: 'curly-tousled',
      outfit: '#26384f', collar: '#f2eadc', scarf: '#d9a552',
      beard: 'stubble', glasses: false, hat: 'none', eyeColor: '#30241e'
    },
    mathilde: {
      name: 'Mathilde',
      bgTop: '#294842', bgBot: '#131f1e', rim: '#f3d285',
      skin: '#f0c5a6', skinShade: '#d19d7b',
      hair: '#78442a', hairHi: '#a86947', hairStyle: 'bob-waves',
      outfit: '#395d54', collar: '#f4e6cc', scarf: '#d99a4e',
      beard: 'none', glasses: true, hat: 'none', eyeColor: '#3a4f5e'
    },
    henri: {
      name: 'Henri',
      bgTop: '#3a2d52', bgBot: '#171324', rim: '#9bd2f7',
      skin: '#edc2a4', skinShade: '#cb997a',
      hair: '#cfd3dc', hairHi: '#eef2f7', hairStyle: 'swept-silver',
      outfit: '#453559', collar: '#e8e2d8', scarf: '#6ea8cf',
      beard: 'neat', glasses: true, hat: 'none', eyeColor: '#35495c'
    },
    elodie: {
      name: 'Élodie',
      bgTop: '#4a2b3f', bgBot: '#1b111c', rim: '#f7c59f',
      skin: '#f2c7ac', skinShade: '#d49d7e',
      hair: '#2a1a1c', hairHi: '#5c383d', hairStyle: 'bob-waves',
      outfit: '#9e4736', collar: '#f7ebd9', scarf: '#d9a452',
      beard: 'none', glasses: false, hat: 'none', eyeColor: '#4c3228'
    },
    julien: {
      name: 'Julien',
      bgTop: '#243c38', bgBot: '#111c1a', rim: '#8ce0c8',
      skin: '#e7b996', skinShade: '#c48f6b',
      hair: '#3b281c', hairHi: '#6b4a35', hairStyle: 'curly-tousled',
      outfit: '#34524a', collar: '#ede4d2', scarf: '#c46c3f',
      beard: 'stubble', glasses: false, hat: 'none', eyeColor: '#364d3f'
    },
    sabine: {
      name: 'Sabine',
      bgTop: '#3e334d', bgBot: '#171221', rim: '#e8c487',
      skin: '#ecc2a6', skinShade: '#c99878',
      hair: '#b9b4b0', hairHi: '#e6e2de', hairStyle: 'messy-bun',
      outfit: '#543c5e', collar: '#f5ead6', scarf: '#4f7c78',
      beard: 'none', glasses: true, hat: 'none', eyeColor: '#3d4c5c'
    },
    marc: {
      name: 'Marc',
      bgTop: '#4d3a24', bgBot: '#1c150e', rim: '#f0b65b',
      skin: '#e5b18c', skinShade: '#c28862',
      hair: '#694e36', hairHi: '#947254', hairStyle: 'wavy-short',
      outfit: '#634d35', collar: '#d9cfb8', scarf: '#993d35',
      beard: 'neat', glasses: false, hat: 'none', eyeColor: '#453528'
    },
    nadia: {
      name: 'Nadia',
      bgTop: '#4d3926', bgBot: '#1e1610', rim: '#fae0a2',
      skin: '#d9a17a', skinShade: '#b57d56',
      hair: '#1e1614', hairHi: '#42312c', hairStyle: 'messy-bun',
      outfit: '#2e4e6e', collar: '#f7f0e2', scarf: '#d98f46',
      beard: 'none', glasses: false, hat: 'none', eyeColor: '#2e2018'
    },
    talia: {
      name: 'Talia',
      bgTop: '#54353a', bgBot: '#1c1216', rim: '#f5b8a4',
      skin: '#f0c6ab', skinShade: '#d09b7c',
      hair: '#3d2720', hairHi: '#6b4638', hairStyle: 'bob-waves',
      outfit: '#b85c4a', collar: '#f7ece0', scarf: '#d48a78',
      beard: 'none', glasses: false, hat: 'none', eyeColor: '#3a251c'
    },
    bastien: {
      name: 'Bastien',
      bgTop: '#4a3028', bgBot: '#1b1210', rim: '#f5c28e',
      skin: '#ebbca0', skinShade: '#c89474',
      hair: '#5a3a28', hairHi: '#8a5d42', hairStyle: 'curly-tousled',
      outfit: '#9e4e2c', collar: '#f7ebd9', scarf: '#8a4626',
      beard: 'stubble', glasses: false, hat: 'none', eyeColor: '#5c462e'
    }
  };
  const s = specs[npcId] || specs.claire;

  // Expressive facial geometry for all 7 moods
  const moods = {
    warm: {
      aura: '#f5ca73',
      browL: 'M86 118 Q100 109 114 116', browR: 'M136 116 Q150 109 164 118',
      eyeScaleY: 0.92, pupilDy: 0, lidArc: 0,
      mouth: 'M103 175 Q125 194 147 175', mouthFill: 'rgba(130,48,54,0.38)',
      blush: 0.36, sweat: false, sparkle: true
    },
    amused: {
      aura: '#7de6a8',
      browL: 'M85 113 Q100 102 115 112', browR: 'M135 112 Q150 102 165 113',
      eyeScaleY: 0.72, pupilDy: -1, lidArc: 1,
      mouth: 'M98 172 Q125 199 152 172 Q125 184 98 172 Z', mouthFill: '#a8444d',
      blush: 0.45, sweat: false, sparkle: true
    },
    neutral: {
      aura: '#8cb6de',
      browL: 'M86 119 Q100 116 114 119', browR: 'M136 119 Q150 116 164 119',
      eyeScaleY: 1.0, pupilDy: 0, lidArc: 0,
      mouth: 'M108 179 Q125 183 142 179', mouthFill: 'none',
      blush: 0.14, sweat: false, sparkle: false
    },
    guarded: {
      aura: '#b5a2d6',
      browL: 'M86 118 L115 122', browR: 'M135 122 L164 118',
      eyeScaleY: 0.85, pupilDy: 1, lidArc: 0,
      mouth: 'M110 182 Q125 180 140 182', mouthFill: 'none',
      blush: 0.06, sweat: false, sparkle: false
    },
    skeptical: {
      aura: '#f2be63',
      browL: 'M85 121 Q100 119 115 121', browR: 'M136 114 Q150 104 165 115',
      eyeScaleY: 0.86, pupilDy: -1, lidArc: 0,
      mouth: 'M107 182 Q124 176 143 180', mouthFill: 'none',
      blush: 0.09, sweat: false, sparkle: false
    },
    annoyed: {
      aura: '#f27b90',
      browL: 'M85 113 L116 124', browR: 'M134 124 L165 113',
      eyeScaleY: 0.78, pupilDy: 0, lidArc: 0,
      mouth: 'M105 186 Q125 174 145 186', mouthFill: 'none',
      blush: 0.28, sweat: false, sparkle: false
    },
    surprised: {
      aura: '#7ccbf5',
      browL: 'M85 108 Q100 97 115 108', browR: 'M135 108 Q150 97 165 108',
      eyeScaleY: 1.18, pupilDy: 0, lidArc: 0,
      mouth: 'M117 180 A8 10 0 1 0 133 180 A8 10 0 1 0 117 180 Z', mouthFill: '#7a2f39',
      blush: 0.22, sweat: false, sparkle: true
    }
  };
  const m = moods[mood] || moods.neutral;
  const uid = `${npcId}_${mood}`;

  // Back hair layer
  let hairBack = `<path d="M68 122 Q70 52 125 50 Q180 52 182 122 Q178 158 166 174 L84 174 Q72 158 68 122 Z" fill="${s.hair}"/>`;
  if (s.hairStyle === 'messy-bun') {
    hairBack = `
      <circle cx="125" cy="44" r="30" fill="${s.hair}"/>
      <path d="M104 38 Q125 22 146 38" fill="none" stroke="${s.hairHi}" stroke-width="4" stroke-linecap="round"/>
      <path d="M66 124 Q68 54 125 54 Q182 54 184 124 Q176 168 166 184 L84 184 Q74 168 66 124 Z" fill="${s.hair}"/>`;
  } else if (s.hairStyle === 'bob-waves') {
    hairBack = `<path d="M60 124 Q58 52 125 48 Q192 52 190 124 Q194 186 172 206 L78 206 Q56 186 60 124 Z" fill="${s.hair}"/>`;
  }

  // Front hair / bangs
  let hairFront = `<path d="M72 114 Q86 64 126 62 Q166 64 178 114 Q162 88 136 90 Q106 84 72 114 Z" fill="${s.hair}"/>`;
  if (s.hairStyle === 'curly-tousled') {
    hairFront = `<path d="M70 112 Q78 62 104 60 Q125 50 148 60 Q174 64 180 112 Q162 88 144 96 Q125 82 106 96 Q88 88 70 112 Z" fill="${s.hair}"/>`;
  } else if (s.hairStyle === 'swept-silver') {
    hairFront = `<path d="M72 110 Q84 58 128 56 Q172 60 178 110 Q158 84 126 84 Q96 86 72 110 Z" fill="${s.hair}"/>`;
  }

  // Hat (Benoît's Périgord beret)
  const hatSvg = s.hat === 'beret'
    ? `<path d="M62 84 Q74 44 132 42 Q186 44 192 74 Q158 88 114 82 Q82 80 62 84 Z" fill="#2d2622" stroke="#181412" stroke-width="2"/>
       <path d="M126 42 L130 33" stroke="#2d2622" stroke-width="4" stroke-linecap="round"/>`
    : '';

  // Beard styles
  let beardSvg = '';
  if (s.beard === 'full') {
    beardSvg = `<path d="M78 156 Q80 202 125 212 Q170 202 172 156 Q154 178 125 180 Q96 178 78 156 Z" fill="${s.hair}" opacity="0.82"/>`;
  } else if (s.beard === 'neat') {
    beardSvg = `<path d="M84 164 Q88 198 125 204 Q162 198 166 164 Q148 182 125 184 Q102 182 84 164 Z" fill="${s.hair}" opacity="0.65"/>`;
  } else if (s.beard === 'stubble') {
    beardSvg = `<path d="M84 162 Q88 196 125 202 Q162 196 166 162 Q148 178 125 180 Q102 178 84 162 Z" fill="${s.hair}" opacity="0.22"/>`;
  }

  // Glasses
  const glassesSvg = s.glasses
    ? `<g stroke="#2a222e" stroke-width="3.2" fill="rgba(255,255,255,0.12)">
         <rect x="82" y="123" width="36" height="23" rx="8"/>
         <rect x="132" y="123" width="36" height="23" rx="8"/>
         <line x1="118" y1="133" x2="132" y2="133"/>
       </g>`
    : '';

  const sparkleSvg = m.sparkle
    ? `<g fill="${s.rim}" opacity="0.72">
         <path d="M206 58 L209 66 L217 69 L209 72 L206 80 L203 72 L195 69 L203 66 Z"/>
       </g>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 310" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="bg_${uid}" x1="0" y1="0" x2="0.2" y2="1">
        <stop offset="0%" stop-color="${s.bgTop}"/>
        <stop offset="100%" stop-color="${s.bgBot}"/>
      </linearGradient>
      <radialGradient id="glow_${uid}" cx="50%" cy="38%" r="58%">
        <stop offset="0%" stop-color="${m.aura}" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="${m.aura}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="skin_${uid}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${s.skin}"/>
        <stop offset="100%" stop-color="${s.skinShade}"/>
      </linearGradient>
    </defs>

    <!-- Painterly Backdrop & Rim Aura -->
    <rect width="250" height="310" fill="url(#bg_${uid})"/>
    <rect width="250" height="310" fill="url(#glow_${uid})"/>
    <!-- Subtle sunlit stone arch motif behind portrait -->
    <path d="M24 310 L24 120 A101 101 0 0 1 226 120 L226 310" fill="none" stroke="${s.rim}" stroke-opacity="0.16" stroke-width="5"/>

    ${hairBack}

    <!-- Shoulders / Clothing / Scarf -->
    <path d="M20 310 Q32 232 88 220 L162 220 Q218 232 230 310 Z" fill="${s.outfit}"/>
    <path d="M88 220 L125 260 L162 220 Z" fill="${s.collar}"/>
    <path d="M82 224 Q125 256 168 224 Q158 248 125 252 Q92 248 82 224 Z" fill="${s.scarf}" opacity="0.92"/>

    <!-- Neck & Shadow -->
    <rect x="106" y="192" width="38" height="38" rx="14" fill="${s.skinShade}"/>
    <ellipse cx="125" cy="204" rx="22" ry="12" fill="#5e3628" opacity="0.22"/>

    <!-- Ears -->
    <ellipse cx="73" cy="144" rx="9" ry="14" fill="${s.skinShade}"/>
    <ellipse cx="177" cy="144" rx="9" ry="14" fill="${s.skinShade}"/>

    <!-- Face Shape -->
    <path d="M74 132 Q74 72 125 72 Q176 72 176 132 Q176 186 125 204 Q74 186 74 132 Z" fill="url(#skin_${uid})"/>

    <!-- Soft Cheek Blush -->
    <ellipse cx="94" cy="158" rx="15" ry="9" fill="#e87474" opacity="${m.blush}"/>
    <ellipse cx="156" cy="158" rx="15" ry="9" fill="#e87474" opacity="${m.blush}"/>

    ${beardSvg}
    ${hairFront}
    ${hatSvg}

    <!-- Expressive Eyes -->
    <g transform="translate(100, 136) scale(1, ${m.eyeScaleY})">
      <ellipse cx="0" cy="0" rx="11" ry="8" fill="#fbf7f2"/>
      <circle cx="0" cy="${m.pupilDy}" r="5.6" fill="${s.eyeColor}"/>
      <circle cx="0" cy="${m.pupilDy}" r="2.8" fill="#141019"/>
      <circle cx="2.5" cy="${m.pupilDy - 2.4}" r="1.9" fill="#ffffff"/>
      <path d="M-12 -1 Q0 -10 12 -1" fill="none" stroke="#291b18" stroke-width="2.6" stroke-linecap="round"/>
    </g>
    <g transform="translate(150, 136) scale(1, ${m.eyeScaleY})">
      <ellipse cx="0" cy="0" rx="11" ry="8" fill="#fbf7f2"/>
      <circle cx="0" cy="${m.pupilDy}" r="5.6" fill="${s.eyeColor}"/>
      <circle cx="0" cy="${m.pupilDy}" r="2.8" fill="#141019"/>
      <circle cx="2.5" cy="${m.pupilDy - 2.4}" r="1.9" fill="#ffffff"/>
      <path d="M-12 -1 Q0 -10 12 -1" fill="none" stroke="#291b18" stroke-width="2.6" stroke-linecap="round"/>
    </g>

    <!-- Eyebrows -->
    <path d="${m.browL}" fill="none" stroke="${s.hair}" stroke-width="4.2" stroke-linecap="round"/>
    <path d="${m.browR}" fill="none" stroke="${s.hair}" stroke-width="4.2" stroke-linecap="round"/>

    <!-- Nose -->
    <path d="M125 134 L120 156 Q125 161 131 156" fill="none" stroke="#a66f52" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>

    <!-- Mouth -->
    <path d="${m.mouth}" fill="${m.mouthFill}" stroke="#75343b" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>

    ${glassesSvg}
    ${sparkleSvg}

    <!-- Subtle Warm Vignette Frame -->
    <rect x="0" y="258" width="250" height="52" fill="url(#bg_${uid})" opacity="0.28"/>
  </svg>`;
}
