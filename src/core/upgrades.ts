import { power } from './math';
import { BONUS, DAILY, LOOT, NET, PLAYER, POWER } from './config';
import { next } from './rng';
import type { SimWorld } from './state';
import type { MutatorId, Rarity, UpgradeDef, UpgradeId, World } from './types';

function def(
  id: UpgradeId, branch: UpgradeDef['branch'], rarity: Rarity, maxLevel: number,
): UpgradeDef {
  return { id, branch, rarity, maxLevel };
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  rapid_fire: def('rapid_fire', 'pulse', 'common', 5),
  multishot: def('multishot', 'pulse', 'epic', 2),
  pierce: def('pierce', 'pulse', 'rare', 3),
  pulse_damage: def('pulse_damage', 'pulse', 'common', 5),
  pulse_speed: def('pulse_speed', 'pulse', 'common', 3),
  magnet: def('magnet', 'pulse', 'common', 3),
  dash_cooldown: def('dash_cooldown', 'pulse', 'rare', 3),
  dash_shockwave: def('dash_shockwave', 'pulse', 'rare', 2),
  link_capacity: def('link_capacity', 'network', 'rare', 4),
  link_damage: def('link_damage', 'network', 'common', 4),
  link_hp: def('link_hp', 'network', 'common', 3),
  turret_rate: def('turret_rate', 'network', 'common', 5),
  turret_range: def('turret_range', 'network', 'rare', 3),
  chain_lightning: def('chain_lightning', 'network', 'epic', 3),
  firewall_burn: def('firewall_burn', 'network', 'rare', 3),
  node_repair: def('node_repair', 'network', 'rare', 3),
  core_hp: def('core_hp', 'core', 'common', 4),
  shield_regen: def('shield_regen', 'core', 'rare', 3),
  overload_charge: def('overload_charge', 'core', 'epic', 2),
};

const ids = Object.keys(UPGRADES) as UpgradeId[];
const branches = ['pulse', 'network', 'core'] as const;

export function effectiveStats(
  upgrades: World['upgrades'], mutator: MutatorId | null = null,
) {
  const level = (id: UpgradeId): number => upgrades[id] ?? 0;
  const range = (1 + BONUS.turretRange * level('turret_range')) *
    (mutator === 'blackout' ? DAILY.blackoutRange : 1);
  const multi = level('multishot');
  const shock = level('dash_shockwave');
  return {
    interval: PLAYER.interval / (1 + BONUS.rapid * level('rapid_fire')),
    shots: multi + 1,
    damage: PLAYER.damage * (1 + BONUS.damage * level('pulse_damage')) *
      BONUS.multi[multi] * (mutator === 'glass' ? DAILY.glassDamage : 1),
    pierce: level('pierce'),
    acceleration: PLAYER.acceleration * (1 + BONUS.speed * level('pulse_speed')),
    magnet: LOOT.magnet * (1 + BONUS.magnet * level('magnet')),
    dashCooldown: PLAYER.dashCooldown * power(BONUS.cooldown, level('dash_cooldown')),
    shockRadius: BONUS.shockRadius[shock],
    shockDamage: BONUS.shockDamage[shock],
    links: NET.cap + BONUS.capacity * level('link_capacity') +
      (mutator === 'brittle' ? DAILY.brittleCap : 0),
    zap: NET.zap * (1 + BONUS.zap * level('link_damage')),
    linkHp: NET.linkHp * (1 + BONUS.linkHp * level('link_hp')) *
      (mutator === 'brittle' ? DAILY.brittleHp : 1),
    turretInterval: NET.turretInterval / (1 + BONUS.turretRate * level('turret_rate')) /
      (mutator === 'overclock' ? DAILY.overclockRate : 1),
    turretRange: NET.turretRange * range,
    turretLife: NET.turretLife * range,
    chain: level('chain_lightning'),
    burn: NET.burn * (1 + BONUS.burn * level('firewall_burn')),
    repair: BONUS.repair * level('node_repair'),
    reboot: NET.reboot - BONUS.reboot * level('node_repair'),
    coreHp: NET.coreHp + BONUS.coreHp * level('core_hp'),
    shield: BONUS.shield * level('shield_regen'),
    shieldRate: BONUS.shieldRate * level('shield_regen'),
    charge: (1 + BONUS.charge * level('overload_charge')) *
      (mutator === 'blackout' ? DAILY.blackoutCharge : 1),
    overloadDamage: POWER.damage * (1 + BONUS.overload * level('overload_charge')),
  };
}

export function derive(w: SimWorld): void {
  const stats = effectiveStats(w.upgrades, w.mutator);
  w.sim.stats = stats;
  w.maxLinks = stats.links;
  w.pulse.dashCooldownMax = stats.dashCooldown;
  w.maxShield = stats.shield;
  const core = w.nodes[0];
  core.hp = Math.min(stats.coreHp, core.hp + stats.coreHp - core.maxHp);
  core.maxHp = stats.coreHp;
  for (let i = 0; i < w.links.length; i++) {
    const link = w.links[i];
    link.hp += stats.linkHp - link.maxHp;
    link.maxHp = stats.linkHp;
  }
}

function weight(w: SimWorld, id: UpgradeId, branch?: UpgradeDef['branch']): number {
  const d = UPGRADES[id];
  if ((branch && d.branch !== branch) || w.offers.includes(id) ||
      (w.upgrades[id] ?? 0) >= d.maxLevel) return 0;
  return d.rarity === 'epic' && w.level >= BONUS.epicLevel
    ? BONUS.epicWeight : BONUS.weights[d.rarity];
}

function draw(w: SimWorld, branch?: UpgradeDef['branch']): boolean {
  let total = 0;
  for (let i = 0; i < ids.length; i++) total += weight(w, ids[i], branch);
  if (!total) return false;
  let roll = next(w.sim.rng) * total;
  for (let i = 0; i < ids.length; i++) {
    roll -= weight(w, ids[i], branch);
    if (roll < 0) {
      w.offers.push(ids[i]);
      return true;
    }
  }
  return false;
}

export function openOffers(w: SimWorld): void {
  while (w.phase === 'playing' && w.sim.pending > 0) {
    w.sim.pending--;
    w.offers.length = 0;
    if (!w.sim.offered) {
      for (let i = 0; i < branches.length; i++) draw(w, branches[i]);
      w.sim.offered = true;
    }
    while (w.offers.length < BONUS.offers && draw(w)) {
      // Each successful draw removes its id from the next weighted pool.
    }
    if (w.offers.length) {
      w.phase = 'levelup';
    } else {
      const core = w.nodes[0];
      core.hp = Math.min(core.maxHp, core.hp + BONUS.fallbackHeal);
    }
  }
}

export function chooseUpgrade(world: World, index: number): void {
  const w = world as SimWorld;
  if (w.phase !== 'levelup' || !Number.isInteger(index) ||
      index < 0 || index >= w.offers.length) return;
  const id = w.offers[index];
  const level = (w.upgrades[id] ?? 0) + 1;
  if (level > UPGRADES[id].maxLevel) return;
  w.upgrades[id] = level;
  derive(w);
  w.events.push({ type: 'upgrade_taken', id, level });
  w.offers.length = 0;
  w.phase = 'playing';
  openOffers(w);
}
