import { Component, ElementRef, EventEmitter, HostListener, NgZone, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { UnlistenFn } from '@tauri-apps/api/event';
import {
  CloudDeployRequest,
  CloudDeployResult,
  CloudDeployStepEvent,
  CloudHealthReport,
  CloudMtlsCertRecord,
  CloudMtlsIssueResult,
  CloudMtlsState,
  CloudPreflightReport,
  CloudQuotaMetric,
  CloudQuotaSnapshot,
  CloudR2GcReport,
  CloudSyncApi,
  CloudSyncProgressEvent,
  CloudSyncPublicStatus,
  CloudSyncRunReport,
  SubdomainCheckResult,
} from './cloud-sync.api';
import { generateQrDataUrl } from '../../../share/utils/qrcode.util';
import { I18nService } from '../../../share/i18n';

interface DeployStepItem {
  step: number;
  id: string;
  labelKey: string;
  label?: string;
  status: 'pending' | 'running' | 'done' | 'skipped' | 'error';
  detail: string;
  detailKey?: string;
}

const cloudVersionOrder = new Intl.Collator('en', { numeric: true });

const DEFAULT_DEPLOY_STEPS: ReadonlyArray<{ step: number; id: string; labelKey: string }> = [
  { step: 1, id: 'd1_create', labelKey: 'setting.cloudSync.deploy.step.d1_create' },
  { step: 2, id: 'd1_schema', labelKey: 'setting.cloudSync.deploy.step.d1_schema' },
  { step: 3, id: 'r2_bucket', labelKey: 'setting.cloudSync.deploy.step.r2_bucket' },
  { step: 4, id: 'assets_upload', labelKey: 'setting.cloudSync.deploy.step.assets_upload' },
  { step: 5, id: 'worker_deploy', labelKey: 'setting.cloudSync.deploy.step.worker_deploy' },
  { step: 6, id: 'domain_and_health', labelKey: 'setting.cloudSync.deploy.step.domain_and_health' },
];

@Component({
  selector: 'app-cloud-sync-setting',
  templateUrl: './cloud-sync-setting.component.html',
  styleUrls: ['./cloud-sync-setting.component.scss'],
})
export class CloudSyncSettingComponent implements OnInit, OnDestroy {
  @Output() statusChanged = new EventEmitter<boolean>();

  public loading = true;
  public status: CloudSyncPublicStatus | null = null;
  public r2GcAction: 'scan' | 'clean' | null = null;
  get r2GcBusy(): boolean { return this.r2GcAction !== null; }
  public r2GcError = '';
  public r2GcReport: CloudR2GcReport | null = null;
  public r2GcIncludeLocal = true;
  public r2GcIncludeZombieNoteImages = false;
  public wizardActive = false;
  public currentStep: 1 | 2 | 3 | 4 = 1;

  // Step 1: Token & Preflight
  public tokenInput = '';
  public showToken = false;
  public preflightLoading = false;
  public checkingSavedToken = false;
  public preflightError = '';
  public preflight: CloudPreflightReport | null = null;
  public selectedAccountId = '';

  // Manual connect existing endpoint (2nd Mac shortcut)
  public showManualConnect = false;
  public manualEndpointUrl = '';
  public manualConnecting = false;
  public manualConnectError = '';

  // Step 2: Domain & Storage
  public domainMode: 'custom' | 'workers_dev' = 'custom';
  public selectedZoneId = '';
  public subdomainInput = 'racoon';
  public useR2 = true;
  public saveToken = true;
  public subdomainChecking = false;
  public subdomainResult: SubdomainCheckResult | null = null;
  private subdomainDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private subdomainCheckSeq = 0;

  // Step 3 & 4: Deploy pipeline & Result
  public deploying = false;
  public deployError = '';
  public deploySteps: DeployStepItem[] = [];
  public deployResult: CloudDeployResult | null = null;

  // Connected Dashboard state
  public healthLoading = false;
  public healthReport: CloudHealthReport | null = null;
  public healthError = '';
  public copiedTip = false;
  public confirmDisconnect = false;
  public disconnecting = false;
  public showUpgradeTokenBox = false;
  public upgradeTempToken = '';
  public upgradeAutoSnapshot = true;
  public preUpgradeSnapshotNote = '';
  public quickConnectLoading = false;

  // E2EE Sync Passphrase & Sync Engine state
  public syncPassInput = '';
  public syncPassConfirm = '';
  public showSyncPass = false;
  public settingUpSync = false;
  public syncSetupError = '';
  public syncing = false;
  public togglingCloudEnabled = false;
  public togglingAutoSync = false;
  public resolvingSafetyAlert: 'approve_once' | 'override_cloud' | 'restore_from_cloud' | 'dismiss' | null = null;
  public syncProgress: CloudSyncProgressEvent | null = null;
  public syncReport: CloudSyncRunReport | null = null;
  public syncError = '';

  // Cloudflare Free-Tier Quota Guard & Stop-Loss state
  @ViewChild('quotaRulerTrack') quotaRulerTrack?: ElementRef<HTMLDivElement>;
  @ViewChild('quotaCardRef') quotaCardRef?: ElementRef<HTMLDivElement>;
  @ViewChild('actorRailRef') actorRailRef?: ElementRef<HTMLElement>;
  public quotaLoading = false;
  public quota: CloudQuotaSnapshot | null = null;
  public quotaError = '';
  public warnPctInput = 20;
  public stopPctInput = 60;
  public hardStopInput = true;
  public savingQuotaPolicy = false;
  public quotaSaveMsg = '';
  public draggingHandle: 'warn' | 'stop' | null = null;
  public showActorBreakdown = false;
  public actorRailVisible = false;
  private quotaScrollerEl: HTMLElement | null = null;
  private actorRailRafId: number | null = null;
  private boundActorRailScroll: (() => void) | null = null;
  private boundActorRailResize: (() => void) | null = null;

  // mTLS Client Certificates (Single-User Multi-Device Zero-Trust)
  public mtlsLoading = false;
  public mtlsState: CloudMtlsState | null = null;
  public mtlsError = '';
  public mtlsSuccessMsg = '';
  public mtlsEnabling = false;
  public mtlsIssuingDesktop = false;
  public mtlsIssuingDevice = false;
  public mtlsTogglingStrict = false;
  public mtlsRevokingSerial = '';
  public mtlsRevokeModalCert: CloudMtlsCertRecord | null = null;
  public mtlsRevokeInput = '';
  public mtlsRevokeModalError = '';
  public mtlsShowRevoked = false;
  public mtlsDeviceLabel = '';
  public mtlsValidityDays = 1095;
  public mtlsActiveIssue: CloudMtlsIssueResult | null = null;
  public mtlsQrDataUrl = '';
  public mtlsClaimRemainSec = 0;
  public mtlsCopiedKey = '';
  private mtlsCountdownTimer: ReturnType<typeof setInterval> | null = null;
  private mtlsCopiedTimer: ReturnType<typeof setTimeout> | null = null;

  public readonly quotaPresets = [
    { id: 'strict', titleKey: 'setting.cloudSync.preset.strict.title', subKey: 'setting.cloudSync.preset.strict.sub', warn: 10, stop: 20 },
    { id: 'balanced', titleKey: 'setting.cloudSync.preset.balanced.title', subKey: 'setting.cloudSync.preset.balanced.sub', warn: 20, stop: 60 },
    { id: 'relaxed', titleKey: 'setting.cloudSync.preset.relaxed.title', subKey: 'setting.cloudSync.preset.relaxed.sub', warn: 50, stop: 80 },
  ] as const;

  private unlistenProgress: UnlistenFn | null = null;
  private unlistenSyncProgress: UnlistenFn | null = null;
  private unlistenSyncStatus: UnlistenFn | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private zone: NgZone,
    private readonly i18n: I18nService,
  ) {
    this.mtlsDeviceLabel = this.i18n.t('setting.cloudSync.mtls.defaultDeviceName');
  }

  async ngOnInit(): Promise<void> {
    this.resetDeploySteps();
    await this.loadStatus();
    try {
      this.unlistenProgress = await CloudSyncApi.onDeployProgress((ev) => {
        this.zone.run(() => this.applyDeployStepEvent(ev));
      });
      this.unlistenSyncProgress = await CloudSyncApi.onSyncProgress((ev) => {
        this.zone.run(() => {
          this.syncProgress = ev;
          if (ev.state === 'running') {
            this.syncing = true;
          }
        });
      });
      this.unlistenSyncStatus = await CloudSyncApi.onSyncStatusChanged((st) => {
        this.zone.run(() => {
          this.status = st;
          this.syncing = st.sync_in_flight;
          this.statusChanged.emit(Boolean(st.configured && st.enabled));
          if (!st.sync_in_flight && this.syncProgress?.state === 'running') {
            this.syncProgress = null;
          }
        });
      });
    } catch {
      // Ignore outside Tauri runtime
    }
  }

  ngOnDestroy(): void {
    if (this.unlistenProgress) {
      this.unlistenProgress();
      this.unlistenProgress = null;
    }
    if (this.unlistenSyncProgress) {
      this.unlistenSyncProgress();
      this.unlistenSyncProgress = null;
    }
    if (this.unlistenSyncStatus) {
      this.unlistenSyncStatus();
      this.unlistenSyncStatus = null;
    }
    if (this.subdomainDebounceTimer) {
      clearTimeout(this.subdomainDebounceTimer);
      this.subdomainDebounceTimer = null;
    }
    if (this.copiedTimer) {
      clearTimeout(this.copiedTimer);
      this.copiedTimer = null;
    }
    if (this.mtlsCountdownTimer) {
      clearInterval(this.mtlsCountdownTimer);
      this.mtlsCountdownTimer = null;
    }
    if (this.mtlsCopiedTimer) {
      clearTimeout(this.mtlsCopiedTimer);
      this.mtlsCopiedTimer = null;
    }
    this.teardownActorRailWatchers();
  }

  private resetDeploySteps(): void {
    this.deploySteps = DEFAULT_DEPLOY_STEPS.map((s) => ({
      ...s,
      status: 'pending',
      detail: '',
      detailKey: 'setting.cloudSync.deploy.waiting',
    }));
  }

  private applyDeployStepEvent(ev: CloudDeployStepEvent): void {
    const item = this.deploySteps.find((s) => s.id === ev.id) || this.deploySteps[ev.step - 1];
    if (item) {
      item.status = ev.status;
      if (ev.label) {
        item.label = ev.label;
      }
      item.detail = ev.detail || '';
      item.detailKey = undefined;
    }
  }

  get hasRunningStep(): boolean {
    return this.deploySteps.some(step => step.status === 'running');
  }

  get cloudEnabled(): boolean {
    return Boolean(this.status?.enabled);
  }

  async toggleCloudEnabled(): Promise<void> {
    if (!this.status || this.togglingCloudEnabled) return;
    this.togglingCloudEnabled = true;
    this.syncError = '';
    try {
      const next = !this.status.enabled;
      const s = await CloudSyncApi.setCloudEnabled(next);
      this.status = s;
      this.syncing = !!s.sync_in_flight;
      this.wizardActive = !s.configured;
      this.statusChanged.emit(Boolean(s.configured && s.enabled));
      if (s.enabled && s.configured) {
        void this.refreshQuota();
        if (s.sync_initialized) {
          void this.refreshMtlsState();
        }
      }
    } catch (err) {
      this.syncError = this.formatError(err);
    } finally {
      this.togglingCloudEnabled = false;
    }
  }

  async loadStatus(): Promise<void> {
    this.loading = true;
    this.preflightError = '';
    try {
      const s = await CloudSyncApi.getStatus();
      this.status = s;
      this.syncing = !!s.sync_in_flight;
      this.wizardActive = !s.configured;
      this.warnPctInput = s.quota_warn_pct || 20;
      this.stopPctInput = s.quota_stop_pct || 60;
      this.hardStopInput = s.quota_hard_stop !== false;
      this.statusChanged.emit(Boolean(s.configured && s.enabled));
      if (s.configured && s.enabled) {
        void this.refreshQuota();
        if (s.sync_initialized) {
          void this.refreshMtlsState();
        }
      }
    } catch (err) {
      this.preflightError = this.formatError(err);
    } finally {
      this.loading = false;
    }
  }

  get selectedZoneName(): string {
    const z = this.preflight?.zones.find((item) => item.id === this.selectedZoneId);
    return z?.name || '';
  }

  get previewEndpointUrl(): string {
    if (this.domainMode === 'custom') {
      const sub = this.subdomainInput.trim().toLowerCase() || 'racoon';
      const zone = this.selectedZoneName;
      return zone ? `https://${sub}.${zone}` : '';
    }
    const ws = this.preflight?.workers_subdomain;
    if (ws) {
      return `https://racoon-cloud.${ws}.workers.dev`;
    }
    return this.i18n.t('setting.cloudSync.previewAutoUrl');
  }

  get canProceedToStep2(): boolean {
    return !!this.preflight?.token_valid && !!this.preflight?.can_deploy;
  }

  get canStartDeploy(): boolean {
    if (!this.preflight?.can_deploy || !this.selectedAccountId || this.deploying) {
      return false;
    }
    if (this.domainMode === 'custom') {
      if (!this.selectedZoneId || !this.subdomainInput.trim()) return false;
      if (this.subdomainChecking) return false;
      if (!this.subdomainResult) return false;
      return this.subdomainResult.status === 'available' || this.subdomainResult.status === 'reusable';
    }
    return true;
  }

  get hasUpgradeAvailable(): boolean {
    if (!this.status?.configured) return false;
    const { deployed_version, bundled_version } = this.status;
    // 另一台 Mac 可能已部署更新的 Worker，旧客户端不能把回退标成升级。
    return !!deployed_version && !!bundled_version &&
      cloudVersionOrder.compare(bundled_version, deployed_version) > 0;
  }

  openExternal(url: string | null | undefined): void {
    if (!url) return;
    void CloudSyncApi.openExternal(url);
  }

  async copyEndpoint(url: string | null | undefined): Promise<void> {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      this.copiedTip = true;
      if (this.copiedTimer) clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => {
        this.copiedTip = false;
      }, 2000);
    } catch {
      // ignore
    }
  }

  startWizard(): void {
    this.wizardActive = true;
    this.actorRailVisible = false;
    this.currentStep = 1;
    this.preflightError = '';
    this.deployError = '';
    this.deployResult = null;
    this.confirmDisconnect = false;
  }

  cancelWizard(): void {
    if (this.status?.configured) {
      this.wizardActive = false;
      this.currentStep = 1;
      if (!this.quota?.actor_breakdown) {
        void this.refreshQuota(false);
      }
      this.scheduleActorRailSync();
    }
  }

  async runPreflight(accountIdOverride: string | null = null, useSavedToken = false): Promise<void> {
    if (this.preflightLoading) return;
    const raw = useSavedToken ? null : this.tokenInput.trim();
    if (!useSavedToken && !raw) {
      this.preflightError = this.i18n.t('setting.cloudSync.err.pasteToken');
      return;
    }

    this.checkingSavedToken = useSavedToken;
    this.preflightLoading = true;
    this.preflightError = '';
    try {
      const report = await CloudSyncApi.preflight(raw, accountIdOverride);
      this.preflight = report;
      this.selectedAccountId = report.selected_account_id || report.accounts[0]?.id || '';
      if (!report.token_valid && report.token_error) {
        this.preflightError = report.token_error;
      }
      this.syncStep2DefaultsFromPreflight(report);
    } catch (err) {
      this.preflightError = this.formatError(err);
    } finally {
      this.preflightLoading = false;
    }
  }

  async onAccountChange(accountId: string): Promise<void> {
    this.selectedAccountId = accountId;
    const useSaved = !this.tokenInput.trim() && !!this.status?.has_saved_token;
    await this.runPreflight(accountId, useSaved);
  }

  private syncStep2DefaultsFromPreflight(report: CloudPreflightReport): void {
    if (report.zones.length > 0 && report.custom_domain_ready) {
      this.domainMode = 'custom';
      const preferredZone =
        (this.status?.zone_id && report.zones.find((z) => z.id === this.status?.zone_id)) ||
        report.zones[0];
      this.selectedZoneId = preferredZone.id;

      const existingHost = report.existing.custom_hostnames.find((h) =>
        h.endsWith(`.${preferredZone.name}`),
      );
      if (existingHost) {
        this.subdomainInput = existingHost.slice(0, existingHost.length - preferredZone.name.length - 1);
      } else if (
        this.status?.custom_domain &&
        this.status.custom_domain.endsWith(`.${preferredZone.name}`)
      ) {
        this.subdomainInput = this.status.custom_domain.slice(
          0,
          this.status.custom_domain.length - preferredZone.name.length - 1,
        );
      } else if (!this.subdomainInput.trim()) {
        this.subdomainInput = 'racoon';
      }
    } else {
      this.domainMode = 'workers_dev';
      this.selectedZoneId = report.zones[0]?.id || '';
    }

    this.useR2 = report.r2_ready;
  }

  goToStep2(): void {
    if (!this.canProceedToStep2) return;
    this.currentStep = 2;
    this.deployError = '';
    if (this.domainMode === 'custom' && this.selectedZoneId) {
      this.scheduleSubdomainCheck(true);
    }
  }

  backToStep1(): void {
    this.currentStep = 1;
  }

  selectDomainMode(mode: 'custom' | 'workers_dev'): void {
    if (mode === 'custom' && (!this.preflight?.zones.length || !this.preflight?.custom_domain_ready)) {
      return;
    }
    this.domainMode = mode;
    if (mode === 'custom') {
      this.scheduleSubdomainCheck(true);
    }
  }

  onZoneOrSubdomainChange(): void {
    this.scheduleSubdomainCheck(false);
  }

  scheduleSubdomainCheck(immediate = false): void {
    if (this.subdomainDebounceTimer) {
      clearTimeout(this.subdomainDebounceTimer);
      this.subdomainDebounceTimer = null;
    }
    if (this.domainMode !== 'custom' || !this.selectedZoneId || !this.selectedAccountId) {
      return;
    }
    const sub = this.subdomainInput.trim();
    if (!sub) {
      this.subdomainResult = {
        fqdn: `.${this.selectedZoneName}`,
        status: 'invalid',
        detail: this.i18n.t('setting.cloudSync.err.enterSubdomain'),
        existing_record_types: [],
      };
      this.subdomainChecking = false;
      return;
    }

    this.subdomainChecking = true;
    const seq = ++this.subdomainCheckSeq;
    const delay = immediate ? 0 : 350;

    this.subdomainDebounceTimer = setTimeout(async () => {
      try {
        const tok = this.tokenInput.trim() || null;
        const res = await CloudSyncApi.checkSubdomain(
          tok,
          this.selectedAccountId,
          this.selectedZoneId,
          this.selectedZoneName,
          sub,
        );
        if (seq !== this.subdomainCheckSeq) return;
        this.subdomainResult = res;
      } catch (err) {
        if (seq !== this.subdomainCheckSeq) return;
        this.subdomainResult = {
          fqdn: `${sub}.${this.selectedZoneName}`,
          status: 'error',
          detail: this.formatError(err),
          existing_record_types: [],
        };
      } finally {
        if (seq === this.subdomainCheckSeq) {
          this.subdomainChecking = false;
        }
      }
    }, delay);
  }

  async recheckR2Activation(): Promise<void> {
    const useSaved = !this.tokenInput.trim() && !!this.status?.has_saved_token;
    await this.runPreflight(this.selectedAccountId || null, useSaved);
    if (this.preflight?.r2_ready) {
      this.useR2 = true;
    }
  }

  async startDeploy(): Promise<void> {
    if (!this.canStartDeploy || !this.preflight) return;

    this.currentStep = 3;
    this.deploying = true;
    this.deployError = '';
    this.deployResult = null;
    this.preUpgradeSnapshotNote = '';
    this.resetDeploySteps();

    // Cloudflare Deploy Safety Guardrail: best-effort pre-upgrade R2 safety snapshot before rolling out new Worker
    if (this.status?.configured && this.status.r2_enabled && this.upgradeAutoSnapshot && this.hasUpgradeAvailable) {
      try {
        const snapNote = `升级前保护快照 v${this.status.deployed_version || '1.0.0'} -> v${this.status.bundled_version}`;
        const snapRes = await CloudSyncApi.createR2Snapshot(snapNote);
        if (snapRes?.snapshot?.id) {
          this.preUpgradeSnapshotNote = this.i18n.t('setting.cloudSync.msg.preUpgradeSnap', {id: snapRes.snapshot.id});
        }
      } catch {
        // Non-fatal: do not block Worker upgrade if R2 snapshot temporarily unavailable
      }
    }

    const accountName =
      this.preflight.accounts.find((a) => a.id === this.selectedAccountId)?.name ||
      this.preflight.selected_account_name ||
      '';

    const req: CloudDeployRequest = {
      token: this.tokenInput.trim() || null,
      account_id: this.selectedAccountId,
      account_name: accountName,
      domain_mode: this.domainMode,
      zone_id: this.domainMode === 'custom' ? this.selectedZoneId : null,
      zone_name: this.domainMode === 'custom' ? this.selectedZoneName : null,
      subdomain: this.domainMode === 'custom' ? this.subdomainInput.trim().toLowerCase() : null,
      workers_subdomain: this.preflight.workers_subdomain || null,
      use_r2: this.useR2 && this.preflight.r2_ready,
      save_token: this.saveToken,
    };

    try {
      const result = await CloudSyncApi.deploy(req);
      this.deployResult = result;
      this.status = result.status;
      this.statusChanged.emit(true);
      this.currentStep = 4;
      this.tokenInput = '';
    } catch (err) {
      this.deployError = this.formatError(err);
    } finally {
      this.deploying = false;
    }
  }

  finishWizard(): void {
    this.wizardActive = false;
    this.currentStep = 1;
    this.healthReport = null;
    this.healthError = '';
    void this.refreshQuota();
  }

  async quickConnectDetected(): Promise<void> {
    const url = this.preflight?.existing.recommended_url;
    if (!url || !this.preflight) return;
    this.quickConnectLoading = true;
    this.preflightError = '';
    try {
      const s = await CloudSyncApi.connectExisting(
        url,
        this.selectedAccountId || this.preflight.selected_account_id,
        this.preflight.selected_account_name,
        this.saveToken ? this.tokenInput.trim() || null : null,
      );
      this.status = s;
      this.syncing = !!s.sync_in_flight;
      this.wizardActive = false;
      this.tokenInput = '';
      this.statusChanged.emit(true);
      void this.refreshQuota();
      void this.refreshMtlsState();
    } catch (err) {
      this.preflightError = this.formatError(err);
    } finally {
      this.quickConnectLoading = false;
    }
  }

  async connectManualEndpoint(): Promise<void> {
    const url = this.manualEndpointUrl.trim();
    if (!url) {
      this.manualConnectError = this.i18n.t('setting.cloudSync.err.enterEndpoint');
      return;
    }
    this.manualConnecting = true;
    this.manualConnectError = '';
    try {
      const s = await CloudSyncApi.connectExisting(url);
      this.status = s;
      this.syncing = !!s.sync_in_flight;
      this.wizardActive = false;
      this.showManualConnect = false;
      this.manualEndpointUrl = '';
      this.statusChanged.emit(true);
      void this.refreshQuota();
      void this.refreshMtlsState();
    } catch (err) {
      this.manualConnectError = this.formatError(err);
    } finally {
      this.manualConnecting = false;
    }
  }

  async testHealth(): Promise<void> {
    if (!this.status?.endpoint_url) return;
    this.healthLoading = true;
    this.healthError = '';
    try {
      this.healthReport = await CloudSyncApi.checkHealth(this.status.endpoint_url);
      if (this.healthReport.ok) {
        void this.refreshQuota();
      }
    } catch (err) {
      this.healthReport = null;
      this.healthError = this.formatError(err);
    } finally {
      this.healthLoading = false;
    }
  }

  async triggerUpgradeDeploy(): Promise<void> {
    if (!this.status?.configured) return;
    if (!this.status.has_saved_token && !this.upgradeTempToken.trim()) {
      this.showUpgradeTokenBox = true;
      return;
    }

    const isCustom = !!this.status.custom_domain && !!this.status.zone_id && !!this.status.zone_name;
    let subdomain: string | null = null;
    if (isCustom && this.status.custom_domain && this.status.zone_name) {
      const suffix = `.${this.status.zone_name}`;
      if (this.status.custom_domain.endsWith(suffix)) {
        subdomain = this.status.custom_domain.slice(0, this.status.custom_domain.length - suffix.length);
      }
    }

    if (!this.status.account_id) {
      this.startWizard();
      return;
    }

    this.wizardActive = true;
    this.actorRailVisible = false;
    this.currentStep = 3;
    this.deploying = true;
    this.deployError = '';
    this.deployResult = null;
    this.preUpgradeSnapshotNote = '';
    this.resetDeploySteps();

    // Cloudflare Deploy Safety Guardrail: best-effort pre-upgrade R2 safety snapshot before rolling out new Worker
    if (this.status?.configured && this.status.r2_enabled && this.upgradeAutoSnapshot && this.hasUpgradeAvailable) {
      try {
        const snapNote = `升级前保护快照 v${this.status.deployed_version || '1.0.0'} -> v${this.status.bundled_version}`;
        const snapRes = await CloudSyncApi.createR2Snapshot(snapNote);
        if (snapRes?.snapshot?.id) {
          this.preUpgradeSnapshotNote = this.i18n.t('setting.cloudSync.msg.preUpgradeSnap', {id: snapRes.snapshot.id});
        }
      } catch {
        // Non-fatal: do not block Worker upgrade if R2 snapshot temporarily unavailable
      }
    }

    const req: CloudDeployRequest = {
      token: this.upgradeTempToken.trim() || null,
      account_id: this.status.account_id,
      account_name: this.status.account_name,
      domain_mode: isCustom && subdomain ? 'custom' : 'workers_dev',
      zone_id: isCustom ? this.status.zone_id : null,
      zone_name: isCustom ? this.status.zone_name : null,
      subdomain,
      workers_subdomain: null,
      use_r2: this.status.r2_enabled,
      save_token: this.status.has_saved_token,
    };

    try {
      const result = await CloudSyncApi.deploy(req);
      this.deployResult = result;
      this.status = result.status;
      this.upgradeTempToken = '';
      this.showUpgradeTokenBox = false;
      this.statusChanged.emit(true);
      this.currentStep = 4;
      // Refresh quota summary without duplicating deploy's Step-6 /api/health probe
      void this.refreshQuota();
    } catch (err) {
      this.deployError = this.formatError(err);
    } finally {
      this.deploying = false;
    }
  }

  async doDisconnect(): Promise<void> {
    this.disconnecting = true;
    try {
      const s = await CloudSyncApi.disconnect();
      this.status = s;
      this.healthReport = null;
      this.healthError = '';
      this.quota = null;
      this.quotaError = '';
      this.syncReport = null;
      this.syncError = '';
      this.confirmDisconnect = false;
      this.wizardActive = true;
      this.currentStep = 1;
      this.preflight = null;
      this.statusChanged.emit(false);
    } finally {
      this.disconnecting = false;
    }
  }

  // ==================== E2EE SYNC ENGINE ACTIONS ====================

  async setupSyncEncryption(): Promise<void> {
    const pass = this.syncPassInput.trim();
    const confirm = this.syncPassConfirm.trim();
    if (confirm) {
      if (pass.length < 12) {
        this.syncSetupError = this.i18n.t('setting.cloudSync.err.passTooShortNew');
        return;
      }
      if (confirm !== pass) {
        this.syncSetupError = this.i18n.t('setting.cloudSync.err.passMismatch');
        return;
      }
    } else if (pass.length < 6) {
      this.syncSetupError = this.i18n.t('setting.cloudSync.err.passTooShort');
      return;
    }
    this.settingUpSync = true;
    this.syncSetupError = '';
    try {
      const s = await CloudSyncApi.setupEncryption(pass);
      this.status = s;
      this.syncPassInput = '';
      this.syncPassConfirm = '';
      void this.refreshQuota();
    } catch (err) {
      this.syncSetupError = this.formatError(err);
    } finally {
      this.settingUpSync = false;
    }
  }

  async toggleAutoSync(): Promise<void> {
    if (!this.status || this.togglingAutoSync) return;
    this.togglingAutoSync = true;
    this.syncError = '';
    try {
      this.status = await CloudSyncApi.setAutoSync(!this.status.auto_sync_enabled);
    } catch (err) {
      this.syncError = this.formatError(err);
    } finally {
      this.togglingAutoSync = false;
    }
  }

  async resumeAutoSync(): Promise<void> {
    if (this.togglingAutoSync) return;
    this.togglingAutoSync = true;
    this.syncError = '';
    try {
      this.status = await CloudSyncApi.resumeAutoSync();
    } catch (err) {
      this.syncError = this.formatError(err);
    } finally {
      this.togglingAutoSync = false;
    }
  }

  async resolveSafetyAlert(
    action: 'approve_once' | 'override_cloud' | 'restore_from_cloud' | 'dismiss',
  ): Promise<void> {
    if (this.resolvingSafetyAlert) return;
    this.resolvingSafetyAlert = action;
    this.syncError = '';
    this.syncReport = null;
    try {
      const report = await CloudSyncApi.resolveSafetyAlert(action);
      this.syncReport = report;
      this.status = report.status;
      if (report.quota) {
        this.quota = report.quota;
      }
      if (!report.ok) {
        this.syncError = report.message;
      }
    } catch (err) {
      this.syncError = this.formatError(err);
    } finally {
      this.resolvingSafetyAlert = null;
    }
  }

  async runSyncNow(): Promise<void> {
    if (this.syncing) return;
    this.syncing = true;
    this.syncError = '';
    this.syncReport = null;
    this.syncProgress = {
      job_id: '',
      device: this.i18n.t('setting.cloudSync.syncDeviceLabel'),
      state: 'running',
      phase: 'quota',
      label: this.i18n.t('setting.cloudSync.syncStartingLabel'),
      current: 0,
      total: 0,
      pct: 3,
      pulled: 0,
      pushed: 0,
      assets_done: 0,
      assets_total: 0,
      detail: this.i18n.t('setting.cloudSync.syncStartingDetail'),
    };
    try {
      const report = await CloudSyncApi.syncNow();
      this.syncReport = report;
      this.status = report.status;
      if (report.quota) {
        this.quota = report.quota;
      }
      if (!report.ok) {
        this.syncError = report.message;
      }
    } catch (err) {
      this.syncError = this.formatError(err);
    } finally {
      this.syncing = false;
    }
  }

  // ==================== QUOTA GUARD & STOP-LOSS ACTIONS ====================

  async refreshQuota(forceCalibrate = false): Promise<void> {
    if (!this.status?.configured) return;
    this.quotaLoading = true;
    this.quotaError = '';
    try {
      const snap = await CloudSyncApi.getQuota(forceCalibrate);
      this.quota = snap;
      this.warnPctInput = snap.policy.warn_pct;
      this.stopPctInput = snap.policy.stop_pct;
      this.hardStopInput = snap.policy.hard_stop;
      this.scheduleActorRailSync();
    } catch (err) {
      this.quotaError = this.formatError(err);
    } finally {
      this.quotaLoading = false;
    }
  }

  formatQuotaSourceLabel(): string {
    const cal = this.quota?.calibration;
    if (cal?.source === 'cloudflare_official' && cal.calibrated_at) {
      const mins = Math.max(0, Math.floor((Date.now() - cal.calibrated_at) / 60000));
      const ago = mins < 1
        ? this.i18n.t('setting.cloudSync.quotaSource.justNow')
        : this.i18n.t('setting.cloudSync.quotaSource.minsAgo', {mins});
      return this.i18n.t('setting.cloudSync.quotaSource.official', {ago});
    }
    return this.i18n.t('setting.cloudSync.quotaSource.local');
  }

  formatQuotaLegendMeta(): string {
    const q = this.quota;
    if (!q) return '';
    const cal = q.calibration;
    let src = this.i18n.t('setting.cloudSync.quotaLegend.local');
    if (cal?.source === 'cloudflare_official' && cal.calibrated_at) {
      const mins = Math.max(0, Math.floor((Date.now() - cal.calibrated_at) / 60000));
      const ago = mins < 1
        ? this.i18n.t('setting.cloudSync.quotaLegend.justNow')
        : this.i18n.t('setting.cloudSync.quotaLegend.minsAgo', {mins});
      src = this.i18n.t('setting.cloudSync.quotaLegend.official', {ago});
    }
    return this.i18n.t('setting.cloudSync.quotaLegend.meta', {
      src,
      records: q.record_count,
      assets: q.asset_count,
    });
  }

  formatQuotaSourceTooltip(): string {
    const q = this.quota;
    if (!q) return '';
    return this.i18n.t('setting.cloudSync.quotaTooltip', {
      src: this.formatQuotaSourceLabel(),
      day: q.day_utc,
      records: q.record_count,
      assets: q.asset_count,
    });
  }

  toggleActorBreakdown(): void {
    this.showActorBreakdown = !this.showActorBreakdown;
    if (this.showActorBreakdown) {
      this.ensureActorRailWatchers();
      this.scheduleActorRailSync();
    } else {
      this.actorRailVisible = false;
    }
  }

  closeActorBreakdown(): void {
    this.showActorBreakdown = false;
    this.actorRailVisible = false;
  }

  private ensureActorRailWatchers(): void {
    if (this.boundActorRailScroll) return;
    const cardEl = this.quotaCardRef?.nativeElement;
    const scroller = (cardEl?.closest('.set-content') as HTMLElement | null) || null;
    this.quotaScrollerEl = scroller;
    this.boundActorRailScroll = () => this.scheduleActorRailSync();
    this.boundActorRailResize = () => this.scheduleActorRailSync();
    this.zone.runOutsideAngular(() => {
      if (scroller) {
        scroller.addEventListener('scroll', this.boundActorRailScroll!, { passive: true });
      }
      window.addEventListener('scroll', this.boundActorRailScroll!, { passive: true });
      window.addEventListener('resize', this.boundActorRailResize!, { passive: true });
    });
  }

  private teardownActorRailWatchers(): void {
    if (this.actorRailRafId !== null) {
      cancelAnimationFrame(this.actorRailRafId);
      this.actorRailRafId = null;
    }
    if (this.boundActorRailScroll) {
      if (this.quotaScrollerEl) {
        this.quotaScrollerEl.removeEventListener('scroll', this.boundActorRailScroll);
      }
      window.removeEventListener('scroll', this.boundActorRailScroll);
      this.boundActorRailScroll = null;
    }
    if (this.boundActorRailResize) {
      window.removeEventListener('resize', this.boundActorRailResize);
      this.boundActorRailResize = null;
    }
    this.quotaScrollerEl = null;
  }

  private scheduleActorRailSync(): void {
    if (this.actorRailRafId !== null) return;
    this.zone.runOutsideAngular(() => {
      this.actorRailRafId = requestAnimationFrame(() => {
        this.actorRailRafId = null;
        this.syncActorRailLayout();
      });
    });
  }

  private syncActorRailLayout(): void {
    const cardEl = this.quotaCardRef?.nativeElement;
    const railEl = this.actorRailRef?.nativeElement;
    if (!cardEl || !railEl) {
      if (this.actorRailVisible) {
        this.zone.run(() => {
          this.actorRailVisible = false;
        });
      }
      return;
    }

    if (!this.boundActorRailScroll && this.showActorBreakdown) {
      this.ensureActorRailWatchers();
    }

    const scroller = this.quotaScrollerEl || (cardEl.closest('.set-content') as HTMLElement | null);
    this.quotaScrollerEl = scroller;
    const viewRect = scroller
      ? scroller.getBoundingClientRect()
      : { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
    const cardRect = cardEl.getBoundingClientRect();

    // Hide rail smoothly as soon as the quota card leaves the visible viewport (< 48px overlap)
    const overlapTop = Math.max(cardRect.top, viewRect.top);
    const overlapBottom = Math.min(cardRect.bottom, viewRect.bottom);
    const inView = overlapBottom - overlapTop >= 48;

    const gap = 16;
    const rightMargin = 18;
    const spaceRight = window.innerWidth - cardRect.right - gap - rightMargin;
    let railWidth: number;
    let railLeft: number;
    if (spaceRight >= 300) {
      railWidth = Math.min(420, Math.floor(spaceRight));
      railLeft = Math.round(cardRect.right + gap);
    } else {
      railWidth = Math.min(390, Math.max(280, window.innerWidth - 40));
      railLeft = Math.max(16, Math.round(window.innerWidth - railWidth - rightMargin));
    }

    // Sticky-follow the scroll viewport while staying aligned with the quota card
    const minTop = Math.round(viewRect.top + 16);
    const maxTop = Math.max(minTop, Math.round(viewRect.bottom - 180));
    const railTop = Math.min(maxTop, Math.max(minTop, Math.round(cardRect.top)));
    const maxH = Math.max(220, Math.round(viewRect.bottom - railTop - 18));

    railEl.style.left = `${railLeft}px`;
    railEl.style.top = `${railTop}px`;
    railEl.style.width = `${railWidth}px`;
    railEl.style.maxHeight = `${maxH}px`;

    const shouldShow = this.showActorBreakdown && inView && !this.wizardActive && Boolean(this.quota);
    if (shouldShow !== this.actorRailVisible) {
      this.zone.run(() => {
        this.actorRailVisible = shouldShow;
      });
    }
  }

  formatActorSourceLabel(task: string): string {
    const map: Record<string, string> = {
      'desktop:presence_poll': 'setting.cloudSync.actor.src.presence',
      'desktop:delta_sync_pull': 'setting.cloudSync.actor.src.deltaPull',
      'desktop:cloud_recovery_pull': 'setting.cloudSync.actor.src.recovery',
      'desktop:settings_quota_open': 'setting.cloudSync.actor.src.quotaOpen',
      'desktop:manual_quota_refresh': 'setting.cloudSync.actor.src.quotaManual',
      'desktop:mtls_admin': 'setting.cloudSync.actor.src.mtlsAdmin',
      'desktop:collab_ws': 'setting.cloudSync.actor.src.collabWs',
      'web:auto_poll': 'setting.cloudSync.actor.src.webPoll',
      'cron:daily': 'setting.cloudSync.actor.src.cronDaily',
    };
    const k = map[task];
    return k ? this.i18n.t(k) : task;
  }

  formatActorTime(ms: number): string {
    if (!ms) return '—';
    const d = new Date(ms);
    if (isNaN(d.getTime())) return '—';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  applyQuotaPreset(warnPct: number, stopPct: number): void {
    this.warnPctInput = warnPct;
    this.stopPctInput = stopPct;
    this.hardStopInput = true;
    this.quotaSaveMsg = '';
  }

  isQuotaPresetActive(warnPct: number, stopPct: number): boolean {
    return this.warnPctInput === warnPct && this.stopPctInput === stopPct;
  }

  get isQuotaPolicyDirty(): boolean {
    if (!this.quota) return false;
    return (
      this.warnPctInput !== this.quota.policy.warn_pct ||
      this.stopPctInput !== this.quota.policy.stop_pct ||
      this.hardStopInput !== this.quota.policy.hard_stop
    );
  }

  nudgeQuota(which: 'warn' | 'stop', delta: number): void {
    this.quotaSaveMsg = '';
    if (which === 'warn') {
      const next = Math.max(1, Math.min(95, this.warnPctInput + delta));
      this.warnPctInput = next;
      if (this.stopPctInput < next) {
        this.stopPctInput = Math.max(5, next);
      }
    } else {
      const next = Math.max(5, Math.min(95, this.stopPctInput + delta));
      this.stopPctInput = next;
      if (this.warnPctInput > next) {
        this.warnPctInput = next;
      }
    }
  }

  startHandleDrag(which: 'warn' | 'stop', ev: PointerEvent): void {
    ev.preventDefault();
    ev.stopPropagation();
    this.draggingHandle = which;
    this.quotaSaveMsg = '';
    this.updateHandleFromClientX(ev.clientX);
  }

  onRulerTrackPointerDown(ev: PointerEvent): void {
    const pct = this.clientXToPct(ev.clientX);
    if (pct === null) return;
    const distWarn = Math.abs(pct - this.warnPctInput);
    const distStop = Math.abs(pct - this.stopPctInput);
    const target: 'warn' | 'stop' = distWarn <= distStop ? 'warn' : 'stop';
    this.draggingHandle = target;
    this.quotaSaveMsg = '';
    this.applyPctToHandle(target, pct);
  }

  @HostListener('window:pointermove', ['$event'])
  onWindowPointerMove(ev: PointerEvent): void {
    if (!this.draggingHandle) return;
    this.updateHandleFromClientX(ev.clientX);
  }

  @HostListener('window:pointerup')
  @HostListener('window:pointercancel')
  onWindowPointerUp(): void {
    if (this.draggingHandle) {
      this.draggingHandle = null;
    }
  }

  private clientXToPct(clientX: number): number | null {
    const el = this.quotaRulerTrack?.nativeElement;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const ratio = (clientX - rect.left) / rect.width;
    return Math.round(Math.max(1, Math.min(95, ratio * 100)));
  }

  private updateHandleFromClientX(clientX: number): void {
    if (!this.draggingHandle) return;
    const pct = this.clientXToPct(clientX);
    if (pct === null) return;
    this.applyPctToHandle(this.draggingHandle, pct);
  }

  private applyPctToHandle(which: 'warn' | 'stop', pct: number): void {
    if (which === 'warn') {
      const clamped = Math.max(1, Math.min(95, pct));
      this.warnPctInput = clamped;
      if (this.stopPctInput < clamped) {
        this.stopPctInput = Math.max(5, clamped);
      }
    } else {
      const clamped = Math.max(5, Math.min(95, pct));
      this.stopPctInput = clamped;
      if (this.warnPctInput > clamped) {
        this.warnPctInput = clamped;
      }
    }
  }

  onHandleKeydown(which: 'warn' | 'stop', ev: KeyboardEvent): void {
    const step = ev.shiftKey ? 5 : 1;
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      this.nudgeQuota(which, -step);
    } else if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      this.nudgeQuota(which, step);
    }
  }

  formatQuotaPeriodShort(period: string): string {
    if (period === 'daily') return this.i18n.t('setting.cloudSync.quotaPeriod.daily');
    if (period === 'monthly') return this.i18n.t('setting.cloudSync.quotaPeriod.monthly');
    return this.i18n.t('setting.cloudSync.quotaPeriod.total');
  }

  quotaMetricLabel(m: {id?: string; label?: string}): string {
    if (m?.id) {
      const k = `setting.cloudSync.quotaMetric.${m.id}`;
      const v = this.i18n.t(k);
      if (v !== k) return v;
    }
    return m?.label || m?.id || '';
  }

  quotaActorLabel(it: {actor_id?: string; label?: string}): string {
    if (it?.actor_id) {
      const k = `setting.cloudSync.actor.op.${it.actor_id}`;
      const v = this.i18n.t(k);
      if (v !== k) return v;
    }
    return it?.label || it?.actor_id || '';
  }

  formatLastSyncSummary(raw: string | null | undefined): string {
    const s = (raw || '').trim();
    if (!s) return '';
    // Re-localize persisted sync summary strings when user switches display language.
    if (/^(?:已是最新|Already up to date)/i.test(s)) {
      return this.i18n.t('setting.cloudSync.summary.upToDate');
    }
    const m = s.match(
      /(?:同步完成|Sync complete)[：:]\s*(?:拉取|pulled)\s*(\d+)\s*(?:条|條)?[，,]\s*(?:推送|pushed)\s*(\d+)\s*(?:条|條)?(.*)$/i,
    );
    if (m) {
      const pulled = Number(m[1]);
      const pushed = Number(m[2]);
      const tail = m[3] || '';
      const hasVault = /含密码库|含密碼庫|incl\.\s*Vault/i.test(tail);
      const vaultLocked = /密码库锁定中|密碼庫鎖定中|Vault locked/i.test(tail);
      const key = vaultLocked
        ? 'setting.cloudSync.summary.doneVaultLocked'
        : hasVault
          ? 'setting.cloudSync.summary.doneVault'
          : 'setting.cloudSync.summary.done';
      let out = this.i18n.t(key, {pulled, pushed});
      const am = tail.match(/↓\s*(\d+)\s*\/\s*↑\s*(\d+)/);
      if (am) {
        out += this.i18n.t('setting.cloudSync.summary.assetsPart', {down: Number(am[1]), up: Number(am[2])});
      }
      return out;
    }
    return s;
  }

  async saveQuotaPolicy(): Promise<void> {
    const warn = Math.max(1, Math.min(95, Math.round(Number(this.warnPctInput) || 20)));
    const stop = Math.max(5, Math.min(95, Math.round(Number(this.stopPctInput) || 60)));
    if (warn > stop) {
      this.quotaError = this.i18n.t('setting.cloudSync.err.warnGtStop');
      return;
    }
    this.savingQuotaPolicy = true;
    this.quotaError = '';
    this.quotaSaveMsg = '';
    try {
      const snap = await CloudSyncApi.setQuotaPolicy(warn, stop, this.hardStopInput);
      this.quota = snap;
      this.warnPctInput = snap.policy.warn_pct;
      this.stopPctInput = snap.policy.stop_pct;
      this.hardStopInput = snap.policy.hard_stop;
      const mode = this.i18n.t(
        snap.policy.hard_stop
          ? 'setting.cloudSync.msg.policyModeHard'
          : 'setting.cloudSync.msg.policyModeWarn',
      );
      this.quotaSaveMsg = this.i18n.t('setting.cloudSync.msg.policySaved', {
        warn: snap.policy.warn_pct,
        stop: snap.policy.stop_pct,
        mode,
      });
    } catch (err) {
      this.quotaError = this.formatError(err);
    } finally {
      this.savingQuotaPolicy = false;
    }
  }

  formatQuotaValue(m: CloudQuotaMetric, val: number): string {
    if (m.unit === 'bytes') {
      if (val < 1024) return `${val} B`;
      if (val < 1024 * 1024) return `${(val / 1024).toFixed(1)} KB`;
      if (val < 1024 ** 3) return `${(val / 1024 / 1024).toFixed(2)} MB`;
      return `${(val / 1024 ** 3).toFixed(2)} GB`;
    }
    return val.toLocaleString('en-US');
  }

  formatQuotaPeriod(period: string): string {
    if (period === 'daily') return this.i18n.t('setting.cloudSync.quotaPeriodFull.daily');
    if (period === 'monthly') return this.i18n.t('setting.cloudSync.quotaPeriodFull.monthly');
    return this.i18n.t('setting.cloudSync.quotaPeriodFull.total');
  }

  formatTime(ts: number | null): string {
    if (!ts) return '—';
    const ms = ts > 1e12 ? ts : ts * 1000;
    const d = new Date(ms);
    if (isNaN(d.getTime())) return '—';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  // ==================== mTLS CLIENT CERTIFICATES ====================

  get mtlsActiveCerts(): CloudMtlsCertRecord[] {
    const list = (this.mtlsState?.certs || []).filter((c) => !c.revoked);
    const selfSerial = this.mtlsState?.desktop_cert_serial || '';
    return list.slice().sort((a, b) => {
      const aSelf = a.serial === selfSerial ? 1 : 0;
      const bSelf = b.serial === selfSerial ? 1 : 0;
      if (aSelf !== bSelf) return bSelf - aSelf;
      return (b.last_seen_at || 0) - (a.last_seen_at || 0);
    });
  }

  get mtlsRevokedCerts(): CloudMtlsCertRecord[] {
    return (this.mtlsState?.certs || []).filter((c) => c.revoked);
  }

  get mtlsActiveCertCount(): number {
    return this.mtlsActiveCerts.length;
  }

  formatDateOnly(ms: number | null | undefined): string {
    if (!ms) return '—';
    const d = new Date(ms);
    if (isNaN(d.getTime())) return '—';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  formatShortDateTime(ms: number | null | undefined): string {
    if (!ms) return '—';
    const d = new Date(ms);
    if (isNaN(d.getTime())) return '—';
    const pad = (n: number) => String(n).padStart(2, '0');
    const now = new Date();
    if (d.getFullYear() === now.getFullYear()) {
      return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  certDetailTooltip(cert: CloudMtlsCertRecord): string {
    const parts: string[] = [];
    if (cert.serial) parts.push(this.i18n.t('setting.cloudSync.mtls.tipSerial', {val: cert.serial}));
    if (cert.expires_at) parts.push(this.i18n.t('setting.cloudSync.mtls.tipExpires', {val: this.formatTime(cert.expires_at)}));
    if (cert.last_seen_at) parts.push(this.i18n.t('setting.cloudSync.mtls.tipLastSeen', {val: this.formatTime(cert.last_seen_at)}));
    if (cert.last_ip) parts.push(this.i18n.t('setting.cloudSync.mtls.tipLastIp', {val: cert.last_ip}));
    return parts.join('\n');
  }

  get mtlsFormattedPin(): string {
    const p = this.mtlsActiveIssue?.pin || '';
    return p.length === 6 ? `${p.slice(0, 3)} ${p.slice(3)}` : p;
  }

  get mtlsCountdownText(): string {
    const sec = Math.max(0, this.mtlsClaimRemainSec);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  get mtlsNeedsSslPermission(): boolean {
    const text = `${this.mtlsError} ${this.mtlsState?.hostname_check_error || ''}`;
    return text.includes('SSL') || text.includes('403') || text.includes('权限');
  }

  async refreshMtlsState(): Promise<void> {
    if (!this.status?.configured || !this.status?.sync_initialized) return;
    this.mtlsLoading = true;
    this.mtlsError = '';
    try {
      this.mtlsState = await CloudSyncApi.mtlsGetState();
    } catch (err) {
      const msg = this.formatError(err);
      this.mtlsError = msg.toLowerCase() === 'not found'
        ? this.i18n.t('setting.cloudSync.mtls.needUpgrade')
        : msg;
    } finally {
      this.mtlsLoading = false;
    }
  }

  async enableMtlsHostname(): Promise<void> {
    if (this.mtlsEnabling) return;
    this.mtlsEnabling = true;
    this.mtlsError = '';
    this.mtlsSuccessMsg = '';
    try {
      this.mtlsState = await CloudSyncApi.mtlsEnableHostname();
      this.status = await CloudSyncApi.getStatus();
      this.mtlsSuccessMsg = this.i18n.t('setting.cloudSync.mtls.enabledOk');
    } catch (err) {
      this.mtlsError = this.formatError(err);
    } finally {
      this.mtlsEnabling = false;
    }
  }

  async issueDesktopMtlsCert(): Promise<void> {
    if (this.mtlsIssuingDesktop) return;
    this.mtlsIssuingDesktop = true;
    this.mtlsError = '';
    this.mtlsSuccessMsg = '';
    try {
      this.mtlsState = await CloudSyncApi.mtlsIssueDesktop(Number(this.mtlsValidityDays) || 1095);
      this.status = await CloudSyncApi.getStatus();
      this.mtlsSuccessMsg = this.i18n.t('setting.cloudSync.mtls.rotatedOk');
    } catch (err) {
      this.mtlsError = this.formatError(err);
    } finally {
      this.mtlsIssuingDesktop = false;
    }
  }

  async issueDeviceMtlsCert(): Promise<void> {
    const label = this.mtlsDeviceLabel.trim();
    if (!label || this.mtlsIssuingDevice) return;
    this.mtlsIssuingDevice = true;
    this.mtlsError = '';
    this.mtlsSuccessMsg = '';
    try {
      const res = await CloudSyncApi.mtlsIssueDevice(label, Number(this.mtlsValidityDays) || 1095);
      this.mtlsActiveIssue = res;
      this.mtlsState = res.state;
      this.mtlsQrDataUrl = generateQrDataUrl(res.claim_url);
      this.startMtlsClaimCountdown(res.expires_at);
      this.mtlsSuccessMsg = this.i18n.t('setting.cloudSync.mtls.issuedOk', {label: res.label});
    } catch (err) {
      this.mtlsError = this.formatError(err);
    } finally {
      this.mtlsIssuingDevice = false;
    }
  }

  private startMtlsClaimCountdown(expiresAt: number): void {
    if (this.mtlsCountdownTimer) {
      clearInterval(this.mtlsCountdownTimer);
      this.mtlsCountdownTimer = null;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      this.mtlsClaimRemainSec = rem;
      if (rem <= 0 && this.mtlsCountdownTimer) {
        clearInterval(this.mtlsCountdownTimer);
        this.mtlsCountdownTimer = null;
      }
    };
    tick();
    this.mtlsCountdownTimer = setInterval(() => this.zone.run(tick), 1000);
  }

  dismissMtlsQr(): void {
    this.mtlsActiveIssue = null;
    this.mtlsQrDataUrl = '';
    this.mtlsClaimRemainSec = 0;
    if (this.mtlsCountdownTimer) {
      clearInterval(this.mtlsCountdownTimer);
      this.mtlsCountdownTimer = null;
    }
  }

  async toggleMtlsStrictMode(): Promise<void> {
    if (!this.mtlsState || this.mtlsTogglingStrict) return;
    const next = !this.mtlsState.strict_mode;
    this.mtlsTogglingStrict = true;
    this.mtlsError = '';
    this.mtlsSuccessMsg = '';
    try {
      this.mtlsState = await CloudSyncApi.mtlsSetStrict(next);
      this.mtlsSuccessMsg = this.i18n.t(
        next ? 'setting.cloudSync.mtls.strictOnOk' : 'setting.cloudSync.mtls.strictOffOk',
      );
    } catch (err) {
      this.mtlsError = this.formatError(err);
    } finally {
      this.mtlsTogglingStrict = false;
    }
  }

  get mtlsBlockedByStrictSelf(): boolean {
    const e = this.mtlsError || '';
    return e.includes('严格门禁') || e.includes('客户端证书已被吊销');
  }

  isSelfMtlsCert(cert: CloudMtlsCertRecord | null): boolean {
    return Boolean(
      cert &&
      this.mtlsState?.desktop_cert_serial &&
      cert.serial === this.mtlsState.desktop_cert_serial
    );
  }

  mtlsRevokeTargetName(cert: CloudMtlsCertRecord | null): string {
    const raw = (cert?.label || '').trim();
    if (!raw) return this.i18n.t('setting.cloudSync.mtls.currentDeviceFallback');
    if (raw.includes('·')) {
      const head = raw.split('·')[0].trim();
      if (head) return head;
    }
    return raw;
  }

  mtlsRevokeExpectedPhrase(cert: CloudMtlsCertRecord | null): string {
    return `${this.i18n.t('setting.cloudSync.mtls.revokePhrasePrefix')} ${this.mtlsRevokeTargetName(cert)}`;
  }

  get mtlsRevokePhraseMatched(): boolean {
    const cert = this.mtlsRevokeModalCert;
    if (!cert) return false;
    const norm = (s: string) => s.trim().replace(/\s+/g, ' ');
    const compact = (s: string) => s.trim().replace(/[\s+＋]+/g, '');
    const typed = norm(this.mtlsRevokeInput);
    const typedCompact = compact(this.mtlsRevokeInput);
    const prefix = this.i18n.t('setting.cloudSync.mtls.revokePhrasePrefix');
    const shortName = this.mtlsRevokeTargetName(cert);
    const fullLabel = (cert.label || '').trim();
    return (
      typed === norm(`${prefix} ${shortName}`) ||
      typedCompact === compact(`${prefix}${shortName}`) ||
      (fullLabel.length > 0 && (typed === norm(`${prefix} ${fullLabel}`) || typedCompact === compact(`${prefix}${fullLabel}`)))
    );
  }

  get mtlsRevokeRequiresTouchId(): boolean {
    return Boolean(
      this.isSelfMtlsCert(this.mtlsRevokeModalCert) &&
      this.mtlsState?.touch_id_available
    );
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.mtlsRevokeModalCert && !this.mtlsRevokingSerial) {
      this.closeRevokeMtlsModal();
    }
  }

  openRevokeMtlsModal(cert: CloudMtlsCertRecord): void {
    if (this.mtlsRevokingSerial) return;
    this.mtlsRevokeModalCert = cert;
    this.mtlsRevokeInput = '';
    this.mtlsRevokeModalError = '';
  }

  closeRevokeMtlsModal(): void {
    if (this.mtlsRevokingSerial) return;
    this.mtlsRevokeModalCert = null;
    this.mtlsRevokeInput = '';
    this.mtlsRevokeModalError = '';
  }

  switchToRotateDesktopCert(): void {
    if (this.mtlsRevokingSerial) return;
    this.closeRevokeMtlsModal();
    void this.issueDesktopMtlsCert();
  }

  async disableStrictModeRecovery(): Promise<void> {
    if (this.mtlsTogglingStrict) return;
    this.mtlsTogglingStrict = true;
    this.mtlsError = '';
    this.mtlsSuccessMsg = '';
    try {
      this.mtlsState = await CloudSyncApi.mtlsSetStrict(false);
      this.mtlsSuccessMsg = this.i18n.t('setting.cloudSync.mtls.strictRecoveryOk');
    } catch (err) {
      this.mtlsError = this.formatError(err);
    } finally {
      this.mtlsTogglingStrict = false;
    }
  }

  async confirmRevokeMtlsCert(): Promise<void> {
    const cert = this.mtlsRevokeModalCert;
    if (!cert || this.mtlsRevokingSerial || !this.mtlsRevokePhraseMatched) return;
    const isSelf = this.isSelfMtlsCert(cert);
    this.mtlsRevokingSerial = cert.serial;
    this.mtlsRevokeModalError = '';
    this.mtlsError = '';
    this.mtlsSuccessMsg = '';
    try {
      this.mtlsState = await CloudSyncApi.mtlsRevokeCert(cert.serial, cert.cf_cert_id);
      this.status = await CloudSyncApi.getStatus();
      if (this.mtlsActiveIssue?.serial === cert.serial) {
        this.dismissMtlsQr();
      }
      this.mtlsRevokeModalCert = null;
      this.mtlsRevokeInput = '';
      this.mtlsSuccessMsg = this.i18n.t(
        isSelf ? 'setting.cloudSync.mtls.revokedSelfOk' : 'setting.cloudSync.mtls.revokedOtherOk',
        {label: cert.label},
      );
    } catch (err) {
      this.mtlsRevokeModalError = this.formatError(err);
    } finally {
      this.mtlsRevokingSerial = '';
    }
  }

  copyMtlsText(val: string, key: string): void {
    if (!val) return;
    const finish = () => {
      clearTimeout(this.mtlsCopiedTimer as any);
      this.mtlsCopiedKey = key;
      this.mtlsCopiedTimer = setTimeout(() => {
        this.mtlsCopiedKey = '';
      }, 1800);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(val).then(finish).catch(() => {});
    }
  }

  shortSerial(serial: string): string {
    if (!serial) return '—';
    return serial.length > 16 ? `${serial.slice(0, 8)}…${serial.slice(-8)}` : serial;
  }

  certUsageState(cert: CloudMtlsCertRecord): 'revoked' | 'online' | 'verified' | 'claimed' | 'unused' {
    if (cert.revoked) return 'revoked';
    if (cert.last_seen_at > 0) {
      if (Date.now() - cert.last_seen_at <= 180_000) return 'online';
      return 'verified';
    }
    if ((cert.claimed_at || 0) > 0) return 'claimed';
    return 'unused';
  }

  certUsageLabel(cert: CloudMtlsCertRecord): string {
    const st = this.certUsageState(cert);
    if (st === 'revoked') return this.i18n.t('setting.cloudSync.mtls.state.revoked');
    if (st === 'online') return this.i18n.t('setting.cloudSync.mtls.state.online');
    if (st === 'verified') return this.i18n.t('setting.cloudSync.mtls.state.verified');
    if (st === 'claimed') return this.i18n.t('setting.cloudSync.mtls.state.claimed');
    return this.i18n.t('setting.cloudSync.mtls.state.unused');
  }

  get r2GcPendingCount(): number {
    if (!this.r2GcReport) return 0;
    return this.r2GcReport.orphan_count + (this.r2GcIncludeLocal ? this.r2GcReport.local_orphan_count : 0);
  }

  get r2GcPendingBytes(): number {
    if (!this.r2GcReport) return 0;
    return this.r2GcReport.orphan_bytes + (this.r2GcIncludeLocal ? this.r2GcReport.local_orphan_bytes : 0);
  }

  get r2GcTotalDeletedCount(): number {
    if (!this.r2GcReport) return 0;
    return this.r2GcReport.deleted_count + this.r2GcReport.local_deleted_count;
  }

  get r2GcTotalFreedBytes(): number {
    if (!this.r2GcReport) return 0;
    return this.r2GcReport.freed_bytes + this.r2GcReport.local_freed_bytes;
  }

  public async runR2OrphanGc(dryRun: boolean): Promise<void> {
    if (this.r2GcBusy) return;
    this.r2GcAction = dryRun ? 'scan' : 'clean';
    this.r2GcError = '';
    try {
      const report = await CloudSyncApi.gcOrphanAssets(
        dryRun,
        this.r2GcIncludeLocal,
        this.r2GcIncludeZombieNoteImages,
      );
      this.r2GcReport = report;
      if (!dryRun && report.deleted_count > 0) {
        void this.refreshQuota();
      }
    } catch (err) {
      this.r2GcError = this.formatError(err);
    } finally {
      this.r2GcAction = null;
    }
  }

  public toggleR2GcZombieNoteImages(): void {
    this.r2GcIncludeZombieNoteImages = !this.r2GcIncludeZombieNoteImages;
    if (this.r2GcReport && this.r2GcReport.dry_run && !this.r2GcBusy) {
      void this.runR2OrphanGc(true);
    }
  }

  public formatGcBytes(bytes: number): string {
    const n = Number(bytes || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  public formatGcPct(part: number, total: number): string {
    if (!total || total <= 0) return '0%';
    return `${((Number(part || 0) / total) * 100).toFixed(1)}%`;
  }

  public formatGcTime(ms: number): string {
    if (!ms || ms <= 0) return '—';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '—';
    const pad = (v: number) => String(v).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  public get r2IndexDriftBytes(): number {
    if (!this.r2GcReport || !this.r2GcReport.index_r2_bytes) return 0;
    return this.r2GcReport.index_r2_bytes - this.r2GcReport.total_r2_bytes;
  }

  private formatError(err: unknown): string {
    if (typeof err === 'string') return err;
    if (err && typeof err === 'object' && 'message' in err) {
      return String((err as { message: unknown }).message);
    }
    return this.i18n.t('setting.cloudSync.err.opFailed');
  }
}
