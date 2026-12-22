import { createGame } from './app/game';

const canvas = document.getElementById('game');
const root = document.getElementById('ui');

if (canvas instanceof HTMLCanvasElement && root) {
  const game = createGame(canvas, root);
  import.meta.hot?.dispose(() => game.destroy());
}
