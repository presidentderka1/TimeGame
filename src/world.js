// Illustrated Location View Controller: deterministic NPC schedules, eavesdrops, & contextual scene picker

import { getTimeBand, isWithinWindow, formatClock } from './clock.js';
import { renderLocationBackdrop, renderPortrait } from './art.js';
import { hasItem, hasMemory } from './state.js';

export function getLocationById(worldData, locId) {
  return worldData.locations.find((l) => l.id === locId) || worldData.locations[0];
}

export function getPresentNpcs(worldData, state, locationId) {
  const min = state.day.clockMinutes;
  const list = [];
  for (const npc of Object.values(worldData.npcs)) {
    const slot = (npc.schedules || []).find(
      (s) => s.location === locationId && isWithinWindow(min, s.start, s.end)
    );
    if (slot) {
      list.push({ npc, activity: slot.activity });
    }
  }
  return list;
}

export function getActiveEavesdrops(worldData, state, locationId) {
  const min = state.day.clockMinutes;
  return (worldData.eavesdrops || []).filter(
    (ev) => ev.location === locationId && isWithinWindow(min, ev.start, ev.end)
  );
}

// Determines which authored scene triggers for an NPC given current memory, items, flags & clock
export function resolveNpcSceneId(npcId, state, scenesData) {
  const hasPacket = hasItem(state, 'dossier_adaptateur');
  const knowsCode = hasMemory(state, 'mem_code_4812');
  const askedWithoutCode = Boolean(state.day.dayFlags.askedNadiaWithoutCode);
  const pastNoon = state.day.clockMinutes >= 12 * 60;

  if (npcId === 'camille') {
    if (hasPacket && !state.day.completedScenes.camille_farewell) {
      return 'camille_farewell';
    }
    if ((askedWithoutCode || pastNoon) && !hasPacket && !knowsCode) {
      return 'camille_gives_code';
    }
    if (state.day.locationId === 'appartement' && !state.day.completedScenes.camille_morning && !pastNoon) {
      return 'camille_morning';
    }
    if (knowsCode && pastNoon && !hasPacket) {
      return 'camille_gives_code';
    }
    return state.day.completedScenes.camille_morning ? 'camille_cafe_chat' : 'camille_morning';
  }

  if (npcId === 'nadia') {
    if (knowsCode && !hasPacket) {
      return 'nadia_success_visit';
    }
    return 'nadia_first_visit';
  }

  if (npcId === 'enzo') return 'enzo_chat';
  if (npcId === 'herve') return 'herve_chat';

  return Object.keys(scenesData).find((k) => scenesData[k].npcId === npcId) || null;
}

export function computeObjectiveWhisper(state) {
  if (state.chapterCompleted.prologue) {
    return { text: "Prologue terminé ! Tu es prêt pour le Chapitre 1 à Monpazier.", pulseWatch: false };
  }
  if (state.day.dayFlags.readyToSleep) {
    return { text: "Tout est prêt ! Rentre à ton appartement et clique sur 🌙 Dormir pour verrouiller la journée.", pulseWatch: false };
  }
  if (hasItem(state, 'dossier_adaptateur')) {
    return { text: "Super ! Retrouve Camille (au Petit Matin ou à ton appartement) pour récupérer son carnet de Dordogne.", pulseWatch: false };
  }
  if (hasMemory(state, 'mem_code_4812') && state.day.clockMinutes >= 12 * 60) {
    return {
      text: "Tu connais maintenant le code 4812, mais Nadia a fermé à midi ! Ouvre ta montre ⏳ Chrono pour rembobiner à ce matin.",
      pulseWatch: true
    };
  }
  if (hasMemory(state, 'mem_code_4812')) {
    return { text: "Tu as le code 4812 en mémoire ! File à L'Atelier Express avant 12h00 voir Nadia.", pulseWatch: false };
  }
  if (state.day.dayFlags.askedNadiaWithoutCode || state.day.clockMinutes >= 12 * 60) {
    return { text: "Retrouve Camille (au Petit Matin ou à ton appartement) pour lui demander le code à 4 chiffres du dossier.", pulseWatch: false };
  }
  if (state.day.completedScenes.camille_morning) {
    return { text: "Explore le quartier : passe à L'Atelier Express pour ton dossier & adaptateur, ou prends un café au Petit Matin.", pulseWatch: false };
  }
  return { text: "Parle à Camille pour faire le point sur ton départ en France demain matin.", pulseWatch: false };
}

