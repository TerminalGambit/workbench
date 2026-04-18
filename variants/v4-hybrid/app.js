// app.js — Workbench v4-hybrid harness
// Responsibilities: router, session lifecycle, staircase, bandit, onboarding controller.
// Does NOT know the internal logic of any mechanic — only calls the 4 interface methods.

import * as db from './db.js';

// iOS Safari SpeechSynthesis requires a user-gesture warm-up before any
// subsequent speechSynthesis.speak() calls will actually fire audio.
let __speechWarmedUp = false;
import DualNBack  from './mechanics/dual-n-back.js';
import CorsiBlock from './mechanics/corsi-block.js';

// ─────────────────────────────────────────────── registered mechanics

const MECHANICS = [DualNBack, CorsiBlock];

// ─────────────────────────────────────────────── adaptive difficulty

const STAIRCASE = {
  window:    20,  // M — trial window size
  up_k:      15,  // ≥ 15/20 correct (75%) → level up
  down_k:     9,  // < 9/20 correct  (45%) → level down
  min_level:  1,
  max_level: 10,
};

// ─────────────────────────────────────────────── bandit

const EPSILON = 0.2;

function banditChoice(mechanics, summaries) {
  if (Math.random() < EPSILON) {
    return mechanics[Math.floor(Math.random() * mechanics.length)];
  }
  return mechanics.reduce((best, m) =>
    summaries[m.id].delta_acc > summaries[best.id].delta_acc ? m : best
  );
}

// ─────────────────────────────────────────────── onboarding (§10)

// Canonical step copy from SPEC §10.2 — fixed across all variants.
const ONBOARDING_STEPS = [
  {
    title: 'What is Workbench?',
    body: 'Workbench is personal cognitive training software. It presents narrow, evidence-adjacent tasks at adaptive difficulty and records every trial locally. There are no accounts, no cloud, and no claims beyond what the research actually supports.',
  },
  {
    title: 'Dual N-Back',
    body: 'Each trial shows a grid-cell highlight and plays a spoken letter simultaneously. Indicate when the current item matches what appeared N trials ago — separately for position and letter. It trains working memory. Honest caveat: it trains this task well; transfer to general IQ is contested in the literature.',
  },
  {
    title: 'Corsi Block',
    body: 'A sequence of grid squares lights up one at a time. Reproduce the sequence in order by tapping the squares. It trains spatial working memory.',
  },
  {
    title: 'Adaptive Difficulty + Bandit',
    body: 'Each mechanic uses a staircase: level up when you hit ≥75% over the last 20 trials, level down below 45%. An ε-greedy bandit (ε=0.2, 20% exploration) suggests which mechanic to train next — favouring what\'s improving fastest while still sampling everything.',
  },
  {
    title: 'Your data stays here',
    body: 'All trial data lives in IndexedDB in your browser — local-only, no network calls, no accounts, no telemetry. Clearing your browser data is the only way to lose it.',
  },
];

let _obStep         = 0;
let _obIsFirstRun   = false;  // true only on automatic first-visit launch
let _obPrevFocus    = null;
let _obTrapHandler  = null;

/** Called at page load — fires modal if onboarding_completed is not set. */
async function checkOnboarding() {
  const completed = await db.getMeta('onboarding_completed');
  if (!completed) {
    _obIsFirstRun = true;
    _showOnboarding();
  }
}

/** Open the onboarding modal from step 1. */
function _showOnboarding() {
  _obStep      = 0;
  _obPrevFocus = document.activeElement;
  _renderObStep();
  const overlay = document.getElementById('onboarding-overlay');
  if (overlay) overlay.hidden = false;
  _installFocusTrap();
}

