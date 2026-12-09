(function () {
  'use strict';

  let maxParts = 0;
  const parts = [];
  const collectedWords = [];
  const characters = new Set();
  const submittedByPartCount = new Map();
  const hintedCharacters = new Set();
  const hintMilestones = new Set();
  const startingHintThreshold = 3;
  const hintThresholds = [10, 20, 30, 40, 50, 60, 70, 80, 90];
  const revealedHints = [];
  let score = 0;
  let maxScore = 0;
  let hintCount = 0;
  let comboAlternatives = new Map();
  let zhuyinByChar = new Map();
  let allByPartCount = new Map();
  let allCharacters = new Set();
  let cardsPerRow = 0;
  let toastTimer;

  const keyboard = document.getElementById('keyboard');
  const compositionText = document.getElementById('composition-text');
  const resultSlot = document.getElementById('result-slot');
  const collected = document.getElementById('collected-characters');
  const collectionArea = document.getElementById('collection-area');
  const emptyMessage = document.getElementById('empty-message');
  const completionDialog = document.getElementById('completion-dialog');
  const progressButton = document.getElementById('score-progress-button');
  const progressPopover = document.getElementById('next-progress-popover');

  function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    clearTimeout(toastTimer);
    toast.classList.remove('visible', 'toast-pop');
    void toast.offsetWidth;
    toast.classList.add('visible', 'toast-pop');
    toastTimer = setTimeout(() => toast.classList.remove('visible', 'toast-pop'), 1800);
  }

  function tryLockPortrait() {
    try {
      if (window.innerWidth < 600 && screen.orientation && typeof screen.orientation.lock === 'function') {
        screen.orientation.lock('portrait').catch(() => {});
      }
    } catch (_) {}
  }

  function getStatsRows() {
    return [...allByPartCount.entries()]
      .sort(([left], [right]) => left - right)
      .map(([partCount, allChars]) => {
        const sentCount = submittedByPartCount.get(partCount)?.size || 0;
        return [`${partCount} 個部件`, `${sentCount}/${allChars.size} 個字`];
      });
  }

  function saveProgress() {
    gameProgress.save(gameProgress.masterKey, {
      collectedWords: collectedWords.map(({ char, partCount }) => ({ char, partCount })),
      parts,
      hints: hintCount,
      hintMilestones: [...hintMilestones],
      hintedCharacters: [...hintedCharacters],
      revealedHints,
    });
  }

  function restoreProgress(validEntries, availableParts) {
    const saved = gameProgress.read(gameProgress.masterKey);
    if (!saved || typeof saved !== 'object') {
      updateHintCount();
      return;
    }

    if (Array.isArray(saved.collectedWords)) {
      saved.collectedWords.forEach(item => {
        const partCount = Number(item?.partCount);
        const char = item?.char;
        if (!Number.isInteger(partCount) || !validEntries.has(`${partCount}:${char}`) || characters.has(char)) return;
        const word = { char, partCount, points: partCount };
        collectedWords.push(word);
        characters.add(char);
        if (!submittedByPartCount.has(partCount)) submittedByPartCount.set(partCount, new Set());
        submittedByPartCount.get(partCount).add(char);
        score += partCount;
      });
    }
    if (Array.isArray(saved.parts)) {
      parts.push(...saved.parts.filter(part => availableParts.has(part)).slice(0, maxParts));
    }
    if (Array.isArray(saved.hintMilestones)) {
      const savedThresholds = new Set(saved.hintMilestones.map(Number));
      [startingHintThreshold, ...hintThresholds].forEach(threshold => {
        if (savedThresholds.has(threshold)) hintMilestones.add(threshold);
      });
      const legacyThresholds = [startingHintThreshold, ...hintThresholds, 100];
      hintCount = Number.isInteger(saved.hints)
        ? Math.max(0, saved.hints)
        : legacyThresholds.reduce((sum, threshold, index) => sum + (savedThresholds.has(threshold) ? index + 2 : 0), 0);
    }
    if (Array.isArray(saved.hintedCharacters)) {
      saved.hintedCharacters.forEach(char => {
        if (typeof char === 'string' && allCharacters.has(char)) hintedCharacters.add(char);
      });
    }
    if (Array.isArray(saved.revealedHints)) {
      saved.revealedHints.forEach(hint => {
        if (!hint || typeof hint.char !== 'string' || !allCharacters.has(hint.char)) return;
        const reading = zhuyinByChar.get(hint.char)?.primary
          || hint.reading
          || (Array.isArray(hint.readings) && hint.readings.find(value => typeof value === 'string' && value));
        if (typeof reading !== 'string' || !reading) return;
        const minimumPartCount = Number(hint.minimumPartCount) === 2 ? 2 : 3;
        const storedPartCount = Number(hint.partCount);
        const partCount = allByPartCount.get(storedPartCount)?.has(hint.char)
          ? storedPartCount
          : getHintPartCount(hint.char, minimumPartCount);
        const cost = hint.cost ?? (hint.minimumPartCount ? minimumPartCount - 1 : partCount);
        revealedHints.push({ char: hint.char, reading, partCount, cost });
        hintedCharacters.add(hint.char);
      });
    }
    awardReachedMilestoneHints();
    updateHintCount();
    if (collectedWords.length) emptyMessage.hidden = true;
    renderCollectedWords();
    renderComposition();
  }

  async function copyShareResult() {
    const milestone = document.querySelector('.score-milestone.is-current');
    const lines = [
      `組字達人${gameProgress.sharePuzzleNumber()}｜得分 ${score}`,
    ];
    if (milestone) {
      const { threshold } = milestone.dataset;
      const label = milestone.querySelector('.milestone-label').textContent.trim();
      lines.push(label ? `已達到「${label}」（${threshold}%）` : `已達到 ${threshold}%`);
    }
    lines.push(
      `已收集 ${characters.size} 個字 / 共 ${allCharacters.size} 個字`,
      `已提示 ${hintedCharacters.size} 個字`,
      ...getStatsRows().map(([label, count]) => `${label}：${count}`),
      '',
      new URL('./master.html', window.location.href).href,
    );
    try {
      await gameProgress.copyText(lines.join('\n'));
      showToast('已複製結果到剪貼簿');
    } catch (_) {
      showToast('複製失敗，請稍後再試');
    }
  }

  function downloadPngUrl(url, filename) {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function saveAchievementImage(canvas) {
    const filename = '組字達人成就.png';
    const url = canvas.toDataURL('image/png');
    if (window.matchMedia('(pointer: coarse)').matches && navigator.share && navigator.canShare) {
      const bytes = Uint8Array.from(atob(url.split(',')[1]), character => character.charCodeAt(0));
      const files = [new File([bytes], filename, { type: 'image/png' })];
      if (navigator.canShare({ files })) {
        try {
          await navigator.share({ files });
          return;
        } catch (error) {
          if (error.name === 'AbortError') return;
        }
      }
    }
    downloadPngUrl(url, filename);
  }

  async function downloadAchievement() {
    const status = document.getElementById('completion-share-status');
    status.hidden = true;
    const date = new Intl.DateTimeFormat('zh-TW').format(new Date());
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const bounds = completionDialog.getBoundingClientRect();
      const panel = getComputedStyle(completionDialog);
      const border = parseFloat(panel.borderTopWidth);
      const dateHeight = 24;
      const height = Math.max(bounds.height, completionDialog.scrollHeight + 2 * border) + dateHeight;
      canvas.width = Math.ceil(bounds.width * 2);
      canvas.height = Math.ceil(height * 2);
      ctx.scale(2, 2);

      ctx.beginPath();
      ctx.roundRect(border / 2, border / 2, bounds.width - border, height - border, parseFloat(panel.borderRadius));
      ctx.fillStyle = panel.backgroundColor;
      ctx.fill();
      ctx.strokeStyle = panel.borderTopColor;
      ctx.lineWidth = border;
      ctx.stroke();

      ctx.fillStyle = panel.color;
      ctx.font = `400 13px ${panel.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(date, bounds.width / 2, 22);
      ctx.textAlign = 'left';

      const offsetY = completionDialog.scrollTop - bounds.top + dateHeight;
      const button = document.getElementById('completion-share-button');
      const buttonRect = button.getBoundingClientRect();
      const buttonStyle = getComputedStyle(button);
      ctx.beginPath();
      ctx.roundRect(buttonRect.left - bounds.left, buttonRect.top + offsetY,
        buttonRect.width, buttonRect.height, parseFloat(buttonStyle.borderRadius));
      ctx.fillStyle = buttonStyle.backgroundColor;
      ctx.fill();

      const bulb = completionDialog.querySelector('.completion-hint-count svg');
      const bulbRect = bulb.getBoundingClientRect();
      const bulbStyle = getComputedStyle(bulb);
      ctx.save();
      ctx.translate(bulbRect.left - bounds.left, bulbRect.top + offsetY);
      ctx.scale(bulbRect.width / 24, bulbRect.height / 24);
      ctx.strokeStyle = bulbStyle.stroke;
      ctx.lineWidth = parseFloat(bulbStyle.strokeWidth);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(new Path2D(bulb.querySelector('path').getAttribute('d')));
      ctx.restore();

      ctx.textBaseline = 'middle';
      for (const element of completionDialog.querySelectorAll('h2 > *, #completion-summary, th, td, .completion-hint-count span:not(.hint-balance), #completion-share-button')) {
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        const lineWidth = parseFloat(style.borderBottomWidth);
        if (lineWidth) {
          ctx.fillStyle = style.borderBottomColor;
          ctx.fillRect(box.left - bounds.left, box.bottom + offsetY - lineWidth, box.width, lineWidth);
        }

        // Use the rendered text positions so wrapping and alignment match the dialog.
        const node = element.firstChild;
        const range = document.createRange();
        const lines = new Map();
        let start = 0;
        for (const character of node.textContent) {
          range.setStart(node, start);
          start += character.length;
          range.setEnd(node, start);
          const rect = range.getBoundingClientRect();
          if (!lines.has(rect.top)) lines.set(rect.top, { rect, text: '' });
          lines.get(rect.top).text += character;
        }
        ctx.fillStyle = style.color;
        ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        for (const { rect, text } of lines.values()) {
          ctx.fillText(text, rect.left - bounds.left, rect.top + rect.height / 2 + offsetY);
        }
      }
      await saveAchievementImage(canvas);
    } catch (error) {
      console.error(error);
      status.textContent = '圖片產生失敗，請稍後再試';
      status.hidden = false;
    }
  }

  function renderComposition() {
    compositionText.replaceChildren();
    resultSlot.textContent = '';
    if (!parts.length) {
      const placeholder = document.createElement('span');
      placeholder.className = 'preview-placeholder';
      placeholder.textContent = '選擇部件組字';
      compositionText.appendChild(placeholder);
      return;
    }
    const chars = comboAlternatives.get(parts.join('+'));
    parts.forEach((part, index) => {
      if (index) compositionText.appendChild(createCompositionToken('+', 'composition-operator'));
      compositionText.appendChild(createCompositionToken(part, 'composition-token'));
    });
    if (chars?.length) {
      resultSlot.textContent = `= ${chars.join('/')}`;
    }
  }

  function createCompositionToken(text, className) {
    const token = document.createElement('span');
    token.className = className;
    token.textContent = text;
    return token;
  }

  function isComplete() {
    return allCharacters.size > 0 && characters.size === allCharacters.size;
  }

  function updateInputAvailability() {
    const disabled = isComplete();
    keyboard.querySelectorAll('button').forEach(button => {
      button.disabled = disabled;
    });
    document.getElementById('submit-button').disabled = disabled;
    if (disabled) {
      const statsButton = document.getElementById('stats-button');
      statsButton.setAttribute('aria-controls', 'completion-dialog');
      statsButton.setAttribute('aria-haspopup', 'dialog');
    }
  }

  function openCompletionDialog() {
    if (completionDialog.open) return;
    document.getElementById('completion-summary').textContent = `你收集了全部 ${characters.size} 字，共 ${score} 分`;
    const spent = revealedHints.reduce((sum, hint) => sum + (hint.cost ?? hint.partCount), 0);
    document.getElementById('completion-hint-points').textContent = `×${spent}`;
    document.getElementById('completion-hint-count').textContent = `共 ${hintedCharacters.size} 個字`;
    completionDialog.showModal();
  }

  function addPart(part) {
    if (isComplete()) return;
    tryLockPortrait();
    if (parts.length >= maxParts) {
      showToast(`最多輸入 ${maxParts} 個部件`);
      return;
    }
    parts.push(part);
    renderComposition();
    saveProgress();
  }

  function removePart() {
    if (isComplete() || !parts.length) return;
    parts.pop();
    renderComposition();
    saveProgress();
  }

  function submitComposition() {
    if (!maxParts || isComplete()) return;
    tryLockPortrait();
    if (parts.length < 2) {
      showToast('至少使用兩個部件才能組字');
      return;
    }
    const matches = comboAlternatives.get(parts.join('+')) || [];
    if (!matches.length) {
      showToast('這些部件無法組成單一漢字');
      return;
    }
    const newCharacters = matches.filter(char => !characters.has(char));
    if (!newCharacters.length) {
      showToast(`「${matches.join('、')}」之前已經輸入過`);
      parts.length = 0;
      renderComposition();
      saveProgress();
      return;
    }

    const pointsEarned = parts.length;
    if (!submittedByPartCount.has(parts.length)) submittedByPartCount.set(parts.length, new Set());
    const submittedWords = newCharacters.map(char => ({ char, partCount: parts.length, points: pointsEarned }));
    submittedWords.forEach(word => {
      characters.add(word.char);
      submittedByPartCount.get(parts.length).add(word.char);
      collectedWords.push(word);
    });
    score += pointsEarned * submittedWords.length;
    renderCollectedWords(new Set(submittedWords));
    collectionArea.scrollTop = 0;
    emptyMessage.hidden = true;

    updateScoreDisplay();
    awardReachedMilestoneHints(true);
    renderStats();
    parts.length = 0;
    renderComposition();
    saveProgress();
    if (isComplete()) {
      updateInputAvailability();
      setTimeout(openCompletionDialog, 1000);
    }
  }

  function renderCollectedWords(scorePopupWords = new Set()) {
    if (!cardsPerRow) return;
    collected.replaceChildren();
    const rows = [];
    for (let index = 0; index < collectedWords.length; index += cardsPerRow) {
      rows.push(collectedWords.slice(index, index + cardsPerRow));
    }
    rows.reverse().forEach(rowWords => {
      const row = document.createElement('div');
      row.className = 'collection-row';
      row.style.setProperty('--cards-per-row', String(cardsPerRow));
      rowWords.forEach(word => {
        const card = document.createElement('div');
        card.className = 'collected-card';
        card.style.setProperty('--card-opacity', String(0.7 * word.partCount / maxParts));
        card.setAttribute('aria-label', `${word.char}，${word.points} 分`);

        const character = document.createElement('span');
        character.className = 'collected-char';
        character.textContent = word.char;
        card.appendChild(character);

        if (scorePopupWords.has(word)) {
          const popup = document.createElement('span');
          popup.className = 'score-popup';
          popup.setAttribute('aria-hidden', 'true');
          popup.textContent = `+${word.points}`;
          card.appendChild(popup);
          setTimeout(() => popup.remove(), 1200);
        }
        row.appendChild(card);
      });
      collected.appendChild(row);
    });
  }

  function updateCardsPerRow() {
    const style = getComputedStyle(collectionArea);
    const availableWidth = collectionArea.clientWidth
      - parseFloat(style.paddingLeft)
      - parseFloat(style.paddingRight);
    if (!availableWidth) return;

    const cardSize = Math.min(68, Math.max(48, window.innerWidth * 0.12));
    const cardGap = Math.min(12, Math.max(6, window.innerWidth * 0.015));
    const nextCardsPerRow = Math.max(1, Math.floor((availableWidth + cardGap) / (cardSize + cardGap)));
    if (nextCardsPerRow === cardsPerRow) return;
    cardsPerRow = nextCardsPerRow;
    renderCollectedWords();
  }

  function updateScoreDisplay() {
    const percentage = maxScore ? Math.min(100, (score / maxScore) * 100) : 0;
    document.getElementById('score-value').textContent = String(score);
    const track = document.querySelector('.score-track');
    track.setAttribute('aria-valuenow', String(Math.floor(percentage)));
    progressButton.setAttribute(
      'aria-label', `得分 ${score}，進度 ${Math.floor(percentage)}%，查看下一個進度`
    );
    const milestones = [...document.querySelectorAll('.score-milestone')];
    let currentMilestone = null;
    milestones.forEach(milestone => {
      const reached = maxScore > 0 && score * 100 >= maxScore * Number(milestone.dataset.threshold);
      milestone.classList.toggle('is-reached', reached);
      milestone.classList.remove('is-current');
      if (reached) currentMilestone = milestone;
    });
    currentMilestone?.classList.add('is-current');

    // Keep the fill endpoint at the milestone center; its rounded cap meets the marker's left edge.
    document.getElementById('score-fill').style.width = `${percentage}%`;
  }

  function setProgressPopover(open) {
    progressPopover.hidden = !open;
    progressButton.setAttribute('aria-expanded', String(open));
  }

  function showNextMilestone() {
    progressPopover.classList.remove('has-pointer');
    progressPopover.style.removeProperty('--popover-left');
    progressPopover.style.removeProperty('--popover-top');
    if (!maxScore) {
      progressPopover.textContent = '目前沒有可計算進度的題目';
      return;
    }
    const next = [...document.querySelectorAll('.score-milestone')].find(
      milestone => score * 100 < maxScore * Number(milestone.dataset.threshold)
    );
    if (!next) {
      progressPopover.textContent = '已達成所有進度';
      return;
    }
    const threshold = Number(next.dataset.threshold);
    const remaining = Math.ceil(maxScore * threshold / 100) - score;
    const label = next.querySelector('.milestone-label').textContent.trim();
    const target = label ? `「${label}（${threshold}%）」` : `${threshold}%`;
    progressPopover.textContent = `距離${target}還剩 ${remaining} 分`;

    const bar = progressButton.getBoundingClientRect();
    const marker = next.getBoundingClientRect();
    const markerCenter = marker.left + marker.width / 2 - bar.left;
    const width = progressPopover.offsetWidth;
    const left = Math.max(0, Math.min(markerCenter - width / 2, bar.width - width));
    progressPopover.style.setProperty('--popover-left', `${left}px`);
    progressPopover.style.setProperty('--popover-top', `${marker.bottom - bar.top + 8}px`);
    progressPopover.style.setProperty('--pointer-left', `${markerCenter - left}px`);
    progressPopover.classList.add('has-pointer');
  }

  function updateHintCount() {
    document.getElementById('hint-count').textContent = String(hintCount);
    document.getElementById('hint-button').setAttribute('aria-label', `注音提示，剩餘 ${hintCount} 點`);
    document.getElementById('hint-modal-count').textContent = String(hintCount);
  }

  function awardReachedMilestoneHints(notify = false) {
    if (!maxScore) return;
    const budget = Math.floor(maxScore * 3 / 10);
    const milestones = hintThresholds.length;
    const cumulative = step => Math.floor(budget * step * (step + 1) / (milestones * (milestones + 1)));
    let earned = 0;
    const reached = [];
    if (score * 100 >= maxScore * startingHintThreshold && !hintMilestones.has(startingHintThreshold)) {
      hintMilestones.add(startingHintThreshold);
      reached.push(startingHintThreshold);
      earned += 2;
    }
    hintThresholds.forEach((threshold, index) => {
      if (score * 100 < maxScore * threshold || hintMilestones.has(threshold)) return;
      hintMilestones.add(threshold);
      reached.push(threshold);
      earned += Math.max(2, cumulative(index + 1) - cumulative(index));
    });
    if (!earned) return;

    hintCount += earned;
    updateHintCount();
    if (notify) {
      const names = reached.map(threshold => {
        const milestone = document.querySelector(`.score-milestone[data-threshold="${threshold}"] .milestone-label`);
        return milestone?.textContent.trim() || `${threshold}%`;
      });
      showToast(`${names.join('、')}！獲得 ${earned} 個提示點數`);
    }
  }

  function setupHintOptions() {
    const options = document.getElementById('hint-options');
    const bulbIcon = document.querySelector('.hint-balance svg');
    const partCounts = [...allByPartCount.keys()].sort((left, right) => left - right);
    partCounts.forEach(partCount => {
      const row = document.createElement('div');
      row.className = 'hint-option';
      const label = document.createElement('span');
      label.textContent = `提示 ${partCount} 個部件的字`;

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'hint-option-button';
      button.dataset.partCount = String(partCount);
      button.setAttribute('aria-label', `${label.textContent}，消耗 ${partCount} 點`);
      button.append(bulbIcon.cloneNode(true), `×${partCount}`);
      button.disabled = true;
      button.addEventListener('click', () => giveZhuyinHint(partCount));
      row.append(label, button);
      options.appendChild(row);
    });
  }

  function renderHintModal() {
    const list = document.getElementById('hint-results');
    list.replaceChildren();
    revealedHints.forEach((hint, index) => {
      const row = document.createElement('li');
      row.className = 'hint-result';
      const label = document.createElement('span');
      label.className = 'hint-result-label';
      const partCountLabel = `${hint.partCount} 個部件`;
      label.textContent = `提示 ${index + 1}（${partCountLabel}）`;
      const readings = document.createElement('strong');
      readings.className = 'hint-result-readings';
      readings.textContent = hint.reading;
      row.append(label, readings);
      list.appendChild(row);
    });
    list.scrollTop = list.scrollHeight;

    document.querySelectorAll('#hint-options button').forEach(button => {
      const partCount = Number(button.dataset.partCount);
      button.disabled = hintCount < partCount || getUnhintedHintTargets(partCount).length === 0;
    });
  }

  function openHintModal() {
    if (!document.getElementById('hint-modal').hidden) {
      closeHintModal();
      return;
    }
    renderHintModal();
    document.getElementById('hint-modal').hidden = false;
    document.getElementById('hint-button').setAttribute('aria-expanded', 'true');
    positionHintModal();
    document.getElementById('hint-close-button').focus({ preventScroll: true });
  }

  function positionHintModal() {
    const buttonRect = document.getElementById('hint-button').getBoundingClientRect();
    const dialog = document.querySelector('.hint-dialog');
    const dialogWidth = dialog.getBoundingClientRect().width;
    const left = Math.max(8, Math.min(
      buttonRect.right - dialogWidth,
      window.innerWidth - dialogWidth - 8
    ));
    dialog.style.left = `${left}px`;
    dialog.style.top = `${buttonRect.bottom + 4}px`;
  }

  function closeHintModal() {
    document.getElementById('hint-modal').hidden = true;
    document.getElementById('hint-button').setAttribute('aria-expanded', 'false');
    document.getElementById('hint-button').focus({ preventScroll: true });
  }

  function getUnhintedHintTargets(partCount) {
    return [...(allByPartCount.get(partCount) || [])].filter(char =>
      !characters.has(char) && !hintedCharacters.has(char) && zhuyinByChar.get(char)?.primary
    );
  }

  function getHintPartCount(char, minimumPartCount) {
    for (let partCount = minimumPartCount; partCount <= maxParts; partCount++) {
      if (allByPartCount.get(partCount)?.has(char)) return partCount;
    }
    return minimumPartCount;
  }

  function giveZhuyinHint(partCount) {
    if (hintCount < partCount) return;
    const candidates = getUnhintedHintTargets(partCount);
    if (!candidates.length) return;

    const char = candidates[Math.floor(Math.random() * candidates.length)];
    const reading = zhuyinByChar.get(char).primary;
    hintedCharacters.add(char);
    revealedHints.push({
      char,
      reading,
      partCount,
    });
    hintCount -= partCount;
    updateHintCount();
    saveProgress();
    renderHintModal();
    positionHintModal();
  }

  function renderStats() {
    const rows = getStatsRows();
    const total = `${characters.size}/${allCharacters.size} 個字`;
    for (const [bodyId, totalId] of [
      ['stats-rows', 'stats-grand-total'],
      ['completion-stats-rows', 'completion-stats-total'],
    ]) {
      const body = document.getElementById(bodyId);
      body.replaceChildren();
      for (const [label, value] of rows) {
        const row = document.createElement('tr');
        const category = document.createElement('th');
        category.scope = 'row';
        category.textContent = label;
        const count = document.createElement('td');
        count.textContent = value;
        row.append(category, count);
        body.appendChild(row);
      }
      document.getElementById(totalId).textContent = total;
    }
    if (!progressPopover.hidden) showNextMilestone();
  }

  function renderKeyboard(rows) {
    rows.forEach(row => row.forEach(item => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'kb-btn';
      const variants = gameProgress.formatVariants(item.variant);
      button.setAttribute('aria-label', variants ? `${item.comp}，變形 ${variants}` : item.comp);
      const main = document.createElement('span');
      main.textContent = item.comp;
      button.appendChild(main);
      if (variants) {
        const variant = document.createElement('span');
        variant.className = 'kb-variant';
        variant.textContent = `(${variants})`;
        button.appendChild(variant);
      }
      button.addEventListener('click', () => addPart(item.comp));
      keyboard.appendChild(button);
    }));

    const backspace = document.createElement('button');
    backspace.id = 'backspace-button';
    backspace.type = 'button';
    backspace.className = 'backspace-key';
    backspace.setAttribute('aria-label', '倒退');
    backspace.title = '倒退 (Backspace)';
    backspace.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-6-6 6-6zM12 10l4 4m0-4-4 4"/></svg>';
    backspace.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      backspace.focus({ preventScroll: true });
      removePart();
    });
    backspace.addEventListener('click', event => {
      if (event.detail === 0) removePart();
    });
    keyboard.appendChild(backspace);
  }

  function setupMenu() {
    const button = document.getElementById('menu-button');
    const menu = document.getElementById('game-menu');
    if (new URLSearchParams(window.location.search).has('date')) {
      const masterLink = document.createElement('a');
      masterLink.href = 'master.html';
      masterLink.innerHTML = '<svg class="game-link-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h8v8H4zM4 12h8v8H4zM12 12h8v8h-8z"/><rect x="14" y="3" width="6" height="6" rx=".7" transform="rotate(28 17 6)"/></svg><span>組字達人</span>';
      menu.insertBefore(masterLink, menu.firstElementChild);
    }
    const close = () => {
      menu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    };
    button.addEventListener('click', () => {
      menu.hidden = !menu.hidden;
      button.setAttribute('aria-expanded', String(!menu.hidden));
    });
    progressButton.addEventListener('click', () => {
      const opening = progressPopover.hidden;
      setProgressPopover(opening);
      if (opening) showNextMilestone();
    });
    document.getElementById('hint-button').addEventListener('click', openHintModal);
    document.getElementById('hint-close-button').addEventListener('click', closeHintModal);
    const rulesButton = document.getElementById('rules-button');
    const rulesPopover = document.getElementById('rules-popover');
    rulesButton.addEventListener('click', () => {
      rulesPopover.hidden = !rulesPopover.hidden;
      rulesButton.setAttribute('aria-expanded', String(!rulesPopover.hidden));
    });
    document.getElementById('rules-close-button').addEventListener('click', () => {
      rulesPopover.hidden = true;
      rulesButton.setAttribute('aria-expanded', 'false');
      rulesButton.focus({ preventScroll: true });
    });
    document.getElementById('theme-button').addEventListener('click', () => {
      gameTheme.toggle();
      close();
    });
    const statsButton = document.getElementById('stats-button');
    const statsPopover = document.getElementById('stats-popover');
    const closeStats = () => {
      statsPopover.hidden = true;
      statsButton.setAttribute('aria-expanded', 'false');
    };
    statsButton.addEventListener('click', () => {
      if (isComplete()) {
        closeStats();
        openCompletionDialog();
        return;
      }
      statsPopover.hidden = !statsPopover.hidden;
      statsButton.setAttribute('aria-expanded', String(!statsPopover.hidden));
    });
    document.getElementById('share-results-button').addEventListener('click', copyShareResult);
    document.getElementById('completion-share-button').addEventListener('click', downloadAchievement);
    completionDialog.addEventListener('click', event => {
      if (event.target !== completionDialog) return;
      const bounds = completionDialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) completionDialog.close();
    });
    document.addEventListener('click', event => {
      if (!event.target.closest('.menu-wrap')) close();
      if (!event.target.closest('.stats-wrap')) closeStats();
      if (!event.target.closest('.scorebar')) setProgressPopover(false);
      if (!event.target.closest('.rules-button') && !event.target.closest('.rules-dialog')) {
        rulesPopover.hidden = true;
        rulesButton.setAttribute('aria-expanded', 'false');
      }
      if (event.target === rulesPopover) {
        rulesButton.focus({ preventScroll: true });
      }
      if (!document.getElementById('hint-modal').hidden
        && !event.target.closest('.hint-wrap')
        && !event.target.closest('.hint-dialog')) closeHintModal();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !completionDialog.open) {
        setProgressPopover(false);
        close();
        closeStats();
        rulesPopover.hidden = true;
        rulesButton.setAttribute('aria-expanded', 'false');
        rulesButton.focus({ preventScroll: true });
        if (!document.getElementById('hint-modal').hidden) closeHintModal();
      }
    });
  }

  document.getElementById('submit-button').addEventListener('click', submitComposition);
  document.addEventListener('keydown', event => {
    if (isComplete() || completionDialog.open || event.target.closest('.menu-wrap, .stats-wrap, #score-progress-button')) return;
    if (!document.getElementById('hint-modal').hidden) return;
    if (event.key === 'Backspace') {
      event.preventDefault();
      removePart();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      submitComposition();
    }
  });
  setupMenu();

  if ('ResizeObserver' in window) {
    new ResizeObserver(updateCardsPerRow).observe(collectionArea);
  } else {
    window.addEventListener('resize', updateCardsPerRow);
  }
  window.addEventListener('resize', () => {
    if (!document.getElementById('hint-modal').hidden) positionHintModal();
    if (!progressPopover.hidden) showNextMilestone();
  });
  requestAnimationFrame(updateCardsPerRow);
  tryLockPortrait();

  const requestedDate = new URLSearchParams(window.location.search).get('date');
  const puzzlePromise = requestedDate
    ? gameProgress.loadPuzzle(requestedDate).then(puzzle => puzzle?.data)
    : gameProgress.loadGameData(document.getElementById('next-puzzle-time'));

  function collectZhuyin(combos) {
    const byChar = new Map();
    for (const { char, zhuyin } of combos) {
      if (!byChar.has(char)) byChar.set(char, { primary: '', readings: new Set() });
      const entry = byChar.get(char);
      const primary = zhuyin?.primary;
      if (typeof primary === 'string' && primary) {
        if (entry.primary && entry.primary !== primary) {
          throw new Error(`「${char}」有不一致的主要讀音`);
        }
        entry.primary = primary;
        entry.readings.add(primary);
      }
      const readings = Array.isArray(zhuyin) ? zhuyin : zhuyin?.secondary;
      if (!Array.isArray(readings)) continue;
      for (const reading of readings) {
        if (typeof reading === 'string' && reading) entry.readings.add(reading);
      }
    }

    return new Map([...byChar].map(([char, { primary, readings }]) => {
      const selected = primary || readings.values().next().value;
      readings.delete(selected);
      return [char, { primary: selected, secondary: [...readings] }];
    }));
  }

  puzzlePromise
    .then(data => {
      if (!data) {
        emptyMessage.textContent = '今天沒有安排題目';
        return;
      }
      if (requestedDate) {
        const puzzleLabel = document.getElementById('next-puzzle-time');
        puzzleLabel.textContent = gameProgress.formatActivePuzzleLabel();
        puzzleLabel.hidden = false;
      }
      comboAlternatives = new Map();
      zhuyinByChar = collectZhuyin(data.charCombos);
      const validEntries = new Set();
      data.charCombos.forEach(item => {
        const key = item.parts.join('+');
        if (!comboAlternatives.has(key)) comboAlternatives.set(key, []);
        if (!comboAlternatives.get(key).includes(item.char)) comboAlternatives.get(key).push(item.char);
        if (!allByPartCount.has(item.parts.length)) allByPartCount.set(item.parts.length, new Set());
        allByPartCount.get(item.parts.length).add(item.char);
        allCharacters.add(item.char);
        validEntries.add(`${item.parts.length}:${item.char}`);
        maxParts = Math.max(maxParts, item.parts.length);
      });
      maxScore = [...allByPartCount.entries()].reduce((sum, [partCount, chars]) => sum + partCount * chars.size, 0);
      const availableParts = new Set(data.keyboardRows.flat().map(item => item.comp));
      updateCardsPerRow();
      renderKeyboard(data.keyboardRows);
      setupHintOptions();
      restoreProgress(validEntries, availableParts);
      updateInputAvailability();
      updateScoreDisplay();
      renderStats();
      if (!document.getElementById('hint-modal').hidden) renderHintModal();
    })
    .catch(error => {
      console.error(error);
      emptyMessage.textContent = '無法載入今日題目，請重新整理再試一次';
    });
})();
