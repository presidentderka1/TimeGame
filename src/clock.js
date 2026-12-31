// Clock & time-of-day utilities (zero-panic: clock only moves on travel, wait, or scene completion)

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
