// db.js — IndexedDB wrapper for Workbench v4-hybrid
// Singleton opened via top-level await. All public methods return Promises.
// No raw IndexedDB calls outside this file.

const DB_NAME    = 'workbench_v4';
const DB_VERSION = 1;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (e) => {
      const database = e.target.result;

      if (!database.objectStoreNames.contains('sessions')) {
        database.createObjectStore('sessions', { keyPath: 'id' });
      }

      if (!database.objectStoreNames.contains('trials')) {
        const trialsStore = database.createObjectStore('trials', {
          keyPath: 'id',
          autoIncrement: true,
        });
        trialsStore.createIndex('session_id', 'session_id', { unique: false });
        trialsStore.createIndex('mechanic',   'mechanic',   { unique: false });
      }

      if (!database.objectStoreNames.contains('stimuli')) {
        database.createObjectStore('stimuli', { keyPath: 'id' });
      }

      if (!database.objectStoreNames.contains('difficulty_state')) {
        database.createObjectStore('difficulty_state', { keyPath: 'mechanic' });
      }

      // §5.1 meta store — app-level flags (e.g. onboarding_completed)
      if (!database.objectStoreNames.contains('meta')) {
        database.createObjectStore('meta', { keyPath: 'key' });
      }
    };

    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(e.target.error);
  });
}

const db = await openDB();

// ─── sessions ────────────────────────────────────────────────────────────────

/** Save a completed session. Returns the session id. */
export async function saveSession(session) {
  return new Promise((resolve, reject) => {
    const tx  = db.transaction('sessions', 'readwrite');
    const req = tx.objectStore('sessions').put(session);
    req.onsuccess = () => resolve(session.id);
    req.onerror   = (e) => reject(e.target.error);
  });
}

// ─── trials ──────────────────────────────────────────────────────────────────

/** Append a trial. Returns the auto-incremented id. */
export async function saveTrial(trial) {
  return new Promise((resolve, reject) => {
    const tx  = db.transaction('trials', 'readwrite');
    const req = tx.objectStore('trials').add(trial);
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(e.target.error);
  });
}

/** Load all trials for a session. */
export async function loadTrials(sessionId) {
  return new Promise((resolve, reject) => {
    const tx    = db.transaction('trials', 'readonly');
    const index = tx.objectStore('trials').index('session_id');
    const req   = index.getAll(sessionId);
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(e.target.error);
  });
}

// ─── difficulty_state ────────────────────────────────────────────────────────

/** Upsert difficulty state for one mechanic. */
export async function saveDifficultyState(state) {
  return new Promise((resolve, reject) => {
    const tx  = db.transaction('difficulty_state', 'readwrite');
    const req = tx.objectStore('difficulty_state').put(state);
    req.onsuccess = () => resolve();
    req.onerror   = (e) => reject(e.target.error);
  });
}

/** Load difficulty state for one mechanic. Returns null if none. */
export async function loadDifficultyState(mechanic) {
  return new Promise((resolve, reject) => {
    const tx  = db.transaction('difficulty_state', 'readonly');
    const req = tx.objectStore('difficulty_state').get(mechanic);
    req.onsuccess = (e) => resolve(e.target.result || null);
    req.onerror   = (e) => reject(e.target.error);
  });
}

// ─── sessions (read) ─────────────────────────────────────────────────────────

/** Load all sessions, most-recent first. */
export async function loadSessions() {
  return new Promise((resolve, reject) => {
    const tx  = db.transaction('sessions', 'readonly');
    const req = tx.objectStore('sessions').getAll();
    req.onsuccess = (e) => {
      const sessions = e.target.result;
      sessions.sort((a, b) => new Date(b.started_at) - new Date(a.started_at));
      resolve(sessions);
    };
    req.onerror = (e) => reject(e.target.error);
  });
}

// ─── mechanic summary ────────────────────────────────────────────────────────

