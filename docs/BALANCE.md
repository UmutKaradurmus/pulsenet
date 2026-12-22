# PULSENET — Balance

Single source of truth for numbers. Transcribe into `src/core/config.ts` and `src/core/waves.ts`; no gameplay number may
live elsewhere. Where this file and GAME_DESIGN.md differ on a number, this file wins.
Units: world units, seconds, HP. "Range" is always measured to the target's edge (`distance - target.radius`).
`w` = wave number. Percent upgrades are additive per level on the base value unless "×" is written.

## 1. Arena and network

| Item | Value |
|---|---|
| Arena radius | 1000; pulse centre clamped to 970 |
| Fixed step | 1/60 s |
| Inner ring | 4 nodes, r = 300, angle = `rot + i*90°`, jitter ±2° |
| Outer ring | 5 nodes, r = 540, angle = `rot + 54° + i*72°`, jitter ±2° |
| `rot` | seeded, 0..360° |
| Node ids | 0 core, 1-4 inner, 5-9 outer |
| Link range | 460 (centre to centre) |
| Link cap | 7 at start, including the 2 starting links (core-1, core-2) |

Why not r≈330/640: at 330 neighbouring inner nodes are 467 apart, so the basic firewall (core + two inner nodes) could not
be built. With 300/540 every inner pair links (≤ 439), every outer node reaches an inner node, core and inner nodes always
link, and two of the five outer nodes reach *two* inner nodes (farther one ≤ 58° away, limit 58.3°), so outer firewalls
exist. A unit test must assert these properties over 200 seeds.

| Entity | Radius | HP | Notes |
|---|---|---|---|
| Core | 56 | 250 | heals 36 when a wave is cleared (not above max) |
| Node | 34 | 120 | regenerates 2/s after 5 s without damage; offline 12 s at 0 HP, reboots at full HP |
| Link | half-width 6 | 80 | no natural regeneration |
| Pulse | 20 | 100 | regenerates 4/s after 4 s without damage |

- Tether touch: `distance < node.radius + 34`. Offline nodes cannot be tethered or linked.
- Completing a link moves the tether to the new node, so chains A-B-C are one continuous flight.
- Touching a second node that is already linked to the tethered one, or is out of link range, only moves the tether.
- The tether snaps when pulse-to-node distance exceeds 460, when that node goes offline, and when the pulse dies.

## 2. Pulse

| Item | Value |
|---|---|
| Acceleration | 2160 u/s² × input |
| Drag | `v *= exp(-6*dt)`; terminal speed 360 u/s |
| Auto-fire | nearest non-spawning virus within 420, with linear lead |
| Damage / interval | 10 / 0.25 s |
| Shot | speed 950, radius 8, life 0.5 s, pierce 0 |
| Critical | 10% chance, ×2 |
| Raw DPS | 44 |
| Dash | 1000 u/s for 0.20 s (200 u), cooldown 2.2 s measured from the start; direction = input, else facing |
| Dash hit | 40 to each virus passed, once per dash; reach = virus radius + 30 |
| Invulnerable | 0.35 s from dash start, 0.5 s after a hit, 2 s after respawn |
| Respawn | 3 s, at (0,80), full HP, combo reset |

## 3. Turrets, links, firewall

| Item | Value |
|---|---|
| Turret (core and every powered node) | range 300, damage 9, interval 0.8 s (11.25 DPS), shot speed 800, radius 8, life 0.55 s |
| Link zap | 6 damage per 0.25 s to every virus touching a powered link (24 DPS). One zap timer per virus, evaluated for each touched link |
| Link touch | distance to segment < virus radius + 6 |
| Link as a fence | crawler, tank and splitter touching a powered link move at ×0.25 and bite it. Ignored within 90 of the core centre |
| Unpowered link | no zap, no fence; worms may still chew it |
| Firewall | 24 DPS and speed ×0.65 inside any triangle of powered links. Overlapping triangles do not stack |
| Bosses | link zap, firewall and overload damage ×0.5; immune to slow and fence |

