import assert from 'node:assert/strict';
import {
  chooseCard, manual, openGame, reachOffer, snapshot, start, waitFor,
} from './helpers.mjs';

const viewports = [[360, 640], [640, 360], [390, 844]];

async function checkLayout(page, expectedScreen) {
  const result = await page.evaluate(() => {
    const selectors = [
      '.pn-hud-card',
      '.pn-hud-xp',
      '.pn-icon-btn',
      '.pn-action-btn',
      '.pn-card',
      '.pn-panel .pn-btn',
    ];
    const boxes = [];
    const failures = [];

    for (const element of document.querySelectorAll(selectors.join(','))) {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height || getComputedStyle(element).visibility === 'hidden') {
        continue;
      }

      const name = `${element.className} ${element.textContent.trim().slice(0, 24)}`;
      if (rect.left < -0.5 || rect.top < -0.5 ||
          rect.right > innerWidth + 0.5 || rect.bottom > innerHeight + 0.5) {
        failures.push(`${name} extends outside ${innerWidth}x${innerHeight}`);
      }
      if (element.matches('button') && (rect.width < 43.99 || rect.height < 43.99)) {
        failures.push(`${name} target is ${rect.width}x${rect.height}`);
      }

      for (const previous of boxes) {
        const overlapX = Math.min(rect.right, previous.right) -
          Math.max(rect.left, previous.left);
        const overlapY = Math.min(rect.bottom, previous.bottom) -
          Math.max(rect.top, previous.top);
        if (overlapX > 0.5 && overlapY > 0.5) {
          failures.push(`${name} overlaps ${previous.name}`);
        }
      }
      boxes.push({
        name,
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      });
    }

    return {
      failures,
      count: boxes.length,
      scroll: [scrollX, scrollY],
      cards: [...document.querySelectorAll('.pn-card')]
        .filter(card => card.getClientRects().length).length,
      actions: [...document.querySelectorAll('.pn-action-btn')]
        .filter(button => button.getClientRects().length).length,
    };
  });

  assert.ok(result.count > 0, `${expectedScreen} has no visible controls`);
  assert.deepEqual(result.scroll, [0, 0], `${expectedScreen} scrolled`);
  assert.deepEqual(result.failures, [], `${expectedScreen}: ${result.failures.join(', ')}`);
  if (expectedScreen === 'playing') assert.equal(result.actions, 2);
  if (expectedScreen === 'levelup') assert.equal(result.cards, 3);
}

async function multiTouch(page, width, height) {
  const session = await page.createCDPSession();
  const send = (type, touchPoints) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints });

  const dash = await page.$eval('.pn-action-dash', button => {
    const rect = button.getBoundingClientRect();
    return { id: 2, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  const origin = { id: 1, x: Math.round(width * 0.22), y: Math.round(height * 0.58) };
  const moved = { ...origin, x: origin.x + 48 };
  const before = await snapshot(page);
  try {
    await send('touchStart', [origin]);
    await send('touchMove', [moved]);
    await manual(page, false);
    await waitFor(page, 'joystick steering before dash', x =>
      window.__pulsenet.snapshot().pulse.x > x, before.pulse.x);

    await send('touchStart', [moved, dash]);
    await waitFor(page, 'DASH while joystick is held', () => {
      const pulse = window.__pulsenet.snapshot().pulse;
      const joystick = document.querySelector('.pn-joystick');
      return pulse.dashCooldown > 0 &&
        getComputedStyle(joystick).visibility === 'visible';
    });
    assert.equal(await page.evaluate(() => window.scrollY), 0);
  } finally {
    await send('touchEnd', []);
    await session.detach();
  }
  await manual(page, true);
}

export default viewports.map(([width, height]) => ({
  name: `mobile ${width}x${height} multitouch and layout`,
  async run(ctx) {
    const { page } = ctx;
    await page.setViewport({
      width,
      height,
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      isLandscape: width > height,
    });
    await openGame(ctx);
    assert.deepEqual(
      await page.evaluate(() => [innerWidth, innerHeight]),
      [width, height],
    );
    await checkLayout(page, 'menu');
    await start(page, true);
    await checkLayout(page, 'playing');
    await multiTouch(page, width, height);
    await checkLayout(page, 'playing');

    await page.evaluate(() => window.__pulsenet.start(2));
    await reachOffer(page);
    await checkLayout(page, 'levelup');
    await chooseCard(page, 0, 'touch');
    await checkLayout(page, 'playing');
  },
}));
