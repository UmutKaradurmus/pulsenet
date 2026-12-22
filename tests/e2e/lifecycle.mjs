import assert from 'node:assert/strict';
import {
  capture, deadline, loseRun, muteButton, openGame, paint, resumeButton,
  retry, retryButton, screen, snapshot, start,
} from './helpers.mjs';

export default [
  {
    name: 'game over and restart',
    async run(ctx) {
      const { page } = ctx;
      await openGame(ctx);
      await start(page);
      await page.evaluate(() => {
        window.__pulsenet.setGod(true);
        window.__pulsenet.step(120);
      });

      const result = await loseRun(page);
      assert.ok(result.wave > 0);
      assert.ok(result.score > 0);
      await page.waitForSelector('.pn-result-panel', { visible: true, timeout: 5000 });
      // Still inside the guard: must be ignored.
      await page.click(retryButton);
      assert.equal(await page.evaluate(() => window.__pulsenet.screen), 'gameover');
      await retry(page);

      const world = await snapshot(page);
      assert.equal(world.time, 0);
      assert.equal(world.score, 0);
      assert.equal(world.wave.index, 1);
      assert.equal(world.level, 1);
      assert.equal(world.nodes[0].hp, world.nodes[0].maxHp);
      await paint(page);
      const hud = await page.evaluate(() => ({
        critical: document.querySelector('.pn-hud-vitals').classList.contains('is-core-critical'),
        wave: document.querySelector('.pn-hud-wave').getBoundingClientRect().height,
        boss: document.querySelector('.pn-hud-boss').getBoundingClientRect().height,
      }));
      assert.equal(hud.critical, false, 'The low-core warning leaked into the new run');
      assert.ok(hud.wave > 0, 'The wave bar is hidden');
      assert.equal(hud.boss, 0, 'A boss bar is visible without a boss');
    },
  },
  {
    name: 'visibility pauses without automatic resume',
    async run(ctx) {
      const { page } = ctx;
      await openGame(ctx);
      await start(page);
      await page.evaluate(() => {
        window.__pulsenet.step(120);
        Object.defineProperty(document, 'hidden', {
          configurable: true,
          value: true,
        });
        document.dispatchEvent(new Event('visibilitychange'));
      });

      await screen(page, 'paused');
      const paused = await snapshot(page);
      await page.evaluate(() => {
        window.__pulsenet.step(120);
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await screen(page, 'paused');
      assert.equal((await snapshot(page)).time, paused.time);

      await page.click(resumeButton);
      await screen(page, 'playing');
      await page.evaluate(() => window.__pulsenet.step(60));
      assert.ok((await snapshot(page)).time > paused.time);
    },
  },
  {
    name: 'blocked storage supports play settings and results',
    async run(ctx) {
      const { page } = ctx;
      await page.evaluateOnNewDocument(() => {
        Object.defineProperty(window, 'localStorage', {
          configurable: true,
          get() {
            throw new DOMException('Storage unavailable', 'SecurityError');
          },
        });
      });
      await openGame(ctx);
      await start(page);
      await page.click(muteButton);
      assert.equal(
        await page.$eval(muteButton, button => button.getAttribute('aria-pressed')),
        'true',
      );
      await loseRun(page);
      await retry(page);
      assert.equal(
        await page.$eval(muteButton, button => button.getAttribute('aria-pressed')),
        'true',
      );
    },
  },
  {
    name: 'WebGL context loss and restoration',
    async run(ctx) {
      const { page, artifacts } = ctx;
      await openGame(ctx);
      await start(page);
      await page.evaluate(() => window.__pulsenet.step(240));

      await deadline(page.evaluate(() => new Promise((resolveRestore, reject) => {
        const canvas = document.querySelector('#game');
        const gl = canvas.getContext('webgl2');
        const extension = gl?.getExtension('WEBGL_lose_context');
        if (!extension) {
          reject(new Error('WEBGL_lose_context is unavailable'));
          return;
        }

        canvas.addEventListener('webglcontextrestored', () => {
          if (gl.isContextLost()) reject(new Error('WebGL context remains lost'));
          else resolveRestore();
        }, { once: true });
        canvas.addEventListener('webglcontextlost', event => {
          if (!event.defaultPrevented) {
            reject(new Error('Game did not permit WebGL restoration'));
            return;
          }
          setTimeout(() => extension.restoreContext(), 0);
        }, { once: true });
        extension.loseContext();
      })), 6000, 'WebGL context loss and restoration events');

      // Nobody can play blind: losing the picture pauses the run.
      await screen(page, 'paused');
      await page.click(resumeButton);
      await screen(page, 'playing');
      await page.evaluate(() => window.__pulsenet.step(60));
      await capture(page, artifacts, 'context-restored', true);
    },
  },
];
