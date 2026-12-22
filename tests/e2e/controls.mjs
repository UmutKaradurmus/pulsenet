import assert from 'node:assert/strict';
import {
  chooseCard, manual, openGame, reachOffer, resumeButton,
  screen, snapshot, start, waitFor,
} from './helpers.mjs';

async function waitForDash(page, device) {
  await waitFor(page, `${device} dash cooldown`, () =>
    window.__pulsenet.snapshot().pulse.dashCooldown > 0);
}

export default [
  {
    name: 'keyboard movement dash and blur reset',
    async run(ctx) {
      const { page } = ctx;
      await openGame(ctx);
      await start(page);
      const initial = await snapshot(page);
      await page.keyboard.down('KeyD');
      await manual(page, false);
      await waitFor(page, 'keyboard movement to the right', x =>
        window.__pulsenet.snapshot().pulse.x > x, initial.pulse.x);

      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await screen(page, 'paused');
      await page.click(resumeButton);
      await screen(page, 'playing');
      const resumed = await snapshot(page);

      // Drag dissipates residual velocity after the held key is cleared.
      await waitFor(page, 'released movement after blur', time => {
        const world = window.__pulsenet.snapshot();
        return world.time >= time + 0.7 && Math.abs(world.pulse.vx) < 10;
      }, resumed.time);
      await page.keyboard.up('KeyD');
      await page.keyboard.press('Space');
      await waitForDash(page, 'Space');
    },
  },
  {
    name: 'mouse hold right click and context menu',
    async run(ctx) {
      const { page } = ctx;
      await openGame(ctx);
      await start(page);
      const initial = await snapshot(page);

      await page.evaluate(() => {
        window.addEventListener('contextmenu', event => {
          window.contextMenuSuppressed = event.defaultPrevented;
        }, { once: true });
      });

      await page.mouse.move(750, 320);
      await page.mouse.down({ button: 'left' });
      await manual(page, false);
      await waitFor(page, 'mouse steering to the right', x =>
        window.__pulsenet.snapshot().pulse.x > x, initial.pulse.x);
      await page.mouse.up({ button: 'left' });

      await page.mouse.click(750, 320, { button: 'right' });
      await waitForDash(page, 'Right click');
      await waitFor(page, 'cancelled canvas context menu', () =>
        window.contextMenuSuppressed === true);
    },
  },
  {
    name: 'upgrade keyboard shortcuts and mouse selection',
    async run(ctx) {
      const { page } = ctx;
      await openGame(ctx);
      await start(page);

      for (let index = 0; index < 3; index++) {
        await page.evaluate(() => window.__pulsenet.start(2));
        await reachOffer(page);
        await chooseCard(page, index, 'keyboard');
      }

      await page.evaluate(() => window.__pulsenet.start(2));
      await reachOffer(page);
      await chooseCard(page, 1, 'mouse');
      assert.equal((await snapshot(page)).phase, 'playing');
    },
  },
];
