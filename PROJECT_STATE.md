# PROJECT_STATE.md

## Current Status
**M0–M7 implemented, production-built (`tsc --noEmit && vite build`), and verified across 4/4 automated Vitest suites (13/13 tests passing).**
Interactive visual browser QA was initiated against `http://127.0.0.1:4173/` and explicitly canceled by the user before completion; it remains **unverified** in a live browser window (see `TEST_REPORT.md`).

## Environment Findings
- Workspace: `d:\Website\F1_Simulator` (new project, no `.git` repository).
- Source specification: `APEX_GP_Master_Engineering_Prompt.md`.
- Runtime tools: Node.js `v26.15.0`, npm `11.21.3`, Git `2.52.0.windows.1`, Python `3.11.9` (`pnpm` not installed).

## Completed Tasks
- **M0 — Environment & Architecture**: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, modular `src/` layout, `README.md`, `TECHNICAL_DESIGN.md`.
- **M1 — Physics World & Collision Lab**: Rapier 3D wrapper (`physicsWorld.ts`), collision layer bitmasks (`collisionGroups.ts`), and 10-test `collisionLab.ts` (runnable via Vitest AND via the live **Collision Lab** modal inside the app).
- **M2 — Vehicle Dynamics**: SI-unit `carSpec.ts`, combined-slip friction-circle `tireModel.ts`, 8-speed hybrid-era `powertrain.ts`, 4-corner spring-damper + anti-roll + weight-transfer + aero/DRS + wheel-substepped `vehiclePhysics.ts`.
- **M3 — Circuit Foundation**: Closed periodic spline `trackBuilder.ts`, `surfaceTypes.ts`, overlapping barrier boxes synced 1:1 with visuals, analytical smooth `GroundSampler`, spatial hash projection, track limits, start/finish & 3 sectors.
- **M4 — Car Presentation & Cameras**: Procedural Formula single-seater (`carMesh.ts`) with articulated wishbones, steering/spinning wheels, brake glow, Halo, live steering wheel + shift LEDs, movable DRS flap, pulsing rear safety light; procedural `trackMesh.ts` (asphalt, curbs, runoff, barriers, gantry with 5 live lights, grandstands, pit garages, braking marker boards, trees, sky dome); 4-camera `cameraManager.ts` (Chase, Cockpit, T-Cam, Trackside TV + Look Back).
- **M5 — Session Lifecycle, Controls & HUD**: `inputManager.ts` (configurable key bindings, Gamepad deadzone, `preventDefault`, blur safety), `lapTimer.ts`, `raceRules.ts`, `sessionManager.ts`, full UI/HUD (`hud.ts`, `menus.ts`, `uiManager.ts`, `styles.css`).
- **M6 — Audio & Polish**: Persistent Web Audio synthesizer (`audioEngine.ts` — engine harmonics, shift transient, tire scrub/gravel noise, wind rush, impact thump, mute & volume controls), graphics/controls/audio settings persisted in `localStorage`, WebGL context-loss handling, explicit GPU & WASM disposal.
- **M7 — AI & Second Circuit**: Physics-driven `aiDriver.ts` sharing the player's `VehiclePhysics` and Rapier collision world (up to 5 opponents in Race mode), plus second circuit **Aurelia Bay** alongside **Silvermere GP**.

## Verified Tasks (Measured)
- `npm run build` (`tsc --noEmit && vite build`): **PASS** (0 TS errors; `dist/` bundled cleanly in ~2.3 s).
- `npx vitest run` (all 4 files, 13/13 tests): **PASS** (`24.58 s`):
  - M1 Collision Laboratory: **10/10 PASS** (zero tunnelling up to 345 km/h & 2.5 s stall).
  - M2 Vehicle Dynamics: **5/5 PASS** (0–100 `3.48 s`, 0–200 `6.17 s`, vmax `315.3 km/h`, 8 gears, 200–0 `2.82 s`, pitch/roll load transfer, surface/lockup grip drop, 30 vs 144 FPS invariance).
  - M3 Track Continuity & M5 Lap/Rules: **5/5 PASS** (Silvermere GP `4423.1 m`, `936` barriers, `0 m` gap, `0` self-intersections; Aurelia Bay `2788.8 m`, `587` barriers, `0 m` gap, `0` self-intersections; strict S1→S2→Finish gating; track-limit invalidation & +5 s penalty).
  - M7 AI Full-Lap Integration: **2/2 PASS** (Silvermere GP `1:25.592`, vmax `290.5 km/h`; Aurelia Bay `1:02.883`, vmax `289.6 km/h`).

## Unverified / Pending User Smoke Test
- Interactive desktop browser check (WebGL visual inspection, live FPS/draw-call measurement, live audio output check, manual driving feel & camera framing check, pause/restart UI flow in Chromium). Run `npm run dev` and open `http://localhost:5173`.

## Failed Tests
- None on current build. (Earlier defects caught by automated tests and fixed: post-dispose velocity read in `collisionLab.ts`, wheelspin/TC runaway in `vehiclePhysics.ts` + gearing in `carSpec.ts`, pit-lane dividing wall clipping the Marina Chicane apex on Aurelia Bay, and overly aggressive AI cornering speed assumptions.)

## Known Limitations
- Analytical tire model without thermal degradation or pit-stop tire compounds.
- Procedural Three.js geometry and canvas textures rather than external PBR packs/CAD assets.
- Procedural Web Audio engine synthesis rather than recorded multi-sample banks.
- Fictional circuits and teams (`Silvermere GP`, `Aurelia Bay`, `Scuderia Apex`, etc.).

## Next Exact Action
Launch `npm run dev` (or `npm run preview`) and drive a session in a desktop browser to visually inspect lighting, camera framing, audio mix, and keyboard/gamepad feel.
