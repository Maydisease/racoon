import {AfterViewInit, ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, QueryList, ViewChildren} from '@angular/core';
import {ActivatedRoute} from '@angular/router';
import {Subscription} from 'rxjs';
import {OutputService} from '../../share/services/output.service';
import {Invoke} from '../../share/services/invokeInterface.service';
import {ListBarService} from '../note/listBar/listBar.service';
import {MarkdownService} from '../../share/services/markdown.service';
import {NoteAuditService} from '../note/audit/note-audit.service';
import {CloudSyncApi} from './cloudSync/cloud-sync.api';
import {AppUpdaterService} from './updater/app-updater.service';
import {VaultService} from '../vault/vault.service';

export type SettingModuleKey = 'common' | 'note' | 'whiteboard' | 'vault' | 'about';

export type SettingItemKey =
  | 'security'
  | 'llm'
  | 'cloud_sync'
  | 'backup'
  | 'note_editor'
  | 'md_reader'
  | 'note_audit'
  | 'news'
  | 'tags'
  | 'quick_sticky'
  | 'voice'
  | 'amap'
  | 'vault_browser'
  | 'about_app';

export interface SettingSubItem {
  key: SettingItemKey;
  label: string;
  desc: string;
  icon: SettingItemKey;
}

export interface SettingModuleGroup {
  key: SettingModuleKey;
  label: string;
  summary: string;
  items: SettingSubItem[];
}

@Component({
  templateUrl: 'setting.component.html',
  styleUrls: ['./setting.component.scss']
})
export class SettingComponent implements OnInit, AfterViewInit, OnDestroy {

  @ViewChildren('topTabRef') private topTabRefs?: QueryList<ElementRef<HTMLButtonElement>>;

  public topSliderLeft = 0;
  public topSliderWidth = 0;
  public topSliderReady = false;
  public topSliderAnimated = false;
  private topSliderRaf = 0;

  public readonly moduleGroups: SettingModuleGroup[] = [
    {
      key: 'common',
      label: '通用',
      summary: '应用全局安全锁定、AI 模型、云同步与数据备份',
      items: [
        {key: 'security', label: '安全与锁定', desc: '应用自动锁定、Touch ID、主密码与恢复密钥', icon: 'security'},
        {key: 'llm', label: 'AI 大模型', desc: '全局对话模型与向量接口', icon: 'llm'},
        {key: 'cloud_sync', label: '云同步与 Web 版', desc: 'Cloudflare 一键部署与跨端加密同步', icon: 'cloud_sync'},
        {key: 'backup', label: '数据备份', desc: '完整备份与本地恢复', icon: 'backup'},
      ],
    },
    {
      key: 'note',
      label: '笔记',
      summary: '笔记编辑器模式、阅读器、质量评估与标签整理',
      items: [
        {key: 'note_editor', label: '编辑器模式', desc: 'Block 所见即所得 / 传统 Monaco 编辑器', icon: 'note_editor'},
        {key: 'md_reader', label: 'Markdown 阅读器', desc: '默认 .md 打开方式与沉浸阅读', icon: 'md_reader'},
        {key: 'note_audit', label: 'AI 质量体检', desc: '多维权重滑杆、保护与习惯', icon: 'note_audit'},
        {key: 'news', label: 'AI 新闻简报', desc: '兴趣画像、多 AI 推送源与阅后即焚接入', icon: 'news'},
        {key: 'tags', label: '智能标签', desc: '笔记向量索引与标签生成', icon: 'tags'},
      ],
    },
    {
      key: 'whiteboard',
      label: '白板',
      summary: '无限白板、悬浮便签与扩展节点能力',
      items: [
        {key: 'quick_sticky', label: '快捷便签', desc: '全局快捷键与悬浮便签', icon: 'quick_sticky'},
        {key: 'voice', label: '语音识别', desc: '离线语音转写模型管理', icon: 'voice'},
        {key: 'amap', label: '高德地图', desc: '白板地图节点 Key 配置', icon: 'amap'},
      ],
    },
    {
      key: 'vault',
      label: '密码库',
      summary: 'Chrome 浏览器自动填充与原生玻璃动效',
      items: [
        {key: 'vault_browser', label: '浏览器填充', desc: 'Chrome 扩展、指纹确认与毛玻璃动效', icon: 'vault_browser'},
      ],
    },
    {
      key: 'about',
      label: '关于应用',
      summary: '版本标识、构建信息、运行环境与在线更新',
      items: [
        {key: 'about_app', label: '关于应用', desc: '版本标识、构建信息与运行环境', icon: 'about_app'},
      ],
    },
  ];

  public activeModuleKey: SettingModuleKey = 'common';
  public activeItemKey: SettingItemKey = 'security';
  public llmConfigured = false;
  public cloudSyncConfigured = false;

