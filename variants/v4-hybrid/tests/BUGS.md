# Workbench v4-hybrid — Bug Report

Found during test-suite authorship. None of the bugs below are fixed here —
this file is purely diagnostic. All bugs are confirmed by reading the source
code; failing tests are marked.

---

## Fixed

- **Bug #1 (CorsiBlock phantom timer)** — Added `_active` flag mirroring DualNBack. Guard inserted at `_finishTrial` immediately after `onResponse`. The previously-failing regression test is renamed and now passes.
- **Bug #2 (score-missed counter)** — Added optional `missed?: boolean` to TrialResponse (SPEC §4.2). DualNBack emits `missed: true` on window-expiry when a match existed. `app.js` now filters on `t.missed` and updates the `#score-missed` DOM node. New regression test covers the DualNBack emit path. Corsi unchanged — the concept does not apply to reproduction tasks.

---

## Bug #1 — CorsiBlock: phantom `_startTrial` timer after `destroy()` in `onResponse`

**Severity:** Medium  
**File:** `mechanics/corsi-block.js`, `_finishTrial()` (lines 195–223)

**What is broken:**

In `_finishTrial()`, the next trial is scheduled *unconditionally* after
`onResponse` returns:

```js
if (this._onResponse) {
  this._onResponse({...});       // ← harness calls destroy() here on last trial
}
// destroy() has now cleared _timers and emptied the container
const t = setTimeout(() => this._startTrial(), 900);  // ← this still runs!
this._timers.push(t);            // ← phantom timer added to now-empty array
```

`DualNBack` correctly prevents this with a guard immediately after
`onResponse`:

```js
if (!this._active) return;   // DualNBack has this; CorsiBlock does not
```

**Effect:** 900 ms after a session ends, `_startTrial()` is called on a
container whose `innerHTML` was cleared by `destroy()`. All `querySelector`
calls return `null`, so no crash occurs, but:
- Phantom `setTimeout` chains continue until `_displaySequence` finishes
  one complete phantom trial (then stop because `_handleTap` is never called).
- If `init()` is called within the 900 ms window, the phantom timer is
  cleared by `destroy()` inside `init()` — so the race window is narrow but
  real.
- `_timers` ends up with a non-empty array after `destroy()` was called,
  which is a correctness violation.

**Steps to reproduce:**

1. Open the app, start a Corsi Block session.
2. Complete 20 trials (session ends, `mechanic.destroy()` is called from
   `app.js`).
3. Wait ~1 second.
4. Observe in DevTools: `CorsiBlock._timers.length === 1` after destroy.

**Test that catches it:**

`mechanics.test.js` → suite  
`"CorsiBlock: BUG — phantom timer after destroy() in onResponse"` →  
`"FAILS (demonstrates Bug #1): destroy() inside onResponse leaves orphan timer in _timers"`

This test **will FAIL** (as expected — it demonstrates the bug).

**Suggested fix (one sentence):**

Add an `_active` boolean flag to `CorsiBlock` (mirroring `DualNBack`) and
check `if (!this._active) return;` immediately after calling `onResponse` in
`_finishTrial`, before the `setTimeout(() => this._startTrial(), 900)` line.

---

## Bug #2 — `score-missed` scoreboard counter is never updated

**Severity:** Low–Medium (UI correctness)  
**File:** `app.js`, `onResponse` handler inside `startSession()` (lines 392–396)

**What is broken:**

SPEC §3.2 specifies three scoreboard counters: `Correct · Wrong · Missed`.  
The session scoreboard's "Missed" display (`#score-missed`) is initialised to
`0` when a session starts but is never updated during the session:

```js
// app.js — onResponse inner function
const correct = sessionTrials.filter((t) =>  t.correct).length;
const wrong   = sessionTrials.filter((t) => !t.correct).length;
setEl('score-correct', correct);
setEl('score-wrong',   wrong);
setEl('session-trial-current', trialCount);
// score-missed is never set here (or anywhere else after init)
```

For Dual N-Back, "missed" means the user did not press the matching key when a
match existed. These are currently lumped into `wrong` with no separate count.
The `TrialResponse` object does not include a separate `missed` field either,
so the data is lost.