/** Render the current step into the modal DOM. */
function _renderObStep() {
  const step  = ONBOARDING_STEPS[_obStep];
  const total = ONBOARDING_STEPS.length;

  setEl('onboarding-title', step.title);
  setEl('onboarding-body',  step.body);

  // Progress dots — hard squares, filled = current step (0-based index)
  const dotsEl = document.getElementById('onboarding-dots');
  if (dotsEl) {
    dotsEl.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const dot = document.createElement('span');
      dot.className    = 'ob-dot' + (i === _obStep ? ' ob-dot--active' : '');
      dot.setAttribute('aria-hidden', 'true');
      dotsEl.appendChild(dot);
    }
  }

  // Back button — disabled on step 1
  const backBtn = document.getElementById('onboarding-back');
  if (backBtn) backBtn.disabled = (_obStep === 0);

  // Next / Start button
  const nextBtn = document.getElementById('onboarding-next');
  if (nextBtn) nextBtn.textContent = (_obStep === total - 1) ? 'Start' : 'Next →';

  // Announce transition for screen readers
  setEl('onboarding-live', `Step ${_obStep + 1} of ${total}: ${step.title}`);
}

/** Close the modal and, on first run only, persist the flag. */
async function _closeOnboarding() {
  const overlay = document.getElementById('onboarding-overlay');
  if (overlay) overlay.hidden = true;
  _releaseFocusTrap();
  if (_obPrevFocus && typeof _obPrevFocus.focus === 'function') {
    _obPrevFocus.focus();
  }
  // Flag written ONCE — on first completion or skip (§10.4)
  if (_obIsFirstRun) {
    _obIsFirstRun = false;
    await db.setMeta('onboarding_completed', true);
  }
}

/** Trap focus inside the dialog; handle Escape → skip. */
function _installFocusTrap() {
  const overlay = document.getElementById('onboarding-overlay');
  if (!overlay) return;

  // Move focus to the first interactive element after paint
  requestAnimationFrame(() => {
    const focusable = _focusableIn(overlay);
    if (focusable.length) focusable[0].focus();
  });

  _obTrapHandler = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      _closeOnboarding();
      return;
    }
    if (e.key === 'Tab') {
      const focusable = _focusableIn(overlay);
      const first     = focusable[0];
      const last      = focusable[focusable.length - 1];
      if (!first) return;
      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
  };
  document.addEventListener('keydown', _obTrapHandler);
}

function _releaseFocusTrap() {
  if (_obTrapHandler) {
    document.removeEventListener('keydown', _obTrapHandler);
    _obTrapHandler = null;
  }
}

function _focusableIn(el) {
  return [
    ...el.querySelectorAll(
      'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), ' +
      'textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
    ),
  ];
}

// ─────────────────────────────────────────────── onboarding button listeners

document.getElementById('onboarding-skip')?.addEventListener('click', _closeOnboarding);

document.getElementById('onboarding-back')?.addEventListener('click', () => {
  if (_obStep > 0) {
    _obStep--;
    _renderObStep();
  }
});

document.getElementById('onboarding-next')?.addEventListener('click', async () => {
  if (_obStep < ONBOARDING_STEPS.length - 1) {
    _obStep++;
    _renderObStep();
  } else {
    await _closeOnboarding();
  }
});

// [Show intro] — re-runs walkthrough without clearing data (§10.4).
// onboarding_completed flag is NOT reset on manual re-runs.
document.getElementById('btn-show-intro')?.addEventListener('click', () => {
  _obIsFirstRun = false;  // manual re-run: don't write meta on close
  _showOnboarding();
});

// ─────────────────────────────────────────────── session state (module-level)

let currentSession  = null;
let currentMechanic = null;
let trialCount      = 0;
let sessionTrials   = [];
let sessionEnded    = false;

// ─────────────────────────────────────────────── router

function showScreen(name) {
  document.querySelectorAll('section[id^="screen-"]').forEach((s) => {
    s.hidden = true;
  });
  const target = document.getElementById(`screen-${name}`);
  if (target) target.hidden = false;
}

// ─────────────────────────────────────────────── helpers

function formatRelativeTime(isoString) {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const m = Math.floor(diffMs / 60_000);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (m < 1)  return 'Just now';
  if (m < 60) return `${m}m ago`;
  if (h < 24) return `${h}h ago`;
  return `${d}d ago`;
}

function computeStreak(sessions) {
  if (!sessions.length) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = new Set(
    sessions.map((s) => {
      const d = new Date(s.started_at);
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    })
  );
  let streak = 0;
  let cur    = today.getTime();
  while (days.has(cur)) {
    streak++;
    cur -= 86_400_000;
  }
  return streak;
}

