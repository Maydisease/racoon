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

@Component({
  selector: 'app-news-setting',
  templateUrl: './news-setting.component.html',
  styleUrls: ['./news-setting.component.scss'],
})
export class NewsSettingComponent implements OnInit {
  @Output() goToCloudSync = new EventEmitter<void>();

  connection: NewsConnectionStatus | null = null;
  loading = false;
  cloudError = '';
  toastMsg = '';

  // Custom standalone Worker config (optional)
  showCustomConn = false;
  customEndpointInput = '';
  customKeyInput = '';
  savingConn = false;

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
      this.cloudError = String(e?.message || e || '无法连接到云端新闻服务');
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  async saveCustomConnection(): Promise<void> {
    this.savingConn = true;
    try {
      this.connection = await this.api.saveCustomConfig(
        this.customEndpointInput,
        this.customKeyInput,
      );
      this.customKeyInput = '';
      this.showToast('已更新新闻服务连接配置');
      await this.loadAll();
    } catch (e: any) {
      this.showToast(String(e?.message || e || '保存失败'));
    } finally {
      this.savingConn = false;
      this.cdr.markForCheck();
    }
  }

  async clearCustomConnection(): Promise<void> {
    this.customEndpointInput = '';
    this.customKeyInput = '';
    await this.saveCustomConnection();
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
        ? `已保存为画像 v${res.profile.version}，各 AI 下次拉取上下文时会自动感知本次增删变化。`
        : '兴趣画像未发生变化。';
      await this.loadAll();
    } catch (e: any) {
      this.showToast(String(e?.message || e || '保存兴趣画像失败'));
    } finally {
      this.savingProfile = false;
      this.cdr.markForCheck();
    }
  }

  async createAgent(): Promise<void> {
    const name = this.newAgentName.trim() || 'AI 新闻助手';
    this.creatingAgent = true;
    try {
      const bundle = await this.api.createAgent(name);
      this.activeBundle = { ...bundle, agentName: bundle.agent?.name || name };
      this.showFallbackReadme = false;
      this.newAgentName = '';
      this.showToast('已生成一次性接入链接，快复制发给 AI 吧');
      const agentsResp = await this.api.listAgents();
      this.agents = agentsResp.agents || [];
    } catch (e: any) {
      this.showToast(String(e?.message || e || '创建推送源失败'));
    } finally {
      this.creatingAgent = false;
      this.cdr.markForCheck();
    }
  }

  async reissueAgent(agent: NewsAgentSummary): Promise<void> {
    try {
      const bundle = await this.api.reissueAgent(agent.id);
      this.activeBundle = { ...bundle, agentName: agent.name };
      this.showFallbackReadme = false;
      this.showToast(`已为「${agent.name}」轮换密钥并签发新的一次性链接`);
      const agentsResp = await this.api.listAgents();
      this.agents = agentsResp.agents || [];
    } catch (e: any) {
      this.showToast(String(e?.message || e || '重发链接失败'));
    }
    this.cdr.markForCheck();
  }

  async revokeAgent(agent: NewsAgentSummary): Promise<void> {
    try {
      await this.api.revokeAgent(agent.id);
      if (this.activeBundle?.agent?.id === agent.id || this.activeBundle?.agent_id === agent.id) {
        this.activeBundle = null;
      }
      this.showToast(`已吊销「${agent.name}」，旧 Push Key 立即失效`);
      const agentsResp = await this.api.listAgents();
      this.agents = agentsResp.agents || [];
    } catch (e: any) {
      this.showToast(String(e?.message || e || '吊销失败'));
    }
    this.cdr.markForCheck();
  }

  async copyText(text: string, label: string): Promise<void> {
    try {
      await clipboard.writeText(text);
      this.showToast(`已复制${label}`);
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        this.showToast(`已复制${label}`);
      } catch {
        this.showToast('复制失败，请手动选中复制');
      }
    }
  }

  async resolveReport(rep: NewsReportItem): Promise<void> {
    try {
      await this.api.resolveReport(rep.id);
      rep.resolved = true;
      await this.newsService.refreshConnectionStatus();
      this.showToast('已标记为处理完成');
    } catch (e: any) {
      this.showToast(String(e?.message || e || '操作失败'));
    }
    this.cdr.markForCheck();
  }

  async triggerManualSync(): Promise<void> {
    const res = await this.newsService.syncNow(false);
    if (res) {
      this.showToast(
        res.inserted_count > 0
          ? `拉取完成：新增 ${res.inserted_count} 篇，缓存 ${res.covers_cached} 张封面`
          : '已是最新，暂无新报道',
      );
      await this.loadAll();
    }
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'pending':
        return '待 AI 领取';
      case 'claimed':
        return '已接入生效';
      case 'expired':
        return '链接已过期';
      case 'revoked':
        return '已吊销';
      default:
        return status;
    }
  }

  formatTime(ts: number): string {
    if (!ts) return '暂无';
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
