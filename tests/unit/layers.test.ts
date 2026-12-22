import { describe, expect, it } from 'vitest';

const sources = import.meta.glob('/src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

function layerOf(path: string): string {
  const rest = path.replace('/src/', '');
  return rest.includes('/') ? rest.split('/')[0]! : rest.replace(/\.ts$/, '');
}

function resolve(from: string, spec: string): string {
  const parts = from.split('/').slice(0, -1);
  for (const p of spec.split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.') parts.push(p);
  }
  return parts.join('/');
}

const allowed: Record<string, string[]> = {
  core: ['core'],
  contracts: ['core'],
  render: ['render', 'core', 'contracts'],
  input: ['input', 'core', 'contracts'],
  audio: ['audio', 'core', 'contracts'],
  ui: ['ui', 'core', 'contracts'],
};

describe('architecture', () => {
  it('layers only import downwards', () => {
    const bad: string[] = [];
    for (const [file, raw] of Object.entries(sources)) {
      const rule = allowed[layerOf(file)];
      if (!rule) continue;
      for (const m of strip(raw).matchAll(/(?:from\s*|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)) {
        const spec = m[1]!;
        const target = spec.startsWith('.') ? layerOf(resolve(file, spec) + (/\.\w+$/.test(spec) ? '' : '.ts')) : `package:${spec}`;
        if (!rule.includes(target)) bad.push(`${file} -> ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('core only uses exactly specified maths', () => {
    // Math.atan2 is allowed in the recorder: it runs before the input is rounded and stored.
    const bad = Object.entries(sources)
      .filter(([f]) => f.startsWith('/src/core/') && !f.endsWith('/replay.ts'))
      .filter(([, s]) => /Math\.(?!sqrt|floor|ceil|round|trunc|abs|min|max|imul|PI|SQRT)|\*\*/.test(strip(s)))
      .map(([f]) => f);
    expect(bad).toEqual([]);
  });

  it('core is free of DOM, clocks and Math.random', () => {
    const bad = Object.entries(sources)
      .filter(([f]) => f.startsWith('/src/core/'))
      .filter(([, s]) => /\b(window|document|performance)\s*\.|Date\.now|Math\.random/.test(strip(s)))
      .map(([f]) => f);
    expect(bad).toEqual([]);
  });
});