## 4. Bits, levels, combo

| Item | Value |
|---|---|
| Magnet radius | 110; pulled bits move at 700 u/s, collected within 30 |
| Bit life | 14 s, blink during the last 3 s |
| Wave cleared | all bits on the field fly to the pulse and no longer expire |
| XP to next level | `8 * level` (level starts at 1): 8, 16, 24, 32, … |
| Combo | +1 per kill, resets after 3 s without a kill or on pulse death |
| Multiplier | `1 + min(combo, 60) * 0.05`, maximum ×4 |
| Kill score | `round(base * (elite ? 3 : 1) * multiplier)`, combo incremented first |
| Wave bonus | `100 * w` |

Reaching level 13 costs 624 XP, level 14 costs 728. All bits of waves 1-9 are worth about 680, so a winning run gets 11-13 level-ups.

## 5. Viruses

| | crawler | swarm | worm | tank | shooter | splitter |
|---|---|---|---|---|---|---|
| HP | 24 | 8 | 36 | 170 | 34 | 60 |
| Speed | 82 | 150 | 95 | 44 | 85 | 70 |
| Radius | 20 | 13 | 20 | 40 | 22 | 28 |
| Contact damage: pulse | 10 | 4 | 8 | 25 | 8 | 12 |
| Bite: core | 6 | 3 | 6 | 20 | – | 8 |
| Bite: node | 8 | 3 | 6 | 20 | – | 8 |
| Bite: link | 6 | – | 12 | 20 | – | 8 |
| Bite interval | 0.8 | 0.6 | 0.5 | 1.2 | – | 0.8 |
| Score | 10 | 5 | 20 | 60 | 25 | 30 |
| Bits | 1 | 1 at 50% | 2 | 6 | 2 | 2 |
| Overload charge | 0.03 | 0.015 | 0.04 | 0.10 | 0.05 | 0.05 |

Behaviour:
- **All**: spawn telegraph 0.8 s (bosses 1.6 s), harmless and invulnerable meanwhile. First bite after a random 0-0.5 s.
  Soft separation: pairs closer than 80% of their summed radii are pushed apart (bosses excluded).
- **crawler / tank / splitter**: straight to the core. Touching a powered node: speed ×0.25 and bite it. At the core: stop and bite.
- **tank**: armour, every hit is reduced by 2 (minimum 1). Continuous firewall damage ignores armour.
- **swarm**: weaves (sine, 5 rad/s, lateral 0.6 of forward), ignores links as an obstacle but is zapped by them.
- **worm**: goes to the closest point of the nearest link, latches and chews (24 DPS, a fresh link lasts about 3.3 s).
  Takes only 25% of link zap, so the player must react. Without links it behaves like a crawler.
- **shooter**: target = pulse within 500, else nearest powered node. Retreats at ×0.7 speed below 300, holds 300-360, advances
  above. Every 2.4 s, if within 420: telegraph 0.6 s, then one shot. Shot: speed 230, radius 11, life 3.5 s.
- **Virus shots** (also Hydra): 10 to the pulse, 5 to a powered node or the core; pass through links and unpowered nodes.
- **splitter**: on death 3 swarm within 20 u, spawn telegraph 0.6 s.
- **Elite** (from wave 6): HP ×2.2, damage ×1.5, bits ×5, score ×3, overload charge ×2, radius ×1.15. Never bosses or split children.

Scaling: HP `×(1 + 0.07*(w-1))`, damage of all virus sources `×(1 + 0.04*(w-1))`. Boss HP does not scale in waves 1-10.

## 6. Waves 1-10

A wave starts with `countdown` 3 s (wave 1: 1 s); then `t` runs. "n @ a–b" = n spawns evenly spaced from a to b.
"swarm 8 @ 5, 12" = one group of 8 at each time. Spawn radius: 700 in wave 1, 860 afterwards, bosses 860.
Each wave picks its breach directions (seeded). Walkers cycle through the breaches with ±26° spread, a swarm group uses
one breach with ±12° spread. The enemy cap of 250 defers spawns, it never drops them.

