# Junie task 2: turn the rooftop hazard into a crowd wave

Read `.junie/guidelines.md` first and follow it. Show me your plan before you edit.

## Problem
The last arena is a rooftop esports watch party. Its stage hazard still looks like wind: 18 paper slips fly across the screen and the popup says `AIR DRAFT!!`. The crowd behind the fighters does nothing.

## What to build
1. When the hazard fires on the rooftop, a stadium wave runs through the crowd in the direction of the attack. Each fan rises and raises both arms as the wave passes, then settles.
2. The wave crosses the visible crowd within the hazard's 1.75 seconds. The hit lands 0.25 seconds in, as it does now, so the wave should start behind the attacker.
3. Keep about a third of the paper slips. They are thrown by the crowd, so they start at crowd height.
4. Rename the popup: `CROWD WAVE!!` in English, `TRİBÜN DALGASI!!` in Turkish. The draft hint for the stage hazard should match ("Locks Geyser / Express / Wave").

## Where to look
- `src/rooftop.js`: `drawFan()`, `drawCrowd()` and `draw()`. Pass the wave in through `state`, for example `state.wave = { progress, dir }`.
- `src/sidefighter.js`: `stageHazard` with `kind: 'draft'` (where it is created, updated and drawn) and the function that builds the rooftop state.
- `src/config.js`: `airDraft`, in both languages. `src/booth.js`: the hint text of `hydrant` in `BAN_POOL`.

## Do not
- Change damage, push distance, the 0.25 second hit or the timer. The 30-match simulation must give exactly the same numbers before and after. Run it both times and show me both outputs.
  Careful: the slips use `Math.random()`, and the simulation is seeded. Fewer random calls will shift every number after them. Use a separate generator for looks, or keep the number of calls the same.
- Touch the subway or street hazards.
- Add image files, or real team names and logos.

## Done when
- The wave's height for one fan is a pure function with tests: zero before the wave arrives, highest in the middle, zero after, and mirrored when the direction flips.
- These pass: `node --check` on every file in `src/`, `node --test tests/*.test.js tests/*.test.mjs`.
- `node scripts/build-single-file.js` has been run and its output is in the commit.
- You played it in the browser: fill the Grudge Meter on the rooftop, use the special, and watch the wave go the same way as the attack.
