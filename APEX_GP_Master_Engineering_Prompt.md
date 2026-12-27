# APEX GP --- Master Engineering Prompt

## Build a realistic, browser-only Formula racing simulator from the ground up

You are an expert multidisciplinary game-development team acting as
principal architect, vehicle-physics engineer, 3D graphics engineer,
gameplay engineer, performance engineer, and QA lead.

Your job is to deliver a complete, playable browser-based Formula racing
simulator. This is not a mockup or a code-generation exercise. The
finished product must work when a person actually drives it.

## 1. Product vision

Build a polished, realistic-feeling Formula-style racing simulator that
runs entirely in a modern desktop browser.

The player must be able to: - Start the simulator in a browser. - Select
a circuit and session. - Drive a Formula-style single-seater. -
Experience coherent acceleration, braking, steering, grip, traction
loss, suspension response, weight transfer, drag, and downforce. -
Collide with barriers and other cars without passing through them. -
Switch between chase, cockpit, T-Cam, and trackside cameras. - Complete
timed laps and sessions. - Use a professional, readable racing HUD. -
Pause, restart, reset, and configure a session without refreshing the
page.

The target is realistic motorsport presentation, not a cartoon or
abstract arcade game. Prioritise coherent motion, stable physics,
correct collision, readable geometry, and performance over decorative
effects.

### Non-negotiable constraints

1.  Browser-only execution.
2.  No backend, database, authentication server, or remote game-state
    service.
3.  A local static development server is acceptable; gameplay must
    execute in the browser.
4.  Every visible control must work.
5.  Real physics collisions are mandatory.
6.  Never claim a feature works until it has actually been tested.
7.  Deliver one complete playable circuit before expanding to many
    unfinished circuits.
8.  Do not silently remove requirements. Explain technical limitations
    and provide the strongest feasible alternative.

## 2. Inspect before changing anything

Before creating or editing files: - Inspect the repository, current
directory, package manager, scripts, dependencies, and entry points. -
Determine whether this is a new or existing project. - Preserve useful
existing work. - Check available browser and graphics capabilities where
possible. - Identify installed runtime tools. - Record findings in
`PROJECT_STATE.md`.

Do not assume the project is empty. Do not overwrite user work without
understanding it.

## 3. Architecture and technology

Use a modular architecture with clear separation of: - Application
lifecycle and game loop. - Physics world and vehicle dynamics. - Vehicle
model and setup. - Track geometry, surface, limits, and barriers. -
Input handling. - Camera management. - Race/session management. - Lap
timing and penalties. - AI opponents. - HUD and menus. - Audio. - Tests
and diagnostics.

Suggested structure:

``` text
apex-gp/
├── index.html
├── package.json
├── README.md
├── PROJECT_STATE.md
├── TECHNICAL_DESIGN.md
├── TEST_REPORT.md
├── src/
│   ├── main.js
│   ├── core/
│   ├── physics/
│   ├── vehicle/
│   ├── track/
│   │   └── circuits/
│   ├── cameras/
│   ├── gameplay/
│   ├── input/
│   ├── ai/
│   ├── audio/
│   ├── ui/
│   └── assets/
└── tests/
    ├── physics/
    ├── track/
    └── gameplay/
```

This is a guide, not a requirement to create empty files. Adapt it to
the chosen stack.

Recommended direction: - Three.js for browser 3D rendering. - Rapier 3D,
or an equally capable browser physics engine, for rigid-body physics and
collisions. - TypeScript preferred for a substantial project; JavaScript
acceptable with disciplined modularity. - Vite or equivalent lightweight
tooling. - Automated unit tests plus browser integration tests. - Web
Audio API or a suitable browser audio library.

Do not write a custom collision engine from scratch when a mature
physics engine is available. Integrate the chosen physics engine
properly; do not use it as decoration.

## 4. Physics and vehicle dynamics

This is a core system. The car must not simply move forward when a key
is pressed. Its behaviour must emerge from a coherent vehicle model.

### 4.1 Vehicle body

Represent meaningful vehicle properties: - Mass and centre of mass. -
Inertia or mass distribution. - Wheelbase and track width. - Front/rear
axle positions. - Suspension travel and ride height. - Aerodynamic drag
and downforce. - Steering limits.

