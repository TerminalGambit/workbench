# Workbench — Game Roadmap

> Synthesised 2026-04-18 from [`MECHANICS_RESEARCH.md`](./MECHANICS_RESEARCH.md) and [`PLATFORM_STRATEGY.md`](./PLATFORM_STRATEGY.md). Decide in one sitting.

---

## TL;DR

Ship the website this week. Add one mechanic next week (Pairs — the only one with robust far-transfer evidence). Play it for two weeks. Then decide iOS vs more mechanics based on which gap you actually feel — *don't decide now*.

The two reports agree on one thing: the v4-hybrid app is already production-ready. The missing pieces are a manifest + service worker for web distribution and one new mechanic to justify opening it daily. Everything else (iOS, App Store, native rewrite, dual-task compositions) is deferred work that only becomes real if the first two weeks prove daily use is a real thing for you.

---

## Decision tree

```
                 ┌────────────────────────────────┐
                 │  v4-hybrid — tests green       │
                 │  Python http.server running    │
                 └──────────────┬─────────────────┘
                                ▼
                   ┌────────────────────────┐
                   │  Phase 1 — Ship Web    │
                   │  (1 afternoon)         │
                   │  · manifest + SW + PWA │
                   │  · GitHub Pages deploy │
                   │  · iOS Safari polish   │
                   │  · Export/Import JSON  │
                   └───────────┬────────────┘
                               ▼
                   ┌────────────────────────┐
                   │  Phase 2 — Add Pairs   │
                   │  (spaced retrieval)    │
                   │  (1 day)               │
                   └───────────┬────────────┘
                               ▼
                   ┌────────────────────────┐
                   │  Phase 3 — Play 14 days│
                   │  Track: adherence,     │
                   │  mechanic pref, bugs   │
                   └───────────┬────────────┘
             ┌─────────────────┼─────────────────┐
             ▼                 ▼                 ▼
  ┌──────────────────┐ ┌────────────────┐ ┌──────────────────┐
  │ Missed days b/c  │ │ Love it, want  │ │ Lost interest —  │
  │ no phone nudge   │ │ more mechanics │ │ admit it, move on│
  └────────┬─────────┘ └───────┬────────┘ └────────┬─────────┘
           ▼                   ▼                    ▼
   ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
   │ Branch B:    │     │ Branch A:    │     │ Branch C:    │
   │ Capacitor    │     │ Add Spatial  │     │ Archive v4-  │
   │ → TestFlight │     │ N-back +     │     │ hybrid as    │
   │ (1-2 days)   │     │ Switchboard  │     │ learning     │
   │              │     │ (2-3 days)   │     │ artifact     │
   └──────────────┘     └──────────────┘     └──────────────┘
```

---

## Phase 1 — Ship the website (this week)

**Why**: a URL you can DM is the minimum-viable distribution. It solves 90% of the distribution problem at 5% of the cost of App Store. Path A in `PLATFORM_STRATEGY.md`.

Three commits, ordered:

1. **`chore: add PWA manifest, icons, service worker; deploy to GitHub Pages via Actions`**
   - `manifest.json` with `display: "standalone"`, matched theme color
   - `icons/icon-192.png`, `icons/icon-512.png` — generated from a simple wordmark (wine on cream; match v4-hybrid)
   - `sw.js` service worker: cache-first for `./`, `app.js`, `db.js`, `styles.css`, `mechanics/*.js`. Version cache name by git sha.
   - `.github/workflows/deploy.yml` — deploys `variants/v4-hybrid/` to Pages on push to main
   - `git init` required first — this directory is not a repo yet

2. **`fix: iOS Safari PWA polish — viewport, status bar, tap-highlight, SpeechSynthesis gesture guard`**
   - Add apple-mobile-web-app meta tags + theme-color
   - Suppress `-webkit-tap-highlight-color` globally
   - Ensure all tap targets ≥ 44×44 CSS px (Corsi cells, nav buttons, onboarding buttons)
   - iOS SpeechSynthesis needs a user-gesture warm-up — call `speechSynthesis.speak(new SpeechSynthesisUtterance(""))` on first tap inside the session

3. **`feat: add Export/Import JSON for IndexedDB data portability`**
   - Settings screen or History-footer button
   - Dumps all stores (`sessions`, `trials`, `difficulty_state`, `meta`) to a single JSON file via a Blob + `<a download>`
   - Import is the reverse with a file input. Validate schema before overwriting.

**Effort:** 1 afternoon for an experienced dev, 1 day if git setup is fresh. No new tools, no build step, no dependencies.

---

## Phase 2 — Add Pairs mechanic (next week)

**Why Pairs, not Spatial N-back or Stroop**: see `MECHANICS_RESEARCH.md` §4. Pairs is the spaced-retrieval mechanic — the one cognitive-training paradigm with robust, well-replicated far-transfer evidence (spacing effect, testing effect, ~100 years of literature). It's the only mechanic that produces *real-world durable value* (you actually learn content). Every other candidate is "trains this task well; transfer contested."

