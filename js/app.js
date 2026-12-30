const ENGAGEMENT_PIN_HASH = 'ae01d2bd4413b8769f0aed2f0ef91453308bed46568c3820f83aaa4be8f1488f';
const REMOVAL_AUDIO_PATH = './assets/avviso-rimozione.mp3';

let currentCalYear = new Date().getFullYear();
let currentCalMonth = new Date().getMonth();
let latestDayMarkers = {};
let audioPlayer = null;
let selectedMoodDraft = '😊 Tutto ok';
let lastCustomStartDate = '';

function applyMoodButtonsVisualState(activeMood) {
  document.querySelectorAll('.mood-btn').forEach((btn) => {
    btn.disabled = false;
    const isMatch = btn.dataset.mood === activeMood;
    btn.classList.toggle('btn-primary', isMatch);
    btn.classList.toggle('btn-secondary', !isMatch);
  });
}

function showCycleFeedback(message) {
  const el = document.getElementById('cycleSummary');
  if (!el) return;
  el.dataset.baseText = message;
  el.textContent = message;
}

function playRemovalAudio() {
  try {
    if (!audioPlayer) {
      audioPlayer = new Audio(REMOVAL_AUDIO_PATH);
    }
    audioPlayer.currentTime = 0;
    audioPlayer.play().catch(() => {});
  } catch (_) {}
}

async function sendSystemNotification(title, body, tag = 'nostro-spazio-alert') {
  if (!('Notification' in window)) {
    showCycleFeedback(`${body} (Notifiche non supportate qui: su iPhone usa il sito aggiunto alla Schermata Home).`);
    return false;
  }

  if (Notification.permission === 'default') {
    const res = await Notification.requestPermission();
    syncNotificationButtonState();
    if (res !== 'granted') return false;
  }

  if (Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: './assets/copertina.jpg',
          badge: './assets/copertina.jpg',
          tag,
          renotify: true
        });
        return true;
      }
    }
  } catch (_) {}

  try {
    new Notification(title, {
      body,
      icon: './assets/copertina.jpg',
      tag
    });
    return true;
  } catch (_) {
    return false;
  }
}

function compressImage(file, maxSide = 1200, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxSide) {
          height = Math.round((height * maxSide) / width);
          width = maxSide;
        } else if (height > maxSide) {
          width = Math.round((width * maxSide) / height);
          height = maxSide;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Errore compressione'))),
          'image/jpeg',
          quality
        );
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function sha256Hex(text) {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function syncNotificationButtonState() {
  const btn = document.getElementById('btnEnableNotifs');
  if (!btn || !('Notification' in window)) return;

  if (Notification.permission === 'granted') {
    btn.textContent = 'Notifiche attive ✓ (Prova notifica e audio)';
  } else if (Notification.permission === 'denied') {
    btn.textContent = 'Notifiche bloccate in Impostazioni';
  } else {
    btn.textContent = 'Attiva notifiche iPhone';
  }
}

async function requestIphoneNotifications() {
  if (!('Notification' in window)) {
    showCycleFeedback('Questo browser non supporta le notifiche. Su iPhone aggiungila alla Schermata Home.');
    return;
  }

  if (Notification.permission === 'granted') {
    playRemovalAudio();
    await sendSystemNotification(
      'Promemoria Anello',
      'Notifiche e audio funzionano correttamente.',
      'ring-test-notif'
    );
    showCycleFeedback('Notifiche attive! Inviata notifica di prova e riprodotto l’audio.');
    syncNotificationButtonState();
    return;
  }

  const permission = await Notification.requestPermission();
  syncNotificationButtonState();

  if (permission === 'granted') {
    playRemovalAudio();
    await sendSystemNotification(
      'Promemoria Anello',
      'Riceverai avvisi quando va tolto e quando va rimesso.',
      'ring-enabled-notif'
    );
    showCycleFeedback('Notifiche attivate! Riceverai l’avviso sia per toglierlo sia per rimetterlo.');
  } else if (permission === 'denied') {
    showCycleFeedback('Le notifiche risultano disattivate per il sito: puoi abilitarle dalle Impostazioni del telefono.');
  }
}

async function triggerCycleAlertIfNeeded(cycles = [], prediction = null) {
  const today = todayISO();
  const latestCycle = [...cycles].sort((a, b) => {
    const cmp = b.startDate.localeCompare(a.startDate);
    return cmp !== 0 ? cmp : (b.id || 0) - (a.id || 0);
  })[0];

  let alertType = null;
  let alertBody = '';

  if (latestCycle) {
    if (!latestCycle.endDate) {
      const removalDate = latestCycle.plannedEndDate || addDaysISO(latestCycle.startDate, 21);
      if (today >= removalDate) {
        alertType = 'remove_ring';
        alertBody = `Oggi (${formatItalianDate(today)}) è il giorno per togliere l’anello (inizio: ${formatItalianDate(latestCycle.startDate)}).`;
      }
    } else {
      const pauseEndDate = addDaysISO(latestCycle.endDate, 7);
      if (today >= pauseEndDate) {
        alertType = 'insert_ring';
        alertBody = `Oggi (${formatItalianDate(today)}) termina la pausa di 7 giorni: è il momento di rimettere l’anello.`;
      }
    }
  }

  if (!alertType && prediction && prediction.audioTrigger) {
    alertType = prediction.audioTrigger;
    alertBody = prediction.alertMessage || prediction.summary || 'Promemoria anello.';
  }

  if (!alertType) return;

  const alertKey = `ring_alert_${today}_${alertType}`;
  if (sessionStorage.getItem(alertKey)) return;
  sessionStorage.setItem(alertKey, '1');

  playRemovalAudio();
  showCycleFeedback(alertBody);

  const title = alertType === 'insert_ring'
    ? 'Promemoria: rimetti l’anello'
    : 'Promemoria: togli l’anello';

  await sendSystemNotification(title, alertBody, `ring-${alertType}-${today}`);
}

function playMoodBoostAnimation(mood) {
  const stage = document.getElementById('moodBoostBox');
  const emojiEl = document.getElementById('moodBoostEmoji');
  const textEl = document.getElementById('moodBoostText');
  if (!stage || !emojiEl || !textEl) return;

  let emoji = '🩶';
  let tip = `Salvato: ${mood}. Stai tranquilla passerà patatina!`;

  if (mood.includes('Stanchezza')) {
    emoji = '🔋✨';
    tip = 'Ricarica in corso: oggi rallenta, respira piano e concediti riposo.';
  } else if (mood.includes('Mal di testa')) {
    emoji = '🌿💧';
    tip = 'Pausa calma: acqua, luce morbida e un momento di quiete.';
  } else if (mood.includes('Crampi')) {
    emoji = '♨️🌸';
    tip = 'Calduccio e coccole: un po’ di sollievo e tanta dolcezza.';
  } else if (mood.includes('top') || mood.includes('ok')) {
    emoji = '🌟❤️';
    tip = 'Che bella energia! Goditi questa giornata al massimo.';
  }

  emojiEl.textContent = emoji;
  textEl.textContent = tip;
  stage.classList.remove('hidden');
}

function bytesToBase64(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function isPlatformAuthenticatorAvailable() {
  if (!window.PublicKeyCredential || !navigator.credentials) return false;
  if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
    return true;
  }
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch (_) {
    return false;
  }
}

async function unlockWithFaceId() {
  if (!(await isPlatformAuthenticatorAvailable())) {
    throw new Error('Face ID non disponibile su questo browser o dispositivo.');
  }

  const isSecureContext =
    window.isSecureContext ||
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (!isSecureContext) {
    throw new Error('Serve HTTPS o localhost per usare Face ID.');
  }

  const savedCredId = await getSetting('faceIdCredentialId', null);
  const challenge = crypto.getRandomValues(new Uint8Array(32));

  if (!savedCredId) {
    const created = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'Nostro Spazio'
        },
        user: {
          id: new TextEncoder().encode('nostro-spazio-user'),
          name: 'noi@nostrospazio.local',
          displayName: 'Nostro Spazio'
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 }
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred'
        },
        timeout: 60000
      }
    });

    if (!created) return false;
    await setSetting('faceIdCredentialId', bytesToBase64(created.rawId));
    return true;
  }

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [
        {
          type: 'public-key',
          id: base64ToBytes(savedCredId),
          transports: ['internal']
        }
      ],
      userVerification: 'required',
      timeout: 60000
    }
  });

  return Boolean(assertion);
}

