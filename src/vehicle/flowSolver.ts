export class FlowSolver {
  readonly width = 96;
  readonly height = 40;
  private readonly count = this.width * this.height;
  private readonly cx = [0, 1, 0, -1, 0, 1, -1, -1, 1];
  private readonly cy = [0, 0, 1, 0, -1, 1, 1, -1, -1];
  private readonly opposite = [0, 3, 4, 1, 2, 7, 8, 5, 6];
  private readonly weights = [4/9, 1/9, 1/9, 1/9, 1/9, 1/36, 1/36, 1/36, 1/36];
  private a = new Float64Array(this.count * 9);
  private b = new Float64Array(this.count * 9);
  private readonly solid = new Uint8Array(this.count);
  private readonly density = new Float64Array(this.count);

  constructor() {
    for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) {
      const i = y * this.width + x;
      const dx = (x - 43) / 15, dy = (y - 25) / 3.4;
      this.solid[i] = Number(dx * dx + dy * dy < 1 || y === 35);
      for (let q = 0; q < 9; q++) this.a[i * 9 + q] = this.weights[q];
    }
  }

  // D2Q9 lattice Boltzmann, BGK collision and bounce-back boundaries.
  // Lattice units are deliberately low Mach for numerical stability.
  step(speedMs: number, iterations = 6): void {
    const inlet = Math.min(0.085, Math.max(0.005, Math.abs(speedMs) / 1000));
    const w = this.width, h = this.height;
    for (let iter = 0; iter < iterations; iter++) {
      this.b.fill(0);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, off = i * 9;
        if (this.solid[i]) continue;
        let rho = 0, ux = 0, uy = 0;
        for (let q = 0; q < 9; q++) {
          const f = this.a[off + q];
          rho += f; ux += f * this.cx[q]; uy += f * this.cy[q];
        }
        if (rho < 1e-8) rho = 1;
        ux /= rho; uy /= rho;
        if (x === 0) { ux = inlet; uy = 0; rho = 1; }
        const u2 = ux * ux + uy * uy;
        for (let q = 0; q < 9; q++) {
          const cu = this.cx[q] * ux + this.cy[q] * uy;
          const eq = this.weights[q] * rho * (1 + 3 * cu + 4.5 * cu * cu - 1.5 * u2);
          const f = this.a[off + q] + (eq - this.a[off + q]) / 0.8;
          const nx = x + this.cx[q], ny = y + this.cy[q];
          if (nx < 0 || nx >= w || ny < 0 || ny >= h || this.solid[ny * w + nx]) {
            this.b[off + this.opposite[q]] += f;
          } else this.b[(ny * w + nx) * 9 + q] += f;
        }
      }
      const temp = this.a; this.a = this.b; this.b = temp;
    }
  }

  pressurePixels(): Uint8ClampedArray {
    const pixels = new Uint8ClampedArray(this.count * 4);
    for (let i = 0; i < this.count; i++) {
      let rho = 0;
      for (let q = 0; q < 9; q++) rho += this.a[i * 9 + q];
      this.density[i] = rho;
      const p = Math.max(-1, Math.min(1, (rho - 1) * 45));
      const o = i * 4;
      pixels[o] = this.solid[i] ? 35 : 35 + 190 * Math.max(0, p);
      pixels[o + 1] = this.solid[i] ? 42 : 105 + 100 * (1 - Math.abs(p));
      pixels[o + 2] = this.solid[i] ? 52 : 190 + 60 * Math.max(0, -p);
      pixels[o + 3] = 255;
    }
    return pixels;
  }
}
