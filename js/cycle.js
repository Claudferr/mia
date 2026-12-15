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
      currentBadge: 'Nessun ciclo registrato',
      nextActionLabel: '—',
      summary: 'Tocca "Messo oggi (Giorno 1)" oppure inserisci la data di inizio per avviare il calendario su 1 anno.',
      alertMessage: '',
      audioTrigger: null,
      preCycleText: '—',
      ovulationText: '—',
      fertileText: '—',
      dayMarkers: {}
    };
  }

  const sortedAsc = [...cycles].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const lastCycle = sortedAsc[sortedAsc.length - 1];

  // Costruisce la mappa colori su 365 giorni a partire dal primo ciclo registrato
  const dayMarkers = {};
  const horizonStart = sortedAsc[0].startDate;
  const horizonDays = 365;

  function paintCycleBlock(startDate, endDateOrNull) {
    const removalDate = endDateOrNull || addDaysISO(startDate, 21);
    const pauseEndDate = addDaysISO(removalDate, 7);

    // Giorni 1-21 con anello: pre-avviso ultimi 2 giorni (giorni 20-21), resto periodo attivo
    const activeDays = Math.max(1, daysBetween(startDate, removalDate));
    for (let i = 0; i < activeDays; i++) {
      const d = addDaysISO(startDate, i);
      if (daysBetween(horizonStart, d) >= 0 && daysBetween(horizonStart, d) < horizonDays) {
        const isLastTwoDays = i >= activeDays - 2;
        dayMarkers[d] = isLastTwoDays ? 'pre' : 'period';
      }
    }

    // Giorni 1-7 di pausa senza anello: finestra fertile / ovulazione senza colorare il giorno del reinserimento
    for (let p = 0; p < 7; p++) {
      const pauseDay = addDaysISO(removalDate, p);
      if (daysBetween(horizonStart, pauseDay) >= 0 && daysBetween(horizonStart, pauseDay) < horizonDays) {
        if (p === 3 || p === 4) {
          dayMarkers[pauseDay] = 'ovulation';
        } else {
          dayMarkers[pauseDay] = 'fertile';
        }
      }
    }

    return pauseEndDate;
  }

  // Dipinge cicli storici registrati
  let cursorNextStart = null;
  for (const c of sortedAsc) {
    cursorNextStart = paintCycleBlock(c.startDate, c.endDate || null);
  }

  // Proietta cicli futuri 21+7 fino a coprire 1 anno (365 giorni)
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
    // Anello attualmente inserito (schema 21 giorni)
    const elapsed = daysBetween(lastCycle.startDate, today);
    const ringDay = Math.min(Math.max(elapsed + 1, 1), 21);
    const removalDate = addDaysISO(lastCycle.startDate, 21);
    const daysToRemoval = daysBetween(today, removalDate);
    const preAlertDate = addDaysISO(removalDate, -2);
    const pauseEndDate = addDaysISO(removalDate, 7);

    currentBadge = `Anello: Giorno ${ringDay} di 21`;
    nextActionLabel = `${formatItalianDate(removalDate)} (tolto)`;
    preCycleText = `${formatItalianDate(preAlertDate)} – ${formatItalianDate(addDaysISO(removalDate, -1))}`;
    fertileText = `${formatItalianDate(removalDate)} – ${formatItalianDate(addDaysISO(removalDate, 6))}`;
    ovulationText = formatItalianDate(addDaysISO(removalDate, 3));

    const startTimeStr = lastCycle.startTime ? ` alle ${lastCycle.startTime}` : '';
    summary = `Inserito il ${formatItalianDate(lastCycle.startDate)}${startTimeStr}. Rimozione prevista tra ${Math.max(daysToRemoval, 0)} giorni (${formatItalianDate(removalDate)}).`;

    if (daysToRemoval === 2) {
      alertMessage = `Mancano 2 giorni alla rimozione dell'anello (${formatItalianDate(removalDate)}).`;
      audioTrigger = 'two_days_before';
    } else if (daysToRemoval <= 0) {
      alertMessage = `Oggi è il giorno per togliere l'anello (${formatItalianDate(removalDate)})! Poi partono 7 giorni di pausa fino al ${formatItalianDate(pauseEndDate)}.`;
      audioTrigger = 'removal_day';
    } else if (daysToRemoval === 1) {
      alertMessage = `Domani è l'ultimo giorno dei 21 giorni: rimozione prevista il ${formatItalianDate(removalDate)}.`;
    }
  } else {
    // Anello rimosso -> fase di pausa 1-7 giorni (NON 1-21)
    const pauseElapsed = daysBetween(lastCycle.endDate, today);
    const pauseEndDate = addDaysISO(lastCycle.endDate, 7);
    const nextInsertDate = pauseEndDate;
    const endTimeStr = lastCycle.endTime ? ` alle ${lastCycle.endTime}` : '';

    if (pauseElapsed >= 0 && pauseElapsed < 7) {
      const pauseDay = pauseElapsed + 1;
      currentBadge = `Senza anello: Giorno ${pauseDay} di 7`;
      nextActionLabel = `${formatItalianDate(nextInsertDate)} (nuovo)`;
      summary = `Tolto il ${formatItalianDate(lastCycle.endDate)}${endTimeStr}. Pausa ${pauseDay}/7 giorni: rimetti l'anello il ${formatItalianDate(nextInsertDate)}.`;
      fertileText = `${formatItalianDate(lastCycle.endDate)} – ${formatItalianDate(addDaysISO(lastCycle.endDate, 6))}`;
      ovulationText = formatItalianDate(addDaysISO(lastCycle.endDate, 3));
      preCycleText = `${formatItalianDate(addDaysISO(nextInsertDate, 19))} – ${formatItalianDate(addDaysISO(nextInsertDate, 20))}`;
    } else {
      // Pausa di 7 giorni completata: in attesa del nuovo inserimento
      const overdueDays = Math.max(0, daysBetween(nextInsertDate, today));
      currentBadge = `Pausa conclusa (Giorno 7 di 7)`;
      nextActionLabel = `${formatItalianDate(nextInsertDate)} (nuovo)`;
      summary = overdueDays === 0
        ? `I 7 giorni di pausa sono terminati: oggi (${formatItalianDate(nextInsertDate)}) va rimesso l'anello.`
        : `Pausa terminata il ${formatItalianDate(nextInsertDate)} (${overdueDays} gg fa): segna il nuovo inserimento per ripartire da Giorno 1 di 21.`;
      alertMessage = `Pausa di 7 giorni completata: segna il nuovo inserimento dell'anello.`;
      fertileText = `${formatItalianDate(lastCycle.endDate)} – ${formatItalianDate(addDaysISO(lastCycle.endDate, 6))}`;
      ovulationText = formatItalianDate(addDaysISO(lastCycle.endDate, 3));
      preCycleText = `${formatItalianDate(addDaysISO(nextInsertDate, 19))} – ${formatItalianDate(addDaysISO(nextInsertDate, 20))}`;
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
