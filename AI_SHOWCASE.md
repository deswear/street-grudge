# AI_SHOWCASE — Cloud9 x JetBrains Booth Workflow

## Scope and guardrails
- **Category:** Category 3 — offline Street Grudge Booth Kiosk; no third-party runtime packages, CDNs, game IP, or remote assets were added.
- **Branch:** `feat/cloud9-finalist-polish`; work was committed in order and not pushed or merged to `main`.
- **Validation command:** `node --test tests/*.test.js tests/*.test.mjs`; separate `src/*.js` syntax checks and the embedded HTML/CSP synchronization smoke test also ran.

## Ordered milestones
1. **Kiosk launch and fast start** — commit `3962cada0487d9ff95206195e02baf33225086aa`: `?mode=booth` preference handling, bounded seed parsing, English default, clean/debug visibility switch, original ZEYNEP/SELIN Floor 1 spawn, compact controls, and no Booth shout narration.
2. **HUD and combat visuals** — commit `9546da1c09593a642f96589a8f96d3f307dc9643`: Booth décor suppression, elevated ban popups, dedicated ban strip, readable health HUD, and sky-blue/navy draft styling.
3. **Victory card and Ban Meta** — commit `1f8fdf4c9d25a77870c3647c4b09d8b424514356`: Canvas PNG card, local safe-storage ban rates, deterministic in-repo QR matrix, replay seed, and end-modal preview/download.
4. **Telemetry and balance** — commit `4920f8be408e675ceff6ea2ed81b3af34bcc23a6`: deterministic VM simulation of 30 ZEYNEP-vs-SELIN AI matches, five ability bans, and a Booth-only `0.5x` damage scale to address the measured short baseline rounds.

## Telemetry evidence
The script `node scripts/booth-telemetry-sim.js` runs the actual `SideFighterEngine` in a seeded Node VM and aggregates two ban-picker outcomes per match. Each ability appears in 12 ban selections in this 30-match sample.

| Metric | Before Booth damage tuning | After `0.5x` Booth damage |
| --- | ---: | ---: |
| Matches | 30 | 30 |
| Average duration | 5.67s | 11.04s |
| KO rate | 30/30 (100%) | 30/30 (100%) |
| Average recorded hits | 10.70 | 21.43 |
| Average specials | 1.03 | 1.93 |

Ban-picker win rates (`wins / appearances`, rounded):

| Banned ability | Before | After |
| --- | ---: | ---: |
| `special` | 6/12 (50.0%) | 6/12 (50.0%) |
| `super` | 6/12 (50.0%) | 8/12 (66.7%) |
| `parry` | 7/12 (58.3%) | 4/12 (33.3%) |
| `dash` | 6/12 (50.0%) | 9/12 (75.0%) |
| `hydrant` | 5/12 (41.7%) | 3/12 (25.0%) |

The longer rounds produced more recorded hits/specials while retaining KOs within the `75s` cap. Non-Booth damage is unchanged and is covered by `Booth balance scales incoming damage without changing non-Booth damage`.

## Verification
- Final required suite: **61 passed, 0 failed, 0 skipped** (`node --test tests/*.test.js tests/*.test.mjs`).
- Syntax pass: `Get-ChildItem src\*.js | ForEach-Object { node --check $_.FullName }` completed with exit code `0`.
- The smoke suite verified the single-file package embeds `index.html`, `styles.css`, and all `src/*.js` in exact script order with refreshed CSP hashes.
- No live browser kiosk session or demo video was recorded; balance numbers are headless VM measurements, not hardware/FPS measurements.

## Honest mistakes and test-driven fixes
1. **VM realm mismatch:** The first deterministic comparison failed `deepStrictEqual` even though telemetry values printed identically; `bans` came from the VM realm. The simulator now copies that array into the host realm, and the test compares two full 30-match runs.
2. **Damage test fixture floor mismatch:** The non-Booth damage assertion first observed `0` instead of `20` because fighters spawned on different floors and the engine correctly ignored the hit. The test now places both fighters on Floor 1 and proves `10` Booth damage versus `20` outside Booth.
3. **CSS matcher order:** A smoke assertion expected `.light` before `.dark`, but the valid stylesheet listed `.dark` first. The matcher was corrected to reflect the actual selector order; no UI CSS change was needed for that test failure.

## 4. Live Playtest & 4-Way Judge Hardening (PR #36)
After shipping the Booth polish (`?v=7`), we ran an end-to-end live playtest across both default `/` (`sf1p`) and `?mode=booth&lang=en&seed=C9PRO`, then scored every live screenshot with an internal 4-model panel (scores `64–75/100` pre-PR #36) to eliminate the highest-ROI defects:
- **Accidental P2 takeover fix:** Removed `Enter` from P2 join keys, required 2 action taps (or Arrow movement) to join P2, and added a `3.5s` P2 idle auto-handoff back to AI (`CPU TOOK OVER!`).
- **Round-start fairness:** Added a `0.65s` `READY… FIGHT!` combat lock (`roundIntroTimer`) and cleared held modal keys on match start so neither player eats frame-1 damage.
- **IP safety & test gate:** Scrubbed remaining Capcom-adjacent rival/move/mode strings (`CHUN-LIQUID`, `MADAME BISON-NETTE`, `W+U Shoryuken`, `STREET FIGHTER` labels) and added automated unit tests banning those terms plus English-catalog Turkish-diacritic leaks.
- **Unified dark esports UI:** Unified `#startModal`, `#hud`, `#pauseModal`, and `#endModal` onto one dark-slate/sky-blue system, added high-contrast dark pill backing to HP/grudge readouts, enlarged fighters (~1.22x), elevated hit popups above heads, locked banned hydrants visually with a red ban badge, and upgraded the offline 760×460 QR Victory Card poster typography.
