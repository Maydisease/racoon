import {Component, ElementRef, Input, OnDestroy, OnInit} from '@angular/core';
import {Router} from '@angular/router';
import {Subscription} from 'rxjs';
import {ChromeExtStatus, DeepSeekSettings, QuickFillConfig, QuickFillGlassStyle, toVaultError, VaultApi} from "../vault.api";
import {VaultService} from "../vault.service";
import {formatRecoveryKey, MIN_MASTER_PASSWORD_LENGTH, StrengthProbe} from "../vault.util";
import {environment} from "../../../../environments/environment";
import {ChangeParams, Menus} from "../../../share/components/select/baseList/baseList.component";
import {I18nService, TranslationKey} from "../../../share/i18n";

export type VaultSettingsSection = 'security' | 'browser';

@Component({
  selector: 'vault-settings',
  templateUrl: 'settings.component.html',
  styleUrls: ['./settings.component.scss']
})
export class VaultSettingsComponent implements OnInit, OnDestroy {
  @Input() section: VaultSettingsSection = 'security';

  public autoLockOptions: Menus = [];
  public clipboardOptions: Menus = [];
  private localeSub?: Subscription;

  public currentPassword = '';
  public newPassword = '';
  public confirmPassword = '';
  public passwordBusy = false;
  public passwordError = '';
  public strength = new StrengthProbe();

  public recoveryPassword = '';
  public recoveryBusy = false;
  public recoveryError = '';
  public recoveryKey = '';

  public backupBusy = false;
  public touchIdBusy = false;

  public readonly devTools = !environment.production;
  public seedCount = 10;
  public initializingBrowser = true;
  public seedAction: 'create' | 'delete' | null = null;
  get seedBusy(): boolean { return this.seedAction !== null; }
  public lastBackup = '';

  public deepSeek: DeepSeekSettings | null = null;
  public deepSeekApiKey = '';
  public deepSeekBusy = false;
  public deepSeekError = '';

  public quickFill: QuickFillConfig = {
    enabled: true,
    shortcut: 'Command+Shift+Backslash',
    require_touch_id_on_fill: true,
    auto_submit: false,
    glass: {
      material: 'popover',
      appearance: 'dark',
      tint_opacity: 80,
      border_opacity: 14,
      top_sheen: 8,
      grain_opacity: 4,
      corner_radius: 12,
      row_highlight: 9,
      animation: 'genie',
      anim_duration_ms: 320,
      warp_strength: 85,
    },
  };
  public readonly glassMaterialOptions: Array<{code: QuickFillGlassStyle['material']; labelKey: TranslationKey}> = [
    {code: 'popover', labelKey: 'vault.settings.material.popover'},
    {code: 'hud', labelKey: 'vault.settings.material.hud'},
    {code: 'menu', labelKey: 'vault.settings.material.menu'},
    {code: 'sidebar', labelKey: 'vault.settings.material.sidebar'},
    {code: 'under_window', labelKey: 'vault.settings.material.underWindow'},
  ];
  public readonly glassAppearanceOptions: Array<{code: QuickFillGlassStyle['appearance']; labelKey: TranslationKey}> = [
    {code: 'dark', labelKey: 'vault.settings.appearance.dark'},
    {code: 'vibrant_dark', labelKey: 'vault.settings.appearance.vibrantDark'},
  ];
  public readonly glassAnimationOptions: Array<{code: QuickFillGlassStyle['animation']; labelKey: TranslationKey}> = [
    {code: 'genie', labelKey: 'vault.settings.anim.genie'},
    {code: 'spring', labelKey: 'vault.settings.anim.spring'},
    {code: 'none', labelKey: 'vault.settings.anim.none'},
  ];
  public readonly glassPresets: Array<{nameKey: TranslationKey; style: QuickFillGlassStyle}> = [
    {
      nameKey: 'vault.settings.preset.smoked',
      style: {
        material: 'popover',
        appearance: 'dark',
        tint_opacity: 80,
        border_opacity: 14,
        top_sheen: 8,
        grain_opacity: 4,
        corner_radius: 12,
        row_highlight: 9,
        animation: 'genie',
        anim_duration_ms: 320,
        warp_strength: 85,
      },
    },
    {
      nameKey: 'vault.settings.preset.liquid',
      style: {
        material: 'hud',
        appearance: 'vibrant_dark',
        tint_opacity: 46,
        border_opacity: 22,
        top_sheen: 18,
        grain_opacity: 5,
        corner_radius: 16,
        row_highlight: 12,
        animation: 'genie',
        anim_duration_ms: 340,
        warp_strength: 92,
      },
    },
    {
      nameKey: 'vault.settings.preset.matte',
      style: {
        material: 'menu',
        appearance: 'dark',
        tint_opacity: 90,
        border_opacity: 10,
        top_sheen: 3,
        grain_opacity: 8,
        corner_radius: 10,
        row_highlight: 8,
        animation: 'spring',
        anim_duration_ms: 240,
        warp_strength: 75,
      },
    },
  ];
  public glassPreviewOpen = false;
  private glassPushTimer: any = null;
  public quickFillBusy = false;
  public quickFillError = '';
  public recordingShortcut = false;
  public accessibilityTrusted = false;

