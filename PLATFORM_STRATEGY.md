# Workbench — Platform Strategy

> Written: 2026-04-18. Stack baseline: vanilla HTML/CSS/JS, `type="module"`, raw IndexedDB, no build step, runs from `file://` on Jack's desktop. See `SPEC.md` and `variants/v4-hybrid/`.

---

## 1. The Decision Tree

Before touching a line of code, answer one question: **who is this for right now?**

```
Who plays Workbench in the next 30 days?
│
├─ Just me, at my desk
│     └─► PATH A — Web PWA (ship today, free, no friction)
│
├─ Me + a few friends / EdR cohort, any device
│     └─► PATH A first (URL), then PATH B for iOS adherence
│
└─ App Store, strangers, broad distribution
      └─► PATH B (Capacitor) if you want to ship fast
          PATH C (SwiftUI) only if learning Swift is an explicit goal
```

Three paths emerge:

- **Path A — Hosted PWA.** Your existing code + a `manifest.json` + a service worker. Zero rewrite. Deploy to GitHub Pages in an afternoon. Works everywhere except iOS notifications (see §7).
- **Path B — iOS via Capacitor.** A WKWebView shell around the same web app. ~1-2 days to a TestFlight build. Unlocks reliable iOS push notifications and haptics. Requires Apple Developer account ($99/yr).
- **Path C — Native SwiftUI.** Full rewrite. Weeks of work. Recommended only if learning SwiftUI is itself the goal — e.g., EdR internship preparation.

---

## 2. Path A — Web (Hosted PWA)

### Stack

Your existing codebase needs three additions: a `manifest.json`, an icon set, and a service worker. No framework, no bundler, no `npm install`. The `type="module"` scripts already work cross-origin; hosting removes the `file://` CORS wall.

### Hosting Options

| Host | Free tier | Deploy method | Custom domain | Edge CDN | Notes |
|---|---|---|---|---|---|
| **GitHub Pages** | Yes, always | Push to `gh-pages` or GitHub Actions workflow | Yes (CNAME) | Partial (Fastly) | Simplest for a solo project already on GitHub. One YAML file. |
| **Netlify** | Yes | Drag-and-drop or git-connected auto-deploy | Yes | Yes | Adds form handling and redirects you don't need. Slightly more magic. |
| **Vercel** | Yes | Git-connected auto-deploy | Yes | Yes (global) | Designed for framework apps; overkill for static no-build. Works fine, just unnecessary. |
| **Cloudflare Pages** | Yes, generous | Git-connected or Wrangler CLI | Yes | Yes (true edge) | Best raw performance; marginal for a personal tool. Same friction as Netlify. |

**Honest recommendation:** GitHub Pages. You already have the repo, you already know git, and there is no new dashboard to learn. One Actions workflow (15 lines of YAML) auto-deploys on every push to `main`. Start there. Migrate to Cloudflare Pages only if latency becomes an issue (it won't for a personal tool).

### Persistence

IndexedDB behaves identically on `localhost`, `file://`, and a hosted origin — it is scoped to the origin, not the protocol. Your existing `db.js` requires zero changes to run on GitHub Pages.

**One gap:** data does not follow the user across devices. A session on your MacBook does not appear on your iPhone. The fix is not a backend — it's an Export/Import button (§6). Two hours of work. Ship it alongside your PWA launch.

Dexie.js is a popular thin wrapper over the raw IndexedDB API. Your `db.js` is already clean and Promise-based (see `variants/v4-hybrid/db.js`). You don't need Dexie unless the raw API starts hurting — and it isn't. Skip it for now.

### Effort to Ship

1. Add `manifest.json` with `name`, `short_name`, `icons` (at minimum 192×192 and 512×512 PNG), `display: "standalone"`, `theme_color`, `background_color`, `start_url: "."`.
2. Register a service worker that precaches `index.html`, `app.js`, `db.js`, `styles.css`, and the mechanics. A basic cache-first strategy works for a no-network app.
3. Link the manifest in `index.html`: `<link rel="manifest" href="manifest.json" />`.
4. Push to GitHub, enable Pages, done.

Total wall-clock time for a developer who has done this before: **2-4 hours**, including icon generation (use a tool like RealFaviconGenerator or just create a few PNGs in Figma/Preview).

### iOS Safari PWA Limits

Be honest about these; they matter for daily habit use:

- **Push notifications:** Web push on iOS requires iOS 16.4+ *and* the PWA to be installed via Safari's "Add to Home Screen." The UX for discovering that flow is poor — Apple does not show a browser install banner. Safari will never fire `beforeinstallprompt` (that's Chrome-only). You would have to manually instruct users. Once installed, web push works, but the permission prompt timing is finicky. For a personal tool: good enough. For friends who are not technical: annoying.
- **Background tasks:** Service Worker background sync is not supported on iOS. Your app is fully local and doesn't need background sync, so this is a non-issue.
- **`SpeechSynthesisUtterance` (Dual N-Back audio):** iOS Safari requires a user gesture before the speech API produces audio. The first utterance after page load may be silenced. You may need a "tap to start" gate before the first session on mobile. Worth testing before you ship.
- **Orientation:** Add `<meta name="apple-mobile-web-app-capable" content="yes" />` and consider an orientation lock in the manifest (`"orientation": "portrait"`) to avoid layout thrash during play.

