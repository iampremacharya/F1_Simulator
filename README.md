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
  - Combined-slip tire force model with load sensitivity, friction-circle clamping, brake lockup without ABS, and distinct grip/rolling resistance on asphalt, curb, runoff, grass, gravel, and pit lane.
  - Speed-squared aerodynamic drag and front/rear downforce plus DRS zone flap/drag reduction.
  - 8-speed gearbox + neutral + reverse, rev limiter, automatic default + manual shifting (`E`/`Q`).
- **Two closed circuits** generated from periodic Catmull-Rom splines with zero barrier gaps and zero self-intersections:
  - **Silvermere GP** (4.42 km flowing high-speed GP circuit).
  - **Aurelia Bay** (2.79 km technical coastal twilight circuit).
- **Procedural Formula single-seater** with articulated wishbones, rotating/steering wheels, glowing carbon brake discs, Titanium Halo, live steering wheel + shift LEDs, movable DRS flap, and pulsing rear safety light.
- **4 live cameras**: Chase, Cockpit, T-Cam, and Trackside/TV (with Look Back support).
- **Full session lifecycle without refresh**: Main menu, circuit selector, Time Trial / Practice / Race vs AI modes, 5-red-light start sequence synced to 3D gantry lamps, monotonic lap & 3-sector timing, track-limit warnings/+5s penalties, pit speed limiter, pause, restart, reset, and results screen.
- **Persistent Web Audio synthesizer**: RPM-mapped multi-harmonic engine tone, shift cut transient, tire scrub/gravel noise, wind rush, and collision impact thumps with mute & volume sliders.
- **Physics-driven AI opponents** (up to 5 cars) sharing the exact same `VehiclePhysics` and Rapier collision world as the player.
- **Graphics, Controls & Audio settings** persisted in `localStorage`, plus personal best laps per circuit.

## Known Limitations
- Tires use a documented analytical brush/Pacejka-inspired combined-slip curve without thermal tire degradation or pit-stop compound changes.
- Chassis visuals and circuits are procedurally generated (no external PBR texture packs or CAD models) to stay lightweight and browser-native.
- Audio synthesis is procedural via Web Audio API rather than multi-sample recorded engine banks.
- AI opponents prioritize predictable racing lines and safe overtaking; aggressive multi-car wheel-to-wheel strategy is intentionally conservative.
- Original fictional circuits and teams are used; real-world circuits are not claimed to be laser-scanned replicas.
