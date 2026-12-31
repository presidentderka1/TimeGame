// Interactive Monpazier Bastide Grid Map (live hero dot, live NPC dots, click to walk or fast-jump)

import { getNpcScheduledSlot } from './world_canvas.js';

export function renderMapModal({ worldData, state, onWalkToZone, onJumpToZone }) {
  const canvas = document.getElementById('map-visual-canvas');
  const listEl = document.getElementById('map-locations-list');
  const mins = state.day.clockMinutes;

  if (canvas) {
    const scaleX = 640 / worldData.worldWidth;
    const scaleY = 440 / worldData.worldHeight;

    const buildingsSvg = (worldData.colliders || [])
      .filter((c) => c.kind !== 'border')
      .map((c) => {
        const fill = c.kind === 'church' ? '#b9a684'
          : c.kind === 'boulangerie' ? '#c96248'
          : c.kind.startsWith('stall') ? '#d4a357'
          : c.kind === 'table' ? '#e8dbc2'
          : '#7d4d3a';
        return `<rect x="${(c.x * scaleX).toFixed(1)}" y="${(c.y * scaleY).toFixed(1)}" width="${Math.max(4, c.w * scaleX).toFixed(1)}" height="${Math.max(4, c.h * scaleY).toFixed(1)}" rx="2" fill="${fill}" opacity="0.9"/>`;
      }).join('');

    const npcsSvg = Object.values(worldData.npcs).map((npc) => {
      const slot = getNpcScheduledSlot(npc, mins);
      if (!slot) return '';
      const nx = (slot.x * scaleX).toFixed(1);
      const ny = (slot.y * scaleY).toFixed(1);
      return `<g>
        <circle cx="${nx}" cy="${ny}" r="6" fill="#ebc06c" stroke="#181424" stroke-width="1.5"/>
        <text x="${nx}" y="${Number(ny) - 9}" text-anchor="middle" fill="#fae0a2" font-family="sans-serif" font-size="10" font-weight="bold">${npc.name}</text>
      </g>`;
    }).join('');

    const hx = ((state.day.heroX || 1152) * scaleX).toFixed(1);
    const hy = ((state.day.heroY || 768) * scaleY).toFixed(1);

    canvas.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 440" style="width:100%;height:auto;display:block;">
      <rect width="640" height="440" fill="#2c241e"/>
      <rect x="20" y="20" width="600" height="400" fill="#9c8a6b" opacity="0.32"/>
      ${buildingsSvg}
      <!-- Landmark labels -->
      <text x="290" y="265" text-anchor="middle" fill="#f6f2ea" font-family="Georgia, serif" font-size="12" font-weight="bold" opacity="0.8">PLACE DES CORNIÈRES</text>
      <text x="228" y="198" text-anchor="middle" fill="#ffe6b0" font-family="sans-serif" font-size="10" font-weight="bold">LA HALLE</text>
      <text x="330" y="48" text-anchor="middle" fill="#ffffff" font-family="Georgia, serif" font-size="11" font-weight="bold">ÉGLISE ST-DOMINIQUE</text>
      <text x="572" y="185" text-anchor="middle" fill="#ffe6b0" font-family="sans-serif" font-size="10" font-weight="bold">BOULANGERIE</text>
      <text x="68" y="218" text-anchor="middle" fill="#d9eefc" font-family="sans-serif" font-size="10">CARREYROU</text>
      ${npcsSvg}
      <!-- Hero live marker -->
      <circle cx="${hx}" cy="${hy}" r="8" fill="#7ccbf5" stroke="#ffffff" stroke-width="2.5"/>
      <text x="${hx}" y="${Number(hy) + 19}" text-anchor="middle" fill="#7ccbf5" font-family="sans-serif" font-size="11" font-weight="bold">Toi</text>
    </svg>`;
  }

  if (listEl) {
    listEl.innerHTML = '';
    worldData.zones.forEach((z) => {
      const isHere = z.id === state.day.locationId;
      const card = document.createElement('div');
      card.className = `map-loc-card ${isHere ? 'current' : ''}`;
      card.innerHTML = `
        <div class="map-loc-title">${z.name}</div>
        <div class="map-loc-meta">${z.desc}</div>
        <div class="settings-row" style="margin-top:6px;">
          <button class="btn-mini btn-map-walk">🚶 Y marcher</button>
          <button class="btn-mini-gold btn-map-jump">⚡ Aller direct</button>
        </div>
      `;
      card.querySelector('.btn-map-walk')?.addEventListener('click', () => onWalkToZone(z));
      card.querySelector('.btn-map-jump')?.addEventListener('click', () => onJumpToZone(z));
      listEl.appendChild(card);
    });
  }
}