| w | crawler | swarm | worm | shooter | tank | splitter | breaches | elite chance |
|---|---|---|---|---|---|---|---|---|
| 1 | 14 @ 0–16 | 6 @ 10 | | | | | 1 | 0 |
| 2 | 16 @ 0–14 | 7 @ 4, 11 | | | | | 2 | 0 |
| 3 | 20 @ 0–16 | 7 @ 5, 13 | 5 @ 2–14 | 2 @ 7–12 | | | 2 | 0 |
| 4 | 22 @ 0–16 | 8 @ 4, 14 | 4 @ 3–13 | 3 @ 6–14 | 3 @ 2–10 | | 3 | 0 |
| 5 **Trojan @ 0** | 6 @ 8–24 | | | | | | 3 | 0 |
| 6 | 18 @ 0–16 | 8 @ 5, 12 | 5 @ 2–14 | 4 @ 5–14 | 2 @ 3–11 | 4 @ 2–14 | 3 | 5% |
| 7 | 20 @ 0–17 | 8 @ 3, 9, 14 | 6 @ 2–15 | 5 @ 4–15 | 3 @ 2–13 | 5 @ 2–16 | 3 | 6% |
| 8 | 22 @ 0–18 | 8 @ 3, 10, 16 | 8 @ 2–16 | 6 @ 3–16 | 4 @ 2–14 | 6 @ 2–16 | 4 | 8% |
| 9 | 24 @ 0–18 | 8 @ 2, 7, 12, 17 | 8 @ 2–16 | 7 @ 2–17 | 5 @ 1–14 | 8 @ 1–17 | 4 | 10% |
| 10 **Hydra @ 0** | 12 @ 6–40 | 8 @ 10, 24 | 5 @ 8–38 | | | | 4 | 10% |

A wave is cleared when nothing remains to spawn and one of these holds:
- viruses alive ≤ 0, 2, 3, 3, **0**, 4, 4, 4, 4, **0** for waves 1..10 (survivors carry over);
- a non-boss wave is 15 s past its last spawn (survivors carry over).

A boss wave clears only when the boss and all viruses are dead, except wave 10: the Hydra's death kills every remaining
virus (no score, no bits) and gives victory at once.

First 20 seconds: 1.0 s first portal opens at r = 700; about 3 s first shots if the player flies out, 4.5 s if not; first kill
about 1-2 s later; a new crawler every 1.2 s; 10.8 s swarm rush; first level-up around the end of the wave.
Wave 1's breach direction is centred between nodes 1 and 2, so the starting links and turrets visibly work immediately.

## 7. Bosses

### Trojan (wave 5) — HP 1100, speed 55, radius 80, contact 35, score 1000, 25 bits, charge 0.3
| State | Phase 0 (HP > 50%) | Phase 1 |
|---|---|---|
| Stalk: hold 430-470 from the core (retreat at 220 when closer) | 2.5 s first, then 1.8 s | 1.8 s |
| Telegraph: stops, lane drawn along `telegraphAngle`, 160 wide × 825 | 0.9 s | 0.7 s |
| Charge: 750 u/s, ends after 1.1 s, at r = 900, or on hitting the core | 1.1 s | 1.1 s |
| Charges per set (0.5 s stalk in between) | 2 | 3 |
| Stunned after a set, takes ×1.25 | 1.6 s | 1.6 s |
| Crawlers spawned when stunned (portals 0.8 s) | 4 | 6 |

The aim is locked when the telegraph starts: 60% pulse (if alive), else a random online node. Each charge hits a target once:
pulse 35, node 40, link 45, core 18. The trojan never bites.

