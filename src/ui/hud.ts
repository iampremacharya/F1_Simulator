import { FlowViewer } from './flowViewer.ts';
import { formatDelta, formatLapTime } from '../core/math.ts';
import type {
  CameraMode,
  SessionMode,
  StandingEntry,
  TimingSnapshot,
  VehicleTelemetry
} from '../core/types.ts';
import { CAMERA_LABELS } from '../cameras/cameraManager.ts';
import type { BuiltTrack } from '../track/trackBuilder.ts';
import type { CountdownState } from '../gameplay/sessionManager.ts';

export interface HudCallbacks {
  onCycleCamera: () => void;
  onResetCar: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
}

export class RacingHud {
  readonly element: HTMLDivElement;
  private readonly flow = new FlowViewer();

  private readonly lapBadgeEl: HTMLElement;
  private readonly modeBadgeEl: HTMLElement;
  private readonly curTimeEl: HTMLElement;
  private readonly prevTimeEl: HTMLElement;
  private readonly bestTimeEl: HTMLElement;
  private readonly sectorEls: [HTMLElement, HTMLElement, HTMLElement];
  private readonly deltaEl: HTMLElement;
  private readonly lightsBoxEl: HTMLElement;
  private readonly lightLampEls: HTMLElement[] = [];
  private readonly lightsLabelEl: HTMLElement;
  private readonly alertEl: HTMLElement;
  private readonly cameraBtnEl: HTMLButtonElement;
  private readonly muteBtnEl: HTMLButtonElement;
  private readonly fpsEl: HTMLElement;
  private readonly minimapBoxEl: HTMLElement;
  private readonly minimapSvgEl: SVGSVGElement;
  private readonly minimapDotsGroup: SVGGElement;
  private readonly standingsBoxEl: HTMLElement;
  private readonly telemetryPodEl: HTMLElement;
  private readonly rpmLeds: HTMLElement[] = [];
  private readonly speedEl: HTMLElement;
  private readonly gearEl: HTMLElement;
  private readonly rpmTextEl: HTMLElement;
  private readonly thrBarEl: HTMLElement;
  private readonly brkBarEl: HTMLElement;
  private readonly drsChipEl: HTMLElement;
  private readonly absChipEl: HTMLElement;
  private readonly tcChipEl: HTMLElement;
  private readonly pitChipEl: HTMLElement;
  private readonly surfaceEl: HTMLElement;

