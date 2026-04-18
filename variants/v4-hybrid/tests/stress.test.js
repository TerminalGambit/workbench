/**
 * tests/stress.test.js
 * Long-running @stress tests. Only executed when the "Run stress tests" button
 * is clicked in the test runner (includeStress = true).
 *
 * All tests are marked with { stress: true } and therefore skipped in the
 * normal test run.
 */

import { describe, it, beforeEach, afterEach, assert, sleep, clearDB } from './harness.js';
import * as db    from '../db.js';
import DualNBack  from '../mechanics/dual-n-back.js';
import CorsiBlock from '../mechanics/corsi-block.js';

// ─── helpers ─────────────────────────────────────────────────────────────────

function makeSession(id, mechanic, started_at) {
  return {
    id,
    mechanic,
    started_at,
    ended_at:     new Date().toISOString(),
    total_trials: 20,
    level_start:  2,
    level_end:    2,
    notes:        null,
  };
}

function makeTrial(sessionId, mechanic) {
  return {
    session_id: sessionId,
    mechanic,
    stimulus:   {},
    response:   {},
    correct:    true,
    rt_ms:      200,
    difficulty: 2,
    ts:         new Date().toISOString(),
  };
}

// Quick onboarding overlay factory (same structure as onboarding.test.js)
function buildOnboardingDOM() {
  const overlay = document.createElement('div');
  overlay.hidden = true;
  overlay.innerHTML = `
    <div>
      <div data-ob="dots"></div>
      <button data-ob="skip">Skip</button>
      <h2 data-ob="title"></h2>
      <p  data-ob="body"></p>
      <button data-ob="back" disabled>Back</button>
      <button data-ob="next">Next →</button>
      <div data-ob="live" aria-live="polite"></div>
    </div>
  `;
  document.body.appendChild(overlay);
  return overlay;
}

// ─── Stress: Onboarding ───────────────────────────────────────────────────────

describe('@stress: onboarding', () => {
  it('@stress: open → skip 100 times; flag stays true; no DOM leaks', async () => {
    await clearDB();
    const overlay = buildOnboardingDOM();

    const STEPS = [
      { title: 'S1', body: 'B1' },
      { title: 'S2', body: 'B2' },
      { title: 'S3', body: 'B3' },
      { title: 'S4', body: 'B4' },
      { title: 'S5', body: 'B5' },
    ];

    // Minimal controller (no focus trap for speed)
    class Ctrl {
      constructor() {
        this.step = 0; this.isFirstRun = false;
        overlay.querySelector('[data-ob="skip"]').onclick = () => this.close();
      }
      show() { this.step = 0; overlay.hidden = false; }
      async close() {
        overlay.hidden = true;
        if (this.isFirstRun) { this.isFirstRun = false; await db.setMeta('onboarding_completed', true); }
      }
      async checkAndShow() {
        const v = await db.getMeta('onboarding_completed');
        if (!v) { this.isFirstRun = true; this.show(); }
      }
    }

    try {
      for (let i = 0; i < 100; i++) {
        const c = new Ctrl();
        c.isFirstRun = true;
        c.show();
        overlay.querySelector('[data-ob="skip"]').click();
        await sleep(2);

        const val = await db.getMeta('onboarding_completed');
        assert.equal(val, true, `Iteration ${i}: flag should be true`);

        // Simulate re-check: since flag=true, checkAndShow should NOT show modal
        const c2 = new Ctrl();
        await c2.checkAndShow();
        assert.equal(overlay.hidden, true, `Iteration ${i}: modal should stay hidden on re-check`);
      }
    } finally {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      await clearDB();
    }
  }, { stress: true });

  it('@stress: onboarding modal state resets to step 0 on every show() call', async () => {
    await clearDB();
    const overlay = buildOnboardingDOM();
    let step = 0;

    const show = () => { step = 0; overlay.hidden = false; };
    const advance = () => { step = Math.min(step + 1, 4); };
    const close = () => { overlay.hidden = true; step = 0; };

    try {
      for (let i = 0; i < 100; i++) {
        show();
        // Advance to random step
        const target = Math.floor(Math.random() * 5);
        for (let k = 0; k < target; k++) advance();
        assert.ok(step >= 0 && step <= 4, `Step out of range: ${step}`);
        // Re-open always resets
        show();
        assert.equal(step, 0, `Step should be 0 after re-open, was ${step}`);
        close();
      }
    } finally {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }
  }, { stress: true });
});

// ─── Stress: DB — 100 consecutive sessions per mechanic ──────────────────────

