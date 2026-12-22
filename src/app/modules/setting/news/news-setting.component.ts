import { ChangeDetectorRef, Component, EventEmitter, OnInit, Output } from '@angular/core';
import { clipboard } from '@tauri-apps/api';
import {
  NewsAgentErrorItem,
  NewsAgentSummary,
  NewsApi,
  NewsConnectionStatus,
  NewsOnboardBundle,
  NewsProfile,
  NewsProfileChange,
  NewsReportItem,
} from '../../note/news/news.api';
import { NewsService } from '../../note/news/news.service';
import { I18nService } from '../../../share/i18n';

@Component({
  selector: 'app-news-setting',
  templateUrl: './news-setting.component.html',
  styleUrls: ['./news-setting.component.scss'],
})
export class NewsSettingComponent implements OnInit {
  @Output() goToCloudSync = new EventEmitter<void>();

  connection: NewsConnectionStatus | null = null;
  initializing = true;
  loading = false;
  pulling = false;
  agentAction: {id: string; kind: 'reissue' | 'revoke'} | null = null;
  readonly resolvingReports = new Set<string>();
  cloudError = '';
  toastMsg = '';

  // Custom standalone Worker config (optional)
  showCustomConn = false;
  customEndpointInput = '';
  customKeyInput = '';
  savingConn: 'save' | 'clear' | null = null;

  // Dynamic interest profile
  profile: NewsProfile = { version: 1, interests: [], dislikes: [], note: '', updated_at: 0 };
  recentChanges: NewsProfileChange[] = [];
  hasR2 = false;
  interestInput = '';
  dislikeInput = '';
  savingProfile = false;
  profileSaveHint = '';
  showChangeHistory = false;

  // Multi-agent Push Keys + one-time burn-after-read onboarding bundle
  agents: NewsAgentSummary[] = [];
  newAgentName = '';
  creatingAgent = false;
  activeBundle: (NewsOnboardBundle & { agentName: string }) | null = null;
  showFallbackReadme = false;

  // AI self-reported issues + server-recorded validation errors
  reports: NewsReportItem[] = [];
  errors: NewsAgentErrorItem[] = [];
  showServerErrors = false;

  private toastTimer: any = null;

  constructor(
    private api: NewsApi,
    private newsService: NewsService,
    private cdr: ChangeDetectorRef,
    private readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    void this.loadAll();
  }

