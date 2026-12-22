import assert from 'node:assert/strict';
import {
  capture, loseRun, openGame, resumeButton, retry, retryButton, screen,
} from './helpers.mjs';

const orientations = [
  { width: 390, height: 844, name: 'portrait' },
  { width: 844, height: 390, name: 'landscape' },
];

async function viewport(page, orientation) {
  await page.setViewport({
    width: orientation.width,
    height: orientation.height,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    isLandscape: orientation.width > orientation.height,
  });
}

async function review(ctx, scene, arenaOnly = false) {
  for (const orientation of orientations) {
    await viewport(ctx.page, orientation);
    await capture(ctx.page, ctx.artifacts, `${orientation.name}-${scene}`, arenaOnly);
  }
}

async function advance(page, milestone) {
  return page.evaluate(name => window.PulseDriver.advance(name), milestone);
}

export default [
  {
    name: 'visual review and seeded browser victory',
    timeout: 40000,
    async run(ctx) {
      const { page, driver } = ctx;
      await viewport(page, orientations[0]);
      await page.evaluateOnNewDocument(driver);
      await openGame(ctx);
      await review(ctx, 'menu');

      await page.evaluate(() => window.PulseDriver.begin(14));
      await screen(page, 'playing');

      const first = await advance(page, 'wave-1');
      assert.equal(first.wave, 1);
      await review(ctx, 'wave-1', true);

      await page.keyboard.press('Escape');
      await screen(page, 'paused');
      await review(ctx, 'pause');
      await page.tap(resumeButton);
      await screen(page, 'playing');

      await advance(page, 'firewall');
      await review(ctx, 'firewall', true);

      await advance(page, 'levelup');
      await screen(page, 'levelup');
      await review(ctx, 'levelup');

      const trojan = await advance(page, 'trojan');
      assert.equal(trojan.wave, 5);
      await review(ctx, 'trojan', true);

      const hydra = await advance(page, 'hydra');
      assert.equal(hydra.wave, 10);
      await review(ctx, 'hydra', true);

      const victory = await advance(page, 'victory');
      assert.equal(victory.wave, 10);
      assert.ok(victory.time >= 220 && victory.time <= 400,
        `Browser victory took ${victory.time}s`);
      await screen(page, 'victory');
      await review(ctx, 'victory');

      // The first action continues in endless mode; play again is the second one.
      await retry(page, '.pn-result-actions button:nth-child(2)', true);
      await loseRun(page);
      await review(ctx, 'gameover');
      await page.waitForSelector(retryButton, { visible: true, timeout: 5000 });
    },
  },
];
