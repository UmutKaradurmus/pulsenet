import { describe, expect, it } from 'vitest';
import { UPGRADES } from '../../../src/core';
import type { UpgradeId } from '../../../src/core/types';
import { formatMult, formatNumber, resolveLang, t } from '../../../src/ui/i18n';
import { createUiIcon, createUpgradeIcon } from '../../../src/ui/icons';
import { en, tr, type StringKey } from '../../../src/ui/strings';

describe('i18n dictionaries', () => {
  it('have identical non-empty key sets in EN and TR', () => {
    const enKeys = Object.keys(en).sort();
    const trKeys = Object.keys(tr).sort();
    expect(trKeys).toEqual(enKeys);

    for (const key of enKeys as StringKey[]) {
      expect(en[key].trim().length, `en.${key}`).toBeGreaterThan(0);
      expect(tr[key].trim().length, `tr.${key}`).toBeGreaterThan(0);
    }
  });

  it('cover every upgrade id with name and description in both languages', () => {
    for (const id of Object.keys(UPGRADES) as UpgradeId[]) {
      const nameKey = `upg_${id}_name` as StringKey;
      const descKey = `upg_${id}_desc` as StringKey;
      expect(en[nameKey].trim().length).toBeGreaterThan(0);
      expect(en[descKey].trim().length).toBeGreaterThan(0);
      expect(tr[nameKey].trim().length).toBeGreaterThan(0);
      expect(tr[descKey].trim().length).toBeGreaterThan(0);
    }
  });

  it('interpolates template variables without leaking placeholders', () => {
    expect(t('en', 'waveCleared', { n: 4, bonus: '400' })).toBe('WAVE 4 CLEARED · +400');
    expect(t('tr', 'waveCleared', { n: 4, bonus: '400' })).toBe('DALGA 4 TEMİZLENDİ · +400');
  });
});

describe('resolveLang', () => {
  it.each([
    ['tr', 'en', 'en-US', 'tr'],
    ['?lang=tr', 'en', 'en-US', 'tr'],
    ['?seed=7&lang=TR', 'en', 'en-US', 'tr'],
    ['en', 'tr', 'tr-TR', 'en'],
    ['?lang=en-GB', 'tr', 'tr-TR', 'en'],
    ['', 'tr', 'en-US', 'tr'],
    ['?lang=fr', 'tr', 'en-US', 'tr'],
    [null, null, 'tr-TR', 'tr'],
    [null, 'tr_TR', 'en', 'tr'],
    [null, null, 'de-DE', 'en'],
    [undefined, undefined, undefined, 'en'],
  ] as const)(
    'resolveLang(%s, %s, %s) -> %s',
    (query, stored, nav, expected) => {
      expect(resolveLang(query, stored, nav)).toBe(expected);
    },
  );
});

describe('formatting', () => {
  it('formats numbers per locale and multipliers cleanly', () => {
    expect(formatNumber(12450, 'en')).toBe('12,450');
    expect(formatNumber(12450, 'tr')).toBe('12.450');
    expect(formatMult(1)).toBe('×1');
    expect(formatMult(1.5)).toBe('×1.5');
    expect(formatMult(2.35)).toBe('×2.35');
  });
});

describe('SVG icons', () => {
  it('builds inline SVG elements for all 19 upgrades and UI icons', () => {
    const mockDoc = {
      createElementNS(_ns: string, tag: string) {
        const attrs: Record<string, string> = {};
        const children: unknown[] = [];
        return {
          tagName: tag,
          children,
          setAttribute(k: string, v: string) { attrs[k] = v; },
          getAttribute(k: string) { return attrs[k]; },
          appendChild(c: unknown) { children.push(c); return c; },
        };
      },
    } as unknown as Document;

    for (const id of Object.keys(UPGRADES) as UpgradeId[]) {
      const svg = createUpgradeIcon(mockDoc, id);
      expect(svg.tagName).toBe('svg');
      expect(svg.children.length).toBeGreaterThan(0);
    }

    for (const kind of ['pause', 'play', 'mute', 'unmute', 'warning', 'dash', 'overload'] as const) {
      const svg = createUiIcon(mockDoc, kind);
      expect(svg.tagName).toBe('svg');
      expect(svg.children.length).toBeGreaterThan(0);
    }
  });
});
