// mechanics/dual-n-back.js — Dual N-Back mechanic for Workbench v4-hybrid
//
// Presents a 3×3 grid cell (visual) and a spoken letter (audio) simultaneously
// once every 2500 ms. User presses A (audio match) and/or L (visual match)
// before the next stimulus appears.
//
// AUDIO NOTE: Uses SpeechSynthesisUtterance which works fully offline but voice
// quality/availability varies by OS. Safari on macOS uses system voices (excellent).
// If speech synthesis is unavailable the letter is still shown on-screen.
//
// Level = N. Default start: N = 2.
//
// stimulus: { n, audioLetter, gridCell }  — gridCell 0-indexed, 0–8
// response: { audioPressed: bool, visualPressed: bool }
// correct:  true iff both audio and visual responses match ground truth
//
// Constraints: no DOM modifications outside container, no db.js imports,
// no alert/prompt/confirm, no network requests.

// Standard N-back letter set — chosen to be phonetically distinct.
const LETTERS       = ['B', 'C', 'D', 'G', 'H', 'K', 'P', 'Q', 'T'];
const INTERVAL_MS   = 2500;
const INTER_TRIAL_MS = 300; // brief gap after evaluation before next stimulus

const DualNBack = {
  id:               'dual_n_back',
  name:             'Dual N-Back',
  description:      'Match letter and position from N steps back. Working memory.',
  trialsPerSession: 20,

  // --- internal state ---
  _container:        null,
  _onResponse:       null,
  _level:            2,    // N
  _recentCorrect:    [],
  _history:          [],   // Array of { audioLetter, gridCell } — past stimuli
  _currentStimulus:  null,
  _audioPressed:     false,
  _visualPressed:    false,
  _stimulusStartTime: 0,
  _active:           false,
  _trialTimer:       null,
  _interTrialTimer:  null,
  _keyHandler:       null,

  // ------------------------------------------------------------------ public

  init(container, onResponse) {
    this.destroy();
    this._container  = container;
    this._onResponse = onResponse;
    this._active     = true;
    this._history    = [];
    this._renderUI();
    this._scheduleNextTrial(600); // lead-in
  },

  destroy() {
    this._active = false;
    clearTimeout(this._trialTimer);
    clearTimeout(this._interTrialTimer);
    this._trialTimer      = null;
    this._interTrialTimer = null;
    if (this._keyHandler) {
      document.removeEventListener('keydown', this._keyHandler);
      this._keyHandler = null;
    }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (this._container) this._container.innerHTML = '';
  },

  getDifficultyState() {
    return {
      level:         this._level,
      recentCorrect: [...this._recentCorrect],
    };
  },

  setDifficultyState(state) {
    this._level         = state.level ?? this._level;
    this._recentCorrect = Array.isArray(state.recent_window)
      ? [...state.recent_window]
      : Array.isArray(state.recentCorrect)
      ? [...state.recentCorrect]
      : [];
  },

  // ------------------------------------------------------------------ private

  _renderUI() {
    this._container.innerHTML = `
      <div class="nback-layout">
        <div class="nback-letter-display" id="nback-letter" aria-live="polite">—</div>
        <div class="nback-grid" id="nback-grid" aria-label="Position grid">
          ${Array.from({ length: 9 }, (_, i) =>
            `<div class="nback-cell" data-index="${i}" aria-label="Cell ${i + 1}"></div>`
          ).join('')}
        </div>
        <div class="nback-controls">
          <button class="nback-btn" id="nback-audio-btn" aria-label="Audio match — A key">
            [A] Audio
          </button>
          <button class="nback-btn" id="nback-visual-btn" aria-label="Visual match — L key">
            [L] Visual
          </button>
        </div>
        <div class="nback-feedback" id="nback-feedback" aria-live="assertive"></div>
        <div class="nback-level-indicator">N = <span id="nback-level">${this._level}</span></div>
      </div>
    `;

    // Keyboard handler — attached to document so it fires regardless of focus
    this._keyHandler = (e) => {
      if (!this._active || !this._currentStimulus) return;
      const key = e.key.toUpperCase();
      if (key === 'A') {
        this._audioPressed = true;
        const btn = this._container && this._container.querySelector('#nback-audio-btn');
        if (btn) btn.classList.add('nback-btn--pressed');
      }
      if (key === 'L') {
        this._visualPressed = true;
        const btn = this._container && this._container.querySelector('#nback-visual-btn');
        if (btn) btn.classList.add('nback-btn--pressed');
      }
    };
    document.addEventListener('keydown', this._keyHandler);

    // Button click handlers (for mouse / touch)
    const audioBtn  = this._container.querySelector('#nback-audio-btn');
    const visualBtn = this._container.querySelector('#nback-visual-btn');

    audioBtn && audioBtn.addEventListener('click', () => {
      if (!this._active || !this._currentStimulus) return;
      this._audioPressed = true;
      audioBtn.classList.add('nback-btn--pressed');
    });

    visualBtn && visualBtn.addEventListener('click', () => {
      if (!this._active || !this._currentStimulus) return;
      this._visualPressed = true;
      visualBtn.classList.add('nback-btn--pressed');
    });
  },

  _scheduleNextTrial(delay) {
    this._trialTimer = setTimeout(() => {
      if (!this._active) return;
      this._runTrial();
    }, delay);
  },

  _runTrial() {
    if (!this._active || !this._container) return;

    // Reset response state
    this._audioPressed  = false;
    this._visualPressed = false;

    // Reset button appearance
    this._container.querySelectorAll('.nback-btn').forEach((b) =>
      b.classList.remove('nback-btn--pressed')
    );

    // Clear feedback
    const feedbackEl = this._container.querySelector('#nback-feedback');
    if (feedbackEl) feedbackEl.textContent = '';

    // Generate stimulus
    const audioLetter = LETTERS[Math.floor(Math.random() * LETTERS.length)];
    const gridCell    = Math.floor(Math.random() * 9);
    this._currentStimulus   = { n: this._level, audioLetter, gridCell };
    this._stimulusStartTime = performance.now();

    // Show visual
    this._showStimulus(audioLetter, gridCell);

    // Speak letter
    this._speak(audioLetter);

    // Schedule evaluation at end of interval
    this._trialTimer = setTimeout(() => {
      if (!this._active) return;
      this._evaluateTrial();
    }, INTERVAL_MS);
  },

  _showStimulus(letter, cellIndex) {
    const letterEl = this._container && this._container.querySelector('#nback-letter');
    if (letterEl) letterEl.textContent = letter;

    const cells = this._container && this._container.querySelectorAll('.nback-cell');
    if (cells) {
      cells.forEach((c) => c.classList.remove('nback-cell--active'));
      const target = cells[cellIndex];
      if (target) target.classList.add('nback-cell--active');
    }
  },

  _speak(letter) {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(letter);
    utt.rate  = 1.0;
    utt.pitch = 1.0;
    window.speechSynthesis.speak(utt);
  },

  _evaluateTrial() {
    if (!this._active) return;

    const n       = this._level;
    const history = this._history;

    let audioMatchExists  = false;
    let visualMatchExists = false;

    if (history.length >= n) {
      const nBack         = history[history.length - n];
      audioMatchExists    = nBack.audioLetter === this._currentStimulus.audioLetter;
      visualMatchExists   = nBack.gridCell    === this._currentStimulus.gridCell;
    }

    const audioCorrect  = this._audioPressed  === audioMatchExists;
    const visualCorrect = this._visualPressed === visualMatchExists;
    const correct       = audioCorrect && visualCorrect;
    const rt_ms         = Math.round(performance.now() - this._stimulusStartTime);

    // Update recent-correct window
    this._recentCorrect.push(correct ? 1 : 0);
    if (this._recentCorrect.length > 20) this._recentCorrect.shift();

    // Add current stimulus to history AFTER evaluation
    this._history.push({
      audioLetter: this._currentStimulus.audioLetter,
      gridCell:    this._currentStimulus.gridCell,
    });

    // Show brief feedback
    const feedbackEl = this._container && this._container.querySelector('#nback-feedback');
    if (feedbackEl) {
      feedbackEl.textContent = correct ? 'OK' : 'ERR';
      feedbackEl.className   = `nback-feedback nback-feedback--${correct ? 'correct' : 'wrong'}`;
    }

    // Clear active cell highlight
    const cells = this._container && this._container.querySelectorAll('.nback-cell');
    if (cells) cells.forEach((c) => c.classList.remove('nback-cell--active'));

    // Clear letter display
    const letterEl = this._container && this._container.querySelector('#nback-letter');
    if (letterEl) letterEl.textContent = '—';

    // Determine missed: no key pressed but a match existed (wrong by omission)
    const missed = !this._audioPressed && !this._visualPressed && (audioMatchExists || visualMatchExists);

    // Fire response callback
    if (this._onResponse) {
      this._onResponse({
        correct,
        rt_ms,
        ...(missed ? { missed: true } : {}),
        stimulus: { ...this._currentStimulus },
        response: {
          audioPressed:  this._audioPressed,
          visualPressed: this._visualPressed,
        },
      });
    }

    this._currentStimulus = null;

    // Guard: if the harness called destroy() inside onResponse, stop here
    if (!this._active) return;

    // Inter-trial gap, then next trial
    this._interTrialTimer = setTimeout(() => {
      if (!this._active) return;
      this._runTrial();
    }, INTER_TRIAL_MS);
  },
};

export default DualNBack;