  public chromeExt: ChromeExtStatus | null = null;
  public chromeExtBusy = false;
  public chromeExtGuideOpen = false;
  private chromeExtPollTimer: any = null;

  constructor(
    public vault: VaultService,
    private host: ElementRef<HTMLElement>,
    private router: Router,
    public i18n: I18nService,
  ) {
    this.rebuildDurationOptions();
  }

  private rebuildDurationOptions() {
    this.autoLockOptions = [
      {code: 60, name: this.i18n.t('vault.settings.duration.1m')},
      {code: 300, name: this.i18n.t('vault.settings.duration.5m')},
      {code: 900, name: this.i18n.t('vault.settings.duration.15m')},
      {code: 1800, name: this.i18n.t('vault.settings.duration.30m')},
      {code: 3600, name: this.i18n.t('vault.settings.duration.1h')},
    ];
    this.clipboardOptions = [
      {code: 10, name: this.i18n.t('vault.settings.duration.10s')},
      {code: 30, name: this.i18n.t('vault.settings.duration.30s')},
      {code: 60, name: this.i18n.t('vault.settings.duration.60s')},
      {code: 120, name: this.i18n.t('vault.settings.duration.2m')},
    ];
  }

  get passwordHint(): string {
    if (this.newPassword && this.newPassword.length < MIN_MASTER_PASSWORD_LENGTH) {
      return this.i18n.t('vault.lock.newPasswordMinLength', {min: MIN_MASTER_PASSWORD_LENGTH});
    }
    if (this.confirmPassword && this.newPassword !== this.confirmPassword) {
      return this.i18n.t('vault.lock.newPasswordMismatch');
    }
    return '';
  }

  get canChangePassword(): boolean {
    return !this.passwordBusy
      && this.currentPassword.length > 0
      && this.newPassword.length >= MIN_MASTER_PASSWORD_LENGTH
      && this.newPassword === this.confirmPassword;
  }

  get recoveryGroups(): string[] {
    return formatRecoveryKey(this.recoveryKey);
  }

  get canSaveDeepSeek(): boolean {
    return !this.deepSeekBusy && !!this.deepSeek;
  }

  openGlobalLlmSettings() {
    void this.router.navigate(['/setting'], {queryParams: {tab: 'llm'}});
  }

  ngOnInit() {
    this.localeSub = this.i18n.locale$.subscribe(() => {
      this.rebuildDurationOptions();
    });
    if (!this.vault.status) {
      void this.vault.refreshStatus();
    }
    if (this.section === 'browser') {
      void Promise.all([this.loadQuickFill(), this.loadChromeExtStatus()]).finally(() => {
        this.initializingBrowser = false;
      });
    }
  }

  async loadChromeExtStatus() {
    try {
      this.chromeExt = await VaultApi.chromeExtStatus();
      if (this.chromeExt.connected && this.chromeExtPollTimer) {
        clearInterval(this.chromeExtPollTimer);
        this.chromeExtPollTimer = null;
      }
    } catch {
      // ignore outside Tauri
    }
  }

  async installChromeExtension() {
    if (this.chromeExtBusy) return;
    this.chromeExtBusy = true;
    try {
      this.chromeExt = await VaultApi.chromeExtInstall();
      this.chromeExtGuideOpen = true;
      this.vault.notify(this.i18n.t('vault.settings.toast.extOpened'));
      clearInterval(this.chromeExtPollTimer);
      let ticks = 0;
      this.chromeExtPollTimer = setInterval(() => {
        ticks++;
        void this.loadChromeExtStatus();
        if (ticks >= 30 || this.chromeExt?.connected) {
          clearInterval(this.chromeExtPollTimer);
          this.chromeExtPollTimer = null;
        }
      }, 2000);
    } catch (err) {
      this.vault.fail(err);
    } finally {
      this.chromeExtBusy = false;
    }
  }

