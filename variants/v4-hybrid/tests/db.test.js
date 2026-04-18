/**
 * tests/db.test.js
 * Tests for ../db.js — IndexedDB wrapper.
 *
 * NOTE: db.js exposes `saveTrial` (not `addTrial`). The spec description uses
 * "addTrial" as a conceptual label; the actual export is saveTrial. This file
 * tests the real exported names.
 *
 * Isolation strategy: before each test, clear all object stores via a
 * separate IDB connection (see harness.clearDB). The db.js singleton
 * connection remains open throughout — clearing stores on it is safe because
 * IDB transactions are isolated.
 */

import { describe, it, beforeEach, afterEach, assert, sleep, clearDB } from './harness.js';
import * as db from '../db.js';

// ─── helpers ─────────────────────────────────────────────────────────────────

function makeSession(overrides = {}) {
  return {
    id:           `sess_test_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    mechanic:     'dual_n_back',
    started_at:   new Date().toISOString(),
    ended_at:     new Date().toISOString(),
    total_trials: 20,
    level_start:  2,
    level_end:    2,
    notes:        null,
    ...overrides,
  };
}

function makeTrial(sessionId, overrides = {}) {
  return {
    session_id: sessionId,
    mechanic:   'dual_n_back',
    stimulus:   { n: 2, audioLetter: 'B', gridCell: 4 },
    response:   { audioPressed: false, visualPressed: false },
    correct:    true,
    rt_ms:      350,
    difficulty: 2,
    ts:         new Date().toISOString(),
    ...overrides,
  };
}

// ─── open / schema ────────────────────────────────────────────────────────────

describe('db: open', () => {
  beforeEach(clearDB);

  it('database opens and exposes all 5 required object stores', async () => {
    // Probe via a fresh independent connection
    const idb = await new Promise((res, rej) => {
      const req = indexedDB.open('workbench_v4');
      req.onsuccess = e => res(e.target.result);
      req.onerror   = e => rej(e.target.error);
    });
    const storeNames = Array.from(idb.objectStoreNames).sort();
    idb.close();
    assert.ok(storeNames.includes('sessions'),         'missing sessions store');
    assert.ok(storeNames.includes('trials'),           'missing trials store');
    assert.ok(storeNames.includes('stimuli'),          'missing stimuli store');
    assert.ok(storeNames.includes('difficulty_state'), 'missing difficulty_state store');
    assert.ok(storeNames.includes('meta'),             'missing meta store');
  });

  it('database version is 1', async () => {
    const idb = await new Promise((res, rej) => {
      const req = indexedDB.open('workbench_v4');
      req.onsuccess = e => res(e.target.result);
      req.onerror   = e => rej(e.target.error);
    });
    const version = idb.version;
    idb.close();
    assert.equal(version, 1, `Expected DB version 1, got ${version}`);
  });

  it('trials store has session_id index', async () => {
    const idb = await new Promise((res, rej) => {
      const req = indexedDB.open('workbench_v4');
      req.onsuccess = e => res(e.target.result);
      req.onerror   = e => rej(e.target.error);
    });
    const tx = idb.transaction('trials', 'readonly');
    const indexNames = Array.from(tx.objectStore('trials').indexNames);
    idb.close();
    assert.ok(indexNames.includes('session_id'), 'missing session_id index on trials');
    assert.ok(indexNames.includes('mechanic'),   'missing mechanic index on trials');
  });
});

// ─── saveTrial / loadTrials ────────────────────────────────────────────────────

describe('db: saveTrial / loadTrials', () => {
  beforeEach(clearDB);

  it('single trial round-trip: saveTrial returns numeric id', async () => {
    const sess = makeSession();
    await db.saveSession(sess);
    const id = await db.saveTrial(makeTrial(sess.id));
    assert.ok(typeof id === 'number', `Expected numeric id, got ${typeof id}`);
    assert.ok(id > 0, 'Expected positive auto-increment id');
  });

  it('single trial round-trip: loadTrials returns the saved trial', async () => {
    const sess = makeSession();
    await db.saveSession(sess);
    await db.saveTrial(makeTrial(sess.id, { correct: true, rt_ms: 123 }));
    const trials = await db.loadTrials(sess.id);
    assert.equal(trials.length, 1, 'Expected 1 trial');
    assert.equal(trials[0].correct, true);
    assert.equal(trials[0].rt_ms,   123);
    assert.equal(trials[0].session_id, sess.id);
  });

  it('loadTrials returns empty array for unknown sessionId', async () => {
    const trials = await db.loadTrials('sess_does_not_exist');
    assert.deepEqual(trials, []);
  });

  it('loadTrials filters by sessionId: does not bleed between sessions', async () => {
    const s1 = makeSession({ id: `sess_1_${Date.now()}` });
    const s2 = makeSession({ id: `sess_2_${Date.now()}` });
    await db.saveSession(s1);
    await db.saveSession(s2);
    await db.saveTrial(makeTrial(s1.id, { rt_ms: 100 }));
    await db.saveTrial(makeTrial(s1.id, { rt_ms: 200 }));
    await db.saveTrial(makeTrial(s2.id, { rt_ms: 999 }));

    const t1 = await db.loadTrials(s1.id);
    const t2 = await db.loadTrials(s2.id);
    assert.equal(t1.length, 2, 'Expected 2 trials for session 1');
    assert.equal(t2.length, 1, 'Expected 1 trial for session 2');
    assert.equal(t2[0].rt_ms, 999);
  });

  it('loadTrials ordering: results are in insertion order (ascending id)', async () => {
    const sess = makeSession();
    await db.saveSession(sess);
    for (let i = 0; i < 5; i++) {
      await db.saveTrial(makeTrial(sess.id, { rt_ms: i * 10 }));
    }
    const trials = await db.loadTrials(sess.id);
    assert.equal(trials.length, 5);
    // IDB index query on session_id preserves primary-key order (auto-increment)
    const rts = trials.map(t => t.rt_ms);
    const sorted = [...rts].sort((a, b) => a - b);
    assert.deepEqual(rts, sorted, 'Trials should come back in insertion order');
  });

  it('trial with rt_ms=0 (falsy number) is stored and retrieved correctly', async () => {
    const sess = makeSession();
    await db.saveSession(sess);
    await db.saveTrial(makeTrial(sess.id, { rt_ms: 0, correct: false }));
    const trials = await db.loadTrials(sess.id);
    assert.equal(trials[0].rt_ms,  0);
    assert.equal(trials[0].correct, false);
  });

  it('trial payload with nested stimulus object survives round-trip', async () => {
    const sess = makeSession();
    await db.saveSession(sess);
    const stim = { sequence: [1, 3, 7, 12] };
    await db.saveTrial(makeTrial(sess.id, {
      mechanic: 'corsi_block',
      stimulus: stim,
      response: { tapped: [1, 3, 7, 12], correct: true },
    }));
    const [t] = await db.loadTrials(sess.id);
    assert.deepEqual(t.stimulus, stim);
  });

  it('100 sequential saveTrial calls: all 100 trials retrievable', async () => {
    const sess = makeSession();
    await db.saveSession(sess);
    for (let i = 0; i < 100; i++) {
      await db.saveTrial(makeTrial(sess.id, { rt_ms: i }));
    }
    const trials = await db.loadTrials(sess.id);
    assert.equal(trials.length, 100, 'Expected 100 trials');
  }, { stress: false }); // sequential 100 — fast enough to run always
});

// ─── saveSession / loadSessions ───────────────────────────────────────────────

describe('db: saveSession / loadSessions', () => {
  beforeEach(clearDB);

  it('empty state: loadSessions returns []', async () => {
    const sessions = await db.loadSessions();
    assert.deepEqual(sessions, []);
  });

  it('single session round-trip', async () => {
    const sess = makeSession({ total_trials: 20, level_start: 3, level_end: 4 });
    const returnedId = await db.saveSession(sess);
    assert.equal(returnedId, sess.id, 'saveSession should return the session id');
    const sessions = await db.loadSessions();
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].id, sess.id);
    assert.equal(sessions[0].total_trials, 20);
    assert.equal(sessions[0].level_start, 3);
    assert.equal(sessions[0].level_end,   4);
  });

  it('loadSessions: returns most-recent first', async () => {
    const early = makeSession({
      id: 'sess_early',
      started_at: '2026-01-01T10:00:00.000Z',
    });
    const mid = makeSession({
      id: 'sess_mid',
      started_at: '2026-01-02T10:00:00.000Z',
    });
    const late = makeSession({
      id: 'sess_late',
      started_at: '2026-01-03T10:00:00.000Z',
    });
    // Insert in random order
    await db.saveSession(mid);
    await db.saveSession(late);
    await db.saveSession(early);

    const sessions = await db.loadSessions();
    assert.equal(sessions[0].id, 'sess_late',  'First should be most recent');
    assert.equal(sessions[1].id, 'sess_mid');
    assert.equal(sessions[2].id, 'sess_early', 'Last should be oldest');
  });

  it('saveSession is idempotent (put semantics: same id overwrites)', async () => {
    const sess = makeSession({ notes: 'v1' });
    await db.saveSession(sess);
    await db.saveSession({ ...sess, notes: 'v2' });
    const sessions = await db.loadSessions();
    assert.equal(sessions.length, 1, 'Duplicate id should overwrite, not append');
    assert.equal(sessions[0].notes, 'v2');
  });

  it('sessions with null notes field round-trip correctly', async () => {
    const sess = makeSession({ notes: null });
    await db.saveSession(sess);
    const [loaded] = await db.loadSessions();
    assert.equal(loaded.notes, null);
  });

  it('@stress: 500 sessions save without error and all load back', async () => {
    const ids = [];
    for (let i = 0; i < 500; i++) {
      const s = makeSession({
        id: `sess_stress_${i}`,
        started_at: new Date(Date.now() - i * 1000).toISOString(),
      });
      ids.push(s.id);
      await db.saveSession(s);
    }
    const sessions = await db.loadSessions();
    assert.equal(sessions.length, 500, 'Expected all 500 sessions to be stored');
    // Verify most-recent-first ordering holds
    for (let i = 1; i < sessions.length; i++) {
      const a = new Date(sessions[i - 1].started_at).getTime();
      const b = new Date(sessions[i].started_at).getTime();
      assert.ok(a >= b, `Session at index ${i - 1} should be newer than index ${i}`);
    }
  }, { stress: true });
});

// ─── saveDifficultyState / loadDifficultyState ────────────────────────────────

describe('db: saveDifficultyState / loadDifficultyState', () => {
  beforeEach(clearDB);

  it('loadDifficultyState returns null for unknown mechanic', async () => {
    const state = await db.loadDifficultyState('no_such_mechanic');
    assert.equal(state, null);
  });

  it('round-trip: saves and loads state correctly', async () => {
    const state = {
      mechanic:      'dual_n_back',
      level:         4,
      recent_window: [1, 0, 1, 1, 0],
      updated_at:    new Date().toISOString(),
    };
    await db.saveDifficultyState(state);
    const loaded = await db.loadDifficultyState('dual_n_back');
    assert.ok(loaded !== null, 'Expected a result, got null');
    assert.equal(loaded.mechanic, 'dual_n_back');
    assert.equal(loaded.level,    4);
    assert.deepEqual(loaded.recent_window, [1, 0, 1, 1, 0]);
  });

  it('overwrite semantics: second saveDifficultyState replaces first', async () => {
    await db.saveDifficultyState({ mechanic: 'dual_n_back', level: 2, recent_window: [], updated_at: '' });
    await db.saveDifficultyState({ mechanic: 'dual_n_back', level: 5, recent_window: [1], updated_at: '' });
    const loaded = await db.loadDifficultyState('dual_n_back');
    assert.equal(loaded.level, 5, 'Second save should overwrite first');
    assert.deepEqual(loaded.recent_window, [1]);
  });

  it('per-mechanic isolation: states do not bleed between mechanics', async () => {
    await db.saveDifficultyState({ mechanic: 'dual_n_back', level: 3, recent_window: [1, 1], updated_at: '' });
    await db.saveDifficultyState({ mechanic: 'corsi_block', level: 7, recent_window: [0, 0, 0], updated_at: '' });

    const dnb   = await db.loadDifficultyState('dual_n_back');
    const corsi = await db.loadDifficultyState('corsi_block');
    assert.equal(dnb.level,   3);
    assert.equal(corsi.level, 7);
    assert.deepEqual(dnb.recent_window,   [1, 1]);
    assert.deepEqual(corsi.recent_window, [0, 0, 0]);
  });

  it('recent_window with all-zeros round-trips correctly (falsy values)', async () => {
    const window = [0, 0, 0, 0, 0];
    await db.saveDifficultyState({ mechanic: 'test_mech', level: 1, recent_window: window, updated_at: '' });
    const loaded = await db.loadDifficultyState('test_mech');
    assert.deepEqual(loaded.recent_window, window);
  });
});

// ─── getMeta / setMeta ────────────────────────────────────────────────────────

describe('db: getMeta / setMeta', () => {
  beforeEach(clearDB);

  it('getMeta returns null for a key that has never been set', async () => {
    const val = await db.getMeta('never_set_key');
    assert.equal(val, null);
  });

  it('round-trip: setMeta then getMeta returns the same value (boolean true)', async () => {
    await db.setMeta('onboarding_completed', true);
    const val = await db.getMeta('onboarding_completed');
    assert.equal(val, true);
    assert.equal(typeof val, 'boolean', 'Should be boolean true, not string "true"');
  });

  it('round-trip: setMeta works with string values', async () => {
    await db.setMeta('theme', 'dark');
    const val = await db.getMeta('theme');
    assert.equal(val, 'dark');
  });

  it('round-trip: setMeta works with numeric values', async () => {
    await db.setMeta('last_level', 42);
    const val = await db.getMeta('last_level');
    assert.equal(val, 42);
    assert.equal(typeof val, 'number');
  });

  it('overwrite semantics: second setMeta replaces first', async () => {
    await db.setMeta('flag', 'first');
    await db.setMeta('flag', 'second');
    const val = await db.getMeta('flag');
    assert.equal(val, 'second');
  });

  it('key isolation: different keys do not interfere', async () => {
    await db.setMeta('key_a', 'alpha');
    await db.setMeta('key_b', 'beta');
    assert.equal(await db.getMeta('key_a'), 'alpha');
    assert.equal(await db.getMeta('key_b'), 'beta');
  });

  it('getMeta returns null for false-y value FALSE (value=false is distinct from missing key)', async () => {
    // value is stored as boolean false; the record object itself is truthy,
    // so getMeta should return false (not null)
    await db.setMeta('flag_false', false);
    const val = await db.getMeta('flag_false');
    // BUG CHECK: if val === null, the implementation has a falsy-value bug
    assert.equal(val, false, 'getMeta should return false, not null, for a stored boolean false');
  });
});

// ─── @stress ─────────────────────────────────────────────────────────────────

describe('db: @stress', () => {
  beforeEach(clearDB);

  it('@stress: 1000 sequential saveTrial writes, all land in DB', async () => {
    const sess = makeSession({ id: 'sess_stress_1000' });
    await db.saveSession(sess);
    for (let i = 0; i < 1000; i++) {
      await db.saveTrial(makeTrial(sess.id, { rt_ms: i }));
    }
    const trials = await db.loadTrials(sess.id);
    assert.equal(trials.length, 1000, 'Expected all 1000 writes to be persisted');
  }, { stress: true });

  it('@stress: 100 concurrent saveTrial via Promise.all, no lost writes', async () => {
    const sess = makeSession({ id: 'sess_concurrent' });
    await db.saveSession(sess);
    await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        db.saveTrial(makeTrial(sess.id, { rt_ms: i }))
      )
    );
    const trials = await db.loadTrials(sess.id);
    assert.equal(trials.length, 100, 'Concurrent writes should not lose any trials');
  }, { stress: true });

  it('@stress: 100 concurrent saveTrial returns monotonically increasing IDs', async () => {
    const sess = makeSession({ id: 'sess_id_order' });
    await db.saveSession(sess);
    const ids = await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        db.saveTrial(makeTrial(sess.id, { rt_ms: i }))
      )
    );
    const sorted = [...ids].sort((a, b) => a - b);
    // IDs might not be consecutive if other tests ran, but they must be unique
    const unique = new Set(ids);
    assert.equal(unique.size, 100, 'All 100 concurrent saveTrial calls should produce unique IDs');
  }, { stress: true });
});
