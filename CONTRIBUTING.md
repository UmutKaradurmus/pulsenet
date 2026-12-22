# Contributing to PULSENET

PULSENET is a strict TypeScript browser game with a deterministic simulation, a WebGL2 renderer and zero runtime dependencies.

## Local development

Development requires Node.js 22.12.0 or newer and npm. The end-to-end suite also requires Chrome or Chromium.

```sh
npm ci
npm run dev
```

The lockfile defines the development toolchain. `npm ci` installs those exact dependency versions.

`npm run dev:lan` makes the development server available on the local network for testing on a phone or tablet.

## Before a pull request

Both commands are required before submitting a pull request.

```sh
npm run check
npm run test:e2e
```

The first command checks both TypeScript configurations, runs the unit suite, builds the production bundle and enforces the gzip budget. The second tests that build in a headless browser.

The browser runner checks `CHROME_PATH` first, then common Chrome and Chromium installation paths. It uses an existing production build when available. After source changes, `npm run test:e2e -- --build` forces a rebuild.

Failed browser tests can produce screenshots in `test-artifacts/`.

## Project boundaries

Imports flow from the application and browser-facing layers toward the simulation. The core remains independent of the browser.

| Location | Responsibility |
|---|---|
| `src/core/` | Game rules, world state, seeded randomness and fixed-step simulation |
| `src/core/types.ts` | Simulation types, events and public core interface |
| `src/contracts.ts` | Interfaces between the application and browser-facing layers |
| `src/input/` | Device input and conversion to `InputFrame` |
| `src/render/` | WebGL2 resources, drawing and visual effects |
| `src/audio/` | Procedural sound and music driven by game events |
| `src/ui/` | Menus, HUD, touch controls and English/Turkish text |
| `src/app/` and `src/main.ts` | Scheduling, lifecycle, persistence, embedding and layer coordination |

### Simulation

- The core advances in fixed steps of 1/60 second.
- Random decisions use the simulation's seeded generator.
- Browser APIs, wall-clock time and `Math.random()` stay outside the core.
- Gameplay changes belong in the simulation. Rendering and UI treat the world as read-only.
- Simulation feedback travels through `world.events`. The application clears the queue after consumers have processed it.

### Balance

Gameplay numbers live in [docs/BALANCE.md](docs/BALANCE.md). It takes precedence over [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md) when numerical values differ.

A balance change includes the corresponding documentation and implementation changes in `src/core/config.ts` or `src/core/waves.ts`, together with tests for affected behaviour. Other layers derive their displays from the simulation and its configuration.

### Code quality

- Strict TypeScript, including `noUnusedLocals` and `noUnusedParameters`, remains enabled.
- Public interfaces use explicit types. External values enter as `unknown` and are validated before use.
- Hot paths avoid unnecessary per-frame allocations.
- English comments explain non-obvious decisions.
- New player-facing text includes both English and Turkish translations.
- Browser resources, listeners and scheduled work are released during teardown.

### Runtime and assets

The game has no runtime dependencies and makes no network requests during play. Visuals and sound are generated locally. Contributions must preserve these constraints and avoid new binary assets.

The combined production JavaScript and CSS budget is 92,160 bytes after gzip compression. `npm run size` reports the contribution of each built asset.

## Testing changes

| Change | Relevant coverage |
|---|---|
| Simulation or balance | Deterministic unit tests with fixed seeds, including boundary conditions |
| Input or UI | Keyboard, pointer, touch and gamepad behaviour where applicable |
| Rendering | Viewport changes, reduced motion and WebGL context recovery |
| Audio | User activation, mute state and lifecycle changes |
| Embedding | Direct-parent validation, message shapes and rejected commands |
| Persistence | Missing, invalid or blocked local storage |

The query string `?test=1&seed=42` enables the browser test hook with a reproducible seed. `window.__pulsenet` exposes snapshots, manual stepping and test controls. The hook is absent without `test=1`.

A fixed seed reproduces the initial random sequence. Reproducing a complete run also requires the same inputs, upgrade choices and simulation steps.

## Pull request description

A useful pull request describes the behaviour that changed, the reason for the change and the checks performed. Gameplay changes include a reproducible scenario or seed where relevant. Visual changes include the tested viewport and input method. Performance claims include the measurement method and device.

GitHub Actions runs the same checks and the browser suite on every push and pull request.