export function renderLocationStage({ worldData, scenesData, state, audio, onTalkNpc, onEavesdrop, onHotspot }) {
  const loc = getLocationById(worldData, state.day.locationId);
  const band = getTimeBand(state.day.clockMinutes);

  const stageEl = document.getElementById('scene-stage');
  if (stageEl) stageEl.setAttribute('data-band', band);

  // Backdrop & atmospheric description
  renderLocationBackdrop(document.getElementById('scene-backdrop'), loc.id, band);
  const descEl = document.getElementById('scene-desc-text');
  if (descEl) {
    descEl.textContent = (loc.descByBand && loc.descByBand[band]) || loc.descByBand?.morning || '';
  }

  // Start subtle placeholder ambient for current time band
  audio.startAmbient(band);

  // Render Eavesdrop pairs
  const evRack = document.getElementById('eavesdrop-rack');
  const activeEavesdrops = getActiveEavesdrops(worldData, state, loc.id);
  if (evRack) {
    evRack.innerHTML = '';
    activeEavesdrops.forEach((ev) => {
      const card = document.createElement('button');
      card.className = 'eavesdrop-card';
      const heard = Boolean(state.day.heardEavesdrops[ev.id]);
      card.innerHTML = `
        <div class="eavesdrop-icon">👂</div>
        <div>
          <div class="eavesdrop-title">${ev.title}${heard ? ' (déjà écouté)' : ''}</div>
          <div class="eavesdrop-sub">${ev.subtitle}</div>
        </div>
      `;
      card.addEventListener('click', () => onEavesdrop(ev));
      evRack.appendChild(card);
    });
  }

  // Render Present NPCs
  const npcRack = document.getElementById('npc-stage-rack');
  const present = getPresentNpcs(worldData, state, loc.id);
  if (npcRack) {
    npcRack.innerHTML = '';
    if (!present.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-location-note';
      if (loc.id === 'atelier' && state.day.clockMinutes >= 12 * 60) {
        empty.textContent = `🔒 L'Atelier Express est fermé depuis 12:00 (il est ${formatClock(state.day.clockMinutes)}). Utilise 🗺️ Carte ou ⏳ Chrono pour rembobiner à ce matin !`;
      } else {
        empty.textContent = "Il n'y a personne à qui parler ici à cette heure-ci. Tu peux attendre ou explorer un autre lieu sur 🗺️ Carte.";
      }
      npcRack.appendChild(empty);
    } else {
      present.forEach(({ npc, activity }) => {
        const mood = state.day.npcMoods[npc.id] || 'neutral';
        const card = document.createElement('button');
        card.className = 'npc-card';

        const pWrap = document.createElement('div');
        pWrap.className = 'npc-card-portrait';
        renderPortrait(pWrap, npc.id, mood);

        const badge = document.createElement('span');
        badge.className = 'npc-card-badge';
        badge.textContent = npc.register === 'vous' ? 'Vous' : 'Tu';
        pWrap.appendChild(badge);

        const body = document.createElement('div');
        body.className = 'npc-card-body';
        body.innerHTML = `
          <div class="npc-card-name">${npc.name}</div>
          <div class="npc-card-role">${npc.role}</div>
          <div class="npc-card-activity">${activity}</div>
        `;

        card.appendChild(pWrap);
        card.appendChild(body);
        card.addEventListener('click', () => {
          const sceneId = resolveNpcSceneId(npc.id, state, scenesData);
          if (sceneId && scenesData[sceneId]) onTalkNpc(scenesData[sceneId]);
        });
        npcRack.appendChild(card);
      });
    }
  }

  // Render Scene Hotspots
  const hsRack = document.getElementById('hotspot-rack');
  if (hsRack) {
    hsRack.innerHTML = '';
    (loc.hotspots || []).forEach((hs) => {
      const btn = document.createElement('button');
      btn.className = 'hotspot-btn';
      if (hs.style === 'sleep') btn.classList.add('hotspot-btn-sleep');
      btn.textContent = `${hs.icon} ${hs.label}`;
      btn.addEventListener('click', () => onHotspot(hs));
      hsRack.appendChild(btn);
    });
  }

  // Background voice preload for opening lines in this location (0ms on tap!)
  const preloadQueue = [];
  present.forEach(({ npc }) => {
    const sid = resolveNpcSceneId(npc.id, state, scenesData);
    const sc = sid ? scenesData[sid] : null;
    const firstLine = sc?.nodes?.[sc.startNode]?.text;
    if (firstLine) {
      preloadQueue.push({
        text: firstLine.replace(/\{PLAYER\}/g, state.displayName || 'Voyageur'),
        voiceName: npc.voiceName,
        gender: npc.gender
      });
    }
  });
  activeEavesdrops.forEach((ev) => {
    const l0 = ev.lines?.[0];
    const sp = l0 ? worldData.npcs[l0.speaker] : null;
    if (l0 && sp) {
      preloadQueue.push({ text: l0.text, voiceName: sp.voiceName, gender: sp.gender });
    }
  });
  audio.preloadLines(preloadQueue);
}
