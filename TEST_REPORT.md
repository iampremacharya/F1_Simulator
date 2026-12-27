# TEST_REPORT.md

## Test Environment
- OS: Windows
- Node.js: `v26.15.0`
- Physics: `@dimforge/rapier3d-compat` `0.14.0` (base64 WASM, `dt = 1/120 s`, CCD enabled, `maxCcdSubsteps = 8`, `numSolverIterations = 12`)
- Rendering: `three` `0.172.0`
- Test Runner: `vitest` `3.2.7` (`npx vitest run`)
- Build Check: `npm run build` (`tsc --noEmit && vite build`)

## Summary
- **Production build (`npm run build`)**: **PASS** (`tsc --noEmit` 0 errors; Vite production bundle `dist/assets/index-DlyaBfGN.js`, `2,683.84 kB` / `925.51 kB` gzip including embedded Rapier WASM).
- **Automated Vitest Suite**: **4 / 4 files passed, 13 / 13 tests passed** (`24.58 s`).
- **Live Browser Interactive QA**: **NOT COMPLETED** — preview server booted at `http://127.0.0.1:4173/`, browser QA subagent was explicitly canceled by the user before reporting results. Visual FPS, draw-call count, Web Audio playback, and live UI clicks are therefore **not claimed as verified**.

## M1 — Mandatory Collision Laboratory (`tests/physics/collisionLab.test.ts`)
| # | Test Case | Setup | v₀ (km/h) | Clearance (m) | Max Pen (m) | Max Y (m) | Result | Notes |
| --- | --- | --- | ---: | ---: | ---: | ---: | :---: | --- |
| 1 | Slow perpendicular wall impact | `z=-18` vs wall inner face `z=-29.0` | 35 | 2.513 | 0.037 | 0.050 | **PASS** | Clean rebound without penetration. |
| 2 | High-speed perpendicular wall impact | `z=+10`, CCD on, wall `z=-29.0` | 240 | 2.439 | 0.111 | 0.171 | **PASS** | Stopped by CCD barrier; zero tunnelling. |
| 3 | Oblique barrier impact | 25° glancing angle vs `z=-29.0` | 180 | 2.587 | 0.000 | 0.049 | **PASS** | Deflected along wall cleanly. |
| 4 | Barrier-end impact | Head-on into barrier end at `z=-19.0` | 140 | 2.460 | 0.090 | 0.049 | **PASS** | End cap stopped car cleanly. |
| 5 | Driving parallel to a wall | Scraping right wall `x=9.0`, steer right | 160 | 0.977 | 0.003 | 0.140 | **PASS** | Glided smoothly; no snag or stick. |
| 6 | Car-to-car impact | 120 km/h into stationary AI (`12 m` gap) | 120 | 4.877 | 0.223 | 0.166 | **PASS** | Momentum transferred (AI pushed `24.5 m`). |
| 7 | Highest gameplay-speed impact | Peak DRS stress test vs `z=-29.0` | 345 | 2.481 | 0.069 | 0.514 | **PASS** | CCD prevented tunnelling at 345 km/h. |
| 8 | Reduced-frame-rate collision | 20 FPS outer loop → `1/120 s` accumulator | 260 | 2.515 | 0.035 | 0.226 | **PASS** | Exact collision safety preserved at 20 FPS. |
| 9 | Simulated long frame stall | `2.5 s` dt spike mid-approach | 280 | 2.317 | 0.233 | 0.140 | **PASS** | Clamped `2.40 s` stall; zero backlog/breach. |
| 10 | Recovery after impact | Crash → `car.reset()` → `3.5 s` throttle | 200 | 88.081 | 0.000 | 0.008 | **PASS** | Clean reset; reached `101 km/h` smoothly. |

*(Note: The exact same 10-test suite is also executable live in-browser via the **Collision Lab** button on the main menu.)*

