# Workbench — Interface Specification

> Cognitive training harness. Vanilla HTML/CSS/JS, no build step. Open by double-click.  
> Version: 0.1 · Date: 2026-04-18

---

## 1. Goals and non-goals

**Goals**
- Train working memory (dual N-back) and spatial working memory (Corsi block) with adaptive difficulty.
- Persist every trial to local IndexedDB; no network, no accounts.
- Let Jack add a new mechanic in one file with zero changes to the harness.
- Theme (colours, type scale) swappable with a CSS variable overwrite; nothing else changes.

**Non-goals**
- Cloud sync, accounts, social features.
- React, TypeScript, bundlers, node_modules.
- General-purpose brain-training claims — this is for one user who knows the evidence.

---

## 2. File layout

```
workbench/
  index.html          ← single entry point; all screens live here as hidden divs
  styles.css          ← design tokens + layout; no logic
  app.js              ← harness: router, session management, bandit, storage API calls
  db.js               ← IndexedDB wrapper (exported module)
  mechanics/
    dual-n-back.js    ← Mechanic plugin (day 1)
    corsi-block.js    ← Mechanic plugin (day 1)
  variants/           ← optional theme overrides (just a CSS file each)
```

Load order in `index.html`:

```html
<script type="module" src="app.js"></script>
```

`app.js` statically imports `db.js` and dynamically imports each mechanic file.  
No other scripts. No CDN. Everything runs file://.

---

## 3. Screens

Four screens, all present in the DOM as `<section id="screen-*">`. The router
shows exactly one at a time by toggling a `hidden` attribute.

### 3.1 Home

Pick a mechanic or let the bandit choose; see per-mechanic stats at a glance.

```
┌────────────────────────────────────────────────────────────┐
│  WORKBENCH                                         [stats] │
│                                                            │
│  ┌──────────────────────┐  ┌──────────────────────────┐   │
│  │  Dual N-Back         │  │  Corsi Block             │   │
│  │  Level 3 · 74% acc   │  │  Level 4 · 61% acc       │   │
│  │  Last played 1h ago  │  │  Last played 3d ago      │   │
│  │      [Play]          │  │      [Play]              │   │
│  └──────────────────────┘  └──────────────────────────┘   │
│                                                            │
│          ┌────────────────────────────────┐                │
│          │   Bandit choice: Corsi Block   │                │
│          │         [Start Session]        │                │
│          └────────────────────────────────┘                │
│                                                            │
│  [History]                             Streak: 4 days 🔥   │
└────────────────────────────────────────────────────────────┘
```

- Mechanic cards are generated at runtime from the registered plugin list.
- Bandit recommendation updates on every page load.
- `[History]` → history screen. `[stats]` small icon → same.
- `[Show intro]` link (bottom-left, `var(--color-text-muted)`) → re-runs the onboarding walkthrough without resetting data. See §10.4.

### 3.2 Session

Active play. The mechanic owns this area entirely via `init(container, onResponse)`.

```
┌────────────────────────────────────────────────────────────┐
│  ← Back      Dual N-Back · Level 3          Trial 8 / 20  │
│  ─────────────────────────────────────────────────────────  │
│                                                            │
│                  [mechanic renders here]                   │
│                                                            │
│  ─────────────────────────────────────────────────────────  │
│  Correct: 5  ·  Wrong: 2  ·  Missed: 1         [End]      │
└────────────────────────────────────────────────────────────┘
```

- `← Back` calls `mechanic.destroy()`, discards the partial session, returns home.
- The harness calls `mechanic.init(containerEl, onResponse)` once on entry.
- After each `onResponse` call, the harness writes a `Trial` row and updates the live scoreboard.
- At `totalTrials` (configurable per mechanic, default 20), the harness calls `mechanic.destroy()` and routes to results.

### 3.3 Results

Session summary shown immediately after a session ends.

```
┌────────────────────────────────────────────────────────────┐
│                     Session Complete                       │
│                                                            │
│  Mechanic: Dual N-Back                                     │
│  Level: 3 → 4  (↑ levelled up)                           │
│                                                            │
│  Accuracy    75%  ████████████░░░░                        │
│  Mean RT     842 ms                                        │
│  Trials      20                                            │
│                                                            │
│  [Play Again]          [Home]          [History]           │
└────────────────────────────────────────────────────────────┘
```