function setEl(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

// ─────────────────────────────────────────────── home screen

async function renderHome() {
  // Load per-mechanic summaries
  const summaries = {};
  for (const m of MECHANICS) {
    summaries[m.id] = await db.loadMechanicSummary(m.id);
  }

  // Render mechanic cards
  const cardsEl = document.getElementById('mechanic-cards');
  if (cardsEl) {
    cardsEl.innerHTML = '';
    for (const m of MECHANICS) {
      cardsEl.appendChild(buildMechanicCard(m, summaries[m.id]));
    }
  }

  // Bandit recommendation
  const choice = banditChoice(MECHANICS, summaries);
  setEl('bandit-mechanic-name', choice.name);

  // Swap button to avoid stacking event listeners
  const oldBtn = document.getElementById('btn-bandit-play');
  if (oldBtn) {
    const newBtn = oldBtn.cloneNode(true);
    oldBtn.replaceWith(newBtn);
    newBtn.addEventListener('click', () => startSession(choice));
  }

  // Streak
  const sessions = await db.loadSessions();
  setEl('streak-count', computeStreak(sessions));

  showScreen('home');
}

function buildMechanicCard(mechanic, summary) {
  const card      = document.createElement('div');
  card.className  = 'mechanic-card';

  const accText       = summary.accuracy !== null ? `${Math.round(summary.accuracy * 100)}%` : '—';
  const lastPlayedText = summary.last_played
    ? formatRelativeTime(summary.last_played)
    : 'Never played';

  card.innerHTML = `
    <div class="card-name">${mechanic.name}</div>
    <div class="card-meta">
      <span class="card-level">Level ${summary.level}</span>
      <span class="card-acc">${accText} acc</span>
    </div>
    <div class="card-last">${lastPlayedText}</div>
    <div class="card-desc">${mechanic.description}</div>
  `;

  const playBtn       = document.createElement('button');
  playBtn.className   = 'btn btn-primary card-play-btn';
  playBtn.textContent = 'Play';
  playBtn.addEventListener('click', () => startSession(mechanic));
  card.appendChild(playBtn);

  return card;
}

// ─────────────────────────────────────────────── session lifecycle

async function startSession(mechanic) {
  // Restore persisted difficulty
  const saved = await db.loadDifficultyState(mechanic.id);
  if (saved) mechanic.setDifficultyState(saved);

  const levelStart = mechanic.getDifficultyState().level;
  const sessionId  = `sess_${new Date().toISOString().replace(/[:.]/g, '-')}`;

  currentSession = {
    id:           sessionId,
    mechanic:     mechanic.id,
    started_at:   new Date().toISOString(),
    ended_at:     null,
    total_trials: 0,
    level_start:  levelStart,
    level_end:    levelStart,
    notes:        null,
  };

  currentMechanic = mechanic;
  trialCount      = 0;
  sessionTrials   = [];
  sessionEnded    = false;

  // Populate session header
  setEl('session-mechanic-name', mechanic.name);
  setEl('session-level',         `Level ${levelStart}`);
  setEl('session-trial-current', '0');
  setEl('session-trial-total',    mechanic.trialsPerSession);
  setEl('score-correct', '0');
  setEl('score-wrong',   '0');
  setEl('score-missed',  '0');

  // iOS Safari SpeechSynthesis gesture warm-up — must happen inside a user-gesture
  // handler; the startSession call originates from a button click, so this is safe.
  if (!__speechWarmedUp && 'speechSynthesis' in window) {
    try { window.speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch (_) {}
    __speechWarmedUp = true;
  }

  showScreen('session');

  const container = document.getElementById('mechanic-container');

  // onResponse — called by the mechanic after each trial
  const onResponse = async (trialResponse) => {
    trialCount++;
    sessionTrials.push(trialResponse);

    const difficulty = mechanic.getDifficultyState();
    await db.saveTrial({
      session_id: sessionId,
      mechanic:   mechanic.id,
      stimulus:   trialResponse.stimulus,
      response:   trialResponse.response,
      correct:    trialResponse.correct,
      rt_ms:      trialResponse.rt_ms,
      difficulty: difficulty.level,
      ts:         new Date().toISOString(),
    });

    // Update live scoreboard
    const correct = sessionTrials.filter((t) =>  t.correct).length;
    const wrong   = sessionTrials.filter((t) => !t.correct).length;
    const missed  = sessionTrials.filter((t) => t.missed === true).length;
    setEl('score-correct',         correct);
    setEl('score-wrong',           wrong);
    setEl('score-missed',          missed);
    setEl('session-trial-current', trialCount);

    // End session when trial quota reached
    if (trialCount >= mechanic.trialsPerSession) {
      mechanic.destroy();
      await endSession();
    }
  };

  mechanic.init(container, onResponse);
}

async function endSession() {
  if (!currentMechanic || !currentSession || sessionEnded) return;
  sessionEnded = true;

  // Run staircase
  const diffState    = currentMechanic.getDifficultyState();
  const recentWindow = diffState.recentCorrect.slice(-STAIRCASE.window);
  const correctCount = recentWindow.reduce((s, v) => s + v, 0);

  let newLevel = diffState.level;
  if (correctCount >= STAIRCASE.up_k) {
    newLevel = Math.min(newLevel + 1, STAIRCASE.max_level);
  } else if (correctCount < STAIRCASE.down_k) {
    newLevel = Math.max(newLevel - 1, STAIRCASE.min_level);
  }

  // Persist difficulty
  await db.saveDifficultyState({
    mechanic:      currentMechanic.id,
    level:         newLevel,
    recent_window: diffState.recentCorrect,
    updated_at:    new Date().toISOString(),
  });

  // Persist session
  currentSession.ended_at    = new Date().toISOString();
  currentSession.total_trials = trialCount;
  currentSession.level_end    = newLevel;
  await db.saveSession(currentSession);

  renderResults(currentSession, diffState.level, newLevel, sessionTrials);
}

// ─────────────────────────────────────────────── results screen

function renderResults(session, levelStart, levelEnd, trials) {
  const mechanicObj  = MECHANICS.find((m) => m.id === session.mechanic);
  const displayName  = mechanicObj ? mechanicObj.name : session.mechanic;

  setEl('results-mechanic-name', displayName);

  const arrow = levelEnd > levelStart ? '↑' : levelEnd < levelStart ? '↓' : '—';
  setEl('results-level', `Level ${levelStart} → ${levelEnd}  ${arrow}`);

  const correct  = trials.filter((t) => t.correct).length;
  const accuracy = trials.length > 0 ? correct / trials.length : 0;
  const accPct   = Math.round(accuracy * 100);
  setEl('results-accuracy', `${accPct}%`);

  const barFill = document.getElementById('results-bar-fill');
  if (barFill) barFill.style.width = `${accPct}%`;

  const meanRt =
    trials.length > 0
      ? Math.round(trials.reduce((s, t) => s + (t.rt_ms || 0), 0) / trials.length)
      : 0;
  setEl('results-rt',     `${meanRt} ms`);
  setEl('results-trials', trials.length);

  // Play-again wires to the same mechanic
  const oldBtn = document.getElementById('btn-play-again');
  if (oldBtn) {
    const newBtn = oldBtn.cloneNode(true);
    oldBtn.replaceWith(newBtn);
    newBtn.addEventListener('click', () => {
      const m = MECHANICS.find((x) => x.id === session.mechanic);
      if (m) startSession(m);
    });
  }

  showScreen('results');
}

// ─────────────────────────────────────────────── history screen

async function renderHistory() {
  const sessions = await db.loadSessions(); // already sorted most-recent first
  const listEl   = document.getElementById('history-list');
  if (!listEl) return;
  listEl.innerHTML = '';

  if (!sessions.length) {
    listEl.innerHTML = '<div class="history-empty">No sessions yet.</div>';
    showScreen('history');
    return;
  }

  // Group into ordered date buckets
  const today     = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today.getTime() - 86_400_000);

  const groupOrder = [];
  const groupMap   = {};

  for (const sess of sessions) {
    const d = new Date(sess.started_at);
    d.setHours(0, 0, 0, 0);
    let label;
    if (d.getTime() === today.getTime())     label = 'Today';
    else if (d.getTime() === yesterday.getTime()) label = 'Yesterday';
    else {
      label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
    if (!groupMap[label]) {
      groupMap[label] = [];
      groupOrder.push(label);
    }
    groupMap[label].push(sess);
  }

  for (const label of groupOrder) {
    const groupEl     = document.createElement('div');
    groupEl.className = 'history-group';

    const dateEl      = document.createElement('div');
    dateEl.className  = 'history-date';
    dateEl.textContent = label;
    groupEl.appendChild(dateEl);

    for (const sess of groupMap[label]) {
      const row = await buildHistoryRow(sess);
      groupEl.appendChild(row);
    }

    listEl.appendChild(groupEl);
  }

  showScreen('history');
}

async function buildHistoryRow(sess) {
  const trials       = await db.loadTrials(sess.id);
  const mechanicObj  = MECHANICS.find((m) => m.id === sess.mechanic);
  const displayName  = mechanicObj ? mechanicObj.name : sess.mechanic;

  const correct  = trials.filter((t) =>  t.correct).length;
  const accuracy = trials.length > 0 ? Math.round((correct / trials.length) * 100) : 0;
  const meanRt   =
    trials.length > 0
      ? Math.round(trials.reduce((s, t) => s + (t.rt_ms || 0), 0) / trials.length)
      : 0;
  const time = new Date(sess.started_at).toLocaleTimeString('en-US', {
    hour:   '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const row       = document.createElement('div');
  row.className   = 'history-row';
  row.innerHTML   = `
    <span class="hr-time">${time}</span>
    <span class="hr-mechanic">${displayName}</span>
    <span class="hr-level">L${sess.level_end}</span>
    <span class="hr-trials">${sess.total_trials} trials</span>
    <span class="hr-acc">${accuracy}%</span>
    <span class="hr-rt">${meanRt} ms</span>
  `;

  // Click to expand trial-level breakdown
  row.addEventListener('click', async () => {
    const existing = row.nextElementSibling;
    if (existing && existing.classList.contains('history-detail')) {
      existing.remove();
      return;
    }
    const detail     = document.createElement('div');
    detail.className = 'history-detail';
    detail.innerHTML = trials
      .map(
        (t, i) =>
          `<span class="hd-trial ${t.correct ? 'hd-correct' : 'hd-wrong'}">` +
          `T${i + 1}:${t.correct ? '✓' : '✗'} ${t.rt_ms}ms</span>`
      )
      .join('');
    row.after(detail);
  });

  return row;
}

// ─────────────────────────────────────────────── global event listeners

document.getElementById('btn-history')?.addEventListener('click', renderHistory);
document.getElementById('btn-history-home')?.addEventListener('click', renderHome);
document.getElementById('btn-results-home')?.addEventListener('click', renderHome);
document.getElementById('btn-results-history')?.addEventListener('click', renderHistory);

document.getElementById('btn-back')?.addEventListener('click', () => {
  if (currentMechanic) {
    currentMechanic.destroy();
    currentMechanic = null;
  }
  currentSession = null;
  renderHome();
});

document.getElementById('btn-end')?.addEventListener('click', async () => {
  if (!currentMechanic) return;
  currentMechanic.destroy();
  if (trialCount > 0) {
    await endSession();
  } else {
    currentMechanic = null;
    currentSession  = null;
    renderHome();
  }
});

// ─────────────────────────────────────────────── export / import (commit 3)

document.getElementById('btn-export')?.addEventListener('click', async () => {
  try {
    const data = await db.exportAll();
    const date = new Date().toISOString().slice(0, 10);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `workbench-export-${date}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (err) {
    alert(`Export failed: ${err.message}`);
  }
});

document.getElementById('btn-import-file')?.addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  // Reset input so the same file can be re-selected if needed
  e.target.value = '';

  const confirmed = window.confirm(
    'Importing will overwrite all current data. Continue?'
  );
  if (!confirmed) return;

  try {
    const text   = await file.text();
    const parsed = JSON.parse(text);
    await db.importAll(parsed);
    alert('Import successful. Reloading…');
    location.reload();
  } catch (err) {
    alert(`Import failed: ${err.message}`);
  }
});

// ─────────────────────────────────────────────── bootstrap

(async () => {
  await renderHome();
  await checkOnboarding();
})();