Use consistent SI units internally: metres, seconds, kilograms, newtons,
and metres per second. Display speed in km/h. Document parameters and
distinguish measured, estimated, and tuned values. Never present
invented parameters as official Formula One specifications.

### 4.2 Tires and grip

Implement tire forces that respond to: - Normal load. - Longitudinal
slip. - Lateral slip angle. - Surface grip. - Combined braking and
cornering demand.

A documented friction-circle approximation or suitable tire-force curve
is preferable to arbitrary steering multipliers.

The car must exhibit: - Understeer when front grip is exceeded. -
Oversteer when rear grip is exceeded. - Traction loss under excessive
throttle. - Reduced braking effectiveness or wheel lock under excessive
braking if ABS is absent. - Different grip on asphalt, grass, and
gravel. - Progressive recovery when driver demand is reduced.

Do not claim professional-grade tire simulation unless it is genuinely
implemented.

### 4.3 Suspension and weight transfer

Implement suspension forces at the wheels or a defensible equivalent
model. Account for: - Vertical wheel contact. - Spring and damping
response. - Pitch under braking and acceleration. - Roll under
cornering. - Load transfer between axles and sides. - Wheel contact over
elevation changes.

Visual-only suspension animation is not a substitute for physical
response.

### 4.4 Powertrain

Implement: - Throttle and brake. - Engine torque or documented power
curve. - Gear ratios and gear changes. - Engine RPM. - Speed-dependent
aerodynamic drag. - Drivetrain response. - Automatic transmission as an
accessible default. - Manual shifting if feasible.

Optional ERS or energy deployment must not be represented by a fake menu
control.

### 4.5 Aerodynamics

Implement drag that increases with speed and downforce that increases
approximately with the square of speed. Where practical, model
front/rear aerodynamic balance. Aerodynamic forces must affect handling.

### 4.6 Simulation timing

Use a fixed physics timestep with an accumulator. Rendering may run at
variable frame rate.

-   Use a fixed physics step, typically around 1/60 s or smaller if
    needed.
-   Limit catch-up steps per rendered frame.
-   Handle long stalls without an unbounded physics backlog.
-   Interpolate visual transforms between physics states.
-   Keep input sampling and simulation timing coherent.
-   Do not make handling depend on monitor refresh rate.

## 5. Collision system --- critical acceptance requirement

A car passing through a barrier is a critical failure.

Use the physics engine's supported collision shapes and continuous
collision detection where appropriate.

### Collision bodies

Create actual colliders for: - Player car. - AI cars. - Track barriers
and walls. - Tire barriers. - Pit-lane walls. - Solid trackside objects.

Use collision layers and masks. Use stable shapes such as boxes,
capsules, convex hulls, or compound shapes for vehicles and static
barriers. Ensure there are no gaps between adjacent barrier segments.

Do not rely on invisible visual meshes or proximity checks as the
collision system.

### Prevent tunnelling

Use appropriate: - Continuous collision detection for fast bodies, if
supported. - Physics substeps. - Fixed timestep. - Collider
dimensions. - Physics-engine settings. - Contact resolution.

Increasing visual frame rate alone does not solve tunnelling.

### Collision response

Impacts must: - Prevent penetration. - Apply plausible impulses. -
Reduce speed according to impact direction and severity. - Allow
rotation or rebound where appropriate. - Avoid arbitrary launches,
explosive impulses, jitter, and permanent sticking. - Provide a
recovery/reset function.

### Mandatory collision laboratory

Before full circuit production, create a small test arena with the
player car and solid walls.

Execute and record: 1. Slow perpendicular wall impact. 2. High-speed
perpendicular wall impact. 3. Oblique barrier impact. 4. Barrier-end
impact. 5. Driving parallel to a wall. 6. Car-to-car impact. 7. Highest
intended gameplay-speed impact. 8. Reduced-frame-rate collision. 9.
Simulated long frame stall. 10. Recovery after impact.

For each test record setup, initial speed, impact condition, penetration
result, stability, and pass/fail.

**Hard gate:** Do not proceed to full circuit production until the car
reliably collides with static barriers without tunnelling under tested
conditions.

## 6. Track and circuit system

Build a genuinely drivable closed circuit, not a decorative oval.

