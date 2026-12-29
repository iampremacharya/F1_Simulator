import { formatLapTime } from '../core/math.ts';
import type {
  CollisionTestResult,
  KeyBindings,
  SessionConfig,
  SessionMode,
  StandingEntry,
  TimingSnapshot,
  UserSettings
} from '../core/types.ts';
import { CIRCUITS } from '../track/circuits/index.ts';
import { loadBestLap } from '../core/storage.ts';

export interface MenuCallbacks {
  onConfigChange: (config: SessionConfig) => void;
  onStartSession: () => void;
  onResume: () => void;
  onRestart: () => void;
  onResetCar: () => void;
  onReturnToMenu: () => void;
  onSettingsChange: (settings: UserSettings) => void;
  onCaptureKey: (action: keyof KeyBindings, onDone: () => void) => void;
  onExportTelemetry: () => void;
  onRunCollisionLab: () => Promise<CollisionTestResult[]>;
}

const KEY_LABELS: Array<{ key: keyof KeyBindings; label: string }> = [
  { key: 'accelerate', label: 'Accelerate' },
  { key: 'brake', label: 'Brake / Reverse' },
  { key: 'steerLeft', label: 'Steer Left' },
  { key: 'steerRight', label: 'Steer Right' },
  { key: 'handbrake', label: 'Handbrake' },
  { key: 'shiftUp', label: 'Shift Up' },
  { key: 'shiftDown', label: 'Shift Down' },
  { key: 'changeCamera', label: 'Change Camera' },
  { key: 'lookBack', label: 'Look Back' },
  { key: 'overtake', label: 'ERS Overtake' },
  { key: 'straightMode', label: 'Straight Line Mode' },
  { key: 'resetCar', label: 'Reset Car' },
  { key: 'pause', label: 'Pause / Menu' }
];

export class MenuScreens {
  readonly mainMenuEl = document.createElement('div');
  readonly pauseEl = document.createElement('div');
  readonly resultsEl = document.createElement('div');
  readonly settingsEl = document.createElement('div');
  readonly labModalEl = document.createElement('div');

  private activeSettingsTab: 'controls' | 'graphics' | 'audio' = 'controls';
  private capturingKey: keyof KeyBindings | null = null;
  private config: SessionConfig;
  private settings: UserSettings;
  private readonly cb: MenuCallbacks;

  constructor(config: SessionConfig, settings: UserSettings, cb: MenuCallbacks) {
    this.config = { ...config };
    this.settings = settings;
    this.cb = cb;

    this.mainMenuEl.className = 'menu-backdrop';
    this.pauseEl.className = 'modal-overlay hidden';
    this.resultsEl.className = 'modal-overlay hidden';
    this.settingsEl.className = 'modal-overlay hidden';
    this.labModalEl.className = 'modal-overlay hidden';

    this.renderMainMenu();
    this.renderPause();
  }

  syncState(config: SessionConfig, settings: UserSettings): void {
    this.config = { ...config };
    this.settings = settings;
    this.renderMainMenu();
    if (!this.settingsEl.classList.contains('hidden')) {
      this.renderSettings();
    }
  }

  showMainMenu(): void {
    this.renderMainMenu();
    this.mainMenuEl.classList.remove('hidden');
    this.pauseEl.classList.add('hidden');
    this.resultsEl.classList.add('hidden');
  }

  hideMainMenu(): void {
    this.mainMenuEl.classList.add('hidden');
  }

  showPause(): void {
    this.pauseEl.classList.remove('hidden');
  }

  hidePause(): void {
    this.pauseEl.classList.add('hidden');
  }

  showSettings(): void {
    this.renderSettings();
    this.settingsEl.classList.remove('hidden');
  }

  hideSettings(): void {
    this.capturingKey = null;
    this.settingsEl.classList.add('hidden');
  }

