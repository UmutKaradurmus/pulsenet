import assert from 'node:assert/strict';
import { resolve } from 'node:path';

export const playButton = '.pn-menu-panel .pn-btn-primary';
export const resumeButton = '.pn-pause-panel .pn-btn-primary';
export const retryButton = '.pn-result-actions .pn-btn-primary:not([hidden])';
export const muteButton = '.pn-hud-sysbtns .pn-icon-btn[aria-pressed]';

export async function deadline(promise, milliseconds, description) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${description} timed out after ${milliseconds * PATIENCE} ms`));
        }, milliseconds * PATIENCE);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** CI machines draw on the CPU: use the lowest quality and be patient. */
export const SLOW = Boolean(process.env.CI);
export const PATIENCE = SLOW ? 6 : 1;

export const pause = ms => new Promise(done => setTimeout(done, ms));

export async function waitFor(target, description, predicate, ...args) {
  try {
    const handle = await target.waitForFunction(
      predicate,
      { timeout: 5000 * PATIENCE, polling: 'raf' },
      ...args,
    );
    await handle.dispose();
  } catch (error) {
    throw new Error(`Waiting for ${description}: ${error.message}`, { cause: error });
  }
}

export async function screen(target, expected) {
  await waitFor(target, `${expected} screen`, value =>
    window.__pulsenet?.screen === value &&
    document.querySelector('#ui')?.dataset.screen === value, expected);
}

export async function openGame({ page, origin }, lang = 'en', seed = 2) {
  const url = new URL('/', origin);
  url.search = new URLSearchParams({ test: '1', seed: String(seed), lang, ...(SLOW && { quality: '0' }) }).toString();
  await page.goto(url.href, { waitUntil: 'load' });
  await screen(page, 'menu');
  await page.evaluate(() => window.__pulsenet.setManual(true));
}

export async function start(page, touch = false) {
  if (touch) await page.tap(playButton);
  else await page.click(playButton);
  await screen(page, 'playing');
  await page.waitForSelector('.pn-hud-vitals', { visible: true });
}

export async function manual(target, enabled) {
  await target.evaluate(value => window.__pulsenet.setManual(value), enabled);
}

export async function snapshot(target) {
  const world = await target.evaluate(() => window.__pulsenet.snapshot());
  assert.ok(world, 'Expected an active world');
  return world;
}

export async function paint(page) {
  await deadline(page.evaluate(() => new Promise(resolveFrame => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolveFrame()));
  })), 4000, 'Two rendered animation frames');
}

export async function reachOffer(page) {
  await page.evaluate(() => {
    const hook = window.__pulsenet;
    hook.setManual(true);
    hook.setGod(true);
    hook.step(60 * 90);
  });
  await screen(page, 'levelup');
  const world = await snapshot(page);
  assert.equal(world.offers.length, 3, 'Expected three upgrade offers');
  assert.equal(await page.$$eval('.pn-card', cards => cards.length), 3);
  return world;
}

export async function chooseCard(page, index, method) {
  const before = await snapshot(page);
  const id = before.offers[index];
  assert.ok(id, `Missing offer ${index + 1}`);
  const selector = `.pn-card[data-offer-index="${index}"]`;

  // Newly opened cards ignore input briefly, so that a held key or finger cannot pick one.
  await pause(275);
  if (method === 'keyboard') {
    await page.keyboard.press(String(index + 1));
  } else {
    if (method === 'touch') await page.tap(selector);
    else await page.click(selector);
  }

  await waitFor(page, `${method} selecting ${id}`, (upgrade, level) =>
    window.__pulsenet.snapshot().upgrades[upgrade] === level,
  id, (before.upgrades[id] ?? 0) + 1);
  await screen(page, 'playing');
}

/** Results ignore input for half a second: the player is still mashing dash. */
export async function retry(page, selector = retryButton, touch = false) {
  await pause(550);
  if (touch) await page.tap(selector);
  else await page.click(selector);
  await screen(page, 'playing');
}

export async function loseRun(target) {
  const result = await target.evaluate(() => {
    const hook = window.__pulsenet;
    hook.setManual(true);
    hook.setGod(false);
    for (let i = 0; i < 64; i++) {
      if (hook.screen === 'levelup') hook.choose(0);
      hook.step(60 * 300);
      const world = hook.snapshot();
      if (world.phase === 'gameover') {
        return { score: world.score, wave: world.wave.index };
      }
      if (world.phase !== 'levelup') {
        throw new Error(`Idle run ended unexpectedly in ${world.phase}`);
      }
    }
    throw new Error('Idle run exceeded 64 upgrade decisions');
  });
  await screen(target, 'gameover');
  return result;
}

export async function capture(page, artifacts, name, arenaOnly = false) {
  await paint(page);
  const bytes = await page.screenshot({
    type: 'png',
    path: resolve(artifacts, `${name}.png`),
  });

  // Decode the compositor screenshot independently of the WebGL drawing buffer.
  const variance = await page.evaluate(async (encoded, central) => {
    const raw = atob(encoded);
    const data = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) data[i] = raw.charCodeAt(i);
    const bitmap = await createImageBitmap(new Blob([data], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 96;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Cannot decode screenshot pixels');
    const side = Math.min(bitmap.width, bitmap.height) * 0.65;
    if (central) {
      context.drawImage(bitmap, (bitmap.width - side) / 2,
        (bitmap.height - side) / 2, side, side, 0, 0, 96, 96);
    } else {
      context.drawImage(bitmap, 0, 0, 96, 96);
    }
    bitmap.close();
    const pixels = context.getImageData(0, 0, 96, 96).data;
    let sum = 0;
    let squares = 0;
    const count = pixels.length / 4;
    for (let i = 0; i < pixels.length; i += 4) {
      const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
      sum += value;
      squares += value * value;
    }
    return squares / count - (sum / count) ** 2;
  }, Buffer.from(bytes).toString('base64'), arenaOnly);

  assert.ok(variance > 2, `${name} appears blank, luminance variance ${variance}`);
}
