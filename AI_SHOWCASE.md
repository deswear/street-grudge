# AI_SHOWCASE — Cloud9 x JetBrains Booth Workflow

## Scope and Engineering Guardrails
- **Category:** Category 3 — Event Mini Game (`Street Grudge` Booth Duel, `?mode=booth&lang=en&seed=C9PRO`). Zero third-party runtime packages, zero CDNs, zero remote fonts/assets, and zero third-party game IP.
- **JetBrains IDE Workflow:** Developed and reviewed inside **JetBrains WebStorm 2026.3.2** with **Junie / Air** governed by `.junie/guidelines.md`:
  1. Zero external runtime dependencies — runs directly from `index.html` or the single-file offline bundle `street-grudge-tek-dosya.html`.
  2. Strict CSP & zero `innerHTML` — all dynamic DOM updates use `textContent`, DOM node APIs, or `Security.setSafeFormattedText`.
  3. All persistence routed through `src/security.js` safe storage helpers with prototype-pollution stripping.
  4. Mandatory syntax check (`node --check src/*.js`) and full Node test suite (`node --test tests/*.test.js tests/*.test.mjs`) before every PR.
- **Multi-Model Review Panel:** Combined WebStorm/Junie implementation passes with structured critiques from **Claude, Codex, Grok, and Gemini Pro** across PRs #29–#44 to catch UX, visual, IP, and combat-readability issues early.

