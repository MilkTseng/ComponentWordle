(function () {
  'use strict';

  const MAX_ATTEMPTS = 6;
  const NUM_SLOTS = 5;
  let targetPuzzle;
  let standaloneComponents;
  let charCombos;
  let seqLookup = {};
  let currentRow = 0;
  let currentSlots = [];
  let isGameOver = false;
  let isSubmitting = false;
  let didWinGame = false;
  let showValidationErrors = false;
  const submittedSequences = new Set();
  const guessHistoryStatuses = [];
  const guessHistory = [];
  const keyStates = {};

  function modalBlockingGame() {
    for (const id of ['modal-help', 'modal-result']) {
      const modal = document.getElementById(id);
      if (modal && !modal.classList.contains('hidden')) return true;
    }
    return false;
  }

  function tryLockPortrait() {
    try {
      if (window.innerWidth < 600 && screen.orientation && typeof screen.orientation.lock === 'function') {
        screen.orientation.lock('portrait').catch(() => {});
      }
    } catch (_) {}
  }

  function showToast(msg, duration = 2000) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast-item animate-pop';
    el.textContent = msg;
    container.replaceChildren(el);
    setTimeout(() => {
      el.classList.add('toast-fading');
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  function saveGameProgress() {
    if (!targetPuzzle) return;
    gameProgress.save(gameProgress.wordleKey, {
      puzzle: targetPuzzle.slots.join('+'),
      guesses: guessHistory,
      currentSlots,
    });
  }

  function restoreGameProgress(keyboardRows) {
    const saved = gameProgress.read(gameProgress.wordleKey);
    if (!saved || saved.puzzle !== targetPuzzle.slots.join('+')) return;

    const availableComponents = new Set(keyboardRows.flat().map(item => item.comp));
    const priority = { correct: 3, present: 2, absent: 1 };
    const guesses = Array.isArray(saved.guesses) ? saved.guesses : [];
    for (const savedGuess of guesses.slice(0, MAX_ATTEMPTS)) {
      if (!Array.isArray(savedGuess) || savedGuess.length !== NUM_SLOTS) break;
      const guess = savedGuess.map(String);
      if (!guess.every(comp => availableComponents.has(comp))) break;
      if (greedyAssemble(guess).some(segment => !segment.valid)) break;

      const statuses = gameProgress.evaluateGuess(guess, targetPuzzle.slots);
      const rowIndex = guessHistory.length;
      guessHistory.push(guess);
      guessHistoryStatuses.push(statuses);
      submittedSequences.add(guess.join(''));
      guess.forEach((comp, index) => {
        if (!keyStates[comp] || priority[statuses[index]] > priority[keyStates[comp]]) {
          keyStates[comp] = statuses[index];
        }
        const tile = document.getElementById(`tile-${rowIndex}-${index}`);
        if (!tile) return;
        tile.textContent = comp;
        tile.className = `board-tile board-tile-result tile-${statuses[index]}`;
      });

      if (statuses.every(status => status === 'correct')) {
        didWinGame = true;
        isGameOver = true;
        break;
      }
    }

    currentRow = guessHistory.length;
    if (!isGameOver && currentRow >= MAX_ATTEMPTS) isGameOver = true;
    if (!isGameOver && Array.isArray(saved.currentSlots)) {
      currentSlots = saved.currentSlots
        .filter(comp => availableComponents.has(comp))
        .slice(0, NUM_SLOTS);
    }
    if (!isGameOver) renderCurrentRowAndPreview();
    updateKeyboardColors();
    ensureActiveRowVisible(true);
  }

  function greedyAssemble(slots) {
    const segments = [];
    let idx = 0;
    while (idx < slots.length) {
      let matched = false;
      for (let len = Math.min(5, slots.length - idx); len >= 2; len--) {
        const sub = slots.slice(idx, idx + len);
        const chars = seqLookup[sub.join('+')];
        if (chars && chars.length) {
          segments.push({ parts: sub, char: chars[0], altChars: chars.slice(1), valid: true });
          idx += len;
          matched = true;
          break;
        }
      }
      if (!matched) {
        const comp = slots[idx];
        segments.push({ parts: [comp], char: standaloneComponents.has(comp) ? comp : null, altChars: [], valid: standaloneComponents.has(comp) });
        idx++;
      }
    }
    return segments;
  }

  function renderKeyboard(rows) {
    const grid = document.getElementById('keyboard-grid');
    if (!grid) return;
    grid.innerHTML = '';

    rows.forEach(row => {
      row.forEach(item => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.comp = item.comp;
        btn.className = 'kb-btn kb-default';
        const main = document.createElement('span');
        main.className = 'kb-main';
        main.textContent = item.comp;
        btn.appendChild(main);
        const variants = gameProgress.formatVariants(item.variant);
        if (variants) {
          const variant = document.createElement('span');
          variant.className = 'kb-variant';
          variant.textContent = `(${variants})`;
          btn.appendChild(variant);
        }
        btn.addEventListener('click', () => handleInputComponent(item.comp));
        grid.appendChild(btn);
      });
    });

    const backBtn = document.createElement('button');
    backBtn.id = 'key-backspace';
    backBtn.type = 'button';
    backBtn.title = '倒退 (Backspace)';
    backBtn.setAttribute('aria-label', '倒退');
    backBtn.className = 'key-backspace';
    backBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" class="backspace-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-6-6 6-6z"/><path d="M12 10l4 4"/><path d="M16 10l-4 4"/></svg>';
    // Handle pointer presses immediately; waiting for click can feel delayed on touch screens.
    backBtn.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      backBtn.focus({ preventScroll: true });
      handleBackspace();
    });
    // Keep native keyboard and assistive technology activation working.
    backBtn.addEventListener('click', event => {
      if (event.detail === 0) handleBackspace();
    });
    grid.appendChild(backBtn);
  }

  function updateKeyboardColors() {
    document.querySelectorAll('#keyboard-grid button[data-comp]').forEach(btn => {
      const comp = btn.dataset.comp;
      const state = keyStates[comp];
      btn.className = 'kb-btn';
      if (state === 'correct') btn.classList.add('kb-correct');
      else if (state === 'present') btn.classList.add('kb-present');
      else if (state === 'absent') btn.classList.add('kb-absent');
      else btn.classList.add('kb-default');
    });
  }

  function clearCompositionPreview() {
    currentSlots = [];
    showValidationErrors = false;
    const container = document.getElementById('live-groups-container');
    if (container) container.innerHTML = '<span class="preview-placeholder">送出答案<span class="preview-placeholder-emphasis">不須成詞</span></span>';
    for (let i = 0; i < NUM_SLOTS; i++) {
      const tile = document.getElementById(`tile-${currentRow}-${i}`);
      if (tile) {
        tile.textContent = '';
        tile.className = 'board-tile board-tile-empty';
      }
    }
  }

  function renderCurrentRowAndPreview() {
    if (currentRow >= MAX_ATTEMPTS) return;
    for (let i = 0; i < NUM_SLOTS; i++) {
      const tile = document.getElementById(`tile-${currentRow}-${i}`);
      if (!tile) continue;
      const val = currentSlots[i] || '';
      tile.textContent = val;
      tile.className = 'board-tile board-tile-filled';
      tile.classList.toggle('has-value', Boolean(val));
    }

    const container = document.getElementById('live-groups-container');
    if (!container) return;
    container.innerHTML = '';
    if (!currentSlots.length) {
      container.innerHTML = '<span class="preview-placeholder">送出答案<span class="preview-placeholder-emphasis">不須成詞</span></span>';
      return;
    }
    greedyAssemble(currentSlots).forEach(seg => {
      const span = document.createElement('span');
      span.className = 'preview-character';
      span.textContent = seg.valid
        ? seg.char + (seg.altChars.length ? '/' + seg.altChars.join('/') : '')
        : (showValidationErrors ? `${seg.parts[0]}?` : seg.parts[0]);
      container.appendChild(span);
    });
  }

  function handleInputComponent(comp) {
    tryLockPortrait();
    if (!targetPuzzle || isGameOver || isSubmitting || modalBlockingGame()) return;
    if (currentSlots.length >= NUM_SLOTS) {
      showToast('已填滿 5 個部件，請按「送出」或倒退鍵');
      return;
    }
    showValidationErrors = false;
    currentSlots.push(comp);
    renderCurrentRowAndPreview();
    saveGameProgress();
    const tile = document.getElementById(`tile-${currentRow}-${currentSlots.length - 1}`);
    if (tile) {
      tile.classList.remove('animate-pop');
      void tile.offsetWidth;
      tile.classList.add('animate-pop');
    }
  }

  function handleBackspace() {
    if (!targetPuzzle || isGameOver || isSubmitting || modalBlockingGame() || !currentSlots.length) return;
    showValidationErrors = false;
    currentSlots.pop();
    renderCurrentRowAndPreview();
    saveGameProgress();
  }

  function triggerShake() {
    const row = document.getElementById(`row-${currentRow}`);
    const actionBar = document.getElementById('bottom-action-bar');
    [row, actionBar].forEach(el => {
      if (!el) return;
      el.classList.remove('animate-shake');
      void el.offsetWidth;
      el.classList.add('animate-shake');
    });
  }

  function showResultModal(isWin) {
    didWinGame = isWin;
    document.getElementById('result-status-text').textContent = isWin ? '恭喜答對！本次答案為' : '6 次機會已用完，本次答案為';
    document.getElementById('result-word-display').textContent = targetPuzzle.word;
    const slots = document.getElementById('result-slots-display');
    slots.innerHTML = '';
    targetPuzzle.slots.forEach(part => {
      const box = document.createElement('span');
      box.className = 'result-slot';
      box.textContent = part;
      slots.appendChild(box);
    });
    document.getElementById('modal-result').classList.remove('hidden');
    document.getElementById('btn-show-result').classList.remove('hidden');
  }

  function buildShareText() {
    const score = didWinGame ? `${guessHistoryStatuses.length}/${MAX_ATTEMPTS}` : `X/${MAX_ATTEMPTS}`;
    const map = { correct: '🟩', present: '🟨', absent: '⬛' };
    const rows = guessHistoryStatuses.map(row => row.map(state => map[state] || '⬛').join('')).join('\n');
    const url = new URL('./', window.location.href).href;
    return `部件 wordle${gameProgress.sharePuzzleNumber()}\n${score}\n\n${rows}\n\n${url}`;
  }

  function handleShare() {
    const text = buildShareText();
    const label = document.getElementById('btn-share-label');
    const done = () => {
      if (label) {
        label.textContent = '已複製結果！';
        setTimeout(() => label.textContent = '分享結果', 2000);
      }
      showToast('已複製結果到剪貼簿');
    };
    gameProgress.copyText(text).then(done).catch(() => showToast('複製失敗，請稍後再試'));
  }

  function handleSubmit() {
    tryLockPortrait();
    if (!targetPuzzle || isGameOver || isSubmitting || modalBlockingGame()) return;
    if (currentSlots.length < NUM_SLOTS) {
      triggerShake();
      showToast('請先填滿 5 個部件！');
      return;
    }
    const key = currentSlots.join('');
    if (submittedSequences.has(key)) {
      triggerShake();
      showToast('已輸入過相同的部件順序');
      return;
    }
    const invalid = greedyAssemble(currentSlots).find(seg => !seg.valid);
    if (invalid) {
      showValidationErrors = true;
      renderCurrentRowAndPreview();
      triggerShake();
      showToast(`部件「${invalid.parts[0]}」無法單獨成字`, 2200);
      return;
    }

    isSubmitting = true;
    submittedSequences.add(key);
    showValidationErrors = false;
    const guess = [...currentSlots];
    const statuses = gameProgress.evaluateGuess(guess, targetPuzzle.slots);
    guessHistory.push(guess);
    guessHistoryStatuses.push([...statuses]);

    const priority = { correct: 3, present: 2, absent: 1 };
    guess.forEach((comp, i) => {
      if (!keyStates[comp] || priority[statuses[i]] > priority[keyStates[comp]]) keyStates[comp] = statuses[i];
    });

    const rowToFlip = currentRow;
    for (let i = 0; i < NUM_SLOTS; i++) {
      const tile = document.getElementById(`tile-${rowToFlip}-${i}`);
      setTimeout(() => {
        if (!tile) return;
        tile.classList.add('animate-flip');
        setTimeout(() => {
          tile.textContent = guess[i];
          tile.classList.add('board-tile-result');
          if (statuses[i] === 'correct') tile.classList.add('tile-correct');
          else if (statuses[i] === 'present') tile.classList.add('tile-present');
          else tile.classList.add('tile-absent');
          setTimeout(() => tile.classList.remove('animate-flip'), 400);
        }, 400);
      }, i * 420);
    }

    const isWin = statuses.every(state => state === 'correct');
    currentRow++;
    currentSlots = [];
    saveGameProgress();
    setTimeout(() => {
      isSubmitting = false;
      updateKeyboardColors();
      if (isWin || currentRow >= MAX_ATTEMPTS) {
        isGameOver = true;
        if (isWin) {
          for (let i = 0; i < NUM_SLOTS; i++) {
            const tile = document.getElementById(`tile-${rowToFlip}-${i}`);
            setTimeout(() => tile?.classList.add('animate-win-hop'), i * 120);
          }
          setTimeout(() => showResultModal(true), (NUM_SLOTS - 1) * 120 + 500);
        } else {
          showResultModal(false);
        }
      } else {
        renderCurrentRowAndPreview();
        ensureActiveRowVisible();
      }
      saveGameProgress();
    }, NUM_SLOTS * 420 + 450);
  }

  function ensureActiveRowVisible(instant = false) {
    const container = document.getElementById('grid-scroll-container');
    const row = document.getElementById(`row-${Math.min(currentRow, MAX_ATTEMPTS - 1)}`);
    if (!container || !row) return;
    const c = container.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    if (r.top < c.top + 8 || r.bottom > c.bottom - 8) {
      row.scrollIntoView({ behavior: instant ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }

  function initGame() {
    tryLockPortrait();
    ensureActiveRowVisible(true);

    document.getElementById('key-enter')?.addEventListener('click', handleSubmit);
    document.getElementById('btn-help')?.addEventListener('click', () => document.getElementById('modal-help').classList.remove('hidden'));

    document.querySelectorAll('.close-modal').forEach(btn => {
      btn.addEventListener('click', () => {
        const modal = btn.closest('.fixed');
        if (!modal) return;
        modal.classList.add('hidden');
        if (modal.id === 'modal-result' && isGameOver) clearCompositionPreview();
      });
    });
    document.querySelectorAll('.fixed[id^="modal-"]').forEach(modal => {
      modal.addEventListener('click', event => {
        if (event.target === modal) {
          modal.classList.add('hidden');
          if (modal.id === 'modal-result' && isGameOver) clearCompositionPreview();
        }
      });
    });

    document.getElementById('btn-show-result')?.addEventListener('click', () => {
      if (isGameOver) showResultModal(didWinGame);
    });
    document.getElementById('btn-share-result')?.addEventListener('click', handleShare);
    const menuButton = document.getElementById('btn-menu');
    const appMenu = document.getElementById('app-menu');
    if (new URLSearchParams(window.location.search).has('date')) {
      const wordleLink = document.createElement('a');
      wordleLink.href = 'index.html';
      wordleLink.className = 'app-menu-item app-menu-link';
      wordleLink.setAttribute('role', 'menuitem');
      wordleLink.innerHTML = '<svg class="game-link-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg><span>部件 wordle</span>';
      appMenu?.insertBefore(wordleLink, appMenu.firstElementChild);
    }
    const closeAppMenu = () => {
      appMenu?.classList.add('hidden');
      menuButton?.setAttribute('aria-expanded', 'false');
    };
    menuButton?.addEventListener('click', () => {
      const isOpen = !appMenu.classList.contains('hidden');
      appMenu.classList.toggle('hidden', isOpen);
      menuButton.setAttribute('aria-expanded', String(!isOpen));
    });
    document.getElementById('btn-theme')?.addEventListener('click', () => {
      gameTheme.toggle();
      closeAppMenu();
      menuButton?.focus();
    });
    document.addEventListener('click', event => {
      if (!event.target.closest('.app-menu-wrap')) closeAppMenu();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        const wasOpen = appMenu && !appMenu.classList.contains('hidden');
        closeAppMenu();
        if (wasOpen) menuButton?.focus();
      }
    });

    document.getElementById('btn-toggle-examples')?.addEventListener('click', () => {
      const content = document.getElementById('examples-content');
      const arrow = document.getElementById('examples-arrow');
      const hidden = content.classList.toggle('hidden');
      arrow.textContent = hidden ? '▸' : '▾';
      document.getElementById('btn-toggle-examples').setAttribute('aria-expanded', String(!hidden));
    });
    document.getElementById('btn-toggle-principles')?.addEventListener('click', () => {
      const content = document.getElementById('principles-content');
      const arrow = document.getElementById('principles-arrow');
      const hidden = content.classList.toggle('hidden');
      arrow.textContent = hidden ? '▸' : '▾';
      document.getElementById('btn-toggle-principles').setAttribute('aria-expanded', String(!hidden));
    });

    window.addEventListener('resize', () => {
      if (!isGameOver) ensureActiveRowVisible(true);
    });
    document.addEventListener('keydown', event => {
      if (event.target.closest('.app-menu-wrap')) return;
      if (event.key === 'Backspace') {
        event.preventDefault();
        handleBackspace();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        handleSubmit();
      }
    });
  }

  function showPuzzleStatus(message) {
    const status = document.getElementById('puzzle-status');
    status.textContent = message;
    status.hidden = false;
    document.getElementById('board').hidden = true;
    document.getElementById('keyboard-section').hidden = true;
  }

  async function startGame() {
    try {
      const requestedDate = new URLSearchParams(window.location.search).get('date');
      const data = requestedDate
        ? (await gameProgress.loadPuzzle(requestedDate))?.data
        : await gameProgress.loadGameData(document.getElementById('next-puzzle-time'));
      if (!data) {
        showPuzzleStatus('今天沒有安排題目');
        return;
      }
      if (!gameProgress.hasWordleAnswer(data)) {
        showPuzzleStatus('今天尚未設定部件 wordle 謎底，請從選單前往組字達人');
        return;
      }
      if (requestedDate) {
        const puzzleLabel = document.getElementById('next-puzzle-time');
        puzzleLabel.textContent = gameProgress.formatActivePuzzleLabel();
        puzzleLabel.hidden = false;
      }
      targetPuzzle = data.targetPuzzle;
      standaloneComponents = new Set(data.standaloneComponents);
      charCombos = data.charCombos;
      charCombos.forEach(item => {
        const key = item.parts.join('+');
        if (!seqLookup[key]) seqLookup[key] = [];
        if (!seqLookup[key].includes(item.char)) seqLookup[key].push(item.char);
      });
      renderKeyboard(data.keyboardRows);
      restoreGameProgress(data.keyboardRows);
    } catch (error) {
      console.error(error);
      showPuzzleStatus('無法載入今日題目，請重新整理再試一次');
    } finally {
      initGame();
      if (isGameOver) showResultModal(didWinGame);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startGame);
  else startGame();
})();