**Desktop:** works everywhere. Chrome, Firefox, Safari, Edge. Full PWA install prompt on Chrome/Edge desktop.

### Distribution

A URL you DM to friends. That's it. No App Store, no TestFlight, no review queue.

---

## 3. Path B — iOS via Capacitor (WebView Wrapper)

### How It Works

Capacitor (by Ionic) creates an Xcode project containing a `WKWebView` that loads your bundled web assets from a local HTTP server. It is not a web-to-native compiler; it is a native shell. Your HTML/CSS/JS runs exactly as it does in Safari, with a bridge to native APIs via Capacitor plugins.

The migration from your existing codebase is shallow. The `type="module"` entry point, the raw IndexedDB in `db.js`, the CSS variables, the mechanic plugin interface — all survive unchanged inside the WKWebView.

### Commands

```bash
npm init -y
npm install @capacitor/core @capacitor/cli
npx cap init "Workbench" "dev.jackmassey.workbench" --web-dir "."
npx cap add ios
npx cap sync
npx cap open ios   # opens Xcode
```

In Xcode: select your development team, choose a simulator or connected device, press Run. For TestFlight: Product → Archive → Distribute → TestFlight.

One gotcha: the `top-level await` in `db.js` (`const db = await openDB()`) requires a modern JS engine. WKWebView on iOS 15+ supports top-level await in modules. Minimum deployment target: iOS 15. That covers ~97% of active iPhones as of early 2026.

### Native Features You Gain

- **Local notifications** via `@capacitor/local-notifications`. Schedule a daily nudge at a user-chosen time. This is the single most valuable native feature for a habit app. Install: `npm install @capacitor/local-notifications && npx cap sync`.
- **Haptic feedback** via `@capacitor/haptics`. Tactile confirmation on Corsi taps. One-line change in `corsi-block.js`: `Haptics.impact({ style: ImpactStyle.Light })` on each tap.
- **Share sheet** via `@capacitor/share`. Useful later if you want to share a session summary.
- **Background app refresh:** limited and unreliable. Do not depend on it. Use local notifications instead.

### App Store Submission Flow

1. **TestFlight internal testing** (up to 100 testers added to your App Store Connect team) — no Apple Review required. This is your first step after a passing Xcode build. Share a TestFlight link; testers install via the TestFlight app.
2. **TestFlight external testing** (up to 10,000 testers) — requires a **Beta App Review** by Apple, which is lighter than full App Store review but is a real review. Expected turnaround: 1-3 days.
3. **App Store submission** — full App Store Review. Must pass compliance requirements (see §5). Expected turnaround: 1-7 days for first submission.

### Effort

1-2 days to a TestFlight internal build, assuming:
- You have an Apple Developer account ($99/yr).
- You have Xcode installed and a signing certificate set up.
- Your web app already passes basic smoke tests on iOS Safari (test this first — see §2).

Pain points: Capacitor plugin version drift (pin your versions), `npx cap sync` forgetting to run after installing plugins, Xcode simulator being slow. None of these are blockers.

---

## 4. Path C — Native SwiftUI Rewrite

Discard the web app. Rewrite the mechanic plugin interface in Swift protocols, persistence in SwiftData, UI in SwiftUI.

**What you gain:** genuinely native feel, first-class `UserNotifications`, `UIImpactFeedbackGenerator` for haptics, iCloud/CloudKit sync if you want it later, App Store review team will not flag WebView-based apps as low-effort (a real concern for Capacitor apps in some categories).