## M2 — Vehicle Dynamics (`tests/physics/vehicleDynamics.test.ts`)
| Test | Measured Outcome | Result |
| --- | --- | :---: |
| Full-throttle acceleration, gears & aero | `0–100 km/h`: `3.48 s` · `0–200 km/h`: `6.17 s` · `vmax`: `315.3 km/h` · `maxGear`: `8` · Downforce: `14,558 N` · Drag: `4,227 N` | **PASS** |
| Hard braking & forward weight transfer | `200–0 km/h`: `2.82 s` · Peak front load: `7,484 N` vs min rear load: `3,582 N` | **PASS** |
| Cornering left & lateral weight transfer | Final pos `(-35.6, -70.2)` · Outside (right) load `7,755 N` vs inside (left) `2,990 N` | **PASS** |
| Surface grip & brake lockup drop | Grass lateral force `< 60%` of asphalt; locked wheel lateral force `< 50%` of unlocked | **PASS** |
| Frame-rate invariance (`30 FPS` vs `144 FPS`) | 30 FPS: `(-9.56, -33.32, 82.3 km/h)` vs 144 FPS: `(-9.45, -33.16, 82.0 km/h)` | **PASS** |

## M3 & M5 — Track Geometry, Barriers & Lap Timing (`tests/track/trackAndTiming.test.ts`)
| Test | Measured Outcome | Result |
| --- | --- | :---: |
| Silvermere GP closed-loop validation | Length `4423.1 m`, `885` samples, seam `4.97 m`, minR `39.5 m`, max slope `2.9%`, `936` barriers, `0 m` gap, `0` self-intersections | **PASS** |
| Aurelia Bay closed-loop validation | Length `2788.8 m`, `558` samples, seam `5.16 m`, minR `37.1 m`, max slope `2.9%`, `587` barriers, `0 m` gap, `0` self-intersections | **PASS** |
| Surface & track-limit classification | Center = `asphalt` (`offTrack=false`); outer runoff = `offTrack=true` | **PASS** |
| Monotonic start/finish & sector gating | Hovering across S/F line does not increment lap; full `S1 -> S2 -> 0.95 -> 0.01` logs valid Lap 1 | **PASS** |
| Track limits & penalty escalation | 3 violations invalidate lap and apply `+5 s` penalty | **PASS** |

## M7 — Physics-Driven AI Full-Lap Integration (`tests/gameplay/aiFullLap.test.ts`)
| Circuit | Lap Time | Peak Speed | Max Elevation | End Position | Result |
| --- | ---: | ---: | ---: | --- | :---: |
| Silvermere GP | `1:25.592` | `290.5 km/h` | `8.8 m` | `(0.3, 214.1)` | **PASS** |
| Aurelia Bay | `1:02.883` | `289.6 km/h` | `11.2 m` | `(-0.3, 179.2)` | **PASS** |

## Defects Found & Fixed During Testing
1. `collisionLab.ts`: `carSpeed()` was read after `pw.dispose()` in 4 tests → captured `finalSpeedKmh` before disposing Rapier world.
2. `carSpec.ts` & `vehiclePhysics.ts`: overly tall/short gear ratios + uncoupled wheelspin tripped rev limiter and hurt acceleration → retuned 8-speed ratios (`finalDrive 4.86`), raised effective wheel/drivetrain inertia (`2.25 kg·m²`), and added proportional TC targeting optimal slip (`~0.11`).
3. `aureliaBay.ts` & `trackBuilder.ts`: pit-lane dividing wall started too close to Marina Chicane exit (`t=0.89`), blocking the racing line → moved pit wall starts onto straights (`0.945` / `0.935`) and increased dividing-wall lateral offset (`+2.4 m`).
4. `trackBuilder.ts` & `aiDriver.ts`: AI speed profile initially assumed `33 m/s²` braking (above the car's measured `19.7 m/s²`), causing barrier impacts → calibrated profile to `14.2 m/s²` base lateral grip / `16.5 m/s²` braking margin and added a latched reverse-recovery timer.

## Unverified Items
- Live browser visual verification (screenshots, real-GPU FPS, draw calls, audio unlock/mix, manual keyboard/gamepad driving feel, pause/restart UI flow) was canceled before completion and should be manually checked via `npm run dev` or `npm run preview`.
