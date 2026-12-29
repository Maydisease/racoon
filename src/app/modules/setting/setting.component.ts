import {ThemeService} from '../../share/theme/theme.service';
import {AfterViewChecked, AfterViewInit, ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, QueryList, viewChild, ViewChild, ViewChildren} from '@angular/core';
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
import {AiGateService} from '../../share/services/ai-gate.service';
import {I18nService, TranslationKey} from '../../share/i18n';
import {SettingDestination, SettingSearchComponent} from './setting-search.component';
import {SETTING_FEATURES} from './setting-features';
import {AppAboutSettingComponent} from './about/app-about.component';
import {NewsSettingComponent} from './news/news-setting.component';
import {CloudSyncSettingComponent} from './cloudSync/cloud-sync-setting.component';
import {LLMComponent} from './llm/llm.component';

export type SettingModuleKey = 'common' | 'note' | 'whiteboard' | 'vault' | 'about';

export type SettingItemKey =
  | 'appearance'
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
  labelKey: string;
  descKey: string;
  navDescKey?: string;
  icon: SettingItemKey;
}

export interface SettingModuleGroup {
  key: SettingModuleKey;
  labelKey: string;
  summaryKey: string;
  items: SettingSubItem[];
}

@Component({
  templateUrl: 'setting.component.html',
  styleUrls: ['./setting.component.scss']
})
export class SettingComponent implements OnInit, AfterViewInit, AfterViewChecked, OnDestroy {

  @ViewChildren('topTabRef') private topTabRefs?: QueryList<ElementRef<HTMLButtonElement>>;

  readonly search = viewChild(SettingSearchComponent);

  // The normal sidebar is mounted again when the filter clears.
  @ViewChild('navigation') set navigation(nav: ElementRef<HTMLElement> | undefined) {
    nav?.nativeElement.querySelector('.active')?.scrollIntoView({block: 'nearest'});
  }
  @ViewChild('content') private content!: ElementRef<HTMLElement>;
  @ViewChild(AppAboutSettingComponent) private about?: AppAboutSettingComponent;
  @ViewChild(NewsSettingComponent) private news?: NewsSettingComponent;
  @ViewChild(CloudSyncSettingComponent) private cloud?: CloudSyncSettingComponent;
  @ViewChild(LLMComponent) private llm?: LLMComponent;

  searchNotice = '';
  private pendingSearch?: SettingDestination;
  private searchFrame = 0;
  private searchTimer = 0;
  private highlighted?: HTMLElement;

  public topSliderLeft = 0;
  public topSliderWidth = 0;
  public topSliderReady = false;
  public topSliderAnimated = false;
  private topSliderRaf = 0;