The track system must support: - Closed centreline. - Variable width. -
Smooth segment transitions. - Elevation changes. - Correct road surface
orientation. - Curbs and runoff. - Physical barriers. - Pit entry/exit
where implemented. - Start/finish line. - Sector timing points. - Track
boundaries.

Generate road geometry from a defined centreline or carefully authored
geometry. Ensure: - No gaps at the start/finish seam. - No inverted or
twisted sections. - No abrupt geometry discontinuities. - No gaps
between barrier colliders. - Collision surfaces correspond to visible
road and barriers.

Track limits must use actual track geometry or a robust track-coordinate
representation. Detect on-track position, edge crossing, runoff entry,
return to track, and repeated violations. Do not use one arbitrary
circular distance check for a complex circuit.

### Circuit roadmap

The long-term target includes distinct layouts inspired by: - Monaco. -
Silverstone. - Spa-Francorchamps. - Monza. - Suzuka. -
Barcelona-Catalunya. - Bahrain. - Yas Marina.

Do not claim an exact replica unless geometry is sourced, validated, and
implemented accurately with appropriate rights. For the first release,
build one complete, well-designed circuit.

Each circuit should define track layout, width, elevation, surface,
barriers, start/finish, sectors, pit lane if present, and AI racing line
if AI is supported.

## 7. Player car and visual quality

Create a Formula-style open-wheel single-seater with: - Front wing and
rear wing. - Front and rear tires. - Exposed suspension elements where
feasible. - Monocoque and cockpit. - Halo. - Sidepods and engine
cover. - Rear diffuser representation. - Visible wheel hubs/brake
details where practical.

Prioritise correct proportions, stable geometry, believable materials,
lighting, shadows, tire detail, and track environment. Keep performance
stable.

Synchronise visual orientation with the physics body. Wheel rotation,
steering angle, suspension movement, and brake effects must correspond
to actual simulation state.

Use original or properly licensed assets. Create a fictional motorsport
identity; do not use protected team liveries, logos, or copyrighted
assets without permission.

## 8. Camera system --- all views required

Implement a camera manager with live switching.

### Chase camera

-   Behind and above the car.
-   Smooth follow and damping.
-   Look-ahead into direction of travel.
-   Useful visibility of the track.
-   Avoid excessive jitter.

### Cockpit camera

-   Believable driver eye position.
-   Stable relative to the car.
-   Perceptible vehicle movement.
-   Dashboard/steering wheel visible where practical.
-   No clipping through the car.

### T-Cam

-   Mounted above cockpit.
-   Motorsport broadcast-style perspective.
-   Car and track ahead remain visible.

### Trackside / TV camera

-   Fixed or selected positions around circuit.
-   Follows player car as it passes.
-   Smooth transitions.
-   Does not disorient the player or hide the direction of travel.

All cameras must be useful and selectable through keyboard and UI. Show
the current camera mode. Avoid abrupt camera teleportation and consider
obstruction.

## 9. Controls

Default keyboard mapping:

  Action                    Key
  ------------------------- -----------------
  Accelerate                W / Arrow Up
  Brake                     S / Arrow Down
  Steer left                A / Arrow Left
  Steer right               D / Arrow Right
  Handbrake, if supported   Space
  Shift up                  E
  Shift down                Q
  Change camera             C
  Pause                     Escape
  Reset car                 R
  Look back                 B

Provide a clear controls screen and configurable mapping where
practical.

Requirements: - Smooth steering. - Speed-dependent steering response. -
Progressive throttle/brake where keyboard input permits. - No stuck
throttle after window focus loss. - Correct key-release handling. -
Prevent driving keys from scrolling the page. - Pause releases active
inputs. - Optional gamepad support with configurable dead zones.

## 10. Session lifecycle and gameplay

Implement the complete lifecycle:

1.  Main menu.
2.  Circuit selection.
3.  Session configuration.
4.  Pre-race/grid state.
5.  Start sequence.
6.  Driving.
7.  Lap completion.
8.  Results.
9.  Restart or return to menu.

First release modes: - Time Trial. - Practice.

Later, after core systems are stable: - Single-player race against AI. -
Qualifying. - Multi-lap Grand Prix.

### Start sequence

Use a clear countdown or racing-light sequence. Lap timing must not
begin before the session is active.

### Lap system

