// mechanics/corsi-block.js — Corsi Block mechanic for Workbench v4-hybrid
//
// Renders a 4×4 grid. Flashes a sequence of K blocks (500 ms on, 400 ms off).
// User taps blocks back in order. Wrong tap ends reproduction phase immediately.
// Level = K (sequence length). Default start: K = 3.
//
// stimulus: { sequence: number[] }  — cell indices 0–15
// response: { tapped: number[], correct: bool }
//
// Constraints: no DOM modifications outside container, no db.js imports,
// no alert/prompt/confirm, no network requests.
//
// Design note (v4): flash uses .corsi-cell--flash which styles.css maps to
// instant solid-wine inversion (0ms transition). This is the key brutalist
// element during active trials.

const CorsiBlock = {
  id:               'corsi_block',
  name:             'Corsi Block',
  description:      'Watch the sequence. Tap it back. Spatial working memory.',
  trialsPerSession: 20,

  // --- internal state ---
  _container:        null,
  _onResponse:       null,
  _level:            3,
  _recentCorrect:    [],
  _sequence:         [],
  _userTaps:         [],
  _phase:            'idle', // 'displaying' | 'input' | 'idle'
  _timers:           [],
  _stimulusStartTime: 0,
  _active:           false,

  // ------------------------------------------------------------------ public

  init(container, onResponse) {
    this.destroy();
    this._container  = container;
    this._onResponse = onResponse;
    this._renderBoard();
    // Small lead-in so the user sees the board before flashing starts
    const t = setTimeout(() => this._startTrial(), 600);
    this._timers.push(t);
    this._active = true;
  },

  destroy() {
    this._active = false;
    for (const t of this._timers) clearTimeout(t);
    this._timers   = [];
    if (this._container) this._container.innerHTML = '';
    this._phase    = 'idle';
    this._sequence = [];
    this._userTaps = [];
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

  _renderBoard() {
    this._container.innerHTML = '';

    const board = document.createElement('div');
    board.className = 'corsi-board';

    for (let i = 0; i < 16; i++) {
      const cell = document.createElement('button');
      cell.className              = 'corsi-cell';
      cell.dataset.index          = i;
      cell.setAttribute('aria-label', `Block ${i + 1}`);
      cell.disabled = true;
      cell.addEventListener('click', () => this._handleTap(i));
      board.appendChild(cell);
    }

    const status     = document.createElement('div');
    status.className = 'corsi-status';
    status.id        = 'corsi-status';
    status.textContent = 'Get ready';

    this._container.appendChild(board);
    this._container.appendChild(status);
  },

  _generateSequence() {
    const seq  = [];
    let prev = -1;
    for (let i = 0; i < this._level; i++) {
      let next;
      do { next = Math.floor(Math.random() * 16); } while (next === prev);
      seq.push(next);
      prev = next;
    }
    return seq;
  },

  _setStatus(text) {
    const el = this._container && this._container.querySelector('#corsi-status');
    if (el) el.textContent = text;
  },

  _startTrial() {
    if (!this._container) return;
    this._sequence = this._generateSequence();
    this._userTaps = [];
    this._phase    = 'displaying';

    // Disable all cells and clear flash state
    this._container.querySelectorAll('.corsi-cell').forEach((c) => {
      c.disabled = true;
      c.classList.remove('corsi-cell--flash', 'corsi-cell--tap');
    });

    this._setStatus('Watch');
    this._displaySequence();
  },

  _displaySequence() {
    let delay = 400; // initial pause before first flash

    for (const cellIndex of this._sequence) {
      const onDelay = delay;
      const t1 = setTimeout(() => this._flashCell(cellIndex, true), onDelay);
      this._timers.push(t1);
      delay += 500; // cell stays lit 500 ms

      const offDelay = delay;
      const t2 = setTimeout(() => this._flashCell(cellIndex, false), offDelay);
      this._timers.push(t2);
      delay += 400; // gap between flashes
    }

    // After the last flash, switch to input phase
    const t3 = setTimeout(() => {
      if (!this._container) return;
      this._phase             = 'input';
      this._stimulusStartTime = performance.now();
      this._container.querySelectorAll('.corsi-cell').forEach((c) => {
        c.disabled = false;
      });
      this._setStatus('Repeat');
    }, delay);
    this._timers.push(t3);
  },

  _flashCell(index, on) {
    const cell =
      this._container &&
      this._container.querySelector(`.corsi-cell[data-index="${index}"]`);
    if (!cell) return;
    cell.classList.toggle('corsi-cell--flash', on);
  },

  _handleTap(index) {
    if (this._phase !== 'input') return;

    this._userTaps.push(index);
    const pos      = this._userTaps.length - 1;
    const expected = this._sequence[pos];
    const rt_ms    = Math.round(performance.now() - this._stimulusStartTime);

    if (index !== expected) {
      // Wrong tap — end immediately
      this._finishTrial(false, rt_ms);
      return;
    }

    // Brief visual confirmation (tap class = same wine-inversion look)
    const cell = this._container.querySelector(`.corsi-cell[data-index="${index}"]`);
    if (cell) {
      cell.classList.add('corsi-cell--tap');
      const t = setTimeout(() => cell && cell.classList.remove('corsi-cell--tap'), 200);
      this._timers.push(t);
    }

    if (this._userTaps.length === this._sequence.length) {
      // Full sequence reproduced correctly
      this._finishTrial(true, rt_ms);
    }
  },

  _finishTrial(correct, rt_ms) {
    this._phase = 'idle';

    // Disable all cells
    if (this._container) {
      this._container.querySelectorAll('.corsi-cell').forEach((c) => {
        c.disabled = true;
        c.classList.remove('corsi-cell--flash', 'corsi-cell--tap');
      });
    }

    this._setStatus(correct ? 'Correct' : 'Wrong');

    this._recentCorrect.push(correct ? 1 : 0);
    if (this._recentCorrect.length > 20) this._recentCorrect.shift();

    // Corsi is a reproduction task; TrialResponse.missed does not apply.
    if (this._onResponse) {
      this._onResponse({
        correct,
        rt_ms,
        stimulus: { sequence: [...this._sequence] },
        response: { tapped: [...this._userTaps], correct },
      });
    }

    if (!this._active) return;

    // Pause, then start next trial (harness calls destroy() when session is done)
    const t = setTimeout(() => this._startTrial(), 900);
    this._timers.push(t);
  },
};

export default CorsiBlock;
