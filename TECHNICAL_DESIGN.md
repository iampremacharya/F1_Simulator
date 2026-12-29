# TECHNICAL_DESIGN.md

## 1. Architecture Overview
APEX GP is structured as a modular, browser-only TypeScript application with strict separation between rendering, physics, vehicle dynamics, track geometry, gameplay rules, AI, audio, input, and UI:

- `src/core/`: shared types, math helpers, fixed-timestep accumulator (`FixedTimestepLoop`), and `localStorage` persistence.
- `src/physics/`: Rapier 3D wrapper (`PhysicsWorld`), collision layer bitmasks (`collisionGroups.ts`), and the 10-case `collisionLab.ts`.
- `src/vehicle/`: SI-unit car spec (`carSpec.ts`), tire force model (`tireModel.ts`), powertrain & gearbox (`powertrain.ts`), 4-wheel suspension/chassis simulation (`vehiclePhysics.ts`), and procedural 3D car mesh (`carMesh.ts`).
- `src/track/`: surface properties, spline track builder (`trackBuilder.ts`), Three.js procedural track visuals (`trackMesh.ts`), and circuit definitions (`circuits/silvermere.ts`, `circuits/aureliaBay.ts`).
- `src/cameras/`: Chase, Cockpit, T-Cam, and Trackside TV camera manager.
- `src/input/`: Keyboard (preventDefault, blur-safe, remappable) and Gamepad input manager.
- `src/gameplay/`: Monotonic `LapTimer`, `RaceRules`, and `SessionManager` state machine.
- `src/ai/`: Physics-driven `AiDriver` controller.
- `src/audio/`: Persistent Web Audio API synthesizer (`AudioEngine`).
- `src/ui/`: Racing HUD, menus, settings, results, live Collision Lab modal, and stylesheet.
- `src/app/gameApp.ts`: Lifecycle orchestrator, renderer, lighting, disposal, and WebGL context-loss handling.

## 2. Coordinate System & Units
- **World axes**: Right-handed Y-up (`+X` right, `+Y` up, `+Z` toward viewer).
- **Vehicle local axes**: Forward `-Z`, Right `+X`, Up `+Y`. Positive steering angle turns LEFT (positive yaw around `+Y`).
- **Internal SI units**: metres (`m`), seconds (`s`), kilograms (`kg`), newtons (`N`), radians (`rad`), `m/s`. HUD displays `km/h` and `RPM`.

## 3. Simulation Timing
- Fixed physics step: `1/120 s` (`8.333 ms`).
- Outer `requestAnimationFrame` dt is clamped to `0.1 s` to prevent tab-stall physics backlogs.
- Maximum catch-up substeps per rendered frame: `12`.
- Visual vehicle transforms interpolate (`lerp`/`slerp`) between previous and current physics poses using accumulator alpha.
- Wheel angular velocity (`omega`) uses 4 internal mini-substeps per physics tick (`1/480 s`) to eliminate low-inertia braking/traction ringing.

## 4. Vehicle Dynamics Model (Documented Estimates / Tuned Values)
Values are engineering estimates inspired by modern ground-effect single-seaters, tuned for playable browser realism (not official licensed Formula One telemetry):

| Parameter | Value | Category |
| --- | --- | --- |
| Total mass | `798 kg` | Estimated |
| CG height | `0.30 m` | Estimated |
| Principal inertias `(Ixx, Iyy, Izz)` | `(1380, 1620, 390) kg·m²` | Estimated / tuned |
| Wheelbase | `3.60 m` (front `-1.94`, rear `+1.66`) | Estimated |
| Front / Rear track | `1.62 m` / `1.60 m` | Estimated |
| Wheel radius | `0.36 m` | Estimated |
| Spring rates (F / R) | `68 kN/m` / `76 kN/m` | Tuned |
| Anti-roll bars (F / R) | `26 kN/m` / `22 kN/m` | Tuned |
| Tire peak `mu` (F / R) | `1.66` / `1.80` | Tuned |
| Aero drag `CdA` | `0.90 m²` (`-20%` DRS) | Estimated / tuned |
| Aero downforce `ClA` (F / R) | `1.36` / `1.74 m²` | Estimated / tuned |
| Combustion engine peak torque | `370 Nm` (max `12,600 RPM`) | Estimated |
| Final drive / 8 gears | `4.86`, ratios `3.10` .. `1.00` | Tuned |