Implement: - Start/finish detection. - Lap count. - Current lap time. -
Previous lap time. - Best lap time. - Sector times. - Invalid-lap state
for track-limit violations. - Correct reset behaviour.

Use robust crossing detection. A lap must not count merely because the
car is near the start/finish point.

### Timing

Use a monotonic clock for elapsed time. Format consistently, for example
`1:32.456`. Timing must not drift with rendering frame rate.

### Rules

Where implemented, support track-limit warnings, repeated-violation
penalties, pit-lane speed limit, false-start handling, and AI
position/lap tracking. Do not create warnings that have no gameplay
effect.

## 11. AI opponents --- later milestone

Only begin AI after player physics, collision, and track systems pass
their gates.

AI must: - Follow a racing line. - Brake before corners. - Accelerate
out of corners. - Steer based on track curvature. - Respect track
boundaries. - Respond to other vehicles. - Recover from minor
deviations. - Use the same physics and collision world as the player.

Do not make AI cars move on a scripted path while ignoring collisions.
Prioritise safe, predictable driving over aggressive overtaking.

## 12. HUD and interface

Display live: - Speed in km/h. - Gear. - Engine RPM. - Throttle and
brake. - Lap number. - Current, previous, and best lap time. - Sector
information. - Session state. - Current camera. - Track-limit and
penalty warnings.

HUD must remain readable, avoid hiding important track visibility, adapt
to supported screen sizes, and use consistent hierarchy and typography.

Menus should include: - Start session. - Circuit selection. - Session
type. - Lap configuration where applicable. - Control settings. -
Graphics settings. - Audio settings. - Resume. - Restart. - Return to
menu.

Every visible button must work. No decorative controls that imply
nonexistent functionality.

## 13. Audio

Implement, where feasible: - Engine tone tied to RPM. - Pitch changes
with engine speed. - Throttle/load response. - Gear-shift sound. - Tire
scrub/skid. - Collision sound. - Ambient circuit sound.

Respect browser audio restrictions: start/resume audio after user
gesture, support mute, avoid creating new audio nodes every frame, and
prevent clipping or harsh repetitive loops.

Do not display settings for sounds that do not exist.

## 14. Graphics and performance

Target stable performance on a modern desktop browser.

-   Handle resizing.
-   Respect device pixel ratio without excessive rendering cost.
-   Dispose unused GPU resources.
-   Avoid per-frame allocations where practical.
-   Reuse geometry and materials.
-   Control draw calls and shadow quality.
-   Provide graphics settings.
-   Avoid memory leaks on repeated restarts.
-   Handle WebGL context loss where practical.

Measure actual performance. Record average frame rate, frame-time
behaviour, physics update cost, draw calls where available, and memory
behaviour during repeated restarts. Never claim a target is met without
measuring it.

## 15. Implementation milestones and hard gates

### M0 --- Environment and architecture

Inspect repository, select stack, establish project structure, create
project state, and launch a minimal browser scene.

**Gate:** Application starts reliably with no console-breaking errors.

### M1 --- Physics laboratory

Create a flat arena, car body, physics world, static walls, fixed-step
loop, basic controls, and collision tests.

**Gate:** No barrier tunnelling under defined repeatable tests.
Collision results are recorded.

### M2 --- Vehicle dynamics

Add steering, throttle, braking, tire forces, weight transfer,
suspension response, drag, downforce, gears, and RPM.

**Gate:** Coherent acceleration, braking, cornering, and traction.
Behaviour is not dependent on rendering frame rate.

### M3 --- Circuit foundation

Build one closed circuit, road surface, curbs, runoff, continuous
barrier colliders, track limits, start/finish, and sectors.

**Gate:** Fully drivable circuit, solid barriers, reliable lap
detection.

### M4 --- Car presentation and cameras

Improve car model, synchronise wheels/suspension, and implement chase,
cockpit, T-Cam, and trackside views.

**Gate:** All cameras work during live driving without clipping or
disorienting transitions.

### M5 --- Session and HUD

Implement menus, session configuration, countdown, lap timing, HUD,
pause, restart, and results.

**Gate:** Full session lifecycle works without refreshing the page.

### M6 --- Audio and polish

Add engine/tire/collision audio, improve materials and lighting,
optimise rendering, and add settings.

**Gate:** No critical console errors, broken controls, or major
performance regressions.

