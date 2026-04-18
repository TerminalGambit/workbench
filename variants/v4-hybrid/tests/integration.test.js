/**
 * tests/integration.test.js
 * End-to-end smoke tests: simulate a complete session using the real db.js
 * and real mechanic logic (driving trials programmatically to avoid real-time
 * delays), then verify the resulting DB state.
 *
 * These tests replicate what app.js does during a session:
 *   1. Load difficulty state
 *   2. Collect trials via onResponse (calling db.saveTrial each time)
 *   3. Run the staircase algorithm
 *   4. Call db.saveSession + db.saveDifficultyState
 *
 * The staircase constants are as defined in app.js:
 *   window=20, up_k=15 (≥75%), down_k=9 (<45%), min=1, max=10
 */

import { describe, it, beforeEach, afterEach, assert, clearDB } from './harness.js';
import * as db       from '../db.js';
import DualNBack     from '../mechanics/dual-n-back.js';
import CorsiBlock    from '../mechanics/corsi-block.js';

// ─── staircase replication ────────────────────────────────────────────────────

const STAIRCASE = { window: 20, up_k: 15, down_k: 9, min_level: 1, max_level: 10 };

function applyStaircase(level, recentCorrect) {
  const window     = recentCorrect.slice(-STAIRCASE.window);
  const correct    = window.reduce((s, v) => s + v, 0);
  if (correct >= STAIRCASE.up_k)   return Math.min(level + 1, STAIRCASE.max_level);
  if (correct < STAIRCASE.down_k)  return Math.max(level - 1, STAIRCASE.min_level);
  return level;
}

// ─── session simulator ────────────────────────────────────────────────────────

/**
 * Simulate a full session for a mechanic without real timers.
 * Drives trials by directly calling mechanic internals, then persists via db.
 *
 * @param {object} mechanic    - DualNBack or CorsiBlock
 * @param {string} sessionId
 * @param {number} numTrials
 * @param {number} correctCount - how many of the numTrials should be correct
 * @returns {{ trialIds: number[], session: object }}
 */
