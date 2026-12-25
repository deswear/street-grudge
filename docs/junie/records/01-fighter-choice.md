# Record: fighter choice in the booth

- Date and WebStorm version: 25 December 2026, WebStorm 2026.3.2, Junie Lite through JetBrains AI
- Commits by Junie: `dfb4474`, `0497a90` (merge of `main`), `474a4a8`, `711e79e`
- Files Junie changed: `index.html`, `src/booth.js`, `src/config.js`, `src/game.js`, `styles.css`, `tests/booth.test.mjs`, `tests/gameplay-fixes.test.mjs`, `street-grudge-tek-dosya.html`
- Result: 98 tests pass. The 30-match simulation is unchanged (12.62 s average, 30 of 30 knockouts).

It took three rounds in one session. The prompts below were pasted by the project owner. Claude wrote the prompts and tested each round, but wrote none of the feature code.

## Round 1, `dfb4474`

> Create a new branch feat/junie-fighter-choice from main. Read docs/junie/01-fighter-choice.md and do exactly what it says. Show me your plan first and wait for my OK. When the tests pass, commit with Junie as co-author. Do not push or merge.

Junie connected the picker in OPTIONS to the booth and made the winner keep their fighter. All 94 tests passed, but the task was half done. Playing it showed:
- no fighter choice on the title screen, and no names or hints
- the first pair was KEREM and SELIN, not ZEYNEP and SELIN
- the kiosk came back to the title with the last pair and an open options menu

![Junie's summary after round 1](01-junie-round-1.jpg)

## Round 2, `0497a90` and `474a4a8`

The prompt listed the missing points and asked Junie to merge `main` first. Junie added the choice for both players on keyboard and gamepad, the names and hints, the default pair and the reset. It reported 97 passing tests. Playing it showed:
- the hint overlapped PRESS ANY BUTTON at 1280x720
- with a champion on stage, the champion's own keys changed a hidden choice, so the challenger could not reach every free fighter
- after the 45 second result timeout, the old pair stayed until the demo had run

![Junie's summary after round 2](01-junie-round-2.jpg)

## Round 3, `711e79e`

The prompt named those three faults. Junie fixed all three and added a test for the champion case. No fault was found when it was played again.

![Title screen after round 3](01-title.jpg)

## How it was checked

In Chromium: DEMIR and KEREM picked on the title and seen in the match, the roster wrapping both ways, a champion staying on, both kiosk resets, four screen sizes, Turkish and English. Gamepads were simulated. No physical gamepad was used.

## Changed afterwards, not by Junie

The cache version went from 18 to 19 and the single file was rebuilt.
