import * as THREE from 'three';
import { ReflectionRenderer } from './reflections.ts';
import { createCircuitEnvironment } from './environmentLighting.ts';
import type {
  CarIdentity,
  StandingEntry,
  UserSettings
} from '../core/types.ts';
import { FixedTimestepLoop } from '../core/fixedLoop.ts';
import { TelemetryRecorder } from '../core/telemetryRecorder.ts';
import { formatDelta, formatLapTime } from '../core/math.ts';
import { loadBestLap, loadSettings, saveBestLap, saveSettings } from '../core/storage.ts';
import { ensureRapierInitialized, PhysicsWorld } from '../physics/physicsWorld.ts';
import { runCollisionLaboratory } from '../physics/collisionLab.ts';
import { DEFAULT_CAR_SPEC } from '../vehicle/carSpec.ts';
import { measuredAero } from '../vehicle/measuredAero.ts';
import { VehiclePhysics } from '../vehicle/vehiclePhysics.ts';
import { FormulaCarMesh } from '../vehicle/carMesh.ts';
import { BuiltTrack } from '../track/trackBuilder.ts';
import { buildTrackVisuals, type BuiltTrackVisuals } from '../track/trackMesh.ts';
import { getCircuitById } from '../track/circuits/index.ts';
import { CameraManager } from '../cameras/cameraManager.ts';
import { InputManager } from '../input/inputManager.ts';
import { LapTimer } from '../gameplay/lapTimer.ts';
import { RaceRules } from '../gameplay/raceRules.ts';
import { SessionManager } from '../gameplay/sessionManager.ts';
import { AiDriver } from '../ai/aiDriver.ts';
import { AudioEngine } from '../audio/audioEngine.ts';
import { UiManager } from '../ui/uiManager.ts';

const DRIVER_ROSTER: CarIdentity[] = [
  {
    id: 'player',
    name: 'YOU',
    shortName: 'APX',
    team: 'Scuderia Apex',
    number: 7,
    primaryColor: '#dc2626',
    secondaryColor: '#141820',
    accentColor: '#fbbf24',
    helmetColor: '#f8fafc',
    isPlayer: true
  },
  {
    id: 'ai-1',
    name: 'M. Lindqvist',
    shortName: 'LIN',
    team: 'Nordic Pulse',
    number: 12,
    primaryColor: '#0284c7',
    secondaryColor: '#0f172a',
    accentColor: '#38bdf8',
    helmetColor: '#bae6fd',
    isPlayer: false
  },
  {
    id: 'ai-2',
    name: 'K. Takahashi',
    shortName: 'TAK',
    team: 'Kuro Racing',
    number: 21,
    primaryColor: '#f8fafc',
    secondaryColor: '#18181b',
    accentColor: '#e11d48',
    helmetColor: '#ef4444',
    isPlayer: false
  },
  {
    id: 'ai-3',
    name: 'L. Moretti',
    shortName: 'MOR',
    team: 'Veloce Motorsport',
    number: 44,
    primaryColor: '#059669',
    secondaryColor: '#064e3b',
    accentColor: '#a3e635',
    helmetColor: '#fef08a',
    isPlayer: false
  },
  {
    id: 'ai-4',
    name: 'A. Mercer',
    shortName: 'MER',
    team: 'Silvermere Works',
    number: 3,
    primaryColor: '#64748b',
    secondaryColor: '#0f172a',
    accentColor: '#22d3ee',
    helmetColor: '#f1f5f9',
    isPlayer: false
  },
  {
    id: 'ai-5',
    name: 'S. Delgado',
    shortName: 'DEL',
    team: 'Aurelia Aero',
    number: 18,
    primaryColor: '#ea580c',
    secondaryColor: '#1c1917',
    accentColor: '#38bdf8',
    helmetColor: '#fde047',
    isPlayer: false
  }
];

interface RacerEntity {
  identity: CarIdentity;
  physics: VehiclePhysics;
  mesh: FormulaCarMesh;
  timer: LapTimer;
  rules: RaceRules;
  ai: AiDriver | null;
}

const ACTIVE_CAR_SPEC = { ...DEFAULT_CAR_SPEC, ...measuredAero };

const _interpPos = new THREE.Vector3();
const _interpQuat = new THREE.Quaternion();