/** Per-mechanic summary: last 30 days accuracy + mean RT + current level + delta_acc. */
export async function loadMechanicSummary(mechanic) {
  const [allSessions, diffState] = await Promise.all([
    loadSessions(),
    loadDifficultyState(mechanic),
  ]);

  const level            = diffState ? diffState.level : 1;
  const mechanicSessions = allSessions.filter((s) => s.mechanic === mechanic);

  if (mechanicSessions.length === 0) {
    return { mechanic, level, accuracy: null, mean_rt: null, last_played: null, delta_acc: 0 };
  }

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 30);
  const recentSessions = mechanicSessions.filter((s) => new Date(s.started_at) >= cutoff);

  let allTrials = [];
  for (const sess of recentSessions) {
    const trials = await loadTrials(sess.id);
    allTrials = allTrials.concat(trials);
  }

  const accuracy =
    allTrials.length > 0
      ? allTrials.filter((t) => t.correct).length / allTrials.length
      : null;

  const mean_rt =
    allTrials.length > 0
      ? allTrials.reduce((sum, t) => sum + (t.rt_ms || 0), 0) / allTrials.length
      : null;

  const last_played = mechanicSessions[0].started_at;

  let delta_acc = 0;
  if (mechanicSessions.length >= 2) {
    const [lastSess, prevSess] = mechanicSessions;
    const [lastTrials, prevTrials] = await Promise.all([
      loadTrials(lastSess.id),
      loadTrials(prevSess.id),
    ]);
    const lastAcc =
      lastTrials.length > 0
        ? lastTrials.filter((t) => t.correct).length / lastTrials.length
        : 0;
    const prevAcc =
      prevTrials.length > 0
        ? prevTrials.filter((t) => t.correct).length / prevTrials.length
        : 0;
    delta_acc = lastAcc - prevAcc;
  }

  return { mechanic, level, accuracy, mean_rt, last_played, delta_acc };
}

// ─── meta ────────────────────────────────────────────────────────────────────

/**
 * Read a meta flag by key. Returns null if not set.
 * @param {string} key
 * @returns {Promise<*|null>}
 */
export async function getMeta(key) {
  return new Promise((resolve, reject) => {
    const tx  = db.transaction('meta', 'readonly');
    const req = tx.objectStore('meta').get(key);
    req.onsuccess = (e) => resolve(e.target.result ? e.target.result.value : null);
    req.onerror   = (e) => reject(e.target.error);
  });
}

/**
 * Write a meta flag.
 * @param {string} key
 * @param {*}      value
 * @returns {Promise<void>}
 */
export async function setMeta(key, value) {
  return new Promise((resolve, reject) => {
    const tx  = db.transaction('meta', 'readwrite');
    const req = tx.objectStore('meta').put({ key, value });
    req.onsuccess = () => resolve();
    req.onerror   = (e) => reject(e.target.error);
  });
}

// ─── data portability ────────────────────────────────────────────────────────

/**
 * Export all records from every store.
 * Returns { schemaVersion: 1, exportedAt, sessions, trials, difficulty_state, meta }.
 */
export async function exportAll() {
  const ALL_STORES = ['sessions', 'trials', 'difficulty_state', 'meta'];
  return new Promise((resolve, reject) => {
    const tx     = db.transaction(ALL_STORES, 'readonly');
    const result = {};
    let   pending = ALL_STORES.length;

    for (const name of ALL_STORES) {
      const req = tx.objectStore(name).getAll();
      req.onsuccess = (e) => {
        result[name] = e.target.result;
        pending--;
        if (pending === 0) {
          resolve({
            schemaVersion:    1,
            exportedAt:       new Date().toISOString(),
            sessions:         result['sessions'],
            trials:           result['trials'],
            difficulty_state: result['difficulty_state'],
            meta:             result['meta'],
          });
        }
      };
      req.onerror = (e) => reject(e.target.error);
    }
    tx.onerror = (e) => reject(e.target.error);
  });
}

/**
 * Import (overwrite) all stores from a payload produced by exportAll().
 * Throws if schemaVersion !== 1 or any store array is missing.
 * @param {{ schemaVersion: number, sessions: any[], trials: any[], difficulty_state: any[], meta: any[] }} payload
 */
export async function importAll(payload) {
  if (payload.schemaVersion !== 1) {
    throw new Error(`Unsupported schemaVersion: ${payload.schemaVersion}`);
  }
  const ALL_STORES = ['sessions', 'trials', 'difficulty_state', 'meta'];
  for (const name of ALL_STORES) {
    if (!Array.isArray(payload[name])) {
      throw new Error(`Import payload missing or invalid store: "${name}"`);
    }
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction(ALL_STORES, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror    = (e) => reject(e.target.error);
    tx.onabort    = (e) => reject(tx.error || e.target.error);

    for (const name of ALL_STORES) {
      const store = tx.objectStore(name);
      store.clear();
      for (const record of payload[name]) {
        store.put(record);
      }
    }
  });
}