**Steps to reproduce:**

1. Start a Dual N-Back session.
2. Intentionally miss several matches (do not press A or L when you should).
3. Observe the "Missed" counter — it stays at 0 regardless of actual misses.

**Test that catches it:**

This bug lives in `app.js`'s session orchestration code which is not directly
importable. A DOM-level test would require loading `app.js` with its full
bootstrapping side-effects. The bug is documented here rather than in a
currently-failing test, because writing a clean unit test for it would require
either an iframe approach or extracting `app.js`'s session logic into a
testable module.

**Suggested fix (one sentence):**

Add a `missed` field to `TrialResponse` (set to `true` when a match existed
but the user did not respond), update `app.js`'s `onResponse` to filter on
`t.missed`, and call `setEl('score-missed', missedCount)`.

---

## Bug #3 — `getMeta` returns `null` for a stored `false` value

**Severity:** Low (edge case)  
**File:** `db.js`, `getMeta()` (line 192)

**What is broken:**

```js
req.onsuccess = (e) => resolve(e.target.result ? e.target.result.value : null);
```

**Analysis:** `e.target.result` is the IDB record object `{ key, value }`.
A non-null object is *always* truthy, regardless of what `value` contains.
This means `getMeta` correctly returns `false` when `value === false` (the
record object itself is truthy). **This is actually NOT a bug.**

The test `"getMeta returns null for false-y value FALSE"` in `db.test.js`
verifies this correctly: it expects `false` and the implementation delivers
`false`.

*Status: Confirmed non-bug after deeper analysis. Test passes.*

---

## Bug #4 — Session ID collision risk under high-speed replay

**Severity:** Very Low (cosmetic / theoretical)  
**File:** `app.js`, `startSession()` (line 343)

**What is broken:**

```js
const sessionId = `sess_${new Date().toISOString().replace(/[:.]/g, '-')}`;
```

ISO string resolution is millisecond-level. If two sessions start within the
same millisecond (only possible programmatically), they get the same ID. Since
`saveSession` uses `put` (upsert), the second session overwrites the first
silently.

**Steps to reproduce:**

1. Call `startSession()` twice in the same millisecond (not possible manually;
   only via automated testing with artificial time control).

**Test that catches it:**

`db.test.js` → `"saveSession is idempotent (put semantics: same id overwrites)"`.  
This test documents the overwrite behaviour but does not assert it as a
failure, since upsert is the intentional behaviour. The *collision* is
classified as a bug because data loss is silent.

**Suggested fix (one sentence):**

Append a short random suffix to the session ID, e.g.  
`sess_${new Date().toISOString().replace(/[:.]/g, '-')}_${Math.random().toString(36).slice(2, 7)}`.

---

## Bug #5 — CorsiBlock `_timers` array grows without trimming during long sessions

**Severity:** Very Low (memory)  
**File:** `mechanics/corsi-block.js`, `_finishTrial()` and `_displaySequence()`

**What is broken:**

Every timer created during a session is appended to `this._timers` but never
removed after it fires. Over a 20-trial session at level 5, the array
accumulates:

- Per trial: `1 initial lead-in + (K flash-on + K flash-off + 1 input-enable)` timers
- At level 5: `1 + 11 + (up to 5 tap confirmations)` ≈ 17 timer IDs per trial
- Over 20 trials: ~340 stale integer IDs in the array

These are harmless (fired timers, clearTimeout on an already-fired ID is a
no-op), but it is a memory concern for very long sessions or sessions where
`destroy()` is not called between trials.

**Steps to reproduce:**

1. Complete a Corsi Block session. After the session ends, inspect
   `CorsiBlock._timers.length` in DevTools — it will be large.

**Test that catches it:**

Not covered by a dedicated test (low severity; no functional impact).

**Suggested fix (one sentence):**

After each timer fires, remove its ID from `_timers` using a wrapper, or
simply `_timers = []` at the start of each new trial in `_startTrial()`.

---

*End of BUGS.md. Five issues found; two are confirmed functional bugs (#1, #2);
one is a theoretical data-loss edge case (#4); one was invalidated on closer
inspection (#3); one is a minor memory concern (#5).*