**What it costs:** a full rewrite. The mechanic plugin architecture in SPEC §4 is clean, but translating it to Swift protocols is a week of work before you have a single playable session. Xcode's build cycle is slower than web iteration. Adding a new mechanic means Swift code, not one JS file.

**Honest assessment:** Path C is the wrong choice unless Swift and SwiftUI are explicit learning goals — for example, if the EdR internship requires iOS development experience. In that case, Path C is the *right* choice: you get a portfolio piece, you learn the platform, and the final product is genuinely polished. If you are not trying to learn SwiftUI, Path B gives you 90% of the native benefit in 10% of the time.

---

## 5. App Store Compliance — The Lumosity Problem

This is the section that can kill your submission or, worse, attract regulatory attention.

In January 2016, the FTC reached a $2 million settlement with Lumos Labs (makers of Lumosity) over claims that their app could "sharpen performance in everyday life," "improve performance at school and work," and "reduce or delay cognitive decline." The FTC found these claims were made without reliable scientific evidence. This is not an edge case — it is the defining precedent for the entire brain-training app category. Search: "FTC Lumosity settlement 2016" to read the consent order directly.

**What Workbench must not say** in App Store metadata, screenshots, or in-app copy:
- "Improves intelligence," "raises IQ," "makes you smarter."
- "Reduces cognitive decline," "prevents memory loss," "protects the brain."
- "Boosts productivity," "enhances focus," "sharpens your mind" — these are softer but still FTC-adjacent.
- Any specific numerical claim ("train 10 minutes a day, see 20% improvement") without peer-reviewed citation.

**What Workbench can say:**
- "Cognitive training exercises based on published paradigms (dual N-back, Corsi block)."
- "Adaptive difficulty to maintain challenge."
- "Track your performance over time on standardized tasks."
- "Evidence caveat: transfer to general intelligence is contested in the literature. We don't claim otherwise."

The SPEC §10 onboarding copy already gets this right: *"evidence-adjacent tasks"* and *"no claims beyond what the research actually supports"* are defensible phrases. Keep them in any App Store description.

**App Store category:** choose **Education** over Health & Fitness. Education attracts less health-claim scrutiny (no implied therapeutic benefit), and Workbench is accurately described as an educational tool — it is a training instrument, not a wellness product. Health & Fitness would invite comparisons to apps that have been rejected for overclaiming efficacy.

**Include a citations screen** in the app (an "About" or "Science" screen). List:
- Simons et al. 2016, "Do Brain-Training Programs Work?" *Psychological Science in the Public Interest* — this is the honest meta-analysis that concludes training effects are task-specific. Citing it proactively signals good faith.
- Jaeggi et al. 2008 (the original dual N-back paper) and Shipstead, Redick & Engle 2012 (the main critique) — showing you read both sides is better than cherry-picking.

**Monetization:** keep Workbench free with an optional tip/donation IAP if you want to monetize at all. Paid apps attract more review scrutiny on efficacy claims. Free with donation is the lowest-friction path through App Review.

**Apple Privacy Manifest** (required since May 1, 2024 for new App Store submissions): add a `PrivacyInfo.xcprivacy` file to your Xcode project. Workbench collects no user data, makes no network requests, and uses no third-party SDKs with tracking. Your manifest will declare zero accessed API types and zero collected data types. This is a five-minute task.

---

## 6. Data, Privacy, and IndexedDB Portability

**The core constraint:** IndexedDB in a hosted PWA is scoped to the origin. IndexedDB in a Capacitor WKWebView is scoped to the app bundle. In neither case does data sync across devices automatically. A user who plays on their Mac will not see that data on their iPhone.

**The pragmatic fix:** an Export/Import JSON button. Estimated effort: 2 hours.

Export: iterate all IndexedDB stores (`sessions`, `trials`, `difficulty_state`, `meta`), serialize to a single JSON object, trigger a download via `URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))`.

Import: `<input type="file" accept=".json">`, read with `FileReader`, parse, and `put()` each record back into its store. Confirm before overwriting.

