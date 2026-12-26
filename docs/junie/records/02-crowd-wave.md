# Record: crowd wave for the rooftop hazard

- Date: 25 and 26 December 2026
- Tool: Junie, in the WebStorm panel for round 1 and Junie CLI for round 2 (confirmed by the project owner)
- Commits by Junie: `f8e31f8`, `e622391`
- Files Junie changed: `src/booth.js`, `src/config.js`, `src/rooftop.js`, `src/sidefighter.js`, tests, `street-grudge-tek-dosya.html`
- Result: 103 tests pass. The 30-match simulation gives exactly the same output as before.

It took two rounds. Claude wrote the round 1 prompt, tested the result and wrote this record, but none of the wave code.

## Round 1, `f8e31f8`

> Run git fetch origin, then create a new branch feat/junie-crowd-wave from origin/main. Read docs/junie/02-crowd-wave.md and do everything in it. In your plan, list every point under "What to build", "Do not" and "Done when", and say how you will do each one. Wait for my OK. Before you say you are done, go through that list again and tell me for each point whether it is done and how you checked it. Show me the 30-match simulation output from before and after. Commit with Junie as co-author. Do not commit .junie/plans or any browser profile folder. Do not push or merge.

Junie added the wave, the new popup text and hint, and paper slips thrown from the crowd. The wave started at the attacker, so fans standing behind that point never moved.

## Round 2, `e622391`

The exact prompt was not kept. Junie made the wave start at the visible edge of the crowd behind the attacker, and added tests for both edges and both directions. It reported 103 passing tests and an unchanged simulation, and said it could not play the game in a browser.

## How it was checked

Claude ran it in Chromium. The wave runs left to right for player 1 and right to left for player 2, crosses the visible crowd and settles before the 1.75 seconds are over. Six of the 18 slips start at crowd height. The popup is right in English and Turkish. No fault was found against the brief.

![The wave and its popup, after the popup change below](02-wave.jpg)

## Changed afterwards, by Claude

- Fight popups covered each other when the fighters stood close. This was older than the wave. A new popup now replaces the ones it would cover, and the red RECEIPTS popup is gone because the paper card already says it. One test was added, 104 in total.
- The cache version went from 19 to 20 and the single file was rebuilt.
