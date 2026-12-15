function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function nowTimeHHMM() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function parseISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function toISODate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysISO(iso, days) {
  const dt = parseISODate(iso);
  dt.setDate(dt.getDate() + days);
  return toISODate(dt);
}

function daysBetween(startIso, endIso) {
  const a = parseISODate(startIso);
  const b = parseISODate(endIso);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

function formatItalianDate(iso) {
  if (!iso) return '';
  return parseISODate(iso).toLocaleDateString('it-IT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function calculateCyclePrediction(cycles) {
  const today = todayISO();

  if (!cycles || cycles.length === 0) {
    return {
      currentBadge: 'Nessun anello registrato',
      nextActionLabel: '—',
      summary: 'Registra il giorno in cui hai messo l\'anello (Giorno 1).',
      alertMessage: '',
      audioTrigger: null,
      preCycleText: '—',
      ovulationText: '—',
      fertileText: '—',
      dayMarkers: {}
    };
  }

  // Ordina per data di inizio e, a parità di data, per id crescente così l'ultimo clic vince sempre
  const sortedAsc = [...cycles].sort((a, b) => {
    const cmp = a.startDate.localeCompare(b.startDate);
    if (cmp !== 0) return cmp;
    return (a.id || 0) - (b.id || 0);
  });

  const lastCycle = sortedAsc[sortedAsc.length - 1];

  // Mappa colori calendario su 365 giorni (1 anno) dal primo ciclo
  const dayMarkers = {};
  const horizonStart = sortedAsc[0].startDate;
  const horizonDays = 365;

  function paintCycleBlock(startDate, endDateOrNull) {
    const removalDate = endDateOrNull || addDaysISO(startDate, 21);
    const pauseEndDate = addDaysISO(removalDate, 7);

    // Giorni con anello: ultimi 2 giorni pre-avviso, resto periodo attivo
    const activeDays = Math.max(1, daysBetween(startDate, removalDate));
    for (let i = 0; i < activeDays; i++) {
      const d = addDaysISO(startDate, i);
      const offset = daysBetween(horizonStart, d);
      if (offset >= 0 && offset < horizonDays) {
        dayMarkers[d] = i >= activeDays - 2 ? 'pre' : 'period';
      }
    }

    // 7 giorni di pausa senza anello: finestra fertile / picco (senza colore "rimetti anello")
    for (let p = 0; p < 7; p++) {
      const pauseDay = addDaysISO(removalDate, p);
      const offset = daysBetween(horizonStart, pauseDay);
      if (offset >= 0 && offset < horizonDays) {
        dayMarkers[pauseDay] = (p === 3 || p === 4) ? 'ovulation' : 'fertile';
      }
    }

    return pauseEndDate;
  }

  let cursorNextStart = null;
  for (const c of sortedAsc) {
    cursorNextStart = paintCycleBlock(c.startDate, c.endDate || null);
  }

  let nextCycleStart = cursorNextStart;
  while (nextCycleStart && daysBetween(horizonStart, nextCycleStart) < horizonDays) {
    nextCycleStart = paintCycleBlock(nextCycleStart, null);
  }

  let currentBadge = '';
  let nextActionLabel = '';
  let summary = '';
  let alertMessage = '';
  let audioTrigger = null;
  let preCycleText = '—';
  let ovulationText = '—';
  let fertileText = '—';

  if (!lastCycle.endDate) {
    // Ciclo attivo con anello: avanza ogni giorno da Giorno 1
    const elapsed = Math.max(0, daysBetween(lastCycle.startDate, today));
    const removalDate = addDaysISO(lastCycle.startDate, 21);
    const daysToRemoval = daysBetween(today, removalDate);
    const pauseEndDate = addDaysISO(removalDate, 7);
    const preAlertDate = addDaysISO(removalDate, -2);

    preCycleText = `${formatItalianDate(preAlertDate)} – ${formatItalianDate(addDaysISO(removalDate, -1))}`;
    fertileText = `${formatItalianDate(removalDate)} – ${formatItalianDate(pauseEndDate)}`;
    ovulationText = formatItalianDate(pauseEndDate);

    const startTimeStr = lastCycle.startTime ? ` alle ${lastCycle.startTime}` : '';

    if (daysToRemoval > 0) {
      // Giorni 1..20 (o fino alla vigilia della rimozione)
      const ringDay = elapsed + 1;
      currentBadge = `Con anello: Giorno ${ringDay} di 21`;
      nextActionLabel = `Togli il ${formatItalianDate(removalDate)}`;
      summary = `Messo il ${formatItalianDate(lastCycle.startDate)}${startTimeStr}. Mancano ${daysToRemoval} ${daysToRemoval === 1 ? 'giorno' : 'giorni'} alla rimozione.`;

      if (daysToRemoval === 2) {
        alertMessage = `Mancano 2 giorni per togliere l'anello (${formatItalianDate(removalDate)}).`;
        audioTrigger = 'two_days_before';
      }
    } else {
      // Giorno 21 o oltre: va tolto e partono i 7 giorni di pausa
      const overdueRemoval = Math.abs(daysToRemoval);
      currentBadge = overdueRemoval === 0
        ? 'Con anello: Giorno 21 di 21 — Togli oggi!'
        : `Con anello: Togli l'anello (${overdueRemoval} gg in ritardo)`;
      nextActionLabel = 'Togli oggi → Pausa 7 gg';
      summary = `Messo il ${formatItalianDate(lastCycle.startDate)}${startTimeStr}. È il momento di toglierlo e iniziare i 7 giorni di pausa (fino al ${formatItalianDate(pauseEndDate)}).`;
      alertMessage = `Oggi è il giorno per togliere l'anello! Poi partono 7 giorni di pausa.`;
      audioTrigger = 'removal_day';
    }
  } else {
    // Anello tolto -> pausa di 7 giorni (Giorno 1 di 7 ... Giorno 7 di 7), poi nuovo ciclo
    const pauseElapsed = daysBetween(lastCycle.endDate, today);
    const nextInsertDate = addDaysISO(lastCycle.endDate, 7);
    const daysToNextInsert = daysBetween(today, nextInsertDate);
    const endTimeStr = lastCycle.endTime ? ` alle ${lastCycle.endTime}` : '';

    fertileText = `${formatItalianDate(lastCycle.endDate)} – ${formatItalianDate(addDaysISO(lastCycle.endDate, 6))}`;
    ovulationText = formatItalianDate(nextInsertDate);
    preCycleText = `${formatItalianDate(addDaysISO(nextInsertDate, 19))} – ${formatItalianDate(addDaysISO(nextInsertDate, 20))}`;

    if (daysToNextInsert > 0) {
      const pauseDay = Math.min(Math.max(pauseElapsed + 1, 1), 7);
      currentBadge = `Senza anello: Giorno ${pauseDay} di 7`;
      nextActionLabel = `Nuovo il ${formatItalianDate(nextInsertDate)}`;
      summary = `Tolto il ${formatItalianDate(lastCycle.endDate)}${endTimeStr}. Pausa ${pauseDay} di 7: metti il nuovo anello tra ${daysToNextInsert} ${daysToNextInsert === 1 ? 'giorno' : 'giorni'}.`;
    } else {
      // 7 giorni di pausa completati -> tocca rimettere il nuovo anello
      const overdueInsert = Math.abs(daysToNextInsert);
      currentBadge = overdueInsert === 0
        ? 'Pausa finita (7 di 7) — Metti nuovo anello!'
        : `Pausa finita da ${overdueInsert} ${overdueInsert === 1 ? 'giorno' : 'giorni'} — Metti nuovo anello!`;
      nextActionLabel = 'Metti nuovo anello oggi';
      summary = `Tolto il ${formatItalianDate(lastCycle.endDate)}${endTimeStr}. I 7 giorni di pausa sono conclusi: segna "Messo oggi (Giorno 1)" per far partire il nuovo ciclo di 21 giorni.`;
    }
  }

  return {
    currentBadge,
    nextActionLabel,
    summary,
    alertMessage,
    audioTrigger,
    preCycleText,
    ovulationText,
    fertileText,
    dayMarkers
  };
}
