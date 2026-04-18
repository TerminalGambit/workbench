# Mechanics Research: Expanding Workbench v2

> Author: Oz, 2026-04-18. Companion to `../ARCHITECTURE_RESEARCH_INTELLECT_GAME.md` and `./SPEC.md`. Target audience is one engineer (Jack) who has already read the honest framing in the architecture doc and does not want it sold again.

---

## 1. The honest framing

Workbench is a personal cognitive-training harness, not a nootropic. Before proposing 15 more mechanics it is worth restating what the literature actually supports.

The core finding of the last fifteen years of brain-training research is **narrow transfer**: training a task makes you better at that task, sometimes at very similar tasks, and rarely at anything else. Simons et al. (2016), *Do Brain-Training Programs Work?* in *Psychological Science in the Public Interest*, is the definitive meta-review — "far transfer" (to real-world cognition, fluid intelligence, academic or job performance) is weak to non-existent, despite heavy marketing claims. The FTC Lumosity settlement (2016) enforced that distinction legally.

The canonical flashpoint is Jaeggi et al. (2008), *Improving fluid intelligence with training on working memory*, PNAS — which claimed dual N-back boosted Gf. The subsequent literature is a graveyard of failed replications. Shipstead, Redick & Engle (2012), in *Psychological Bulletin*, is the most systematic critique: ambiguous outcome measures, weak control groups, inconsistent transfer. Melby-Lervåg & Hulme (2013) reached the same conclusion in a separate meta-analysis; Redick et al. (2013) ran the best-designed replication and found no far-transfer; Owen et al. (2010) in *Nature* ran 11,430 participants through a brain-training battery and found no transfer beyond the trained tasks.

What *does* replicate cleanly is the **testing effect / spaced retrieval**: Roediger & Karpicke (2006) is the canonical result; FSRS and SM-2 are engineering expressions of it. This is the one mechanic family where Workbench can claim something robust.

So: **Workbench honestly IS** a harness for training specific faculties in specific tasks, measuring your own improvement, and — where the stimulus is declarative — exploiting spaced retrieval to build durable knowledge. **Workbench is NOT** a general IQ booster, a Gf uplift tool, or a self-hosted Lumosity. The value proposition is "I enjoy these narrow exercises, I can measure improvement on them, and one mechanic family (SR) has long-horizon value." Anything beyond that is marketing.

This framing constrains the candidate list: prefer mechanics where (a) the construct is well-defined, (b) the task's own improvement curve is intrinsically interesting, and (c) we are not implicitly promising far transfer.

---

## 2. Candidate mechanics

Fifteen candidates. Each graded honestly. Ratings are my best reading of the literature — flagged where uncertain.

### 2.1 Running span (arithmetic + memory)

- **Name:** Running Span
- **Faculty trained:** Working memory (updating)
- **How it plays:** A stream of single digits at ~1 s intervals for variable length. At stop, reproduce the last K in order. Stream length is unknown in advance, forcing continual buffer updates.
- **Evidence quality:** Medium. "Updating" is one of Miyake et al. (2000)'s three core executive functions.
- **Transfer story:** Near-transfer to other WM-updating tasks. Far-transfer to Gf: same contested story as N-back.
- **Fit:** Trivial. Text + timer + input.
- **Dual-task composability:** High — layers with visual position tracking.
- **Fun factor:** 3/5. The "I don't know when it ends" uncertainty is engaging; raw digit streams get dull.

### 2.2 Task-switching with cue (Stroop-like toggle)

- **Name:** Switchboard
- **Faculty trained:** Executive function (set-shifting)
- **How it plays:** Each trial shows a coloured shape with a cue ("COLOUR" or "SHAPE") indicating the response dimension. Cue changes unpredictably. Measure switch cost (RT on switch − RT on repeat).
- **Evidence quality:** Medium. Rogers & Monsell (1995) establish the paradigm; transfer claims are weaker (Simons 2016).
- **Transfer story:** Improves the specific task. Broader flexibility claims not well supported.
- **Fit:** Trivial.
- **Dual-task composability:** High — pairs with N-back or running-span.
- **Fun factor:** 4/5. The "I know what to do but my hand hesitates" feel is engaging.

### 2.3 Visual search with distractors

- **Name:** Odd-One-Out
- **Faculty trained:** Processing speed, selective attention
- **How it plays:** Grid of similar shapes with one target. Find and click it. Time pressure escalates. Classic Treisman-style feature search vs. conjunction search (Treisman & Gelade 1980).
- **Evidence quality:** Medium for the phenomenon, weak for transfer.
- **Transfer story:** Specific to visual search. You will get faster at visual search. That is roughly it.
- **Fit:** Trivial. CSS grid + random symbol positioning + click handler.
- **Dual-task composability:** Medium — could layer with audio N-back.
- **Fun factor:** 4/5. Arcade feel; easy to play in short bursts.

