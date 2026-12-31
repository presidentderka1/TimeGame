// Interactive Map Modal: Prologue Neighborhood View <-> Full 8-Entrance Monpazier Bastide Map

import { getNpcScheduleInWorld } from './painted_world.js';

export function renderMapModal({ worldData, state, onJumpToScene }) {
  const mapStage = document.getElementById('map-visual-canvas');
  const listEl = document.getElementById('map-locations-list');
  const introEl = document.getElementById('modal-map-intro');
  const mins = state.day.clockMinutes;
  const activeSceneId = state.day.sceneId || worldData.startSceneId;
  const isPrologue = state.act === 'prologue';

  if (introEl) {
    introEl.textContent = isPrologue
      ? 'Your neighborhood on the day before your flight to France. Click a location below to head over.'
      : 'Explore la vraie bastide de Monpazier (Place des Cornières, Halle au sud et Église Saint-Dominique au nord-est). Clique sur un lieu pour t\'y rendre.';
  }

  if (mapStage) {
    if (isPrologue) {
      // Clean stylized 2-stop neighborhood visual map for the Prologue
      const homeHere = activeSceneId === 'home';
      const cafeHere = activeSceneId === 'cafe';
      mapStage.innerHTML = `
        <div class="prologue-map-card">
          <div class="prologue-map-node ${homeHere ? 'is-here' : ''}" data-scene-id="home">
            <img src="./assets/scenes/prologue_home.webp?v=10" alt="Home" />
            <div class="prologue-map-label">${homeHere ? '📍 ' : ''}Home · Living Room</div>
          </div>
          <div class="prologue-map-connector">🚶 15 min walk ↔</div>
          <div class="prologue-map-node ${cafeHere ? 'is-here' : ''}" data-scene-id="cafe">
            <img src="./assets/scenes/prologue_cafe.webp?v=10" alt="The Corner Roast" />
            <div class="prologue-map-label">${cafeHere ? '📍 ' : ''}The Corner Roast · Coffee Shop</div>
          </div>
        </div>
      `;
      mapStage.querySelectorAll('.prologue-map-node').forEach((node) => {
        node.addEventListener('click', () => {
          const sid = node.getAttribute('data-scene-id');
          if (sid && onJumpToScene) onJumpToScene(sid);
        });
      });
    } else {
      const visibleScenes = Object.values(worldData.scenes).filter((sc) => sc.id !== 'soiree_maison' || state.day?.dayFlags?.invited_to_soiree);
      const pinsHtml = visibleScenes.map((sc) => {
        const isHere = sc.id === activeSceneId;
        const npcsHere = Object.values(worldData.npcs)
          .filter((n) => getNpcScheduleInWorld(n, mins, state)?.sceneId === sc.id)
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
          <img src="./assets/scenes/monpazier_map.webp?v=10" alt="Plan de Monpazier" class="bastide-map-img" />
          ${pinsHtml}
        </div>
        <div id="map-aerial-wrap" class="bastide-map-wrap hidden">
          <img src="./assets/scenes/place_aerial.webp?v=10" alt="Vue aérienne de Monpazier" class="bastide-map-img bastide-aerial-img" />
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
  }

  if (listEl) {
    listEl.innerHTML = '';
    Object.values(worldData.scenes).filter((sc) => sc.id !== 'soiree_maison' || state.day?.dayFlags?.invited_to_soiree).forEach((sc) => {
      const isHere = sc.id === activeSceneId;
      const present = Object.values(worldData.npcs)
        .filter((n) => getNpcScheduleInWorld(n, mins, state)?.sceneId === sc.id)
        .map((n) => n.name);

      const card = document.createElement('button');
      card.className = `map-loc-card ${isHere ? 'current' : ''}`;
      const peopleText = isPrologue
        ? (present.length ? '👥 Here now: ' + present.join(', ') : 'Quiet right now')
        : (present.length ? '👥 Présents : ' + present.join(', ') : 'Quartier calme à cette heure');
      card.innerHTML = `
        <div class="map-loc-title">${isHere ? '📍 ' : ''}${sc.name}</div>
        <div class="map-loc-meta">${sc.subtitle || ''}</div>
        <div class="map-loc-pins">${peopleText}</div>
      `;
      card.addEventListener('click', () => {
        if (onJumpToScene) onJumpToScene(sc.id);
      });
      listEl.appendChild(card);
    });
  }
}
