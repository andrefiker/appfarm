import type { Compatibility } from './server-capabilities';
import { ENGINE_NAME } from './offline-engine';

declare const __QK_SOURCE_COMMIT__: string;
declare const __QK_APP_VERSION__: string;

export function About({ compatibility }: { compatibility: Compatibility }) {
  const native = (window as unknown as {
    __QK_ANDROID?: { package: string; version: string; code: number; commit: string };
  }).__QK_ANDROID;
  const commit = typeof __QK_SOURCE_COMMIT__ === 'string' ? __QK_SOURCE_COMMIT__ : 'local-unverified';
  const exactSource = /^[a-f0-9]{40}$/.test(commit);
  const sourceUrl = exactSource
    ? `https://github.com/andrefiker/appfarm/tree/${commit}`
    : 'https://github.com/andrefiker/appfarm/tree/codex/quiet-knight-forest-20261121';
  const version = native?.version || (typeof __QK_APP_VERSION__ === 'string' ? __QK_APP_VERSION__ : 'development');

  return <section aria-label="About Quiet Knight">
    <h3>About / diagnostics</h3>
    <p>Quiet Knight Forest · {version}</p>
    <p>Package: {native?.package || 'Browser / package not available'}<br />
      Version: {native ? `${native.version} (${native.code})` : `${version} (browser)`}<br />
      Source: {commit}</p>
    <p>Engine: {ENGINE_NAME}; stockfish@18.0.8, GPLv3. Single thread, 16 MB hash.
      Emergency fallback: Quiet Knight Mini 1.0 (original source).</p>
    <p>Rules: chess.js 1.4.0 (BSD-2-Clause); local Chess960/studio: chessops 0.15.1
      (GPL-3.0-or-later). QR: qrcode-generator 2.0.4 (MIT).
      Tactics/opening teaching content and Classic SVGs: original Quiet Knight contributions.</p>
    <p>Network: {navigator.onLine ? 'device reports online' : 'offline'}. {compatibility.message}</p>
    <p>Accounts are optional. Local computer play and study use files stored on this device.
      Multiplayer, account recovery and online records need an internet connection.
      Account and online-game data are sent to the Quiet Knight service when you use those features.</p>
    <p>This build contains no advertising or analytics SDK. Guest invitation links grant access
      to a seat; keep them private. Exported diagnostics omit those links and credentials.</p>
    <a href="./licenses/GPL-3.0.txt">GPL license</a>{' · '}
    <a href={sourceUrl} target="_blank" rel="noreferrer">
      {exactSource ? 'Source for this build' : 'Application source (development)'}
    </a>{' · '}
    <a href="https://github.com/nmrugg/stockfish.js/tree/93c994592dcf3b4b21052ab925e9b534df9c0918" target="_blank" rel="noreferrer">
      Exact engine source
    </a>
  </section>;
}
