// main.html: recommends an outfit from the closet for the weather that
// weather.js reports. The AI (recommend.js) picks the first outfit; if it
// fails or is too slow, the rules (rules.js) pick it instead.
// User-entered text only ever goes in via textContent.
(function () {
  const { COLORS, THICKNESSES, labelOf } = window.ClothesOptions;
  const { plan, combination, missingAdvice } = window.OutfitRules;

  const section = document.getElementById('outfit');
  const statusText = document.getElementById('outfit-status');
  const noticeText = document.getElementById('outfit-notice');
  const summary = document.getElementById('outfit-summary');
  const modeBadge = document.getElementById('outfit-mode');
  const reasonText = document.getElementById('outfit-reason');
  const notesList = document.getElementById('outfit-notes');
  const grid = document.getElementById('outfit-grid');
  const actions = document.getElementById('outfit-actions');
  const nextButton = document.getElementById('outfit-next');
  const countText = document.getElementById('outfit-count');
  const wearButton = document.getElementById('outfit-wear');
  const wearStatus = document.getElementById('outfit-wear-status');
  const missingBox = document.getElementById('outfit-missing');
  const missingTitle = document.getElementById('outfit-missing-title');
  const missingAdviceText = document.getElementById('outfit-missing-advice');
  const emptyBox = document.getElementById('outfit-empty');
  const emptyAdvice = document.getElementById('outfit-empty-advice');
  const cardTemplate = document.getElementById('outfit-card-template');

  const PLACEHOLDER = { missing: '+', 'not-needed': '–' };
  const MODE_LABEL = { ai: 'AI 추천', basic: '기본 추천' };

  let weather = null;
  let weatherError = null;
  let clothes = null;
  let closetError = false;
  // Ids worn in the last 3 days; both recommenders avoid them when they can.
  let recentIds = new Set();
  // The cards on screen right now, so "오늘 이 코디 입음" knows what to save.
  let currentCards = [];

  let planned = null;
  let currentIndex = 0;
  // Combinations already shown, so "다른 코디 보기" doesn't repeat one until
  // every combination has had a turn.
  let seen = new Set();
  // Every render starts a new AI request. An answer to an older one (say the
  // weather changed while the AI was still thinking) is ignored.
  let requestNumber = 0;

  function showOnly(...visible) {
    for (const element of [summary, grid, actions, missingBox, emptyBox]) {
      element.hidden = !visible.includes(element);
    }
  }

  function setStatus(message) {
    statusText.textContent = message;
  }

  /** Shows or hides the "AI is choosing" line with its spinner. */
  function setLoading(isLoading) {
    statusText.classList.toggle('outfit__status--loading', isLoading);
    if (isLoading) {
      section.setAttribute('aria-busy', 'true');
      setStatus('AI가 오늘의 코디를 고르는 중이에요…');
    } else {
      section.removeAttribute('aria-busy');
      setStatus('');
    }
  }

  /** A small note under the title, e.g. when the AI failed. '' hides it. */
  function setNotice(message) {
    noticeText.textContent = message;
    noticeText.hidden = message === '';
  }

  function setMode(mode) {
    modeBadge.textContent = MODE_LABEL[mode];
    modeBadge.className = `outfit__mode outfit__mode--${mode}`;
  }

  function createCard(card) {
    const element = cardTemplate.content.firstElementChild.cloneNode(true);
    const field = (name) => element.querySelector(`[data-field="${name}"]`);
    const { item } = card;

    element.classList.add(`outfit-card--${card.state}`);
    field('slot').textContent = card.label;
    field('reason').textContent = card.reason;

    if (item) {
      field('photo').src = item.photo;
      field('photo').alt = item.name;
      field('placeholder').hidden = true;
      field('name').textContent = item.name;
      const meta = document.createElement('span');
      meta.className = 'outfit-card__meta';
      meta.textContent = `${labelOf(COLORS, item.color)} · ${labelOf(THICKNESSES, item.thickness)}`;
      field('name').after(meta);
    } else {
      field('photo').remove();
      field('placeholder').textContent = PLACEHOLDER[card.state];
      field('name').textContent = card.state === 'missing' ? `${card.label} 없음` : '필요 없어요';
    }
    return element;
  }

  /** Puts `cards` on screen and remembers them for the wear button. */
  function showCards(cards) {
    currentCards = cards;
    grid.replaceChildren(...cards.map(createCard));
    wearButton.disabled = !cards.some((card) => card.item);
    wearStatus.textContent = '';
  }

  /** Saves the outfit on screen as today's history entry (one per day). */
  async function saveTodaysOutfit() {
    const itemIds = currentCards.filter((card) => card.item).map((card) => card.item.id);
    if (itemIds.length === 0) return;

    wearButton.disabled = true;
    try {
      const replaced = await window.HistoryDB.save({
        date: window.HistoryDB.localDateKey(),
        itemIds,
        weather: { temp: Math.round(weather.temp), description: weather.description },
        savedAt: Date.now(),
      });
      wearStatus.textContent = replaced
        ? '오늘 기록을 이 코디로 바꿨어요. 기록 페이지에서 볼 수 있어요.'
        : '오늘 입은 코디로 기록했어요. 기록 페이지에서 볼 수 있어요.';
    } catch {
      wearStatus.textContent = '기록하지 못했어요. 다시 시도해 주세요.';
    } finally {
      wearButton.disabled = false;
    }
  }

  function pickNewIndex() {
    const { total } = planned;
    // Once every combination has been shown, start a new round, but never show
    // the one that's on screen right now twice in a row.
    if (seen.size >= total) seen = new Set();
    const available = (index) => !seen.has(index) && (index !== currentIndex || total === 1);

    // Random tries find an unseen one quickly unless nearly all have been seen.
    for (let attempt = 0; attempt < 30; attempt++) {
      const index = Math.floor(Math.random() * total);
      if (available(index)) return index;
    }
    const start = Math.floor(Math.random() * total);
    for (let step = 0; step < total; step++) {
      const index = (start + step) % total;
      if (available(index)) return index;
    }
    return currentIndex;
  }

  /** Shows rule-based combination number `index` (기본 추천). */
  function showCombination(index) {
    currentIndex = index;
    seen.add(index);
    setMode('basic');
    reasonText.textContent = planned.summary;
    showCards(combination(planned, index));

    const canChange = planned.total > 1;
    nextButton.disabled = !canChange;
    countText.textContent = canChange
      ? `가능한 조합 ${planned.total}가지 중 ${seen.size}번째 코디예요.`
      : '지금 옷장으로는 이 조합 하나만 가능해요. 옷을 더 추가해 보세요.';
  }

  /** Shows the AI's outfit (AI 추천) with the AI's own reason. */
  function showAiOutfit({ answer, cards, replaced }) {
    currentIndex = -1; // No rule combination is on screen yet.
    setMode('ai');
    reasonText.textContent = answer.reason;
    showCards(cards);
    nextButton.disabled = false;
    countText.textContent = '다른 코디 보기를 누르면 규칙에 따라 고른 기본 추천을 보여 드려요.';
    if (replaced) setNotice('AI가 고른 옷 중 일부가 옷장과 맞지 않아서 기본 규칙으로 골랐어요.');
  }

  /**
   * Asks the AI first. On an error or after 8s (recommend.js), shows a
   * rule-based combination instead with a small notice.
   */
  async function recommend(visibleParts) {
    const thisRequest = ++requestNumber;
    showOnly();
    setNotice('');
    setLoading(true);

    let aiOutfit = null;
    let failNotice = 'AI 추천을 불러오지 못해서 기본 추천을 보여 드려요.';
    try {
      const answer = await window.AiRecommend.request(weather, clothes, recentIds);
      aiOutfit = { answer, ...window.AiRecommend.buildCards(answer, clothes, planned) };
    } catch (error) {
      console.warn('AI recommendation failed, using the rules instead:', error.message);
      if (error.userMessage) failNotice = `${error.userMessage} 지금은 기본 추천을 보여 드려요.`;
    }
    if (thisRequest !== requestNumber) return; // A newer render has taken over.

    setLoading(false);
    showOnly(...visibleParts);
    if (aiOutfit) {
      showAiOutfit(aiOutfit);
    } else {
      showCombination(pickNewIndex());
      setNotice(failNotice);
    }
  }

  function render() {
    requestNumber++; // Any AI answer still on its way is now out of date.
    section.removeAttribute('aria-busy');
    statusText.classList.remove('outfit__status--loading');
    setNotice('');

    if (weatherError) {
      setStatus('날씨를 불러오지 못해서 코디를 추천할 수 없어요. 위에서 다시 시도해 주세요.');
      showOnly();
      return;
    }
    if (closetError) {
      setStatus('옷장을 불러오지 못했어요. 페이지를 새로 고침해 주세요.');
      showOnly();
      return;
    }
    if (!weather || !clothes) return; // Still waiting; the status already says so.

    planned = plan(weather, clothes, recentIds);
    seen = new Set();
    currentIndex = -1;
    setStatus('');

    if (clothes.length === 0) {
      emptyAdvice.textContent = `${planned.summary} 옷을 추가하면 내 옷장에서 코디를 골라 드릴게요.`;
      showOnly(emptyBox);
      return;
    }

    notesList.replaceChildren(...planned.notes.map((note) => {
      const li = document.createElement('li');
      li.textContent = note;
      return li;
    }));
    notesList.hidden = planned.notes.length === 0;

    const visible = [summary, grid, actions];
    if (planned.missing.length > 0) {
      const { title, advice } = missingAdvice(planned);
      missingTitle.textContent = title;
      missingAdviceText.textContent = advice;
      visible.push(missingBox);
    }
    recommend(visible);
  }

  async function loadCloset() {
    try {
      clothes = await window.ClothesDB.getAll();
      closetError = false;
    } catch {
      closetError = true;
    }
    try {
      recentIds = await window.HistoryDB.recentItemIds(3);
    } catch {
      recentIds = new Set(); // Without history we can still recommend, just without avoiding repeats.
    }
    render();
  }

  nextButton.addEventListener('click', () => {
    setNotice('');
    showCombination(pickNewIndex());
  });
  wearButton.addEventListener('click', saveTodaysOutfit);

  document.addEventListener('weather:loading', () => {
    section.setAttribute('aria-busy', 'true');
    if (!weather) setStatus('날씨를 확인하는 중이에요…');
  });
  document.addEventListener('weather:change', (event) => {
    weather = event.detail;
    weatherError = null;
    render();
  });
  document.addEventListener('weather:error', (event) => {
    weather = null;
    weatherError = event.detail.message;
    render();
  });

  // pageshow also fires when coming back with the Back button, for example
  // after adding clothes, so the recommendation picks up the new items.
  window.addEventListener('pageshow', loadCloset);
})();
