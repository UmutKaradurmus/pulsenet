/** Entry of the server-side verifier (npm run build:verify): replays recorded runs, no browser needed. */
export { dailyMutator, dailySeed, MAX_REPLAY_STEPS, replay, RULES_VERSION } from './core';
export type { ReplayResult } from './core';
