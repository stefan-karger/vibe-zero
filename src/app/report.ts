import type { WebGLRenderer } from 'three';
import type { Stage } from '../game/stage';
import { fullRatio } from '../render/quality';

/** Zeile für ?info: was der Rechner leistet. Ein Foto davon sagt mehr als „ruckelt“ oder „unscharf“. Bekommt jede Bildzeit in ms. */
export function createReport(renderer: WebGLRenderer, stage: Stage): (ms: number) => void {
  const line = document.body.appendChild(document.createElement('output'));
  line.className = 'info';
  const { domElement: canvas } = renderer;
  const gl = renderer.getContext();
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  const chip = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  let frames = 0; let sum = 0; let worst = 0;
  return (ms) => {
    frames++; sum += ms; worst = Math.max(worst, ms);
    if (sum < 1000) return;
    const full = fullRatio(stage.width, stage.height, devicePixelRatio, stage.phone);
    line.textContent = `Screen ${Math.round(innerWidth * devicePixelRatio)} × ${Math.round(innerHeight * devicePixelRatio)}, scaling ${Math.round(devicePixelRatio * 100)}% | rendered ${canvas.width} × ${canvas.height} (${Math.round((canvas.width / (stage.width * full)) * 100)}%) | ${Math.round((1000 * frames) / sum)} fps, longest frame ${worst.toFixed(0)} ms | ${chip}`;
    frames = sum = worst = 0;
  };
}