### Hydra (wave 10) — HP 4200, radius 100, contact 25, score 2500, no bits
| | Phase 0 (> 66%) | Phase 1 (> 33%) | Phase 2 |
|---|---|---|---|
| Orbit radius (moves at 60 u/s) | 620 | 560 | 420 |
| Orbit speed, rad/s | +0.15 | −0.22 | +0.22 |
| Bullet arms | 3 | 4 | 5 |
| Arm rotation, rad/s | 0.7 | 0.7, direction flips each volley | 0.7 |

- Volley cycle 6.5 s: 2.5 s quiet, whose last 0.7 s is the telegraph (`telegraph` 0→1, `telegraphAngle` = first arm), then
  4 s firing every arm each 0.24 s. Shot speed 200, radius 11, life 4.5 s.
- On entering each phase, including 0: 8 swarm around it, and a beam locks the nearest powered non-core node
  (`telegraphTarget`) for 1.2 s, after which that node goes offline. If it is already offline, the attack fizzles.
- It bites a powered node it touches for 20 every 1 s and is never slowed by it.
- A volley telegraph has lower priority than the beam: the beam delays the volley timer.

## 8. Upgrades

| Id | Rarity | Max | Per level |
|---|---|---|---|
| rapid_fire | common | 5 | fire rate +15% |
| multishot | epic | 2 | 2 shots at 70% / 3 shots at 60% damage each, 8° apart |
| pierce | rare | 3 | +1 pierce; damage ×0.8 after each virus |
| pulse_damage | common | 5 | shot damage +20% |
| pulse_speed | common | 3 | acceleration (and so top speed) +10% |
| magnet | common | 3 | radius +60% |
| dash_cooldown | rare | 3 | cooldown ×0.8 |
| dash_shockwave | rare | 2 | at dash end: radius 140 / 190, damage 30 / 60 |
| link_capacity | rare | 4 | +2 links |
| link_damage | common | 4 | zap +40% |
| link_hp | common | 3 | link max HP +50%; existing links gain the difference |
| turret_rate | common | 5 | turret fire rate +20% |
| turret_range | rare | 3 | +15% (shot life scales too) |
| chain_lightning | epic | 3 | turret hits arc to 1 / 2 / 3 viruses within 160 for 50% damage |
| firewall_burn | rare | 3 | burn +60% |
| node_repair | rare | 3 | +4 HP/s for nodes, always active; reboot −2.5 s |
| core_hp | common | 4 | core max HP +60 and heal 60 |
| shield_regen | rare | 3 | +40 max shield, +10/s regeneration after 5 s without core damage |
| overload_charge | epic | 2 | charge from kills +30%, overload damage +20% |

Offer weights: common 10, rare 6, epic 3 (epic 4.5 from level 7). Draw 3 without replacement, never a maxed id.
The first offer of a run holds one upgrade of each branch, to show the choice. Fewer than 3 available: offer what is left.
None: heal the core by 50 and continue without a pause.

## 9. Overload

| Item | Value |
|---|---|
| Charge | per kill (table 5) + 0.004/s; clamped to 1; first ready late in wave 2 |
| Effect | one shockwave per powered node, delay 0.12 s × BFS hops from the core |
| Wave | radius 0 → 260 at 700 u/s, 60 damage once per virus per wave; overlapping waves stack |
| Extra | erases virus shots it touches |
| Conditions | pulse alive and charge = 1; kills by overload do charge the next one |

## 10. Endless (w ≥ 11)

- Composition of wave `6 + ((w - 11) % 4)`, counts `×(1 + 0.12*(w - 10))` rounded, same time windows.
- HP `×1.63 * 1.12^(w - 10)`; damage `×(1.36 + 0.05*(w - 10))`; speed `×min(1.25, 1 + 0.02*(w - 10))`; elite chance `min(30%, 10% + 2%*(w - 10))`.
- w = 15, 25, …: add a Trojan; w = 20, 30, …: add a Hydra. Boss HP `×1.12^(w - 10)`. In endless a boss death does not clear the field.
- Clear rule: ≤ 4 viruses alive, or 15 s after the last spawn; with a boss, the boss must be dead.

