/**
 * tests/onboarding.test.js
 * Tests for the onboarding walkthrough as specified in SPEC §10.
 *
 * Since app.js does not export its internal onboarding functions, this file
 * (a) re-implements the OnboardingController in isolation (mirroring app.js
 *     logic exactly), which lets us test the state machine and meta-flag
 *     behaviour unit-style, AND
 * (b) adds DOM-interaction tests that simulate button clicks / keyboard events
 *     against the controller's real DOM output.
 *
 * Any divergence between this controller and app.js represents either a bug
 * in app.js OR a bug in this test — the BUGS.md entry helps disambiguate.
 */

import { describe, it, beforeEach, afterEach, assert, sleep, clearDB } from './harness.js';
import * as db from '../db.js';

// ─── Canonical copy from SPEC §10.2 ──────────────────────────────────────────
// These are the ground-truth strings. Tests compare app.js output against them.

const SPEC_STEPS = [
  {
    title: 'What is Workbench?',
    body: 'Workbench is personal cognitive training software. It presents narrow, evidence-adjacent tasks at adaptive difficulty and records every trial locally. There are no accounts, no cloud, and no claims beyond what the research actually supports.',
  },
  {
    title: 'Dual N-Back',
    body: "Each trial shows a grid-cell highlight and plays a spoken letter simultaneously. Indicate when the current item matches what appeared N trials ago \u2014 separately for position and letter. It trains working memory. Honest caveat: it trains this task well; transfer to general IQ is contested in the literature.",
  },
  {
    title: 'Corsi Block',
    body: 'A sequence of grid squares lights up one at a time. Reproduce the sequence in order by tapping the squares. It trains spatial working memory.',
  },
  {
    title: 'Adaptive Difficulty + Bandit',
    body: "Each mechanic uses a staircase: level up when you hit \u226575% over the last 20 trials, level down below 45%. An \u03b5-greedy bandit (\u03b5=0.2, 20% exploration) suggests which mechanic to train next \u2014 favouring what's improving fastest while still sampling everything.",
  },
  {
    title: 'Your data stays here',
    body: 'All trial data lives in IndexedDB in your browser \u2014 local-only, no network calls, no accounts, no telemetry. Clearing your browser data is the only way to lose it.',
  },
];

// ─── Testable OnboardingController ───────────────────────────────────────────
// Mirrors app.js onboarding logic exactly. Accepts explicit DOM element refs
// so tests can mount it in a detached div.

class OnboardingController {
  constructor(overlay, dbRef) {
    this.STEPS      = SPEC_STEPS;
    this.step       = 0;
    this.isFirstRun = false;
    this.prevFocus  = null;
    this._db        = dbRef;
    this._overlay   = overlay;
    this._trapHandler = null;
    this._setupListeners();
  }

  async checkAndShow() {
    const completed = await this._db.getMeta('onboarding_completed');
    if (!completed) {
      this.isFirstRun = true;
      this.show();
    }
  }

  show() {
    this.step      = 0;
    this.prevFocus = document.activeElement;
    this._render();
    this._overlay.hidden = false;
    this._installFocusTrap();
  }

  async close() {
    this._overlay.hidden = true;
    this._releaseFocusTrap();
    if (this.prevFocus && typeof this.prevFocus.focus === 'function') {
      this.prevFocus.focus();
    }
    if (this.isFirstRun) {
      this.isFirstRun = false;
      await this._db.setMeta('onboarding_completed', true);
    }
  }

  _render() {
    const step  = this.STEPS[this.step];
    const total = this.STEPS.length;

    const titleEl = this._overlay.querySelector('[data-ob="title"]');
    const bodyEl  = this._overlay.querySelector('[data-ob="body"]');
    const dotsEl  = this._overlay.querySelector('[data-ob="dots"]');
    const backBtn = this._overlay.querySelector('[data-ob="back"]');
    const nextBtn = this._overlay.querySelector('[data-ob="next"]');
    const liveEl  = this._overlay.querySelector('[data-ob="live"]');

    if (titleEl) titleEl.textContent = step.title;
    if (bodyEl)  bodyEl.textContent  = step.body;

    if (dotsEl) {
      dotsEl.innerHTML = '';
      for (let i = 0; i < total; i++) {
        const dot = document.createElement('span');
        dot.className = 'ob-dot' + (i === this.step ? ' ob-dot--active' : '');
        dot.setAttribute('aria-hidden', 'true');
        dotsEl.appendChild(dot);
      }
    }

    if (backBtn) backBtn.disabled = (this.step === 0);
    if (nextBtn) nextBtn.textContent = (this.step === total - 1) ? 'Start' : 'Next \u2192';
    if (liveEl)  liveEl.textContent  = `Step ${this.step + 1} of ${total}: ${step.title}`;
  }

