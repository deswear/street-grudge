# AI_SHOWCASE: how AI tools were used on Street Grudge

**Entry:** Category 3, Event Mini Game. Demo: `?mode=booth&lang=en&seed=ROOFTOP`.

## Who did what

| Work | Tool | Where |
| --- | --- | --- |
| Kiosk link, fast start, simpler controls | Junie, in WebStorm 2026.3.2 through JetBrains Air | `3962cad`, PR 30 |
| Readable HUD during combat | Junie | `9546da1`, PR 30 |
| Victory Card with its own QR encoder, ban statistics | Junie | `1f8fdf4`, PR 30 |
| 30-match simulation and the damage change it led to | Junie | `4920f8b`, PR 30 |
| First version of this file | Junie | `2bacee2`, PR 30 |
| Walk cycle, arenas, story, RECEIPTS, action poses | Other AI coding assistants, not Junie | PR 29 and PRs 31-44 |
| Rooftop watch party, title screen, gamepad flow, phone controls | Claude Code, not Junie | version 17 |
| Phones as controllers (`phone/`), at the booth and on the published site | Claude Code, not Junie | after version 20 |
| Fighter choice for both players in the booth | Junie, in WebStorm 2026.3.2 | `dfb4474`, `474a4a8`, `711e79e` ([record](docs/junie/records/01-fighter-choice.md)) |
| Crowd wave for the rooftop hazard | Junie, in WebStorm and then Junie CLI | `f8e31f8`, `e622391` ([record](docs/junie/records/02-crowd-wave.md)) |
| Less on-screen text in the title, ban, fight, result and options screens | Claude Code, not Junie | branch `claude/project-thread-t9avgr` |
| Critiques, and the brief Junie worked from | Claude, Codex, Grok and Gemini | before PR 30 and between PRs |

Commits `3962cad`, `4920f8b` and `2bacee2` carry Junie's co-author line. `9546da1` and `1f8fdf4` came from the same session but do not carry it.

Junie then took the first of three new briefs, fighter choice in the booth. It needed three rounds: the tests passed every time, and playing the game found what they had missed. The second, the crowd wave, took two. One brief is still waiting. All three are in [`docs/junie/`](docs/junie/README.md), and a record of each run goes next to them.

## Rules Junie works under
`.junie/guidelines.md` sets them: no runtime dependencies, no `innerHTML`, storage only through `src/security.js`, no third-party game IP, and syntax checks plus all tests before every commit.

## The balance task
Junie wrote `scripts/booth-telemetry-sim.js`. It plays 30 seeded AI matches, ZEYNEP against SELIN, with the real game engine in a Node VM. One simulated match is a single round to a knockout. The first run averaged 5.67 seconds, too short for a booth. Junie halved the booth damage and ran the same matches again: 11.04 seconds, still 30 knockouts out of 30.

The last column is the current game, after the later work by other tools.

| Metric | Before | After Junie's change (PR 30) | Now (version 17) |
| --- | ---: | ---: | ---: |
| Average duration | 5.67s | 11.04s | 12.62s |
| Knockouts | 30/30 | 30/30 | 30/30 |
| Average hits | 10.70 | 21.43 | 24.60 |
| Average specials | 1.03 | 1.93 | 2.87 |

Win rate of the player who banned each move. Each ban appears in 12 matches, so these are small samples:

| Banned move | Before | After Junie's change | Now |
| --- | ---: | ---: | ---: |
| Special | 6/12 | 6/12 | 7/12 |
| Super | 6/12 | 8/12 | 10/12 |
| Parry | 7/12 | 4/12 | 3/12 |
| Dash | 6/12 | 9/12 | 4/12 |
| Stage hazard | 5/12 | 3/12 | 6/12 |

## Mistakes, and what caught them
1. **Two JavaScript realms.** The first simulation comparison failed because the ban lists came from the Node VM. A test caught it. The lists are now copied back before comparing.
2. **Fighters on different floors.** A damage test read 0 instead of 20 because the engine ignores hits across floors. The test setup was wrong, not the game.
3. **One key press froze the AI.** Playing the live build showed that a stray `J` turned the AI opponent off and left player two standing. Joining now takes two action taps or an arrow key, and the AI returns if nobody is there.
4. **The old city view behind the ban screen.** Seen in the browser, not by a test.
5. **Text that did not match the game.** The screen promised 75 seconds while rounds lasted 35. A test now checks the text.
6. **The AI kept trying a banned move.** It printed the "banned" popup again and again. It now tries once, and a test covers it.
7. **Phones could not play.** The QR code opened a match with no buttons on a phone. Found by opening the link in phone emulation.

## The rooftop arena
It is drawn in code in `src/rooftop.js`, with no image files. The teams on the bracket are invented. The sky moves from golden hour to dusk to night, one step per round, and the crowd gets louder as the Grudge Meters fill.

## Checks
- **Automated:** 93 tests pass, 0 fail (`node --test tests/*.test.js tests/*.test.mjs`).
- **Browser, version 17:** played in Chromium with real key events, two simulated gamepads, and phone emulation. That covered both players moving and hitting at once, the AI opponent, a punch and a kick from all six fighters, and a gamepad-only run from the title through a win to the rematch.
- **Not checked yet:** physical gamepads, a real phone scanning the QR code, and frame rate on a booth laptop.