## 11. Cross-check

Enemy HP including scaling, expected elites and split children, against the average damage per second needed to clear
within the target time. Boss-summoned adds are excluded.

| w | Total HP | Bits | Charge | Target time | Needed DPS |
|---|---|---|---|---|---|
| 1 | 384 | 17 | 0.51 | 19 | 20 |
| 2 | 531 | 23 | 0.69 | 17 | 31 |
| 3 | 958 | 41 | 1.11 | 20 | 48 |
| 4 | 1709 | 62 | 1.51 | 23 | 74 |
| 5 | 1284 | 31 | 0.48 | 35 | 37 |
| 6 | 2213 | 83 | 1.76 | 23 | 96 |
| 7 | 3014 | 109 | 2.23 | 26 | 116 |
| 8 | 3892 | 138 | 2.61 | 26 | 150 |
| 9 | 4996 | 174 | 3.13 | 28 | 178 |
| 10 | 5288 | – | 0.80 | 65-75 | 70-80 |

Available: at the start 44 (pulse) + 3 × 11.25 (turrets) = 78 raw, about 45 at 60% uptime, which beats waves 1-2.
An idle player stays near that level and fails at wave 4 (74 needed). By wave 9 an active player has about
44 × 1.7 = 75 from the pulse, 8 turrets × 11.25 × 1.4 at 40% coverage = 50, links and firewall about 15-25, and three
overloads × 60 × about 25 hits / 28 s = 160 at best, about 60 with overkill. That is about 200 against 178: winnable, not free.

A throwaway headless model of these rules (80 seeds per bot; approximate, not the shipped code) gave:

| Bot | Result |
|---|---|
| Idle, random upgrades | loses in wave 4 (76 of 80) or 5 (4 of 80) |
| Average: slow decisions, random upgrades | median end in wave 8, 7 of 80 stop at the Trojan, 10 of 80 win |
| Good: keeps links up, dodges, sensible upgrades | median end in wave 9, 30 of 80 win at level 13 on average, mean winning run 319 s |

The same bots on the real 0.2 rules (`tests/balance/bots.ts`, 50 runs each) end like this: idle in wave 4 or 5; average wins 15,
median wave 9; good wins 33, mean winning run 301 s. When tuning, change in this order: core HP, HP scaling per wave (0.07),
Hydra HP, Trojan HP.

## 12. Version 0.2 content

### New viruses (scaling, elites and contact rules as in section 5)
| | phantom | medic | bomber |
|---|---|---|---|
| HP / speed / radius | 30 / 105 / 19 | 55 / 62 / 22 | 40 / 92 / 24 |
| Contact: pulse | 8 | 8 | 10 |
| Bite: core / node / link | 7 / 8 / – | 4 / 5 / – | – |
| Bite interval | 0.8 | 0.8 | – |
| Score / bits / charge | 30 / 2 / 0.05 | 40 / 3 / 0.06 | 35 / 2 / 0.05 |

- **phantom**: walks to the core, ignores links as an obstacle. It is `phased` (cannot be targeted, hit by shots or by shockwaves)
  unless one of these holds: inside a firewall, touching a powered link, within 170 of the pulse (alive), touching a powered node or
  the core. Leaving all of them phases it again after 0.35 s. Link zap and firewall always work. Dash hits always work.
- **medic**: follows the nearest non-medic, non-boss virus at a distance of 90 (0 speed when closer), walks to the core when there is
  none. Every 2.6 s (first after 1.5 s) it heals every other virus within 190 by `14 * hpScale`, never above max; bosses 25% of that.
  Event `heal {x, y, radius}`. It does not heal while inside a firewall.