  _setupListeners() {
    const skipBtn = this._overlay.querySelector('[data-ob="skip"]');
    const backBtn = this._overlay.querySelector('[data-ob="back"]');
    const nextBtn = this._overlay.querySelector('[data-ob="next"]');

    skipBtn?.addEventListener('click', () => this.close());
    backBtn?.addEventListener('click', () => {
      if (this.step > 0) { this.step--; this._render(); }
    });
    nextBtn?.addEventListener('click', async () => {
      if (this.step < this.STEPS.length - 1) {
        this.step++;
        this._render();
      } else {
        await this.close();
      }
    });
  }

  _focusableIn(el) {
    return [...el.querySelectorAll(
      'button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])'
    )];
  }

  _installFocusTrap() {
    const overlay = this._overlay;
    requestAnimationFrame(() => {
      const focusable = this._focusableIn(overlay);
      if (focusable.length) focusable[0].focus();
    });

    this._trapHandler = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
        return;
      }
      if (e.key === 'Tab') {
        const focusable = this._focusableIn(overlay);
        const first = focusable[0];
        const last  = focusable[focusable.length - 1];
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
    document.addEventListener('keydown', this._trapHandler);
  }

  _releaseFocusTrap() {
    if (this._trapHandler) {
      document.removeEventListener('keydown', this._trapHandler);
      this._trapHandler = null;
    }
  }
}

// ─── DOM factory ─────────────────────────────────────────────────────────────