- Level change annotated: ↑ / ↓ / — based on staircase outcome.
- No animations required. Static render from the session object.

### 3.4 History

Past sessions, most-recent first, grouped by date.

```
┌────────────────────────────────────────────────────────────┐
│  ← Home                           History                  │
│                                                            │
│  Today                                                     │
│    09:14  Dual N-Back  L3  20 trials  75%  842 ms avg     │
│                                                            │
│  Yesterday                                                 │
│    18:42  Corsi Block  L4  20 trials  60%  1120 ms avg    │
│    17:55  Dual N-Back  L2  20 trials  85%  790 ms avg     │
│                                                            │
│  Apr 16                                                    │
│    20:11  Corsi Block  L3  20 trials  70%  980 ms avg     │
│                                                            │
└────────────────────────────────────────────────────────────┘
```

- Clicking a row shows a trial-level breakdown (expandable inline).
- No pagination. Render all rows; virtual scroll is unnecessary for personal use.

---

## 4. Mechanic plugin interface

Each mechanic is a plain JS module that exports a single object conforming to
this contract. The harness does the rest.

```js
/**
 * @typedef {Object} TrialResponse
 * @property {boolean} correct      - Whether the user's response was correct.
 * @property {number}  rt_ms        - Reaction time in milliseconds from stimulus onset.
 * @property {*}       response     - Raw user input (mechanic-defined shape).
 * @property {*}       stimulus     - The stimulus shown (mechanic-defined shape).
 * @property {boolean} [missed]     - true when the user did not respond within the mechanics response window AND a response was expected (e.g., a Dual N-Back trial with a position or letter match). Distinguishes wrong-by-omission from wrong-by-commission. Undefined when the concept does not apply to the mechanic (e.g., Corsi Block is a reproduction task, not a detection task).
 */

/**
 * @typedef {Object} DifficultyState
 * @property {number} level              - Current difficulty level (1-based integer).
 * @property {number[]} recentCorrect    - 1/0 for last M trials (oldest first).
 */

/**
 * @typedef {Object} Mechanic
 * @property {string}   id          - Unique snake_case identifier e.g. "dual_n_back".
 * @property {string}   name        - Display name e.g. "Dual N-Back".
 * @property {string}   description - One sentence shown on the home card.
 * @property {number}   trialsPerSession - Default number of trials per session.
 *
 * @property {function(HTMLElement, function(TrialResponse): void): void} init
 *   Mount the mechanic into `container`. Call `onResponse(trial)` after each
 *   user response. Do not modify DOM outside `container`. Must be idempotent:
 *   calling init twice on the same container is safe (destroy is called first).
 *
 * @property {function(): void} destroy
 *   Unmount: clear timers, remove event listeners, empty `container`.
 *   Called before navigation away and before re-init.
 *
 * @property {function(): DifficultyState} getDifficultyState
 *   Return current level and recent-trial window so the harness can
 *   (a) display it and (b) persist it to DifficultyState in IndexedDB.
 *   Must be callable at any time, including between trials.
 *
 * @property {function(DifficultyState): void} setDifficultyState
 *   Restore persisted state when resuming. Called once before `init`,
 *   only if a prior DifficultyState row exists for this mechanic.
 */
```

### 4.1 Registration

In `app.js`:

```js
import DualNBack from './mechanics/dual-n-back.js';
import CorsiBlock from './mechanics/corsi-block.js';

const MECHANICS = [DualNBack, CorsiBlock];
```

Add a new mechanic: write one file, add one import line. No other change.

### 4.2 Day-1 plugins

**`dual-n-back.js`**
- Presents a 3×3 grid cell (visual) and a spoken letter (audio via `SpeechSynthesisUtterance`) simultaneously, once every 2500 ms.
- User presses `A` (audio match) and/or `L` (visual match) before next stimulus.
- Difficulty level = N. Default start: N=2.
- `stimulus` shape: `{ n, audioLetter, gridCell }` (0-indexed, 0–8).
- `response` shape: `{ audioPressed: bool, visualPressed: bool }`.

