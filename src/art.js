// Asset-Swappable Illustrated Art Engine (RTX 3080 .webp drop-in + high-craft SVG fallbacks)

// Renders an atmospheric location backdrop: tries assets/bg/<loc>_<band>.webp first, seamlessly falls back to SVG
export function renderLocationBackdrop(containerEl, locationId, timeBand = 'morning') {
  if (!containerEl) return;
  containerEl.innerHTML = '';

  const fallbackSvg = buildLocationSvg(locationId, timeBand);
  const imgPath = `./assets/bg/${locationId}_${timeBand}.webp`;

  const img = document.createElement('img');
  img.alt = locationId;
  img.src = imgPath;
  img.onerror = () => {
    containerEl.innerHTML = fallbackSvg;
  };
  containerEl.appendChild(img);
}

// Renders an expressive character portrait: tries assets/portraits/<npcId>_<mood>.webp first, falls back to SVG
export function renderPortrait(containerEl, npcId, mood = 'neutral') {
  if (!containerEl) return;
  containerEl.innerHTML = '';

  const fallbackSvg = buildPortraitSvg(npcId, mood);
  const imgPath = `./assets/portraits/${npcId}_${mood}.webp`;

  const img = document.createElement('img');
  img.alt = npcId;
  img.src = imgPath;
  img.onerror = () => {
    containerEl.innerHTML = fallbackSvg;
  };
  containerEl.appendChild(img);
}

function getSkyPalette(band) {
  const palettes = {
    morning:   { top: '#2b476e', mid: '#6e94b8', low: '#f5cfa0', sun: '#fff1c1', glow: '#ffd78a', lamp: 0.2 },
    afternoon: { top: '#244b7c', mid: '#568bc2', low: '#dbe7f2', sun: '#fff8d6', glow: '#ffe9aa', lamp: 0.1 },
    sunset:    { top: '#29224a', mid: '#8f4757', low: '#f29c64', sun: '#ffba73', glow: '#ff8a5b', lamp: 0.7 },
    night:     { top: '#0e1024', mid: '#1c2042', low: '#2c294b', sun: '#dce6ff', glow: '#85b6ff', lamp: 1.0 }
  };
  return palettes[band] || palettes.morning;
}

