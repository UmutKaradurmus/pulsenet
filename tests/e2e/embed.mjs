import assert from 'node:assert/strict';
import { loseRun, muteButton, screen, waitFor } from './helpers.mjs';

async function command(page, message, sibling = false) {
  const sender = sibling
    ? page.frames().find(frame => frame.name() === 'sibling')
    : page.mainFrame();
  assert.ok(sender, 'Missing embed message sender');

  // A second message from the same sender provides an ordered delivery barrier.
  await sender.evaluate(async payload => {
    const game = window.parent.document.getElementById('game-frame').contentWindow;
    await new Promise((resolveDelivery, reject) => {
      const marker = crypto.randomUUID();
      const timer = setTimeout(() => {
        game.removeEventListener('message', received);
        reject(new Error('Embed message delivery timed out'));
      }, 2500);
      function received(event) {
        if (event.data?.marker !== marker) return;
        clearTimeout(timer);
        game.removeEventListener('message', received);
        resolveDelivery();
      }
      game.addEventListener('message', received);
      game.postMessage(payload, location.origin);
      game.postMessage({ marker }, location.origin);
    });
  }, message);
}

async function muted(frame) {
  return frame.$eval(muteButton, button => button.getAttribute('aria-pressed'));
}

export default [
  {
    name: 'embed events parent commands and rejected messages',
    async run({ page, origin }) {
      await page.goto(`${origin}/e2e-host.html`, { waitUntil: 'load' });
      await waitFor(page, 'embedded ready event', () =>
        window.messages.some(message =>
          message?.source === 'pulsenet' && message.type === 'ready'));

      const game = page.frames().find(frame => frame.name() === 'game');
      assert.ok(game, 'Missing embedded game frame');
      await screen(game, 'menu');
      await game.evaluate(() => {
        window.__pulsenet.setManual(true);
        window.__pulsenet.start(2);
      });
      await screen(game, 'playing');

      const pause = { target: 'pulsenet', type: 'pause' };
      const resume = { target: 'pulsenet', type: 'resume' };
      const mute = { target: 'pulsenet', type: 'mute', muted: true };

      await command(page, pause, true);
      await screen(game, 'playing');
      await command(page, { ...pause, target: 'another-game' });
      await screen(game, 'playing');

      await command(page, pause);
      await screen(game, 'paused');
      await command(page, resume, true);
      await screen(game, 'paused');
      await command(page, resume);
      await screen(game, 'playing');

      assert.equal(await muted(game), 'false');
      await command(page, mute, true);
      assert.equal(await muted(game), 'false');
      await command(page, { ...mute, muted: 'true' });
      assert.equal(await muted(game), 'false');
      await command(page, { ...mute, target: 'another-game' });
      assert.equal(await muted(game), 'false');

      await command(page, mute);
      assert.equal(await muted(game), 'true');
      await command(page, { ...mute, muted: 0 });
      assert.equal(await muted(game), 'true');
      await command(page, { ...mute, muted: false });
      assert.equal(await muted(game), 'false');

      const result = await loseRun(game);
      await waitFor(page, 'embedded gameover event', () =>
        window.messages.some(message => message?.type === 'gameover'));

      const messages = await page.evaluate(() =>
        window.messages.filter(message => message?.source === 'pulsenet'));
      assert.deepEqual(messages, [
        { source: 'pulsenet', type: 'ready' },
        { source: 'pulsenet', type: 'gameover', ...result },
      ]);
    },
  },
];
