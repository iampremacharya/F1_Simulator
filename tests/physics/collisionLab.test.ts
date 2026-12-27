import { describe, expect, it } from 'vitest';
import { runCollisionLaboratory } from '../../src/physics/collisionLab.ts';

describe('M1 — Mandatory Collision Laboratory (10 tests)', () => {
  it('passes all 10 barrier and car-to-car collision tests without tunnelling', async () => {
    const results = await runCollisionLaboratory();
    expect(results).toHaveLength(10);

    for (const r of results) {
      console.log(
        `[Lab #${r.id}] ${r.passed ? 'PASS' : 'FAIL'} | ${r.name} | v0=${r.initialSpeedKmh} km/h | ` +
          `clear=${r.minBarrierClearanceM}m | pen=${r.maxPenetrationM}m | maxY=${r.maxVerticalLaunchM}m | ${r.notes}`
      );
      expect(r.passed, `Test #${r.id} (${r.name}) failed: ${r.notes}`).toBe(true);
    }
  });
});
