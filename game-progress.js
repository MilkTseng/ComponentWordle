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
    } catch (_) {}
  }

  function formatVariants(variant) {
    return Array.isArray(variant) ? variant.join('/') : (variant || '');
  }

  async function fetchPuzzle(date) {
    const response = await fetch(`./puzzle/${date}.json`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`無法載入 ${date} 題目（${response.status}）`);
    const data = await response.json();
    // Keep existing saves compatible when only the variant representation changes.
    const { puzzleNumber, ...gameData } = data;
    const version = JSON.stringify(gameData, (key, value) => key === 'variant' ? formatVariants(value) : value);
    return { date, data, version, puzzleNumber };
  }

  function sharePuzzleNumber() {
    const number = activePuzzle?.puzzleNumber;
    return Number.isInteger(number) && number > 0 ? ` #${number}` : '';
  }

  async function getScheduledDates() {
    const response = await fetch('./puzzle/schedule.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`無法載入題目日期清單（${response.status}）`);
    const dates = await response.json();
    return [...new Set(dates.filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)))].sort();
  }

  function removeOlderSaves(previousDate) {
    if (!previousDate) return;
    try {
      for (let index = localStorage.length - 1; index >= 0; index--) {
        const key = localStorage.key(index);
        const [mode, date, extra] = key?.split(':') || [];
        if (mode !== wordleKey && mode !== masterKey) continue;
        if (extra === undefined && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < previousDate) localStorage.removeItem(key);
      }
    } catch (_) {}
  }

  async function loadGameData(nextPuzzleTime) {
    const today = localDate();
    const dates = await getScheduledDates();
    const next = dates.find(date => date > today);
    if (nextPuzzleTime && next) {
      nextPuzzleTime.dateTime = `${next}T00:00`;
      nextPuzzleTime.textContent = `下一題：${next.replaceAll('-', '/')} 00:00`;
      nextPuzzleTime.hidden = false;
    }
    const releasedDates = dates.filter(date => date <= today);
    const date = releasedDates.at(-1);
    if (!date) return null;
    const puzzle = await fetchPuzzle(date);
    activePuzzle = puzzle;
    removeOlderSaves(releasedDates.at(-2));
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

  async function loadPreviousPuzzle() {
    const today = localDate();
    const date = (await getScheduledDates()).filter(date => date <= today).at(-2);
    if (!date) return null;
    const puzzle = await fetchPuzzle(date);
    removeOlderSaves(date);
    return puzzle;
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

  return { wordleKey, masterKey, read, save, loadGameData, loadPreviousPuzzle, hasWordleAnswer, formatVariants, evaluateGuess, copyText, sharePuzzleNumber };
})();