  async revealChromeExtensionDir() {
    try {
      await VaultApi.chromeExtRevealDir();
    } catch (err) {
      this.vault.fail(err);
    }
  }

  async loadQuickFill() {
    try {
      const cfg = await VaultApi.quickFillGetConfig();
      if (cfg && cfg.glass) {
        this.quickFill = cfg;
      }
    } catch {
      // ignore if outside Tauri
    }
  }

  formatShortcutLabel(acc: string): string {
    if (!acc) return this.i18n.t('vault.detail.notSet');
    return acc
      .split('+')
      .map((part) => {
        const p = part.trim();
        switch (p.toLowerCase()) {
          case 'command':
          case 'cmd':
          case 'cmdorctrl':
          case 'super':
            return '⌘';
          case 'shift':
            return '⇧';
          case 'option':
          case 'alt':
            return '⌥';
          case 'control':
          case 'ctrl':
            return '⌃';
          case 'space':
            return 'Space';
          case 'backslash':
            return '\\';
          case 'slash':
            return '/';
          case 'semicolon':
            return ';';
          case 'quote':
            return "'";
          case 'bracketleft':
            return '[';
          case 'bracketright':
            return ']';
          case 'backquote':
            return '`';
          case 'comma':
            return ',';
          case 'period':
            return '.';
          default:
            return p.length === 1 ? p.toUpperCase() : p;
        }
      })
      .join(' ');
  }

  startRecordQuickFillShortcut() {
    this.recordingShortcut = true;
    this.quickFillError = '';
  }

  onRecordQuickFillKeyDown(ev: KeyboardEvent) {
    if (!this.recordingShortcut) return;
    ev.preventDefault();
    ev.stopPropagation();

    if (ev.key === 'Escape') {
      this.recordingShortcut = false;
      return;
    }

    const ignored = new Set(['Meta', 'Shift', 'Alt', 'Control', 'CapsLock', 'Dead']);
    if (ignored.has(ev.key)) return;

    const mods: string[] = [];
    if (ev.metaKey) mods.push('Command');
    if (ev.ctrlKey) mods.push('Control');
    if (ev.altKey) mods.push('Option');
    if (ev.shiftKey) mods.push('Shift');

    if (!mods.length) {
      this.quickFillError = this.i18n.t('vault.settings.toast.shortcutModifierRequired');
      return;
    }

    const keyName = this.codeToTauriKey(ev.code, ev.key);
    if (!keyName) {
      this.quickFillError = this.i18n.t('vault.settings.toast.shortcutUnsupportedKey');
      return;
    }

    this.recordingShortcut = false;
    const next: QuickFillConfig = {
      ...this.quickFill,
      shortcut: [...mods, keyName].join('+'),
    };
    void this.saveQuickFillConfig(next, this.i18n.t('vault.settings.toast.shortcutUpdated'));
  }

  private codeToTauriKey(code: string, key: string): string | null {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    const map: Record<string, string> = {
      Backslash: 'Backslash',
      Slash: '/',
      Semicolon: ';',
      Quote: "'",
      BracketLeft: '[',
      BracketRight: ']',
      Minus: '-',
      Equal: '=',
      Comma: ',',
      Period: '.',
      Backquote: '`',
      Space: 'Space',
    };
    if (map[code]) return map[code];
    if (key.length === 1 && /^[a-zA-Z0-9]$/.test(key)) return key.toUpperCase();
    return null;
  }

  async toggleQuickFillField(field: 'enabled' | 'require_touch_id_on_fill' | 'auto_submit') {
    const next: QuickFillConfig = {
      ...this.quickFill,
      [field]: !this.quickFill[field],
    };
    await this.saveQuickFillConfig(next, this.i18n.t('vault.settings.toast.quickFillSaved'));
  }

  async resetQuickFillShortcut() {
    this.recordingShortcut = false;
    await this.saveQuickFillConfig(
      {...this.quickFill, shortcut: 'Command+Shift+Backslash'},
      this.i18n.t('vault.settings.toast.shortcutReset'),
    );
  }

  private async saveQuickFillConfig(next: QuickFillConfig, okMsg: string) {
    if (this.quickFillBusy) return;
    this.quickFillBusy = true;
    this.quickFillError = '';
    try {
      this.quickFill = await VaultApi.quickFillSetConfig(next);
      this.vault.notify(okMsg);
    } catch (err) {
      this.quickFillError = this.report(err);
    } finally {
      this.quickFillBusy = false;
    }
  }