This is a forever-viable no-backend strategy. The user carries their data in a file. It works on the web version and in the Capacitor version (file system access via `@capacitor/filesystem` or the browser's file picker, which WKWebView supports).

**CloudKit sync** would require Path C (native SwiftUI) and adds weeks of scope. Don't spec it now. The Export/Import button buys you indefinite time.

---

## 7. Notifications for Daily Adherence

Daily-streak mechanics (already in the SPEC — see §3.1) only work if users come back. Notifications are the single highest-leverage feature for habit formation in a cognitive training app.

| Path | Notification capability | Quality |
|---|---|---|
| A — Web PWA (desktop) | Via browser notification API, works well on desktop Chrome | Good |
| A — Web PWA (iOS Safari) | Requires iOS 16.4+, installed PWA, manual permission grant, no background delivery | Weak |
| B — Capacitor | `@capacitor/local-notifications`, fully offline, scheduled reliably | Good |
| C — SwiftUI | `UserNotifications` framework, first-class | Best |

**Recommendation:** If daily adherence is a goal, Path A alone is insufficient for iOS users. Path B's `@capacitor/local-notifications` is the practical answer. If you are building for desktop use only, Path A's browser notifications work.

Do not invest in notification infrastructure on Path A iOS until you've confirmed users actually install the PWA. Most iOS users will not discover "Add to Home Screen" without explicit guidance.

---

## 8. Costs and Timeline Summary

| Path | Effort | $/yr | Time to first user | Notifications | App Store |
|---|---|---|---|---|---|
| A — Web PWA | Hours | $0 | Same day | Weak on iOS | No |
| B — Capacitor | 1-2 days | $99 | ~1 week (TestFlight) | Yes | Yes, after review |
| C — Native SwiftUI | Weeks | $99 | 1-2 months | Yes, first-class | Yes |

---

## 9. Recommendation

**Start with Path A. Then add Path B if iOS adherence matters.**

Ship to GitHub Pages today. The existing `variants/v4-hybrid/` code is production-ready. No build step, no dependencies, no configuration. The three additions (manifest, service worker, icons) are mechanical work. You'll have a URL to DM to people within an afternoon.

After two weeks of actual use, you'll know whether the daily-nudge gap is real for you. If you are consistently opening the desktop browser out of habit, Path A is sufficient indefinitely. If you are missing days because you don't have a morning phone notification, that is the signal to do Path B. One-to-two days of Capacitor work solves it.

Path C only if you want to learn SwiftUI as a deliverable. The EdR internship prep is a legitimate reason. Otherwise it is overengineering.

Do not go to the App Store unless you have a reason. TestFlight (Path B) gives you all the iOS capability with no public distribution obligation.

---

## 10. Concrete Next Actions — 3 Commits

The recommended path is **A → B**. Here are the first three commits for Path A, which you execute today.

**Commit 1 — PWA shell**

Files to add: `manifest.json`, `icons/icon-192.png`, `icons/icon-512.png`, `sw.js` (service worker stub with cache-first for app shell), `.github/workflows/deploy.yml` (GitHub Pages Actions workflow).

```
chore: add PWA manifest, icons, and service worker; deploy to GitHub Pages via Actions
```

The service worker should precache: `./`, `app.js`, `db.js`, `styles.css`, `mechanics/dual-n-back.js`, `mechanics/corsi-block.js`. Use a cache name versioned by a timestamp or hash so cache-busting on deploy is explicit.

**Commit 2 — iOS Safari polish**

Edit `index.html`: confirm `<meta name="viewport" content="width=device-width, initial-scale=1.0" />` is correct (it is — already in v4-hybrid). Add:
- `<meta name="apple-mobile-web-app-capable" content="yes" />`
- `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />`
- `<meta name="theme-color" content="#0f0f13" />` (matches `--color-bg`)

In `styles.css`, add:
- `* { -webkit-tap-highlight-color: transparent; }` to suppress tap flash on tappable elements.
- Ensure all tap targets (Corsi blocks, nav buttons) are at minimum 44×44 CSS pixels.

Add a user-gesture guard for `SpeechSynthesisUtterance` in `dual-n-back.js`: on iOS, call `speechSynthesis.speak(new SpeechSynthesisUtterance(""))` on first tap interaction before the session loop starts.

```
fix: iOS Safari PWA polish — viewport meta, status bar, tap-highlight, SpeechSynthesis gesture guard
```

**Commit 3 — Export/Import JSON**

Add an "Export data" button to the History screen and an "Import data" button (or place both in a minimal Settings panel). Implement as described in §6.

```
feat: add Export/Import JSON for IndexedDB data portability
```

---

*End of PLATFORM_STRATEGY.md. ~2,600 words. Decision is yours; the path is clear.*
