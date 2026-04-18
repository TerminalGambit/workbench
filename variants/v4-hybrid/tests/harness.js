/**
 * tests/harness.js — Minimal in-browser test harness for Workbench v4.
 * Zero dependencies. Runs from file://.
 *
 * API:
 *   describe(name, fn)
 *   it(name, fn, opts?)          opts.stress = true → only runs when includeStress is set
 *   beforeEach(fn)               scoped to enclosing describe()
 *   afterEach(fn)                scoped to enclosing describe()
 *   assert.equal(a, b, msg?)
 *   assert.notEqual(a, b, msg?)
 *   assert.deepEqual(a, b, msg?)
 *   assert.ok(v, msg?)
 *   assert.throws(fn, msg?)
 *   assert.rejects(promise, msg?)
 *   sleep(ms)                    → Promise resolved after ms
 *   run({ includeStress })       → { total, passed, failed, duration, results }
 */

// ─── Suite registry ──────────────────────────────────────────────────────────

const _suites = [];
let _activeSuite = null;

export function describe(name, fn) {
  const suite = { name, tests: [], _before: null, _after: null };
  _suites.push(suite);
  const prev = _activeSuite;
  _activeSuite = suite;
  try { fn(); } finally { _activeSuite = prev; }
}

export function it(name, fn, opts = {}) {
  if (!_activeSuite) throw new Error(`it("${name}") called outside describe()`);
  _activeSuite.tests.push({ name, fn, stress: !!opts.stress });
}

export function beforeEach(fn) {
  if (!_activeSuite) throw new Error('beforeEach() called outside describe()');
  _activeSuite._before = fn;
}

export function afterEach(fn) {
  if (!_activeSuite) throw new Error('afterEach() called outside describe()');
  _activeSuite._after = fn;
}

// ─── Deep equality ───────────────────────────────────────────────────────────

function _deepEqual(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  if (typeof a !== typeof b) return false;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(k => Object.prototype.hasOwnProperty.call(b, k) && _deepEqual(a[k], b[k]));
}

function _fmt(v) {
  if (v === undefined) return 'undefined';
  try { return JSON.stringify(v, null, 2); } catch { return String(v); }
}

// ─── Custom error class ──────────────────────────────────────────────────────

class AssertionError extends Error {
  constructor(msg, extra = {}) {
    super(msg);
    this.name = 'AssertionError';
    Object.assign(this, extra);
  }
}

// ─── Assertions ──────────────────────────────────────────────────────────────

export const assert = {
  ok(v, msg) {
    if (!v) throw new AssertionError(msg || `Expected truthy value, got: ${_fmt(v)}`);
  },

  equal(a, b, msg) {
    if (a !== b)
      throw new AssertionError(
        msg || 'Values not strictly equal',
        { actual: a, expected: b }
      );
  },

  notEqual(a, b, msg) {
    if (a === b)
      throw new AssertionError(
        msg || `Expected values to differ, both are: ${_fmt(a)}`
      );
  },

  deepEqual(a, b, msg) {
    if (!_deepEqual(a, b))
      throw new AssertionError(
        msg || 'Values not deeply equal',
        { actual: a, expected: b }
      );
  },

  throws(fn, msg) {
    let threw = false;
    try { fn(); } catch { threw = true; }
    if (!threw)
      throw new AssertionError(msg || 'Expected function to throw, but it did not');
  },

  async rejects(promise, msg) {
    let rejected = false;
    try { await promise; } catch { rejected = true; }
    if (!rejected)
      throw new AssertionError(msg || 'Expected promise to reject, but it resolved');
  },
};

// ─── Utility ─────────────────────────────────────────────────────────────────

/** Resolve after `ms` milliseconds. */
export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── Runner ──────────────────────────────────────────────────────────────────

/**
 * Execute all registered tests.
 * @param {{ includeStress?: boolean, onProgress?: function }} opts
 * @returns {Promise<{ total, passed, failed, duration, results }>}
 */
export async function run({ includeStress = false, onProgress } = {}) {
  const results = [];
  const t0 = performance.now();

  // Suppress noisy app console.log during test runs
  const _origLog   = console.log;
  const _origWarn  = console.warn;
  const _origError = console.error;
  console.log  = () => {};
  console.warn = () => {};
  // Keep console.error active so real errors surface

  try {
    for (const suite of _suites) {
      for (const test of suite.tests) {
        if (test.stress && !includeStress) continue;

        let passed = false;
        let error  = null;

        try {
          if (suite._before) await suite._before();
          await test.fn();
          passed = true;
        } catch (e) {
          error = e;
        }

        // afterEach always runs (even on failure)
        if (suite._after) {
          try { await suite._after(); } catch { /* suppress */ }
        }

        const result = {
          suite:  suite.name,
          name:   test.name,
          full:   `${suite.name} › ${test.name}`,
          passed,
          error,
          stress: test.stress,
        };

        results.push(result);
        if (onProgress) onProgress(result);

        // Yield to browser to keep UI responsive between tests
        await new Promise(r => setTimeout(r, 0));
      }
    }
  } finally {
    console.log  = _origLog;
    console.warn = _origWarn;
    console.error = _origError;
  }

  const passedCount  = results.filter(r => r.passed).length;
  const failedCount  = results.filter(r => !r.passed).length;
  const duration     = Math.round(performance.now() - t0);

  return {
    total:    results.length,
    passed:   passedCount,
    failed:   failedCount,
    duration,
    results,
  };
}

// ─── Shared DB clear helper ───────────────────────────────────────────────────
// Opens its own connection so we can clear stores without touching db.js singleton.

export async function clearDB(dbName = 'workbench_v4') {
  const STORE_NAMES = ['sessions', 'trials', 'stimuli', 'difficulty_state', 'meta'];

  const idb = await new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName);
    req.onsuccess = e => resolve(e.target.result);
    req.onerror   = e => reject(e.target.error);
    // If DB doesn't exist yet (version needed), let db.js open it first
    req.onupgradeneeded = () => {};
  });

  const existingStores = Array.from(idb.objectStoreNames);
  for (const name of STORE_NAMES) {
    if (!existingStores.includes(name)) continue;
    await new Promise((resolve, reject) => {
      const tx  = idb.transaction(name, 'readwrite');
      const req = tx.objectStore(name).clear();
      req.onsuccess = () => resolve();
      req.onerror   = e => reject(e.target.error);
    });
  }

  idb.close();
}
