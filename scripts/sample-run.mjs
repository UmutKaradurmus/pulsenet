// Writes dist-verify/sample-run.json: the recorded run of a player who never moves. Hosts can use it to test their score API.
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true } });
try {
  const core = await server.ssrLoadModule('/src/core/index.ts');
  const seed = 20261222;
  const recorder = new core.Recorder();
  const w = core.createWorld(seed);
  while (w.phase === 'playing' || w.phase === 'levelup') {
    if (w.phase === 'levelup') { recorder.choose(0); core.chooseUpgrade(w, 0); }
    else core.stepWorld(w, recorder.frame({ moveX: 0, moveY: 0, dash: false, overload: false }));
    w.events.length = 0;
  }
  const data = Buffer.from(recorder.finish()).toString('base64');
  writeFileSync('dist-verify/sample-run.json', `${JSON.stringify({ rules: core.RULES_VERSION, mode: 'classic', day: null, seed, score: w.score, data })}\n`);
  console.log(`sample run: score ${w.score}, wave ${w.wave.index}, ${data.length} base64 characters`);
} finally { await server.close(); }
