import assert from 'node:assert/strict';
import { openGame, playButton, snapshot, start } from './helpers.mjs';

export default [
  ...[['en', 'PLAY'], ['tr', 'OYNA']].map(([lang, label]) => ({
    name: `boot ${lang}`,
    async run(ctx) {
      const { page } = ctx;
      await openGame(ctx, lang);
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
      assert.equal(await page.$eval(playButton, button => button.textContent), label);
      await start(page);
      const world = await snapshot(page);
      assert.equal(world.seed, 2);
      assert.equal(world.wave.index, 1);
      assert.equal(world.phase, 'playing');
    },
  })),
  {
    name: 'boot without test flag',
    async run({ page, origin }) {
      await page.goto(`${origin}/?lang=en&seed=2`, { waitUntil: 'load' });
      await page.waitForSelector(playButton, { visible: true, timeout: 5000 });
      assert.equal(await page.evaluate(() => typeof window.__pulsenet), 'undefined');
      await page.click(playButton);
      await page.waitForSelector('.pn-hud-vitals', { visible: true, timeout: 5000 });
      assert.equal(await page.evaluate(() => typeof window.__pulsenet), 'undefined');
    },
  },
  {
    name: 'boot without WebGL2',
    async run({ page, origin }) {
      await page.evaluateOnNewDocument(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...options) {
          if (type === 'webgl2') return null;
          return Reflect.apply(original, this, [type, ...options]);
        };
      });
      await page.goto(`${origin}/?lang=en`, { waitUntil: 'load' });
      const panel = '.pn-unsup-panel';
      await page.waitForSelector(panel, { visible: true, timeout: 5000 });
      assert.equal(
        await page.$eval(`${panel} .pn-panel-title`, node => node.textContent),
        'WEBGL2 UNAVAILABLE',
      );
      assert.match(
        await page.$eval(`${panel} .pn-panel-sub`, node => node.textContent),
        /requires WebGL2/i,
      );
      assert.equal(await page.$eval(playButton, button => button.getClientRects().length), 0);
    },
  },
];