### 2.4 Simon-style sequence reproduction

- **Name:** Simon
- **Faculty trained:** Sequence memory
- **How it plays:** Four coloured pads light in sequence. Reproduce by clicking. Sequence grows by one each round; wrong tap ends.
- **Evidence quality:** Weak (as a training mechanic). No serious transfer claim beyond sequence tasks.
- **Transfer story:** Trains Simon. No Gf claim.
- **Fit:** Trivial.
- **Dual-task composability:** Low — dual-tasking a sequence task wrecks it.
- **Fun factor:** 3/5. Adults plateau around 8–10 items and improvement slows.

### 2.5 Digit-span forward

- **Name:** Digit Span
- **Faculty trained:** Verbal short-term memory (phonological loop)
- **How it plays:** Hear (or read) a sequence of digits. Type them back in order. Sequence length adapts to performance.
- **Evidence quality:** Strong as a psychometric measure (WAIS subtest); weak as a training target (span improves, transfers narrowly).
- **Transfer story:** You get better at digit span. Real.
- **Fit:** Trivial. Slightly interesting audio option via `SpeechSynthesisUtterance` already used by dual N-back.
- **Dual-task composability:** High — classic pairing with visual task.
- **Fun factor:** 2/5. Honest rating: digit span is the vegetable of cognitive training.

### 2.6 Digit-span backward

- **Name:** Reverse Span
- **Faculty trained:** Working memory (manipulation, not just storage)
- **How it plays:** Same as above but reproduce in reverse order. Miyake et al. argue this involves more "central executive" load than forward span.
- **Evidence quality:** Strong psychometrically (again, WAIS). As a training target: same narrow-transfer story.
- **Transfer story:** Harder than forward; cleaner WM measure. Still narrow.
- **Fit:** Trivial — diff from forward-span is ~2 lines of JS.
- **Dual-task composability:** Medium.
- **Fun factor:** 3/5. The reversal feels like actual effort, which is satisfying.

### 2.7 Symbol search (WAIS-style)

- **Name:** Symbol Search
- **Faculty trained:** Processing speed, visual discrimination
- **How it plays:** Target symbol shown; scan a row of candidates; press YES/NO under time pressure.
- **Evidence quality:** Medium (WAIS subtest). Transfer: narrow.
- **Transfer story:** Possibly transfers to other speeded visual-match tasks.
- **Fit:** Trivial. Unicode glyphs or tiny SVGs.
- **Dual-task composability:** Low-medium.
- **Fun factor:** 3/5. Easy to play, easy to ignore.

### 2.8 Mental rotation (2D / 3D)

- **Name:** Rotations
- **Faculty trained:** Spatial reasoning (mental imagery)
- **How it plays:** Show a shape and a rotated candidate. Same shape, or mirror image? Shepard & Metzler (1971) — RT scales linearly with rotation angle.
- **Evidence quality:** Strong (phenomenon). Far-transfer claims to STEM are disputed.
- **Transfer story:** Possibly transfers to other spatial-imagery tasks (Uttal et al. 2013 argues for trainability; far-transfer thinner).
- **Fit:** 2D trivial (CSS transforms on SVG). True 3D requires WebGL → **flag**; use 2D or pre-rendered 3D images.
- **Dual-task composability:** Medium.
- **Fun factor:** 4/5 for a few weeks, then 2/5. Once you spot asymmetric features, the task becomes procedural.

### 2.9 Stroop task

- **Name:** Stroop
- **Faculty trained:** Inhibitory control
- **How it plays:** Word "RED" in blue ink. Respond with ink colour, not word. Incongruent trials produce the Stroop effect.
- **Evidence quality:** Very strong phenomenon (Stroop 1935, replicated thousands of times). Transfer: weak.
- **Transfer story:** Trains Stroop. Does not transfer to "real-world inhibition" (Simons 2016 flags this).
- **Fit:** Trivial.
- **Dual-task composability:** High — Stroop + N-back is interesting.
- **Fun factor:** 4/5. The interference is viscerally interesting every time.

### 2.10 Go/no-go

- **Name:** Go/No-Go
- **Faculty trained:** Response inhibition
- **How it plays:** Respond fast to frequent "go" stimuli (most letters); withhold on rare "no-go" (e.g. X). Measure commission errors.
- **Evidence quality:** Strong as measure, medium as training target. Training effects on impulsivity are small.
- **Transfer story:** Narrow. Real-world impulsivity effects disputed.
- **Fit:** Trivial.
- **Dual-task composability:** Medium.
- **Fun factor:** 3/5. Gets old.

