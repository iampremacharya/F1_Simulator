# Validation Report

## Run summary

- **Automated tests:** 6 files passed, 25 tests passed (`npm test`, 26.01 s).
- **Production build:** passed (`npm run build`; TypeScript check and Vite build, 2.85 s; JS bundle 2,746.99 kB / 943.79 kB gzip including Rapier WASM).
- **Browser presentation QA:** not completed. Local-origin browser access was denied by the browser access gate, so no visual, interaction, audio or GPU performance result is claimed.
- **Scope:** these tests verify software behavior against project thresholds. They do not validate handling against a real Formula car or team telemetry.

## Vehicle dynamics (`tests/physics/vehicleDynamics.test.ts`)

| Check | Measured result |
| --- | --- |
| Full throttle, 14 s fixed-step run | 0–100 km/h: 3.24 s; 0–200 km/h: 5.90 s; peak in run: 283.0 km/h; highest gear: 7 |
| Aero at above 250 km/h | Downforce: 8,936 N; drag: 2,735 N |
| 200–0 km/h braking run | 2.86 s; peak front axle load: 7,541 N; minimum rear axle load: 3,590 N |
| Left cornering run | Outside right tire load: 7,781 N; inside left load: 2,960 N |
| Surface and lockup response | Grass lateral force <60% of asphalt; locked-wheel lateral force <50% of unlocked |
| 30 vs 144 FPS render cadence | End positions differ by 0.12 m in X and 0.16 m in Z; speeds differ by 0.1 km/h under the same 120 Hz physics step |

These figures are test-run measurements, not calibration targets derived from an actual F1 car. The 14 s peak speed is not terminal maximum speed.

## Hybrid and tire systems (`tests/physics/thermalSystems.test.ts`)

- Tire tread/carcass temperatures and wear changed under sustained slip work, with grip falling as the test tire heated and wore.
- Battery energy stayed within its 4 MJ state bounds during deployment and recovery.
- ERS regression check passed for the 50 km/h launch gate, 350 kW deployment ceiling and reverse-direction regeneration torque.
- Combined tire force remained inside the modeled friction limit; ground-effect map and differential direction checks passed.

The ERS baseline references the [FIA 2026 Technical Regulations, Section C](https://www.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_c_technical_-_iss_19_-_2026-06-25.pdf). Circuit-specific FIA deployment and detection data are not configured.

Three tire checks verify the B/C/E equation, force sign, post-peak falloff and load-sensitive friction. The pure-slip equation follows the [Magic Formula form and measurement-fitting process described in Sensors (2018)](https://www.mdpi.com/1424-8220/18/3/896). The project parameters remain estimates because no authorized F1 tire data is available in the workspace.

## Aerodynamics (`tests/physics/aerodynamics.test.ts` and vehicle integration)

- Drag force uses dynamic pressure from relative airflow and points opposite the airflow vector, including crosswind.
- Zero relative airspeed produces finite zero drag and downforce.
- DRS scales drag area and front/rear wing incidence as configured.
- `VehicleStepOptions.windVelocityWorldMs` produces higher drag with a headwind and lower drag with a tailwind.

The force equation follows the [NASA Glenn drag equation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/). There is no wind/weather session system or yaw-sensitive aero map yet.

## Visual and audio code changes

- Circuit sky colors now feed an equirectangular environment texture for PBR reflections; the car uses clearcoat paint and side number/name decals; asphalt has procedural roughness and bump detail.
- Audio adds throttle-shaped exhaust noise, ERS-linked motor whine and a shift transient to the existing RPM harmonics, tire scrub, wind and impact layers.
- These changes pass TypeScript and integration checks. Browser image quality, frame time and actual audio playback remain unverified because local-origin browser access was denied.

## Track geometry and lap rules (`tests/track/trackAndTiming.test.ts`)

| Circuit | Length | Samples | Seam | Minimum radius | Maximum slope | Barriers | Gaps / self-intersections |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Silvermere GP | 4,423.1 m | 885 | 4.97 m | 39.5 m | 2.9% | 936 | 0 m / 0 |
| Aurelia Bay | 2,788.8 m | 558 | 5.16 m | 37.1 m | 2.9% | 587 | 0 m / 0 |

Track surface classification, sector order, start/finish gating, lap invalidation after three track-limit violations, and the 5 s penalty passed.

## Collision laboratory (`tests/physics/collisionLab.test.ts`)

All 10 collision scenarios passed. Rapier CCD prevented wall tunneling at the tested speeds up to 345 km/h. The 20 FPS accumulator and the 2.4 s clamped stall case passed their collision checks. The recovery scenario reached 110 km/h after 3.6 s.

## AI full-lap integration (`tests/gameplay/aiFullLap.test.ts`)

| Circuit | Lap time | Peak speed | Maximum absolute elevation |
| --- | ---: | ---: | ---: |
| Silvermere GP | 1:28.650 | 268.2 km/h | 8.8 m |
| Aurelia Bay | 1:04.317 | 266.2 km/h | 11.2 m |

## Model limits and next validation

- Tire forces use a pure-slip Magic Formula shape with estimated B/C/E coefficients and a friction-circle combined-slip limit. Full MF-Tyre combined-slip equations and fitted coefficients are absent. Temperature and wear are reduced-order estimates.
- Suspension uses four raycast contacts and spring/damper forces. The aero and ground-effect maps are reduced-order estimates, not CFD-derived force maps.
- The flow laboratory's lattice Boltzmann visualization is a 2D section and does not generate the vehicle's aerodynamic forces. The renderer does not use hardware ray tracing.
- Engine, gearing, inertia, tire and aero parameters are estimated and are not based on licensed team data or a calibrated reference car.
- Weather, wet compounds, pit-stop strategy, and circuit-specific FIA DRS detection/activation points are not represented as a validated race model.
- The circuits and car presentation are procedural and fictional. Live browser visual inspection and measured GPU performance remain outstanding.
