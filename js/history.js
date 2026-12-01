// history.html: lists the outfits saved with "오늘 이 코디 입음", newest day
// first, and lets the user delete a day. Requires db.js.
// User-entered text only ever goes in via textContent.
(function () {
  const list = document.getElementById('history-list');
  const countText = document.getElementById('history-count');
  const errorText = document.getElementById('history-error');
  const emptyState = document.getElementById('history-empty');
  const entryTemplate = document.getElementById('history-entry-template');
  const itemTemplate = document.getElementById('history-item-template');
  const deleteDialog = document.getElementById('history-delete-dialog');
  const deleteDateText = document.getElementById('history-delete-date');

  const DATE_FORMAT = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });

  let pendingDelete = null; // The entry the delete dialog is asking about.

  /** '2026-12-01' → '2026년 12월 1일 (화)'. Parsed as a local date, not UTC. */
  function formatDate(dateKey) {
    const [year, month, day] = dateKey.split('-').map(Number);
    return DATE_FORMAT.format(new Date(year, month - 1, day));
  }

  function formatWeather(weather) {
    if (!weather) return '';
    const temp = typeof weather.temp === 'number' ? `${weather.temp}°C` : '';
    return [temp, weather.description].filter(Boolean).join(' · ');
  }

  function createItem(id, clothesById) {
    const element = itemTemplate.content.firstElementChild.cloneNode(true);
    const field = (name) => element.querySelector(`[data-field="${name}"]`);
    const item = clothesById.get(id);

    if (item) {
      field('photo').src = item.photo;
      field('name').textContent = item.name;
      field('name').title = item.name; // The name may be cut to 3 lines on phones.
    } else {
      // The item was deleted from the closet after this day was saved.
      field('photo').remove();
      field('placeholder').hidden = false;
      field('name').textContent = '삭제된 옷';
      element.classList.add('history-item--deleted');
    }
    return element;
  }

  function createEntry(entry, clothesById) {
    const element = entryTemplate.content.firstElementChild.cloneNode(true);
    const field = (name) => element.querySelector(`[data-field="${name}"]`);

    const dateLabel = formatDate(entry.date);
    field('date').textContent = dateLabel;
    field('weather').textContent = formatWeather(entry.weather);
    field('items').replaceChildren(...entry.itemIds.map((id) => createItem(id, clothesById)));
    field('delete').setAttribute('aria-label', `${dateLabel} 기록 삭제`);
    field('delete').addEventListener('click', () => askToDelete(entry, dateLabel));
    return element;
  }

  async function load() {
    errorText.textContent = '';
    try {
      const [entries, clothes] = await Promise.all([window.HistoryDB.getAll(), window.ClothesDB.getAll()]);
      const clothesById = new Map(clothes.map((item) => [item.id, item]));

      list.replaceChildren(...entries.map((entry) => createEntry(entry, clothesById)));
      list.hidden = entries.length === 0;
      emptyState.hidden = entries.length > 0;
      countText.textContent = entries.length > 0 ? `기록 ${entries.length}개` : '';
    } catch {
      list.hidden = true;
      emptyState.hidden = true;
      countText.textContent = '';
      errorText.textContent = '기록을 불러오지 못했어요. 페이지를 새로 고침해 주세요.';
    }
  }

  function askToDelete(entry, dateLabel) {
    pendingDelete = entry;
    deleteDateText.textContent = dateLabel;
    deleteDialog.returnValue = ''; // Pressing Esc leaves this untouched.
    deleteDialog.showModal();
  }

  async function deletePending() {
    const entry = pendingDelete;
    pendingDelete = null;
    if (!entry) return;
    try {
      await window.HistoryDB.delete(entry.date);
      await load();
      // The deleted entry's button is gone, so move keyboard focus somewhere sensible.
      document.querySelector('h1').focus();
    } catch {
      errorText.textContent = '삭제하지 못했어요. 다시 시도해 주세요.';
    }
  }

  deleteDialog.addEventListener('close', () => {
    if (deleteDialog.returnValue === 'confirm') deletePending();
    else pendingDelete = null;
  });

  // pageshow also fires when coming back with the Back button, for example
  // after saving today's outfit on main.html.
  window.addEventListener('pageshow', load);
})();