**`corsi-block.js`**
- Renders a 4×4 grid of blocks. Flashes a sequence of K blocks in order (500 ms on, 400 ms off).
- User taps the blocks back in order. Wrong tap ends the reproduction phase immediately.
- Difficulty level = K (sequence length). Default start: K=3.
- `stimulus` shape: `{ sequence: number[] }` (cell indices 0-15).
- `response` shape: `{ tapped: number[], correct: bool }`.

---

## 5. Storage — IndexedDB schema

Module: `db.js`. Exported as a singleton via a top-level `await openDB()` call.
All public methods return Promises. Zero dependencies.

### 5.1 Object stores

**`sessions`**
```
keyPath: "id"          (string, e.g. "sess_2026-04-18T09-14-00")
  id            string
  mechanic      string
  started_at    ISO string
  ended_at      ISO string
  total_trials  number
  level_start   number
  level_end     number
  notes         string | null
```

**`trials`**
```
keyPath: "id"          (auto-increment integer)
indexes: ["session_id", "mechanic"]
  id            number
  session_id    string
  mechanic      string
  stimulus      object   (mechanic-defined)
  response      object   (mechanic-defined)
  correct       boolean
  rt_ms         number
  difficulty    number
  ts            ISO string
```

**`stimuli`**  *(reserved for future spaced-retrieval scheduling)*
```
keyPath: "id"
  id            string
  mechanic      string
  payload       object
  first_seen    ISO string
  last_seen     ISO string
  srs_state     object | null
```

**`difficulty_state`**
```
keyPath: "mechanic"    (one row per mechanic, upserted)
  mechanic      string
  level         number
  recent_window number[]   (1/0 array, last M trials)
  updated_at    ISO string
```

**`meta`**
```
keyPath: "key"
  key           string   (e.g. "onboarding_completed")
  value         *        (boolean | string | number)
```
Stores app-level flags. The onboarding walkthrough writes
`{ key: "onboarding_completed", value: true }` here on first completion or skip.
See §10.1.

### 5.2 Public API (`db.js` exports)

```js
/** Save a completed session. Returns the session id. */
export async function saveSession(session: SessionRow): Promise<string>

/** Append a trial. Returns the auto-incremented id. */
export async function saveTrial(trial: Omit<TrialRow, 'id'>): Promise<number>

/** Upsert difficulty state for one mechanic. */
export async function saveDifficultyState(state: DifficultyStateRow): Promise<void>

/** Load difficulty state for one mechanic. Returns null if none. */
export async function loadDifficultyState(mechanic: string): Promise<DifficultyStateRow|null>

/** Load all sessions, most-recent first. */
export async function loadSessions(): Promise<SessionRow[]>

/** Load all trials for a session. */
export async function loadTrials(sessionId: string): Promise<TrialRow[]>

/** Per-mechanic summary: last 30 days accuracy + mean RT + current level. */
export async function loadMechanicSummary(mechanic: string): Promise<MechanicSummary>

/** Read a meta flag by key. Returns null if not set. */
export async function getMeta(key: string): Promise<* | null>

/** Write a meta flag. */
export async function setMeta(key: string, value: *): Promise<void>
```

No raw IndexedDB calls outside `db.js`.

---

## 6. Adaptive difficulty

### 6.1 Staircase with hysteresis (per-mechanic)

Parameters (constants in `app.js`, tunable):

```js
const STAIRCASE = {
  window:    20,   // M — trial window to evaluate
  up_k:      15,   // pass ≥ K/M → level up   (75%)
  down_k:     9,   // pass < K/M → level down  (45%)
  min_level:  1,
  max_level: 10,
};
```

Algorithm runs in `app.js` after every session ends, before saving `DifficultyState`:

```
correct_in_window = sum(recent_window[-M:])
if correct_in_window >= up_k  → level = min(level + 1, max_level)
if correct_in_window < down_k → level = max(level - 1, min_level)
// otherwise: hold
```

The mechanic receives the new level via `setDifficultyState` before the next session.

### 6.2 ε-greedy bandit (across mechanics)