### 2.11 Letter-number sequencing (WAIS-style)

- **Name:** Letter-Number
- **Faculty trained:** Working memory (manipulation)
- **How it plays:** Hear/read a mixed stream of letters and digits (e.g. "K, 3, B, 7, A"). Reproduce the digits in ascending order followed by the letters in alphabetical order. Requires encoding + sorting + output.
- **Evidence quality:** Strong as WAIS subtest. As training target: narrow but genuinely high cognitive load.
- **Transfer story:** Narrow.
- **Fit:** Trivial. Same stimulus pipeline as digit-span.
- **Dual-task composability:** Low (already high-load).
- **Fun factor:** 3/5. Genuinely hard; satisfying when it works.

### 2.12 Spatial N-back (positions only)

- **Name:** Spatial N-Back
- **Faculty trained:** Spatial working memory
- **How it plays:** Same as dual N-back but only the visual stream. Press L if position matches N back. Lower cognitive load than dual, good stepping stone.
- **Evidence quality:** Medium. Jaeggi-lineage studies.
- **Transfer story:** Same caveat as dual N-back. No fluid-intelligence claim.
- **Fit:** Trivial — near-fork of existing `dual-n-back.js`; strip audio and A-key handling.
- **Dual-task composability:** High — IS the solo half of dual N-back, and could be paired with arbitrary verbal tasks.
- **Fun factor:** 3/5. Duller than dual N-back but a lower-friction daily option.

### 2.13 Cross-modal recall with spaced retrieval

- **Name:** Pairs (SR)
- **Faculty trained:** Verbal / declarative recall
- **How it plays:** Image ↔ word pairings introduced over time; scheduled re-exposure via FSRS/SM-2. Essentially a small Anki inside Workbench.
- **Evidence quality:** **Strong.** The testing effect (Roediger & Karpicke 2006) is one of the most reliable findings in cognitive psychology.
- **Transfer story:** Excellent for retention of the actual material. "Transfer" is the wrong frame — you build durable memory of specific content.
- **Fit:** Text trivial; images via IndexedDB blobs. FSRS reimplementation is ~200 lines.
- **Dual-task composability:** Low (defeats the point).
- **Fun factor:** 4/5 — only if the content is something you want to learn. Empty-content drills are boring.

### 2.14 Change blindness