  async loadAll(): Promise<void> {
    this.loading = true;
    this.cloudError = '';
    try {
      this.connection = await this.api.getConnectionStatus();
      this.customEndpointInput = this.connection.custom_endpoint_url || '';
      if (!this.connection.configured) {
        this.loading = false;
        this.cdr.markForCheck();
        return;
      }

      const [profileResp, agentsResp, reportsResp] = await Promise.all([
        this.api.getProfile(),
        this.api.listAgents(),
        this.api.listReports(),
      ]);
      this.profile = {
        version: profileResp.profile?.version ?? 1,
        interests: [...(profileResp.profile?.interests || [])],
        dislikes: [...(profileResp.profile?.dislikes || [])],
        note: profileResp.profile?.note || '',
        updated_at: profileResp.profile?.updated_at || 0,
      };
      this.recentChanges = profileResp.recent_changes || [];
      this.hasR2 = Boolean(profileResp.has_r2);
      this.agents = agentsResp.agents || [];
      this.reports = reportsResp.reports || [];
      this.errors = reportsResp.errors || [];
    } catch (e: any) {
      this.cloudError = String(e?.message || e || this.i18n.t('setting.news.err.connectFailed'));
    } finally {
      this.initializing = false;
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  async saveCustomConnection(action: 'save' | 'clear' = 'save'): Promise<void> {
    this.savingConn = action;
    try {
      this.connection = await this.api.saveCustomConfig(
        this.customEndpointInput,
        this.customKeyInput,
      );
      this.customKeyInput = '';
      this.showToast(this.i18n.t('setting.news.toast.connUpdated'));
      await this.loadAll();
    } catch (e: any) {
      this.showToast(String(e?.message || e || this.i18n.t('setting.news.toast.saveFailed')));
    } finally {
      this.savingConn = null;
      this.cdr.markForCheck();
    }
  }

  async clearCustomConnection(): Promise<void> {
    this.customEndpointInput = '';
    this.customKeyInput = '';
    await this.saveCustomConnection('clear');
  }

  addInterest(): void {
    const raw = this.interestInput.trim();
    if (!raw) return;
    const parts = raw
      .split(/[,，、\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const p of parts) {
      if (!this.profile.interests.some((x) => x.toLowerCase() === p.toLowerCase())) {
        this.profile.interests.push(p.slice(0, 40));
      }
    }
    this.interestInput = '';
  }

  removeInterest(tag: string): void {
    this.profile.interests = this.profile.interests.filter((x) => x !== tag);
  }

  addDislike(): void {
    const raw = this.dislikeInput.trim();
    if (!raw) return;
    const parts = raw
      .split(/[,，、\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const p of parts) {
      if (!this.profile.dislikes.some((x) => x.toLowerCase() === p.toLowerCase())) {
        this.profile.dislikes.push(p.slice(0, 60));
      }
    }
    this.dislikeInput = '';
  }

  removeDislike(tag: string): void {
    this.profile.dislikes = this.profile.dislikes.filter((x) => x !== tag);
  }

  async saveProfile(): Promise<void> {
    this.addInterest();
    this.addDislike();
    this.savingProfile = true;
    this.profileSaveHint = '';
    try {
      const res = await this.api.saveProfile(
        this.profile.interests,
        this.profile.dislikes,
        this.profile.note,
      );
      this.profile = res.profile;
      this.profileSaveHint = res.changed
        ? this.i18n.t('setting.news.hint.profileSaved', {ver: res.profile.version})
        : this.i18n.t('setting.news.hint.profileUnchanged');
      await this.loadAll();
    } catch (e: any) {
      this.showToast(String(e?.message || e || this.i18n.t('setting.news.toast.profileSaveFailed')));
    } finally {
      this.savingProfile = false;
      this.cdr.markForCheck();
    }
  }

  async createAgent(): Promise<void> {
    const name = this.newAgentName.trim() || this.i18n.t('setting.news.defaultAgentName');
    this.creatingAgent = true;
    try {
      const bundle = await this.api.createAgent(name);
      this.activeBundle = { ...bundle, agentName: bundle.agent?.name || name };
      this.showFallbackReadme = false;
      this.newAgentName = '';
      this.showToast(this.i18n.t('setting.news.toast.agentCreated'));
      const agentsResp = await this.api.listAgents();
      this.agents = agentsResp.agents || [];
    } catch (e: any) {
      this.showToast(String(e?.message || e || this.i18n.t('setting.news.toast.agentCreateFailed')));
    } finally {
      this.creatingAgent = false;
      this.cdr.markForCheck();
    }
  }

  async reissueAgent(agent: NewsAgentSummary): Promise<void> {
    if (this.agentAction) return;
    this.agentAction = {id: agent.id, kind: 'reissue'};
    try {
      const bundle = await this.api.reissueAgent(agent.id);
      this.activeBundle = { ...bundle, agentName: agent.name };
      this.showFallbackReadme = false;
      this.showToast(this.i18n.t('setting.news.toast.agentReissued', {name: agent.name}));
      const agentsResp = await this.api.listAgents();
      this.agents = agentsResp.agents || [];
    } catch (e: any) {
      this.showToast(String(e?.message || e || this.i18n.t('setting.news.toast.agentReissueFailed')));
    } finally {
      this.agentAction = null;
      this.cdr.markForCheck();
    }
  }

  async revokeAgent(agent: NewsAgentSummary): Promise<void> {
    if (this.agentAction) return;
    this.agentAction = {id: agent.id, kind: 'revoke'};
    try {
      await this.api.revokeAgent(agent.id);
      if (this.activeBundle?.agent?.id === agent.id || this.activeBundle?.agent_id === agent.id) {
        this.activeBundle = null;
      }
      this.showToast(this.i18n.t('setting.news.toast.agentRevoked', {name: agent.name}));
      const agentsResp = await this.api.listAgents();
      this.agents = agentsResp.agents || [];
    } catch (e: any) {
      this.showToast(String(e?.message || e || this.i18n.t('setting.news.toast.agentRevokeFailed')));
    } finally {
      this.agentAction = null;
      this.cdr.markForCheck();
    }
  }

  async copyText(text: string, labelKey: string): Promise<void> {
    const label = this.i18n.t(labelKey);
    try {
      await clipboard.writeText(text);
      this.showToast(this.i18n.t('setting.news.toast.copied', {label}));
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        this.showToast(this.i18n.t('setting.news.toast.copied', {label}));
      } catch {
        this.showToast(this.i18n.t('setting.news.toast.copyFailed'));
      }
    }
  }

  async resolveReport(rep: NewsReportItem): Promise<void> {
    if (this.resolvingReports.has(rep.id)) return;
    this.resolvingReports.add(rep.id);
    try {
      await this.api.resolveReport(rep.id);
      rep.resolved = true;
      await this.newsService.refreshConnectionStatus();
      this.showToast(this.i18n.t('setting.news.toast.reportResolved'));
    } catch (e: any) {
      this.showToast(String(e?.message || e || this.i18n.t('setting.news.toast.opFailed')));
    } finally {
      this.resolvingReports.delete(rep.id);
      this.cdr.markForCheck();
    }
  }

  async triggerManualSync(): Promise<void> {
    if (this.pulling) return;
    this.pulling = true;
    try {
      const res = await this.newsService.syncNow(false);
      if (res) {
        this.showToast(
          res.inserted_count > 0
            ? this.i18n.t('setting.news.toast.pullDone', {inserted: res.inserted_count, covers: res.covers_cached})
            : this.i18n.t('setting.news.toast.pullUpToDate'),
        );
        await this.loadAll();
      }
    } catch (err) {
      this.showToast(String(err || this.i18n.t('setting.news.toast.pullFailed')));
    } finally {
      this.pulling = false;
      this.cdr.markForCheck();
    }
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'pending':
        return this.i18n.t('setting.news.status.pending');
      case 'claimed':
        return this.i18n.t('setting.news.status.claimed');
      case 'expired':
        return this.i18n.t('setting.news.status.expired');
      case 'revoked':
        return this.i18n.t('setting.news.status.revoked');
      default:
        return status;
    }
  }

  formatTime(ts: number): string {
    if (!ts) return this.i18n.t('setting.news.timeNone');
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  get unresolvedReports(): NewsReportItem[] {
    return this.reports.filter((r) => !r.resolved);
  }

  private showToast(msg: string): void {
    this.toastMsg = msg;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMsg = '';
      this.cdr.markForCheck();
    }, 2800);
    this.cdr.markForCheck();
  }
}