Runs in `app.js` at home-screen load to produce the "Bandit choice" recommendation.

**Reward signal:** accuracy improvement rate — for each mechanic, `Δacc = acc_last_session - acc_prev_session`. Initialise to 0 if fewer than 2 sessions.

**Action:** select which mechanic to suggest next.

```js
const EPSILON = 0.2;

function banditChoice(mechanics, summaries) {
  if (Math.random() < EPSILON) {
    return mechanics[Math.floor(Math.random() * mechanics.length)];
  }
  return mechanics.reduce((best, m) =>
    summaries[m.id].delta_acc > summaries[best.id].delta_acc ? m : best
  );
}
```

The bandit recommendation is advisory only — the user always picks manually if they prefer.

---

## 7. Visual contract

All design decisions live in `styles.css` as CSS custom properties. **No hardcoded
colours, font sizes, or spacing values anywhere in `index.html` or `*.js` files.**
A theme variant is a single CSS file that re-declares these tokens and nothing else.

### 7.1 Tokens

```css
:root {
  /* Colour */
  --color-bg:           #0f0f13;
  --color-surface:      #1a1a23;
  --color-border:       #2e2e3a;
  --color-primary:      #7c6af7;   /* accent */
  --color-primary-dim:  #3d3480;
  --color-on-primary:   #ffffff;
  --color-text:         #e8e8f0;
  --color-text-muted:   #7a7a9a;
  --color-success:      #4ade80;
  --color-error:        #f87171;

  /* Typography */
  --font-family:        'Courier New', Courier, monospace;
  --font-size-base:     16px;
  --font-size-sm:       13px;
  --font-size-lg:       20px;
  --font-size-xl:       28px;
  --line-height:        1.5;

  /* Spacing (8-pt grid) */
  --space-1:  4px;
  --space-2:  8px;
  --space-3:  16px;
  --space-4:  24px;
  --space-5:  32px;
  --space-6:  48px;

  /* Radius */
  --radius-sm:  4px;
  --radius-md:  8px;
  --radius-lg:  16px;

  /* Motion */
  --transition-fast: 120ms ease;
  --transition-base: 220ms ease;
}
```

### 7.2 Layout rules

- Max content width: `720px`, centered.
- Single-column layout on all screens. No flexbox gymnastics beyond centering.
- Mechanic cards on home: CSS grid, `repeat(auto-fill, minmax(280px, 1fr))`.
- No media queries required for personal desktop use. A single breakpoint at 480px is optional.

### 7.3 Variant contract

To create a "light" variant:

```css
/* variants/light.css — this is ALL that changes */
:root {
  --color-bg:      #f5f5fa;
  --color-surface: #ffffff;
  --color-text:    #1a1a23;
  /* ... etc */
}
```

Load it by swapping the `<link>` tag in `index.html`. Nothing else changes.

---

## 8. Harness responsibilities (`app.js`)