function buildLocationSvg(locId, band) {
  const p = getSkyPalette(band);
  if (locId === 'appartement') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="skyA" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${p.top}"/><stop offset="65%" stop-color="${p.mid}"/><stop offset="100%" stop-color="${p.low}"/>
        </linearGradient>
        <linearGradient id="wallA" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#2c2438"/><stop offset="100%" stop-color="#191424"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="700" fill="url(#wallA)"/>
      <!-- Large tall apartment window -->
      <rect x="420" y="65" width="380" height="330" rx="8" fill="url(#skyA)" stroke="#4c3e5e" stroke-width="10"/>
      <circle cx="670" cy="155" r="34" fill="${p.sun}" opacity="0.9"/>
      <!-- City silhouettes outside -->
      <path d="M425 390 L425 290 L485 270 L485 390 Z M495 390 L495 250 L565 250 L565 390 Z M580 390 L580 280 L670 260 L670 390 Z M685 390 L685 235 L795 255 L795 390 Z" fill="#1e1b2f" opacity="0.72"/>
      <line x1="610" y1="65" x2="610" y2="395" stroke="#4c3e5e" stroke-width="7"/>
      <line x1="420" y1="230" x2="800" y2="230" stroke="#4c3e5e" stroke-width="6"/>
      <!-- Warm sunlit beam -->
      <polygon points="420,395 800,395 960,700 220,700" fill="${p.glow}" opacity="${band === 'night' ? 0.06 : 0.14}"/>
      <!-- Hardwood floor -->
      <rect x="0" y="470" width="1200" height="230" fill="#231a26"/>
      <line x1="0" y1="470" x2="1200" y2="470" stroke="#47384d" stroke-width="4"/>
      <!-- Bed & Open Suitcase on left -->
      <rect x="55" y="405" width="330" height="145" rx="14" fill="#3a2f4d" stroke="#5c4b75" stroke-width="3"/>
      <rect x="70" y="385" width="120" height="44" rx="12" fill="#e8dcc8" opacity="0.9"/>
      <rect x="175" y="368" width="155" height="92" rx="10" fill="#7c4b34" stroke="#d9a557" stroke-width="4"/>
      <rect x="188" y="380" width="129" height="68" rx="6" fill="#5e3624"/>
      <!-- France map pinned to wall -->
      <rect x="860" y="125" width="230" height="185" rx="8" fill="#efe3c6" stroke="#8a6842" stroke-width="5"/>
      <path d="M940 160 L995 168 L1035 205 L1015 268 L955 278 L915 245 L912 195 Z" fill="#c9ad78" stroke="#6c5131" stroke-width="3"/>
      <circle cx="952" cy="248" r="6" fill="#d94e4e"/>
      <text x="965" y="252" fill="#4f3820" font-family="sans-serif" font-size="13" font-weight="bold">Monpazier</text>
      <!-- Warm bedside lamp -->
      <rect x="920" y="385" width="140" height="130" rx="8" fill="#32253d"/>
      <polygon points="965,330 1015,330 1030,375 950,375" fill="#f5d38c" opacity="${0.5 + p.lamp * 0.45}"/>
      <circle cx="990" cy="355" r="78" fill="#f7c873" opacity="${0.12 + p.lamp * 0.24}"/>
    </svg>`;
  }

  if (locId === 'cafe') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="skyC" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${p.top}"/><stop offset="60%" stop-color="${p.mid}"/><stop offset="100%" stop-color="${p.low}"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="700" fill="url(#skyC)"/>
      <!-- Street facade across the road -->
      <rect x="0" y="250" width="1200" height="230" fill="#2c2436" opacity="0.55"/>
      <!-- Warm café interior & awning -->
      <rect x="0" y="0" width="1200" height="115" fill="#7d2b37"/>
      <path d="M0 115 L1200 115 L1200 145 Q1140 165 1080 145 Q1020 165 960 145 Q900 165 840 145 Q780 165 720 145 Q660 165 600 145 Q540 165 480 145 Q420 165 360 145 Q300 165 240 145 Q180 165 120 145 Q60 165 0 145 Z" fill="#9e3847"/>
      <!-- Café sign -->
      <rect x="370" y="34" width="460" height="58" rx="10" fill="#1e1726" stroke="#ebc06c" stroke-width="3"/>
      <text x="600" y="72" text-anchor="middle" fill="#fae0a2" font-family="Georgia, serif" font-size="30" font-weight="bold">LE PETIT MATIN · CAFÉ</text>
      <!-- Warm glowing windows -->
      <rect x="80" y="185" width="320" height="240" rx="12" fill="#3a2824" stroke="#6b4b3e" stroke-width="8"/>
      <rect x="96" y="200" width="288" height="210" rx="6" fill="#f7c879" opacity="${0.22 + p.lamp * 0.35}"/>
      <!-- Espresso counter -->
      <rect x="440" y="330" width="380" height="165" rx="12" fill="#4f3328" stroke="#855a44" stroke-width="4"/>
      <rect x="520" y="268" width="110" height="62" rx="8" fill="#c7cbd4"/>
      <circle cx="575" cy="298" r="14" fill="#303642"/>
      <!-- Hanging café pendant lamps -->
      <line x1="240" y1="145" x2="240" y2="225" stroke="#1f1a24" stroke-width="3"/>
      <circle cx="240" cy="235" r="24" fill="#ffe19e" opacity="${0.55 + p.lamp * 0.4}"/>
      <line x1="630" y1="145" x2="630" y2="215" stroke="#1f1a24" stroke-width="3"/>
      <circle cx="630" cy="225" r="22" fill="#ffe19e" opacity="${0.55 + p.lamp * 0.4}"/>
      <!-- Bistro terrace floor & round tables -->
      <rect x="0" y="485" width="1200" height="215" fill="#241e2e"/>
      <ellipse cx="960" cy="520" rx="95" ry="26" fill="#e6d6bc" stroke="#8c6c46" stroke-width="4"/>
      <rect x="954" y="544" width="12" height="90" fill="#3d3548"/>
      <ellipse cx="260" cy="545" rx="88" ry="24" fill="#e6d6bc" stroke="#8c6c46" stroke-width="4"/>
      <rect x="254" y="568" width="12" height="80" fill="#3d3548"/>
    </svg>`;
  }

  // atelier — L'Atelier Express (Papeterie & Photos)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="skyT" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${p.top}"/><stop offset="100%" stop-color="${p.low}"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="700" fill="#201d2e"/>
    <!-- Large storefront glass -->
    <rect x="60" y="95" width="440" height="330" rx="8" fill="url(#skyT)" opacity="0.62" stroke="#4f4868" stroke-width="8"/>
    <!-- Shop Sign -->
    <rect x="540" y="75" width="590" height="76" rx="10" fill="#18263a" stroke="#7ccbf5" stroke-width="3"/>
    <text x="835" y="122" text-anchor="middle" fill="#d7f0ff" font-family="Georgia, serif" font-size="28" font-weight="bold">L'ATELIER EXPRESS · PHOTOS &amp; COPIES</text>
    <!-- Shelving with yellow envelopes & boxes -->
    <rect x="560" y="190" width="550" height="235" rx="8" fill="#29243b" stroke="#4b4266" stroke-width="3"/>
    <line x1="560" y1="265" x2="1110" y2="265" stroke="#5b5078" stroke-width="5"/>
    <line x1="560" y1="340" x2="1110" y2="340" stroke="#5b5078" stroke-width="5"/>
    <rect x="595" y="212" width="64" height="48" rx="4" fill="#e8be5a"/>
    <rect x="675" y="212" width="64" height="48" rx="4" fill="#e8be5a"/>
    <rect x="755" y="212" width="64" height="48" rx="4" fill="#6ea5d8"/>
    <rect x="850" y="285" width="90" height="50" rx="5" fill="#d97b59"/>
    <rect x="965" y="285" width="110" height="50" rx="5" fill="#78b89b"/>
    <!-- Service counter -->
    <rect x="0" y="455" width="1200" height="245" fill="#191625"/>
    <rect x="480" y="420" width="660" height="120" rx="12" fill="#3a334e" stroke="#6c608c" stroke-width="4"/>
    <!-- Opening hours placard on glass -->
    <rect x="115" y="165" width="195" height="110" rx="8" fill="#f7eedc" stroke="#2c3e55" stroke-width="4"/>
    <text x="212" y="205" text-anchor="middle" fill="#1f2c3d" font-family="sans-serif" font-size="16" font-weight="bold">HORAIRES MARDI</text>
    <text x="212" y="236" text-anchor="middle" fill="#b03648" font-family="sans-serif" font-size="15" font-weight="bold">09h00 – 12h00</text>
    <text x="212" y="260" text-anchor="middle" fill="#4f5c6e" font-family="sans-serif" font-size="12">(Fermeture exceptionnelle)</text>
  </svg>`;
}

// Expressive stylized illustrated SVG portraits reacting to 7 moods
function buildPortraitSvg(npcId, mood = 'neutral') {
  const specs = {
    camille: {
      bg1: '#42315a', bg2: '#1f182e',
      skin: '#f2cbb2', hair: '#4a281d', hairStyle: 'long-wavy',
      outfit: '#c95e4b', accent: '#f5d284', glasses: false, beard: false
    },
    enzo: {
      bg1: '#3d3024', bg2: '#1c1614',
      skin: '#e7b898', hair: '#241b18', hairStyle: 'curly-short',
      outfit: '#345c4f', accent: '#d9a45b', glasses: false, beard: true
    },
    nadia: {
      bg1: '#233b52', bg2: '#141c2c',
      skin: '#d9a583', hair: '#1d1924', hairStyle: 'bun',
      outfit: '#354b73', accent: '#8ad4f5', glasses: true, beard: false
    },
    herve: {
      bg1: '#3d3629', bg2: '#1c1916',
      skin: '#ecc2a6', hair: '#c9cdd4', hairStyle: 'short-silver',
      outfit: '#6b4f3a', accent: '#e3c07d', glasses: true, beard: true
    }
  };
  const s = specs[npcId] || specs.camille;

  // Mood expressions (eyebrows, eyes, mouth, aura)
  const moodMap = {
    warm:      { aura: '#f5ca73', browL: 'M82 96 Q92 90 102 95', browR: 'M118 95 Q128 90 138 96', mouth: 'M95 138 Q110 151 125 138', blush: 0.35 },
    amused:    { aura: '#7de6a8', browL: 'M82 93 Q92 86 102 93', browR: 'M118 93 Q128 86 138 93', mouth: 'M92 136 Q110 154 128 136', blush: 0.42 },
    neutral:   { aura: '#8cb6de', browL: 'M82 97 L102 97', browR: 'M118 97 L138 97', mouth: 'M98 141 Q110 143 122 141', blush: 0.12 },
    guarded:   { aura: '#b5a2d6', browL: 'M82 95 L103 99', browR: 'M117 99 L138 95', mouth: 'M99 143 L121 142', blush: 0.05 },
    skeptical: { aura: '#f2be63', browL: 'M82 98 L102 96', browR: 'M118 91 Q128 87 138 94', mouth: 'M98 143 Q112 139 124 142', blush: 0.08 },
    annoyed:   { aura: '#f27b90', browL: 'M82 92 L104 101', browR: 'M116 101 L138 92', mouth: 'M96 146 Q110 138 124 146', blush: 0.25 },
    surprised: { aura: '#7ccbf5', browL: 'M82 90 Q92 82 102 90', browR: 'M118 90 Q128 82 138 90', mouth: 'M103 141 A7 7 0 1 0 117 141 A7 7 0 1 0 103 141', blush: 0.2 }
  };
  const m = moodMap[mood] || moodMap.neutral;

  const hairBack = s.hairStyle === 'long-wavy'
    ? `<path d="M56 96 Q50 175 68 205 L152 205 Q170 175 164 96 Q158 42 110 40 Q62 42 56 96 Z" fill="${s.hair}"/>`
    : s.hairStyle === 'bun'
    ? `<circle cx="110" cy="40" r="24" fill="${s.hair}"/><path d="M62 96 Q64 46 110 46 Q156 46 158 96 Z" fill="${s.hair}"/>`
    : `<path d="M62 95 Q64 44 110 44 Q156 44 158 95 Z" fill="${s.hair}"/>`;

  const hairFront = s.hairStyle === 'curly-short'
    ? `<path d="M65 88 Q74 54 110 52 Q146 54 155 88 Q144 74 128 76 Q110 68 92 76 Q76 74 65 88 Z" fill="${s.hair}"/>`
    : s.hairStyle === 'short-silver'
    ? `<path d="M66 88 Q72 52 110 50 Q148 52 154 88 Q138 72 110 72 Q82 72 66 88 Z" fill="${s.hair}"/>`
    : `<path d="M64 92 Q78 52 114 54 Q148 56 156 92 Q142 74 118 76 Q90 72 64 92 Z" fill="${s.hair}"/>`;

  const glassesSvg = s.glasses
    ? `<g stroke="#221e2b" stroke-width="3" fill="rgba(255,255,255,0.12)">
         <rect x="78" y="102" width="26" height="16" rx="5"/>
         <rect x="116" y="102" width="26" height="16" rx="5"/>
         <line x1="104" y1="110" x2="116" y2="110"/>
       </g>`
    : '';

  const beardSvg = s.beard
    ? `<path d="M76 132 Q78 164 110 168 Q142 164 144 132 Q132 148 110 150 Q88 148 76 132 Z" fill="${s.hair}" opacity="0.45"/>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice">
    <defs>
      <radialGradient id="pbg_${npcId}_${mood}" cx="50%" cy="35%" r="72%">
        <stop offset="0%" stop-color="${s.bg1}"/><stop offset="100%" stop-color="${s.bg2}"/>
      </radialGradient>
    </defs>
    <rect width="220" height="240" fill="url(#pbg_${npcId}_${mood})"/>
    <circle cx="110" cy="108" r="72" fill="${m.aura}" opacity="0.16"/>
    ${hairBack}
    <!-- Shoulders / Outfit -->
    <path d="M32 240 Q42 184 82 178 L138 178 Q178 184 188 240 Z" fill="${s.outfit}"/>
    <path d="M90 178 L110 202 L130 178 Z" fill="${s.accent}" opacity="0.88"/>
    <!-- Neck -->
    <rect x="96" y="154" width="28" height="32" rx="10" fill="${s.skin}"/>
    <!-- Head -->
    <ellipse cx="110" cy="112" rx="44" ry="52" fill="${s.skin}"/>
    <!-- Subtle blush -->
    <ellipse cx="86" cy="126" rx="10" ry="6" fill="#e87a7a" opacity="${m.blush}"/>
    <ellipse cx="134" cy="126" rx="10" ry="6" fill="#e87a7a" opacity="${m.blush}"/>
    ${beardSvg}
    ${hairFront}
    <!-- Eyes -->
    <circle cx="91" cy="110" r="4.5" fill="#1d1826"/>
    <circle cx="129" cy="110" r="4.5" fill="#1d1826"/>
    <circle cx="92.5" cy="108.5" r="1.4" fill="#ffffff"/>
    <circle cx="130.5" cy="108.5" r="1.4" fill="#ffffff"/>
    <!-- Eyebrows -->
    <path d="${m.browL}" fill="none" stroke="#2c1d18" stroke-width="3.2" stroke-linecap="round"/>
    <path d="${m.browR}" fill="none" stroke="#2c1d18" stroke-width="3.2" stroke-linecap="round"/>
    <!-- Nose -->
    <path d="M110 112 L107 125 L113 126" fill="none" stroke="#b88468" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Mouth -->
    <path d="${m.mouth}" fill="none" stroke="#6e3636" stroke-width="3.2" stroke-linecap="round"/>
    ${glassesSvg}
  </svg>`;
}