- **Tire model**: Pure-slip Magic Formula shape with `B/C/E` of `(15.12, 1.42, 0.12)` longitudinal, `(13.104, 1.42, 0.12)` front lateral and `(14.112, 1.42, 0.12)` rear lateral. `D` is the load-sensitive `mu * Fz`. Combined slip is limited by a friction circle. Low-speed regularization, lockup lateral-force reduction and surface grip scaling are applied. These shape coefficients are estimates, not fits to an authorized measured tire dataset.
- **Powertrain & Assists**: Rear-wheel drive with subtle LSD coupling. Auto shift default; manual shift via `E`/`Q`. Proportional TC targets peak slip (~`0.11`); ABS modulates wheel slip beyond `-0.17`.
- **Aerodynamics**: Dynamic pressure uses air-relative velocity, `q = 0.5 * rho * |v_car - v_air|²`. Drag acts opposite that world-space vector; front/rear downforce acts along chassis `-up` at the axle stations. Wind is an optional world-frame input and currently defaults to calm air. CdA and ClA remain estimated.

## 5. Collision Configuration
- **Engine**: Rapier 3D (`@dimforge/rapier3d-compat` v0.14.0, base64 WASM).
- **CCD**: `ccdEnabled = true` on all vehicle rigid bodies; `maxCcdSubsteps = 8`, `numSolverIterations = 12`.
- **Collision groups**: `LAYER_GROUND`, `LAYER_BARRIER`, `LAYER_PLAYER`, `LAYER_AI`, `LAYER_PROP`.
- **Track barriers**: Generated directly from outer spline normals as overlapping oriented cuboids (`thickness = 1.8 m`, `height = 1.55 m`, extra longitudinal overlap `±0.85 m` per segment) — guaranteeing `0 m` inter-segment gaps around the entire closed loop. Visual barrier instanced meshes read directly from the exact same `BarrierSpec` array.

## 6. Track Representation & Coordinate Projection
- Closed periodic centripetal Catmull-Rom spline (`alpha = 0.45`) uniformly resampled every `~5 m`.
- Spatial hash grid (`40 m` cells) projects any `(x, z, y)` position into arc-length `t`, `s`, lateral offset, surface classification, pit-lane state, and off-track flag.
- Analytical `GroundSampler` provides smooth elevation/normal/surface queries to wheel raycasts (zero trimesh triangle-edge snagging at high speed), while Rapier holds the physical trimesh ground and all barrier box colliders.

## 7. Data Flow
`InputManager / AiDriver` → `VehiclePhysics.step()` (aero, suspension, ARB, powertrain, tires, wheel substeps) → `PhysicsWorld.step()` (Rapier CCD + collisions + impact events) → `RaceRules` & `LapTimer` → interpolated transforms to `FormulaCarMesh`, `CameraManager`, `AudioEngine`, and `RacingHud`.

## 8. Visual and Audio Pipeline

- **Lighting and materials**: Three.js uses sRGB output, ACES filmic tone mapping, a circuit-themed 1024×512 equirectangular environment texture, clearcoat car paint, and procedural asphalt roughness/bump maps. Screen-space reflections remain capped below full canvas resolution.
- **Livery details**: car number and short driver name are drawn into transparent canvas decals and placed on both sidepods. No external team logos are used.
- **Audio**: Web Audio layers the six-cylinder firing-order tone (`3 × RPM / 60`), throttle-shaped filtered exhaust noise, ERS-linked sine whine, shift transient, tire scrub, wind and collision thump. All are synthesized cues; recorded car audio is not included.
- **Verification boundary**: build and integration tests pass. Live GPU frame time, visual composition and audio playback still require browser QA.