1. **Router** — manages `hidden` attribute on `<section id="screen-*">`. No URL changes (file:// has no history API quirks to fight).
2. **Session lifecycle** — creates session id, calls `mechanic.init`, collects `TrialResponse` callbacks, calls `db.saveTrial` on each, calls `mechanic.destroy` at end.
3. **Staircase** — runs after session end; calls `db.saveDifficultyState`.
4. **Bandit** — runs on home render; populates the recommendation widget.
5. **Home card render** — reads `MECHANICS` array and `db.loadMechanicSummary` per mechanic; stamps cards into DOM.
6. **History render** — reads `db.loadSessions`; groups by date; stamps rows.

`app.js` does **not** know the internal logic of any mechanic. It only calls the four interface methods.

---

## 9. What a mechanic must NOT do

- Modify DOM outside its `container` element.
- Read or write IndexedDB directly (use the `onResponse` callback; the harness persists).
- Import from `app.js` or `db.js` (dependency inversion — the harness depends on mechanics, not the reverse).
- Use `alert`, `prompt`, or `confirm`.
- Make network requests.

---

## 10. Onboarding Walkthrough

### 10.1 When it fires

On every page load, `app.js` calls `getMeta("onboarding_completed")`. If the
result is falsy, the walkthrough modal launches automatically over the Home
screen. On first completion or skip, `setMeta("onboarding_completed", true)`
is called once and never reset. Flag lives in the **`meta`** store (§5.1).

### 10.2 Five-step modal — canonical copy

Copy is fixed across all variants; only visual tokens diverge (§7.3).

**Step 1 — What is Workbench?**
> Workbench is personal cognitive training software. It presents narrow,
> evidence-adjacent tasks at adaptive difficulty and records every trial
> locally. There are no accounts, no cloud, and no claims beyond what the
> research actually supports.

**Step 2 — Dual N-Back**
> Each trial shows a grid-cell highlight and plays a spoken letter
> simultaneously. Indicate when the *current* item matches what appeared N
> trials ago — separately for position and letter. It trains working memory.
> Honest caveat: it trains *this task* well; transfer to general IQ is
> contested in the literature.

**Step 3 — Corsi Block**
> A sequence of grid squares lights up one at a time. Reproduce the sequence
> in order by tapping the squares. It trains spatial working memory.

**Step 4 — Adaptive Difficulty + Bandit**
> Each mechanic uses a staircase: level up when you hit ≥75% over the last 20
> trials, level down below 45%. An ε-greedy bandit (ε=0.2, 20% exploration)
> suggests which mechanic to train next — favouring what's improving fastest
> while still sampling everything.

**Step 5 — Your data stays here**
> All trial data lives in IndexedDB in your browser — local-only, no network
> calls, no accounts, no telemetry. Clearing your browser data is the only
> way to lose it.

### 10.3 Modal UX

```
┌──────────────────────────────────────────────┐
│  ● ○ ○ ○ ○                        [Skip]     │
│                                              │
│  What is Workbench?                          │
│                                              │
│  Workbench is personal cognitive…            │
│                                              │
│  [Back]                          [Next →]    │
└──────────────────────────────────────────────┘
```

- **Progress:** five dots; filled = current step (1-based, left to right).
- **Buttons:** Back (disabled on step 1), Skip (all steps), Next (steps 1–4),
  Start (step 5 — primary action).
- **Escape** skips the walkthrough (equivalent to Skip).
- **Click outside dialog** does NOT dismiss — too easy to misfire mid-read.
- **Focus trap:** Tab/Shift-Tab cycles only within the dialog. On close, focus
  returns to the previously-focused element.

### 10.4 Revisitable

Home screen has a small `[Show intro]` link (bottom-left,
`var(--color-text-muted)`). Clicking it re-runs the walkthrough without
clearing any data. The `onboarding_completed` flag is NOT reset on manual
re-runs; it is written only once, on first completion or skip.

### 10.5 Accessibility

- `role="dialog"`, `aria-modal="true"` on the overlay container.
- `aria-labelledby` → step title `<h2>`.
- `aria-describedby` → step body `<p>`.
- Focus trap active while modal is open; released and focus restored on close.
- Step transitions announced via a visually-hidden `aria-live="polite"` region.
- Full keyboard navigation: Tab, Shift-Tab, Enter (primary button), Escape (skip).

### 10.6 Variant divergence contract

Onboarding copy (§10.2) is identical across variants. The structural skeleton
— progress-dots row, `<h2>` title, `<p>` body, button row — is fixed. Only
CSS token values (colors, typography, borders, spacing, motion) diverge.
See §7.3 for the full token list.

---

## 11. Open questions (decide before coding)

1. **Audio for dual N-back** — `SpeechSynthesisUtterance` works offline but varies by OS voice. Acceptable for personal use; note it in the mechanic file.
2. **Trial count per session** — 20 is a default. Expose `trialsPerSession` in the plugin interface so each mechanic can set its own default.
3. **Streak logic** — count calendar days with ≥ 1 completed session. Compute at home render from `loadSessions()`; no separate table.
4. **Max history depth** — no limit. IndexedDB handles thousands of rows without issue.

---

*End of spec. Total lines: ~400. Build order: `db.js` → `mechanics/corsi-block.js` → `mechanics/dual-n-back.js` → `app.js` → `index.html` → `styles.css`.*
