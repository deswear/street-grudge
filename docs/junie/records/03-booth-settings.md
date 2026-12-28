# Record: booth settings for event staff

- Date: 28 December 2026
- Branch: `feat/junie-booth-settings`
- Commit: local commit on this branch; not pushed or merged
- Files changed in this continuation: `tests/gameplay-fixes.test.mjs`, this record, and the five browser screenshots below
- Result: 121 tests pass; all 12 `src/*.js` files pass syntax checks; browser playthrough completed without console or network errors

## Prompt

> Continue Junie task 3: booth settings.
>
> First check git status and the branch `feat/junie-booth-settings`. If it exists, switch to it and keep the work already there, including uncommitted changes. If it does not exist, create it from the latest main.
>
> Read `.junie/guidelines.md` and `docs/junie/03-booth-settings.md`. Compare the task with what is already done, then show me a short plan for the missing parts before you edit.

> After I approve, finish everything under “Done when”, play it in the browser, and commit on this branch. Do not push or merge.

The implementation instruction continued: “start implementing from the plan (edits/tests as it says).”

## Plan and starting point

- Kept the existing `feat/junie-booth-settings` checkout and its work; the branch was at `26f0b3e` and the referenced layout fix `6a75db5` was already an ancestor.
- The Booth settings, sanitizing/persistence, rooftop text, Victory Card text, and existing requirement tests were already implemented. The missing coverage was the reset button’s four-second confirmation window.
- Add one focused reset-flow regression test; run source syntax checks, the complete Node suite, and the single-file builder; play the browser flow; save evidence and commit locally.

## Changes

- Added `booth score reset requires a second press within four seconds` in `tests/gameplay-fixes.test.mjs`. It verifies the first press does not clear data, timeout expiry resets the button, a second press inside the next four-second window clears only today, and older scores, Booth settings, unrelated storage, and the rendered leaderboard are preserved.
- No production source changes were needed. `node scripts/build-single-file.js` completed successfully; the generated `street-grudge-tek-dosya.html` clean hash is identical to `HEAD`, so the already-committed bundle required no new content delta.

## Done-when verification

- Existing tests cover input length limits, control characters, HTML-like text, invalid storage, clearing only today, and Victory Cards with and without an event name; the new test covers reset confirmation timing and isolation.
- Booth labels and reset text are present in Turkish and English in `src/config.js`. The English strings use no Turkish-specific letters.
- `node --check` passed for all 12 JavaScript files under `src/`.
- `node --test tests/*.test.js tests/*.test.mjs`: 121 passed, 0 failed, 0 skipped.
- `node scripts/build-single-file.js`: exit code 0; generated HTML remains byte-identical to the committed file.
- Headless Chrome: entered `Junie Test Cup 2026` and `Top streak wins at 17:00`, reloaded and confirmed both settings persisted, and verified the FIGHT button remained fully inside a `390×844` viewport (`y=762.67` to `807.67`). Played a rooftop Booth match to completion (P2 won 2–0), saved `JUN`, and inspected the rooftop title view, leaders view, and Victory Card. The board showed `JUN` and the prize line; the card showed `JUN` and the event name.

## Browser evidence

![Booth settings at a phone viewport](03-booth-settings-mobile.png)

![Booth settings and FIGHT button](03-booth-settings-options.png)

![Rooftop title view with event name](03-booth-rooftop-title.png)

![Rooftop leaders view with saved initials and prize line](03-booth-rooftop-leaders.png)

![Victory Card with winner initials and event name](03-booth-victory-card.png)

## Testing notes

- The first browser attempt clicked during the boot splash after reload; the driver was changed to wait for splash dismissal before interacting.
- The result initials field is prefilled with the winner’s initials. The first attempt appended text to that three-character value; the final run selected and replaced it with `JUN`. These were browser-driver issues, not application defects.