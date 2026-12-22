import type { UpgradeId } from '../core/types';
import { svgEl } from './dom';

type ShapeSpec =
  | readonly ['path', string]
  | readonly ['circle', number, number, number]
  | readonly ['line', number, number, number, number]
  | readonly ['polygon', string];

export type UiIconKind = 'pause' | 'play' | 'mute' | 'unmute' | 'warning' | 'dash' | 'overload';

const UI_SHAPES: Record<UiIconKind, readonly ShapeSpec[]> = {
  pause: [
    ['line', 9, 6, 9, 18],
    ['line', 15, 6, 15, 18],
  ],
  play: [
    ['polygon', '7,5 19,12 7,19'],
  ],
  mute: [
    ['polygon', '4,9 8,9 13,5 13,19 8,15 4,15'],
    ['line', 16, 9, 21, 15],
    ['line', 21, 9, 16, 15],
  ],
  unmute: [
    ['polygon', '4,9 8,9 13,5 13,19 8,15 4,15'],
    ['path', 'M16 9.5a4 4 0 0 1 0 5'],
    ['path', 'M18.5 7a7.5 7.5 0 0 1 0 10'],
  ],
  warning: [
    ['polygon', '12,3 22,20 2,20'],
    ['line', 12, 9, 12, 14],
    ['circle', 12, 17, 0.8],
  ],
  dash: [
    ['path', 'M4 12h13'],
    ['path', 'M13 7l5 5-5 5'],
    ['path', 'M4 7h6'],
    ['path', 'M4 17h6'],
  ],
  overload: [
    ['circle', 12, 12, 3.2],
    ['circle', 12, 12, 7.5],
    ['line', 12, 2, 12, 5],
    ['line', 12, 19, 12, 22],
    ['line', 2, 12, 5, 12],
    ['line', 19, 12, 22, 12],
  ],
};