async function openAppAfterUnlock(lockScreen, appShell, pinError, pinInput) {
  if (pinError) pinError.textContent = '';
  if (pinInput) pinInput.value = '';
  lockScreen.classList.add('hidden');
  appShell.classList.remove('hidden');
  await Promise.all([renderCycleSection(), renderMemoriesSection(), renderUsSection()]);
}

function setupLockScreen() {
  const lockScreen = document.getElementById('lockScreen');
  const appShell = document.getElementById('appShell');
  const pinForm = document.getElementById('pinForm');
  const pinInput = document.getElementById('pinInput');
  const pinError = document.getElementById('pinError');
  const btnFaceId = document.getElementById('btnFaceIdUnlock');
  const btnResetFaceId = document.getElementById('btnResetFaceId');

  if (!pinForm || !pinInput || !lockScreen || !appShell) return;

  const syncFaceIdButtons = async () => {
    if (!btnFaceId) return;
    const available = await isPlatformAuthenticatorAvailable();
    if (!available) {
      btnFaceId.style.display = 'none';
      if (btnResetFaceId) btnResetFaceId.style.display = 'none';
      return;
    }
    btnFaceId.style.display = 'inline-flex';
    const savedCredId = await getSetting('faceIdCredentialId', null);
    btnFaceId.textContent = savedCredId ? 'Entra con Face ID 🩶' : 'Attiva Face ID 🩶';
    if (btnResetFaceId) {
      btnResetFaceId.style.display = savedCredId ? 'inline-flex' : 'none';
    }
  };

  syncFaceIdButtons().catch(() => {});

  pinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const entered = pinInput.value.trim();

    try {
      let isMatch = false;
      if (window.crypto && window.crypto.subtle && ENGAGEMENT_PIN_HASH) {
        const enteredHash = await sha256Hex(entered);
        isMatch = enteredHash === ENGAGEMENT_PIN_HASH;
      }

      if (isMatch) {
        await openAppAfterUnlock(lockScreen, appShell, pinError, pinInput);
      } else {
        pinError.textContent = 'Mmm no, riprova con la nostra data di fidanzamento ❤️';
        pinInput.select();
      }
    } catch (_) {
      pinError.textContent = 'Errore durante la verifica del PIN. Controlla che il sito sia su HTTPS o localhost.';
    }
  });

  if (btnFaceId) {
    btnFaceId.addEventListener('click', async () => {
      pinError.textContent = '';
      btnFaceId.disabled = true;
      try {
        const ok = await unlockWithFaceId();
        if (ok) {
          await syncFaceIdButtons();
          await openAppAfterUnlock(lockScreen, appShell, pinError, pinInput);
        } else {
          pinError.textContent = 'Face ID annullato: puoi sempre entrare con il PIN 🩶';
        }
      } catch (err) {
        console.error('FaceID error:', err);
        const name = err && err.name ? err.name : '';
        if (name === 'NotAllowedError' || name === 'AbortError') {
          pinError.textContent = 'Verifica Face ID annullata o non riuscita. Usa il PIN come fallback.';
        } else if (name === 'InvalidStateError') {
          pinError.textContent = 'Credenziale già presente: premi Reimposta Face ID e riprova.';
        } else {
          pinError.textContent = `Face ID non riuscito (${name || 'errore'}). Usa il PIN come fallback.`;
        }
      } finally {
        btnFaceId.disabled = false;
      }
    });
  }

  if (btnResetFaceId) {
    btnResetFaceId.addEventListener('click', async () => {
      await setSetting('faceIdCredentialId', null);
      pinError.textContent = 'Face ID reimpostato: al prossimo tap potrai registrarlo di nuovo.';
      await syncFaceIdButtons();
    });
  }
}

