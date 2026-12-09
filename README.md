# Intent Keeper

**English** · [简体中文](README.zh-CN.md)

> Attention management for the age of infinite content isn't a timer or an app blocker. It's **intent gating + context protection + switch review**.

Content is generated endlessly and notifications are perfectly targeted, so every "should I look at this now?" decision lands on willpower. That cost is too high, and it fails by design. Intent Keeper takes the other direction: **let the machine judge whether the thing you just opened fits the intent you declared** — instead of handing you another task list.

A macOS desktop app built with Electron, React and TypeScript. Version `0.0.1`, MVP.

![Intent Keeper cockpit](docs/screenshots/02-policy.png)

## Screens

| Declare intent → gate policy | Guarding (no lock screen) |
| --- | --- |
| ![Cockpit](docs/screenshots/02-policy.png) | ![Guarding](docs/screenshots/03-guarding.png) |

| Switch report | Attention ledger |
| --- | --- |
| ![Report](docs/screenshots/04-report.png) | ![Ledger](docs/screenshots/05-ledger.png) |

Two gate intensities — a non-activating nudge when the policy only asks, the full card when it defers:

| Ask first (nudge) | Defer (overlay) |
| --- | --- |
| ![Nudge](docs/screenshots/07-nudge.png) | ![Gate overlay](docs/screenshots/06-gate.png) |

Sessions can be paused, and go quiet during a meeting:

| Paused | Meeting quiet |
| --- | --- |
| ![Paused](docs/screenshots/08-paused.png) | ![Meeting](docs/screenshots/09-meeting.png) |

[Full switch report](docs/screenshots/10-report-detail.png) — deferred entries you can reopen, per-app verdict toggles, and a recovery plan derived from this session.

> Screenshots use built-in demo data. Run `npm run preview:ui` to open the same UI in a browser.

---

## Why not a Pomodoro timer

| Pomodoro / app blocker | Intent Keeper |
| --- | --- |
| Slices time; forces a break when the bell rings | Guards the **intent**; time is only the boundary |
| Hard-blocks apps, so users find workarounds | **Defers + confirms**; the decision stays with you, just moved to a cheaper moment |
| Counts "how long you focused" | Answers "which attention was invested, which was harvested" |
| Ends with a single "done" | Produces a **switch report**: what interrupted you, how often you left the intent, how to recover |

The difference in one line: **not a Pomodoro timer — an intent-consistency gate.**

## How it works

1. **Declare an intent** — `For the next 90 minutes I'll finish the first draft of the gate spec`
2. **A local intent engine derives the policy** — it maps the sentence to a task archetype (deep output, build & debug, input study, visual work, sync, admin, active recovery), then produces three rule sets:
   - **Pass through**: editor, terminal, documents, browser (looking things up is part of the work)
   - **Ask first**: messaging, unknown apps → a 424×112 nudge that never takes focus
   - **Defer to the end**: social feeds, short video, shopping, news → the full overlay
3. **Gate** — when an "ask / defer" app comes to the front, a **non-blocking card** appears:
   - `Defer until the session ends` (default; also what happens after 20s of silence) → sends you back to the previous app
   - `Allow 5 minutes` → short pass, recorded as *deliberate out-of-intent*
   - `Whitelist for this session` → valid only until the session ends
   - Anything deferred is listed in the report with a button to reopen it — postponed, not deleted
4. **Review** — on finish (or early exit) you get consistency, switch count, longest streak, top interrupt sources, a timeline, per-app verdict toggles, and a recovery plan built from this session's switch pattern
5. **Ledger** — a week of attention attributed to apps and hours, plus **attention debt**: which hour and which entry point keeps harvesting you. Browser time is marked as unattributable rather than claimed as certainty

## Configuring the policy

Three layers, cheapest first. Most days you only need the second one.

| Layer | Where | Lifetime |
| --- | --- | --- |
| Whitelist for this session | gate card → *Whitelist for this session* | until the session ends |
| Permanent allowlist | Settings → 常驻白名单 | every session, every intent |
| Category rule | `electron/main/policy.ts` → `PROFILES` | every session of that archetype |

The permanent allowlist accepts three shapes, because you type whatever you know:

- the name from the Dock — `WPS Office`
- an exact bundle id — `com.workbuddy.workbuddy-ai`
- a bundle id family — `com.kingsoft.wpsoffice` also covers `com.kingsoft.wpsoffice.mac`

A workflow that legitimately alternates between two apps should never see the
gate. Polishing a deck is the canonical case: the document lives in WPS, the
rewrite happens in an assistant, and every switch between them is the work
itself. Both are classified as **workbench** (`focus`) and pass through, while
messaging stays in *ask first* and feeds stay in *defer*.

