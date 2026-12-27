import { RacingHud, type HudCallbacks } from './hud.ts';
import { MenuScreens, type MenuCallbacks } from './menus.ts';
import type { SessionConfig, UserSettings } from '../core/types.ts';

export class UiManager {
  readonly hud: RacingHud;
  readonly menus: MenuScreens;

  constructor(
    root: HTMLElement,
    config: SessionConfig,
    settings: UserSettings,
    hudCallbacks: HudCallbacks,
    menuCallbacks: MenuCallbacks
  ) {
    this.hud = new RacingHud(hudCallbacks);
    this.menus = new MenuScreens(config, settings, menuCallbacks);

    root.appendChild(this.hud.element);
    root.appendChild(this.menus.mainMenuEl);
    root.appendChild(this.menus.pauseEl);
    root.appendChild(this.menus.resultsEl);
    root.appendChild(this.menus.settingsEl);
    root.appendChild(this.menus.labModalEl);
  }

  dispose(): void {
    this.hud.element.remove();
    this.menus.mainMenuEl.remove();
    this.menus.pauseEl.remove();
    this.menus.resultsEl.remove();
    this.menus.settingsEl.remove();
    this.menus.labModalEl.remove();
  }
}