  private trackPathPoints: Array<{ x: number; z: number }> = [];
  private minimapBounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100, scale: 1, offX: 0, offY: 0 };
  private alertTimer = 0;

  constructor(callbacks: HudCallbacks) {
    this.element = document.createElement('div');
    this.element.className = 'hud-layer hidden';
    this.element.innerHTML = `
      <div class="hud-top-left">
        <div class="hud-card">
          <div class="hud-timing-top">
            <span class="hud-lap-badge" data-el="lap-badge">LAP 1 / 3</span>
            <span class="hud-lap-badge" style="color:#9aa7b8" data-el="mode-badge">TIME TRIAL</span>
            <span class="hud-current-time" data-el="cur-time">0:00.000</span>
          </div>
          <div class="hud-sub-times">
            <span>PREV<strong data-el="prev-time">--:--.---</strong></span>
            <span>BEST<strong data-el="best-time">--:--.---</strong></span>
            <span>Î”<strong data-el="delta">--.---</strong></span>
          </div>
          <div class="hud-sectors">
            <div class="sector-pill" data-el="s0">S1</div>
            <div class="sector-pill" data-el="s1">S2</div>
            <div class="sector-pill" data-el="s2">S3</div>
          </div>
        </div>
      </div>

      <div class="hud-top-center">
        <div class="start-lights-box hidden" data-el="lights-box">
          <div class="lights-row" data-el="lights-row">
            <div class="light-lamp"></div>
            <div class="light-lamp"></div>
            <div class="light-lamp"></div>
            <div class="light-lamp"></div>
            <div class="light-lamp"></div>
          </div>
          <div class="lights-label" data-el="lights-label">HOLD BRAKE</div>
        </div>
        <div class="hud-alert hidden" data-el="alert"></div>
      </div>

      <div class="hud-top-right">
        <div class="hud-meta-bar">
          <span class="meta-pill" data-el="fps">-- FPS</span>
          <button type="button" class="meta-pill" data-el="mute-btn">SFX ON</button>
          <button type="button" class="meta-pill" data-el="flow-btn">FLOW</button>
          <button type="button" class="meta-pill" data-el="cam-btn">[C] T-CAM</button>
        </div>
        <div class="minimap-box" data-el="minimap-box">
          <svg viewBox="0 0 140 100" width="100%" height="100%" data-el="minimap-svg">
            <path data-el="minimap-path" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>
            <g data-el="minimap-dots"></g>
          </svg>
        </div>
        <div class="hud-card standings-box hidden" data-el="standings-box"></div>
      </div>

      <div class="hud-bottom-left">
        <button type="button" class="btn btn-sm" data-el="reset-btn"><span class="kbd">R</span>Reset</button>
        <button type="button" class="btn btn-sm" data-el="pause-btn"><span class="kbd">ESC</span>Pause</button>
      </div>

      <div class="hud-bottom-right">
        <div class="telemetry-pod" data-el="tel-pod">
          <div class="rpm-strip" data-el="rpm-strip"></div>
          <div class="tel-main">
            <div class="speed-block">
              <div class="speed-val" data-el="speed">0</div>
              <div class="speed-unit">KM/H · <span data-el="rpm-text">3800</span> RPM</div>
            </div>
            <div class="gear-box" data-el="gear">1</div>
          </div>
          <div class="pedal-bars" style="margin-top:0.52rem">
            <div class="bar-row"><span>THR</span><div class="bar-track"><div class="bar-fill-thr" data-el="thr-bar" style="width:0%"></div></div></div>
            <div class="bar-row"><span>BRK</span><div class="bar-track"><div class="bar-fill-brk" data-el="brk-bar" style="width:0%"></div></div></div>
          </div>
          <div class="hybrid-readout">
            <span>ERS <strong data-el="ers-charge">50%</strong></span>
            <div class="hybrid-track"><div data-el="ers-bar"></div></div>
            <span data-el="ers-power">STANDBY</span>
          </div>
          <div class="tire-readout">
            <span>TYRE °C</span>
            <strong data-el="tyre-fl">92</strong><strong data-el="tyre-fr">92</strong>
            <strong data-el="tyre-rl">92</strong><strong data-el="tyre-rr">92</strong>
          </div>
          <div class="tel-flags">
            <span class="flag-chip" data-el="chip-drs">AERO</span>
            <span class="flag-chip" data-el="chip-overtake">OVR</span>
            <span class="flag-chip" data-el="chip-abs">ABS</span>
            <span class="flag-chip" data-el="chip-tc">TC</span>
            <span class="flag-chip" data-el="chip-pit">PIT</span>
            <span style="color:#9aa7b8;text-transform:uppercase" data-el="surface">ASPHALT</span>
          </div>
        </div>
      </div>
    `;

    const q = <T extends Element>(sel: string) => this.element.querySelector(`[data-el="${sel}"]`) as T;
    this.lapBadgeEl = q('lap-badge');
    this.modeBadgeEl = q('mode-badge');
    this.curTimeEl = q('cur-time');
    this.prevTimeEl = q('prev-time');
    this.bestTimeEl = q('best-time');
    this.sectorEls = [q('s0'), q('s1'), q('s2')];
    this.deltaEl = q('delta');
    this.lightsBoxEl = q('lights-box');
    this.lightsLabelEl = q('lights-label');
    this.alertEl = q('alert');
    this.cameraBtnEl = q('cam-btn');
    this.muteBtnEl = q('mute-btn');
    this.fpsEl = q('fps');
    this.minimapBoxEl = q('minimap-box');
    this.minimapSvgEl = q('minimap-svg');
    this.minimapDotsGroup = q('minimap-dots');
    this.standingsBoxEl = q('standings-box');
    this.telemetryPodEl = q('tel-pod');
    this.speedEl = q('speed');
    this.gearEl = q('gear');
    this.rpmTextEl = q('rpm-text');
    this.thrBarEl = q('thr-bar');
    this.brkBarEl = q('brk-bar');
    this.drsChipEl = q('chip-drs');
    this.absChipEl = q('chip-abs');
    this.tcChipEl = q('chip-tc');
    this.pitChipEl = q('chip-pit');
    this.surfaceEl = q('surface');

    const row = q('lights-row');
    row.querySelectorAll('.light-lamp').forEach((el) => this.lightLampEls.push(el as HTMLElement));

    const strip = q('rpm-strip');
    for (let i = 0; i < 15; i++) {
      const led = document.createElement('div');
      led.className = 'rpm-led';
      strip.appendChild(led);
      this.rpmLeds.push(led);
    }

    this.element.append(this.flow.element);
    q('flow-btn').addEventListener('click', () => this.flow.toggle());
    this.cameraBtnEl.addEventListener('click', () => callbacks.onCycleCamera());
    this.muteBtnEl.addEventListener('click', () => callbacks.onToggleMute());
    q('reset-btn').addEventListener('click', () => callbacks.onResetCar());
    q('pause-btn').addEventListener('click', () => callbacks.onTogglePause());
  }

  setVisible(visible: boolean): void {
    this.element.classList.toggle('hidden', !visible);
    if (!visible) this.flow.close();
  }

  setTrack(track: BuiltTrack): void {
    this.trackPathPoints = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < track.samples.length; i += 4) {
      const p = track.samples[i].pos;
      this.trackPathPoints.push({ x: p.x, z: p.z });
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxZ - minZ);
    const scale = Math.min(120 / w, 82 / h);
    const offX = (140 - w * scale) * 0.5;
    const offY = (100 - h * scale) * 0.5;
    this.minimapBounds = { minX, maxX, minZ, maxZ, scale, offX, offY };

    const d = this.trackPathPoints
      .map((pt, i) => {
        const sx = (pt.x - minX) * scale + offX;
        const sy = (pt.z - minZ) * scale + offY;
        return `${i === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
      })
      .join(' ') + ' Z';
    const pathEl = this.minimapSvgEl.querySelector('[data-el="minimap-path"]');
    if (pathEl) pathEl.setAttribute('d', d);
  }

  showAlert(message: string, severity: 'info' | 'warn' | 'penalty' = 'warn', durationSec = 2.6): void {
    this.alertEl.textContent = message;
    this.alertEl.className = `hud-alert ${severity}`;
    this.alertTimer = durationSec;
  }

  update(params: {
    dt: number;
    tel: VehicleTelemetry;
    timing: TimingSnapshot;
    mode: SessionMode;
    cameraMode: CameraMode;
    tvLabel: string;
    countdown: CountdownState;
    standings: StandingEntry[];
    carPositions: Array<{ x: number; z: number; color: string; isPlayer: boolean }>;
    fps: number;
    muted: boolean;
    showMinimap: boolean;
    showTelemetry: boolean;
  }): void {
    if (this.alertTimer > 0) {
      this.alertTimer -= params.dt;
      if (this.alertTimer <= 0) {
        this.alertEl.classList.add('hidden');
      }
    }

    const { tel, timing, mode, countdown } = params;
    this.flow.update(params.dt, tel.speedMs);

    // Timing block
    this.lapBadgeEl.textContent =
      mode === 'practice' ? `LAP ${timing.currentLap}` : `LAP ${Math.min(timing.currentLap, timing.totalLaps)} / ${timing.totalLaps}`;
    this.modeBadgeEl.textContent = mode === 'time_trial' ? 'TIME TRIAL' : mode === 'practice' ? 'PRACTICE' : 'RACE';
    this.curTimeEl.textContent = formatLapTime(timing.currentLapTimeMs);
    this.curTimeEl.classList.toggle('invalid', !timing.lapValid);
    this.prevTimeEl.textContent = formatLapTime(timing.previousLapTimeMs);
    this.bestTimeEl.textContent = formatLapTime(timing.bestLapTimeMs);
    this.deltaEl.textContent = formatDelta(timing.lastSectorSplitDeltaMs);
    this.deltaEl.style.color =
      timing.lastSectorSplitDeltaMs === null
        ? ''
        : timing.lastSectorSplitDeltaMs <= 0
          ? '#4ade80'
          : '#fb7185';

    for (let i = 0; i < 3; i++) {
      const se = this.sectorEls[i];
      const st = timing.currentSectorTimesMs[i];
      se.className = 'sector-pill';
      if (st !== null) {
        se.classList.add('done');
        se.textContent = `S${i + 1} ${(st / 1000).toFixed(2)}`;
      } else if (timing.currentSector === i) {
        se.classList.add('active');
        se.textContent = `S${i + 1}`;
      } else {
        se.textContent = `S${i + 1}`;
      }
    }

    // Start lights
    const showLights = countdown.lightsLit > 0 || countdown.goBannerTimerSec > 0;
    this.lightsBoxEl.classList.toggle('hidden', !showLights);
    if (showLights) {
      for (let i = 0; i < 5; i++) {
        this.lightLampEls[i].classList.toggle('lit', !countdown.lightsOut && i < countdown.lightsLit);
      }
      this.lightsLabelEl.textContent = countdown.label;
      this.lightsLabelEl.style.color = countdown.lightsOut ? '#4ade80' : '#f3f6fb';
    }

    // Meta bar
    this.fpsEl.textContent = `${Math.round(params.fps)} FPS`;
    this.muteBtnEl.textContent = params.muted ? 'MUTED' : 'SFX ON';
    this.cameraBtnEl.textContent =
      params.cameraMode === 'trackside' && params.tvLabel
        ? `[C] TV · ${params.tvLabel.toUpperCase()}`
        : `[C] ${CAMERA_LABELS[params.cameraMode]}`;

    // Minimap
    this.minimapBoxEl.classList.toggle('hidden', !params.showMinimap);
    if (params.showMinimap) {
      const { minX, minZ, scale, offX, offY } = this.minimapBounds;
      this.minimapDotsGroup.innerHTML = params.carPositions
        .map((c) => {
          const sx = (c.x - minX) * scale + offX;
          const sy = (c.z - minZ) * scale + offY;
          const r = c.isPlayer ? 4.8 : 3.4;
          const stroke = c.isPlayer ? '#fff' : '#0b0f17';
          return `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${r}" fill="${c.color}" stroke="${stroke}" stroke-width="1.2"/>`;
        })
        .join('');
    }

    // Standings (race mode)
    const showStandings = mode === 'race' && params.standings.length > 1;
    this.standingsBoxEl.classList.toggle('hidden', !showStandings);
    if (showStandings) {
      this.standingsBoxEl.innerHTML = params.standings
        .map(
          (s) => `
          <div class="standings-row ${s.isPlayer ? 'player' : ''}">
            <span>P${s.position}</span>
            <span class="swatch" style="background:${s.color}"></span>
            <span>${s.name}</span>
            <span>${s.gapText}</span>
          </div>`
        )
        .join('');
    }

    // Telemetry pod
    this.telemetryPodEl.classList.toggle('hidden', !params.showTelemetry);
    if (params.showTelemetry) {
      const charge = Math.round(tel.hybridEnergyJ / 4e6 * 100);
      this.element.querySelector('[data-el="ers-charge"]')!.textContent = `${charge}%`;
      (this.element.querySelector('[data-el="ers-bar"]') as HTMLElement).style.width = `${charge}%`;
      this.element.querySelector('[data-el="ers-power"]')!.textContent =
        tel.hybridRecoveryW > 1000 ? `REGEN ${Math.round(tel.hybridRecoveryW / 1000)} kW` :
        tel.hybridDeployW > 1000 ? `DEPLOY ${Math.round(tel.hybridDeployW / 1000)} kW` : 'STANDBY';
      const tireIds = ['fl', 'fr', 'rl', 'rr'];
      for (let i = 0; i < 4; i++) {
        const el = this.element.querySelector(`[data-el="tyre-${tireIds[i]}"]`)! as HTMLElement;
        const temp = tel.wheels[i].treadTempC;
        el.textContent = `${Math.round(temp)}`;
        el.style.color = temp > 115 ? '#fb7185' : temp < 65 ? '#7dd3fc' : '#86efac';
        el.title = `${tireIds[i].toUpperCase()} · wear ${Math.round(tel.wheels[i].tireWear * 100)}%`;
      }
      this.speedEl.textContent = `${Math.round(tel.speedKmh)}`;
      this.gearEl.textContent = tel.gear === -1 ? 'R' : tel.gear === 0 ? 'N' : `${tel.gear}`;
      this.rpmTextEl.textContent = `${Math.round(tel.rpm)}`;
      this.thrBarEl.style.width = `${Math.round(tel.throttle * 100)}%`;
      this.brkBarEl.style.width = `${Math.round(tel.brake * 100)}%`;

      const frac = Math.max(0, Math.min(1, (tel.rpm - 5500) / (tel.maxRpm - 5500)));
      const lit = Math.round(frac * 15);
      for (let i = 0; i < 15; i++) {
        const el = this.rpmLeds[i];
        if (i < lit) {
          el.className = 'rpm-led ' + (i < 6 ? 'green' : i < 10 ? 'amber' : i < 13 ? 'red' : 'blue');
        } else {
          el.className = 'rpm-led';
        }
      }

      this.drsChipEl.className = 'flag-chip' + (tel.drsActive ? ' on-drs' : '');
      this.drsChipEl.textContent = tel.drsActive ? 'STRAIGHT' : 'AERO';
      const overtakeChip = this.element.querySelector('[data-el="chip-overtake"]') as HTMLElement;
      overtakeChip.className = 'flag-chip' + (tel.overtakeActive ? ' on-drs' : tel.overtakeAvailable ? ' on-warn' : '');
      overtakeChip.textContent = tel.overtakeActive ? 'OVERTAKE' : tel.overtakeAvailable ? 'OVR READY' : 'F OVR';
      this.absChipEl.className = 'flag-chip' + (tel.absActive ? ' on-warn' : '');
      this.tcChipEl.className = 'flag-chip' + (tel.tcActive ? ' on-warn' : '');
      this.pitChipEl.className = 'flag-chip' + (tel.pitLimiterActive || tel.inPitLane ? ' on-pit' : '');
      this.surfaceEl.textContent = tel.surface.toUpperCase();
    }
  }
}
