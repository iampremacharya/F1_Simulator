import { readFileSync, writeFileSync } from 'node:fs';
const [file, source] = process.argv.slice(2);
if (!file || !source) throw new Error('Usage: node scripts/fit-aero.mjs data.csv "measurement source"');
const lines = readFileSync(file, 'utf8').trim().split(/\r?\n/);
if (lines.shift()?.trim() !== 'speed_ms,drag_n,front_downforce_n,rear_downforce_n') {
  throw new Error('Expected speed_ms,drag_n,front_downforce_n,rear_downforce_n');
}
let xx = 0;
const xy = [0, 0, 0];
let count = 0;
for (const line of lines) {
  const row = line.split(',').map(Number);
  if (row.length !== 4 || row.some(v => !Number.isFinite(v) || v < 0) || row[0] < 1) {
    throw new Error('Invalid measurement row: ' + line);
  }
  const pressure = 0.5 * 1.225 * row[0] ** 2;
  xx += pressure ** 2;
  for (let j = 0; j < 3; j++) xy[j] += pressure * row[j + 1];
  count++;
}
if (count < 3) throw new Error('At least three measurements required');
const [dragAreaCdA, frontDownforceClA, rearDownforceClA] = xy.map(v => v / xx);
const spec = { dragAreaCdA, frontDownforceClA, rearDownforceClA };
writeFileSync('src/vehicle/measuredAero.ts',
  "import type { CarSpec } from './carSpec.ts';\n" +
  '// Source: ' + source.replace(/[\r\n]/g, ' ') + '; samples: ' + count + '\n' +
  'export const measuredAero: Partial<CarSpec> | null = ' + JSON.stringify(spec, null, 2) + ';\n');
console.log('Wrote fitted coefficients. Validate against independent measurements before use.');