  async requestAccessibilityPermission() {
    try {
      this.accessibilityTrusted = await VaultApi.quickFillRequestAccessibility();
      if (!this.accessibilityTrusted) {
        this.vault.notify(this.i18n.t('vault.settings.toast.axOpened'));
      } else {
        this.vault.notify(this.i18n.t('vault.settings.toast.axGranted'));
      }
    } catch (err) {
      this.vault.fail(err);
    }
  }

  async refreshAccessibilityPermission() {
    try {
      this.accessibilityTrusted = await VaultApi.quickFillCheckAccessibility();
      this.vault.notify(this.i18n.t(this.accessibilityTrusted ? 'vault.settings.toast.axReady' : 'vault.settings.toast.axNotDetected'));
    } catch {
      // ignore
    }
  }

  async toggleGlassPreview() {
    try {
      this.glassPreviewOpen = await VaultApi.quickFillTogglePreview();
    } catch (err) {
      this.vault.fail(err);
    }
  }

  async replayGlassAnimation() {
    try {
      await VaultApi.quickFillUpdateGlass(this.quickFill.glass);
      this.glassPreviewOpen = await VaultApi.quickFillReplayAnimation();
    } catch (err) {
      this.vault.fail(err);
    }
  }

  applyGlassPreset(preset: QuickFillGlassStyle) {
    this.quickFill = {
      ...this.quickFill,
      glass: {...preset},
    };
    this.pushGlassLive(true);
  }

  isGlassPresetActive(preset: QuickFillGlassStyle): boolean {
    const g = this.quickFill.glass;
    return (
      g.material === preset.material &&
      g.tint_opacity === preset.tint_opacity &&
      g.border_opacity === preset.border_opacity &&
      g.top_sheen === preset.top_sheen &&
      g.corner_radius === preset.corner_radius &&
      g.animation === preset.animation
    );
  }

  updateGlassField<K extends keyof QuickFillGlassStyle>(key: K, value: QuickFillGlassStyle[K] | string) {
    const isStringField = key === 'material' || key === 'appearance' || key === 'animation';
    const nextVal = isStringField ? value : Math.round(Number(value));
    this.quickFill = {
      ...this.quickFill,
      glass: {
        ...this.quickFill.glass,
        [key]: nextVal,
      },
    };
    this.pushGlassLive(key === 'animation');
    if (key === 'animation' && this.glassPreviewOpen && nextVal !== 'none') {
      setTimeout(() => void VaultApi.quickFillReplayAnimation().catch(() => {}), 40);
    }
  }

  private pushGlassLive(immediate: boolean) {
    const send = () => {
      void VaultApi.quickFillUpdateGlass(this.quickFill.glass).catch(() => {});
    };
    clearTimeout(this.glassPushTimer);
    if (immediate) {
      send();
    } else {
      this.glassPushTimer = setTimeout(send, 28);
    }
  }

  async previewQuickFill() {
    try {
      await VaultApi.quickFillOpen();
    } catch (err) {
      this.vault.fail(err);
    }
  }

  ngOnDestroy() {
    this.localeSub?.unsubscribe();
    clearInterval(this.chromeExtPollTimer);
    clearTimeout(this.glassPushTimer);
    if (this.glassPreviewOpen) {
      this.glassPreviewOpen = false;
      void VaultApi.quickFillDismiss(false).catch(() => {});
    }
    this.strength.cancel();
    this.recoveryKey = '';
    this.deepSeekApiKey = '';
  }

  async loadDeepSeek() {
    this.deepSeekError = '';
    this.deepSeekBusy = true;
    try {
      this.deepSeek = await VaultApi.deepSeekSettings();
    } catch (err) {
      this.deepSeekError = this.report(err);
    } finally {
      this.deepSeekBusy = false;
      if (this.vault.settingsAnchor === 'import') {
        this.vault.settingsAnchor = null;
        requestAnimationFrame(() => {
          const root = this.host.nativeElement;
          root.querySelector('#vault-import-settings-title')?.scrollIntoView({behavior: 'smooth', block: 'start'});
          const input = root.querySelector<HTMLInputElement>(
            this.deepSeek?.configured ? '#vault-deepseek-base-url' : '#vault-deepseek-key',
          );
          input?.focus({preventScroll: true});
        });
      }
    }
  }