  public readonly moduleGroups: SettingModuleGroup[] = [
    {
      key: 'common',
      labelKey: 'setting.group.common.label',
      summaryKey: 'setting.group.common.summary',
      items: [
        {key: 'appearance', labelKey: 'setting.item.appearance.label', descKey: 'setting.item.appearance.desc', icon: 'appearance'},
        {key: 'security', navDescKey: 'setting.item.security.navDesc', labelKey: 'setting.item.security.label', descKey: 'setting.item.security.desc', icon: 'security'},
        {key: 'llm', labelKey: 'setting.item.llm.label', navDescKey: 'setting.item.llm.navDesc', descKey: 'setting.item.llm.desc', icon: 'llm'},
        {key: 'cloud_sync', navDescKey: 'setting.item.cloudSync.navDesc', labelKey: 'setting.item.cloudSync.label', descKey: 'setting.item.cloudSync.desc', icon: 'cloud_sync'},
        {key: 'backup', labelKey: 'setting.item.backup.label', descKey: 'setting.item.backup.desc', icon: 'backup'},
      ],
    },
    {
      key: 'note',
      labelKey: 'setting.group.note.label',
      summaryKey: 'setting.group.note.summary',
      items: [
        {key: 'note_editor', navDescKey: 'setting.item.noteEditor.navDesc', labelKey: 'setting.item.noteEditor.label', descKey: 'setting.item.noteEditor.desc', icon: 'note_editor'},
        {key: 'md_reader', navDescKey: 'setting.item.mdReader.navDesc', labelKey: 'setting.item.mdReader.label', descKey: 'setting.item.mdReader.desc', icon: 'md_reader'},
        {key: 'note_audit', labelKey: 'setting.item.noteAudit.label', descKey: 'setting.item.noteAudit.desc', icon: 'note_audit'},
        {key: 'news', navDescKey: 'setting.item.news.navDesc', labelKey: 'setting.item.news.label', descKey: 'setting.item.news.desc', icon: 'news'},
        {key: 'tags', labelKey: 'setting.item.tags.label', descKey: 'setting.item.tags.desc', icon: 'tags'},
      ],
    },
    {
      key: 'whiteboard',
      labelKey: 'setting.group.whiteboard.label',
      summaryKey: 'setting.group.whiteboard.summary',
      items: [
        {key: 'quick_sticky', labelKey: 'setting.item.quickSticky.label', descKey: 'setting.item.quickSticky.desc', icon: 'quick_sticky'},
        {key: 'voice', labelKey: 'setting.item.voice.label', descKey: 'setting.item.voice.desc', icon: 'voice'},
        {key: 'amap', labelKey: 'setting.item.amap.label', descKey: 'setting.item.amap.desc', icon: 'amap'},
      ],
    },
    {
      key: 'vault',
      labelKey: 'setting.group.vault.label',
      summaryKey: 'setting.group.vault.summary',
      items: [
        {key: 'vault_browser', labelKey: 'setting.item.vaultBrowser.label', descKey: 'setting.item.vaultBrowser.desc', icon: 'vault_browser'},
      ],
    },
    {
      key: 'about',
      labelKey: 'setting.group.about.label',
      summaryKey: 'setting.group.about.summary',
      items: [
        {key: 'about_app', labelKey: 'setting.item.aboutApp.label', descKey: 'setting.item.aboutApp.desc', icon: 'about_app'},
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
    public readonly theme: ThemeService,
    public readonly i18n: I18nService,
    public listService: ListBarService,
    public outputService: OutputService,
    public markdownService: MarkdownService,
    public appUpdater: AppUpdaterService,
    private vaultService: VaultService,
    private noteAuditService: NoteAuditService,
    private aiGate: AiGateService,
    private activatedRoute: ActivatedRoute,
    private cdr: ChangeDetectorRef,
  ) {}

  get hasTouchIdUi(): boolean {
    const st = this.vaultService.status;
    if (!st) return false;
    return !!(st.touch_id_available || st.touch_id_enabled);
  }

  get hasTouchIdFill(): boolean {
    return !!this.vaultService.status?.touch_id_available;
  }

  getSubItemDescKey(item: SettingSubItem): string {
    if (!this.hasTouchIdUi) {
      if (item.key === 'security') {
        return 'setting.item.security.descNoTouchId';
      }
      if (item.key === 'vault_browser') {
        return 'setting.item.vaultBrowser.descNoTouchId';
      }
    }
    return item.descKey;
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
      this.aiGate.config$.subscribe((cfg) => {
        if (cfg) {
          this.llmConfigured = !!(cfg.enabled && cfg.configured);
        }
      })
    );
    void this.aiGate.refreshConfig();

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
    this.subs.add(
      this.i18n.locale$.subscribe(() => {
        this.cdr.markForCheck();
        this.syncTopSlider(false);
      })
    );
  }

  ngOnDestroy() {
    this.cancelLocation();
    if (this.topSliderRaf) {
      cancelAnimationFrame(this.topSliderRaf);
      this.topSliderRaf = 0;
    }
    this.subs.unsubscribe();
  }

  selectModule(moduleKey: SettingModuleKey): void {
    this.search()?.clear();
    this.cancelLocation();
    if (this.activeModuleKey === moduleKey) {
      return;
    }
    this.activeModuleKey = moduleKey;
    this.activeItemKey = this.lastItemByModule[moduleKey];
    this.syncTopSlider(true);
  }

  selectItem(itemKey: SettingItemKey): void {
    this.cancelLocation();
    this.activeItemKey = itemKey;
    this.lastItemByModule[this.activeModuleKey] = itemKey;
  }

  navigateToItem(itemKey: SettingItemKey): void {
    this.cancelLocation();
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

  openSearchPage(item: SettingItemKey): void {
    this.navigateToItem(item);
    this.content.nativeElement.scrollTop = 0;
  }

  locateSetting(destination: SettingDestination): void {
    this.navigateToItem(destination.item);
    // Mount the selected panel before expanding its local disclosure. Never activate a setting.
    this.cdr.detectChanges();
    const {key} = destination;
    if (this.about && (key === 'setting.about.autoCheckTitle' || key === 'setting.about.mirrorTitle')) {
      this.about.updatePrefsOpen = true;
    }
    if (this.news && (key === 'setting.news.workerUrl' || key === 'setting.news.clientKeyLabel')) {
      this.news.showCustomConn = true;
    }
    if (this.cloud && key === 'setting.cloudSync.wiz.manualTitle') {
      this.cloud.showManualConnect = true;
    }
    this.pendingSearch = destination;
    this.content.nativeElement.scrollTop = 0;
  }

  ngAfterViewChecked(): void {
    const destination = this.pendingSearch;
    if (!destination || this.content.nativeElement.querySelector('racoon-loader.page')) return;
    const {key} = destination;
    if (key === 'setting.llm.codex.defaultModelLabel' && this.llm?.codexProbing) return;
    if (this.cloud?.mtlsLoading && (key.startsWith('setting.cloudSync.mtls.') || key === 'setting.search.devices')) return;
    if (this.cloud?.quotaLoading && !this.cloud.quota &&
        SETTING_FEATURES.cloud_sync.some(([label, , parent]) => label === key && parent === 'setting.cloudSync.quotaTitle')) return;
    this.pendingSearch = undefined;
    this.searchFrame = requestAnimationFrame(() => this.revealSetting(destination));
  }

  private revealSetting({item, key, themeId}: SettingDestination): void {
    const content = this.content.nativeElement;
    let target: TranslationKey | undefined = key;
    // A disabled engine or an unfinished wizard may hide the actual control.
    while (target) {
      const selector = `[data-setting="${target}"]`;
      const card = themeId && content.querySelector<HTMLElement>(`${selector}[data-mode="${CSS.escape(themeId)}"]`);
      const element = card || content.querySelector<HTMLElement>(selector);
      if (element) {
        this.highlighted = element;
        element.scrollIntoView({block: 'center', inline: 'nearest'});
        element.classList.add('setting-found');
        break;
      }
      target = SETTING_FEATURES[item].find(([label]) => label === target)?.[2];
    }
    if (target !== key) {
      const feature = this.i18n.t(key);
      this.searchNotice = target
        ? this.i18n.t('setting.search.requires', {feature, step: this.i18n.t(target)})
        : this.i18n.t('setting.search.unavailable', {feature});
    }
    this.searchTimer = window.setTimeout(() => this.cancelLocation(), this.searchNotice ? 3800 : 1800);
  }

  private cancelLocation(): void {
    this.pendingSearch = undefined;
    cancelAnimationFrame(this.searchFrame);
    clearTimeout(this.searchTimer);
    this.highlighted?.classList.remove('setting-found');
    this.highlighted = undefined;
    this.searchNotice = '';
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

  generatingTags = false;
  tagError = false;

  async createNoteTags() {
    if (this.generatingTags) return;
    this.generatingTags = true;
    this.tagError = false;
    try {
      const [err] = await Invoke.send('note_generate_vector_ctrl', {});
      this.tagError = err?.code != null;
    } catch {
      this.tagError = true;
    } finally {
      this.generatingTags = false;
      this.cdr.markForCheck();
    }
  }
}
