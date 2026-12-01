// IndexedDB helpers for the clothes store (ClothesDB) and the wear history
// store (HistoryDB). Every method returns a Promise.
//
// A clothing item looks like:
//   { id, name, category, color, thickness, tags: [], photo: 'data:image/jpeg...',
//     createdAt, updatedAt }
// A history entry (one per day, keyed by its local date) looks like:
//   { date: '2026-12-01', itemIds: [3, 7, 12], weather: { temp, description }, savedAt }
(function () {
  const DB_NAME = 'whats-to-wear';
  // Version 2 added the history store. Opening the database with a higher
  // version runs onupgradeneeded once, which creates the missing store and
  // keeps every saved item.
  const DB_VERSION = 2;
  const STORE = 'clothes';
  const HISTORY_STORE = 'history';

  let opening = null;

  function open() {
    if (opening) return opening;

    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        }
        if (!db.objectStoreNames.contains(HISTORY_STORE)) {
          // The date is the key, so saving the same day again replaces that day.
          db.createObjectStore(HISTORY_STORE, { keyPath: 'date' });
        }
      };

      // Another tab still has the old version open. It closes itself through
      // onversionchange below, so this only lasts a moment.
      request.onblocked = () => console.warn('Waiting for other tabs to close the old database version.');

      request.onsuccess = () => {
        const db = request.result;
        // Let go of the connection when it dies, or when a newer version of the
        // site in another tab needs to upgrade. The next call simply reopens it.
        db.onclose = () => { opening = null; };
        db.onversionchange = () => {
          db.close();
          opening = null;
        };
        resolve(db);
      };

      request.onerror = () => reject(request.error);
    }).catch((error) => {
      opening = null; // Don't cache the failure, so a later call can try again.
      throw error;
    });

    return opening;
  }

  // Resolves when the transaction commits rather than when the request succeeds,
  // because a full disk can still fail the write at commit time.
  async function withStore(mode, operation, storeName = STORE) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      const request = operation(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      // tx.error is null only for an explicit abort, which update() uses for a missing id.
      transaction.onabort = () => {
        reject(transaction.error || new DOMException('Clothing item not found', 'NotFoundError'));
      };
    });
  }

  /** Saves a new item and resolves with its generated id. */
  function add(item) {
    return withStore('readwrite', (store) => store.add(item));
  }

  /** Resolves with the item, or undefined if there is no such id. */
  function get(id) {
    return withStore('readonly', (store) => store.get(id));
  }

  /** Resolves with every item, oldest first. */
  function getAll() {
    return withStore('readonly', (store) => store.getAll());
  }

  /**
   * Merges `changes` into an existing item and resolves with the result. Rejects
   * with a NotFoundError if it's gone, instead of bringing a deleted item back.
   */
  async function update(id, changes) {
    let updated;
    await withStore('readwrite', (store) => {
      const request = store.get(id);
      request.onsuccess = () => {
        if (!request.result) {
          store.transaction.abort();
          return;
        }
        updated = { ...request.result, ...changes, id };
        store.put(updated);
      };
      return request;
    });
    return updated;
  }

  /** Removes an item. Deleting an id that doesn't exist is not an error. */
  async function remove(id) {
    await withStore('readwrite', (store) => store.delete(id));
  }

  /**
   * Adds every record to `store`, skipping any whose key is already taken.
   * Returns counters that fill in as the requests succeed.
   */
  function addSkippingExisting(store, records) {
    const counts = { added: 0, skipped: 0 };
    for (const record of records) {
      const request = store.add(record);
      request.onsuccess = () => { counts.added++; };
      request.onerror = (event) => {
        // ConstraintError means the key exists. Mark it handled so the rest
        // of the import carries on instead of the whole transaction aborting.
        if (request.error.name === 'ConstraintError') {
          event.preventDefault();
          event.stopPropagation();
          counts.skipped++;
        }
      };
    }
    return counts;
  }

  /**
   * Adds clothes and history entries from a backup file, skipping any id or
   * date that's already taken. Resolves with
   * { clothes: { added, skipped }, history: { added, skipped } }.
   * Both stores are in one transaction, so if something goes wrong (like a
   * full disk) nothing is added at all.
   */
  async function importBackup({ clothes, history }) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([STORE, HISTORY_STORE], 'readwrite');
      const clothesCounts = addSkippingExisting(transaction.objectStore(STORE), clothes);
      const historyCounts = addSkippingExisting(transaction.objectStore(HISTORY_STORE), history);
      transaction.oncomplete = () => resolve({ clothes: clothesCounts, history: historyCounts });
      transaction.onabort = () => reject(transaction.error);
    });
  }

  // ---- Wear history -------------------------------------------------------

  /** Today's date in this device's time zone, like '2026-12-01'. */
  function localDateKey(date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  /**
   * Saves `entry` under its date. Resolves with true if it replaced an entry
   * that was already saved for that day.
   */
  async function saveHistory(entry) {
    let replaced = false;
    await withStore('readwrite', (store) => {
      const existing = store.getKey(entry.date);
      existing.onsuccess = () => {
        replaced = existing.result !== undefined;
        store.put(entry);
      };
      return existing;
    }, HISTORY_STORE);
    return replaced;
  }

  /** Every history entry, newest day first. */
  async function getAllHistory() {
    const entries = await withStore('readonly', (store) => store.getAll(), HISTORY_STORE);
    return entries.reverse(); // getAll() returns keys in ascending order: oldest date first.
  }

  async function removeHistory(date) {
    await withStore('readwrite', (store) => store.delete(date), HISTORY_STORE);
  }

  /**
   * Ids of items worn in the `days` days before today. Today itself doesn't
   * count, so once today's outfit is saved, coming back to the page today
   * still recommends normally.
   */
  async function recentItemIds(days) {
    const today = new Date();
    const dates = [];
    for (let back = 1; back <= days; back++) {
      dates.push(localDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - back)));
    }
    const range = IDBKeyRange.bound(dates[dates.length - 1], dates[0]);
    const entries = await withStore('readonly', (store) => store.getAll(range), HISTORY_STORE);
    return new Set(entries.flatMap((entry) => entry.itemIds));
  }

  window.ClothesDB = { add, get, getAll, update, delete: remove, importBackup };
  window.HistoryDB = {
    localDateKey,
    save: saveHistory,
    getAll: getAllHistory,
    delete: removeHistory,
    recentItemIds,
  };
})();
