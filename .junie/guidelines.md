# Junie Engineering Guidelines — Street Grudge (Cloud9 x JetBrains Category 3)

These rules govern every automated or AI-assisted change made in this repository with JetBrains IDEs (WebStorm / Rider) and Junie.

## 1. Architecture & Zero-Dependency Policy
- **Zero external runtime dependencies**: Do not add npm packages, CDNs, bundlers, or remote font/asset imports. Everything must run offline directly from `index.html` and `street-grudge-tek-dosya.html`.
- **Universal pure modules**: New core logic (like `src/booth.js`) must work identically in the browser (`window.StreetGrudge.*`) and Node.js (`module.exports`) so `node --test` can cover it deterministically without DOM stubs.

## 2. Security & Safe Storage
- **Strict CSP / zero `innerHTML`**: Never insert dynamic strings via `innerHTML`. Use `textContent`, DOM node creation, or `Security.setSafeFormattedText`.
- **No direct storage access outside `src/security.js`**: Never reference `localStorage`, `.getItem(`, `.setItem(`, or `.removeItem(` in any other `src/*.js` file. Always route persistence through `Security.safeGetItem`, `Security.safeSetItem`, `Security.safeJsonParse`, and `Security.getSafeStorage`.
- **Input hardening**: Sanitize player initials (`sanitizeInitials`: max 3 uppercase ASCII `A-Z0-9`), clamp timers/scores, and strip `__proto__`/`constructor`/`prototype` when parsing persisted JSON.

## 3. IP & Category 3 (Event Mini Game) Compliance
- **Zero third-party game IP**: Do not use Riot Games, League of Legends, or VALORANT character names, ability names, artwork, logos, or audio. All fighters, stages, and pick/ban mechanics (`special`, `super`, `parry`, `dash`, `hydrant`) remain 100% original Street Grudge assets.
- **Booth kiosk ergonomics**: Keep matches crisp (best of three, 35-second rounds), ensure idle screens roll into Attract Mode (15s), guarantee 10s Pick/Ban auto-resolves deterministically when expired so queues never stall, and keep frame pacing smooth at 60 FPS on 8 GB RAM laptops.

## 4. Verification Before Every Commit
- Run syntax checks on every script in `src/`:
  ```powershell
  Get-ChildItem src\*.js | ForEach-Object { node --check $_.FullName }
  ```
- Run all unit tests (must exit `0` with zero failures):
  ```powershell
  node --test tests/*.test.js tests/*.test.mjs
  ```
- If HTML/CSS/JS modules are modified for a release, ensure `street-grudge-tek-dosya.html` stays in sync when Milestone 2 packaging runs.