  showResults(timing: TimingSnapshot, mode: SessionMode, standings: StandingEntry[]): void {
    const validLaps = timing.lapHistory.filter((l) => l.valid);
    const winnerBanner =
      mode === 'race' && standings.length > 0
        ? `FINISHED P${standings.find((s) => s.isPlayer)?.position ?? 1} / ${standings.length}`
        : `BEST LAP: ${formatLapTime(timing.bestLapTimeMs)}`;

    const standingsHtml =
      mode === 'race' && standings.length > 1
        ? `
          <div class="section-label" style="margin-top:0.8rem">Race Classification</div>
          <table class="results-table">
            <thead><tr><th>Pos</th><th>Driver</th><th>Team</th><th>Best</th><th>Pen</th><th>Gap</th></tr></thead>
            <tbody>
              ${standings
                .map(
                  (s) => `<tr style="${s.isPlayer ? 'color:#fff;font-weight:700;background:rgba(225,29,72,0.16)' : ''}">
                    <td>P${s.position}</td>
                    <td>${s.name}</td>
                    <td>${s.team}</td>
                    <td>${formatLapTime(s.bestLapMs)}</td>
                    <td>${s.penaltySeconds > 0 ? `+${s.penaltySeconds}s` : 'â€”'}</td>
                    <td>${s.gapText}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>`
        : '';

    this.resultsEl.innerHTML = `
      <div class="modal-box">
        <div class="modal-header">
          <div>
            <div class="section-label" style="margin-bottom:0.15rem">Session Complete</div>
            <div class="modal-title">${winnerBanner}</div>
          </div>
          <div style="font-family:var(--font-mono);color:var(--text-dim);font-size:0.85rem">
            ${validLaps.length} valid / ${timing.lapHistory.length} laps
            ${timing.penaltySeconds > 0 ? ` · <span style="color:#fb7185">+${timing.penaltySeconds}s penalty</span>` : ''}
          </div>
        </div>
        ${standingsHtml}
        <div class="section-label" style="margin-top:1rem">Lap History</div>
        <table class="results-table">
          <thead><tr><th>Lap</th><th>Time</th><th>S1</th><th>S2</th><th>S3</th><th>Status</th></tr></thead>
          <tbody>
            ${
              timing.lapHistory.length === 0
                ? '<tr><td colspan="6" style="color:#9aa7b8">No completed laps recorded.</td></tr>'
                : timing.lapHistory
                    .map(
                      (l) => `<tr>
                        <td>${l.lapNumber}</td>
                        <td>${formatLapTime(l.timeMs)}</td>
                        <td>${(l.sectorTimesMs[0] / 1000).toFixed(3)}</td>
                        <td>${(l.sectorTimesMs[1] / 1000).toFixed(3)}</td>
                        <td>${(l.sectorTimesMs[2] / 1000).toFixed(3)}</td>
                        <td class="${l.valid ? 'badge-pass' : 'badge-fail'}">${l.valid ? 'VALID' : 'INVALID'}</td>
                      </tr>`
                    )
                    .join('')
            }
          </tbody>
        </table>
        <div style="display:flex;gap:0.6rem;justify-content:flex-end;margin-top:1.25rem">
          <button type="button" class="btn" data-act="export">Export CSV</button>
          <button type="button" class="btn" data-act="menu">Main Menu</button>
          <button type="button" class="btn btn-primary" data-act="restart">Drive Again</button>
        </div>
      </div>
    `;
    this.resultsEl.querySelector('[data-act="export"]')?.addEventListener('click', () => this.cb.onExportTelemetry());
    this.resultsEl.querySelector('[data-act="menu"]')?.addEventListener('click', () => {
      this.resultsEl.classList.add('hidden');
      this.cb.onReturnToMenu();
    });
    this.resultsEl.querySelector('[data-act="restart"]')?.addEventListener('click', () => {
      this.resultsEl.classList.add('hidden');
      this.cb.onRestart();
    });
    this.resultsEl.classList.remove('hidden');
  }

  hideResults(): void {
    this.resultsEl.classList.add('hidden');
  }

  private async openCollisionLab(): Promise<void> {
    this.labModalEl.classList.remove('hidden');
    this.labModalEl.innerHTML = `
      <div class="modal-box">
        <div class="modal-header">
          <div class="modal-title">M1 Collision Laboratory</div>
          <button type="button" class="btn btn-sm" data-act="close">Close</button>
        </div>
        <p style="color:var(--text-dim);font-size:0.86rem">Running 10 live Rapier 3D rigid-body &amp; CCD barrier collision tests in the browserâ€¦</p>
      </div>
    `;
    this.labModalEl.querySelector('[data-act="close"]')?.addEventListener('click', () => {
      this.labModalEl.classList.add('hidden');
    });

    const results = await this.cb.onRunCollisionLab();
    const passCount = results.filter((r) => r.passed).length;

    this.labModalEl.innerHTML = `
      <div class="modal-box">
        <div class="modal-header">
          <div>
            <div class="section-label" style="margin-bottom:0.15rem">Live In-Browser Rapier 3D Verification</div>
            <div class="modal-title">Collision Lab â€” ${passCount} / ${results.length} PASSED</div>
          </div>
          <button type="button" class="btn btn-sm" data-act="close">Close</button>
        </div>
        <table class="results-table">
          <thead><tr><th>#</th><th>Test Case</th><th>vâ‚€</th><th>Clear</th><th>Pen</th><th>Max Y</th><th>Result</th></tr></thead>
          <tbody>
            ${results
              .map(
                (r) => `<tr>
                  <td>${r.id}</td>
                  <td>${r.name}<div style="font-family:var(--font-body);font-size:0.68rem;color:#9aa7b8">${r.notes}</div></td>
                  <td>${r.initialSpeedKmh}</td>
                  <td>${r.minBarrierClearanceM}m</td>
                  <td>${r.maxPenetrationM}m</td>
                  <td>${r.maxVerticalLaunchM}m</td>
                  <td class="${r.passed ? 'badge-pass' : 'badge-fail'}">${r.passed ? 'PASS' : 'FAIL'}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
    this.labModalEl.querySelector('[data-act="close"]')?.addEventListener('click', () => {
      this.labModalEl.classList.add('hidden');
    });
  }

  private renderMainMenu(): void {
    const circuitCards = CIRCUITS.map((c) => {
      const selected = this.config.circuitId === c.id;
      const pb = loadBestLap(c.id);
      return `
        <button type="button" class="circuit-card ${selected ? 'selected' : ''}" data-circuit="${c.id}">
          <div class="circuit-tag">${c.styleTag}</div>
          <div class="circuit-name">${c.name}</div>
          <div class="circuit-meta">${c.turnCount} turns · PB ${pb ? formatLapTime(pb.timeMs) : '--:--.---'}</div>
        </button>
      `;
    }).join('');

    const isRace = this.config.mode === 'race';
    const circuit = CIRCUITS.find((c) => c.id === this.config.circuitId) ?? CIRCUITS[0];
    const xs = circuit.controlPoints.map((p) => p.x);
    const zs = circuit.controlPoints.map((p) => p.z);
    const minX = Math.min(...xs), minZ = Math.min(...zs);
    const width = Math.max(...xs) - minX, height = Math.max(...zs) - minZ;
    const scale = Math.min(164 / width, 98 / height);
    const mapPath = circuit.controlPoints.map((p, i) =>
      `${i === 0 ? 'M' : 'L'} ${(14 + (p.x - minX) * scale).toFixed(1)} ${(14 + (p.z - minZ) * scale).toFixed(1)}`
    ).join(' ') + ' Z';
    this.mainMenuEl.innerHTML = `
      <div class="menu-header">
        <div class="brand-mark">
          <div class="brand-title">APEX <span>GP</span></div>
          <div class="brand-sub">Grand Prix Racing Simulator</div>
        </div>
        <div style="display:flex;gap:0.5rem">
          <button type="button" class="btn btn-sm" data-act="lab">Collision Lab</button>
          <button type="button" class="btn btn-sm" data-act="settings">Settings</button>
        </div>
      </div>

      <div class="menu-grid">
        <div class="panel-card">
          <div class="section-label">Select Circuit</div>
          <div class="circuit-list">${circuitCards}</div>

          <div class="section-label">Session Mode</div>
          <div class="segmented">
            <button type="button" class="seg-btn ${this.config.mode === 'time_trial' ? 'active' : ''}" data-mode="time_trial">Time Trial</button>
            <button type="button" class="seg-btn ${this.config.mode === 'practice' ? 'active' : ''}" data-mode="practice">Practice</button>
            <button type="button" class="seg-btn ${this.config.mode === 'race' ? 'active' : ''}" data-mode="race">Race vs AI</button>
          </div>

          <div class="config-row">
            <div class="field">
              <label>Laps <strong>${this.config.mode === 'practice' ? 'âˆž' : this.config.laps}</strong></label>
              <input type="range" min="1" max="10" step="1" value="${this.config.laps}" data-input="laps" ${this.config.mode === 'practice' ? 'disabled' : ''}/>
            </div>
            <div class="field">
              <label>${isRace ? 'AI Opponents' : 'Transmission'} <strong>${isRace ? this.config.aiCount : this.config.transmission.toUpperCase()}</strong></label>
              ${
                isRace
                  ? `<input type="range" min="1" max="5" step="1" value="${this.config.aiCount}" data-input="aiCount"/>`
                  : `<button type="button" class="btn btn-sm" data-act="toggle-trans">${this.config.transmission === 'auto' ? 'Automatic' : 'Manual (E/Q)'}</button>`
              }
            </div>
          </div>

          ${
            isRace
              ? `<div class="config-row">
                   <div class="field">
                     <label>AI Pace <strong>${Math.round(this.config.aiDifficulty * 100)}%</strong></label>
                     <input type="range" min="0.72" max="1.02" step="0.02" value="${this.config.aiDifficulty}" data-input="aiDiff"/>
                   </div>
                   <div class="field">
                     <label>Transmission</label>
                     <button type="button" class="btn btn-sm" data-act="toggle-trans">${this.config.transmission === 'auto' ? 'Automatic' : 'Manual (E/Q)'}</button>
                   </div>
                 </div>`
              : ''
          }

          <div class="toggle-grid">
            <button type="button" class="chip ${this.config.abs ? 'on' : ''}" data-act="toggle-abs">ABS ${this.config.abs ? 'ON' : 'OFF'}</button>
            <button type="button" class="chip ${this.config.tractionControl ? 'on' : ''}" data-act="toggle-tc">Traction Control ${this.config.tractionControl ? 'ON' : 'OFF'}</button>
          </div>

          <div class="menu-actions">
            <button type="button" class="btn btn-primary" data-act="start">Start Session</button>
          </div>
        </div>
        <div class="circuit-brief">
          <div class="brief-eyebrow"><span class="brief-dot"></span> Circuit briefing</div>
          <div class="brief-content">
            <div><div class="brief-title">${circuit.name}</div><div class="brief-country">${circuit.country}</div></div>
            <svg class="brief-map" viewBox="0 0 192 126" aria-label="Circuit layout">
              <path d="${mapPath}" fill="none" stroke="rgba(0,0,0,0.45)" stroke-width="10" stroke-linejoin="round"/>
              <path d="${mapPath}" fill="none" stroke="#f2f5f9" stroke-width="3.5" stroke-linejoin="round"/>
            </svg>
          </div>
          <p class="brief-description">${circuit.description}</p>
          <div class="brief-stats"><span><strong>${circuit.turnCount}</strong> Turns</span><span><strong>${Math.round(circuit.targetLapSec)}s</strong> Target lap</span></div>
        </div>
      </div>

      <div class="menu-footer">
        <div class="controls-mini">
          <span><span class="kbd">W/â†‘</span>Throttle</span>
          <span><span class="kbd">S/â†“</span>Brake</span>
          <span><span class="kbd">A/D</span>Steer</span>
          <span><span class="kbd">E/Q</span>Shift</span>
          <span><span class="kbd">C</span>Camera</span>
          <span><span class="kbd">F</span>ERS Overtake</span>
          <span><span class="kbd">G</span>Straight Mode</span>
          <span><span class="kbd">B</span>Look Back</span>
          <span><span class="kbd">R</span>Reset</span>
          <span><span class="kbd">ESC</span>Pause</span>
        </div>
        <span>100% Browser-Only · Rapier 3D + Three.js</span>
      </div>
    `;

    this.mainMenuEl.querySelectorAll('[data-circuit]').forEach((el) => {
      el.addEventListener('click', () => {
        const circuitId = el.getAttribute('data-circuit')!;
        this.config = { ...this.config, circuitId };
        this.cb.onConfigChange({ ...this.config });
        this.renderMainMenu();
      });
    });

    this.mainMenuEl.querySelectorAll('[data-mode]').forEach((el) => {
      el.addEventListener('click', () => {
        const mode = el.getAttribute('data-mode') as SessionMode;
        this.config = { ...this.config, mode };
        this.cb.onConfigChange({ ...this.config });
        this.renderMainMenu();
      });
    });

    const lapsIn = this.mainMenuEl.querySelector('[data-input="laps"]') as HTMLInputElement | null;
    lapsIn?.addEventListener('input', () => {
      this.config = { ...this.config, laps: Number(lapsIn.value) };
      this.cb.onConfigChange({ ...this.config });
      this.renderMainMenu();
    });

    const aiIn = this.mainMenuEl.querySelector('[data-input="aiCount"]') as HTMLInputElement | null;
    aiIn?.addEventListener('input', () => {
      this.config = { ...this.config, aiCount: Number(aiIn.value) };
      this.cb.onConfigChange({ ...this.config });
      this.renderMainMenu();
    });

    const diffIn = this.mainMenuEl.querySelector('[data-input="aiDiff"]') as HTMLInputElement | null;
    diffIn?.addEventListener('input', () => {
      this.config = { ...this.config, aiDifficulty: Number(diffIn.value) };
      this.cb.onConfigChange({ ...this.config });
      this.renderMainMenu();
    });

    this.mainMenuEl.querySelector('[data-act="toggle-trans"]')?.addEventListener('click', () => {
      this.config = { ...this.config, transmission: this.config.transmission === 'auto' ? 'manual' : 'auto' };
      this.cb.onConfigChange({ ...this.config });
      this.renderMainMenu();
    });
    this.mainMenuEl.querySelector('[data-act="toggle-abs"]')?.addEventListener('click', () => {
      this.config = { ...this.config, abs: !this.config.abs };
      this.cb.onConfigChange({ ...this.config });
      this.renderMainMenu();
    });
    this.mainMenuEl.querySelector('[data-act="toggle-tc"]')?.addEventListener('click', () => {
      this.config = { ...this.config, tractionControl: !this.config.tractionControl };
      this.cb.onConfigChange({ ...this.config });
      this.renderMainMenu();
    });
    this.mainMenuEl.querySelector('[data-act="start"]')?.addEventListener('click', () => this.cb.onStartSession());
    this.mainMenuEl.querySelector('[data-act="settings"]')?.addEventListener('click', () => this.showSettings());
    this.mainMenuEl.querySelector('[data-act="lab"]')?.addEventListener('click', () => {
      void this.openCollisionLab();
    });
  }

  private renderPause(): void {
    this.pauseEl.innerHTML = `
      <div class="modal-box" style="width:min(380px,100%);text-align:center">
        <div class="modal-title" style="margin-bottom:1.1rem">Paused</div>
        <div style="display:flex;flex-direction:column;gap:0.55rem">
          <button type="button" class="btn btn-primary" data-act="resume">Resume</button>
          <button type="button" class="btn" data-act="reset-car">Reset Car to Track</button>
          <button type="button" class="btn" data-act="restart">Restart Session</button>
          <button type="button" class="btn" data-act="settings">Settings</button>
          <button type="button" class="btn btn-ghost" data-act="menu">Return to Main Menu</button>
        </div>
      </div>
    `;
    this.pauseEl.querySelector('[data-act="resume"]')?.addEventListener('click', () => this.cb.onResume());
    this.pauseEl.querySelector('[data-act="reset-car"]')?.addEventListener('click', () => this.cb.onResetCar());
    this.pauseEl.querySelector('[data-act="restart"]')?.addEventListener('click', () => this.cb.onRestart());
    this.pauseEl.querySelector('[data-act="settings"]')?.addEventListener('click', () => this.showSettings());
    this.pauseEl.querySelector('[data-act="menu"]')?.addEventListener('click', () => this.cb.onReturnToMenu());
  }

  private renderSettings(): void {
    const s = this.settings;
    let bodyHtml = '';

    if (this.activeSettingsTab === 'controls') {
      bodyHtml = `
        <div class="config-row">
          <div class="field">
            <label>Steering Sensitivity <strong>${s.steeringSensitivity.toFixed(2)}×</strong></label>
            <input type="range" min="0.6" max="1.4" step="0.05" value="${s.steeringSensitivity}" data-s="steeringSensitivity"/>
          </div>
          <div class="field">
            <label>Gamepad Deadzone <strong>${Math.round(s.gamepadDeadzone * 100)}%</strong></label>
            <input type="range" min="0" max="0.3" step="0.02" value="${s.gamepadDeadzone}" data-s="gamepadDeadzone"/>
          </div>
        </div>
        <table class="keybind-table">
          ${KEY_LABELS.map(
            (item) => `
              <tr>
                <td>${item.label}</td>
                <td>
                  <button type="button" class="btn btn-sm" data-rebind="${item.key}">
                    ${this.capturingKey === item.key ? 'Press keyâ€¦' : s.keyBindings[item.key].join(' / ')}
                  </button>
                </td>
              </tr>`
          ).join('')}
        </table>
      `;
    } else if (this.activeSettingsTab === 'graphics') {
      bodyHtml = `
        <div class="section-label">Quality Preset</div>
        <div class="segmented">
          <button type="button" class="seg-btn ${s.graphicsQuality === 'low' ? 'active' : ''}" data-q="low">Low</button>
          <button type="button" class="seg-btn ${s.graphicsQuality === 'medium' ? 'active' : ''}" data-q="medium">Medium</button>
          <button type="button" class="seg-btn ${s.graphicsQuality === 'high' ? 'active' : ''}" data-q="high">High</button>
        </div>
        <div class="config-row">
          <div class="field">
            <label>Pixel Ratio Cap <strong>${s.pixelRatioCap.toFixed(1)}×</strong></label>
            <input type="range" min="1" max="2" step="0.25" value="${s.pixelRatioCap}" data-s="pixelRatioCap"/>
          </div>
          <div class="field">
            <label>Camera Shake <strong>${Math.round(s.cameraShake * 100)}%</strong></label>
            <input type="range" min="0" max="1" step="0.05" value="${s.cameraShake}" data-s="cameraShake"/>
          </div>
        </div>
        <div class="toggle-grid">
          <button type="button" class="chip ${s.rayMarchedReflections ? 'on' : ''}" data-toggle="rayMarchedReflections">Ray-marched reflections ${s.rayMarchedReflections ? 'ON' : 'OFF'}</button>
          <button type="button" class="chip ${s.shadows ? 'on' : ''}" data-toggle="shadows">Shadows ${s.shadows ? 'ON' : 'OFF'}</button>
          <button type="button" class="chip ${s.showMinimap ? 'on' : ''}" data-toggle="showMinimap">Track Minimap ${s.showMinimap ? 'ON' : 'OFF'}</button>
          <button type="button" class="chip ${s.showTelemetry ? 'on' : ''}" data-toggle="showTelemetry">Telemetry HUD ${s.showTelemetry ? 'ON' : 'OFF'}</button>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="toggle-grid">
          <button type="button" class="chip ${!s.muted ? 'on' : ''}" data-toggle="muted">${s.muted ? 'Audio Muted' : 'Audio Enabled'}</button>
        </div>
        <div class="field" style="margin-bottom:0.85rem">
          <label>Master Volume <strong>${Math.round(s.masterVolume * 100)}%</strong></label>
          <input type="range" min="0" max="1" step="0.05" value="${s.masterVolume}" data-s="masterVolume"/>
        </div>
        <div class="field" style="margin-bottom:0.85rem">
          <label>Engine Harmonics <strong>${Math.round(s.engineVolume * 100)}%</strong></label>
          <input type="range" min="0" max="1" step="0.05" value="${s.engineVolume}" data-s="engineVolume"/>
        </div>
        <div class="field">
          <label>Tires, Wind &amp; Impacts <strong>${Math.round(s.sfxVolume * 100)}%</strong></label>
          <input type="range" min="0" max="1" step="0.05" value="${s.sfxVolume}" data-s="sfxVolume"/>
        </div>
      `;
    }

    this.settingsEl.innerHTML = `
      <div class="modal-box">
        <div class="modal-header">
          <div class="modal-title">Settings</div>
          <button type="button" class="btn btn-sm" data-act="close">Done</button>
        </div>
        <div class="settings-tabs">
          <button type="button" class="btn btn-sm ${this.activeSettingsTab === 'controls' ? 'btn-primary' : ''}" data-tab="controls">Controls</button>
          <button type="button" class="btn btn-sm ${this.activeSettingsTab === 'graphics' ? 'btn-primary' : ''}" data-tab="graphics">Graphics</button>
          <button type="button" class="btn btn-sm ${this.activeSettingsTab === 'audio' ? 'btn-primary' : ''}" data-tab="audio">Audio</button>
        </div>
        ${bodyHtml}
      </div>
    `;

    this.settingsEl.querySelector('[data-act="close"]')?.addEventListener('click', () => this.hideSettings());
    this.settingsEl.querySelectorAll('[data-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        this.activeSettingsTab = el.getAttribute('data-tab') as 'controls' | 'graphics' | 'audio';
        this.renderSettings();
      });
    });

    this.settingsEl.querySelectorAll('[data-s]').forEach((el) => {
      const inp = el as HTMLInputElement;
      const key = inp.getAttribute('data-s') as keyof UserSettings;
      inp.addEventListener('input', () => {
        this.settings = { ...this.settings, [key]: Number(inp.value) };
        this.cb.onSettingsChange(this.settings);
        this.renderSettings();
      });
    });

    this.settingsEl.querySelectorAll('[data-q]').forEach((el) => {
      el.addEventListener('click', () => {
        const q = el.getAttribute('data-q') as 'low' | 'medium' | 'high';
        const shadows = q !== 'low';
        const pixelRatioCap = q === 'low' ? 1 : q === 'medium' ? 1.5 : 2;
        this.settings = { ...this.settings, graphicsQuality: q, shadows, pixelRatioCap };
        this.cb.onSettingsChange(this.settings);
        this.renderSettings();
      });
    });

    this.settingsEl.querySelectorAll('[data-toggle]').forEach((el) => {
      el.addEventListener('click', () => {
        const k = el.getAttribute('data-toggle') as 'rayMarchedReflections' | 'shadows' | 'showMinimap' | 'showTelemetry' | 'muted';
        this.settings = { ...this.settings, [k]: !this.settings[k] };
        this.cb.onSettingsChange(this.settings);
        this.renderSettings();
      });
    });

    this.settingsEl.querySelectorAll('[data-rebind]').forEach((el) => {
      el.addEventListener('click', () => {
        const action = el.getAttribute('data-rebind') as keyof KeyBindings;
        this.capturingKey = action;
        this.renderSettings();
        this.cb.onCaptureKey(action, () => {
          this.capturingKey = null;
          this.renderSettings();
        });
      });
    });
  }
}