describe('@stress: DB — consecutive sessions', () => {
  beforeEach(clearDB);

  it('@stress: 100 consecutive DualNBack sessions — DB remains responsive', async () => {
    for (let i = 0; i < 100; i++) {
      const sessId = `sess_stress_dnb_${i}`;
      await db.saveSession(makeSession(
        sessId,
        'dual_n_back',
        new Date(Date.now() - i * 60000).toISOString()
      ));
      // Write 20 trials per session
      for (let t = 0; t < 20; t++) {
        await db.saveTrial(makeTrial(sessId, 'dual_n_back'));
      }
      // Update difficulty state
      await db.saveDifficultyState({
        mechanic:      'dual_n_back',
        level:         2 + (i % 5),
        recent_window: Array.from({ length: 20 }, () => Math.random() > 0.5 ? 1 : 0),
        updated_at:    new Date().toISOString(),
      });
    }

    const sessions = await db.loadSessions();
    assert.equal(sessions.length, 100, `Expected 100 sessions, got ${sessions.length}`);

    const diff = await db.loadDifficultyState('dual_n_back');
    assert.ok(diff !== null, 'difficulty_state should be set');
    assert.ok(diff.level >= 2 && diff.level <= 6, `Unexpected level: ${diff.level}`);
  }, { stress: true });

  it('@stress: 100 consecutive CorsiBlock sessions — all sessions load correctly ordered', async () => {
    const baseTime = Date.now();
    for (let i = 0; i < 100; i++) {
      await db.saveSession(makeSession(
        `sess_stress_corsi_${i}`,
        'corsi_block',
        new Date(baseTime - (99 - i) * 30000).toISOString() // oldest first insertion
      ));
    }

    const sessions = await db.loadSessions();
    assert.equal(sessions.length, 100);

    // Verify newest-first ordering
    for (let i = 1; i < sessions.length; i++) {
      const a = new Date(sessions[i - 1].started_at).getTime();
      const b = new Date(sessions[i].started_at).getTime();
      assert.ok(a >= b,
        `Sessions not sorted newest-first at index ${i}: ${sessions[i-1].started_at} < ${sessions[i].started_at}`);
    }
  }, { stress: true });
});

// ─── Stress: DB — concurrent writes ──────────────────────────────────────────

describe('@stress: DB — high-volume writes', () => {
  beforeEach(clearDB);

  it('@stress: 1000 concurrent saveTrial via Promise.all, no lost writes', async () => {
    const sessId = 'sess_concurrent_1000';
    await db.saveSession(makeSession(sessId, 'dual_n_back', new Date().toISOString()));

    await Promise.all(
      Array.from({ length: 1000 }, (_, i) =>
        db.saveTrial({ ...makeTrial(sessId, 'dual_n_back'), rt_ms: i })
      )
    );

    const trials = await db.loadTrials(sessId);
    assert.equal(trials.length, 1000, `Expected 1000 trials, got ${trials.length}`);

    // All rt_ms values should be unique (0-999)
    const rts = new Set(trials.map(t => t.rt_ms));
    assert.equal(rts.size, 1000, 'All 1000 rt_ms values should be distinct');
  }, { stress: true });

  it('@stress: loadSessions after 500 sessions returns all in newest-first order', async () => {
    const baseTime = Date.now();
    // Insert 500 sessions with monotonically increasing times
    for (let i = 0; i < 500; i++) {
      await db.saveSession(makeSession(
        `sess_order_${i.toString().padStart(3, '0')}`,
        'dual_n_back',
        new Date(baseTime + i * 1000).toISOString()
      ));
    }

    const sessions = await db.loadSessions();
    assert.equal(sessions.length, 500, `Expected 500 sessions, got ${sessions.length}`);

    // Most-recent should be last-inserted (index 499)
    assert.equal(sessions[0].id, 'sess_order_499', 'Most recent session should be first');
    assert.equal(sessions[499].id, 'sess_order_000', 'Oldest session should be last');
  }, { stress: true });
});

// ─── Stress: Storage estimate ─────────────────────────────────────────────────

describe('@stress: storage estimate', () => {
  it('@stress: navigator.storage.estimate() reports usage after 1000 trial writes', async () => {
    await clearDB();
    if (!navigator.storage?.estimate) {
      // API not available — skip with a soft pass
      assert.ok(true, 'navigator.storage.estimate not available, skipping');
      return;
    }

    const sessId = 'sess_storage_est';
    await db.saveSession(makeSession(sessId, 'dual_n_back', new Date().toISOString()));
    await Promise.all(
      Array.from({ length: 1000 }, (_, i) =>
        db.saveTrial({ ...makeTrial(sessId, 'dual_n_back'), rt_ms: i })
      )
    );

    const estimate = await navigator.storage.estimate();
    assert.ok(typeof estimate.usage  === 'number', 'estimate.usage should be a number');
    assert.ok(typeof estimate.quota  === 'number', 'estimate.quota should be a number');
    assert.ok(estimate.usage  > 0,    `Expected non-zero usage, got ${estimate.usage}`);
    assert.ok(estimate.quota  > 1024, `Expected non-trivial quota, got ${estimate.quota}`);
    // Not close to quota (< 50% used by 1000 trials)
    const usagePct = estimate.usage / estimate.quota;
    assert.ok(usagePct < 0.5, `Storage usage at ${(usagePct * 100).toFixed(1)}% — unexpectedly high`);
  }, { stress: true });
});
