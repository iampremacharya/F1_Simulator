import './ui/styles.css';
import { GameApp } from './app/gameApp.ts';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const uiRoot = document.getElementById('ui-root');

function showFatalError(err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  const box = document.createElement('div');
  box.className = 'fatal-error';
  box.innerHTML = `
    <h2>APEX GP failed to initialize</h2>
    <p style="max-width:540px;color:#cbd5e1">${msg}</p>
    <p style="margin-top:0.8rem;font-size:0.8rem;color:#94a3b8">
      Ensure WebGL and WebAssembly are enabled in a modern desktop browser.
    </p>
  `;
  document.body.appendChild(box);
}

if (!canvas || !uiRoot) {
  showFatalError('Missing #game-canvas or #ui-root container elements.');
} else {
  const app = new GameApp(canvas, uiRoot);
  app.init().catch(showFatalError);
}