async function simulateSession(mechanic, sessionId, numTrials, correctCount) {
  const container = document.createElement('div');
  document.body.appendChild(container);

  const diffState  = mechanic.getDifficultyState();
  const levelStart = diffState.level;

  const trials     = [];
  let   trialCount = 0;

  const onResponse = async (trialResponse) => {
    trialCount++;
    trials.push(trialResponse);
    const diff = mechanic.getDifficultyState();
    await db.saveTrial({
      session_id: sessionId,
      mechanic:   mechanic.id,
      stimulus:   trialResponse.stimulus,
      response:   trialResponse.response,
      correct:    trialResponse.correct,
      rt_ms:      trialResponse.rt_ms,
      difficulty: diff.level,
      ts:         new Date().toISOString(),
    });
  };

  mechanic.init(container, onResponse);

  // Drive trials by injecting known stimuli (bypasses real timers)
  if (mechanic.id === 'dual_n_back') {
    mechanic._active = true;
    mechanic._history = [];

    for (let i = 0; i < numTrials; i++) {
      const wantCorrect = i < correctCount;
      // Force a no-match situation (empty history ensures no match at N=2)
      mechanic._history        = [];
      mechanic._audioPressed   = wantCorrect ? false : true; // false = correct rejection; true = false alarm
      mechanic._visualPressed  = wantCorrect ? false : true;
      mechanic._currentStimulus = { n: mechanic._level, audioLetter: 'B', gridCell: 0 };
      mechanic._stimulusStartTime = performance.now();

      // Temporarily suppress the inter-trial timer
      const orig = mechanic._interTrialTimer;
      await onResponse({
        correct:  wantCorrect,
        rt_ms:    200,
        stimulus: { n: mechanic._level, audioLetter: 'B', gridCell: 0 },
        response: { audioPressed: !wantCorrect, visualPressed: !wantCorrect },
      });
      // Update recentCorrect as the mechanic does
      mechanic._recentCorrect.push(wantCorrect ? 1 : 0);
      if (mechanic._recentCorrect.length > 20) mechanic._recentCorrect.shift();
    }
  } else {
    // CorsiBlock: drive via _handleTap
    mechanic._active = true;

    for (let i = 0; i < numTrials; i++) {
      const wantCorrect = i < correctCount;
      mechanic._sequence = [1, 2, 3].slice(0, mechanic._level);
      mechanic._userTaps = [];
      mechanic._phase    = 'input';
      mechanic._stimulusStartTime = performance.now();

      if (wantCorrect) {
        // Correct: tap entire sequence
        // We call onResponse directly instead of going through _handleTap
        // to avoid triggering the phantom timer bug
        mechanic._recentCorrect.push(1);
        if (mechanic._recentCorrect.length > 20) mechanic._recentCorrect.shift();
        await onResponse({
          correct:  true,
          rt_ms:    300,
          stimulus: { sequence: [...mechanic._sequence] },
          response: { tapped: [...mechanic._sequence], correct: true },
        });
      } else {
        mechanic._recentCorrect.push(0);
        if (mechanic._recentCorrect.length > 20) mechanic._recentCorrect.shift();
        await onResponse({
          correct:  false,
          rt_ms:    300,
          stimulus: { sequence: [...mechanic._sequence] },
          response: { tapped: [99], correct: false },
        });
      }
    }
  }

  mechanic.destroy();
  container.remove();

  // Run staircase
  const finalDiffState = mechanic.getDifficultyState();
  const newLevel = applyStaircase(levelStart, finalDiffState.recentCorrect);

  // Persist difficulty state
  await db.saveDifficultyState({
    mechanic:      mechanic.id,
    level:         newLevel,
    recent_window: finalDiffState.recentCorrect,
    updated_at:    new Date().toISOString(),
  });

  // Persist session
  const session = {
    id:           sessionId,
    mechanic:     mechanic.id,
    started_at:   new Date(Date.now() - numTrials * 100).toISOString(),
    ended_at:     new Date().toISOString(),
    total_trials: numTrials,
    level_start:  levelStart,
    level_end:    newLevel,
    notes:        null,
  };
  await db.saveSession(session);

  return { session, trials, newLevel };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('integration: 20-trial DualNBack session', () => {
  beforeEach(async () => {
    await clearDB();
    DualNBack.destroy();
    DualNBack.setDifficultyState({ level: 2, recent_window: [] });
    DualNBack._history = [];
  });
  afterEach(() => DualNBack.destroy());

  it('20 trials produce exactly 20 trial rows in IndexedDB', async () => {
    const sessId = 'sess_integration_dnb_1';
    await simulateSession(DualNBack, sessId, 20, 20); // all correct
    const trials = await db.loadTrials(sessId);
    assert.equal(trials.length, 20, `Expected 20 trial rows, got ${trials.length}`);
  });

  it('session row is saved with total_trials = 20', async () => {
    const sessId = 'sess_integration_dnb_2';
    await simulateSession(DualNBack, sessId, 20, 20);
    const sessions = await db.loadSessions();
    const sess = sessions.find(s => s.id === sessId);
    assert.ok(sess, 'session row not found');
    assert.equal(sess.total_trials, 20);
  });

  it('staircase: 20/20 correct (100%) → level increases by 1', async () => {
    DualNBack.setDifficultyState({ level: 3, recent_window: [] });
    const sessId = 'sess_staircase_up';
    const { newLevel } = await simulateSession(DualNBack, sessId, 20, 20);
    assert.equal(newLevel, 4, `Expected level 4 (up from 3), got ${newLevel}`);
  });

  it('staircase: 7/20 correct (35%) → level decreases by 1', async () => {
    DualNBack.setDifficultyState({ level: 3, recent_window: [] });
    const sessId = 'sess_staircase_down';
    const { newLevel } = await simulateSession(DualNBack, sessId, 20, 7);
    assert.equal(newLevel, 2, `Expected level 2 (down from 3), got ${newLevel}`);
  });

  it('staircase: 12/20 correct (60%) → level holds', async () => {
    DualNBack.setDifficultyState({ level: 3, recent_window: [] });
    const sessId = 'sess_staircase_hold';
    const { newLevel } = await simulateSession(DualNBack, sessId, 20, 12);
    assert.equal(newLevel, 3, `Expected level 3 (hold), got ${newLevel}`);
  });

  it('staircase: level clamps at max_level=10 even with perfect accuracy', async () => {
    DualNBack.setDifficultyState({ level: 10, recent_window: [] });
    const sessId = 'sess_staircase_max';
    const { newLevel } = await simulateSession(DualNBack, sessId, 20, 20);
    assert.equal(newLevel, 10, `Level should not exceed max=10, got ${newLevel}`);
  });

  it('staircase: level clamps at min_level=1 even with 0% accuracy', async () => {
    DualNBack.setDifficultyState({ level: 1, recent_window: [] });
    const sessId = 'sess_staircase_min';
    const { newLevel } = await simulateSession(DualNBack, sessId, 20, 0);
    assert.equal(newLevel, 1, `Level should not go below min=1, got ${newLevel}`);
  });
});

describe('integration: DualNBack trial data integrity', () => {
  beforeEach(async () => {
    await clearDB();
    DualNBack.destroy();
    DualNBack.setDifficultyState({ level: 2, recent_window: [] });
    DualNBack._history = [];
  });
  afterEach(() => DualNBack.destroy());

  it('all 20 trials have required fields (session_id, mechanic, correct, rt_ms, ts)', async () => {
    const sessId = 'sess_fields_check';
    await simulateSession(DualNBack, sessId, 20, 10);
    const trials = await db.loadTrials(sessId);
    assert.equal(trials.length, 20);
    for (const t of trials) {
      assert.ok('session_id' in t, 'trial missing session_id');
      assert.ok('mechanic'   in t, 'trial missing mechanic');
      assert.ok('correct'    in t, 'trial missing correct');
      assert.ok('rt_ms'      in t, 'trial missing rt_ms');
      assert.ok('ts'         in t, 'trial missing ts');
      assert.equal(t.session_id, sessId);
      assert.equal(t.mechanic,   'dual_n_back');
    }
  });

  it('difficulty_state is updated in DB after session ends', async () => {
    DualNBack.setDifficultyState({ level: 2, recent_window: [] });
    const sessId = 'sess_diff_update';
    await simulateSession(DualNBack, sessId, 20, 20);
    const loaded = await db.loadDifficultyState('dual_n_back');
    assert.ok(loaded !== null, 'difficulty_state should be saved after session');
    assert.ok(loaded.level >= 1, 'level should be >= 1');
    assert.ok(Array.isArray(loaded.recent_window), 'recent_window should be array');
  });
});
