/**
 * Trigonometry that gives the same bits in every engine.
 *
 * Math.sin and friends are implementation-defined: Safari, Firefox and Chrome may differ in the last digit, and after
 * thousands of steps that turns into a different run. Scores are verified by replaying the inputs on a server, so the
 * simulation may only use + - * / and the exactly specified Math.sqrt, floor, round, abs, min and max.
 * Kernels follow fdlibm (Sun Microsystems); arguments are game angles, far below the range where reduction fails.
 */
const HALF_PI_HIGH = 1.57079632673412561417;
const HALF_PI_LOW = 6.07710050650619224932e-11;
const TWO_OVER_PI = 0.63661977236758138243;

function sinKernel(x: number): number {
  const z = x * x;
  return x + x * z * (-1.66666666666666324348e-1 + z * (8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4
    + z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10)))));
}

function cosKernel(x: number): number {
  const z = x * x;
  return 1 - 0.5 * z + z * z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5
    + z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 + z * -1.13596475577881948265e-11)))));
}

export function sin(x: number): number {
  const q = Math.round(x * TWO_OVER_PI);
  const r = x - q * HALF_PI_HIGH - q * HALF_PI_LOW;
  switch (((q % 4) + 4) % 4) {
    case 0: return sinKernel(r);
    case 1: return cosKernel(r);
    case 2: return -sinKernel(r);
    default: return -cosKernel(r);
  }
}

export function cos(x: number): number {
  const q = Math.round(x * TWO_OVER_PI);
  const r = x - q * HALF_PI_HIGH - q * HALF_PI_LOW;
  switch (((q % 4) + 4) % 4) {
    case 0: return cosKernel(r);
    case 1: return -sinKernel(r);
    case 2: return -cosKernel(r);
    default: return sinKernel(r);
  }
}

const TAN_EIGHTH = 0.41421356237309503;
const QUARTER_PI = 0.78539816339744828;

/** atan for 0 <= x <= 1. */
function atanUnit(x: number): number {
  const shifted = x > TAN_EIGHTH;
  const t = shifted ? (x - 1) / (x + 1) : x;
  const z = t * t;
  const w = z * z;
  const s1 = z * (3.33333333333329318027e-1 + w * (1.42857142725034663711e-1 + w * (9.09088713343650656196e-2
    + w * (6.66107313738753120669e-2 + w * (4.97687799461593236017e-2 + w * 1.62858201153657823623e-2)))));
  const s2 = w * (-1.99999999998764832476e-1 + w * (-1.11111104054623557880e-1 + w * (-7.69187620504482999495e-2
    + w * (-5.83357013379057348645e-2 + w * -3.65315727442169155270e-2))));
  const a = t - t * (s1 + s2);
  return shifted ? QUARTER_PI + a : a;
}

export function atan2(y: number, x: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax === 0 && ay === 0) return 0;
  let a = ay <= ax ? atanUnit(ay / ax) : Math.PI / 2 - atanUnit(ax / ay);
  if (x < 0) a = Math.PI - a;
  return y < 0 ? -a : a;
}

export function square(x: number): number {
  return x * x;
}

/** x to a small non-negative integer power. */
export function power(x: number, n: number): number {
  let r = 1;
  for (let i = 0; i < n; i++) r *= x;
  return r;
}