function buildOverrideDayMarkers(startDate, plannedEndDate) {
  const markers = {};
  if (!startDate) return markers;

  const endRemoval = plannedEndDate || addDaysISO(startDate, 21);
  const pauseStart = addDaysISO(endRemoval, 1);
  const pauseEnd = addDaysISO(endRemoval, 7);
  const warningDay = addDaysISO(endRemoval, -2);

  let cursor = startDate;
  let guard = 0;
  while (cursor < endRemoval && guard < 35) {
    markers[cursor] = 'period';
    cursor = addDaysISO(cursor, 1);
    guard += 1;
  }

  if (warningDay >= startDate) {
    markers[warningDay] = 'pre';
  }
  markers[endRemoval] = 'pre';

  cursor = pauseStart;
  guard = 0;
  while (cursor <= pauseEnd && guard < 15) {
    markers[cursor] = 'fertile';
    cursor = addDaysISO(cursor, 1);
    guard += 1;
  }

  return markers;
}

function renderCalendar(dayMarkers = {}) {
  const titleEl = document.getElementById('calendarMonthTitle');
  const gridEl = document.getElementById('calendarGrid');
  if (!titleEl || !gridEl) return;

  titleEl.textContent = new Date(currentCalYear, currentCalMonth, 1).toLocaleDateString('it-IT', {
    month: 'long',
    year: 'numeric'
  });

  gridEl.innerHTML = '';

  const firstDay = new Date(currentCalYear, currentCalMonth, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(currentCalYear, currentCalMonth + 1, 0).getDate();
  const todayStr = todayISO();

  for (let i = 0; i < startOffset; i++) {
    const empty = document.createElement('div');
    empty.className = 'cal-day empty';
    gridEl.appendChild(empty);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const mm = String(currentCalMonth + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    const iso = `${currentCalYear}-${mm}-${dd}`;

    const cell = document.createElement('div');
    cell.className = 'cal-day';
    cell.textContent = day;

    if (iso === todayStr) {
      cell.classList.add('today');
    }

    const marker = dayMarkers[iso];
    if (marker === 'period') cell.classList.add('is-period');
    else if (marker === 'pre') cell.classList.add('is-pre');
    else if (marker === 'fertile') cell.classList.add('is-fertile');
    else if (marker === 'ovulation') cell.classList.add('is-ovulation');

    gridEl.appendChild(cell);
  }
}

async function renderStockAndSymptoms(cycles = [], prediction = null) {
  const stock = await getSetting('ringStock', 3);
  const stockBox = document.getElementById('ringStockSavedBox');
  const manualStockInput = document.getElementById('stockManualInput');
  if (manualStockInput && document.activeElement !== manualStockInput) {
    manualStockInput.value = stock;
  }

  const latestCycle = [...cycles].sort((a, b) => {
    const cmp = b.startDate.localeCompare(a.startDate);
    return cmp !== 0 ? cmp : (b.id || 0) - (a.id || 0);
  })[0];

  let cycleRangeInfo = '';
  if (latestCycle) {
    const removalDate = latestCycle.plannedEndDate || latestCycle.endDate || addDaysISO(latestCycle.startDate, 21);
    const pauseEndDate = addDaysISO(removalDate, 7);
    const startOra = latestCycle.startTime ? ` (${latestCycle.startTime})` : '';
    const endOra = latestCycle.endTime ? ` (${latestCycle.endTime})` : '';
    cycleRangeInfo = `<br><small class="muted">Inizio: ${formatItalianDate(latestCycle.startDate)}${startOra} · Rimozione/Fine: ${formatItalianDate(removalDate)}${endOra} · Fine pausa 7 gg: ${formatItalianDate(pauseEndDate)}</small>`;
  }

  if (stockBox) {
    if (stock <= 0) {
      stockBox.innerHTML = `<strong>Anelli rimasti in scatola: 0</strong> — Aggiungi una nuova scatola o inserisci la quantità!${cycleRangeInfo}`;
    } else if (stock === 1) {
      stockBox.innerHTML = `<strong>Anelli rimasti in scatola: 1</strong> (ultimo anello disponibile)${cycleRangeInfo}`;
    } else {
      stockBox.innerHTML = `<strong>Anelli rimasti in scatola: ${stock}</strong>${cycleRangeInfo}`;
    }
  }

  const summaryEl = document.getElementById('cycleSummary');
  if (summaryEl) {
    const rawBase =
      (prediction && (prediction.alertMessage || prediction.summary)) ||
      summaryEl.dataset.baseText ||
      summaryEl.textContent;
    const cleanBase = rawBase.split('· Anelli rimasti in scatola:')[0].trim();
    summaryEl.dataset.baseText = cleanBase;
    summaryEl.textContent = `${cleanBase} · Anelli rimasti in scatola: ${stock}`;
  }

  const symptoms = await getAll('symptoms');
  const today = todayISO();
  const todayEntry = symptoms.find((s) => s.date === today);

  const moodToHighlight = selectedMoodDraft || (todayEntry ? todayEntry.mood : '');
  applyMoodButtonsVisualState(moodToHighlight);

  const customMoodInput = document.getElementById('customMoodInput');
  if (customMoodInput) {
    customMoodInput.disabled = false;
  }

  const moodSavedBox = document.getElementById('moodSavedBox');
  if (moodSavedBox) {
    moodSavedBox.textContent = todayEntry
      ? `Umore salvato oggi (${formatItalianDate(today)}): ${todayEntry.mood}`
      : 'Nessun umore salvato oggi. Scegli o scrivi come ti senti e premi "Salva umore".';
  }

  const symList = document.getElementById('symptomsHistoryList');
  if (!symList) return;
  symList.innerHTML = '';

  const recentSymptoms = [...symptoms]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7);

  for (const s of recentSymptoms) {
    const li = document.createElement('li');
    li.innerHTML = `
      <span><strong>${formatItalianDate(s.date)}</strong>: ${s.mood}</span>
      <button type="button" class="delete-btn" data-date="${s.date}">Elimina</button>
    `;
    li.querySelector('.delete-btn').addEventListener('click', async () => {
      await deleteItem('symptoms', s.date);
      await renderStockAndSymptoms(cycles, prediction);
    });
    symList.appendChild(li);
  }
}

async function renderCycleSection() {
  const cycles = await getAll('cycles');
  const prediction = calculateCyclePrediction(cycles);
  latestDayMarkers = prediction.dayMarkers || {};

  const latestCycle = [...cycles].sort((a, b) => {
    const cmp = b.startDate.localeCompare(a.startDate);
    if (cmp !== 0) return cmp;
    if (!a.endDate && b.endDate) return -1;
    if (a.endDate && !b.endDate) return 1;
    return (b.id || 0) - (a.id || 0);
  })[0];

  const customStartInput = document.getElementById('customStartDateInput');
  if (customStartInput && document.activeElement !== customStartInput) {
    if (!lastCustomStartDate) {
      customStartInput.value = latestCycle ? latestCycle.startDate : todayISO();
    }
  }

  const firstTagEl = document.getElementById('firstPhaseTag');
  const secondTagEl = document.getElementById('secondPhaseTag');
  const badgeEl = document.getElementById('currentPhaseBadge');
  const nextDateEl = document.getElementById('nextPeriodDate');

  let firstTag = 'Rimozione (21 gg)';
  let secondTag = 'Pausa 7 gg';
  let badgeText = prediction.currentBadge;
  let nextActionText = prediction.nextActionLabel;
  let preText = prediction.preCycleText;
  let ovText = prediction.ovulationText;
  let fertileText = prediction.fertileText;

  if (latestCycle) {
    if (!latestCycle.endDate) {
      const removalDate = latestCycle.plannedEndDate || addDaysISO(latestCycle.startDate, 21);
      const pauseEnd = addDaysISO(removalDate, 7);
      firstTag = 'Rimozione';
      secondTag = 'Pausa 7 gg';
      preText = `Togliere il ${formatItalianDate(removalDate)}`;
      ovText = `${formatItalianDate(removalDate)} → ${formatItalianDate(pauseEnd)}`;
      fertileText = `7 giorni di pausa dopo il ${formatItalianDate(removalDate)}`;
    } else {
      const pauseStart = latestCycle.endDate;
      const pauseEnd = addDaysISO(pauseStart, 7);
      firstTag = 'Pausa';
      secondTag = 'Rimetterlo';
      preText = `Dal ${formatItalianDate(pauseStart)}`;
      ovText = formatItalianDate(pauseEnd);
      fertileText = `Pausa dal ${formatItalianDate(pauseStart)} al ${formatItalianDate(pauseEnd)}`;
    }
  }

  const savedOverrideEnd = await getSetting('customPlannedEndDate', null);
  const newEndDate =
    (latestCycle && latestCycle.customEndOverride && latestCycle.plannedEndDate) ||
    (latestCycle && latestCycle.endDate && savedOverrideEnd) ||
    null;

  if (newEndDate) {
    const startRef = latestCycle ? latestCycle.startDate : addDaysISO(newEndDate, -21);
    const dayNumber = Math.max(1, daysBetween(startRef, todayISO()) + 1);
    const newPauseEnd = addDaysISO(newEndDate, 7);

    if (dayNumber <= 21) {
      badgeText = `Anello attivo (Giorno ${dayNumber}/21)`;
    } else {
      badgeText = `Anello da togliere (Giorno ${dayNumber}/21)`;
    }

    const daysLeft = daysBetween(todayISO(), newEndDate);
    if (daysLeft > 1) {
      nextActionText = `Tra ${daysLeft} giorni`;
    } else if (daysLeft === 1) {
      nextActionText = 'Domani';
    } else if (daysLeft === 0) {
      nextActionText = 'Oggi';
    } else {
      nextActionText = `Togliere il ${formatItalianDate(newEndDate)}`;
    }

    firstTag = 'Rimozione';
    secondTag = 'Pausa 7 gg';
    preText = `Togliere il ${formatItalianDate(newEndDate)}`;
    ovText = `${formatItalianDate(newEndDate)} → ${formatItalianDate(newPauseEnd)}`;
    fertileText = `Nuova fine da ${formatItalianDate(startRef)} al ${formatItalianDate(newEndDate)}`;

    latestDayMarkers = {
      ...(prediction.dayMarkers || {}),
      ...buildOverrideDayMarkers(startRef, newEndDate)
    };
  }

  if (firstTagEl) firstTagEl.textContent = firstTag;
  if (secondTagEl) secondTagEl.textContent = secondTag;
  if (badgeEl) badgeEl.textContent = badgeText;
  if (nextDateEl) nextDateEl.textContent = nextActionText;

  const summaryEl = document.getElementById('cycleSummary');
  if (summaryEl) {
    summaryEl.dataset.baseText = prediction.alertMessage || prediction.summary;
  }

  document.getElementById('preCycleWindow').textContent = preText;
  document.getElementById('ovulationDate').textContent = ovText;
  document.getElementById('fertileWindow').textContent = fertileText;

  renderCalendar(latestDayMarkers);
  syncNotificationButtonState();
  await renderStockAndSymptoms(cycles, prediction);

  const lockScreen = document.getElementById('lockScreen');
  if (!lockScreen || lockScreen.classList.contains('hidden')) {
    await triggerCycleAlertIfNeeded(cycles, prediction);
  }

  const listEl = document.getElementById('cycleHistoryList');
  listEl.innerHTML = '';

  const sortedDesc = [...cycles].sort((a, b) => b.startDate.localeCompare(a.startDate));
  for (const c of sortedDesc) {
    const li = document.createElement('li');
    const startOra = c.startTime ? ` (${c.startTime})` : '';
    const fineText = c.endDate
      ? ` → tolto ${formatItalianDate(c.endDate)}${c.endTime ? ` (${c.endTime})` : ''}`
      : ` → fine prevista ${formatItalianDate(c.plannedEndDate || addDaysISO(c.startDate, 21))}`;

    li.innerHTML = `
      <span><strong>${formatItalianDate(c.startDate)}</strong>${startOra}${fineText}</span>
      <button type="button" class="delete-btn" data-id="${c.id}">Elimina</button>
    `;
    li.querySelector('.delete-btn').addEventListener('click', async () => {
      await deleteItem('cycles', c.id);
      await renderCycleSection();
    });
    listEl.appendChild(li);
  }
}

async function renderMemoriesSection() {
  const memories = await getAll('memories');
  const grid = document.getElementById('memoriesList');
  grid.innerHTML = '';

  const sortedDesc = [...memories].sort((a, b) => b.date.localeCompare(a.date));
  for (const m of sortedDesc) {
    const card = document.createElement('article');
    card.className = 'memory-card';

    let imgHtml = '';
    if (m.imageBlob) {
      const url = URL.createObjectURL(m.imageBlob);
      imgHtml = `<img src="${url}" alt="${m.title}" />`;
    }

    card.innerHTML = `
      ${imgHtml}
      <div class="memory-body">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
          <div>
            <div class="memory-title">${m.title}</div>
            <div class="memory-date">${formatItalianDate(m.date)}</div>
          </div>
          <button type="button" class="delete-btn" data-id="${m.id}">Elimina</button>
        </div>
        <p class="letter-text">${m.caption || ''}</p>
      </div>
    `;

    card.querySelector('.delete-btn').addEventListener('click', async () => {
      await deleteItem('memories', m.id);
      await renderMemoriesSection();
    });

    grid.appendChild(card);
  }
}

async function renderUsSection() {
  const meetDate = await getSetting('nextMeetDate', null);
  const anniversaryDate = await getSetting('anniversaryDate', null);
  const sharedNotes = await getSetting('sharedNotes', '');

  const daysEl = document.getElementById('countdownDays');
  const subEl = document.getElementById('countdownSub');
  const notesInput = document.getElementById('sharedNotesInput');

  if (notesInput && document.activeElement !== notesInput) {
    notesInput.value = sharedNotes || '';
  }

  if (!meetDate) {
    daysEl.textContent = 'Imposta data';
    subEl.textContent = 'Scegli il giorno in cui vi rivedete';
  } else {
    document.getElementById('nextMeetInput').value = meetDate;
    const diff = daysBetween(todayISO(), meetDate);

    if (diff > 0) {
      daysEl.textContent = `-${diff} giorni`;
      subEl.textContent = `Prossimo incontro: ${formatItalianDate(meetDate)}`;
    } else if (diff === 0) {
      daysEl.textContent = 'È oggi!';
      subEl.textContent = 'Buon incontro a Bari o Benevento ❤️';
    } else {
      daysEl.textContent = 'Data passata';
      subEl.textContent = 'Imposta la prossima data in cui vi rivedrete';
    }
  }

  const togetherBig = document.getElementById('togetherDaysBig');
  const togetherSub = document.getElementById('togetherMilestoneSub');
  const togetherSavedBox = document.getElementById('togetherSavedBox');

  if (anniversaryDate && togetherBig && togetherSub) {
    document.getElementById('anniversaryInput').value = anniversaryDate;
    const totalDays = Math.max(0, daysBetween(anniversaryDate, todayISO()));
    togetherBig.textContent = `${totalDays} giorni`;
    const nextHundred = (Math.floor(totalDays / 100) + 1) * 100;
    const missing = nextHundred - totalDays;
    togetherSub.textContent = `Dal ${formatItalianDate(anniversaryDate)} · Mancano ${missing} gg ai ${nextHundred} giorni`;
    if (togetherSavedBox) {
      togetherSavedBox.innerHTML = `<strong>Salvato:</strong> Insieme dal <strong>${formatItalianDate(anniversaryDate)}</strong> (${totalDays} giorni · prossimo traguardo a ${nextHundred} giorni).`;
    }
  } else if (togetherSavedBox) {
    togetherSavedBox.textContent = 'Nessuna data di inizio salvata.';
  }

  const wishlist = await getAll('wishlist');
  const wishListEl = document.getElementById('wishlistList');
  const wishSavedBox = document.getElementById('wishlistSavedBox');
  if (wishListEl) {
    wishListEl.innerHTML = '';
    for (const w of wishlist) {
      const li = document.createElement('li');
      li.innerHTML = `
        <span style="cursor:pointer; ${w.done ? 'text-decoration:line-through; opacity:0.6;' : ''}">
          ${w.done ? '✅' : '⬜'} ${w.text}
        </span>
        <button type="button" class="delete-btn">Elimina</button>
      `;
      li.querySelector('span').addEventListener('click', async () => {
        w.done = !w.done;
        await updateItem('wishlist', w);
        await renderUsSection();
      });
      li.querySelector('.delete-btn').addEventListener('click', async () => {
        await deleteItem('wishlist', w.id);
        await renderUsSection();
      });
      wishListEl.appendChild(li);
    }
  }
  if (wishSavedBox) {
    const doneCount = wishlist.filter((x) => x.done).length;
    wishSavedBox.innerHTML = `<strong>Salvati:</strong> ${wishlist.length} idee totali (${doneCount} completate).`;
  }

  let coupons = await getAll('coupons');
  const initialized = await getSetting('couponsInitialized', false);
  if (!initialized && coupons.length === 0) {
    const defaults = [
      { title: '💆‍♀️ Massaggio di 20 minuti', used: false },
      { title: '🎬 Scelta libera del film', used: false },
      { title: '🥐 Colazione a letto', used: false },
      { title: '🍝 Cena fuori offerta', used: false }
    ];
    for (const c of defaults) {
      await addItem('coupons', c);
    }
    await setSetting('couponsInitialized', true);
    coupons = await getAll('coupons');
  }

  const couponsEl = document.getElementById('couponsList');
  const couponsSavedBox = document.getElementById('couponsSavedBox');
  if (couponsEl) {
    couponsEl.innerHTML = '';
    for (const cp of coupons) {
      const li = document.createElement('li');
      li.innerHTML = `
        <span style="${cp.used ? 'text-decoration:line-through; opacity:0.6;' : ''}">${cp.title}</span>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
          <button type="button" class="btn btn-small use-coupon-btn">${cp.used ? 'Riusa' : 'Riscatta'}</button>
          <button type="button" class="btn btn-secondary edit-coupon-btn">Modifica</button>
          <button type="button" class="delete-btn">Elimina</button>
        </div>
      `;
      li.querySelector('.use-coupon-btn').addEventListener('click', async () => {
        cp.used = !cp.used;
        await updateItem('coupons', cp);
        await renderUsSection();
      });
      li.querySelector('.edit-coupon-btn').addEventListener('click', async () => {
        const updatedTitle = window.prompt('Modifica il coupon:', cp.title);
        if (updatedTitle === null) return;
        const cleanTitle = updatedTitle.trim();
        if (!cleanTitle) return;
        cp.title = cleanTitle;
        await updateItem('coupons', cp);
        await renderUsSection();
      });
      li.querySelector('.delete-btn').addEventListener('click', async () => {
        await deleteItem('coupons', cp.id);
        await renderUsSection();
      });
      couponsEl.appendChild(li);
    }
  }
  if (couponsSavedBox) {
    const availableCount = coupons.filter((x) => !x.used).length;
    couponsSavedBox.innerHTML = `<strong>Salvati:</strong> ${coupons.length} coupon (${availableCount} disponibili da riscattare).`;
  }
}

function setupNavigation() {
  const titles = {
    'view-cycle': 'Anello',
    'view-memories': 'Ricordi',
    'view-us': 'Noi'
  };

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.target;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-view').forEach((v) => v.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(target).classList.add('active');
      document.getElementById('headerTitle').textContent = titles[target];
    });
  });
}

