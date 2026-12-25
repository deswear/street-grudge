# Junie task 1: let players choose their fighter in the booth

Read `.junie/guidelines.md` first and follow it. Show me your plan before you edit.

## Problem
In booth mode the match is always ZEYNEP against SELIN. `getBoothPair()` in `src/game.js` returns a fixed pair, and `styles.css` hides `#fighterPicker` and `#pickFighterLabel` under `body.booth-active` because the choice would do nothing.

## What to build
1. On the title screen, player 1 changes fighter with A / D and player 2 with the left / right arrows. On a gamepad each player uses their own d-pad or stick. The two large fighters on the title screen change at once. Any other button still starts the match.
2. The pair on the title screen is the pair that fights, that appears on the big screen, and that is saved in the match telemetry.
3. The five fighters in `SG.PLAYABLE_ROSTER` can be picked. The boss cannot. Both players may not hold the same fighter: skip the one already taken.
4. In OPTIONS, show `#fighterPicker` again for the booth. It sets player 1.
5. After a match the winner stays on with their fighter. When the kiosk returns to the title by itself, the pair goes back to ZEYNEP and SELIN.
6. On the title screen, show each fighter's name under them and a small left / right hint. Keep it to that: no cards, no panels, no stats.

## Where to look
- `src/game.js`: `getBoothPair()` is the only place that decides the pair. Also `isHeroStartKey()`, `syncHero()`, `renderFighterPicker()`, and the gamepad code that starts a match from the title.
- `src/sidefighter.js`: `renderMenuBackdrop()` builds `heroPair` from `getBoothPair()`. It must rebuild when the pair changes.
- `styles.css`: the rule marked "Booth matches use a fixed pair".

## Do not
- Add fighters, modes, moves or image files.
- Change damage, speed or the 30-match simulation. It must keep using ZEYNEP and SELIN and give the same numbers.

## Done when
- New tests cover: moving through the roster wraps around, the taken fighter is skipped, the boss is never offered, and the default pair is ZEYNEP and SELIN. Put the choosing logic in a pure function in `src/booth.js` so Node can test it.
- New text exists in both TR and EN. English text has no Turkish letters.
- These pass: `node --check` on every file in `src/`, `node --test tests/*.test.js tests/*.test.mjs`.
- `node scripts/build-single-file.js` has been run and its output is in the commit.
- You played it in the browser: pick DEMIR and KEREM, start, and check that they are the ones fighting.