export class GameApp {
  private readonly canvas: HTMLCanvasElement;
  private readonly uiRoot: HTMLElement;
  private renderer!: THREE.WebGLRenderer;
  private reflections: ReflectionRenderer | null = null;
  private scene!: THREE.Scene;
  private environmentTexture: THREE.CanvasTexture | null = null;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private cameraManager!: CameraManager;
  private input!: InputManager;
  private audio = new AudioEngine();
  private session = new SessionManager();
  private ui!: UiManager;
  private settings: UserSettings = loadSettings();
  private recorder = new TelemetryRecorder();
  private fixedLoop = new FixedTimestepLoop({ fixedStepSec: 1 / 120, maxFrameDtSec: 0.1, maxSubSteps: 12 });

  private physicsWorld: PhysicsWorld | null = null;
  private track: BuiltTrack | null = null;
  private trackVisuals: BuiltTrackVisuals | null = null;
  private racers: RacerEntity[] = [];
  private currentCircuitId = '';

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private simTimeSec = 0;
  private menuOrbitAngle = 0.55;
  private fpsSmooth = 60;
  private contextLost = false;
  private disposed = false;

  private readonly onResizeBound = () => this.handleResize();
  private readonly onContextLostBound = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.ui.hud.showAlert('WebGL context lost â€” waiting to restoreâ€¦', 'penalty', 10);
  };
  private readonly onContextRestoredBound = () => {
    this.contextLost = false;
    this.ui.hud.showAlert('Graphics context restored', 'info', 2.5);
  };
  private readonly onGestureBound = () => {
    this.audio.unlock();
  };

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
  }

  async init(): Promise<void> {
    await ensureRapierInitialized();

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = this.settings.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyRendererQuality();

    this.scene = new THREE.Scene();

    this.hemiLight = new THREE.HemisphereLight('#dceeff', '#4b5a42', 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff6e5', 2.3);
    this.sunLight.position.set(180, 260, 140);
    this.sunLight.castShadow = this.settings.shadows;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 900;
    const s = 140;
    this.sunLight.shadow.camera.left = -s;
    this.sunLight.shadow.camera.right = s;
    this.sunLight.shadow.camera.top = s;
    this.sunLight.shadow.camera.bottom = -s;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.cameraManager = new CameraManager(window.innerWidth / Math.max(1, window.innerHeight));
    this.reflections = new ReflectionRenderer(this.renderer, this.scene, this.cameraManager.camera);
    this.reflections.setEnabled(this.settings.rayMarchedReflections);
    this.audio.applySettings(this.settings);

    this.input = new InputManager(
      this.settings.keyBindings,
      this.settings.gamepadDeadzone,
      this.settings.steeringSensitivity,
      {
        onCameraCycle: () => {
          const m = this.cameraManager.cycleMode();
          this.ui.hud.showAlert(`CAMERA: ${m.toUpperCase()}`, 'info', 1.1);
        },
        onPauseToggle: () => this.togglePause(),
        onResetCar: () => this.resetPlayerCarToTrack()
      }
    );

    this.ui = new UiManager(
      this.uiRoot,
      this.session.config,
      this.settings,
      {
        onCycleCamera: () => {
          this.cameraManager.cycleMode();
        },
        onResetCar: () => this.resetPlayerCarToTrack(),
        onTogglePause: () => this.togglePause(),
        onToggleMute: () => {
          this.settings = { ...this.settings, muted: !this.settings.muted };
          saveSettings(this.settings);
          this.audio.applySettings(this.settings);
          this.ui.menus.syncState(this.session.config, this.settings);
        }
      },
      {
        onConfigChange: (cfg) => {
          const circuitChanged = cfg.circuitId !== this.currentCircuitId;
          this.session.setConfig(cfg);
          if (circuitChanged && this.session.phase === 'menu') {
            this.buildWorld(cfg.circuitId, 0);
          }
        },
        onStartSession: () => {
          this.audio.unlock();
          this.startSession();
        },
        onResume: () => this.resumeSession(),
        onRestart: () => {
          this.audio.unlock();
          this.startSession();
        },
        onResetCar: () => {
          this.resetPlayerCarToTrack();
          if (this.session.phase === 'paused') {
            this.resumeSession();
          }
        },
        onReturnToMenu: () => this.returnToMenu(),
        onSettingsChange: (s) => this.applySettings(s),
        onCaptureKey: (action, onDone) => {
          this.input.captureNextKey((code) => {
            const nextBindings = { ...this.settings.keyBindings, [action]: [code] };
            this.applySettings({ ...this.settings, keyBindings: nextBindings });
            onDone();
          });
        },
        onExportTelemetry: () => this.recorder.download(this.currentCircuitId),
        onRunCollisionLab: () => runCollisionLaboratory()
      }
    );

    window.addEventListener('resize', this.onResizeBound);
    this.canvas.addEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound);
    window.addEventListener('pointerdown', this.onGestureBound, { once: false });
    window.addEventListener('keydown', this.onGestureBound, { once: false });

    // Load initial circuit showcase scene
    this.buildWorld(this.session.config.circuitId, 0);
    this.ui.menus.showMainMenu();
    this.ui.hud.setVisible(false);

    // Expose lightweight read-only diagnostic snapshot for automated verification
    (window as unknown as Record<string, unknown>).__APEX_GP__ = {
      getState: () => this.getDebugSnapshot(),
      setCamera: (mode: 'chase' | 'cockpit' | 'tcam' | 'trackside') => this.cameraManager.setMode(mode)
    };

    this.lastFrameMs = performance.now();
    this.loop(this.lastFrameMs);
  }

  private applyRendererQuality(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, this.settings.pixelRatioCap);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = this.settings.shadows;
    this.reflections?.resize();
    if (this.sunLight) {
      this.sunLight.castShadow = this.settings.shadows;
      const sz =
        this.settings.graphicsQuality === 'low'
          ? 512
          : this.settings.graphicsQuality === 'medium'
            ? 1024
            : 2048;
      if (this.sunLight.shadow.mapSize.x !== sz) {
        this.sunLight.shadow.mapSize.set(sz, sz);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  private applySettings(s: UserSettings): void {
    this.settings = s;
    saveSettings(s);
    this.applyRendererQuality();
    this.reflections?.setEnabled(s.rayMarchedReflections);
    this.audio.applySettings(s);
    this.input.updateSettings(s.keyBindings, s.gamepadDeadzone, s.steeringSensitivity);
    this.ui.menus.syncState(this.session.config, this.settings);
  }

  private clearWorld(): void {
    for (const r of this.racers) {
      this.scene.remove(r.mesh.root);
      r.mesh.dispose();
    }
    this.racers = [];

    if (this.trackVisuals) {
      this.scene.remove(this.trackVisuals.group);
      this.trackVisuals.dispose();
      this.trackVisuals = null;
    }

    if (this.physicsWorld) {
      this.physicsWorld.dispose();
      this.physicsWorld = null;
    }
  }

  private buildWorld(circuitId: string, aiCount: number): void {
    this.clearWorld();

    const def = getCircuitById(circuitId);
    this.currentCircuitId = def.id;

    // Theme lighting & fog
    this.scene.fog = new THREE.FogExp2(def.theme.horizonFog, def.id === 'aurelia' ? 0.0011 : 0.00075);
    this.scene.background = new THREE.Color(def.theme.skyBottom);
    this.environmentTexture?.dispose();
    this.environmentTexture = createCircuitEnvironment(def.theme);
    this.scene.environment = this.environmentTexture;
    this.scene.environmentIntensity = 0.48;
    this.hemiLight.intensity = def.theme.ambientLight;
    this.sunLight.color.set(def.theme.sunColor);
    this.sunLight.intensity = def.theme.sunIntensity;
    this.sunLight.position.set(...def.theme.sunPosition);

    this.track = new BuiltTrack(def, 5.0);
    this.trackVisuals = buildTrackVisuals(this.track, this.settings.shadows);
    this.scene.add(this.trackVisuals.group);

    this.physicsWorld = new PhysicsWorld(-9.81, this.fixedLoop.fixedStepSec);
    this.track.mountPhysics(this.physicsWorld);

    const totalCars = 1 + Math.max(0, Math.min(5, aiCount));
    const playerPb = loadBestLap(def.id);

    for (let i = 0; i < totalCars; i++) {
      // Put player on last row or front-middle depending on race mode
      const gridSlot = i === 0 ? (totalCars > 1 ? totalCars - 1 : 0) : i - 1;
      const identity = DRIVER_ROSTER[i];
      const spawn = this.track.getSpawnTransform(gridSlot);
      const physics = new VehiclePhysics(
        this.physicsWorld,
        spawn.position,
        spawn.rotation,
        identity.isPlayer,
        ACTIVE_CAR_SPEC
      );
      const mesh = new FormulaCarMesh(identity, DEFAULT_CAR_SPEC, this.settings.shadows);
      this.scene.add(mesh.root);

      const timer = new LapTimer(this.session.config.laps, this.track.totalLengthM);
      const startProj = this.track.projectPoint(spawn.position.x, spawn.position.z, spawn.position.y);
      timer.reset(startProj.t, this.session.config.laps);
      if (identity.isPlayer && playerPb) {
        timer.seedBestLap(playerPb.timeMs, playerPb.sectorTimesMs);
      }

      const ai = identity.isPlayer
        ? null
        : new AiDriver(
            this.session.config.aiDifficulty - (i - 1) * 0.025,
            ((i % 2 === 0 ? 1 : -1) * 0.7)
          );

      const entity: RacerEntity = {
        identity,
        physics,
        mesh,
        timer,
        rules: new RaceRules(),
        ai
      };
      // Sync initial visual mesh transform
      mesh.syncFromTelemetry(
        physics.getTelemetry(),
        new THREE.Vector3(spawn.position.x, spawn.position.y, spawn.position.z),
        new THREE.Quaternion(spawn.rotation.x, spawn.rotation.y, spawn.rotation.z, spawn.rotation.w),
        0
      );
      this.racers.push(entity);
    }

    this.ui.hud.setTrack(this.track);
    this.cameraManager.snapNextFrame();
    this.recorder.reset();
    this.fixedLoop.reset();
    this.simTimeSec = 0;
  }

  private startSession(): void {
    const cfg = this.session.config;
    const aiCount = cfg.mode === 'race' ? cfg.aiCount : 0;
    this.buildWorld(cfg.circuitId, aiCount);

    this.ui.menus.hideMainMenu();
    this.ui.menus.hidePause();
    this.ui.menus.hideResults();
    this.ui.menus.hideSettings();
    this.ui.hud.setVisible(true);

    this.cameraManager.setMode('tcam');
    this.cameraManager.snapNextFrame();
    this.session.beginCountdown();
    this.input.setDrivingActive(true);
    this.ui.hud.showAlert('GET READY â€” 5 RED LIGHTS', 'info', 1.4);
  }

  private togglePause(): void {
    if (this.session.phase === 'menu' || this.session.phase === 'results') return;
    const next = this.session.togglePause();
    if (next === 'paused') {
      this.input.setDrivingActive(false);
      this.ui.menus.showPause();
    } else {
      this.ui.menus.hidePause();
      this.ui.menus.hideSettings();
      this.input.setDrivingActive(true);
      this.lastFrameMs = performance.now();
    }
  }

  private resumeSession(): void {
    if (this.session.phase !== 'paused') return;
    this.session.togglePause();
    this.ui.menus.hidePause();
    this.ui.menus.hideSettings();
    this.input.setDrivingActive(true);
    this.lastFrameMs = performance.now();
  }

  private returnToMenu(): void {
    this.input.setDrivingActive(false);
    this.session.returnToMenu();
    this.ui.hud.setVisible(false);
    this.ui.menus.hidePause();
    this.ui.menus.hideResults();
    this.ui.menus.hideSettings();
    this.buildWorld(this.session.config.circuitId, 0);
    this.ui.menus.showMainMenu();
  }

  private resetPlayerCarToTrack(): void {
    const player = this.racers[0];
    if (!player || !this.track) return;
    const p = player.physics.body.translation();
    const proj = this.track.projectPoint(p.x, p.z, p.y);
    const resetTf = this.track.getResetTransform(proj.t);
    player.physics.reset(resetTf.position, resetTf.rotation);
    player.timer.invalidateCurrentLap('Car reset');
    this.cameraManager.snapNextFrame();
    this.ui.hud.showAlert('RESET TO TRACK', 'info', 1.2);
  }

  private handleResize(): void {
    this.applyRendererQuality();
    this.cameraManager.resize(window.innerWidth / Math.max(1, window.innerHeight));
  }

  private updateGantryLights(lightsLit: number, lightsOut: boolean): void {
    if (!this.trackVisuals) return;
    const meshes = this.trackVisuals.startLightMeshes;
    for (let i = 0; i < meshes.length; i++) {
      const mat = meshes[i].material as THREE.MeshStandardMaterial;
      const on = !lightsOut && i < lightsLit;
      mat.emissiveIntensity = on ? 3.2 : 0.0;
    }
  }

  private computeStandings(): StandingEntry[] {
    const trackLen = this.track?.totalLengthM ?? 4000;
    const sorted = [...this.racers].sort((a, b) => {
      const finA = a.timer.getFinishTimeMs();
      const finB = b.timer.getFinishTimeMs();
      if (finA !== null && finB !== null) return finA - finB;
      if (finA !== null) return -1;
      if (finB !== null) return 1;
      return b.timer.getTotalDistanceM() - a.timer.getTotalDistanceM();
    });

    const leaderDist = sorted[0]?.timer.getTotalDistanceM() ?? 0;
    const leaderFin = sorted[0]?.timer.getFinishTimeMs() ?? null;

    return sorted.map((r, idx): StandingEntry => {
      const snap = r.timer.getSnapshot();
      const fin = r.timer.getFinishTimeMs();
      let gapText = 'LEADER';
      if (idx > 0) {
        if (leaderFin !== null && fin !== null) {
          gapText = formatDelta(fin - leaderFin);
        } else {
          const dGap = leaderDist - r.timer.getTotalDistanceM();
          gapText = dGap > trackLen ? `+${Math.floor(dGap / trackLen)}L` : `+${(dGap / 55).toFixed(1)}s`;
        }
      }
      const proj = this.track?.projectPoint(
        r.physics.body.translation().x,
        r.physics.body.translation().z
      );
      return {
        id: r.identity.id,
        name: r.identity.shortName,
        team: r.identity.team,
        color: r.identity.primaryColor,
        isPlayer: r.identity.isPlayer,
        position: idx + 1,
        lap: snap.currentLap,
        progress: proj?.t ?? 0,
        totalDistance: r.timer.getTotalDistanceM(),
        bestLapMs: snap.bestLapTimeMs,
        lastLapMs: snap.previousLapTimeMs,
        totalTimeMs: snap.totalSessionTimeMs,
        penaltySeconds: snap.penaltySeconds,
        finished: fin !== null,
        finishTimeMs: fin,
        gapText
      };
    });
  }

  private getDebugSnapshot() {
    const player = this.racers[0];
    const tel = player?.physics.getTelemetry() ?? null;
    const timing = player?.timer.getSnapshot() ?? null;
    const stats = this.fixedLoop.getStats();
    return {
      phase: this.session.phase,
      circuitId: this.currentCircuitId,
      mode: this.session.config.mode,
      cameraMode: this.cameraManager.mode,
      fps: Number(this.fpsSmooth.toFixed(1)),
      physicsMs: Number(stats.avgPhysicsMs.toFixed(3)),
      drawCalls: this.renderer.info.render.calls,
      barrierCount: this.track?.barriers.length ?? 0,
      carCount: this.racers.length,
      speedKmh: tel ? Number(tel.speedKmh.toFixed(1)) : 0,
      gear: tel?.gear ?? 0,
      rpm: tel ? Math.round(tel.rpm) : 0,
      position: tel?.position ?? null,
      offTrack: tel?.offTrack ?? false,
      lap: timing?.currentLap ?? 1,
      lapTimeMs: timing ? Math.round(timing.currentLapTimeMs) : 0,
      bestLapMs: timing?.bestLapTimeMs ?? null
    };
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    if (this.contextLost) return;

    const rawDt = Math.max(0.001, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = nowMs;
    this.fpsSmooth = this.fpsSmooth * 0.92 + (1 / rawDt) * 0.08;

    const phase = this.session.phase;
    const player = this.racers[0];

    // Menu live showcase orbit
    if (phase === 'menu' || phase === 'results') {
      this.menuOrbitAngle += rawDt * 0.14;
      if (player) {
        const p = player.physics.body.translation();
        const r = 9.2;
        this.cameraManager.camera.position.set(
          p.x + Math.cos(this.menuOrbitAngle) * r,
          p.y + 3.0 + Math.sin(this.menuOrbitAngle * 0.7) * 0.5,
          p.z + Math.sin(this.menuOrbitAngle) * r
        );
        this.cameraManager.camera.up.set(0, 1, 0);
        this.cameraManager.camera.lookAt(p.x, p.y + 0.55, p.z);
        this.sunLight.target.position.set(p.x, p.y, p.z);
        this.sunLight.position.set(
          p.x + (this.track?.def.theme.sunPosition[0] ?? 180) * 0.5,
          p.y + 180,
          p.z + (this.track?.def.theme.sunPosition[2] ?? 140) * 0.5
        );
      }
      this.audio.update(player.physics.getTelemetry(), rawDt, false, this.simTimeSec);
      this.reflections?.render();
      return;
    }

    // Paused: render static scene, silence audio, zero physics stepping
    if (phase === 'paused') {
      this.audio.update(player.physics.getTelemetry(), rawDt, false, this.simTimeSec);
      this.reflections?.render();
      return;
    }

    // Countdown / Driving
    const lightsOutThisFrame = this.session.update(rawDt);
    if (lightsOutThisFrame) {
      for (const r of this.racers) r.timer.startSession();
      this.ui.hud.showAlert('LIGHTS OUT â€” GO!', 'info', 1.4);
    }

    const countdown = this.session.getCountdownState();
    this.updateGantryLights(countdown.lightsLit, countdown.lightsOut);

    const holdOnGrid = this.session.phase === 'countdown';
    const allowDrive = this.session.phase === 'driving';
    const isUnlimited = this.session.config.mode === 'practice';
    const strictLimits = this.session.config.mode !== 'practice';

    let lookBack = false;

    const alpha = this.fixedLoop.advance(rawDt, (stepDt) => {
      if (!this.physicsWorld || !this.track) return;

      const allTel = this.racers.map((r) => r.physics.getTelemetry());

      for (let i = 0; i < this.racers.length; i++) {
        const r = this.racers[i];
        const tel = allTel[i];
        const proj = this.track.projectPoint(tel.position.x, tel.position.z, tel.position.y);

        const inp = r.ai
          ? r.ai.computeInput(
              stepDt,
              tel,
              this.track,
              allTel.filter((_, j) => j !== i),
              allowDrive
            )
          : this.input.sample(stepDt, tel.forwardSpeedMs);

        let overtakeEligible = false;
        if (r.identity.isPlayer && this.session.config.mode === 'race' && proj.sample.drsZone && tel.forwardSpeedMs > 10) {
          const lapLength = this.track.totalLengthM;
          const proximity = allTel.some((other, j) => {
            if (j === i) return false;
            let forwardDelta = other.trackProgress - proj.t;
            if (forwardDelta < 0) forwardDelta += 1;
            if (forwardDelta > 0.5) return false;
            const gapSeconds = forwardDelta * lapLength / Math.max(15, tel.forwardSpeedMs);
            return gapSeconds <= 1.0;
          });
          overtakeEligible = proximity;
        }
        if (r.identity.isPlayer) lookBack = inp.lookBack;
        const physicsInput = r.ai && proj.sample.drsZone && Math.abs(inp.steer) < 0.05
          && inp.throttle > 0.2 && tel.forwardSpeedMs > 30
          ? { ...inp, straightMode: true }
          : inp;

        r.physics.step(this.physicsWorld, physicsInput, stepDt, {
          transmission: r.ai ? 'auto' : this.session.config.transmission,
          abs: r.ai ? true : this.session.config.abs,
          tractionControl: r.ai ? true : this.session.config.tractionControl,
          inPitLane: proj.inPitLane,
          drsAvailable: proj.sample.drsZone,
          simTimeSec: this.simTimeSec,
          trackProgress: proj.t,
          lateralOffset: proj.lateralOffset,
          offTrack: proj.offTrack,
          holdOnGrid,
          overtakeEligible
        });

        if (r.identity.isPlayer) {
          const shiftEv = r.physics.consumeShiftEvent();
          if (shiftEv.shifted) {
            this.audio.triggerShift();
          }
        }

        if (allowDrive) {
          const ruleEvents = r.rules.update(
            stepDt,
            proj.offTrack,
            proj.inPitLane,
            tel.forwardSpeedMs,
            DEFAULT_CAR_SPEC.pitSpeedLimitMs,
            r.timer,
            strictLimits
          );
          if (r.identity.isPlayer) {
            for (const ev of ruleEvents) {
              this.ui.hud.showAlert(ev.message, ev.severity, 2.5);
            }
          }

          const lapEvents = r.timer.update(proj.t, stepDt * 1000, isUnlimited);
          if (r.identity.isPlayer) {
            for (const ev of lapEvents) {
              if (ev.type === 'lap' && ev.lapRecord) {
                if (ev.lapRecord.valid) {
                  saveBestLap(
                    this.currentCircuitId,
                    ev.lapRecord.timeMs,
                    ev.lapRecord.sectorTimesMs
                  );
                  this.ui.hud.showAlert(
                    `LAP ${ev.lapRecord.lapNumber} · ${formatLapTime(ev.lapRecord.timeMs)}`,
                    'info',
                    2.6
                  );
                } else {
                  this.ui.hud.showAlert(
                    `LAP ${ev.lapRecord.lapNumber} INVALID (${ev.lapRecord.invalidationReason ?? 'LIMIT'})`,
                    'warn',
                    2.6
                  );
                }
                if (ev.sessionFinished) {
                  this.session.finish();
                  this.input.setDrivingActive(false);
                  this.ui.hud.setVisible(false);
                  this.ui.menus.showResults(
                    r.timer.getSnapshot(),
                    this.session.config.mode,
                    this.computeStandings()
                  );
                }
              }
            }
          }
        }
      }

      this.physicsWorld.step(stepDt);
      const player = this.racers.find(r => r.identity.isPlayer);
      if (allowDrive && player && this.recorder.isDue(this.simTimeSec)) this.recorder.record(this.simTimeSec, player.physics.getTelemetry());
      this.simTimeSec += stepDt;
    });

    // Sync interpolated transforms to 3D car meshes
    const carPositions: Array<{ x: number; z: number; color: string; isPlayer: boolean }> = [];
    for (const r of this.racers) {
      r.physics.getInterpolatedTransform(alpha, _interpPos, _interpQuat);
      const tel = r.physics.getTelemetry();
      r.mesh.syncFromTelemetry(tel, _interpPos, _interpQuat, this.simTimeSec);
      carPositions.push({
        x: _interpPos.x,
        z: _interpPos.z,
        color: r.identity.primaryColor,
        isPlayer: r.identity.isPlayer
      });
    }

    // Update camera & shadow frustum following player car
    player.physics.getInterpolatedTransform(alpha, _interpPos, _interpQuat);
    const playerTel = player.physics.getTelemetry();
    this.cameraManager.update(
      rawDt,
      _interpPos,
      _interpQuat,
      playerTel,
      this.track,
      lookBack,
      this.settings.cameraShake,
      this.simTimeSec
    );

    if (this.settings.shadows) {
      const sp = this.track?.def.theme.sunPosition ?? [180, 260, 140];
      this.sunLight.target.position.copy(_interpPos);
      this.sunLight.position.set(_interpPos.x + sp[0] * 0.45, _interpPos.y + sp[1] * 0.65, _interpPos.z + sp[2] * 0.45);
    }

    this.audio.update(playerTel, rawDt, allowDrive || holdOnGrid, this.simTimeSec);

    if (this.session.phase === 'driving' || this.session.phase === 'countdown') {
      this.ui.hud.update({
        dt: rawDt,
        tel: playerTel,
        timing: player.timer.getSnapshot(),
        mode: this.session.config.mode,
        cameraMode: this.cameraManager.mode,
        tvLabel: this.cameraManager.getActiveTvLabel(),
        countdown,
        standings: this.session.config.mode === 'race' ? this.computeStandings() : [],
        carPositions,
        fps: this.fpsSmooth,
        muted: this.settings.muted,
        showMinimap: this.settings.showMinimap,
        showTelemetry: this.settings.showTelemetry
      });
    }

    this.reflections?.render();
  };

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResizeBound);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    window.removeEventListener('pointerdown', this.onGestureBound);
    window.removeEventListener('keydown', this.onGestureBound);
    this.clearWorld();
    this.input.dispose();
    this.audio.dispose();
    this.ui.dispose();
    this.reflections?.dispose();
    this.environmentTexture?.dispose();
    this.environmentTexture = null;
    this.renderer.dispose();
  }
}
