import type { VehicleTelemetry } from './types.ts';

export class TelemetryRecorder {
  private samples: string[] = [];
  private cursor = 0;
  private nextSampleSec = 0;
  private readonly capacity = 18000;

  reset(): void {
    this.samples = [];
    this.cursor = 0;
    this.nextSampleSec = 0;
  }

  isDue(timeSec: number): boolean { return timeSec + 1e-8 >= this.nextSampleSec; }

  record(timeSec: number, t: VehicleTelemetry): void {
    if (timeSec + 1e-8 < this.nextSampleSec) return;
    this.nextSampleSec = timeSec + 0.1;
    const row = [
      timeSec, t.trackProgress, t.speedKmh, t.gear, t.rpm, t.throttle, t.brake,
      t.steerAngle, t.longitudinalG, t.lateralG, t.downforceN, t.dragN,
      t.hybridEnergyJ, t.hybridDeployW, t.hybridRecoveryW,
      ...t.wheels.flatMap(w => [w.normalLoad, w.slipRatio, w.slipAngle, w.treadTempC, w.tireWear])
    ].map(n => n.toFixed(4)).join(',');
    if (this.samples.length < this.capacity) this.samples.push(row);
    else {
      this.samples[this.cursor] = row;
      this.cursor = (this.cursor + 1) % this.capacity;
    }
  }

  toCsv(): string {
    const fields = ['time_s', 'progress', 'speed_kmh', 'gear', 'rpm', 'throttle', 'brake',
      'steer_rad', 'long_g', 'lat_g', 'downforce_n', 'drag_n', 'energy_j', 'deploy_w', 'regen_w',
      ...['fl', 'fr', 'rl', 'rr'].flatMap(id =>
        ['load_n', 'slip_ratio', 'slip_rad', 'tread_c', 'wear'].map(field => id + '_' + field))];
    return [fields.join(','), ...this.samples.slice(this.cursor), ...this.samples.slice(0, this.cursor)].join('\n');
  }

  download(circuit: string): void {
    const url = URL.createObjectURL(new Blob([this.toCsv()], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'apex-' + circuit + '-telemetry.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
