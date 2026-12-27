import type { CircuitDefinition } from '../../core/types.ts';

/**
 * Silvermere GP — Original fictional high-speed European Grand Prix circuit.
 * Flowing elevation changes, sweeping S-curves, two DRS straights, wide runoff,
 * pit lane on the right side of the main straight, ~4.2–4.5 km clockwise loop.
 * Coordinate convention: car drives along -Z on the main straight.
 */
export const SILVERMERE_GP: CircuitDefinition = {
  id: 'silvermere',
  name: 'Silvermere GP',
  country: 'United Kingdom (Fictional)',
  description:
    'High-speed flowing Grand Prix circuit with sweeping elevation, technical esses, heavy-braking hairpin, and two full-throttle DRS straights.',
  styleTag: 'HIGH SPEED GP',
  lapsDefault: 3,
  turnCount: 12,
  targetLapSec: 84,
  barrierHeight: 1.55,
  barrierThickness: 1.8,
  pitLaneStartT: 0.935,
  pitLaneEndT: 0.08,
  pitLaneSide: 1,
  controlPoints: [
    // Start/finish straight heading -Z (North) — ~4.35 km Grand Prix loop
    { x: 0, y: 0, z: 215, halfWidth: 8.2, runoffLeft: 10, runoffRight: 12, drsZone: true },
    { x: 0, y: 0.6, z: -60, halfWidth: 8.2, runoffLeft: 10, runoffRight: 12, drsZone: true },
    { x: 0, y: 2.2, z: -375, halfWidth: 8.0, curbRight: true, runoffLeft: 11, runoffRight: 13, drsZone: true },
    // T1: Fast sweeping right-hander rising gently
    { x: 36, y: 4.5, z: -545, halfWidth: 7.8, curbLeft: true, curbRight: true, runoffLeft: 14, runoffRight: 11, surfaceOuter: 'gravel' },
    { x: 165, y: 6.5, z: -640, halfWidth: 7.6, curbLeft: true, runoffLeft: 15, runoffRight: 11, surfaceOuter: 'gravel' },
    // T2–T3: High-speed right-to-left crest
    { x: 375, y: 8.8, z: -660, halfWidth: 7.5, curbRight: true, runoffLeft: 12, runoffRight: 12 },
    { x: 560, y: 6.8, z: -590, halfWidth: 7.5, curbLeft: true, curbRight: true, runoffLeft: 13, runoffRight: 11 },
    // T4: Flowing left dip into northern bowl
    { x: 675, y: 2.8, z: -690, halfWidth: 7.5, curbLeft: true, curbRight: true, runoffLeft: 12, runoffRight: 14, surfaceOuter: 'gravel' },
    { x: 865, y: 0.8, z: -735, halfWidth: 7.6, curbRight: true, runoffLeft: 14, runoffRight: 12 },
    // T5: Heavy braking right hairpin
    { x: 1075, y: 0.0, z: -650, halfWidth: 8.0, curbLeft: true, curbRight: true, runoffLeft: 16, runoffRight: 12, surfaceOuter: 'gravel' },
    { x: 1130, y: 0.5, z: -490, halfWidth: 7.8, curbLeft: true, runoffLeft: 15, runoffRight: 11, surfaceOuter: 'gravel' },
    // Long back straight heading South-East / South (DRS Zone 2)
    { x: 1010, y: 2.0, z: -305, halfWidth: 7.6, curbRight: true, runoffLeft: 11, runoffRight: 11 },
    { x: 950, y: 3.4, z: -45, halfWidth: 7.5, runoffLeft: 11, runoffRight: 11, drsZone: true },
    { x: 935, y: 2.8, z: 240, halfWidth: 7.5, runoffLeft: 11, runoffRight: 11, drsZone: true },
    // T6–T7: Technical braking chicane
    { x: 885, y: 1.0, z: 430, halfWidth: 7.4, curbLeft: true, curbRight: true, runoffLeft: 15, runoffRight: 13, surfaceOuter: 'gravel' },
    { x: 755, y: 0.0, z: 525, halfWidth: 7.4, curbLeft: true, curbRight: true, runoffLeft: 13, runoffRight: 15 },
    { x: 610, y: 1.6, z: 465, halfWidth: 7.5, curbLeft: true, runoffLeft: 12, runoffRight: 12 },
    // T8: Flowing stadium sweeper heading West
    { x: 495, y: 4.0, z: 605, halfWidth: 7.8, curbLeft: true, curbRight: true, runoffLeft: 14, runoffRight: 14, surfaceOuter: 'gravel' },
    { x: 290, y: 2.6, z: 675, halfWidth: 7.8, curbRight: true, runoffLeft: 14, runoffRight: 12 },
    // T9–T10: Final corner complex back onto main straight
    { x: 86, y: 0.8, z: 605, halfWidth: 7.9, curbLeft: true, curbRight: true, runoffLeft: 14, runoffRight: 13, surfaceOuter: 'gravel' },
    { x: 12, y: 0.0, z: 425, halfWidth: 8.2, curbLeft: true, runoffLeft: 11, runoffRight: 12 }
  ],
  tracksideCameras: [
    { t: 0.02, side: 1, offset: 22, height: 8.5, label: 'Main Grandstand' },
    { t: 0.14, side: -1, offset: 24, height: 9.0, label: 'Turn 1 Crest' },
    { t: 0.30, side: 1, offset: 22, height: 10.5, label: 'North Bowl' },
    { t: 0.45, side: -1, offset: 26, height: 7.5, label: 'Hairpin Apex' },
    { t: 0.62, side: 1, offset: 24, height: 11.0, label: 'Back Straight' },
    { t: 0.77, side: -1, offset: 24, height: 8.0, label: 'Chicane Exit' },
    { t: 0.90, side: 1, offset: 24, height: 9.5, label: 'Final Sweeper' }
  ],
  theme: {
    skyTop: '#1c4d8c',
    skyBottom: '#b8d7f0',
    horizonFog: '#c5dcef',
    grassColor: '#3f6a34',
    grassAccent: '#34582b',
    asphaltTint: '#2b2f35',
    barrierPrimary: '#d9dde3',
    barrierSecondary: '#c82333',
    ambientLight: 0.72,
    sunColor: '#fff5e4',
    sunIntensity: 2.35,
    sunPosition: [180, 260, 140]
  }
};