If an app is genuinely part of a task the built-in table does not know yet, add
it to the permanent allowlist instead of editing `catalog.ts` — the table only
exists to make the common case work with zero setup.

## What the MVP does

- [x] Intent input with duration parsing (`90 minutes`, `1.5 hours` inline), plus presets and a custom length — **5 minutes minimum**, 600 maximum
- [x] Local intent engine: 7 task archetypes × 9 app categories, with a readable rationale for every rule
- [x] Frontmost app monitoring via `lsappinfo` — **no accessibility permission, no screen capture**
- [x] Two-tier gate: non-focus-stealing nudge for "ask first", full overlay for "defer", keyboard `1·2·3`, auto-defer fallback
- [x] Permanent allowlist by app name, exact bundle id or bundle id family, so a two-app workflow (deck in WPS, assistant alongside) never sees the gate
- [x] After deferring, reactivates your previous app (`open -b`), escalates repeated attempts, and hands the deferred entries back in the report
- [x] Pause 10/30 minutes and automatic quiet during meetings (bundle-id based, no new permission)
- [x] Browser time marked `≈` as unattributable; per-app verdict corrections flow into both report and ledger
- [x] Idle detection (`HIDIdleTime`) so time away from the desk isn't billed as app dwell
- [x] Switch report: score, consistency, timeline, interrupt ranking, insights, recovery plan derived from the session's own switch pattern
- [x] Attention ledger: 7-day invest/harvest split, 24-hour heat strip, per-app attribution, debt by hour
- [x] Menu bar: countdown, quick stop, jump to report, update check, diagnostic log
- [x] Optional LLM tuning that **can only tighten the gate**, with automatic fallback to the local engine
- [x] All data stored locally (append-only event log + small JSON state), 60-day retention
- [x] Unit tests + CI on every push; signed/notarized builds when Apple credentials are configured; update checks from the menu; local crash log with no telemetry

## Architecture

```
electron/
  main/
    index.ts     app lifecycle, IPC, menu, notifications, smoke/screenshot harness
    session.ts   session state machine: decide, gate, bounce back, count
    monitor.ts   frontmost app polling (lsappinfo) + idle detection (ioreg)
    policy.ts    intent engine: sentence → archetype → policy (optional LLM tightening)
    catalog.ts   app catalogue: bundle id / name → category
    report.ts    report and ledger aggregation
    store.ts     local store: JSON state + append-only NDJSON events, 60-day pruning
    updater.ts   GitHub release update check (packaged builds only)
    diagnostics.ts  local rolling crash log (never leaves the machine)
    windows.ts   cockpit window + frameless gate overlay
    tray.ts      menu bar
  preload/       minimal contextBridge API
shared/          data contract shared by both processes
src/             React renderer (cockpit, guarding, report, ledger, settings, overlay)
scripts/         dependency-free PNG icon generator
```

Deliberate tradeoffs:

- **No accessibility permission for monitoring.** Only the app name is read — not window titles, not screen content. The cost: we can't yet tell "research in the browser" from "feeds in the browser".
- **The policy is deterministic.** The same intent always yields the same rules. A gatekeeper that changes its mind because of sampling temperature is worse than no gatekeeper.
- **LLMs may only tighten.** Completions can move `allow → guard → block`, never the other way, so one hallucination can't quietly unblock WeChat.
- **Deferral is the default.** Hard blocking only teaches people to quit the app.

## Run it

```bash
npm install
npm run dev         # dev mode with HMR
npm run build       # build to out/
npm run preview:ui  # inspect the UI in a browser with demo data (no Electron)
npm run pack        # unpacked .app in release/
npm run dist        # dmg + zip
```

Requires macOS. No permission prompts on first launch: reading the frontmost app goes through Launch Services, and activating the previous app uses `open`.

## Privacy

- Intents, switches and reports are written to `~/Library/Application Support/Intent Keeper/intent-keeper.json`
- No screen content, window titles or keystrokes are read
- Only if you enable **LLM tuning** does the app send the intent text plus category policy to the endpoint you configure — never app content

## Known limits / next

- Site-level detection inside Safari/Chrome (needs an extra permission; next version)
- Team attention charter: meetings, `@all`, instant messages annotated by attention cost
- Recovery coach: energy curve and wearables, replacing "fake recovery" (short-video scrolling) with low-stimulation rest
- Weekly digest and cross-device sync

## License

MIT © 2026 RiemannChow