- **bomber**: walks to the nearest powered node or the core, whichever is closer, ignoring links. Within 30 of its target's edge, **or
  when its HP reaches 0**, it stops and lights a fuse: 0.7 s, `telegraph` 0→1, untargetable and invulnerable. Then it explodes: radius
  150, 35 damage to nodes, core and pulse, 35 to links touching the circle, and **70 to every other virus** (`×` damage scale for
  the network and pulse, not for viruses). Lit by a kill: score, combo, bits and charge are awarded at the explosion. Lit by reaching
  its target: no score, no bits. Event `explosion {x, y, radius}`. Bombers caught in an explosion light their own fuse (chain).

### Boss: Rootkit (`boss_rootkit`) — HP 1250, speed 60, radius 74, contact 30, score 1200, 25 bits, charge 0.3
Wave 5 is a Trojan or a Rootkit, 50/50 by the run's RNG. In endless, waves 15, 25, … use the one that wave 5 did not.
| | Phase 0 (HP > 50%) | Phase 1 |
|---|---|---|
| Orbit radius / angular speed | 520 / +0.18 rad/s | 440 / −0.24 rad/s |
| Hijack: first after 2.5 s, then every | 6.5 s | 5 s |
| Hijacked nodes at once | 2 | 3 |
| Shot ring every (offset 3 s from hijacks) | 5.5 s, 8 shots | 4.5 s, 10 shots |

- **Hijack**: beam telegraph 1.2 s to a random powered non-core node (`telegraphTarget`), then `node.hijacked = 16` (seconds left; frees
  itself at 0), plus 3 crawlers around the boss. If the node goes offline during the beam, it fizzles.
- A hijacked node is not powered and conducts nothing, keeps its links, does not regenerate, cannot be bitten, and shoots at the pulse
  within 380, else at the nearest powered node or the core within 380: a virus shot (speed 230) every 1.7 s after a 0.5 s aim telegraph
  (`node.aim` follows the target).
- **Reclaim**: the pulse touches it (same distance as a tether). The node is free at once, `node_reclaimed`, a shockwave of radius 170
  and 45 damage at the node, and **90 damage to the Rootkit** wherever it is. Reclaiming also starts the tether as usual.
- Shot ring: telegraph 0.7 s, speed 190, life 4 s.
- On death every hijacked node is freed. Same boss resistances as the others.

### Campaign waves 6-9 (replaces the rows in section 6)
| w | crawler | swarm | worm | shooter | tank | splitter | phantom | bomber | medic |
|---|---|---|---|---|---|---|---|---|---|
| 6 | 16 @ 0–16 | 8 @ 5, 12 | 5 @ 2–14 | 3 @ 5–14 | 2 @ 3–11 | 3 @ 2–14 | 5 @ 3–14 | | |
| 7 | 18 @ 0–17 | 8 @ 3, 9, 14 | 5 @ 2–15 | 4 @ 4–15 | 3 @ 2–13 | 3 @ 2–16 | 3 @ 4–12 | 5 @ 3–15 | |
| 8 | 20 @ 0–18 | 8 @ 3, 10, 16 | 6 @ 2–16 | 5 @ 3–16 | 4 @ 2–14 | 4 @ 2–16 | 4 @ 3–14 | 4 @ 4–16 | 2 @ 5–12 |
| 9 | 21 @ 0–18 | 8 @ 2, 7, 12, 17 | 6 @ 2–16 | 5 @ 2–17 | 5 @ 1–14 | 5 @ 1–17 | 5 @ 2–15 | 5 @ 2–17 | 3 @ 4–14 |

### Daily rules (`World.mutator`, null in normal runs)
| Id | Effect |
|---|---|
| swarm | swarm groups ×1.6 (rounded), swarm always drop their bit |
| glass | pulse shot damage ×1.6, pulse max HP 60 |
| brittle | link max HP ×0.6, link cap +3 |
| overclock | all virus speed ×1.15, turret fire rate ×1.25 |
| blackout | turret range ×0.75 (life too), overload charge from kills ×1.6 |
