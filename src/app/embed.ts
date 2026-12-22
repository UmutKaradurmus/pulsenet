import type { EmbedInMessage, EmbedOutMessage } from '../contracts';

/** Returns the command, or null for anything that is not exactly part of the contract. */
export function parseEmbedMessage(data: unknown): EmbedInMessage | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const m = data as Record<string, unknown>;
  if (m.target !== 'pulsenet') return null;
  if (m.type === 'pause' || m.type === 'resume') return { target: 'pulsenet', type: m.type };
  if (m.type === 'host' && typeof m.leaderboard === 'boolean') return { target: 'pulsenet', type: 'host', leaderboard: m.leaderboard };
  if (m.type === 'mute' && typeof m.muted === 'boolean') return { target: 'pulsenet', type: 'mute', muted: m.muted };
  return null;
}

interface EmbedWindow {
  readonly parent: unknown;
  addEventListener(type: 'message', cb: (e: MessageEvent) => void, opts?: AddEventListenerOptions): void;
}

/**
 * Bridge to an embedding page. The origin is deliberately not checked: any page may embed the game, and the
 * commands can only pause, resume or mute it, or make it offer a "save score" button. Only the direct parent is listened to.
 */
export function createEmbed(win: EmbedWindow, onMessage: (m: EmbedInMessage) => void, signal: AbortSignal): (m: EmbedOutMessage) => void {
  if (win.parent === win) return () => {};
  const parent = win.parent as Pick<Window, 'postMessage'>;
  win.addEventListener('message', (e) => {
    if (e.source !== parent) return;
    const m = parseEmbedMessage(e.data);
    if (m) onMessage(m);
  }, { signal });
  // '*' is safe here: the payload is a score or a recorded run, never anything about the player.
  return (m) => parent.postMessage(m, '*');
}