Adding Pairs before Spatial N-back is the honesty play. It re-anchors Workbench to the one thing cognitive-training research genuinely stands behind.

**Stub plan** (implementation notes live in `MECHANICS_RESEARCH.md` §5.1):
- One-file mechanic: `mechanics/pairs.js`
- Uses the existing `stimuli` store (SPEC §5.1) — Pairs needs cross-session stimulus state that dual N-back doesn't
- FSRS scheduler (simpler than SM-2, ~50 lines) picks which pair to review
- Stimulus payload = content seed; Jack supplies an initial ~50 pairs (can be: EdR vocab, paper citations, whatever). First-party content, not a pre-packaged deck.
- No difficulty levels — the SRS schedule *is* the difficulty.
- SPEC patch required: acknowledge that one mechanic ignores the staircase and drives scheduling itself. §4 needs an `optional difficultyStrategy: "staircase" | "srs"` field.

**Effort:** 1 day, including the SPEC patch and one-mechanic test.

---

## Phase 3 — Play 14 days honestly

**Rules**:
- No new mechanics during the 14 days. No rewrites. No polish passes.
- Daily, or admit it's not daily. Write down (anywhere — Obsidian journal works) whether you opened it and how many sessions.
- At day 14, look at the data in IndexedDB. Not the anecdote — the data.

**What to watch for**:
| Signal | What it means |
|---|---|
| Opened every day, felt fine without notifications | Stay on Path A. Branch A (more mechanics) is next. |
| Missed >3 days because "I forgot / phone didn't nudge me" | Branch B (Capacitor + iOS LocalNotifications). |
| Played ~5 times total, lost interest | Branch C (admit this isn't the shape you want). The paper you wrote is already the learning artifact. |
| Pairs hooked you; N-back/Corsi felt like a chore | Lean into Pairs — this *is* actual learning, the others were scaffolding. |
| N-back/Corsi hooked you; Pairs felt like homework | Honest: your motivation is performance-seeking, not content-learning. Design accordingly. |

---

## Branches from Phase 3

### Branch A — More mechanics (if you want to keep training)
Next two in priority order (`MECHANICS_RESEARCH.md` §4):
- **Spatial N-Back** (cheap fork of existing dual N-back — positions only, no audio)
- **Switchboard** (task-switching with colour/shape cue — adds executive function axis)
Then re-evaluate. Don't pre-plan beyond two.

### Branch B — Capacitor wrapper for iOS adherence
Follow Path B in `PLATFORM_STRATEGY.md` §3. Requires an Apple Developer account ($99/yr). 1-2 days to a working TestFlight build. **Stay on TestFlight indefinitely — do not submit to App Store** unless you have a real reason. TestFlight gives you all the iOS capability with zero App-Review obligation and zero FTC-Lumosity compliance surface.

### Branch C — Archive and move on
Workbench becomes a completed project artifact. The PAPER.md + spec + paper-like hybrid UI are the deliverables. Not everything you build needs to ship forever. The internship starts June 2026 — there are higher-leverage uses of those two weeks than a cognitive-training app you don't open.

---

## What NOT to do (now or ever)

Pulled from both research docs:

1. **Do NOT submit to the App Store.** Apple's review will scrutinise cognitive-training claims after the 2016 FTC Lumosity settlement. Every benefit you'd get from public App Store listing is available via TestFlight with 100 external testers. Public listing would force you into compliance copy-editing that has no upside for personal use.
2. **Do NOT add Simon-says as a third mechanic** (tempting — it's easy). It caps out in skill too quickly; novelty burns off in a week. `MECHANICS_RESEARCH.md` §6.
3. **Do NOT add an "IQ score" or any composite metric.** That's the Lumosity trap. Per-mechanic level + per-mechanic accuracy is enough. A composite invites overclaiming.
4. **Do NOT build the SwiftUI rewrite unless learning SwiftUI is the explicit goal.** It's weeks of work for a 10% native-feel gain over Capacitor. Only worth it if SwiftUI appears in your EdR pre-boarding plan.
5. **Do NOT spec the next 5 mechanics now.** After Pairs ships and you play 14 days, the ordering will look different. Two weeks of data changes the ranking.

---

## Immediate next action (today / this session)

```bash
cd ~/Desktop/Projects/NeuralNetsForFun/workbench
git init
git add SPEC.md variants/v4-hybrid/ MECHANICS_RESEARCH.md PLATFORM_STRATEGY.md GAME_ROADMAP.md .variant-prompts.md
git commit -m "init: Workbench — vanilla JS cognitive training harness"
```

Then: dispatch one more `/oz` agent — "Implement Phase 1 commits 1–3 against the existing v4-hybrid/." That puts the GitHub Pages URL in your hand today.

---

*End of roadmap. Next decision point is after 14 days of real use, not now.*
