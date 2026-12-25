# Junie task 3: booth settings for event staff

Read `.junie/guidelines.md` first and follow it. Show me your plan before you edit.

## Problem
A person running a booth cannot change the event name or the prize, or clear today's scores, without editing code.

## What to build
1. In OPTIONS, a "Booth settings" section with three things:
   - Event name, up to 28 characters.
   - Prize line, up to 40 characters. Example placeholder: `Top streak at 17:00 wins`.
   - "Reset today's scores". The first press changes the button to "Press again to reset" for 4 seconds. Only the second press clears. It clears today's leaderboard and nothing else.
2. The rooftop big screen shows the event name at the top of the title view, and the prize line under `BEAT ZEY x4` in the leaders view. If a field is empty, the screen looks exactly as it does now.
3. The Victory Card prints the event name in small text under the game title, if there is one.
4. Settings stay on this device and survive a reload.

## Where to look
- `src/booth.js`: `readDailyLeaderboard()`, `writeDailyLeaderboard()` and `renderBoothVictoryCard()`. Put the clean-up, read and write functions for settings here.
- `src/security.js`: every read and write to storage goes through its helpers.
- `src/rooftop.js`: `screenTitle()` and `screenLeaders()`. `src/game.js`: `getMenuScreen()` passes data to them.
- `index.html`: the OPTIONS dialog is `#startModal`.

## Rules
- Staff text is untrusted. Remove control characters, trim, cap the length, and show it only with `textContent` or canvas `fillText`. Never `innerHTML`.
- While someone types in a field, game keys must not start a match, change language or mute.
- The QR address must not contain the event name or the prize.
- Plain layout: a heading, two labelled inputs and one button. No box inside a box.
- Leave both fields empty by default. Do not write any real company or team name in the code, tests or placeholders.

## Done when
- Tests cover: length limits, control characters and HTML in the text, a broken value in storage, reset clearing only today, and the card with and without an event name.
- New text exists in both TR and EN. English text has no Turkish letters.
- These pass: `node --check` on every file in `src/`, `node --test tests/*.test.js tests/*.test.mjs`.
- `node scripts/build-single-file.js` has been run and its output is in the commit.
- You played it in the browser: set both fields, reload, see them on the big screen, finish a match, and check the card.
