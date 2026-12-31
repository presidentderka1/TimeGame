// Interactive Monpazier Bastide Map (Corrected 8-Entrance Watercolor Map + Aerial Panorama View)

import { getNpcScheduleInWorld } from './painted_world.js';

export function renderMapModal({ worldData, state, onJumpToScene }) {
  const mapStage = document.getElementById('map-visual-canvas');
  const listEl = document.getElementById('map-locations-list');
  const mins = state.day.clockMinutes;
  const activeSceneId = state.day.sceneId || 'place_cornieres';

  if (mapStage) {
    // Build interactive pins overlaid directly on the exact 8-entrance watercolor Monpazier map!
    const pinsHtml = Object.values(worldData.scenes).map((sc) => {
      const isHere = sc.id === activeSceneId;
      const npcsHere = Object.values(worldData.npcs)
        .filter((n) => getNpcScheduleInWorld(n, mins)?.sceneId === sc.id)
        .map((n) => n.name);
      const pin = sc.mapPin || { x: 50, y: 50 };
      return `
        <button class="bastide-map-pin ${isHere ? 'is-here' : ''}"
                data-scene-id="${sc.id}"
                style="left:${pin.x}%; top:${pin.y}%;"
                title="${sc.name}${npcsHere.length ? ' — ' + npcsHere.join(', ') : ''}">
          <span class="pin-dot">${isHere ? '📍' : '✦'}</span>
          <span class="pin-label">${sc.shortName}</span>
        </button>
      `;
    }).join('');

    mapStage.innerHTML = `
      <div class="map-view-switch">
        <button type="button" class="btn-mini map-mode-btn active" data-map-mode="watercolor">🗺️ Plan de la Bastide (8 entrées)</button>
        <button type="button" class="btn-mini map-mode-btn" data-map-mode="aerial">🦅 Vue aérienne de Monpazier</button>
      </div>
      <div id="map-watercolor-wrap" class="bastide-map-wrap">
        <img src="./assets/scenes/monpazier_map.webp?v=3" alt="Plan de Monpazier" class="bastide-map-img" />
        ${pinsHtml}
      </div>
      <div id="map-aerial-wrap" class="bastide-map-wrap hidden">
        <img src="./assets/scenes/place_aerial.webp?v=3" alt="Vue aérienne de Monpazier" class="bastide-map-img bastide-aerial-img" />
        <div class="aerial-caption">Monpazier · Place des Cornières, Halle au sud et Église Saint-Dominique au nord-est</div>
      </div>
    `;

    mapStage.querySelectorAll('.bastide-map-pin').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.getAttribute('data-scene-id');
        if (sid && onJumpToScene) onJumpToScene(sid);
      });
    });

    mapStage.querySelectorAll('.map-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-map-mode');
        mapStage.querySelectorAll('.map-mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
        mapStage.querySelector('#map-watercolor-wrap')?.classList.toggle('hidden', mode !== 'watercolor');
        mapStage.querySelector('#map-aerial-wrap')?.classList.toggle('hidden', mode !== 'aerial');
      });
    });
  }

  if (listEl) {
    listEl.innerHTML = '';
    Object.values(worldData.scenes).forEach((sc) => {
      const isHere = sc.id === activeSceneId;
      const present = Object.values(worldData.npcs)
        .filter((n) => getNpcScheduleInWorld(n, mins)?.sceneId === sc.id)
        .map((n) => n.name);

      const card = document.createElement('button');
      card.className = `map-loc-card ${isHere ? 'current' : ''}`;
      card.innerHTML = `
        <div class="map-loc-title">${isHere ? '📍 ' : ''}${sc.name}</div>
        <div class="map-loc-meta">${sc.subtitle || ''}</div>
        <div class="map-loc-pins">${present.length ? '👥 Présents : ' + present.join(', ') : 'Quartier calme à cette heure'}</div>
      `;
      card.addEventListener('click', () => {
        if (onJumpToScene) onJumpToScene(sc.id);
      });
      listEl.appendChild(card);
    });
  }
}
