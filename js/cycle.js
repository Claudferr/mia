const RING_WEAR_DAYS = 21;
const RING_BREAK_DAYS = 7;
const REMINDER_BEFORE_DAYS = 2;

function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatItalianDate(isoStr) {
  if (!isoStr) return '—';
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('it-IT', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

function formatShortDate(isoStr) {
  if (!isoStr) return '—';
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('it-IT', {
    day: 'numeric',
    month: 'short'
  });
}

function daysBetween(startISO, endISO) {
  const a = new Date(startISO + 'T00:00:00');
  const b = new Date(endISO + 'T00:00:00');
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

function addDays(isoStr, days) {
  const d = new Date(isoStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function paintRange(markers, startISO, endISO, type) {
  let curr = startISO;
  while (curr <= endISO) {
    markers[curr] = type;
    curr = addDays(curr, 1);
  }
}

function calculateCyclePrediction(cycles) {
  const dayMarkers = {};

  if (!Array.isArray(cycles) || !cycles.length) {
    return {
      nextDate: null,
      nextActionLabel: '—',
      currentBadge: 'Nessun anello registrato',
      preCycleText: '—',
      ovulationText: '—',
      fertileText: 'Rimettere dopo 7 giorni di pausa',
      summary: 'Registra il giorno in cui hai messo l’anello (Giorno 1).',
      alertMessage: null,
      dayMarkers
    };
  }

  const sorted = [...cycles].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const lastCycle = sorted[sorted.length - 1];
  const startDate = lastCycle.startDate;

  const wearEndDate = addDays(startDate, RING_WEAR_DAYS - 1);
  const removeDate = addDays(startDate, RING_WEAR_DAYS);
  const breakEndDate = addDays(removeDate, RING_BREAK_DAYS - 1);
  const reinsertDate = addDays(removeDate, RING_BREAK_DAYS);
  const preAlertDate = addDays(removeDate, -REMINDER_BEFORE_DAYS);

  let anchor = startDate;
  for (let i = 0; i < 3; i++) {
    const wEnd = addDays(anchor, RING_WEAR_DAYS - 1);
    const rDate = addDays(anchor, RING_WEAR_DAYS);
    const bEnd = addDays(rDate, RING_BREAK_DAYS - 1);
    const nextIns = addDays(rDate, RING_BREAK_DAYS);
    const alertD = addDays(rDate, -REMINDER_BEFORE_DAYS);

    paintRange(dayMarkers, anchor, wEnd, 'period');
    dayMarkers[alertD] = 'pre';
    dayMarkers[rDate] = 'pre';
    paintRange(dayMarkers, rDate, bEnd, 'fertile');
    dayMarkers[nextIns] = 'ovulation';

    anchor = nextIns;
  }

  const today = todayISO();
  const dayNumber = daysBetween(startDate, today) + 1;

  let currentBadge = 'Con anello';
  let nextActionDate = removeDate;
  let nextActionLabel = `Togliere il ${formatShortDate(removeDate)}`;
  let alertMessage = null;

  if (today < startDate) {
    currentBadge = 'Inizio programmato';
    nextActionDate = startDate;
    nextActionLabel = formatItalianDate(startDate);
  } else if (today >= startDate && today < preAlertDate) {
    currentBadge = `Giorno ${dayNumber} di 21 (con anello)`;
    nextActionDate = removeDate;
    nextActionLabel = `Togliere il ${formatShortDate(removeDate)}`;
  } else if (today >= preAlertDate && today < removeDate) {
    const daysLeft = daysBetween(today, removeDate);
    currentBadge = `Quasi 21 giorni (giorno ${dayNumber}/21)`;
    nextActionDate = removeDate;
    nextActionLabel = `Tra ${daysLeft} gg (${formatShortDate(removeDate)})`;
    alertMessage = `Promemoria anello: mancano ${daysLeft} giorni alla rimozione (21 giorni).`;
  } else if (today === removeDate) {
    currentBadge = 'Oggi togliere l’anello (21 gg completati)';
    nextActionDate = removeDate;
    nextActionLabel = 'Oggi (21° giorno)';
    alertMessage = 'Oggi hai completato i 21 giorni: togli l’anello e inizia la pausa di 7 giorni.';
  } else if (today > removeDate && today < reinsertDate) {
    const breakDay = daysBetween(removeDate, today) + 1;
    const daysToReinsert = daysBetween(today, reinsertDate);
    currentBadge = `Pausa senza anello (${breakDay}/7 gg · ciclo)`;
    nextActionDate = reinsertDate;
    nextActionLabel = `Rimettere il ${formatShortDate(reinsertDate)}`;
    alertMessage = `Pausa anello: giorno ${breakDay} su 7. Ricordati di rimetterlo tra ${daysToReinsert} giorni (${formatItalianDate(reinsertDate)}).`;
  } else if (today === reinsertDate) {
    currentBadge = 'Oggi rimettere l’anello (7 gg finiti)';
    nextActionDate = reinsertDate;
    nextActionLabel = 'Oggi (7 giorni di pausa finiti)';
    alertMessage = 'I 7 giorni senza anello sono finiti: oggi devi rimettere il nuovo anello!';
  } else {
    currentBadge = 'Da rimettere (pausa superata)';
    nextActionDate = reinsertDate;
    nextActionLabel = `Era il ${formatShortDate(reinsertDate)}`;
    alertMessage = `La pausa di 7 giorni è terminata il ${formatItalianDate(reinsertDate)}: rimetti l’anello e premi "Messo oggi".`;
  }

  return {
    nextDate: nextActionDate,
    nextActionLabel,
    currentBadge,
    preCycleText: `Avviso ${formatShortDate(preAlertDate)} · Togliere ${formatShortDate(removeDate)}`,
    ovulationText: `Rimettere ${formatShortDate(reinsertDate)}`,
    fertileText: `Pausa 7 gg: ${formatShortDate(removeDate)} – ${formatShortDate(breakEndDate)}`,
    summary: `Giorno 1: ${formatItalianDate(startDate)} · Fine 21 gg: ${formatItalianDate(wearEndDate)}`,
    alertMessage,
    dayMarkers
  };
}