## Ordered Milestones (`PR #29` – `PR #44`)
1. **Booth Kiosk Loop & 10s Pick/Ban** (`3962cada`): `?mode=booth` launch query parsing, bounded seed validation, English default, ZEYNEP/SELIN Floor 1 instant face-off spawn, compact controls legend, and deterministic 10s Pick/Ban fallback resolution.
2. **HUD & Combat Readability** (`9546da1c`): Suppressed non-painted street clutter in Booth mode, elevated ban popups, added dedicated `.active-ban-strip`, unified dark-slate/sky-blue esports UI styling across modals.
3. **Offline QR Victory Card & Ban Meta** (`1f8fdf4c`): Pure-JS QR Version 6-L matrix encoder (zero external libraries), 760×460 Canvas PNG Victory Card export, daily Winner-Stays leaderboard, and persistent Ban Meta win-rate tracking.
4. **Deterministic Telemetry & Balance** (`4920f8be`): Seeded 30-match VM simulation (`scripts/booth-telemetry-sim.js`) driving Booth-only `0.5x` damage tuning (`5.67s → 11.04s` average KO duration, `21.43` avg hits, `30/30` KO rate).
5. **Articulated 3-Part Sprite Rig & Cache Busting** (PRs #32–#33): Fixed normal-walk velocity tracking (`moveVelX`), split painted sprites cleanly into back leg / front leg / upper body for alternating stride and kick poses, and unified `groundScreenY` across modes.
6. **Live Playtest Hardening & Sunset Backdrop** (PRs #34–#37): Eliminated accidental single-key `P2` AI freeze (2 action taps or Arrow movement required to join, `3.5s` idle auto-handoff back to AI), added `0.65s` `READY…` intro lock, scrubbed Capcom-adjacent strings behind automated tests, and replaced top-down canvas bleed behind `#draftModal` with `renderMenuBackdrop()`.
7. **Finalist Lock (`?v=10`, PR #38):** Focused bare `/` directly on the Booth Event Duel hero (other 4 modes neatly collapsed under `+ More Modes`), added 2-word effect hints under every Pick/Ban option, added 5 original esports watch-party grudge lines, localized fighter display names (`METRO WIND`, `SELIN`, `AUDIT SPARK`) with automated zero-diacritic EN guards, added overhead `P1` / `P2 · AI` tags, hid close-quarters `[W] METRO ▼` prompts, fixed Booth right HP bar pill contrast, appended `(n=X)` sample counts to Ban Meta, and compacted `#endModal` so the entire Victory Card fits inside `1280×720` with no vertical scrollbar.
8. **Unmirrored 1440px Arenas & Wall-Bounce (`?v=13`, PR #41):** Removed all mid-street stairs, elevators, odd-tile mirroring, and roaming clutter; locked 3 unmirrored painted arenas (`MAIN STREET`, `SUBWAY STATION`, `OFFICE SKYBRIDGE`) with corner Wall-Bounce, close-range zoom (`1.0x -> 1.08x`), and Stage Select pills.
9. **Painted Action Poses, Rage Break & Best-of-3 (`?v=14`, PR #42):** Added 8 new flood-fill keyed, baseline-aligned (`bot=252`) action pose PNGs (`kick`, `block`, `hit`, `ko`) for Zeynep and Selin (10 total with `punch`), `1.42x` arcade scale, flat grounded KO sprites, `25% -> 100%` `RAGE BREAK!!` (6s `1.30x` burst), and Best-of-3 round pips rotating arenas with loser Grudge carry-over.
10. **Signature Mechanic & 3-Act Story (`?v=15`, PR #43):** Renamed Pick/Ban slot 5 display tag to `STAGE HAZARD` (keeping canonical `hydrant` ID), added `RECEIPTS × STAGE HAZARD` (`100%` Grudge Special triggers `0.35s` receipt freeze-frame, armored guard-break, and arena-specific hazard: `GEYSER`, `EXPRESS BLAST`, or `AIR DRAFT` — disabled as `HAZARD OUT OF ORDER!` when banned), added `"ONE PASS · 2019"` 3-act story ribbons (ending with Chief Inspector Tarik's `"47 warnings"` inspection joke), and stamped red `APPROVED` + winning receipt quote onto the offline `760×460` QR Victory Card.
11. **Full-Roster Painted Action Poses & Super Balance (`?v=16`, PR #44):** Generated, flood-fill keyed, baseline-aligned (`bot=252`), and palette-swapped 20 additional action pose PNGs covering **all 6 fighters** (`kerem`, `demir`, `kadir`, `boss_tarik`, `zeynep`, `selin` — **30 painted action PNGs total** across `punch`, `kick`, `block`, `hit`, `ko`), extended painted punch pose rendering across `uppercut`, `fireball`, `super`, `lightning_blitz`, and `receipts`, and tuned Ultra Super orb damage (`18 -> 13`).

## Telemetry Evidence (Seeded Headless VM Simulation)
`node scripts/booth-telemetry-sim.js` runs the real `SideFighterEngine` in a seeded Node VM across 30 ZEYNEP-vs-SELIN AI matches (each ability appears in 12 ban selections):

| Metric | Before `0.5x` Booth damage | After `0.5x` Booth damage (`#29`) | Current (`?v=16`, `#44`) |
| --- | ---: | ---: | ---: |
| Matches | 30 | 30 | 30 |
| Average duration | 5.67s | 11.04s | 12.81s |
| KO rate | 30/30 (100%) | 30/30 (100%) | 30/30 (100%) |
| Average recorded hits | 10.70 | 21.43 | 24.57 |
| Average specials | 1.03 | 1.93 | 2.77 |

Ban-picker win rates (`wins / appearances`, rounded):

| Banned ability | Before | After `#29` | Current `#44` |
| --- | ---: | ---: | ---: |
| `special` | 6/12 (50.0%) | 6/12 (50.0%) | 9/12 (75.0%) |
| `super` | 6/12 (50.0%) | 8/12 (66.7%) | 10/12 (83.3%) |
| `parry` | 7/12 (58.3%) | 4/12 (33.3%) | 3/12 (25.0%) |
| `dash` | 6/12 (50.0%) | 9/12 (75.0%) | 3/12 (25.0%) |
| `hydrant` (`STAGE HAZARD`) | 5/12 (41.7%) | 3/12 (25.0%) | 5/12 (41.7%) |

## Honest Mistakes Caught by Tests & Live Playtests
1. **VM realm mismatch (`deepStrictEqual`):** First deterministic telemetry comparison failed because `bans` originated from the Node VM realm. Fixed by cloning arrays back into the host realm and verifying two full 30-match runs match byte-for-byte.
2. **Damage test fixture floor mismatch:** Non-Booth hit assertion returned `0` instead of `20` because fighters spawned on different floors and the engine rightly ignored cross-floor hits. Updated test fixture to place both fighters on Floor 1 (`10` Booth vs `20` non-Booth).
3. **Accidental P2 AI freeze in Booth mode:** Live browser playtest caught that pressing `Enter` or a single accidental `KeyJ` switched P2 off autopilot. Removed `Enter`, required 2 action taps (`1.4s`) or Arrow keys to join, and added `3.5s` idle auto-return to AI.
4. **Top-down canvas leaking behind Pick/Ban modal:** Live visual inspection caught the legacy top-down city scene visible behind `#draftModal` and `#endModal`. Replaced with `SideFighterEngine.prototype.renderMenuBackdrop()` using the painted sunset street (`stage_street.jpg`) and gated traffic updates to `mode === 'topdown'`.
5. **EN fighter diacritic leak & HP pill contrast:** Visual judge inspection of `?v=9` screenshots caught `"METRO RÜZGARI"` / `SELİN` leaking into EN HUDs and dark text over the yellow right HP bar in Booth mode. Fixed via `SG.getFighterDisplayName()` with an automated EN diacritic test on roster display fields and high-contrast `#f8fafc` text on dark HP pill badges.
6. **Single-file CSP hash synchronization:** Every release PR regenerates `street-grudge-tek-dosya.html` via `node scripts/build-single-file.js` with LF-normalized SHA-256 `style-src` and `script-src` hashes, verified automatically by `tests/smoke.test.mjs` and `tests/security.test.js`.

## Verification Status
- **Automated suite:** **82 passed, 0 failed, 0 skipped** (`node --test tests/*.test.js tests/*.test.mjs`).
- **Syntax checks:** `Get-ChildItem src\*.js | ForEach-Object { node --check $_.FullName }` exits `0`.
- **Live browser playtests:** Verified locally against HTTP-served builds via headless browser automation and screenshot inspection across Title, Pick/Ban draft, active Booth 2P/AI combat, Pause, and End/QR Victory Card screens (0 console/network errors).
- **Demo video:** The final edited 60–90s Devpost showcase video (live 2-player Booth duel + phone QR scan + WebStorm/Junie walkthrough) is recorded separately for submission. Hardware FPS benchmarks across physical event laptops are not claimed here.