  async saveDeepSeek() {
    if (!this.deepSeek || !this.canSaveDeepSeek) {
      return;
    }
    this.deepSeekError = '';
    this.deepSeekBusy = true;
    try {
      this.deepSeek = await VaultApi.saveDeepSeekSettings(this.deepSeek, '');
      this.deepSeekApiKey = '';
      this.vault.notify(this.i18n.t('vault.settings.toast.importPromptSaved'));
    } catch (err) {
      this.deepSeekError = this.report(err);
    } finally {
      this.deepSeekBusy = false;
    }
  }

  setNewPassword(value: string) {
    this.newPassword = value;
    this.strength.update(value);
  }

  async updateAutoLock(params: ChangeParams) {
    await this.updateSettings(params.code, this.vault.status!.clipboard_clear_secs);
  }

  async updateClipboard(params: ChangeParams) {
    await this.updateSettings(this.vault.status!.auto_lock_secs, params.code);
  }

  async toggleTouchId(enable: boolean) {
    if (this.touchIdBusy) {
      return;
    }
    this.touchIdBusy = true;
    try {
      await (enable ? VaultApi.enableTouchId() : VaultApi.disableTouchId());
      this.vault.notify(this.i18n.t(enable ? 'vault.settings.toast.touchIdEnabled' : 'vault.settings.toast.touchIdDisabled'));
    } catch (err) {
      if (toVaultError(err).code !== 'touch_id_cancelled') {
        this.vault.fail(err);
      }
    } finally {
      this.touchIdBusy = false;
      await this.vault.refreshStatus();
    }
  }

  async changePassword() {
    if (!this.canChangePassword) {
      return;
    }
    this.passwordBusy = true;
    this.passwordError = '';
    try {
      await VaultApi.changeMasterPassword(this.currentPassword, this.newPassword);
      this.currentPassword = '';
      this.newPassword = '';
      this.confirmPassword = '';
      this.strength.update('');
      this.vault.notify(this.i18n.t('vault.settings.toast.masterPasswordChanged'));
    } catch (err) {
      this.passwordError = this.report(err);
    } finally {
      this.passwordBusy = false;
    }
  }

  async createRecoveryKey() {
    if (this.recoveryBusy || !this.recoveryPassword) {
      return;
    }
    this.recoveryBusy = true;
    this.recoveryError = '';
    try {
      this.recoveryKey = await VaultApi.createRecoveryKey(this.recoveryPassword);
      this.recoveryPassword = '';
      await this.vault.refreshStatus();
    } catch (err) {
      this.recoveryError = this.report(err);
    } finally {
      this.recoveryBusy = false;
    }
  }

  async backupNow() {
    this.backupBusy = true;
    try {
      this.lastBackup = await VaultApi.backupNow();
      this.vault.notify(this.i18n.t('vault.settings.toast.backupDone'));
    } catch (err) {
      this.vault.fail(err);
    } finally {
      this.backupBusy = false;
    }
  }

  async seedTestItems() {
    const count = Math.floor(Number(this.seedCount));
    if (this.seedBusy || !(count >= 1)) {
      return;
    }
    this.seedAction = 'create';
    try {
      const created = await VaultApi.seedTestItems(count);
      await this.vault.loadItems();
      this.vault.notify(this.i18n.t('vault.settings.toast.seeded', {count: created}));
    } catch (err) {
      this.vault.fail(err);
    } finally {
      this.seedAction = null;
    }
  }

  async deleteTestItems() {
    if (this.seedBusy) {
      return;
    }
    this.seedAction = 'delete';
    try {
      const removed = await VaultApi.deleteTestItems();
      this.vault.closeDetail();
      await this.vault.loadItems();
      this.vault.notify(this.i18n.t('vault.settings.toast.clearedTest', {count: removed}));
    } catch (err) {
      this.vault.fail(err);
    } finally {
      this.seedAction = null;
    }
  }

  openBackupDir() {
    VaultApi.openBackupDir().catch((err) => this.vault.fail(err));
  }

  private async updateSettings(autoLockSecs: number, clipboardClearSecs: number) {
    try {
      await VaultApi.updateSettings(autoLockSecs, clipboardClearSecs);
      await this.vault.refreshStatus();
      this.vault.notify(this.i18n.t('vault.settings.toast.saved'));
    } catch (err) {
      this.vault.fail(err);
    }
  }

  private report(err: unknown): string {
    const error = toVaultError(err);
    if (error.code === 'locked') {
      this.vault.fail(error);
    }
    return error.message;
  }
}