const UPGRADE_SHAPES: Record<UpgradeId, readonly ShapeSpec[]> = {
  rapid_fire: [
    ['path', 'M4 17l4.5-5L4 7'],
    ['path', 'M10 17l4.5-5L10 7'],
    ['path', 'M16 17l4.5-5L16 7'],
  ],
  multishot: [
    ['circle', 5, 12, 2],
    ['path', 'M7 12l12-6'],
    ['path', 'M7 12h13'],
    ['path', 'M7 12l12 6'],
    ['path', 'M16 4l3 2-1.5 3'],
    ['path', 'M16 20l3-2-1.5-3'],
  ],
  pierce: [
    ['line', 3, 12, 21, 12],
    ['path', 'M17 8l4 4-4 4'],
    ['line', 9, 5, 9, 19],
    ['line', 14, 6, 14, 18],
  ],
  pulse_damage: [
    ['polygon', '12,2 15,9 22,12 15,15 12,22 9,15 2,12 9,9'],
    ['circle', 12, 12, 2.2],
  ],
  pulse_speed: [
    ['polygon', '20,12 9,6 12,12 9,18'],
    ['line', 3, 8, 8, 8],
    ['line', 2, 12, 9, 12],
    ['line', 3, 16, 8, 16],
  ],
  magnet: [
    ['path', 'M6 5v7a6 6 0 0 0 12 0V5'],
    ['line', 4, 5, 8, 5],
    ['line', 16, 5, 20, 5],
    ['line', 12, 2, 12, 6],
  ],
  dash_cooldown: [
    ['path', 'M19 12a7 7 0 1 1-2.1-5'],
    ['path', 'M19 4v4h-4'],
    ['path', 'M12.5 8.5l-2.5 4h3l-1.5 3.5'],
  ],
  dash_shockwave: [
    ['circle', 12, 12, 8.5],
    ['circle', 12, 12, 4.5],
    ['path', 'M9 12h6'],
    ['path', 'M13 9.5l2.5 2.5-2.5 2.5'],
  ],
  link_capacity: [
    ['circle', 5, 7, 2.2],
    ['circle', 19, 7, 2.2],
    ['circle', 5, 17, 2.2],
    ['circle', 19, 17, 2.2],
    ['line', 7, 7, 17, 7],
    ['line', 7, 17, 17, 17],
    ['line', 6.5, 8.8, 17.5, 15.2],
  ],
  link_damage: [
    ['circle', 4.5, 12, 2],
    ['circle', 19.5, 12, 2],
    ['path', 'M6.5 12l3.5-4 2 4 2.5-3.5 3 3.5'],
  ],
  link_hp: [
    ['circle', 4, 12, 1.8],
    ['circle', 20, 12, 1.8],
    ['polygon', '12,6 16.5,9 15.5,15.5 12,18 8.5,15.5 7.5,9'],
    ['line', 6, 12, 7.5, 12],
    ['line', 16.5, 12, 18, 12],
  ],
  turret_rate: [
    ['circle', 8, 14, 4],
    ['line', 11, 11, 19, 5],
    ['line', 12, 13.5, 21, 11],
    ['line', 18, 17, 21, 17],
  ],
  turret_range: [
    ['circle', 12, 12, 8],
    ['circle', 12, 12, 3],
    ['line', 12, 2, 12, 6],
    ['line', 12, 18, 12, 22],
    ['line', 2, 12, 6, 12],
    ['line', 18, 12, 22, 12],
  ],
  chain_lightning: [
    ['circle', 5, 6, 2],
    ['circle', 19, 6, 2],
    ['circle', 12, 19, 2],
    ['path', 'M6.8 7L12 12l5.2-5'],
    ['line', 12, 12, 12, 17],
  ],
  firewall_burn: [
    ['polygon', '12,3 21,19 3,19'],
    ['path', 'M12 9.5c1.6 1.8 2.2 3.2 1.6 4.8a2 2 0 0 1-3.2 0c-.6-1.5 0-3 1.6-4.8z'],
  ],
  node_repair: [
    ['polygon', '12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5'],
    ['line', 12, 8, 12, 16],
    ['line', 8, 12, 16, 12],
  ],
  core_hp: [
    ['polygon', '12,2.5 20.5,7.5 20.5,16.5 12,21.5 3.5,16.5 3.5,7.5'],
    ['line', 12, 8.5, 12, 15.5],
    ['line', 8.5, 12, 15.5, 12],
  ],
  shield_regen: [
    ['path', 'M12 3l7 3v5c0 4.8-3 8.5-7 10-4-1.5-7-5.2-7-10V6l7-3z'],
    ['path', 'M9 13l3-3 3 3'],
    ['line', 12, 10, 12, 16],
  ],
  overload_charge: [
    ['circle', 12, 12, 3.5],
    ['circle', 12, 12, 8.5],
    ['line', 12, 1.5, 12, 4.5],
    ['line', 12, 19.5, 12, 22.5],
    ['line', 1.5, 12, 4.5, 12],
    ['line', 19.5, 12, 22.5, 12],
    ['line', 4.6, 4.6, 6.8, 6.8],
    ['line', 17.2, 17.2, 19.4, 19.4],
  ],
};

function renderShapes(doc: Document, shapes: readonly ShapeSpec[], className?: string): SVGSVGElement {
  const svg = svgEl(doc, 'svg', {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.9',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  if (className) svg.setAttribute('class', className);
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i]!;
    if (s[0] === 'path') {
      svg.appendChild(svgEl(doc, 'path', { d: s[1] }));
    } else if (s[0] === 'circle') {
      svg.appendChild(svgEl(doc, 'circle', { cx: String(s[1]), cy: String(s[2]), r: String(s[3]) }));
    } else if (s[0] === 'line') {
      svg.appendChild(svgEl(doc, 'line', {
        x1: String(s[1]), y1: String(s[2]), x2: String(s[3]), y2: String(s[4]),
      }));
    } else {
      svg.appendChild(svgEl(doc, 'polygon', { points: s[1] }));
    }
  }
  return svg;
}

export function createUiIcon(doc: Document, kind: UiIconKind, className?: string): SVGSVGElement {
  return renderShapes(doc, UI_SHAPES[kind], className);
}

export function createUpgradeIcon(doc: Document, id: UpgradeId, className?: string): SVGSVGElement {
  return renderShapes(doc, UPGRADE_SHAPES[id], className);
}
