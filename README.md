# APEX GP — Browser Formula Racing Simulator

APEX GP is a browser-only, backend-free Formula racing simulator built with **TypeScript**, **Three.js**, **Rapier 3D** (`@dimforge/rapier3d-compat`), **Web Audio API**, and **Vite**.

## Requirements
- Node.js 18+ (tested on Node `v26.15.0`)
- Modern desktop browser with WebGL and WebAssembly support

## Installation & Commands
```bash
npm install
npm run dev        # Start local Vite dev server (http://localhost:5173)
npm run typecheck  # TypeScript strict check
npm run build      # Typecheck + production static build to dist/
npm run preview    # Preview production dist/ bundle locally
npm test           # Run deterministic Vitest suite (M1, M2, M3, M5, M7)
```

## Controls (Default — Remappable in Settings)
| Action | Key |
| --- | --- |
| Accelerate | `W` / `Arrow Up` |
| Brake / Reverse (Auto) | `S` / `Arrow Down` |
| Steer Left | `A` / `Arrow Left` |
| Steer Right | `D` / `Arrow Right` |
| Handbrake | `Space` |
| Shift Up / Down | `E` / `Q` |
| Cycle Camera | `C` |
| Look Back | `B` |
| Reset Car to Track | `R` |
| Pause / Resume | `Escape` |

Optional Gamepad API input is supported with configurable deadzone and steering sensitivity.

## Implemented Features
- **Fixed-timestep rigid-body physics (`1/120 s`)** using Rapier 3D with Continuous Collision Detection (`ccdEnabled = true`) and transform interpolation.
- **Collision Laboratory (10 repeatable tests)** runnable via `npm test` and directly inside the browser from the main menu (`Collision Lab`).
- **Coherent vehicle dynamics**:
  - 4-corner spring-damper suspension with bump/rebound damping and anti-roll bars.
  - Pitch/roll weight transfer from physical forces applied below the center of mass.
  - Pure-slip Magic Formula tire curves, load sensitivity, low-speed slip regularization and a combined-slip friction-circle limit, with brake lockup without ABS and distinct surface grip.
  - Air-relative aerodynamic drag and front/rear downforce, optional world-frame wind input, ground-effect scaling and DRS flap/drag reduction.
  - 8-speed gearbox + neutral + reverse, rev limiter, automatic default + manual shifting (`E`/`Q`).
- **Two closed circuits** generated from periodic Catmull-Rom splines with zero barrier gaps and zero self-intersections:
  - **Silvermere GP** (4.42 km flowing high-speed GP circuit).
  - **Aurelia Bay** (2.79 km technical coastal twilight circuit).
- **Procedural Formula single-seater** with clearcoat paint, team number decals, articulated wishbones, rotating/steering wheels, glowing carbon brake discs, Titanium Halo, live steering wheel + shift LEDs, movable DRS flap, and pulsing rear safety light.
- **4 live cameras**: Chase, Cockpit, T-Cam, and Trackside/TV (with Look Back support).
- **Full session lifecycle without refresh**: Main menu, circuit selector, Time Trial / Practice / Race vs AI modes, 5-red-light start sequence synced to 3D gantry lamps, monotonic lap & 3-sector timing, track-limit warnings/+5s penalties, pit speed limiter, pause, restart, reset, and results screen.
- **Persistent Web Audio synthesizer**: RPM-mapped engine harmonics, throttle-shaped exhaust texture, ERS-linked motor whine, shift transient, tire scrub/gravel noise, wind rush, and collision impact thumps with mute & volume sliders.
- **Circuit-matched PBR lighting** with a procedural equirectangular environment, asphalt roughness/bump detail, ACES tone mapping and screen-space reflections.
- **2026-style hybrid energy simulation** with a 4 MJ state-of-charge window, speed-dependent ERS-K deployment limits, a per-lap recharge cap, 50 km/h standing-start gate, and rear-axle regenerative braking. Limits follow the published FIA Section C baseline where practical.
- **Ground-effect approximation** with clearance-dependent front and rear suction, floor choking and drag adjustment.
- **Telemetry CSV export** from the pause and results screens, sampled at 10 Hz with a rolling 30-minute buffer.
- **Physics-driven AI opponents** (up to 5 cars) sharing the exact same `VehiclePhysics` and Rapier collision world as the player.
- **Graphics, Controls & Audio settings** persisted in `localStorage`, plus personal best laps per circuit.

## Known Limitations
- Tire B/C/E shape coefficients are estimates without a fitted, authorized tire dataset. Combined slip applies a friction-circle limit to the pure-slip Magic Formula curves. Full combined-slip MF-Tyre equations and measured coefficients are outside this build. The two-node thermal and wear model is reduced order. Pit-stop compound changes are not implemented.
- Chassis visuals and circuits are procedurally generated (no external PBR texture packs or CAD models) to stay lightweight and browser-native.
- Audio synthesis is procedural via Web Audio API rather than multi-sample recorded engine banks.
- AI opponents prioritize predictable racing lines and safe overtaking; aggressive multi-car wheel-to-wheel strategy is intentionally conservative.
- Original fictional circuits and teams are used; real-world circuits are not claimed to be laser-scanned replicas.

## Simulation fidelity

The rigid chassis is integrated in six degrees of freedom at 120 Hz. Four wheel
contacts use spring-damper forces, pure-slip Magic Formula curves with a
combined-slip friction-circle limit, temperature-dependent grip and estimated
principal chassis inertia. Tire, suspension and aerodynamic coefficients remain
engineering estimates. Magic Formula coefficients are normally fitted to
measured tire data; no authorized F1 tire dataset is bundled here.

The aerodynamic map is reduced order. Drag and dynamic pressure use the velocity
of the car relative to the configured air velocity; the runtime defaults to calm
air. No wind/weather interface or yaw-sensitive force map is present. The flow laboratory uses a two-dimensional
lattice Boltzmann section, not a three-dimensional CFD model. Ray-marched
reflections use screen-space data and cannot reflect off-screen geometry. Hardware
ray-tracing cores are not used.

## 2026 Formula power unit

The ERS-K model follows the baseline speed-dependent deployment envelope, 4 MJ
state-of-charge window, 8.5 MJ per-lap recharge cap and 50 km/h standing-start
gate in the FIA 2026 Technical Regulations, Section C, Articles C5.2.7-C5.2.12.
The estimated combustion engine and aero setup are not homologated team data. The local one-second proximity check is a simplified stand-in for FIA detection points.

[Official FIA 2026 Technical Regulations](https://www.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_c_technical_-_iss_19_-_2026-06-25.pdf)

[Magic Formula tire parameter identification and force model (Sensors, 2018)](https://www.mdpi.com/1424-8220/18/3/896)

[NASA Glenn drag equation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/)

## Calibrating aerodynamic coefficients

For measured data at air density 1.225 kg/m3, create a CSV with header
speed_ms,drag_n,front_downforce_n,rear_downforce_n and at least three rows.
Run node scripts/fit-aero.mjs with measurements.csv and a quoted source/test
description. This fits coefficients into src/vehicle/measuredAero.ts for the
next build. Use measurements from matching ride height, wing and straight-mode
settings. Validate against independent measurements. No proprietary F1 data is
bundled.
