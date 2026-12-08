const gameProgress = (() => {
  'use strict';

  const wordleKey = 'component-wordle-progress-v1';
  const masterKey = 'component-wordle-master-progress-v1';
  let activePuzzle;

  function localDate(now = new Date()) {
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
  }

  function readStored(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch (_) {
      return null;
    }
  }

  function read(key, puzzle = activePuzzle) {
    if (!puzzle) return null;
    const saved = readStored(`${key}:${puzzle.date}`);
    if (saved) return saved;

    // Older saves can be assigned to a dated puzzle when the contents match.
    const legacy = readStored(key);
    return legacy?.dataVersion === puzzle.version ? legacy : null;
  }

  function save(key, progress) {
    if (!activePuzzle) return;
    try {
      localStorage.setItem(`${key}:${activePuzzle.date}`, JSON.stringify(progress));
      prunePuzzleProgress(100);
    } catch (_) {
      while (removeOldestPuzzleProgress(activePuzzle.date)) {
        try {
          localStorage.setItem(`${key}:${activePuzzle.date}`, JSON.stringify(progress));
          prunePuzzleProgress(100);
          return;
        } catch (_) {}
      }
    }
  }

  function getPuzzleDates() {
    const dates = new Set();
    try {
      for (let index = 0; index < localStorage.length; index++) {
        const storageKey = localStorage.key(index);
        const [mode, date, extra] = storageKey?.split(':') || [];
        if (extra === undefined && (mode === wordleKey || mode === masterKey) && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
          dates.add(date);
        }
      }
    } catch (_) {}
    return [...dates].sort();
  }

  function removePuzzleDate(date) {
    for (const key of [wordleKey, masterKey]) {
      localStorage.removeItem(`${key}:${date}`);
    }
  }

  function removeOldestPuzzleProgress(excludedDate) {
    const oldestDate = getPuzzleDates().find(date => date !== excludedDate);
    if (!oldestDate) return false;
    removePuzzleDate(oldestDate);
    return true;
  }

  function prunePuzzleProgress(maxDates) {
    const dates = getPuzzleDates();
    for (const date of dates.slice(0, Math.max(0, dates.length - maxDates))) {
      removePuzzleDate(date);
    }
  }

  function formatVariants(variant) {
    return Array.isArray(variant) ? variant.join('/') : (variant || '');
  }

  async function fetchPuzzle(date, puzzleNumber) {
    const response = await fetch(`./puzzle/${date}.json`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`無法載入 ${date} 題目（${response.status}）`);
    const data = await response.json();
    // Keep existing saves compatible when only the variant representation changes.
    const version = JSON.stringify(data, (key, value) => key === 'variant' ? formatVariants(value) : value);
    return { date, data, version, puzzleNumber };
  }

  function sharePuzzleNumber() {
    const number = activePuzzle?.puzzleNumber;
    return Number.isInteger(number) && number >= 0 ? ` #${number}` : '';
  }

  function formatActivePuzzleLabel() {
    if (!activePuzzle?.date) return '';
    const date = activePuzzle.date.replaceAll('-', '/');
    const number = Number.isInteger(activePuzzle.puzzleNumber) && activePuzzle.puzzleNumber >= 0
      ? ` · #${activePuzzle.puzzleNumber}`
      : '';
    return `${date}${number}`;
  }

  async function getScheduledEntries() {
    const response = await fetch('./puzzle/schedule.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`無法載入題目日期清單（${response.status}）`);
    const entries = await response.json();
    return entries
      .filter(entry => (
        (typeof entry === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry)) ||
        (entry && /^\d{4}-\d{2}-\d{2}$/.test(entry.date))
      ))
      .map(entry => typeof entry === 'string'
        ? { date: entry }
        : { date: entry.date, puzzleNumber: entry.puzzleNumber })
      .filter((entry, index, entries) => entries.findIndex(item => item.date === entry.date) === index)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  async function loadGameData(nextPuzzleTime) {
    const today = localDate();
    const entries = await getScheduledEntries();
    const dates = entries.map(entry => entry.date);
    const next = dates.find(date => date > today);
    if (nextPuzzleTime && next) {
      nextPuzzleTime.dateTime = `${next}T00:00`;
      nextPuzzleTime.textContent = `下一題：${next.replaceAll('-', '/')} 00:00`;
      nextPuzzleTime.hidden = false;
    }
    const releasedDates = dates.filter(date => date <= today);
    const date = releasedDates.at(-1);
    if (!date) return null;
    const entry = entries.find(entry => entry.date === date);
    const puzzle = await fetchPuzzle(date, entry?.puzzleNumber);
    activePuzzle = puzzle;
    prunePuzzleProgress(100);
    for (const key of [wordleKey, masterKey]) {
      const datedKey = `${key}:${puzzle.date}`;
      const saved = readStored(datedKey);
      try {
        const legacy = readStored(key);
        if (legacy?.dataVersion === puzzle.version) {
          if (!saved) localStorage.setItem(datedKey, JSON.stringify(legacy));
          localStorage.removeItem(key);
        }
      } catch (_) {}
    }
    return puzzle.data;
  }

  async function loadPuzzle(date) {
    if (!date) return null;
    const entries = await getScheduledEntries();
    const entry = entries.find(item => item.date === date);
    if (!entry) return null;
    const puzzle = await fetchPuzzle(date, entry.puzzleNumber);
    activePuzzle = puzzle;
    prunePuzzleProgress(100);
    return puzzle;
  }

  async function getPastPuzzles(today = localDate()) {
    const entries = await getScheduledEntries();
    const currentDate = entries.filter(entry => entry.date <= today).at(-1)?.date;
    if (!currentDate) return [];
    return entries.filter(entry => entry.date < currentDate).reverse();
  }

  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch (_) {
        // Fall back to the browser's copy command.
      }
    }
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    Object.assign(field.style, { position: 'fixed', opacity: '0' });
    document.body.appendChild(field);
    try {
      field.select();
      if (!document.execCommand('copy')) throw new Error('無法複製');
    } finally {
      field.remove();
    }
  }

  function evaluateGuess(guess, target) {
    const result = Array(target.length).fill('absent');
    const count = {};
    target.forEach(part => count[part] = (count[part] || 0) + 1);
    for (let i = 0; i < target.length; i++) {
      if (guess[i] === target[i]) {
        result[i] = 'correct';
        count[guess[i]]--;
      }
    }
    for (let i = 0; i < target.length; i++) {
      if (result[i] !== 'correct' && count[guess[i]] > 0) {
        result[i] = 'present';
        count[guess[i]]--;
      }
    }
    return result;
  }

  function hasWordleAnswer(data) {
    const target = data?.targetPuzzle;
    return Boolean(target?.word?.trim() && target.slots?.length === 5 && target.slots.every(part => part.trim()));
  }

  return { wordleKey, masterKey, read, save, loadGameData, loadPuzzle, getPastPuzzles, hasWordleAnswer, formatVariants, evaluateGuess, copyText, sharePuzzleNumber, formatActivePuzzleLabel };
})();
