/*
 * Local typing analytics for Colemak Club.
 * Data is stored in IndexedDB (with a localStorage fallback) and never uploaded.
 */
(function () {
  'use strict';

  var DB_NAME = 'colemak-club-local-tracker';
  var DB_VERSION = 1;
  var STORE_NAME = 'attempts';
  var FALLBACK_KEY = 'colemakClubAttemptHistory';
  var activeAttempt = null;
  var dbPromise = null;
  var allAttemptsCache = [];

  function nowIso() {
    return new Date().toISOString();
  }

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  }

  function numberValue(value, fallback) {
    var parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function getAppContext() {
    var level = typeof currentLevel !== 'undefined' ? numberValue(currentLevel, 1) : 1;
    var layout = typeof currentLayout !== 'undefined' ? currentLayout : 'unknown';
    var keyboard = typeof currentKeyboard !== 'undefined' ? currentKeyboard : 'unknown';
    var isTimeMode = typeof timeLimitMode !== 'undefined' && Boolean(timeLimitMode);
    var targetSeconds = null;
    var targetWords = null;

    if (isTimeMode) {
      var timeInput = document.querySelector('.timeLimitModeInput');
      targetSeconds = timeInput ? numberValue(timeInput.value, 60) : 60;
    } else {
      targetWords = typeof scoreMax !== 'undefined' ? numberValue(scoreMax, 50) : 50;
    }

    return {
      layout: layout,
      keyboard: keyboard,
      level: level,
      mode: isTimeMode ? 'time' : 'words',
      targetSeconds: targetSeconds,
      targetWords: targetWords,
      punctuationEnabled: typeof punctuation !== 'undefined' && Boolean(punctuation),
      capitalsEnabled: typeof onlyLower !== 'undefined' ? !onlyLower : false,
      sentenceMode: typeof fullSentenceMode !== 'undefined' ? Boolean(fullSentenceMode) : false,
      requireBackspaceCorrection: typeof requireBackspaceCorrection !== 'undefined'
        ? Boolean(requireBackspaceCorrection)
        : true,
      keyRemappingEnabled: localStorage.getItem('keyRemapping') === 'true'
    };
  }

  function openDatabase() {
    if (!('indexedDB' in window)) {
      return Promise.reject(new Error('IndexedDB is unavailable'));
    }

    if (dbPromise) {
      return dbPromise;
    }

    dbPromise = new Promise(function (resolve, reject) {
      var request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          var store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('completedAt', 'completedAt', { unique: false });
          store.createIndex('layout', 'layout', { unique: false });
          store.createIndex('level', 'level', { unique: false });
          store.createIndex('completed', 'completed', { unique: false });
        }
      };

      request.onsuccess = function () {
        resolve(request.result);
      };

      request.onerror = function () {
        reject(request.error || new Error('Could not open IndexedDB'));
      };
    });

    return dbPromise;
  }

  function fallbackRead() {
    try {
      var parsed = JSON.parse(localStorage.getItem(FALLBACK_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      console.error('Could not read fallback typing history', error);
      return [];
    }
  }

  function fallbackWrite(attempts) {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(attempts));
  }

  function storageAdd(attempt) {
    return openDatabase().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(attempt);
        tx.oncomplete = function () { resolve(attempt); };
        tx.onerror = function () { reject(tx.error); };
      });
    }).catch(function () {
      var attempts = fallbackRead();
      var index = attempts.findIndex(function (item) { return item.id === attempt.id; });
      if (index >= 0) attempts[index] = attempt;
      else attempts.push(attempt);
      fallbackWrite(attempts);
      return attempt;
    });
  }

  function storageGetAll() {
    return openDatabase().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readonly');
        var request = tx.objectStore(STORE_NAME).getAll();
        request.onsuccess = function () { resolve(request.result || []); };
        request.onerror = function () { reject(request.error); };
      });
    }).catch(function () {
      return fallbackRead();
    });
  }

  function storageDelete(id) {
    return openDatabase().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = resolve;
        tx.onerror = function () { reject(tx.error); };
      });
    }).catch(function () {
      fallbackWrite(fallbackRead().filter(function (item) { return item.id !== id; }));
    });
  }

  function storageClear() {
    return openDatabase().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = resolve;
        tx.onerror = function () { reject(tx.error); };
      });
    }).catch(function () {
      localStorage.removeItem(FALLBACK_KEY);
    });
  }

  function isTypingKey(event) {
    if (!event || event.metaKey || event.ctrlKey || event.altKey) return false;
    if (event.key === 'Backspace' || event.key === 'Tab' || event.key === 'Escape') return false;
    return typeof event.key === 'string' && (event.key.length === 1 || event.key === 'Enter');
  }

  function beginAttempt() {
    if (activeAttempt) return;
    activeAttempt = {
      id: makeId(),
      startedAt: nowIso(),
      startedAtMs: Date.now(),
      keyErrors: {},
      actualErrors: {},
      characterEvents: 0,
      backspaces: 0,
      contextAtStart: getAppContext()
    };
  }

  function recordKeystroke(isCorrect, expected, actual) {
    if (!activeAttempt) beginAttempt();
    if (!activeAttempt) return;

    activeAttempt.characterEvents += 1;
    if (!isCorrect) {
      var expectedLabel = expected || '(unknown)';
      var actualLabel = actual || '(none)';
      activeAttempt.keyErrors[expectedLabel] = (activeAttempt.keyErrors[expectedLabel] || 0) + 1;
      activeAttempt.actualErrors[actualLabel] = (activeAttempt.actualErrors[actualLabel] || 0) + 1;
    }
  }

  function recordBackspace() {
    if (!activeAttempt) return;
    activeAttempt.backspaces += 1;
  }

  function elapsedMs() {
    if (!activeAttempt) return 0;
    return Math.max(1, Date.now() - activeAttempt.startedAtMs);
  }

  function buildAttempt(metrics, completed) {
    if (!activeAttempt) return null;

    var context = Object.assign({}, activeAttempt.contextAtStart, getAppContext());
    var durationMs = numberValue(metrics.durationMs, elapsedMs());
    var correctCount = Math.max(0, numberValue(metrics.correct, 0));
    var errorCount = Math.max(0, numberValue(metrics.errors, 0));
    var totalCount = correctCount + errorCount;
    var durationMinutes = Math.max(durationMs / 60000, 1 / 60000);
    var grossWpm = numberValue(metrics.wpm, (totalCount / 5) / durationMinutes);
    var netWpm = (correctCount / 5) / durationMinutes;
    var accuracy = totalCount > 0 ? (correctCount / totalCount) * 100 : 0;

    return {
      id: activeAttempt.id,
      startedAt: activeAttempt.startedAt,
      completedAt: nowIso(),
      durationMs: Math.round(durationMs),
      layout: context.layout,
      keyboard: context.keyboard,
      level: context.level,
      mode: context.mode,
      targetWords: context.targetWords,
      targetSeconds: context.targetSeconds,
      completedWords: Math.max(0, numberValue(metrics.completedWords, 0)),
      correctKeystrokes: correctCount,
      errorKeystrokes: errorCount,
      totalKeystrokes: totalCount,
      backspaces: activeAttempt.backspaces,
      grossWpm: Number(grossWpm.toFixed(2)),
      netWpm: Number(netWpm.toFixed(2)),
      wpm: Number(grossWpm.toFixed(2)),
      accuracy: Number(accuracy.toFixed(2)),
      completed: Boolean(completed),
      punctuationEnabled: context.punctuationEnabled,
      capitalsEnabled: context.capitalsEnabled,
      sentenceMode: context.sentenceMode,
      requireBackspaceCorrection: context.requireBackspaceCorrection,
      keyRemappingEnabled: context.keyRemappingEnabled,
      keyErrors: Object.assign({}, activeAttempt.keyErrors),
      actualErrors: Object.assign({}, activeAttempt.actualErrors),
      schemaVersion: 1
    };
  }

  function completeAttempt(metrics) {
    var attempt = buildAttempt(metrics || {}, true);
    activeAttempt = null;
    if (!attempt || attempt.totalKeystrokes === 0) return Promise.resolve(null);
    return storageAdd(attempt).then(function (saved) {
      refreshDashboardIfOpen();
      return saved;
    });
  }

  function abandonAttempt(metrics) {
    if (!activeAttempt) return Promise.resolve(null);
    var attempt = buildAttempt(metrics || {}, false);
    activeAttempt = null;
    if (!attempt || attempt.totalKeystrokes === 0) return Promise.resolve(null);
    return storageAdd(attempt).then(function (saved) {
      refreshDashboardIfOpen();
      return saved;
    });
  }

  function cancelAttemptWithoutSaving() {
    activeAttempt = null;
  }

  function formatDuration(ms) {
    var totalSeconds = Math.max(0, Math.round(numberValue(ms, 0) / 1000));
    var minutesPart = Math.floor(totalSeconds / 60);
    var secondsPart = totalSeconds % 60;
    if (minutesPart === 0) return secondsPart + 's';
    return minutesPart + 'm ' + secondsPart + 's';
  }

  function formatPracticeTime(ms) {
    var minutesTotal = Math.round(numberValue(ms, 0) / 60000);
    if (minutesTotal < 60) return minutesTotal + 'm';
    var hours = Math.floor(minutesTotal / 60);
    var minutesRemainder = minutesTotal % 60;
    return hours + 'h ' + minutesRemainder + 'm';
  }

  function formatDate(iso) {
    var date = new Date(iso);
    if (Number.isNaN(date.getTime())) return 'Unknown';
    return new Intl.DateTimeFormat(undefined, {
      month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit'
    }).format(date);
  }

  function humanLayout(layout) {
    var names = {
      colemak: 'Colemak', colemakdh: 'Colemak-DH', tarmak: 'Tarmak', tarmakdh: 'Tarmak-DH',
      azerty: 'AZERTY', dvorak: 'Dvorak', lefthandeddvorak: 'Left Dvorak', qwerty: 'QWERTY',
      workman: 'Workman', canary: 'Canary', custom: 'Custom'
    };
    return names[layout] || layout || 'Unknown';
  }

  function humanLevel(level) {
    var numeric = numberValue(level, 0);
    if (numeric === 7) return 'All Words';
    if (numeric === 8) return 'Sentences';
    return numeric ? 'Level ' + numeric : 'Unknown';
  }

  function filteredAttempts() {
    var layoutFilter = document.querySelector('#filterLayout').value;
    var levelFilter = document.querySelector('#filterLevel').value;
    var rangeFilter = document.querySelector('#filterRange').value;
    var statusFilter = document.querySelector('#filterStatus').value;
    var cutoff = null;

    if (rangeFilter !== 'all') {
      cutoff = Date.now() - numberValue(rangeFilter, 0) * 86400000;
    }

    return allAttemptsCache.filter(function (attempt) {
      if (layoutFilter !== 'all' && attempt.layout !== layoutFilter) return false;
      if (levelFilter !== 'all' && String(attempt.level) !== levelFilter) return false;
      if (statusFilter === 'completed' && !attempt.completed) return false;
      if (statusFilter === 'abandoned' && attempt.completed) return false;
      if (cutoff && new Date(attempt.completedAt).getTime() < cutoff) return false;
      return true;
    }).sort(function (a, b) {
      return new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime();
    });
  }

  function mean(values) {
    if (!values.length) return 0;
    return values.reduce(function (sum, value) { return sum + numberValue(value, 0); }, 0) / values.length;
  }

  function setText(selector, value) {
    var element = document.querySelector(selector);
    if (element) element.textContent = value;
  }

  function renderStats(attempts) {
    var completed = attempts.filter(function (attempt) { return attempt.completed; });
    var recent = completed.slice(-10);
    var best = completed.length ? Math.max.apply(null, completed.map(function (a) { return numberValue(a.wpm, 0); })) : null;
    var recentAverage = recent.length ? mean(recent.map(function (a) { return a.wpm; })) : null;
    var averageAccuracy = completed.length ? mean(completed.map(function (a) { return a.accuracy; })) : null;
    var practiceMs = attempts.reduce(function (sum, attempt) { return sum + numberValue(attempt.durationMs, 0); }, 0);

    setText('#statAttempts', String(attempts.length));
    setText('#statBestWpm', best === null ? '—' : best.toFixed(1));
    setText('#statRecentWpm', recentAverage === null ? '—' : recentAverage.toFixed(1));
    setText('#statAccuracy', averageAccuracy === null ? '—' : averageAccuracy.toFixed(1) + '%');
    setText('#statPracticeTime', formatPracticeTime(practiceMs));
  }

  function resizeCanvas(canvas) {
    var ratio = window.devicePixelRatio || 1;
    var width = Math.max(300, Math.floor(canvas.clientWidth || 900));
    var height = Math.max(180, Math.floor(canvas.clientHeight || 280));
    if (canvas.width !== width * ratio || canvas.height !== height * ratio) {
      canvas.width = width * ratio;
      canvas.height = height * ratio;
    }
    var context = canvas.getContext('2d');
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { context: context, width: width, height: height };
  }

  function cssColor(variableName, fallback) {
    var value = getComputedStyle(document.documentElement).getPropertyValue(variableName).trim();
    return value || fallback;
  }

  function drawLineChart(canvas, attempts, key, options) {
    if (!canvas) return;
    var rendered = resizeCanvas(canvas);
    var ctx = rendered.context;
    var width = rendered.width;
    var height = rendered.height;
    var padding = { left: 48, right: 18, top: 20, bottom: 34 };
    var chartWidth = width - padding.left - padding.right;
    var chartHeight = height - padding.top - padding.bottom;
    var textColor = cssColor('--tracker-muted', '#606b80');
    var lineColor = cssColor(options.colorVariable, options.fallbackColor);
    var gridColor = cssColor('--tracker-grid', '#e1e6ef');
    var pointColor = cssColor('--tracker-surface', '#ffffff');

    ctx.clearRect(0, 0, width, height);
    ctx.font = '12px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = textColor;
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;

    var values = attempts.map(function (attempt) { return numberValue(attempt[key], 0); });
    if (!values.length) {
      ctx.textAlign = 'center';
      ctx.fillText('Complete a typing test to create this chart.', width / 2, height / 2);
      return;
    }

    var minimum = options.fixedMin !== undefined ? options.fixedMin : Math.min.apply(null, values);
    var maximum = options.fixedMax !== undefined ? options.fixedMax : Math.max.apply(null, values);
    if (maximum === minimum) {
      maximum += 5;
      minimum = Math.max(0, minimum - 5);
    }
    if (options.padRange) {
      var range = maximum - minimum;
      minimum = Math.max(options.minimumFloor || 0, minimum - range * 0.1);
      maximum = maximum + range * 0.1;
    }

    for (var i = 0; i <= 4; i++) {
      var y = padding.top + chartHeight * (i / 4);
      var value = maximum - (maximum - minimum) * (i / 4);
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(width - padding.right, y);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(value.toFixed(options.decimals || 0) + (options.suffix || ''), padding.left - 8, y);
    }

    var points = values.map(function (value, index) {
      var x = attempts.length === 1
        ? padding.left + chartWidth / 2
        : padding.left + chartWidth * (index / (attempts.length - 1));
      var y = padding.top + chartHeight * (1 - ((value - minimum) / (maximum - minimum)));
      return { x: x, y: y, value: value, attempt: attempts[index] };
    });

    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    points.forEach(function (point, index) {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.stroke();

    points.forEach(function (point) {
      ctx.beginPath();
      ctx.fillStyle = pointColor;
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2;
      ctx.arc(point.x, point.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    var labelsToShow = Math.min(5, attempts.length);
    for (var labelIndex = 0; labelIndex < labelsToShow; labelIndex++) {
      var dataIndex = labelsToShow === 1
        ? attempts.length - 1
        : Math.round((attempts.length - 1) * (labelIndex / (labelsToShow - 1)));
      var point = points[dataIndex];
      var date = new Date(attempts[dataIndex].completedAt);
      var label = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date);
      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(label, point.x, height - padding.bottom + 10);
    }
  }

  function renderCharts(attempts) {
    var completed = attempts.filter(function (attempt) { return attempt.completed; });
    drawLineChart(document.querySelector('#wpmChart'), completed, 'wpm', {
      colorVariable: '--tracker-accent', fallbackColor: '#3456d1', padRange: true, minimumFloor: 0, decimals: 0
    });
    drawLineChart(document.querySelector('#accuracyChart'), completed, 'accuracy', {
      colorVariable: '--tracker-good', fallbackColor: '#1f8f5f', fixedMin: 0, fixedMax: 100, decimals: 0, suffix: '%'
    });

    if (completed.length >= 2) {
      var firstWpm = numberValue(completed[0].wpm, 0);
      var lastWpm = numberValue(completed[completed.length - 1].wpm, 0);
      var firstAccuracy = numberValue(completed[0].accuracy, 0);
      var lastAccuracy = numberValue(completed[completed.length - 1].accuracy, 0);
      setText('#wpmTrendLabel', (lastWpm - firstWpm >= 0 ? '+' : '') + (lastWpm - firstWpm).toFixed(1) + ' WPM');
      setText('#accuracyTrendLabel', (lastAccuracy - firstAccuracy >= 0 ? '+' : '') + (lastAccuracy - firstAccuracy).toFixed(1) + ' pts');
    } else {
      setText('#wpmTrendLabel', '');
      setText('#accuracyTrendLabel', '');
    }
  }

  function renderKeyErrors(attempts) {
    var totals = {};
    attempts.forEach(function (attempt) {
      Object.keys(attempt.keyErrors || {}).forEach(function (key) {
        totals[key] = (totals[key] || 0) + numberValue(attempt.keyErrors[key], 0);
      });
    });

    var rows = Object.keys(totals).map(function (key) {
      return { key: key, count: totals[key] };
    }).sort(function (a, b) { return b.count - a.count; }).slice(0, 10);

    var container = document.querySelector('#keyErrorList');
    if (!container) return;
    container.innerHTML = '';

    if (!rows.length) {
      container.innerHTML = '<p class="emptyState">No errors recorded yet.</p>';
      return;
    }

    var maxCount = rows[0].count;
    rows.forEach(function (row) {
      var item = document.createElement('div');
      item.className = 'keyErrorRow';
      var displayKey = row.key === ' ' ? 'Space' : row.key;
      item.innerHTML = '<kbd></kbd><div class="keyErrorBar"><span></span></div><strong></strong>';
      item.querySelector('kbd').textContent = displayKey;
      item.querySelector('.keyErrorBar span').style.width = Math.max(5, (row.count / maxCount) * 100) + '%';
      item.querySelector('strong').textContent = String(row.count);
      container.appendChild(item);
    });
  }

  function renderHistory(attempts) {
    var body = document.querySelector('#historyBody');
    if (!body) return;
    body.innerHTML = '';
    setText('#historyCount', attempts.length + ' shown');

    if (!attempts.length) {
      var emptyRow = document.createElement('tr');
      emptyRow.innerHTML = '<td colspan="11" class="emptyTable">No attempts match these filters.</td>';
      body.appendChild(emptyRow);
      return;
    }

    attempts.slice().reverse().forEach(function (attempt) {
      var row = document.createElement('tr');
      row.innerHTML = [
        '<td>' + escapeHtml(formatDate(attempt.completedAt)) + '</td>',
        '<td>' + escapeHtml(humanLayout(attempt.layout)) + '</td>',
        '<td>' + escapeHtml(humanLevel(attempt.level)) + '</td>',
        '<td>' + escapeHtml(attempt.mode === 'time' ? 'Timed' : 'Words') + '</td>',
        '<td>' + escapeHtml(formatDuration(attempt.durationMs)) + '</td>',
        '<td><strong>' + numberValue(attempt.wpm, 0).toFixed(1) + '</strong></td>',
        '<td>' + numberValue(attempt.accuracy, 0).toFixed(1) + '%</td>',
        '<td>' + numberValue(attempt.errorKeystrokes, 0) + '</td>',
        '<td>' + numberValue(attempt.backspaces, 0) + '</td>',
        '<td><span class="statusPill ' + (attempt.completed ? 'complete' : 'abandoned') + '">' + (attempt.completed ? 'Completed' : 'Abandoned') + '</span></td>',
        '<td><button class="deleteAttemptButton" type="button" data-id="' + escapeHtml(attempt.id) + '" aria-label="Delete attempt">Delete</button></td>'
      ].join('');
      body.appendChild(row);
    });

    body.querySelectorAll('.deleteAttemptButton').forEach(function (button) {
      button.addEventListener('click', function () {
        storageDelete(button.dataset.id).then(loadAndRenderDashboard);
      });
    });
  }

  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function populateLayoutFilter(attempts) {
    var select = document.querySelector('#filterLayout');
    var current = select.value;
    var layouts = Array.from(new Set(attempts.map(function (attempt) { return attempt.layout; }))).sort();
    select.innerHTML = '<option value="all">All layouts</option>' + layouts.map(function (layout) {
      return '<option value="' + escapeHtml(layout) + '">' + escapeHtml(humanLayout(layout)) + '</option>';
    }).join('');
    select.value = layouts.includes(current) || current === 'all' ? current : 'all';
  }

  function renderDashboard() {
    var attempts = filteredAttempts();
    renderStats(attempts);
    renderCharts(attempts);
    renderKeyErrors(attempts);
    renderHistory(attempts);
  }

  function loadAndRenderDashboard() {
    return storageGetAll().then(function (attempts) {
      allAttemptsCache = attempts || [];
      populateLayoutFilter(allAttemptsCache);
      renderDashboard();
    }).catch(function (error) {
      console.error(error);
      setDataMessage('Could not load local history.', true);
    });
  }

  function refreshDashboardIfOpen() {
    var modal = document.querySelector('#progressModal');
    if (modal && modal.classList.contains('open')) {
      loadAndRenderDashboard();
    }
  }

  function openDashboard() {
    var modal = document.querySelector('#progressModal');
    if (!modal) return;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modalOpen');
    loadAndRenderDashboard();
  }

  function closeDashboard() {
    var modal = document.querySelector('#progressModal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modalOpen');
    var inputElement = document.querySelector('#userInput');
    if (inputElement) inputElement.focus();
  }

  function downloadFile(filename, content, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function exportJson() {
    storageGetAll().then(function (attempts) {
      var payload = {
        app: 'Colemak Club Local Tracker',
        exportedAt: nowIso(),
        schemaVersion: 1,
        attempts: attempts
      };
      downloadFile('colemak-club-history-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(payload, null, 2), 'application/json');
      setDataMessage('JSON backup exported.', false);
    });
  }

  function csvEscape(value) {
    var text = String(value === undefined || value === null ? '' : value);
    return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  function exportCsv() {
    storageGetAll().then(function (attempts) {
      var headers = [
        'id', 'startedAt', 'completedAt', 'layout', 'keyboard', 'level', 'mode', 'targetWords',
        'targetSeconds', 'completedWords', 'durationMs', 'wpm', 'netWpm', 'accuracy',
        'correctKeystrokes', 'errorKeystrokes', 'backspaces', 'completed', 'keyErrors'
      ];
      var rows = [headers.join(',')];
      attempts.slice().sort(function (a, b) {
        return new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime();
      }).forEach(function (attempt) {
        rows.push(headers.map(function (header) {
          var value = header === 'keyErrors' ? JSON.stringify(attempt.keyErrors || {}) : attempt[header];
          return csvEscape(value);
        }).join(','));
      });
      downloadFile('colemak-club-history-' + new Date().toISOString().slice(0, 10) + '.csv', rows.join('\n'), 'text/csv');
      setDataMessage('CSV exported.', false);
    });
  }

  function importJson(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(reader.result);
        var attempts = Array.isArray(parsed) ? parsed : parsed.attempts;
        if (!Array.isArray(attempts)) throw new Error('No attempts array found');
        Promise.all(attempts.map(function (attempt) {
          var normalized = Object.assign({}, attempt);
          normalized.id = normalized.id || makeId();
          normalized.schemaVersion = normalized.schemaVersion || 1;
          return storageAdd(normalized);
        })).then(function () {
          setDataMessage(attempts.length + ' attempts imported.', false);
          loadAndRenderDashboard();
        });
      } catch (error) {
        console.error(error);
        setDataMessage('Import failed: choose a valid tracker JSON backup.', true);
      }
    };
    reader.readAsText(file);
  }

  function setDataMessage(message, isError) {
    var element = document.querySelector('#dataMessage');
    if (!element) return;
    element.textContent = message;
    element.classList.toggle('error', Boolean(isError));
  }

  function initializeDashboardUi() {
    var progressButton = document.querySelector('#progressButton');
    var closeButton = document.querySelector('#closeProgressButton');
    var modal = document.querySelector('#progressModal');
    if (!progressButton || !closeButton || !modal) return;

    progressButton.addEventListener('click', openDashboard);
    closeButton.addEventListener('click', closeDashboard);
    modal.addEventListener('click', function (event) {
      if (event.target === modal) closeDashboard();
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && modal.classList.contains('open')) {
        closeDashboard();
      }
    });

    ['#filterLayout', '#filterLevel', '#filterRange', '#filterStatus'].forEach(function (selector) {
      document.querySelector(selector).addEventListener('change', renderDashboard);
    });

    document.querySelector('#exportJsonButton').addEventListener('click', exportJson);
    document.querySelector('#exportCsvButton').addEventListener('click', exportCsv);
    document.querySelector('#importJsonInput').addEventListener('change', function (event) {
      importJson(event.target.files && event.target.files[0]);
      event.target.value = '';
    });
    document.querySelector('#clearDataButton').addEventListener('click', function () {
      if (!window.confirm('Delete every locally saved typing attempt? This cannot be undone unless you exported a backup.')) return;
      storageClear().then(function () {
        setDataMessage('All local attempt data was cleared.', false);
        loadAndRenderDashboard();
      });
    });

    window.addEventListener('resize', function () {
      if (modal.classList.contains('open')) renderCharts(filteredAttempts());
    });
  }

  window.typingTracker = {
    isTypingKey: isTypingKey,
    beginAttempt: beginAttempt,
    recordKeystroke: recordKeystroke,
    recordBackspace: recordBackspace,
    elapsedMs: elapsedMs,
    completeAttempt: completeAttempt,
    abandonAttempt: abandonAttempt,
    cancelAttemptWithoutSaving: cancelAttemptWithoutSaving,
    openDashboard: openDashboard,
    reloadDashboard: loadAndRenderDashboard
  };

  initializeDashboardUi();
}());