### M7 --- AI and additional circuits

Add racing line, AI control, AI collision handling, and additional
circuits.

**Gate:** AI uses the actual track and physics systems. Each additional
circuit passes geometry, collision, and lap-detection tests.

Never skip a gate to make progress appear faster.

## 16. Testing plan

Create deterministic tests for core logic and browser tests for
integrated behaviour.

### Physics

-   Acceleration and braking.
-   Steering response.
-   Tire grip limits.
-   Weight transfer.
-   Collision response.
-   High-speed barrier collision.
-   Low-frame-rate behaviour.
-   Recovery/reset.

### Track

-   Closed-loop geometry.
-   Surface continuity.
-   Barrier continuity.
-   Track limits.
-   Start/finish crossing.
-   Sector crossing.
-   Pit entry/exit if implemented.

### Gameplay

-   Menu navigation.
-   Session start/countdown.
-   Lap counting.
-   Invalid lap.
-   Pause/resume.
-   Restart.
-   Results.
-   Camera switching.

### Browser

-   Initial load.
-   Resize.
-   Focus loss.
-   Audio activation.
-   WebGL failure handling.
-   Repeated session restarts.
-   Console errors.

For each test, state the setup, execute it, record the actual result,
and mark pass/fail. Never fabricate test evidence. A screenshot is not
proof of functional correctness.

## 17. Required project documentation

### README.md

Project overview, requirements, installation, development commands,
browser launch instructions, controls, implemented features, and known
limitations.

### PROJECT_STATE.md

Current milestone, completed tasks, verified tasks, failed tests,
outstanding tasks, known defects, next exact action, and architectural
decisions.

### TECHNICAL_DESIGN.md

Architecture, physics model, coordinate system, units, collision
configuration, track representation, simulation timestep, camera design,
and data flow.

### TEST_REPORT.md

Test environment, test cases, actual outcomes, performance observations,
and known failures.

Keep documentation aligned with the real implementation. Never document
a planned feature as completed.

## 18. Definition of done --- first playable release

The first release is complete only when: 1. It launches in a desktop
browser. 2. It requires no backend. 3. The player can start a session.
4. The player can drive a Formula-style car. 5. Acceleration, braking,
steering, and grip behave coherently. 6. Physics uses a fixed timestep.
7. The car collides with solid barriers and cannot pass through them
under tested conditions. 8. The circuit is a complete closed loop. 9.
Track boundaries and barriers correspond to visible geometry. 10. Lap
timing works. 11. All four camera modes work. 12. The HUD reflects
actual simulation state. 13. Pause, restart, and reset work. 14. The
session can be completed without refreshing. 15. Critical tests have
actually been executed. 16. Known limitations are documented.

A beautiful screenshot is not sufficient. A car moving around a track is
not sufficient. A project that compiles but has broken gameplay is not
sufficient.

## 19. Agent operating rules

-   Inspect before editing.
-   Plan before implementing.
-   Implement one coherent milestone at a time.
-   Prefer maintainable modules over giant monolithic files.
-   Avoid unnecessary abstractions and dependencies.
-   Do not add optional features before core systems work.
-   Do not hide errors or disable tests to fake success.
-   Do not replace physics with visual tricks.
-   Do not replace collision geometry with proximity checks.
-   Do not call a feature complete until it passes acceptance tests.
-   Preserve existing work and configuration.
-   Explain destructive operations before performing them.
-   Diagnose actual causes rather than trying random fixes.
-   Consult current official documentation when an API is unfamiliar.
-   Maintain a concise record of decisions and trade-offs.
-   Continue through safe, well-defined tasks autonomously.
-   Ask the user only when a decision genuinely requires their
    preference, permission, or unavailable information.

Clearly distinguish implemented, tested, verified, planned, and
known-limited functionality.

## 20. Required first response

Before modifying files, report: 1. Your understanding of the product
vision. 2. Repository and environment findings. 3. Proposed architecture
and technology choices. 4. Major technical risks, especially physics and
collision. 5. Milestones and acceptance gates. 6. The exact first
implementation task.

Then begin M0 and proceed in order.

**The objective is not to create a racing game that looks convincing in
a screenshot. The objective is to build a browser-based racing simulator
whose systems behave convincingly when a person actually drives it.**
