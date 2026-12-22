# PULSENET

A browser arcade game about building a network under attack. You pilot a pulse, connect nodes into automated turrets and close triangles to create firewalls. Survive ten waves and two of the three bosses, then continue in endless mode, or play the daily challenge on the same map as everyone else. Built with TypeScript and WebGL2, with zero runtime dependencies.

**[Play it in your browser](https://www.umut-karadurmus.com/projects/pulsenet)**

![PULSENET gameplay showing the core, connected nodes and incoming viruses](docs/screenshot.jpg)

## How to play

1. Fly near viruses. Your pulse automatically fires at the nearest target in range.
2. Touch two nearby nodes in succession to link them. Nodes connected to the core become turrets.
3. Close a triangle of powered links to create a firewall that slows and burns viruses.
4. Collect bits from defeated viruses and choose an upgrade each time you level up.
5. Dash through danger and trigger SURGE when charged. Your pulse respawns after three seconds. Losing the core ends the run.
6. From wave 5 on, a Rootkit may hijack your nodes. Fly into a hijacked node to take it back and hurt the boss.

## Controls

| Device | Controls |
|---|---|
| Keyboard | WASD or arrow keys to move, Space or Shift to dash, E or Q for SURGE, Esc or P to pause, 1–3 to choose an upgrade, M to mute |
| Mouse | Hold the left button to follow the pointer, right-click to dash |
| Touch | Drag anywhere in the left 60% of the screen to steer. DASH and SURGE are at the bottom right. Multi-touch is supported. |
| Gamepad | Left stick to move, A to dash, X for SURGE, Start to pause |

SURGE is the in-game name for overload. It sends a shockwave through the powered network, damaging viruses and clearing enemy shots.

## Quick start

Requirements are Node.js 22.12.0 or newer and npm. Browser tests also require an installed Chrome or Chromium executable.

```sh
npm ci
npm run dev
```

Vite prints the local address when the development server starts. The game supports English and Turkish through `?lang=en` and `?lang=tr`.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Vite development server |
| `npm run dev:lan` | Expose the development server on the local network for device testing |
| `npm run typecheck` | Check the application and the isolated simulation under strict TypeScript settings |
| `npm test` | Run the Vitest unit suite once |
| `npm run build` | Typecheck and generate the production build in `dist/` |
| `npm run build:verify` | Build the server-side score verifier in `dist-verify/` |
| `npm run preview` | Serve the existing production build locally |
| `npm run size` | Measure the gzipped JavaScript and CSS in `dist/` and enforce the size budget |
| `npm run check` | Run type checks, unit tests, production build and size check |
| `npm run test:e2e` | Exercise the production build in headless Chrome or Chromium |

The browser test runner uses `CHROME_PATH` when available and otherwise checks common installation paths. It reuses `dist/index.html` if present. `npm run test:e2e -- --build` forces a fresh build.

### Build size and performance

The measured production build totals **about 59 KiB** of gzipped JavaScript and CSS against a 90 KiB budget. `npm run size` compresses each asset separately at gzip level 9 and sums the results.

The rendering target is 60 fps on a mid-range phone. This target is **not verified on real devices**.

## Architecture

The simulation runs at a fixed 60 Hz. Rendering follows the browser's animation frames independently.

```text
src/main.ts + src/app/       Loop, lifecycle, storage and embedding
        |
        +-- src/input/       Keyboard, mouse, touch and gamepad
        +-- src/render/      WebGL2 rendering and visual effects
        +-- src/audio/       Procedural sound and music
        +-- src/ui/          DOM menus, HUD and localisation
        |
        +-- src/contracts.ts Outer-layer interfaces
                    |
                    v
            src/core/        Deterministic simulation and shared types
```

- Input devices produce a common `InputFrame` for each simulation step.
- The core advances `World` using a seeded random number generator. It has no dependency on browser APIs or wall-clock time.
- The renderer reads world state without modifying it. Rendering, audio and UI consume `GameEvent` records from `world.events` before the application clears the queue.
- The application owns scheduling, focus changes, resource cleanup and communication with the embedding page.

The [game design](docs/GAME_DESIGN.md) describes the mechanics and technical contract. [Balance](docs/BALANCE.md) defines gameplay values, wave schedules and upgrade effects.

## Embedding

The production build uses relative asset paths. The following same-origin example assumes the contents of `dist/` are served under `/pulsenet/`.

```html
<iframe
  id="pulsenet"
  title="PULSENET"
  src="/pulsenet/index.html?lang=en"
  width="960"
  height="640"
  allow="autoplay; gamepad"
  style="display: block; width: 100%; border: 0"
></iframe>
```

For a game hosted on a different origin from the parent page, the iframe can also carry the following attribute.

```html
sandbox="allow-scripts allow-same-origin"
```

Without `allow-same-origin`, the sandbox gives the game an opaque origin. Its module script can fail to load unless the asset server supplies appropriate CORS headers. On the same origin, combining `allow-scripts` and `allow-same-origin` provides no sandbox isolation.

### Message contract

The game and its direct parent exchange structured objects through `postMessage`.

| Direction | Message |
|---|---|
| Game → parent | `{ source: 'pulsenet', type: 'ready' }` |
| Game → parent | `{ source: 'pulsenet', type: 'gameover', score: number, wave: number }` |
| Game → parent | `{ source: 'pulsenet', type: 'submit', rules, mode, day, seed, score, data }` when the player presses "save score" |
| Parent → game | `{ target: 'pulsenet', type: 'host', leaderboard: true }` in reply to `ready`, to show that button |
| Parent → game | `{ target: 'pulsenet', type: 'pause' }` |
| Parent → game | `{ target: 'pulsenet', type: 'resume' }` |
| Parent → game | `{ target: 'pulsenet', type: 'mute', muted: boolean }` |

The game accepts commands only from its direct parent (`event.source === window.parent`). It validates the target, command type and boolean mute value. It does not restrict the parent's origin.

Outgoing messages use target origin `*`. The host must check `event.source === iframe.contentWindow` before processing a message. An origin check also protects against navigation of the iframe to an unexpected origin.

```js
const iframe = document.getElementById('pulsenet');
const gameOrigin = new URL(iframe.src).origin;

window.addEventListener('message', (event) => {
  if (event.source !== iframe.contentWindow) return;
  if (event.origin !== gameOrigin) return;

  const message = event.data;
  if (!message || message.source !== 'pulsenet') return;

  if (message.type === 'ready') {
    console.log('PULSENET is ready');
  }

  if (
    message.type === 'gameover' &&
    Number.isFinite(message.score) &&
    Number.isInteger(message.wave)
  ) {
    console.log('Score', message.score, 'Wave', message.wave);
  }
});

function setGameMuted(muted) {
  iframe.contentWindow.postMessage(
    { target: 'pulsenet', type: 'mute', muted },
    gameOrigin
  );
}
```

The host listener needs to be registered before the game sends `ready`. The complete message types are in [src/contracts.ts](src/contracts.ts).

## Leaderboards that cannot simply be lied to

The simulation is deterministic, so a run is fully described by its seed and the player's inputs. The `submit` message carries both (about 10 KB for a five minute run), and a server can replay them:

```js
import { dailyMutator, dailySeed, MAX_REPLAY_STEPS, replay, RULES_VERSION } from './pulsenet-verify.js'; // from dist-verify/

const bytes = new Uint8Array(Buffer.from(message.data, 'base64'));
const result = replay(message.seed, null, bytes, MAX_REPLAY_STEPS, () => Date.now() > deadline);
if (message.rules !== RULES_VERSION || !result) reject();
else save(result.score); // never message.score
```

For daily runs, check that `seed === dailySeed(day)` for the current UTC day and pass `dailyMutator(day)` as the second argument. Also reject a recording you have already stored, limit the body size and rate-limit the endpoint: verifying costs CPU time.

Because `Math.sin` and friends may differ in the last digit between browsers, the core only uses basic arithmetic, `Math.sqrt` and its own [trigonometry](src/core/math.ts). The same recordings gave identical results in Chrome, Firefox and WebKit. This stops invented scores, not a bot that really plays.

## Browser support

PULSENET requires a modern browser with WebGL2 enabled. The game displays an unsupported-browser screen if WebGL2 is unavailable.

- Desktop and mobile layouts support portrait and landscape play.
- Audio starts after a user gesture and is optional when Web Audio is unavailable.
- Gamepad support depends on the browser's Gamepad API and iframe permissions.
- Reduced-motion settings limit visual effects.
- Best scores and preferences use local storage when available. Blocked storage does not prevent play.

The production game makes no network requests after loading its assets. It uses no cookies, analytics or external fonts.

## License

[MIT](LICENSE) © 2026 Umut Karadurmuş.

## Türkçe

PULSENET, tarayıcıda oynanan bir ağ savunma oyunudur. Düğümleri birbirine bağlayıp savunma kulelerine çevirir, üçgen kapatarak virüsleri yavaşlatan ve yakan güvenlik duvarları kurarsın. Amaç, on saldırı dalgası boyunca çekirdeği korumak. Her gün herkesin aynı haritada oynadığı bir günlük görev var. Son dalganın ardından sonsuz modda devam edebilirsin.

| Kontrol | İşlev |
|---|---|
| WASD veya yön tuşları | Hareket |
| Boşluk veya Shift | Atılma |
| E veya Q | ŞOK |
| Esc veya P | Duraklatma |
| 1–3 | Yükseltme seçimi |
| M | Sesi açma veya kapatma |

Fareyle oynarken sol tuşu basılı tuttuğunda karakter imleci takip eder. Sağ tıklayarak atılabilirsin. Dokunmatik ekranda sol taraftan hareket edebilir, sağ alttaki ATIL ve ŞOK düğmelerini kullanabilirsin.

Yerel olarak çalıştırmak için Node.js 22.12.0 veya üzeri ve npm gerekir.

```sh
npm ci
npm run dev
```

Vite, oyun adresini terminalde gösterir. Adresin sonuna `?lang=tr` eklendiğinde oyun Türkçe açılır.
