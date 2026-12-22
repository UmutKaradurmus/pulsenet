# PULSENET — Game Design & Technical Contract

A neon network-defense arcade game for the browser. You are a **pulse** (a living data packet).
Fly between nodes, wire them together, and keep the network alive while virus waves tear at it.
One run = 4–6 minutes, 10 waves, 2 bosses, then optional endless mode. Since 0.2: a daily challenge (same seed and rule for everyone) and verifiable recordings.

## 1. Core loop
1. **Fly** the pulse around a round arena. It auto-fires at the nearest virus in range.
2. **Link**: touch node A, then node B → a fibre link is created A–B. Touching a node "tethers" you to it
   (a visible elastic line follows you); touching a second node within link range completes the link.
   The tether snaps if you exceed link range. Touching the tethered node again does nothing.
3. **Power**: nodes connected to the CORE through links are *powered* and shoot as turrets.
4. **Firewall**: any 3 mutually linked nodes (a triangle) form a glowing firewall zone: viruses inside are
   slowed 35% and burn. Links themselves also damage viruses that cross them.
5. Viruses drop **bits**. Collect them → level up → pick 1 of 3 upgrades (game pauses).
6. Viruses attack links, nodes and the core. Core HP 0 = run over. Pulse HP 0 = 3 s respawn at core.
7. **Dash** (short invulnerable burst, damages what it passes through, 2.2 s cooldown).
8. **Overload** (shown to players as SURGE / ŞOK; ultimate, charges from kills): shockwave expanding along the whole powered network.

Every rule must be readable on screen: a powered node looks different from an unpowered one,
the tether shows whether a target node is in range, and damage always has a visible source.

## 2. World
- Logical units, arena radius 1000, core at (0,0). 9 nodes: ring of 4 at r = 300 and ring of 5 at r = 540,
  with seeded angular jitter. Link range 460. Max links start at 7 (upgradable). At the cap, a new link
  replaces the oldest one.
- Two links from core are present at start so that turrets work immediately.
- Links have HP; broken links vanish. Nodes have HP; at 0 a node goes *offline* 12 s, drops its links, then reboots.

## 3. Viruses
| kind | behaviour |
|---|---|
| crawler | basic, walks toward the core, bites whatever blocks it |
| swarm | tiny, fast, in groups of 6–10 |
| worm | targets links; chews them |
| tank | slow, armoured, big |
| shooter | keeps distance, fires slow projectiles at pulse/nodes |
| splitter | splits into 3 swarm on death |
| boss_trojan | wave 5: charges in telegraphed lines, spawns crawlers |
| boss_hydra | wave 10: three phases, rotating bullet arms, disables one node per phase |

Elite variants (from wave 6): 2.2× HP, brighter outline, drop 5× bits. Every spawn and boss attack is telegraphed ≥0.6 s.

## 4. Upgrades (min. 16, three rarities)
Pulse: rapid fire, multishot, pierce, damage, speed, magnet, dash cooldown, dash shockwave.
Network: +2 links, link damage, link HP, turret fire rate, turret range, chain lightning, firewall burn, node repair.
Core: max HP + heal, shield regen, overload charge. Each has max level; never offer maxed ones.

## 5. Scoring
Kill score × combo (combo decays after 3 s) + wave bonus. Best score/wave stored in localStorage
(try/catch; the game must work when storage is blocked).

## 6. Controls
| | |
|---|---|
| Keyboard | WASD/arrows move, Space/Shift dash, E/Q overload, Esc/P pause, 1–3 choose upgrade, M mute |
| Mouse | pulse follows the pointer while the left button is held; right click dash |
| Touch | floating joystick anywhere on the left 60%, DASH and OVERLOAD buttons bottom right; multi-touch |
| Gamepad | left stick, A dash, X overload, Start pause |
Both portrait and landscape phones must be playable. Safe-area insets respected. No page scroll/zoom while playing.

## 7. Look & feel
Dark deep-space #070b16; edge blue #7c9aff, cyan #4be1ff, amber #ffb454 (core/bits), violet #b07cff (firewall),
virus red/magenta #ff4d6d / #ff3df0. HDR-ish additive glow with real bloom. Background grid that warps around
explosions and the pulse. Particles, screen shake, hit-stop on boss kill, trails, chromatic pulse on core damage.
`prefers-reduced-motion`: no shake, no flash, no chromatic pulse, no grid warp. Never more than 3 full-screen flashes a second.
UI: crisp DOM overlay, glass panels, system font stack + monospace digits. No external fonts, images or audio files.
Audio: procedural WebAudio (SFX + adaptive synth music by intensity), starts on first gesture, mute persisted.

## 8. Technical contract
- TypeScript strict, Vite, **zero runtime dependencies**. Vitest for units, puppeteer-core + installed Chrome for E2E.
- Budget: ≤ 90 KB gzip total JS+CSS; 60 fps on a mid-range phone; adaptive render scale; ≤ 250 enemies, ≤ 1500 particles.
- Layers (imports only point downwards):
  - `src/core/` deterministic simulation. No DOM, no Date.now, no Math.random; seeded RNG. Fixed 60 Hz step.
  - `src/render/` WebGL2: one instanced SDF-quad batch, grid background pass, bloom chain. Reads World, never mutates it.
  - `src/input/` turns keyboard/mouse/touch/gamepad into one `InputFrame`.
  - `src/audio/` consumes GameEvents.
  - `src/ui/` DOM HUD/menus + i18n (TR and EN; default from `?lang=` → stored → navigator.language).
  - `src/main.ts` loop, wiring, lifecycle.
- The simulation communicates outward only through `world.events` (drained every frame).
- No network requests at runtime. No cookies. No analytics.
- Lifecycle: auto-pause when the tab is hidden or window loses focus; everything is released in `destroy()`.
- Handles `webglcontextlost`/`restored`; shows a friendly message if WebGL2 is missing.
- Embeddable: `base: './'`, works in an iframe. Posts `{source:'pulsenet', type:'ready'|'gameover', score?, wave?}` to the parent;
  accepts only `{target:'pulsenet', type:'pause'|'resume'|'mute'}` and validates `event.source === window.parent`.
- Test hook: `?test=1&seed=N` exposes `window.__pulsenet` (state snapshot, step, god mode). Never exposed without the flag.
