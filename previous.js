(function () {
  'use strict';

  const status = document.getElementById('previous-status');
  const menuButton = document.getElementById('menu-button');
  const menu = document.getElementById('game-menu');
  const combinationPopover = document.getElementById('combination-popover');
  let openCard;
  const scoreLabels = { correct: '位置正確', present: '位置有誤', absent: '未出現在答案' };

  function setMenuOpen(open) {
    menu.hidden = !open;
    menuButton.setAttribute('aria-expanded', String(open));
  }

  menuButton.addEventListener('click', () => setMenuOpen(menu.hidden));
  document.getElementById('theme-button').addEventListener('click', () => {
    gameTheme.toggle();
    setMenuOpen(false);
    menuButton.focus();
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('.menu-wrap')) setMenuOpen(false);
    if (!event.target.closest('.previous-answers .collected-card, #combination-popover')) closeCombination();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    closeCombination();
    if (!menu.hidden) {
      setMenuOpen(false);
      menuButton.focus();
    }
  });

  document.querySelector('.previous-content').addEventListener('scroll', closeCombination);
  window.addEventListener('resize', closeCombination);

  function closeCombination() {
    openCard?.setAttribute('aria-expanded', 'false');
    openCard = null;
    combinationPopover.hidden = true;
  }

  function showCombination(card, solutions) {
    const alreadyOpen = openCard === card;
    closeCombination();
    if (alreadyOpen) return;

    combinationPopover.replaceChildren();
    for (const solution of solutions) {
      const line = document.createElement('span');
      line.textContent = solution;
      combinationPopover.append(line);
    }
    openCard = card;
    card.setAttribute('aria-expanded', 'true');
    combinationPopover.hidden = false;

    const { left, right, top, bottom } = card.getBoundingClientRect();
    const { width, height } = combinationPopover.getBoundingClientRect();
    const gap = 8;
    const maxLeft = document.documentElement.clientWidth - width - gap;
    const maxTop = window.innerHeight - height - gap;
    const beside = right + gap <= maxLeft ? right + gap : left - width - gap;
    const x = beside >= gap ? beside : Math.min(left, maxLeft);
    const y = beside >= gap || bottom + gap > maxTop ? top : bottom + gap;
    combinationPopover.style.left = `${Math.max(gap, x)}px`;
    combinationPopover.style.top = `${Math.max(gap, Math.min(y, maxTop))}px`;
  }

  function renderKeyboard(rows) {
    const keyboard = document.getElementById('previous-keyboard');
    for (const { comp, variant } of rows.flat()) {
      const key = document.createElement('span');
      key.className = 'kb-btn';
      const component = document.createElement('span');
      component.textContent = comp;
      key.append(component);
      const variants = gameProgress.formatVariants(variant);
      if (variants) {
        const label = document.createElement('span');
        label.className = 'kb-variant';
        label.textContent = `(${variants})`;
        key.append(label);
      }
      keyboard.append(key);
    }
    document.getElementById('keyboard-review').hidden = false;
  }

  function createWordleRow(parts, results) {
    const row = document.createElement('div');
    row.className = 'board-row';
    for (let index = 0; index < 5; index++) {
      const tile = document.createElement('span');
      const part = parts[index];
      tile.className = 'board-tile';
      tile.textContent = part || '';
      if (results) {
        tile.classList.add('board-tile-result', `tile-${results[index]}`);
        tile.setAttribute('aria-label', `${part}，${scoreLabels[results[index]]}`);
      } else if (part) {
        tile.classList.add('board-tile-filled', 'has-value');
      }
      row.append(tile);
    }
    return row;
  }

  function renderWordle(puzzle) {
    const { data } = puzzle;
    const saved = gameProgress.read(gameProgress.wordleKey, puzzle);
    const target = gameProgress.hasWordleAnswer(data) ? data.targetPuzzle : null;
    const guesses = (saved?.guesses || []).filter(parts => parts.length === 5);
    const board = document.getElementById('wordle-guesses');
    for (const guess of guesses) {
      board.append(createWordleRow(guess, target && gameProgress.evaluateGuess(guess, target.slots)));
    }
    document.getElementById('wordle-empty').hidden = guesses.length > 0;
    if (saved?.currentSlots?.length) {
      const draft = document.getElementById('wordle-draft');
      const label = document.createElement('p');
      label.textContent = '未送出的輸入';
      draft.append(label, createWordleRow(saved.currentSlots));
      draft.hidden = false;
    }

    const answer = document.getElementById('wordle-answer');
    answer.textContent = target ? '答案：' : '這一題未設定部件 wordle 謎底';
    if (target) {
      const word = document.createElement('strong');
      word.textContent = target.word;
      answer.append(word);
      const solution = document.getElementById('wordle-solution');
      solution.append(createWordleRow(target.slots, target.slots.map(() => 'correct')));
    }
    document.getElementById('wordle-review').hidden = false;
  }

  function appendAnswer(list, char, solutions, partCount, maxParts) {
    const row = document.createElement('li');
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'collected-card';
    card.setAttribute('aria-label', `${char}，顯示部件組成`);
    card.setAttribute('aria-controls', 'combination-popover');
    card.setAttribute('aria-expanded', 'false');
    card.style.setProperty('--card-opacity', String(0.7 * partCount / maxParts));
    const character = document.createElement('span');
    character.className = 'collected-char';
    character.textContent = char;
    card.append(character);
    card.addEventListener('click', () => showCombination(card, solutions));
    row.append(card);
    list.append(row);
  }

  function renderMasterStats(totals, collected, answerCount) {
    const sentCounts = new Map();
    for (const partCount of collected.values()) {
      sentCounts.set(partCount, (sentCounts.get(partCount) || 0) + 1);
    }

    const body = document.getElementById('previous-stats-rows');
    for (const [partCount, chars] of [...totals].sort(([left], [right]) => left - right)) {
      const row = document.createElement('tr');
      const category = document.createElement('th');
      category.scope = 'row';
      category.textContent = `${partCount} 個部件`;
      const count = document.createElement('td');
      count.textContent = `${sentCounts.get(partCount) || 0}/${chars.size} 個字`;
      row.append(category, count);
      body.append(row);
    }
    document.getElementById('previous-stats-total').textContent = `${collected.size}/${answerCount} 個字`;
  }

  function renderMaster(puzzle) {
    const saved = gameProgress.read(gameProgress.masterKey, puzzle);
    const collected = new Map((saved?.collectedWords || []).map(word => [word.char, word.partCount]));
    const score = [...collected.values()].reduce((sum, partCount) => sum + partCount, 0);
    document.getElementById('master-score').textContent = `收集 ${collected.size} 字，共 ${score} 分`;
    if (saved?.parts?.length) {
      const draft = document.getElementById('master-draft');
      draft.textContent = `未送出的輸入：${saved.parts.join(' + ')}`;
      draft.hidden = false;
    }

    const answers = new Map();
    const totals = new Map();
    let maxParts = 0;
    for (const { char, parts } of puzzle.data.charCombos) {
      maxParts = Math.max(maxParts, parts.length);
      if (!totals.has(parts.length)) totals.set(parts.length, new Set());
      totals.get(parts.length).add(char);
      if (!answers.has(char)) answers.set(char, { partCount: parts.length, solutions: new Set() });
      const entry = answers.get(char);
      entry.partCount = Math.min(entry.partCount, parts.length);
      entry.solutions.add(parts.join(' + '));
    }
    renderMasterStats(totals, collected, answers.size);
    const uncollectedList = document.getElementById('uncollected-answers');
    const collectedList = document.getElementById('collected-answers');
    for (const [char, { partCount, solutions }] of [...answers].sort((a, b) => a[1].partCount - b[1].partCount)) {
      const list = collected.has(char) ? collectedList : uncollectedList;
      appendAnswer(list, char, solutions, collected.get(char) ?? partCount, maxParts);
    }
    for (const list of [uncollectedList, collectedList]) {
      if (list.childElementCount) continue;
      const empty = document.createElement('li');
      empty.className = 'previous-empty';
      empty.textContent = '無';
      list.append(empty);
    }
    document.getElementById('master-review').hidden = false;
  }

  function clearReview() {
    document.getElementById('previous-keyboard').replaceChildren();
    document.getElementById('wordle-guesses').replaceChildren();
    document.getElementById('wordle-draft').replaceChildren();
    document.getElementById('wordle-solution').replaceChildren();
    document.getElementById('previous-stats-rows').replaceChildren();
    document.getElementById('uncollected-answers').replaceChildren();
    document.getElementById('collected-answers').replaceChildren();
    for (const id of ['keyboard-review', 'wordle-review', 'master-review', 'past-puzzle-review']) {
      document.getElementById(id).hidden = true;
    }
  }

  async function showPuzzle(puzzle) {
    clearReview();
    status.hidden = false;
    document.getElementById('past-puzzle-list-section').hidden = true;
    document.getElementById('past-puzzle-review').hidden = false;
    renderKeyboard(puzzle.data.keyboardRows);
    renderWordle(puzzle);
    renderMaster(puzzle);
    status.textContent = `${puzzle.date.replaceAll('-', '/')}${Number.isInteger(puzzle.puzzleNumber) ? ` · #${puzzle.puzzleNumber}` : ''}`;
    document.querySelector('.previous-content').scrollTo({ top: 0 });
  }

  gameProgress.getPastPuzzles()
    .then(async entries => {
      const list = document.getElementById('past-puzzle-list');
      if (!entries.length) {
        status.textContent = '目前沒有已排程的題目';
        return;
      }
      status.hidden = true;
      for (const entry of entries) {
        const row = document.createElement('article');
        row.className = 'past-puzzle-row';
        const dateLabel = document.createElement('strong');
        dateLabel.textContent = `${entry.date.replaceAll('-', '/')}${Number.isInteger(entry.puzzleNumber) ? ` · #${entry.puzzleNumber}` : ''}`;
        row.append(dateLabel);

        const actions = document.createElement('div');
        actions.className = 'past-puzzle-actions';
        const reviewButton = document.createElement('button');
        reviewButton.type = 'button';
        reviewButton.textContent = '看答案';
        reviewButton.addEventListener('click', async () => {
          const puzzle = await gameProgress.loadPuzzle(entry.date);
          if (puzzle) showPuzzle(puzzle);
        });
        actions.append(reviewButton);

        for (const [label, page] of [['玩部件 wordle', 'index.html'], ['玩組字達人', 'master.html']]) {
          const link = document.createElement('a');
          link.textContent = label;
          link.href = `${page}?date=${encodeURIComponent(entry.date)}`;
          actions.append(link);
        }
        row.append(actions);
        list.append(row);
      }
    })
    .catch(error => {
      console.error(error);
      status.textContent = '無法載入題目清單，請重新整理再試一次';
    });
})();