  private lastItemByModule: Record<SettingModuleKey, SettingItemKey> = {
    common: 'security',
    note: 'note_editor',
    whiteboard: 'quick_sticky',
    vault: 'vault_browser',
    about: 'about_app',
  };

  private subs = new Subscription();

  constructor(
    public listService: ListBarService,
    public outputService: OutputService,
    public markdownService: MarkdownService,
    public appUpdater: AppUpdaterService,
    private vaultService: VaultService,
    private noteAuditService: NoteAuditService,
    private activatedRoute: ActivatedRoute,
    private cdr: ChangeDetectorRef,
  ) {}

  get hasTouchIdUi(): boolean {
    const st = this.vaultService.status;
    if (!st) return false;
    return !!(st.touch_id_available || st.touch_id_enabled);
  }

  getSubItemDesc(item: SettingSubItem): string {
    if (!this.hasTouchIdUi) {
      if (item.key === 'security') {
        return '应用自动锁定、主密码与恢复密钥';
      }
      if (item.key === 'vault_browser') {
        return 'Chrome 扩展、自动填充与毛玻璃动效';
      }
    }
    return item.desc;
  }

  get activeModule(): SettingModuleGroup {
    return this.moduleGroups.find((m) => m.key === this.activeModuleKey) || this.moduleGroups[0];
  }

  get activeSubItem(): SettingSubItem {
    return (
      this.activeModule.items.find((i) => i.key === this.activeItemKey) ||
      this.activeModule.items[0]
    );
  }

  ngOnInit() {
    this.outputService.readBackupList();

    void this.noteAuditService.ensureInitialized();
    void CloudSyncApi.getStatus()
      .then((s) => {
        this.cloudSyncConfigured = !!(s.configured && s.enabled);
      })
      .catch(() => {});
    this.subs.add(
      this.noteAuditService.llmConfigured$.subscribe((ok) => {
        this.llmConfigured = ok;
      })
    );

    this.subs.add(
      this.activatedRoute.queryParams.subscribe((params) => {
        const tab = params['tab'] as string | undefined;
        if (tab) {
          if (tab === 'vault' || tab === 'vault_backup') {
            this.selectModule('vault');
          } else if (tab === 'about' || tab === 'app_update') {
            this.selectModule('about');
          } else if (tab === 'vault_security') {
            this.navigateToItem('security');
          } else {
            this.navigateToItem(tab as SettingItemKey);
          }
        }
      })
    );
  }

  ngAfterViewInit() {
    this.syncTopSlider(false);
    this.subs.add(
      this.topTabRefs!.changes.subscribe(() => this.syncTopSlider(false))
    );
  }

  ngOnDestroy() {
    if (this.topSliderRaf) {
      cancelAnimationFrame(this.topSliderRaf);
      this.topSliderRaf = 0;
    }
    this.subs.unsubscribe();
  }

  selectModule(moduleKey: SettingModuleKey): void {
    if (this.activeModuleKey === moduleKey) {
      return;
    }
    this.activeModuleKey = moduleKey;
    this.activeItemKey = this.lastItemByModule[moduleKey];
    this.syncTopSlider(true);
  }

  selectItem(itemKey: SettingItemKey): void {
    this.activeItemKey = itemKey;
    this.lastItemByModule[this.activeModuleKey] = itemKey;
  }

  navigateToItem(itemKey: SettingItemKey): void {
    for (const group of this.moduleGroups) {
      if (group.items.some((i) => i.key === itemKey)) {
        this.activeModuleKey = group.key;
        this.activeItemKey = itemKey;
        this.lastItemByModule[group.key] = itemKey;
        this.syncTopSlider(true);
        return;
      }
    }
  }

  private syncTopSlider(animate: boolean): void {
    if (this.topSliderRaf) {
      cancelAnimationFrame(this.topSliderRaf);
    }
    this.topSliderRaf = requestAnimationFrame(() => {
      this.topSliderRaf = 0;
      const list = this.topTabRefs?.toArray();
      if (!list || !list.length) return;
      const idx = this.moduleGroups.findIndex((m) => m.key === this.activeModuleKey);
      const target = list[idx >= 0 ? idx : 0]?.nativeElement;
      if (!target) return;
      this.topSliderLeft = target.offsetLeft;
      this.topSliderWidth = target.offsetWidth;
      this.topSliderReady = this.topSliderWidth > 0;
      if (animate) {
        this.topSliderAnimated = true;
      }
      this.cdr.markForCheck();
      if (!animate && this.topSliderReady && !this.topSliderAnimated) {
        this.topSliderRaf = requestAnimationFrame(() => {
          this.topSliderRaf = 0;
          this.topSliderAnimated = true;
          this.cdr.markForCheck();
        });
      }
    });
  }

  async createNoteTags() {
    Invoke.send<any, any>('note_generate_vector_ctrl', {}).then(async () => {});
  }
}
