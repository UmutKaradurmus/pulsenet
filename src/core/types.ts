/** Shared, JSON-serialisable simulation contract. Coordinates are in world units. */
export type VirusKind =
  | 'crawler' | 'swarm' | 'worm' | 'tank' | 'shooter' | 'splitter'
  | 'phantom' | 'medic' | 'bomber'
  | 'boss_trojan' | 'boss_hydra' | 'boss_rootkit';

export type Phase = 'playing' | 'levelup' | 'gameover' | 'victory';
export type Rarity = 'common' | 'rare' | 'epic';

export interface InputFrame {
  moveX: number;
  moveY: number;
  dash: boolean;
  overload: boolean;
}

export interface Pulse {
  x: number; y: number; vx: number; vy: number;
  angle: number;
  hp: number; maxHp: number;
  dashTime: number;
  dashCooldown: number; dashCooldownMax: number;
  invuln: number;
  alive: boolean;
  respawn: number;
  tether: number;
  tetherTarget: number;
}

/** Node zero is the core. All timers are in seconds. */
export interface NetNode {
  id: number;
  x: number; y: number;
  radius: number;
  isCore: boolean;
  hp: number; maxHp: number;
  powered: boolean;
  offline: number;
  hijacked: number;
  aim: number;
  cooldown: number;
  hitFlash: number;
}

export interface Link {
  id: number;
  a: number; b: number;
  hp: number; maxHp: number;
  powered: boolean;
  age: number;
  hitFlash: number;
}

export interface Firewall { a: number; b: number; c: number; age: number }

export interface Virus {
  id: number;
  kind: VirusKind;
  elite: boolean;
  phased: boolean;
  x: number; y: number; vx: number; vy: number;
  angle: number;
  radius: number;
  hp: number; maxHp: number;
  spawning: number;
  hitFlash: number;
  telegraph: number;
  telegraphAngle: number;
  telegraphTarget: number;
  phase: number;
  age: number;
}

export interface Shot {
  id: number;
  x: number; y: number; vx: number; vy: number;
  radius: number;
  damage: number;
  life: number;
  owner: 'pulse' | 'turret' | 'virus';
  pierce: number;
}

export interface Bit {
  id: number; x: number; y: number; vx: number; vy: number;
  value: number; life: number;
}

export interface Shockwave {
  x: number; y: number;
  radius: number; maxRadius: number;
  delay: number; damage: number;
}

export type UpgradeId =
  | 'rapid_fire' | 'multishot' | 'pierce' | 'pulse_damage'
  | 'pulse_speed' | 'magnet' | 'dash_cooldown' | 'dash_shockwave'
  | 'link_capacity' | 'link_damage' | 'link_hp' | 'turret_rate'
  | 'turret_range' | 'chain_lightning' | 'firewall_burn' | 'node_repair'
  | 'core_hp' | 'shield_regen' | 'overload_charge';

export interface UpgradeDef {
  id: UpgradeId;
  branch: 'pulse' | 'network' | 'core';
  rarity: Rarity;
  maxLevel: number;
}

export interface WaveState {
  index: number;
  countdown: number;
  remaining: number;
  total: number;
  isBoss: boolean;
  endless: boolean;
}

export type GameEvent =
  | { type: 'shoot'; owner: 'pulse' | 'turret' | 'virus'; x: number; y: number }
  | { type: 'hit'; x: number; y: number; amount: number; crit: boolean }
  | { type: 'virus_killed'; kind: VirusKind; elite: boolean; x: number; y: number; radius: number; score: number }
  | { type: 'virus_spawned'; kind: VirusKind; x: number; y: number }
  | { type: 'heal'; x: number; y: number; radius: number }
  | { type: 'explosion'; x: number; y: number; radius: number }
  | { type: 'node_hijacked'; node: number }
  | { type: 'node_reclaimed'; node: number; byPlayer: boolean }
  | { type: 'link_created'; a: number; b: number }
  | { type: 'link_broken'; a: number; b: number; x: number; y: number; replaced: boolean }
  | { type: 'link_zap'; x: number; y: number }
  | { type: 'chain'; points: number[] }
  | { type: 'tether_start'; node: number }
  | { type: 'tether_snap'; x: number; y: number }
  | { type: 'firewall_formed'; a: number; b: number; c: number }
  | { type: 'node_offline'; node: number }
  | { type: 'node_online'; node: number }
  | { type: 'core_hit'; amount: number }
  | { type: 'pulse_hit'; amount: number }
  | { type: 'pulse_died'; x: number; y: number }
  | { type: 'pulse_respawned' }
  | { type: 'dash'; x: number; y: number; angle: number }
  | { type: 'overload'; x: number; y: number }
  | { type: 'overload_ready' }
  | { type: 'bit_collected'; x: number; y: number; value: number }
  | { type: 'level_up'; level: number }
  | { type: 'upgrade_taken'; id: UpgradeId; level: number }
  | { type: 'wave_start'; index: number; isBoss: boolean }
  | { type: 'wave_cleared'; index: number; bonus: number }
  | { type: 'telegraph'; kind: VirusKind; x: number; y: number; duration: number }
  | { type: 'boss_phase'; kind: VirusKind; phase: number }
  | { type: 'gameover' }
  | { type: 'victory' };

export type MutatorId = 'swarm' | 'glass' | 'brittle' | 'overclock' | 'blackout';

export interface World {
  readonly seed: number;
  readonly mutator: MutatorId | null;
  time: number;
  phase: Phase;
  pulse: Pulse;
  nodes: NetNode[];
  links: Link[];
  maxLinks: number;
  linkRange: number;
  firewalls: Firewall[];
  viruses: Virus[];
  shots: Shot[];
  bits: Bit[];
  shockwaves: Shockwave[];
  wave: WaveState;
  score: number;
  kills: number;
  combo: number;
  comboTimer: number;
  bestCombo: number;
  level: number;
  xp: number;
  xpToNext: number;
  overload: number;
  shield: number; maxShield: number;
  offers: UpgradeId[];
  upgrades: Partial<Record<UpgradeId, number>>;
  events: GameEvent[];
}

export interface CoreApi {
  createWorld(seed: number, mutator?: MutatorId | null): World;
  stepWorld(world: World, input: InputFrame): void;
  chooseUpgrade(world: World, index: number): void;
  continueEndless(world: World): void;
  comboMultiplier(combo: number): number;
  readonly UPGRADES: Record<UpgradeId, UpgradeDef>;
  readonly STEP: number;
  readonly ARENA_RADIUS: number;
}
