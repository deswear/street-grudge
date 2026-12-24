# AI_SHOWCASE — JetBrains + Junie Workflow Story

> Submission artifact for the **Best AI-Powered Workflow Story** bonus prize (`Cloud9 x JetBrains: Sky's The Limit Hackathon 2026`).
> Keep every entry factual, diff-backed, and concise. Document real mistakes and how tests caught them.

## Environment
- **Target category:** Category 3 — Event Mini Game (Booth Kiosk Adaptation of `Street Grudge`)
- **Primary IDE / Agent:** JetBrains WebStorm / Rider + Junie *(license activation queued via hackathon registration, Dec 24, 2026)*
- **Hardware constraint:** 8 GB RAM Windows laptop, offline 60 FPS HTML5 Canvas, zero external dependencies
- **Verification baseline:** `node --test tests/*.test.js tests/*.test.mjs`

## Milestone 1 — Deterministic Booth Core (`src/booth.js`)
- **Prompt / Goal:** Extract a pure, zero-dependency module implementing the 10-second pre-match ability Pick/Ban draft, 75-second booth kiosk loop, Winner-Stays streak tracker, date-scoped daily leaderboard (top 10, 3-char sanitized initials), idle Attract Mode trigger (`15s`), and structured match telemetry collector.
- **Guardrail enforced from `.junie/guidelines.md`:** Zero direct `localStorage` calls outside `src/security.js` (checked automatically by `tests/smoke.test.mjs`).
- **Commit / Verification:** *(fill exact commit hash & test output after running)*

## Milestone 2 — Live UI Integration & Kiosk Loop *(Pending JetBrains IDE + Junie session)*
- Record `prompt → diff → test pass` for:
  1. 10-second Pick/Ban overlay in `index.html` / `src/sidefighter.js`
  2. Live Attract Mode AI-vs-AI demo loop when idle >= 15s
  3. Winner-Stays streak banner + daily leaderboard modal
  4. Telemetry-driven balance tweak (round length, combo scaling, ban impact)

## Honest AI Mistakes & Fixes Log
*(Record at least two real mistakes caught by tests, code review, or live playtesting.)*

1. **Mistake #1:** *(TBD during Milestone 2 Junie run — include exact failing test or diff excerpt)*
   - **Root cause:** ...
   - **Fix & regression test:** ...
2. **Mistake #2:** *(TBD during Milestone 2 Junie run)*
   - **Root cause:** ...
   - **Fix & regression test:** ...

## Demo Video Snippet Checklist (< 30s)
- [ ] Show `.junie/guidelines.md` inside JetBrains IDE
- [ ] Show a real failing `node --test` run turned green by a Junie-assisted diff
- [ ] Show real match telemetry JSON influencing one concrete balance adjustment