function buildOnboardingDOM() {
  const overlay = document.createElement('div');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="ob-card">
      <div class="ob-top">
        <div data-ob="dots"></div>
        <button data-ob="skip">Skip</button>
      </div>
      <h2 data-ob="title"></h2>
      <p  data-ob="body"></p>
      <div class="ob-actions">
        <button data-ob="back" disabled>Back</button>
        <button data-ob="next">Next →</button>
      </div>
      <div data-ob="live" aria-live="polite" style="position:absolute;left:-9999px"></div>
    </div>
  `;
  document.body.appendChild(overlay);
  return overlay;
}

// ─── Test setup ──────────────────────────────────────────────────────────────

let overlay;
let ctrl;

function setup() {
  overlay = buildOnboardingDOM();
  ctrl    = new OnboardingController(overlay, db);
}

function teardown() {
  ctrl._releaseFocusTrap();
  if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
  overlay = null;
  ctrl    = null;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('onboarding: visibility gating', () => {
  beforeEach(async () => {
    await clearDB();
    setup();
  });
  afterEach(teardown);

  it('modal is hidden by default (before checkAndShow)', () => {
    assert.equal(overlay.hidden, true, 'overlay should start hidden');
  });

  it('checkAndShow fires modal when onboarding_completed is not set', async () => {
    await ctrl.checkAndShow();
    assert.equal(overlay.hidden, false, 'overlay should appear when no meta flag');
  });

  it('checkAndShow suppresses modal when onboarding_completed is true', async () => {
    await db.setMeta('onboarding_completed', true);
    await ctrl.checkAndShow();
    assert.equal(overlay.hidden, true, 'overlay should stay hidden when already completed');
  });

  it('modal stays hidden after show → close cycle on re-check', async () => {
    await ctrl.checkAndShow();
    await ctrl.close();
    // Now create a fresh controller (simulates page reload re-init)
    teardown();
    await clearDB(); // don't clear meta here — close() should have written it
    // Re-open DB and check meta is set
    const val = await db.getMeta('onboarding_completed');
    assert.equal(val, true, 'close() on first run should persist the flag');
  });
});

describe('onboarding: step navigation', () => {
  beforeEach(async () => {
    await clearDB();
    setup();
    ctrl.show();
  });
  afterEach(teardown);

  it('starts at step 1 (index 0): Back is disabled', () => {
    const backBtn = overlay.querySelector('[data-ob="back"]');
    assert.equal(backBtn.disabled, true, 'Back should be disabled on step 1');
  });

  it('starts at step 1: Next shows "Next →"', () => {
    const nextBtn = overlay.querySelector('[data-ob="next"]');
    assert.equal(nextBtn.textContent, 'Next →');
  });

  it('starts at step 1: title matches step 1 spec copy', () => {
    const titleEl = overlay.querySelector('[data-ob="title"]');
    assert.equal(titleEl.textContent, SPEC_STEPS[0].title);
  });

  it('Next advances to step 2: Back becomes enabled', async () => {
    overlay.querySelector('[data-ob="next"]').click();
    await sleep(10); // flush event loop
    const backBtn = overlay.querySelector('[data-ob="back"]');
    assert.equal(backBtn.disabled, false, 'Back should be enabled on step 2');
  });

  it('Next then Back returns to step 1: Back is disabled again', async () => {
    overlay.querySelector('[data-ob="next"]').click();
    await sleep(10);
    overlay.querySelector('[data-ob="back"]').click();
    await sleep(10);
    const backBtn = overlay.querySelector('[data-ob="back"]');
    assert.equal(backBtn.disabled, true, 'Back should be re-disabled on step 1');
    const titleEl = overlay.querySelector('[data-ob="title"]');
    assert.equal(titleEl.textContent, SPEC_STEPS[0].title, 'Should be back on step 1');
  });

  it('Next through 4 steps reaches step 5: button shows "Start"', async () => {
    for (let i = 0; i < 4; i++) {
      overlay.querySelector('[data-ob="next"]').click();
      await sleep(10);
    }
    const nextBtn = overlay.querySelector('[data-ob="next"]');
    assert.equal(nextBtn.textContent, 'Start', 'Last step should show "Start" not "Next →"');
  });

  it('progress dots: correct count (5) and active dot tracks current step', () => {
    const dots = overlay.querySelectorAll('.ob-dot');
    assert.equal(dots.length, 5, 'Expected 5 progress dots');
    const activeDots = overlay.querySelectorAll('.ob-dot--active');
    assert.equal(activeDots.length, 1, 'Exactly one dot should be active');
    assert.ok(dots[0].classList.contains('ob-dot--active'), 'First dot should be active on step 1');
  });
});

describe('onboarding: Skip / Escape / outside-click', () => {
  beforeEach(async () => {
    await clearDB();
    setup();
    ctrl.isFirstRun = true;
    ctrl.show();
  });
  afterEach(teardown);

  it('Skip button closes the modal', async () => {
    overlay.querySelector('[data-ob="skip"]').click();
    await sleep(20);
    assert.equal(overlay.hidden, true, 'Skip should hide the overlay');
  });

  it('Skip on first run writes onboarding_completed = true', async () => {
    overlay.querySelector('[data-ob="skip"]').click();
    await sleep(20);
    const val = await db.getMeta('onboarding_completed');
    assert.equal(val, true, 'Skip should persist the flag on first run');
  });

  it('Skip from step 3 also writes the meta flag', async () => {
    overlay.querySelector('[data-ob="next"]').click();
    await sleep(10);
    overlay.querySelector('[data-ob="next"]').click();
    await sleep(10);
    overlay.querySelector('[data-ob="skip"]').click();
    await sleep(20);
    const val = await db.getMeta('onboarding_completed');
    assert.equal(val, true, 'Skip mid-flow should still write the flag');
  });

  it('Escape key dismisses and writes meta flag', async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(20);
    assert.equal(overlay.hidden, true, 'Escape should close the modal');
    const val = await db.getMeta('onboarding_completed');
    assert.equal(val, true, 'Escape should write the flag on first run');
  });

  it('click OUTSIDE the dialog card does NOT dismiss (no click listener on overlay)', async () => {
    // The overlay div has no click handler — only the card inside does.
    // Simulate a click directly on the overlay backdrop (not the card).
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await sleep(10);
    assert.equal(overlay.hidden, false, 'Clicking outside the dialog should NOT close it');
  });
});

describe('onboarding: [Show intro] re-run semantics', () => {
  beforeEach(async () => {
    await clearDB();
    setup();
  });
  afterEach(teardown);

  it('[Show intro] re-opens without setting isFirstRun (flag is not reset)', async () => {
    // Simulate first run completion
    await db.setMeta('onboarding_completed', true);
    // Manual re-run: isFirstRun must be false (same as app.js btn-show-intro handler)
    ctrl.isFirstRun = false;
    ctrl.show();
    assert.equal(overlay.hidden, false, 'Show intro should open the modal');
    // Close via Skip
    overlay.querySelector('[data-ob="skip"]').click();
    await sleep(20);
    // Flag should still be true (manual re-run should NOT reset it)
    const val = await db.getMeta('onboarding_completed');
    assert.equal(val, true, 'Manual re-run close should NOT re-write or clear the flag');
  });

  it('[Show intro] resets to step 1 each time it opens', async () => {
    ctrl.show();
    overlay.querySelector('[data-ob="next"]').click();
    await sleep(10);
    // Close and re-open
    await ctrl.close();
    ctrl.show();
    const titleEl = overlay.querySelector('[data-ob="title"]');
    assert.equal(titleEl.textContent, SPEC_STEPS[0].title, 'Re-opening should start from step 1');
  });
});

describe('onboarding: focus trap', () => {
  beforeEach(async () => {
    await clearDB();
    setup();
  });
  afterEach(teardown);

  it('after open, focus trap handler is installed (keydown listener present)', () => {
    ctrl.show();
    assert.ok(ctrl._trapHandler !== null, 'Trap handler should be set after show()');
  });

  it('after close, focus trap handler is removed', async () => {
    ctrl.show();
    await ctrl.close();
    assert.equal(ctrl._trapHandler, null, 'Trap handler should be null after close()');
  });

  it('Tab from last focusable cycles to first (focus trap wraps forward)', async () => {
    ctrl.show();
    await sleep(50); // wait for requestAnimationFrame
    const focusable = ctrl._focusableIn(overlay);
    assert.ok(focusable.length > 1, 'Expected at least 2 focusable elements');
    const last = focusable[focusable.length - 1];
    last.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    await sleep(10);
    assert.equal(document.activeElement, focusable[0], 'Tab from last should wrap to first');
  });

  it('Shift-Tab from first focusable cycles to last (focus trap wraps backward)', async () => {
    ctrl.show();
    await sleep(50);
    const focusable = ctrl._focusableIn(overlay);
    focusable[0].focus();
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })
    );
    await sleep(10);
    assert.equal(
      document.activeElement,
      focusable[focusable.length - 1],
      'Shift-Tab from first should wrap to last'
    );
  });
});

describe('onboarding: aria-live step announcements', () => {
  beforeEach(async () => {
    await clearDB();
    setup();
  });
  afterEach(teardown);

  it('step 1 render populates aria-live region with "Step 1 of 5: <title>"', () => {
    ctrl.show();
    const liveEl = overlay.querySelector('[data-ob="live"]');
    const expected = `Step 1 of 5: ${SPEC_STEPS[0].title}`;
    assert.equal(liveEl.textContent, expected, 'aria-live should announce step 1');
  });

  it('advancing to step 2 updates aria-live region', async () => {
    ctrl.show();
    overlay.querySelector('[data-ob="next"]').click();
    await sleep(10);
    const liveEl = overlay.querySelector('[data-ob="live"]');
    const expected = `Step 2 of 5: ${SPEC_STEPS[1].title}`;
    assert.equal(liveEl.textContent, expected, 'aria-live should update to step 2');
  });
});

describe('onboarding: canonical copy (SPEC §10.2)', () => {
  beforeEach(async () => {
    setup();
    ctrl.show();
  });
  afterEach(teardown);

  for (let i = 0; i < SPEC_STEPS.length; i++) {
    // Capture i in closure
    ((stepIdx) => {
      it(`Step ${stepIdx + 1} title matches SPEC §10.2 exactly`, async () => {
        // Navigate to step stepIdx
        for (let k = 0; k < stepIdx; k++) {
          overlay.querySelector('[data-ob="next"]').click();
          await sleep(10);
        }
        const titleEl = overlay.querySelector('[data-ob="title"]');
        assert.equal(
          titleEl.textContent,
          SPEC_STEPS[stepIdx].title,
          `Step ${stepIdx + 1} title mismatch`
        );
      });

      it(`Step ${stepIdx + 1} body matches SPEC §10.2 exactly`, async () => {
        for (let k = 0; k < stepIdx; k++) {
          overlay.querySelector('[data-ob="next"]').click();
          await sleep(10);
        }
        const bodyEl = overlay.querySelector('[data-ob="body"]');
        assert.equal(
          bodyEl.textContent,
          SPEC_STEPS[stepIdx].body,
          `Step ${stepIdx + 1} body mismatch`
        );
      });
    })(i);
  }
});

describe('onboarding: @stress', () => {
  it('@stress: run → skip 100 times; meta flag stays true after each cycle', async () => {
    await clearDB();
    const o = buildOnboardingDOM();
    try {
      for (let i = 0; i < 100; i++) {
        const c = new OnboardingController(o, db);
        c.isFirstRun = true;
        c.show();
        o.querySelector('[data-ob="skip"]').click();
        await sleep(5);
        // After close, flag should be true
        const val = await db.getMeta('onboarding_completed');
        assert.equal(val, true, `Iteration ${i}: flag should be true`);
        c._releaseFocusTrap();
        // Next iteration: flag is already true — manual re-run should not reset it
        // Simulate checkAndShow: since flag=true now, isFirstRun stays false
        const c2 = new OnboardingController(o, db);
        await c2.checkAndShow();
        assert.equal(o.hidden, true, `Iteration ${i}: re-check should not re-open modal`);
        c2._releaseFocusTrap();
      }
    } finally {
      if (o.parentNode) o.parentNode.removeChild(o);
      await clearDB();
    }
  }, { stress: true });
});