function setupEvents() {
  const btnStart = document.getElementById('btnStartPeriod');
  const btnEnd = document.getElementById('btnEndPeriod');

  document.getElementById('btnSetStartDate')?.addEventListener('click', async () => {
    try {
      const startInputEl = document.getElementById('customStartDateInput');
      const chosenDate = startInputEl ? startInputEl.value : '';
      if (!chosenDate) {
        showCycleFeedback('Seleziona prima la data di inizio dell’anello.');
        return;
      }

      lastCustomStartDate = chosenDate;
      const startTime = document.getElementById('actionTimeInput')?.value || nowTimeHHMM();
      const plannedEndDate = addDaysISO(chosenDate, 21);

      const cycles = await getAll('cycles');
      const sortedCycles = [...cycles].sort((a, b) => {
        const cmp = b.startDate.localeCompare(a.startDate);
        return cmp !== 0 ? cmp : (b.id || 0) - (a.id || 0);
      });

      const targetCycle = sortedCycles.find((c) => !c.endDate) || sortedCycles[0];

      if (targetCycle) {
        targetCycle.startDate = chosenDate;
        targetCycle.startTime = startTime;
        targetCycle.plannedEndDate = plannedEndDate;
        targetCycle.customEndOverride = true;
        await updateItem('cycles', targetCycle);
      } else {
        await addItem('cycles', {
          startDate: chosenDate,
          startTime,
          endDate: null,
          endTime: null,
          plannedEndDate,
          customEndOverride: true
        });
      }

      await setSetting('customPlannedEndDate', plannedEndDate);

      Object.keys(sessionStorage)
        .filter((k) => k.startsWith('ring_alert_'))
        .forEach((k) => sessionStorage.removeItem(k));

      const parsed = new Date(`${chosenDate}T12:00:00`);
      if (!Number.isNaN(parsed.getTime())) {
        currentCalYear = parsed.getFullYear();
        currentCalMonth = parsed.getMonth();
      }

      await renderCycleSection();
      if (startInputEl) startInputEl.value = chosenDate;

      const daysLeft = daysBetween(todayISO(), plannedEndDate);
      showCycleFeedback(
        `Inizio aggiornato al ${formatItalianDate(chosenDate)} alle ${startTime}: tra ${daysLeft} giorni (${formatItalianDate(plannedEndDate)}).`
      );
    } catch (err) {
      console.error(err);
      showCycleFeedback('Errore nell’aggiornamento della data di inizio.');
    }
  });

  if (btnStart) {
    btnStart.addEventListener('click', async () => {
      try {
        const today = todayISO();
        const oraInput = document.getElementById('actionTimeInput')?.value;
        const startTime = oraInput || nowTimeHHMM();
        const plannedEndDate = addDaysISO(today, 21);

        const cycles = await getAll('cycles');
        const openSameDay = cycles.find((c) => c.startDate === today && !c.endDate);
        if (openSameDay) {
          showCycleFeedback(`L'inserimento di oggi (${formatItalianDate(today)}) è già attivo.`);
          return;
        }

        await addItem('cycles', {
          startDate: today,
          startTime,
          endDate: null,
          endTime: null,
          plannedEndDate
        });

        lastCustomStartDate = '';
        await setSetting('customPlannedEndDate', null);
        const startInputEl = document.getElementById('customStartDateInput');
        if (startInputEl) startInputEl.value = today;

        Object.keys(sessionStorage)
          .filter((k) => k.startsWith('ring_alert_'))
          .forEach((k) => sessionStorage.removeItem(k));

        const currentStock = await getSetting('ringStock', 3);
        await setSetting('ringStock', Math.max(0, currentStock - 1));

        const now = new Date();
        currentCalYear = now.getFullYear();
        currentCalMonth = now.getMonth();

        await renderCycleSection();

        const badgeEl = document.getElementById('currentPhaseBadge');
        const nextDateEl = document.getElementById('nextPeriodDate');
        if (badgeEl && badgeEl.textContent.toLowerCase().includes('pausa')) {
          badgeEl.textContent = 'Anello attivo (Giorno 1/21)';
        }
        if (nextDateEl) {
          nextDateEl.textContent = `Togliere il ${formatItalianDate(plannedEndDate)}`;
        }

        showCycleFeedback(
          `Messo il ${formatItalianDate(today)} alle ${startTime} (rimozione prevista ${formatItalianDate(plannedEndDate)}).`
        );
      } catch (err) {
        console.error(err);
        showCycleFeedback('Errore nel salvataggio. Riprova.');
      }
    });
  }

  if (btnEnd) {
    btnEnd.addEventListener('click', async () => {
      try {
        const today = todayISO();
        const oraInput = document.getElementById('actionTimeInput')?.value;
        const endTime = oraInput || nowTimeHHMM();

        const cycles = await getAll('cycles');
        const sortedCycles = [...cycles].sort((a, b) => {
          const cmp = b.startDate.localeCompare(a.startDate);
          return cmp !== 0 ? cmp : (b.id || 0) - (a.id || 0);
        });
        const openCycle = sortedCycles.find((c) => !c.endDate) || sortedCycles[0];

        if (!openCycle) {
          showCycleFeedback('Non c’è alcun ciclo in storico: premi prima "Messo oggi (Giorno 1)" o "Imposta inizio".');
          return;
        }

        openCycle.endDate = today < openCycle.startDate ? openCycle.startDate : today;
        openCycle.endTime = endTime;
        openCycle.customEndOverride = false;
        await updateItem('cycles', openCycle);

        lastCustomStartDate = '';
        await setSetting('customPlannedEndDate', null);

        await renderCycleSection();
        showCycleFeedback(`Tolto il ${formatItalianDate(openCycle.endDate)} alle ${endTime}: partono i 7 giorni di pausa.`);
      } catch (err) {
        console.error(err);
        showCycleFeedback('Errore nell’aggiornamento.');
      }
    });
  }

  document.getElementById('btnEnableNotifs')?.addEventListener('click', requestIphoneNotifications);

  document.getElementById('stockManualForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = Number(document.getElementById('stockManualInput')?.value);
    if (Number.isNaN(raw)) return;
    await setSetting('ringStock', Math.max(0, Math.floor(raw)));
    const cycles = await getAll('cycles');
    const prediction = calculateCyclePrediction(cycles);
    await renderStockAndSymptoms(cycles, prediction);
  });

  document.getElementById('btnStockMinus')?.addEventListener('click', async () => {
    const stock = await getSetting('ringStock', 3);
    await setSetting('ringStock', Math.max(0, stock - 1));
    const cycles = await getAll('cycles');
    const prediction = calculateCyclePrediction(cycles);
    await renderStockAndSymptoms(cycles, prediction);
  });

  document.getElementById('btnStockRefill')?.addEventListener('click', async () => {
    await setSetting('ringStock', 3);
    const cycles = await getAll('cycles');
    const prediction = calculateCyclePrediction(cycles);
    await renderStockAndSymptoms(cycles, prediction);
  });

  document.querySelectorAll('.mood-btn').forEach((btn) => {
    btn.disabled = false;
    btn.addEventListener('click', async () => {
      selectedMoodDraft = btn.dataset.mood;
      applyMoodButtonsVisualState(selectedMoodDraft);
      const customInput = document.getElementById('customMoodInput');
      if (customInput) customInput.value = '';
    });
  });

  document.getElementById('btnSaveMood')?.addEventListener('click', async () => {
    const customInput = document.getElementById('customMoodInput');
    const customText = customInput ? customInput.value.trim() : '';
    const moodToSave = customText || selectedMoodDraft;
    if (!moodToSave) return;

    selectedMoodDraft = moodToSave;
    await updateItem('symptoms', { date: todayISO(), mood: moodToSave });
    if (customInput) {
      customInput.value = '';
      customInput.disabled = false;
    }
    const cycles = await getAll('cycles');
    const prediction = calculateCyclePrediction(cycles);
    await renderStockAndSymptoms(cycles, prediction);
    applyMoodButtonsVisualState(moodToSave);
    playMoodBoostAnimation(moodToSave);
  });

  document.getElementById('prevMonthBtn')?.addEventListener('click', () => {
    currentCalMonth -= 1;
    if (currentCalMonth < 0) {
      currentCalMonth = 11;
      currentCalYear -= 1;
    }
    renderCalendar(latestDayMarkers);
  });

  document.getElementById('nextMonthBtn')?.addEventListener('click', () => {
    currentCalMonth += 1;
    if (currentCalMonth > 11) {
      currentCalMonth = 0;
      currentCalYear += 1;
    }
    renderCalendar(latestDayMarkers);
  });

  document.getElementById('manualCycleForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const startDate = document.getElementById('manualStartDate').value;
    const startTime = document.getElementById('manualStartTime')?.value || nowTimeHHMM();
    const endDate = document.getElementById('manualEndDate')?.value || null;
    const endTime = endDate ? (document.getElementById('manualEndTime')?.value || nowTimeHHMM()) : null;

    if (!startDate) return;

    await addItem('cycles', {
      startDate,
      startTime,
      endDate: endDate || null,
      endTime
    });
    e.target.reset();
    await renderCycleSection();
  });

  document.getElementById('memoryForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('memoryTitle').value.trim();
    const date = document.getElementById('memoryDate').value;
    const caption = document.getElementById('memoryCaption').value.trim();
    const fileInput = document.getElementById('memoryPhoto');

    let imageBlob = null;
    if (fileInput.files && fileInput.files[0]) {
      imageBlob = await compressImage(fileInput.files[0]);
    }

    await addItem('memories', { title, date, caption, imageBlob });
    e.target.reset();
    document.getElementById('memoryDate').value = todayISO();
    await renderMemoriesSection();
  });

  document.getElementById('meetDateForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = document.getElementById('nextMeetInput').value;
    if (!val) return;
    await setSetting('nextMeetDate', val);
    await renderUsSection();
  });

  document.getElementById('anniversaryForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = document.getElementById('anniversaryInput').value;
    if (!val) return;
    await setSetting('anniversaryDate', val);
    await renderUsSection();
  });

  document.getElementById('wishlistForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('wishlistInput');
    const text = input.value.trim();
    if (!text) return;
    await addItem('wishlist', { text, done: false });
    input.value = '';
    await renderUsSection();
  });

  document.getElementById('couponForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('couponInput');
    const title = input.value.trim();
    if (!title) return;
    await addItem('coupons', { title, used: false });
    input.value = '';
    await renderUsSection();
  });

  document.getElementById('notesForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = document.getElementById('sharedNotesInput')?.value || '';
    await setSetting('sharedNotes', text);
    const feedback = document.getElementById('notesSavedFeedback');
    if (feedback) {
      feedback.textContent = 'Note salvate ✓';
      setTimeout(() => {
        feedback.textContent = '';
      }, 2000);
    }
  });

  document.getElementById('btnExportBackup')?.addEventListener('click', async () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      cycles: await getAll('cycles'),
      settings: await getAll('settings'),
      symptoms: await getAll('symptoms'),
      wishlist: await getAll('wishlist'),
      coupons: await getAll('coupons'),
      memories: (await getAll('memories')).map(({ imageBlob, ...rest }) => rest)
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nostro-spazio-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    const fb = document.getElementById('backupFeedback');
    if (fb) fb.textContent = 'Backup esportato ✓';
  });

  document.getElementById('importBackupInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      for (const c of data.cycles || []) await updateItem('cycles', c);
      for (const s of data.settings || []) await updateItem('settings', s);
      for (const sym of data.symptoms || []) await updateItem('symptoms', sym);
      for (const w of data.wishlist || []) await updateItem('wishlist', w);
      for (const cp of data.coupons || []) await updateItem('coupons', cp);

      await Promise.all([renderCycleSection(), renderMemoriesSection(), renderUsSection()]);
      const fb = document.getElementById('backupFeedback');
      if (fb) fb.textContent = 'Backup ripristinato con successo ✓';
    } catch (_) {
      const fb = document.getElementById('backupFeedback');
      if (fb) fb.textContent = 'File backup non valido.';
    }
    e.target.value = '';
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  setupLockScreen();
  setupNavigation();
  setupEvents();

  const memDateInput = document.getElementById('memoryDate');
  if (memDateInput) memDateInput.value = todayISO();

  const customStartInput = document.getElementById('customStartDateInput');
  if (customStartInput) customStartInput.value = todayISO();

  const actionTimeInput = document.getElementById('actionTimeInput');
  if (actionTimeInput) actionTimeInput.value = nowTimeHHMM();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }

  try {
    await Promise.all([
      renderCycleSection(),
      renderMemoriesSection(),
      renderUsSection()
    ]);
  } catch (err) {
    console.error(err);
    showCycleFeedback('Avviso: controlla che il sito sia aperto tramite HTTPS o server locale.');
  }
});
