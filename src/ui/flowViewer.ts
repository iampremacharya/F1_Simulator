import { clamp } from '../core/math.ts';

export class FlowViewer {
  readonly element = document.createElement('div');
  private worker: Worker | null = null;
  private busy = false;
  private elapsed = 0;
  private canvas: HTMLCanvasElement;

  constructor() {
    this.element.className = 'flow-viewer hidden';
    this.element.innerHTML = '<div class="flow-title">Live flow laboratory</div><canvas width="96" height="40"></canvas><p>2D lattice Boltzmann · pressure field</p><small>Blue low pressure · red high pressure. Illustrative section.</small>';
    this.canvas = this.element.querySelector('canvas')!;
  }

  toggle(): void {
    if (this.worker) { this.close(); return; }
    this.worker = new Worker(new URL('../vehicle/flowWorker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<Uint8ClampedArray>) => {
      const ctx = this.canvas.getContext('2d')!;
      const image = ctx.createImageData(96, 40);
      image.data.set(event.data);
      ctx.putImageData(image, 0, 0);
      this.busy = false;
    };
    this.worker.onerror = () => this.close();
    this.element.classList.remove('hidden');
    this.elapsed = 1;
  }

  update(dt: number, speed: number): void {
    if (!this.worker) return;
    this.elapsed += clamp(dt, 0, 0.1);
    if (!this.busy && this.elapsed >= 0.1) {
      this.elapsed = 0;
      this.busy = true;
      this.worker.postMessage(speed);
    }
  }

  close(): void {
    this.worker?.terminate();
    this.worker = null;
    this.busy = false;
    this.element.classList.add('hidden');
  }
}
