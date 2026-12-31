// Clock, Time-of-Day & Authoritative World Phase Utilities (strictly integer minutes from midnight)

export function formatClock(minutes) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getTimeBand(minutes) {
  if (minutes < 12 * 60 + 30) return 'morning';
  if (minutes < 17 * 60 + 30) return 'afternoon';
  if (minutes < 20 * 60) return 'sunset';
  return 'night';
}

export function getTimeBandLabelFr(minutes) {
  const b = getTimeBand(minutes);
  if (b === 'morning') return 'Matin';
  if (b === 'afternoon') return 'Après-midi';
  if (b === 'sunset') return 'Fin de journée';
  return 'Soirée';
}

export function isWithinWindow(minutes, startMin, endMin) {
  return minutes >= startMin && minutes <= endMin;
}

// Single source of truth for live world phase & concert status (prevents stale pre-concert AI dialogue at 22h00!)
export function deriveWorldPhase(clockMinutes, dayFlags = {}, triggeredEvents = []) {
  const m = Number(clockMinutes) || 580;
  const attended = Boolean(dayFlags?.concert_attended);
  const invited = Boolean(dayFlags?.invited_to_soiree);

  let phase = 'morning_market';
  let concertStatus = 'pre_concert';
  let tenseInstruction = "Le concert acoustique à l'Église Saint-Dominique a lieu ce soir à 19h30 (parles-en au futur). Le marché du jeudi bat son plein sur Place des Cornières.";

  if (m >= 1245 || attended) {
    phase = invited ? 'late_soiree' : 'post_concert';
    concertStatus = 'post_concert';
    tenseInstruction = "CRITIQUE : Le concert acoustique de 19h30 à l'Église Saint-Dominique est TERMINÉ depuis 20h45 ! Parle TOUJOURS du concert au PASSÉ COMPOSÉ ou à l'IMPARFAIT (« c'était superbe », « le trio a assuré »), JAMAIS au futur ou comme s'il allait commencer.";
  } else if (m >= 1170) {
    phase = 'concert_live';
    concertStatus = 'concert_live';
    tenseInstruction = "Le concert acoustique de 19h30 à l'Église Saint-Dominique est EN COURS en ce moment même ! Parles-en au présent.";
  } else if (m >= 1140) {
    phase = 'evening_pre_concert';
    concertStatus = 'pre_concert_imminent';
    tenseInstruction = "Il est entre 19h00 et 19h30 : les portes de l'Église Saint-Dominique sont ouvertes et le concert commence dans quelques minutes !";
  } else if (m >= 780) {
    phase = 'afternoon_prep';
    concertStatus = 'pre_concert';
    tenseInstruction = "Le marché du jeudi matin est terminé depuis 13h00 ; c'est l'après-midi calme avant le concert acoustique de 19h30 à Saint-Dominique.";
  }

  const completedList = Array.isArray(triggeredEvents) ? triggeredEvents.join(', ') : '';
  const stateBlock = [
    '[CURRENT WORLD STATE — AUTHORITATIVE]',
    `Heure actuelle : ${formatClock(m)} (Jeudi à Monpazier, Dordogne)`,
    `Phase active : ${phase}`,
    `Statut du concert de 19h30 : ${concertStatus}`,
    `Consigne temporelle stricte : ${tenseInstruction}`,
    completedList ? `Événements déjà passés aujourd'hui : ${completedList}` : ''
  ].filter(Boolean).join('\n');

  return {
    phase,
    concertStatus,
    tenseInstruction,
    timeLabel: formatClock(m),
    stateBlock
  };
}
