import { expect, test } from 'vitest';
import { playRun, type Outcome, type Skill } from '../balance/bots';

interface Sample extends Outcome {
  seed: number;
  skill: Skill;
  phase: 'gameover' | 'victory';
}

function measure(skill: Skill, count: number): Sample[] {
  const samples: Sample[] = [];
  for (let seed = 1; seed <= count; seed++) {
    const { outcome, world } = playRun(seed, skill);
    if (world.phase !== 'gameover' && world.phase !== 'victory') {
      throw new Error(
        `${skill} seed ${seed} failed to finish within ${world.time.toFixed(1)}s ` +
        `(wave ${world.wave.index}, ${world.phase})`,
      );
    }
    samples.push({ ...outcome, seed, skill, phase: world.phase });
  }
  return samples;
}

function medianWave(samples: readonly Sample[]): number {
  const waves = samples.map(sample => sample.wave).sort((a, b) => a - b);
  const middle = Math.floor(waves.length / 2);
  return waves.length % 2 === 0
    ? (waves[middle - 1]! + waves[middle]!) / 2
    : waves[middle]!;
}

function distribution(samples: readonly Sample[], reference: string) {
  const waves = Array.from({ length: 10 }, () => 0);
  let wins = 0;
  let winningTime = 0;
  let winningLevels = 0;

  for (const sample of samples) {
    const index = sample.wave - 1;
    waves[index] = (waves[index] ?? 0) + 1;
    if (sample.won) {
      wins++;
      winningTime += sample.time;
      winningLevels += sample.level;
    }
  }

  return {
    skill: samples[0]!.skill,
    seeds: samples.length,
    ...Object.fromEntries(waves.map((count, index) => [`W${index + 1}`, count])),
    medianWave: medianWave(samples),
    wins,
    meanWinSeconds: wins ? Number((winningTime / wins).toFixed(1)) : null,
    meanWinLevel: wins ? Number((winningLevels / wins).toFixed(1)) : null,
    'BALANCE §11 model': reference,
  };
}

test('seeded runs meet the idle, average and good balance targets', () => {
  const idle = measure('idle', 6);
  const average = measure('average', 12);
  const good = measure('good', 12);
  const winners = good.filter(sample => sample.won);

  console.table([
    distribution(idle, 'Wave 4–5, 0/80 wins'),
    distribution(average, 'Median 8, 10/80 wins'),
    distribution(good, 'Median 9, 30/80 wins, mean 319s'),
  ]);

  for (const sample of idle) {
    const label = `idle seed ${sample.seed}`;
    expect(sample.phase, label).toBe('gameover');
    expect(sample.wave, label).toBeLessThanOrEqual(5);
  }

  const median = medianWave(average);
  expect(median, 'Average median end wave').toBeGreaterThanOrEqual(6);
  expect(median, 'Average median end wave').toBeLessThanOrEqual(10);

  expect(
    good.filter(sample => sample.wave >= 5).length,
    'Good seeds reaching wave 5',
  ).toBeGreaterThanOrEqual(5);
  expect(winners.length, 'Good victories across 12 seeds').toBeGreaterThanOrEqual(3);

  for (const sample of winners) {
    const label = `good seed ${sample.seed}, ${sample.time.toFixed(2)}s`;
    expect(sample.wave, label).toBe(10);
    expect(sample.time, label).toBeGreaterThanOrEqual(220);
    expect(sample.time, label).toBeLessThanOrEqual(400);
  }
}, 15_000);
