import assert from 'node:assert/strict';
import { loseRun, openGame, pause, screen, waitFor } from './helpers.mjs';

const submitButton = '.pn-btn-submit';

/** Opens the embedding page of the runner and returns the game frame. */
async function openHost({ page, origin }, leaderboard) {
  await page.goto(`${origin}/e2e-host.html`, { waitUntil: 'load' });
  const frame = page.frames().find((f) => f.name() === 'game');
  assert.ok(frame, 'Missing embedded game frame');
  await screen(frame, 'menu');
  if (leaderboard) {
    await page.evaluate(() => document.getElementById('game-frame').contentWindow
      .postMessage({ target: 'pulsenet', type: 'host', leaderboard: true }, location.origin));
  }
  return frame;
}

export default [
  {
    name: 'daily challenge starts with the rule of the day',
    async run(ctx) {
      const { page } = ctx;
      await openGame(ctx);
      const rule = await page.$eval('.pn-daily-rule', (e) => e.textContent);
      assert.ok(rule.length > 5, 'No rule shown');
      await page.click('.pn-btn-daily');
      await screen(page, 'playing');
      const identity = () => page.evaluate(() => {
        const w = window.__pulsenet.snapshot();
        return [w.seed, w.mutator];
      });
      const first = await identity();
      assert.ok(first[1], 'The daily run has no rule');
      await page.evaluate(() => window.__pulsenet.startDaily());
      assert.deepEqual(await identity(), first, 'Two daily runs differ');
    },
  },
  {
    name: 'a finished run can be handed to the host and replays to the same score',
    async run(ctx) {
      const { page } = ctx;
      const frame = await openHost(ctx, true);
      await frame.evaluate(() => {
        const hook = window.__pulsenet;
        hook.setManual(true);
        hook.start(77);
        hook.step(200, { moveX: 0.7, moveY: -0.4, dash: true });
      });
      const lost = await loseRun(frame);
      await pause(550);
      await frame.waitForSelector(submitButton, { visible: true, timeout: 5000 });
      await frame.click(submitButton);
      await waitFor(page, 'submit message', () => window.messages.some((m) => m.type === 'submit'));
      const run = await page.evaluate(() => window.messages.find((m) => m.type === 'submit'));
      assert.equal(run.score, lost.score);
      assert.equal(run.seed, 77);
      assert.equal(run.mode, 'classic');
      assert.equal(run.day, null);
      const { replay, RULES_VERSION } = await import('../../dist-verify/pulsenet-verify.js');
      assert.equal(run.rules, RULES_VERSION);
      assert.equal(replay(run.seed, null, Buffer.from(run.data, 'base64'), 1e6)?.score, lost.score);
    },
  },
  {
    name: 'no save button without a leaderboard or after using god mode',
    async run(ctx) {
      const hidden = (frame) => frame.$eval(submitButton, (b) => b.hidden);
      const alone = await openHost(ctx, false);
      await alone.evaluate(() => { window.__pulsenet.setManual(true); window.__pulsenet.start(5); });
      await loseRun(alone);
      assert.equal(await hidden(alone), true);

      const cheated = await openHost(ctx, true);
      await cheated.evaluate(() => {
        const hook = window.__pulsenet;
        hook.setManual(true);
        hook.start(5);
        hook.setGod(true);
        hook.step(60);
      });
      await loseRun(cheated);
      assert.equal(await hidden(cheated), true);
    },
  },
];
