import assert from 'node:assert/strict';
import { manual, openGame, pause, playButton, screen, waitFor } from './helpers.mjs';

export default [
  {
    name: 'phone keeps touch controls and starts sound on the first tap',
    async run(ctx) {
      const { page } = ctx;
      await page.evaluateOnNewDocument(() => {
        window.audioContexts = [];
        window.AudioContext = class extends AudioContext {
          constructor(...args) {
            super(...args);
            window.audioContexts.push(this);
          }
        };
      });
      await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
      await openGame(ctx);
      await page.tap(playButton);
      await screen(page, 'playing');
      await waitFor(page, 'running audio after the tap', () => window.audioContexts[0]?.state === 'running');

      // Live frames, before the stick has been touched.
      await manual(page, false);
      await pause(300);
      assert.ok(await page.$eval('#ui', ui => ui.classList.contains('pn-touch')), 'Fell back to mouse controls');

      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await screen(page, 'paused');
      await waitFor(page, 'silence while paused', () => window.audioContexts[0].state === 'suspended');
    },
  },
];
