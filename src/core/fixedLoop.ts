export interface FixedLoopOptions {
  fixedStepSec?: number;     // default 1/120 s (8.333 ms)
  maxFrameDtSec?: number;    // default 0.1 s (stall clamp)
  maxSubSteps?: number;      // default 12
}

export interface FixedLoopStats {
  fixedStepSec: number;
  lastSubSteps: number;
  lastPhysicsMs: number;
  avgPhysicsMs: number;
  alpha: number;
  droppedStallSec: number;
}

export class FixedTimestepLoop {
  readonly fixedStepSec: number;
  readonly maxFrameDtSec: number;
  readonly maxSubSteps: number;

  private accumulator = 0;
  private lastSubSteps = 0;
  private lastPhysicsMs = 0;
  private avgPhysicsMs = 0;
  private droppedStallSec = 0;

  constructor(options: FixedLoopOptions = {}) {
    this.fixedStepSec = options.fixedStepSec ?? 1 / 120;
    this.maxFrameDtSec = options.maxFrameDtSec ?? 0.1;
    this.maxSubSteps = options.maxSubSteps ?? 12;
  }

  reset(): void {
    this.accumulator = 0;
    this.lastSubSteps = 0;
    this.lastPhysicsMs = 0;
    this.droppedStallSec = 0;
  }

  advance(rawFrameDtSec: number, stepCallback: (dt: number) => void): number {
    const safeDt = Number.isFinite(rawFrameDtSec) && rawFrameDtSec > 0 ? rawFrameDtSec : 0;
    if (safeDt > this.maxFrameDtSec) {
      this.droppedStallSec += safeDt - this.maxFrameDtSec;
    }
    const clampedDt = Math.min(safeDt, this.maxFrameDtSec);
    this.accumulator += clampedDt;

    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    let steps = 0;
    while (this.accumulator >= this.fixedStepSec && steps < this.maxSubSteps) {
      stepCallback(this.fixedStepSec);
      this.accumulator -= this.fixedStepSec;
      steps++;
    }

    // Prevent runaway backlog if hardware cannot keep up
    if (steps >= this.maxSubSteps && this.accumulator > this.fixedStepSec) {
      this.droppedStallSec += this.accumulator - this.fixedStepSec;
      this.accumulator = 0;
    }

    const elapsed = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
    this.lastSubSteps = steps;
    this.lastPhysicsMs = elapsed;
    this.avgPhysicsMs = this.avgPhysicsMs * 0.9 + elapsed * 0.1;
    return this.getAlpha();
  }

  getAlpha(): number {
    return Math.min(1, Math.max(0, this.accumulator / this.fixedStepSec));
  }

  getStats(): FixedLoopStats {
    return {
      fixedStepSec: this.fixedStepSec,
      lastSubSteps: this.lastSubSteps,
      lastPhysicsMs: this.lastPhysicsMs,
      avgPhysicsMs: this.avgPhysicsMs,
      alpha: this.getAlpha(),
      droppedStallSec: this.droppedStallSec
    };
  }
}
