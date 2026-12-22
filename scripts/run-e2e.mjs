import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build, preview } from 'vite';
import { launch } from './browser.mjs';
import boot from '../tests/e2e/boot.mjs';
import controls from '../tests/e2e/controls.mjs';
import mobile from '../tests/e2e/mobile.mjs';
import lifecycle from '../tests/e2e/lifecycle.mjs';
import embed from '../tests/e2e/embed.mjs';
import visual from '../tests/e2e/visual.mjs';
import leaderboard from '../tests/e2e/leaderboard.mjs';
import audio from '../tests/e2e/audio.mjs';
import { deadline, PATIENCE, SLOW } from '../tests/e2e/helpers.mjs';

// Longest first, so that the workers finish together.
const suites = [visual, lifecycle, leaderboard, mobile, controls, embed, boot, audio];
const artifacts = resolve('test-artifacts');

const host = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>PULSENET embed test</title>
  <link rel="icon" href="data:,">
  <style>body{margin:0}iframe{display:block;border:0}</style>
</head>
<body>
  <script>
    window.messages = [];
    window.addEventListener('message', event => {
      const game = document.getElementById('game-frame');
      if (game && event.source === game.contentWindow &&
          event.origin === location.origin) {
        window.messages.push(event.data);
      }
    });
  </script>
  <iframe id="game-frame" name="game" width="800" height="600"
    src="/?test=1&amp;seed=2&amp;lang=en${SLOW ? '&amp;quality=0' : ''}"></iframe>
  <iframe name="sibling" width="1" height="1" src="/e2e-sibling.html"></iframe>
</body>
</html>`;

const fixturePlugin = {
  name: 'pulsenet-e2e-fixtures',
  configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url !== '/e2e-host.html' && req.url !== '/e2e-sibling.html') {
        next();
        return;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(req.url === '/e2e-host.html'
        ? host
        : '<!doctype html><title>Sibling</title>');
    });
  },
};

async function bundleDriver() {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      write: false,
      minify: false,
      lib: {
        entry: resolve('tests/e2e/driver.mjs'),
        formats: ['iife'],
        name: 'PulseDriver',
      },
    },
  });
  const chunks = [result].flat().flatMap(output => output.output)
    .filter(item => item.type === 'chunk');
  if (chunks.length !== 1) {
    throw new Error(`Expected one browser bot bundle, received ${chunks.length}`);
  }
  return chunks[0].code;
}

async function runCase(browser, origin, driver, test) {
  const context = await browser.createBrowserContext();
  const errors = [];
  let page;
  try {
    page = await context.newPage();
    page.setDefaultTimeout(5000 * PATIENCE);
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(8000);
    await page.setViewport({ width: 960, height: 640, deviceScaleFactor: 1 });

    page.on('pageerror', error => errors.push(`Page error: ${error.message}`));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(`Console error: ${message.text()}`);
    });
    page.on('requestfailed', request => {
      errors.push(`Request failed: ${request.url()} (${request.failure()?.errorText})`);
    });
    page.on('response', response => {
      if (response.status() >= 400) {
        errors.push(`HTTP ${response.status()}: ${response.url()}`);
      }
    });

    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      const allowed = url.protocol === 'data:' || url.protocol === 'blob:' ||
        (url.protocol === 'http:' && url.origin === origin);
      if (!allowed) errors.push(`Blocked non-local request: ${url.href}`);
      const action = allowed ? request.continue() : request.abort('blockedbyclient');
      action.catch(error => errors.push(`Interception failed: ${error.message}`));
    });

    await deadline(
      test.run({ page, origin, artifacts, driver }),
      test.timeout ?? 15000,
      test.name,
    );

    await page.evaluate(() => Promise.resolve());
    if (errors.length) throw new Error(errors.join('\n'));
  } catch (error) {
    const filename = test.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    if (page && !page.isClosed()) {
      try {
        await deadline(
          page.screenshot({ path: resolve(artifacts, `failure-${filename}.png`) }),
          3000,
          `Failure screenshot for ${test.name}`,
        );
      } catch (captureError) {
        console.error(`Screenshot failed: ${captureError.message}`);
      }
    }
    if (errors.length && error.message !== errors.join('\n')) {
      console.error(errors.join('\n'));
    }
    throw error;
  } finally {
    await context.close();
  }
}

const WORKERS = SLOW ? 2 : 3;

async function main() {
  if (process.argv.includes('--build') || !existsSync('dist/index.html')) {
    await build();
  }

  await mkdir(artifacts, { recursive: true });
  const driver = await bundleDriver();
  let server;
  let failures = 0;
  const tests = suites.flat();
  const started = performance.now();

  try {
    server = await preview({
      logLevel: 'error',
      plugins: [fixturePlugin],
      preview: { host: '127.0.0.1', port: 0, strictPort: true, open: false },
    });
    const address = server.httpServer.address();
    if (!address || typeof address === 'string') {
      throw new Error('Vite preview did not expose a local TCP port');
    }
    const origin = `http://127.0.0.1:${address.port}`;

    // One browser per worker: focus and visibility are browser-wide, so tests must not share one.
    const queue = suites.slice();
    const worker = async () => {
      const browser = await launch();
      try {
        for (let suite = queue.shift(); suite; suite = queue.shift()) {
          for (const test of suite) {
            const start = performance.now();
            try {
              await runCase(browser, origin, driver, test);
              console.log(`PASS ${test.name} (${Math.round(performance.now() - start)} ms)`);
            } catch (error) {
              failures++;
              console.error(`FAIL ${test.name}\n${error.stack ?? error}`);
            }
          }
        }
      } finally {
        await browser.close();
      }
    };
    await Promise.all(Array.from({ length: WORKERS }, worker));

    const elapsed = ((performance.now() - started) / 1000).toFixed(1);
    console.log(`${tests.length - failures}/${tests.length} passed in ${elapsed}s`);
    if (failures) process.exitCode = 1;
  } finally {
    await server?.close();
  }
}

main().catch(error => {
  console.error(error.stack ?? error);
  process.exitCode = 1;
});
