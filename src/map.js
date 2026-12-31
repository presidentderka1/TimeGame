// Interactive Map Modal (scales from Prologue neighborhood to full Monpazier Bastide grid in Chapter 1)

import { getLocationById, getPresentNpcs } from './world.js';

export function renderMapModal({ worldData, state, onTravel }) {
  const canvas = document.getElementById('map-visual-canvas');
  const listEl = document.getElementById('map-locations-list');
  const currentLoc = getLocationById(worldData, state.day.locationId);

  if (canvas) {
    const nodes = worldData.locations;
    const linesSvg = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        linesSvg.push(
          `<line x1="${a.mapPos.x * 6}" y1="${a.mapPos.y * 2.4}" x2="${b.mapPos.x * 6}" y2="${b.mapPos.y * 2.4}" stroke="#ebc06c" stroke-opacity="0.35" stroke-width="3" stroke-dasharray="6 5"/>`
        );
      }
    }

    const pinsSvg = nodes.map((loc) => {
      const cx = loc.mapPos.x * 6;
      const cy = loc.mapPos.y * 2.4;
      const isHere = loc.id === state.day.locationId;
      const hasPins = (state.seenEvents[loc.id] || []).length > 0;
      return `
        <g>
          <circle cx="${cx}" cy="${cy}" r="${isHere ? 18 : 13}" fill="${isHere ? '#7ccbf5' : '#2f2745'}" stroke="${isHere ? '#ffffff' : '#ebc06c'}" stroke-width="3"/>
          ${hasPins ? `<circle cx="${cx + 13}" cy="${cy - 12}" r="6" fill="#ebc06c"/>` : ''}
          <text x="${cx}" y="${cy + 34}" text-anchor="middle" fill="#f6f2ea" font-family="sans-serif" font-size="13" font-weight="bold">${loc.shortName}</text>
        </g>
      `;
    }).join('');

    canvas.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 240" style="width:100%;height:auto;display:block;">
      <rect width="600" height="240" fill="#171326"/>
      <path d="M0 120 Q180 95 360 135 T600 110" fill="none" stroke="#2d2645" stroke-width="26"/>
      <path d="M295 0 L315 240" fill="none" stroke="#2d2645" stroke-width="18"/>
      ${linesSvg.join('')}
      ${pinsSvg}
    </svg>`;
  }

  if (listEl) {
    listEl.innerHTML = '';
    worldData.locations.forEach((loc) => {
      const isHere = loc.id === state.day.locationId;
      const mins = currentLoc.travelTimes?.[loc.id] ?? 5;
      const present = getPresentNpcs(worldData, state, loc.id);
      const seen = state.seenEvents[loc.id] || [];

      const btn = document.createElement('button');
      btn.className = 'map-loc-card';
      if (isHere) {
        btn.classList.add('current');
        btn.disabled = true;
      }

      const peopleStr = present.length
        ? `Présents : ${present.map((p) => p.npc.name).join(', ')}`
        : 'Personne en vue à cette heure';

      btn.innerHTML = `
        <div class="map-loc-title">${loc.name}</div>
        <div class="map-loc-meta">${isHere ? '📍 Tu es ici' : `🚶 ${mins} min à pied`} · ${peopleStr}</div>
        ${seen.length ? `<div class="map-loc-pins">📌 Souvenir : ${seen[seen.length - 1]}</div>` : ''}
      `;

      if (!isHere) {
        btn.addEventListener('click', () => onTravel(loc.id, mins));
      }
      listEl.appendChild(btn);
    });
  }
}
