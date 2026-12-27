import type { CircuitDefinition } from '../../core/types.ts';

/**
 * Aurelia Bay — Original fictional technical twilight street/harbor circuit.
 * Tighter barriers, rapid direction changes, demanding traction zones, golden-hour light.
 */
export const AURELIA_BAY: CircuitDefinition = {
  id: 'aurelia',
  name: 'Aurelia Bay',
  country: 'Mediterranean Coast (Fictional)',
  description:
    'Technical coastal twilight circuit featuring tight barrier-lined chicanes, a dramatic uphill crest, and a sweeping harbor straight.',
  styleTag: 'TECHNICAL STREET',
  lapsDefault: 3,
  turnCount: 10,
  targetLapSec: 69,
  barrierHeight: 1.55,
  barrierThickness: 1.8,
  pitLaneStartT: 0.945,
  pitLaneEndT: 0.08,
  pitLaneSide: -1,
  controlPoints: [
    // Harbor front straight heading -Z (~2.8 km coastal technical circuit)
    { x: 0, y: 0, z: 180, halfWidth: 7.2, runoffLeft: 10.5, runoffRight: 5.0, drsZone: true },
    { x: 0, y: 0.5, z: -105, halfWidth: 7.2, runoffLeft: 10.5, runoffRight: 5.0, drsZone: true },
    { x: 0, y: 1.8, z: -330, halfWidth: 7.1, curbRight: true, runoffLeft: 6.5, runoffRight: 5.5 },
    // T1: Sharp right uphill toward bluff
    { x: 68, y: 5.5, z: -465, halfWidth: 7.0, curbLeft: true, curbRight: true, runoffLeft: 8.0, runoffRight: 5.0 },
    { x: 262, y: 9.8, z: -488, halfWidth: 6.9, curbLeft: true, curbRight: true, runoffLeft: 7.0, runoffRight: 5.0 },
    // T2–T3: Bluff switchback S
    { x: 420, y: 11.2, z: -390, halfWidth: 6.8, curbRight: true, runoffLeft: 7.0, runoffRight: 6.5 },
    { x: 562, y: 8.5, z: -435, halfWidth: 6.9, curbLeft: true, curbRight: true, runoffLeft: 7.5, runoffRight: 6.0 },
    { x: 698, y: 4.5, z: -322, halfWidth: 6.9, curbLeft: true, runoffLeft: 7.5, runoffRight: 5.5 },
    // Downhill coastal run
    { x: 675, y: 2.0, z: -90, halfWidth: 7.1, runoffLeft: 5.5, runoffRight: 6.0, drsZone: true },
    { x: 608, y: 0.8, z: 172, halfWidth: 7.1, curbRight: true, runoffLeft: 6.0, runoffRight: 7.0 },
    // T6: Bay hairpin
    { x: 525, y: 0.0, z: 352, halfWidth: 7.4, curbLeft: true, curbRight: true, runoffLeft: 9.0, runoffRight: 6.0 },
    { x: 352, y: 0.3, z: 390, halfWidth: 7.2, curbRight: true, runoffLeft: 7.5, runoffRight: 6.0 },
    // T7–T8: Marina chicane back onto straight
    { x: 195, y: 0.6, z: 308, halfWidth: 7.0, curbLeft: true, curbRight: true, runoffLeft: 6.5, runoffRight: 6.5 },
    { x: 60, y: 0.2, z: 352, halfWidth: 7.1, curbLeft: true, curbRight: true, runoffLeft: 7.0, runoffRight: 6.0 },
    { x: 6, y: 0.0, z: 278, halfWidth: 7.2, curbLeft: true, runoffLeft: 9.5, runoffRight: 5.0 }
  ],
  tracksideCameras: [
    { t: 0.03, side: 1, offset: 18, height: 7.5, label: 'Harbor Start' },
    { t: 0.18, side: -1, offset: 17, height: 8.5, label: 'Bluff Ascent' },
    { t: 0.36, side: 1, offset: 18, height: 10.0, label: 'Switchback' },
    { t: 0.56, side: 1, offset: 19, height: 7.0, label: 'Coastal Run' },
    { t: 0.72, side: -1, offset: 20, height: 7.5, label: 'Bay Hairpin' },
    { t: 0.87, side: 1, offset: 19, height: 8.0, label: 'Marina Chicane' }
  ],
  theme: {
    skyTop: '#162447',
    skyBottom: '#f29f6d',
    horizonFog: '#d99878',
    grassColor: '#3a5738',
    grassAccent: '#2f4930',
    asphaltTint: '#262930',
    barrierPrimary: '#eceef2',
    barrierSecondary: '#1668b2',
    ambientLight: 0.62,
    sunColor: '#ffd4a3',
    sunIntensity: 2.15,
    sunPosition: [-260, 120, 180]
  }
};
