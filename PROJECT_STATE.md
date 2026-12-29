# Project State

## Current verified state

The standalone browser simulator builds successfully and passes its current automated suite: 6 Vitest files, 25 tests. The simulation uses a 120 Hz fixed physics step with Rapier rigid-body collision handling and a modular TypeScript vehicle model. Current measurements and test boundaries are recorded in [TEST_REPORT.md](TEST_REPORT.md).

These checks establish software behavior against the project's test thresholds. Vehicle parameters remain estimates, and handling has not been validated against a real Formula car or telemetry dataset.

## Implemented systems

- **Vehicle:** SI-unit car specification, rigid chassis, four spring/damper wheel contacts, transient axle load transfer, pure-slip Magic Formula tire curves with combined-slip friction-circle limit, load-sensitive grip, tire tread/carcass temperature and wear, drivetrain, differential, ABS and traction control.
- **Aero and energy:** air-relative drag with optional world-frame wind input, front/rear downforce, reduced-order ground-effect map, straight-mode drag reduction, ERS deployment/recovery, energy storage and a launch-speed gate.
- **Circuits and rules:** two fictional closed-loop tracks, analytical elevation/surface sampling, barriers, sectors, lap timing, track limits and penalties.
- **Race session:** physics-driven AI completing full laps on both circuits, camera modes, cockpit/HUD, procedural PBR environment and car/track visuals, and layered Web Audio synthesis.
- **Validation:** collision laboratory, vehicle dynamics, tire/hybrid systems, track/rule checks, full-lap AI integration and production build.

## Latest measured results

- `npm test`: **PASS**, 25/25 tests across 6 files in 26.01 s.
- `npm run build`: **PASS**, TypeScript check clean; Vite production bundle built in 2.85 s.
- Vehicle test run: 0–100 km/h in 3.24 s; 0–200 km/h in 5.90 s; 283.0 km/h peak during a 14 s run; 200–0 km/h in 2.86 s.
- AI laps: Silvermere GP 1:28.650; Aurelia Bay 1:04.317.
- Collision checks: all 10 scenarios passed, including tested impacts up to 345 km/h.

## Unverified and out of scope

- Live browser visual inspection, audio playback, input feel, camera framing and GPU performance were not verified because local-origin access was denied at the browser access gate.
- No full 3D CFD, hardware ray tracing, fitted MF-Tyre parameter set, measured tire/engine map, or calibration against real car telemetry is present.
- Runtime wind remains calm by default. There is no weather controller, yaw-sensitive aerodynamic map or measured aero coefficient set.
- Tire force shape uses the pure-slip Magic Formula equation, but its B/C/E coefficients are estimates. The friction-circle combination is not a full MF-Tyre combined-slip formulation.
- Weather, wet tire compounds, pit strategy and circuit-specific FIA DRS detection/activation data remain unimplemented or unvalidated.
- Fictional procedural circuits and vehicle visuals do not reproduce licensed F1 tracks, teams or CAD geometry.

## Next validation step

Open the existing app through a user-authorized browser origin and inspect visual quality, manual driving, audio, input devices and frame-time behavior. For engineering calibration, supply a documented reference car and tire/aero/powertrain data, then fit and report model errors against those measurements.
