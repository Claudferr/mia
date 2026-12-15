const ENGAGEMENT_PIN_HASH = 'ae01d2bd4413b8769f0aed2f0ef91453308bed46568c3820f83aaa4be8f1488f';
const REMOVAL_AUDIO_PATH = './assets/avviso-rimozione.mp3';

let currentCalYear = new Date().getFullYear();
let currentCalMonth = new Date().getMonth();
let latestDayMarkers = {};
let audioPlayer = null;

function showCycleFeedback(message) {
  const el = document.getElementById('cycleSummary');
  if (!el) return;
  el.textContent = message;
}

function playRemovalAudio() {
  try {
    if (!audioPlayer) {
      audioPlayer = new Audio(REMOVAL_AUDIO_PATH);
    }
    audioPlayer.currentTime = 0;
    audioPlayer.play().catch(() => {
      // Se il browser blocca l'audio automatico, verrà riprodotto al primo tocco utile
    });
  } catch (_) {}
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
    btn.textContent = 'Notifiche attive ✓ (Prova audio)';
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
    showCycleFeedback('Notifiche già attive! Riprodotto il tuo audio di promemoria.');
    syncNotificationButtonState();
    return;
  }

  const permission = await Notification.requestPermission();
  syncNotificationButtonState();

  if (permission === 'granted') {
    playRemovalAudio();
    showCycleFeedback('Notifiche attivate! Riceverai l’avviso 2 giorni prima e il giorno della rimozione.');
  } else if (permission === 'denied') {
    showCycleFeedback('Le notifiche risultano disattivate per il sito: puoi abilitarle dalle Impostazioni del telefono.');
  }
}

function triggerCycleAlertIfNeeded(prediction) {
  if (!prediction || !prediction.audioTrigger) return;

  const today = todayISO();
  const alertKey = `ring_alert_${today}_${prediction.audioTrigger}`;
  if (sessionStorage.getItem(alertKey)) return;
  sessionStorage.setItem(alertKey, '1');

  playRemovalAudio();

  if ('Notification' in window && Notification.permission === 'granted' && prediction.alertMessage) {
    try {
      new Notification('Promemoria Anello', {
        body: prediction.alertMessage
      });
    } catch (_) {}
  }
}

function setupLockScreen() {
  const lockScreen = document.getElementById('lockScreen');
  const appShell = document.getElementById('appShell');
  const pinForm = document.getElementById('pinForm');
  const pinInput = document.getElementById('pinInput');
  const pinError = document.getElementById('pinError');

  if (!pinForm || !pinInput || !lockScreen || !appShell) return;

  pinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const entered = pinInput.value.trim();
    const enteredHash = await sha256Hex(entered);

    if (enteredHash === ENGAGEMENT_PIN_HASH) {
      pinError.textContent = '';
      lockScreen.classList.add('hidden');
      appShell.classList.remove('hidden');
      pinInput.value = '';
      renderCycleSection();
    } else {
      pinError.textContent = 'Mmm no, riprova con la nostra data di fidanzamento ❤️';
      pinInput.select();
    }
  });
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

async function renderCycleSection() {
  const cycles = await getAll('cycles');
  const prediction = calculateCyclePrediction(cycles);
  latestDayMarkers = prediction.dayMarkers || {};

  document.getElementById('currentPhaseBadge').textContent = prediction.currentBadge;
  document.getElementById('nextPeriodDate').textContent = prediction.nextActionLabel;
  document.getElementById('cycleSummary').textContent = prediction.alertMessage || prediction.summary;
  document.getElementById('preCycleWindow').textContent = prediction.preCycleText;
  document.getElementById('ovulationDate').textContent = prediction.ovulationText;
  document.getElementById('fertileWindow').textContent = prediction.fertileText;

  renderCalendar(latestDayMarkers);
  syncNotificationButtonState();

  const lockScreen = document.getElementById('lockScreen');
  if (!lockScreen || lockScreen.classList.contains('hidden')) {
    triggerCycleAlertIfNeeded(prediction);
  }

  const listEl = document.getElementById('cycleHistoryList');
  listEl.innerHTML = '';

  const sortedDesc = [...cycles].sort((a, b) => b.startDate.localeCompare(a.startDate));
  for (const c of sortedDesc) {
    const li = document.createElement('li');
    const startOra = c.startTime ? ` (${c.startTime})` : '';
    const fineText = c.endDate
      ? ` → tolto ${formatItalianDate(c.endDate)}${c.endTime ? ` (${c.endTime})` : ''}`
      : ' (in corso)';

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

async function renderCountdownAndNotesSection() {
  const meetDate = await getSetting('nextMeetDate', null);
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
    return;
  }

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

  if (btnStart) {
    btnStart.addEventListener('click', async () => {
      try {
        const today = todayISO();
        const oraInput = document.getElementById('actionTimeInput')?.value;
        const startTime = oraInput || nowTimeHHMM();

        const cycles = await getAll('cycles');
        const alreadyStartedToday = cycles.some((c) => c.startDate === today);

        if (alreadyStartedToday) {
          showCycleFeedback(`L'inserimento di oggi (${formatItalianDate(today)}) è già salvato.`);
          return;
        }

        await addItem('cycles', { startDate: today, startTime, endDate: null, endTime: null });
        const now = new Date();
        currentCalYear = now.getFullYear();
        currentCalMonth = now.getMonth();
        await renderCycleSection();
        showCycleFeedback(`Anello segnato oggi (${formatItalianDate(today)}) alle ${startTime}: inizia il ciclo di 21 giorni.`);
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
        const openCycle = [...cycles]
          .sort((a, b) => b.startDate.localeCompare(a.startDate))
          .find((c) => !c.endDate);

        if (!openCycle) {
          showCycleFeedback('Non c’è un ciclo aperto da chiudere: premi prima "Messo oggi (Giorno 1)".');
          return;
        }

        openCycle.endDate = today < openCycle.startDate ? openCycle.startDate : today;
        openCycle.endTime = endTime;
        await updateItem('cycles', openCycle);
        await renderCycleSection();
        showCycleFeedback(`Anello tolto il ${formatItalianDate(openCycle.endDate)} alle ${endTime}: partono i 7 giorni di pausa.`);
      } catch (err) {
        console.error(err);
        showCycleFeedback('Errore nell’aggiornamento.');
      }
    });
  }

  document.getElementById('btnEnableNotifs')?.addEventListener('click', requestIphoneNotifications);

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
    await renderCountdownAndNotesSection();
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
}

document.addEventListener('DOMContentLoaded', async () => {
  setupLockScreen();
  setupNavigation();
  setupEvents();

  const memDateInput = document.getElementById('memoryDate');
  if (memDateInput) memDateInput.value = todayISO();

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
      renderCountdownAndNotesSection()
    ]);
  } catch (err) {
    console.error(err);
    showCycleFeedback('Avviso: controlla che il sito sia aperto tramite server locale (http://localhost:8000) e non come file://.');
  }
});