- **Name:** Spot the Change
- **Faculty trained:** Visual attention, scene memory
- **How it plays:** Two images alternate rapidly with a brief blank ("flicker paradigm" — Rensink, O'Regan & Clark 1997). One element differs. Find it.
- **Evidence quality:** Strong as a phenomenon. As a training target: limited literature. I flag this as **theoretical** — I am not confident there is a good training study.
- **Transfer story:** Speculative. Fun, not well-validated.
- **Fit:** Medium — needs image pairs or procedural scene generation. Static JPG pairs in IndexedDB is the simplest path; SVG scene generation is more elegant but more code.
- **Dual-task composability:** Low.
- **Fun factor:** 5/5. Genuinely compelling; the "how did I miss that" moment is addictive.

### 2.15 Attentional blink (T1/T2 lag paradigm)

- **Name:** Blink
- **Faculty trained:** Temporal attention
- **How it plays:** Rapid serial visual presentation (RSVP) of characters at ~10 Hz. Two targets are embedded (T1, T2). Identify both. The "attentional blink" is the empirically robust finding (Raymond, Shapiro & Arnell 1992) that T2 is missed if it appears 200–500 ms after T1.
- **Evidence quality:** Strong phenomenon; training claims exist but are niche.
- **Transfer story:** Narrow. Mostly a demonstration task.
- **Fit:** Medium — needs precise ~100 ms timing. `setTimeout` is imprecise at 10 Hz; use `requestAnimationFrame` or pre-scheduled absolute times. Still vanilla JS, no extra deps.
- **Dual-task composability:** Low (already high-temporal-load).
- **Fun factor:** 4/5. Unusual; the introspective "I genuinely didn't see it" is novel.

---

## 3. Dual-task and composition opportunities

Dual-task composition is where Workbench becomes more interesting than any single brain-trainer on the market. Dual N-back is the canonical example. Three compositions beyond it:

**1. Spatial N-back + Running arithmetic.** Positions on-screen while spoken single digits are summed (last three). Two updating streams across visual and verbal channels. Evidence: "span + math" compositions appear in WM literature (Conway et al. 2005).

**2. Corsi + verbal span concurrently.** Watch a Corsi sequence while a digit is spoken at each flash; reproduce the spatial sequence, then recall the digits. Baddeley (1992)'s phonological-loop vs visuospatial-sketchpad dissociation predicts concurrent load on different modalities compounds less than same-modality load — so this is a *calibration* exercise for modality-specific capacity. Diagnostically interesting; moderately fun.

**3. Stroop + task-switch.** Respond to ink colour OR word meaning depending on a cue. Combines inhibition and set-shifting (Miyake et al. 2000). High fun factor; low evidence for broad training benefit.

Evidence that "dual-task training improves Gf" is thin — it is essentially the Jaeggi claim. Frame composition as *harder and more interesting*, not *makes you smarter*.

---

## 4. Ranked shortlist — next 5 mechanics to add

Ranking criteria: **(evidence quality × fun factor × adherence potential) / implementation cost.** Explicit scoring is not useful because the numbers are noisy; what matters is the combined judgement below. Spaced retrieval gets a bump because it is the only family with strong far-transfer evidence. Mechanics already on the home screen are excluded.

1. **Pairs (SR)** — the one mechanic with robust evidence; also the one that produces durable real-world value (learning actual content). Biggest upgrade to Workbench's honesty story.
2. **Spatial N-Back** — cheap fork of existing dual N-back; gives a lower-friction daily option on tired days when audio feels like too much.
3. **Switchboard (task-switching)** — adds an executive-function axis currently absent; high fun factor; cheap to build.
4. **Reverse Span** — adds a clean verbal WM-manipulation measure; trivial to implement; good diagnostic complement to Corsi.
5. **Stroop** — iconic, intrinsically engaging, composes well with task-switching for later dual-task work.

---

## 5. Implementation notes for the top 3

### 5.1 Pairs (SR)

Needs an SR scheduler — FSRS is well-documented and ~200 LOC. Stimulus bank lives in the existing `stimuli` store (SPEC §5.1); extend the `srs_state` field with FSRS's stability/difficulty/retrievability triple. A Pair = `{ id, promptType: 'image'|'text', prompt, answer, mechanic: 'pairs' }`.

Stimulus generator sketch:

```js path=null start=null
function nextPair(stimuli, now) {
  // FSRS "next review" selection: pick any pair whose due_at <= now,
  // or the pair with the smallest retrievability gap if none due.
  const due = stimuli.filter(s => s.srs_state.due_at <= now);
  if (due.length) return due[Math.floor(Math.random() * due.length)];
  return stimuli.sort((a, b) => a.srs_state.due_at - b.srs_state.due_at)[0];
}
```

Response surface: text input with Enter to submit. Self-grade on a 4-point scale (Again / Hard / Good / Easy) after the answer reveals, feeding FSRS.

Difficulty axis: "level up" is not meaningful here; instead expose **daily volume** (how many pairs per session) and **target retention** (FSRS parameter, default 0.9). The staircase in `app.js` does not apply cleanly — Pairs should bypass the staircase and instead write its own DifficultyState row encoding `{ daily_target, retention_target }`. SPEC §4's `getDifficultyState`/`setDifficultyState` are flexible enough for this; no interface change needed.

Async init: yes — needs to pre-load the due pair list from IndexedDB before first trial. The Mechanic contract in SPEC §4 says `init` returns `void`; making it `async` is a small but real change. Cleanest fix: `init` remains sync but the first trial is deferred until an internal `loadPairs()` promise resolves.

Default trials per session: 20 pairs. Audio context not needed.

### 5.2 Spatial N-Back

Fork `variants/v4-hybrid/mechanics/dual-n-back.js`. Remove the audio letter stream, the `A` key handler, and the `_speak` method. Stimulus becomes `{ n, gridCell }`; response becomes `{ visualPressed: bool }`. Evaluation logic simplifies to a single comparison.

```js path=null start=null
const nBackCell = history[history.length - n]?.gridCell;
const matchExists = nBackCell === current.gridCell;
const correct = visualPressed === matchExists;
```

Response surface: `L` key or click the visual button. Difficulty axis: same N as the dual version. Default trials per session: 20. No audio context. Fully synchronous init.

Interface constraints: none — this is the simplest possible Mechanic.

### 5.3 Switchboard (task-switching)

Stimulus generator: on each trial, pick a coloured shape (colour ∈ {red, green, blue}; shape ∈ {circle, square, triangle}) and a cue (`colour` or `shape`). Cue changes with ~50% probability relative to the prior trial.

```js path=null start=null
function nextTrial(prev) {
  const colour = pick(['red','green','blue']);
  const shape  = pick(['circle','square','triangle']);
  const cue    = Math.random() < 0.5 ? 'colour' : 'shape';
  return { colour, shape, cue, switched: prev && cue !== prev.cue };
}
```

Response surface: three keys (e.g. `J`, `K`, `L`) mapped to the three values on the cued dimension. Because colour and shape share three options each, the mapping stays consistent.

Difficulty axis: "level up" tightens the response-time deadline. Level 1 = 2500 ms, each level shaves 200 ms down to a floor of 900 ms. Miss the deadline → incorrect + `missed: true`. This keeps Switchboard comparable to the other mechanics' staircase discipline.

Default trials per session: 30 (short and punchy). No audio context. Fully synchronous init. The `missed` field in `TrialResponse` (SPEC §4 typedef) applies cleanly.

---

## 6. What NOT to add and why

**Simon-says beyond MVP.** Included in §2 for completeness; do not build past the simplest version. Adults asymptote fast and it becomes a patience test. If added, cap at level 12.

**Memory-palace / method-of-loci trainers.** Method-of-loci (Yates 1966) is a strategy you apply to external content, not a trainable game mechanic. Any mini-game version collapses into either "put things in a room" (boring) or cued recall (which is just Pairs). Skip.

**IQ-test-style composite batteries.** Raven's-Progressive-Matrices-style problems look serious but training on Raven-shaped items teaches Raven-specific heuristics — the exact Lumosity failure mode the FTC settled over. If estimating Gf matters, take one validated test annually; do not drill.

**Reaction-time-only games.** Pure choice-RT trains almost nothing beyond the task. Useful as a baseline measure, not a daily mechanic.

**"Brain age" composite scoring.** A single number hides the per-mechanic progress that is the actual honest signal and implies a validity the composite lacks. Keep per-mechanic dashboards.

**Face-name learning as a standalone mechanic.** Fits into Pairs (SR) with image + text. A bespoke face-name game duplicates logic without adding capability.

**WebGL, WebAudio synthesis, or video.** The Workbench contract (SPEC §1, §2, §9) is vanilla HTML/CSS/JS over IndexedDB, no build step. 3D rendering and real audio synthesis violate the architecture; 2D mental rotation and `SpeechSynthesisUtterance` are fine.

**"Emotional intelligence" or "creativity" trainers.** Poorly defined constructs, poorly measured, thin training literature. Including them would undermine §1's honest framing. Hard skip.

---

## Citations

High confidence (HC) = I am confident the paper exists roughly as cited. Where I am unsure of venue/year I note a search term.

- Simons et al. (2016), *Do Brain-Training Programs Work?*, *Psychological Science in the Public Interest* — HC.
- Shipstead, Redick & Engle (2012), *Is working memory training effective?*, *Psychological Bulletin* — HC.
- Jaeggi, Buschkuehl, Jonides & Perrig (2008), *Improving fluid intelligence with training on working memory*, PNAS — HC.
- Redick et al. (2013), *No evidence of intelligence improvement after working memory training*, *JEP: General* — HC.
- Melby-Lervåg & Hulme (2013), *Is working memory training effective? A meta-analytic review*, *Developmental Psychology* — HC.
- Owen et al. (2010), *Putting brain training to the test*, *Nature* — HC.
- Roediger & Karpicke (2006), *Test-enhanced learning*, *Psychological Science* — HC.
- Kirchner (1958) — origin of the N-back task. Exists; venue uncertain. Search term: "Kirchner 1958 n-back original".
- Corsi (1972), dissertation — origin of Corsi blocks. Search term: "Corsi 1972 block-tapping McGill".
- Stroop (1935), *JEP* — HC.
- Shepard & Metzler (1971), *Science* — HC.
- Rogers & Monsell (1995), *JEP: General* — HC.
- Miyake et al. (2000), *Cognitive Psychology* — HC.
- Baddeley (1992), *Science* — HC.
- Conway et al. (2005), *Psychonomic Bulletin & Review* — HC.
- Treisman & Gelade (1980), *Cognitive Psychology* — HC.
- Rensink, O'Regan & Clark (1997), *Psychological Science* — HC.
- Raymond, Shapiro & Arnell (1992), *JEP: HPP* — HC.
- Uttal et al. (2013), *Psychological Bulletin* — medium confidence on exact year; search term: "Uttal malleability spatial skills meta-analysis".
- FTC Lumosity settlement (2016) — HC; search term: "FTC Lumosity settlement 2016".
- Yates (1966), *The Art of Memory* — cultural history, not cognitive evidence.

Do not trust any URL I have not seen today.

— end —
