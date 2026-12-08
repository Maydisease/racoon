import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import {Router} from '@angular/router';
import {Subscription} from 'rxjs';
import {dialog} from '@tauri-apps/api';
import {db, NoteItem} from '../../../share/services/db.service';
import {MarkdownService} from '../../../share/services/markdown.service';
import {AppService} from '../../../app.service';
import {isEditableKeyboardEvent} from '../../../share/utils/keyboard.util';
import {NoteService} from '../note.service';
import {ListBarService} from '../listBar/listBar.service';
import {NoteReaderService} from '../reader/note-reader.service';
import {DocLoadingMaskComponent} from '../shared/doc-loading-mask/doc-loading-mask.component';
import {NoteAuditService} from './note-audit.service';
import {
  AUDIT_DIMENSIONS,
  CATEGORY_META,
  createDefaultAuditSettings,
  createEmptyHabitProfile,
  HabitProfile,
  NoteAuditProgressPayload,
  NoteAuditScanScope,
  NoteAuditScoredEntry,
  NoteAuditSettings,
  NoteAuditTier,
  NoteAuditWeights,
  TRAIT_META,
} from './note-audit.types';

type FilterTab = 'all' | NoteAuditTier;
type SortMode = 'score_asc' | 'recent_scan' | 'score_desc' | 'updated_desc';
type PreviewMode = 'rendered' | 'raw';

interface UndoToastState {
  noteIds: number[];
  label: string;
}

@Component({
  selector: 'note-audit-workbench',
  template: `
    <div class="wb-shell">
      <!-- 顶部主操作栏 -->
      <header class="wb-header">
        <div class="wb-h-left">
          <div class="wb-title-row">
            <span class="wb-spark"><audit-icon name="sparkle" [size]="16"></audit-icon></span>
            <h1 class="wb-title">AI 笔记体检与清理工作台</h1>
            @if (llmConfigured) {
              <span class="wb-pill ok">{{ llmModel }}</span>
            } @else {
              <button type="button" class="wb-pill warn" (click)="goToSetting('llm')">
                未配置大模型 · 去配置 ↗
              </button>
            }
            @if (settings.enableHabitLearning && habit.confidence > 0) {
              <button
                type="button"
                class="wb-pill violet"
                title="点击查看或调整你的六维习惯画像"
                (click)="goToSetting('note_audit')"
              >
                <audit-icon name="brain" [size]="12"></audit-icon>
                <span>{{ habit.source === 'ai' ? 'AI 习惯' : '本地习惯' }}融合 {{ habit.confidence }}%</span>
              </button>
            }
          </div>
          <div class="wb-sub">
            先本地 0-Token 秒筛空废与凭据，再并发流式 AI 深评；点击左侧任意一篇即可在右侧完整审阅并决定删留。
          </div>
        </div>

        <div class="wb-h-actions">
          <select
            class="wb-select scope"
            [(ngModel)]="scanScope"
            [disabled]="scanning"
            title="选择本次扫描范围"
          >
            <option value="all">扫描范围：全部笔记 ({{ scopeCounts.all }})</option>
            <option value="stale_30d">范围：30 天未更新 ({{ scopeCounts.stale30d }})</option>
            <option value="short_200">范围：少于 200 字 ({{ scopeCounts.short200 }})</option>
          </select>

          @if (!scanning) {
            <button type="button" class="wb-btn primary" (click)="startScan(true)">
              全量扫描
            </button>
            @if (failedHashes.length > 0) {
              <button type="button" class="wb-btn warn-btn" (click)="retryFailed()">
                重扫失败 ({{ failedHashes.length }})
              </button>
            }
          } @else {
            <button
              type="button"
              class="wb-btn danger"
              title="停止后已扫结果自动保留"
              (click)="cancelScan()"
            >
              停止扫描
            </button>
          }
        </div>
      </header>

      <!-- 实时增量扫描进度条 -->
      @if (showProgressStrip) {
        <div class="wb-progress" [class.is-scanning]="scanning" [class.has-err]="!!lastScanError && !scanning">
          <div class="p-row">
            <div class="p-left">
              @if (scanning) {
                <span class="p-pulse"></span>
                <span class="p-stage">
                  {{ progress?.stage === 'local_fast' ? '本地秒筛' : 'AI 并发评估' }}
                </span>
                <span class="p-msg">
                  ({{ progress?.done || 0 }}/{{ progress?.total || 0 }})
                  @if (progress?.currentTitle) {
                    · {{ progress?.currentTitle }}
                  }
                </span>
              } @else if (progress?.cancelled) {
                <span class="p-msg">
                  已停止扫描（已完成 {{ progress?.done || 0 }}/{{ progress?.total || 0 }}，已扫结果已自动保存）
                </span>
              } @else if (progress?.finished) {
                <span class="p-msg">
                  @if ((progress?.total || 0) === 0) {
                    范围内笔记均已为最新缓存（跳过 {{ progress?.skippedCached || 0 }} 篇），无需重复消耗 Token
                  } @else {
                    本轮扫描完成：共处理 {{ progress?.done || 0 }} 篇
                  }
                </span>
              }
            </div>

            <div class="p-right">
              @if ((progress?.localFastCount || 0) > 0) {
                <span class="p-chip">本地秒判 {{ progress?.localFastCount }}</span>
              }
              @if ((progress?.llmCount || 0) > 0) {
                <span class="p-chip">AI 评估 {{ progress?.llmCount }}</span>
              }
              @if ((progress?.skippedCached || 0) > 0) {
                <span class="p-chip">缓存复用 {{ progress?.skippedCached }}</span>
              }
              <span class="p-chip rose">建议清理 {{ counts.cleanup }}</span>
              @if (failedHashes.length > 0) {
                <span class="p-chip amber">失败 {{ failedHashes.length }}</span>
              }
              @if (scanning && etaText) {
                <span class="p-eta">{{ etaText }}</span>
              }
              @if (progress && progress.total > 0) {
                <strong class="p-pct">{{ progressPercent }}%</strong>
              }
              @if (!scanning) {
                <button type="button" class="p-dismiss" (click)="progressDismissed = true" aria-label="收起进度条">×</button>
              }
            </div>
          </div>

          @if (scanning && progress && progress.total > 0) {
            <div class="p-track">
              <div class="p-fill" [style.width.%]="progressPercent"></div>
            </div>
          }

          @if (lastScanError) {
            <div class="p-err-line">
              <span>部分评估失败：{{ lastScanError }}</span>
              @if (!scanning && failedHashes.length > 0) {
                <button type="button" class="p-retry-link" (click)="retryFailed()">仅重扫失败项</button>
              }
            </div>
          }
        </div>
      }

      <!-- 快速滑杆微调抽屉（0ms 本地实时重算） -->
      @if (quickSlidersOpen) {
        <div class="wb-quick-sliders">
          <div class="qs-grid">
            @for (dim of dimensions; track dim.key) {
              <div class="qs-item">
                <div class="qs-label">
                  <span><i class="qs-dot" [style.background]="dim.color"></i>{{ dim.label }}</span>
                  <strong>{{ settings.weights[dim.key] }}</strong>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  class="qs-range"
                  [style.--accent]="dim.color"
                  [style.--pct]="settings.weights[dim.key] + '%'"
                  [ngModel]="settings.weights[dim.key]"
                  (ngModelChange)="onQuickWeight(dim.key, $event)"
                />
              </div>
            }
          </div>
          <div class="qs-foot">
            <div class="qs-th">
              <span>建议清理线 &lt; <strong>{{ settings.cleanupThreshold }}</strong> 分</span>
              <input
                type="range"
                min="15"
                max="70"
                step="1"
                class="qs-range mini"
                style="--accent: #F43F5E"
                [style.--pct]="((settings.cleanupThreshold - 15) / 55) * 100 + '%'"
                [ngModel]="settings.cleanupThreshold"
                (ngModelChange)="onQuickThreshold($event)"
              />
            </div>
            <span class="qs-tip">拖动即时本地重算列表与分档，零 Token 消耗</span>
          </div>
        </div>
      }

      <!-- 主体双栏工作区：左增量列表 + 右完整内容审阅与决策 -->
      <div class="wb-split">
        <!-- 左栏：分档筛选 + 增量流式列表 -->
        <aside class="wb-left">
          <div class="wl-tabs">
            <button type="button" class="wl-tab" [class.active]="filter === 'cleanup'" (click)="setFilter('cleanup')">
              <audit-icon name="trash" [size]="12"></audit-icon>
              <span>建议清理</span>
              <i class="cnt rose">{{ counts.cleanup }}</i>
            </button>
            <button type="button" class="wl-tab" [class.active]="filter === 'review'" (click)="setFilter('review')">
              <audit-icon name="note" [size]="12"></audit-icon>
              <span>待整理</span>
              <i class="cnt amber">{{ counts.review }}</i>
            </button>
            <button type="button" class="wl-tab" [class.active]="filter === 'keep'" (click)="setFilter('keep')">
              <audit-icon name="sparkle" [size]="12"></audit-icon>
              <span>保留</span>
              <i class="cnt mint">{{ counts.keep }}</i>
            </button>
            <button type="button" class="wl-tab" [class.active]="filter === 'protected'" (click)="setFilter('protected')">
              <audit-icon name="lock" [size]="12"></audit-icon>
              <span>保护</span>
              <i class="cnt violet">{{ counts.protected }}</i>
            </button>
            <button type="button" class="wl-tab" [class.active]="filter === 'unscanned'" (click)="setFilter('unscanned')">
              <audit-icon name="clock" [size]="12"></audit-icon>
              <span>未检</span>
              <i class="cnt">{{ counts.unscanned }}</i>
            </button>
            <button type="button" class="wl-tab" [class.active]="filter === 'all'" (click)="setFilter('all')">
              <span>全部</span>
              <i class="cnt">{{ counts.all }}</i>
            </button>
          </div>

          <div class="wl-controls">
            <input
              type="text"
              class="wl-search"
              [(ngModel)]="searchKeyword"
              placeholder="搜标题或 AI 诊断…"
            />
            <select class="wb-select mini" [(ngModel)]="sortMode">
              <option value="score_asc">低分优先</option>
              <option value="recent_scan">刚扫出来</option>
              <option value="score_desc">高分优先</option>
              <option value="updated_desc">最近更新</option>
            </select>
            @if (selectableVisibleCount > 0) {
              <button
                type="button"
                class="wl-sel-all"
                [class.active]="allVisibleSelected"
                (click)="toggleSelectAllVisible()"
                title="全选或取消当前列表可清理项"
              >
                {{ allVisibleSelected ? '取消' : '全选' }}
              </button>
            }
          </div>

          <div class="wl-list">
            @if (!filteredEntries.length) {
              <div class="wl-empty">
                @if (entries.length === 0) {
                  <div class="e-title">当前笔记库暂无可检测笔记</div>
                } @else if (scanning && filter === 'cleanup') {
                  <div class="e-title">正在全量扫描中…</div>
                  <div class="e-sub">检出低分笔记后会实时出现在这里</div>
                } @else if (counts.unscanned === entries.length && filter !== 'unscanned' && filter !== 'all') {
                  <div class="e-title">尚未开始 AI 体检</div>
                  <div class="e-sub">点击右上角「全量扫描」启动检测</div>
                } @else if (filter === 'cleanup') {
                  <div class="e-title clean-ok">
                    <audit-icon name="check-circle" [size]="16"></audit-icon>
                    <span>暂无建议清理的垃圾笔记</span>
                  </div>
                  <div class="e-sub">可以去「待整理」看看，或微调清理线</div>
                } @else {
                  <div class="e-title">当前筛选下暂无笔记</div>
                }
              </div>
            } @else {
              @for (item of filteredEntries; track item.noteHash) {
                <div
                  class="wl-item"
                  [class.active]="activeHash === item.noteHash"
                  [class.selected]="selectedHashes.has(item.noteHash)"
                  [class.tier-cleanup]="item.tier === 'cleanup'"
                  [class.tier-protected]="item.tier === 'protected'"
                  [class.just-scanned]="isRecentlyScanned(item)"
                  (click)="selectEntry(item)"
                >
                  <div class="wi-check" (click)="$event.stopPropagation()">
                    @if (item.tier === 'protected') {
                      <span class="lock-ic" title="受底线保护，禁止批量勾选防误删">
                        <audit-icon name="lock" [size]="13"></audit-icon>
                      </span>
                    } @else {
                      <input
                        type="checkbox"
                        [checked]="selectedHashes.has(item.noteHash)"
                        (change)="toggleSelect(item.noteHash)"
                      />
                    }
                  </div>

                  <div class="wi-score" [class]="item.tier">
                    @if (item.tier === 'unscanned') {
                      <span>--</span>
                    } @else {
                      <strong>{{ item.finalScore }}</strong>
                    }
                  </div>

                  <div class="wi-body">
                    <div class="wi-top">
                      <span class="wi-title">{{ item.title }}</span>
                      @if (item.result; as res) {
                        <span class="wi-cat" [class]="catTone(res.category)">
                          {{ catLabel(res.category) }}
                        </span>
                      }
                    </div>
                    <div class="wi-verdict">
                      @if (item.protectionReason) {
                        <span class="prot-txt">{{ item.protectionReason }}</span>
                      } @else if (item.result?.verdict) {
                        {{ item.result?.verdict }}
                      } @else {
                        待扫描 · {{ item.charCount }} 字 · 浏览 {{ item.visitCount }} 次
                      }
                    </div>
                  </div>
                </div>
              }
            }
          </div>

          <!-- 左栏底部批量操作条 -->
          @if (selectedHashes.size > 0) {
            <div class="wl-bulk">
              <span class="bulk-cnt">已选 <strong>{{ selectedHashes.size }}</strong> 篇</span>
              <div class="bulk-btns">
                <button type="button" class="wb-btn sm" (click)="selectedHashes.clear()">取消</button>
                <button type="button" class="wb-btn sm danger-solid" (click)="moveSelectedToTrash()">
                  批量移入回收站
                </button>
              </div>
            </div>
          }
        </aside>

        <!-- 右栏：完整笔记审阅与人工裁决台 -->
        <section class="wb-right">
          @if (!activeEntry) {
            <div class="wr-empty">
              <div class="wr-empty-icon">
                <audit-icon name="sparkle" [size]="28"></audit-icon>
              </div>
              @if (counts.unscanned === entries.length && entries.length > 0) {
                <h3>准备好给你的笔记库做一次 AI 体检了吗？</h3>
                <p>
                  系统会先在本地 0-Token 秒筛空白废稿与敏感凭据（绝不上传密码），再结合你的 6 维权重和习惯画像并发评估剩余笔记。扫描结果会实时增量出现在左侧列表。
                </p>
                <button type="button" class="wb-btn primary lg" [disabled]="scanning" (click)="startScan(true)">
                  {{ scanning ? '正在扫描中…' : '立即开始全量扫描' }}
                </button>
              } @else if (filter === 'cleanup' && counts.cleanup === 0) {
                <h3>当前没有「建议清理」的笔记</h3>
                <p>你可以切换到左侧「待整理」或「全部」继续审阅，或在偏好设置中微调清理线。</p>
                <div class="wr-empty-btns">
                  @if (counts.review > 0) {
                    <button type="button" class="wb-btn" (click)="setFilter('review')">
                      查看待整理 ({{ counts.review }})
                    </button>
                  }
                  <button type="button" class="wb-btn" (click)="setFilter('all')">
                    查看全部 ({{ counts.all }})
                  </button>
                </div>
              } @else {
                <h3>从左侧列表选择一篇笔记开始斟酌</h3>
                <p>点击任意条目即可在此直接查看 AI 六维诊断与完整排版正文，决定移入回收站或豁免保护。</p>
              }
            </div>
          } @else {
            <!-- 右栏顶部：诊断头卡 -->
            <div class="wr-head">
              <div class="wr-title-row">
                <h2 class="wr-title">{{ activeEntry.title }}</h2>
                <div class="wr-head-btns">
                  <button
                    type="button"
                    class="wb-btn sm"
                    [disabled]="scanning"
                    (click)="rescanSingle(activeEntry)"
                  >
                    <audit-icon name="refresh" [size]="12"></audit-icon>
                    <span>重测此篇</span>
                  </button>
                  <button type="button" class="wb-btn sm" (click)="openInEditor(activeEntry)">
                    ↗ 在编辑器中打开
                  </button>
                </div>
              </div>

              <div class="wr-meta-row">
                <span class="wr-tier-pill" [class]="activeEntry.tier">
                  @if (activeEntry.tier === 'unscanned') {
                    未检测
                  } @else {
                    <strong>{{ activeEntry.finalScore }}</strong> 分 · {{ tierLabel(activeEntry.tier) }}
                  }
                </span>

                @if (activeEntry.result; as res) {
                  <span class="wr-cat-pill" [class]="catTone(res.category)">
                    <audit-icon [name]="catIcon(res.category)" [size]="12"></audit-icon>
                    <span>{{ catLabel(res.category) }}</span>
                  </span>
                  @if (activeEntry.habitDelta !== 0) {
                    <span
                      class="wr-habit-pill"
                      [class.pos]="activeEntry.habitDelta > 0"
                      [class.neg]="activeEntry.habitDelta < 0"
                      [title]="habitDeltaTooltip(activeEntry)"
                    >
                      <audit-icon name="brain" [size]="12"></audit-icon>
                      <span>习惯 {{ activeEntry.habitDelta > 0 ? '+' + activeEntry.habitDelta : activeEntry.habitDelta }}</span>
                    </span>
                  }
                  @for (tk of activeEntry.traits; track tk) {
                    <span class="wr-trait-pill" [title]="traitDesc(tk)">
                      <audit-icon [name]="traitIcon(tk)" [size]="12"></audit-icon>
                      <span>{{ traitLabel(tk) }}</span>
                    </span>
                  }
                  @if (activeEntry.stale) {
                    <span class="wr-warn-pill">正文已有改动</span>
                  }
                }

                @if (activeEntry.duplicateOfTitle) {
                  <button
                    type="button"
                    class="wr-dup-btn"
                    title="点击跳转到相似笔记对比"
                    (click)="jumpToDuplicate(activeEntry)"
                  >
                    <audit-icon name="alert" [size]="12"></audit-icon>
                    <span>疑似与「{{ activeEntry.duplicateOfTitle }}」重复 · 查看对比</span>
                  </button>
                }

                <span class="wr-stat-text">
                  {{ activeEntry.charCount }} 字 · 浏览 {{ activeEntry.visitCount }} 次 · {{ formatAge(activeEntry) }}
                  @if (activeEntry.result?.analyzedBy) {
                    · {{ analyzedByLabel(activeEntry.result!.analyzedBy) }}
                  }
                </span>
              </div>

              <!-- AI 诊断理由 -->
              <div class="wr-verdict-box" [class]="activeEntry.tier">
                <span class="vb-tag">
                  {{ activeEntry.tier === 'protected' ? '保护依据' : 'AI 诊断' }}
                </span>
                <span class="vb-text">
                  @if (activeEntry.protectionReason) {
                    <strong>{{ activeEntry.protectionReason }}</strong>
                    @if (activeEntry.result?.verdict) {
                      <span> — {{ activeEntry.result?.verdict }}</span>
                    }
                  } @else if (activeEntry.result?.verdict) {
                    {{ activeEntry.result?.verdict }}
                  } @else {
                    该笔记尚未检测，你可以点击右上角「重测此篇」或先浏览下方完整内容后自行决定删留。
                  }
                </span>
              </div>

              <!-- 六维评分明细条 -->
              @if (activeEntry.result; as res) {
                <div class="wr-dims">
                  <div class="d-cell">
                    <span>不可替代</span>
                    <i><b style="background:#A78BFA" [style.width.%]="res.irreplaceability"></b></i>
                    <em>{{ res.irreplaceability }}</em>
                  </div>
                  <div class="d-cell">
                    <span>实操复用</span>
                    <i><b style="background:#38BDF8" [style.width.%]="res.reusability"></b></i>
                    <em>{{ res.reusability }}</em>
                  </div>
                  <div class="d-cell">
                    <span>信息有效</span>
                    <i><b style="background:#34D399" [style.width.%]="res.signal"></b></i>
                    <em>{{ res.signal }}</em>
                  </div>
                  <div class="d-cell">
                    <span>长期保鲜</span>
                    <i><b style="background:#FBBF24" [style.width.%]="res.longevity"></b></i>
                    <em>{{ res.longevity }}</em>
                  </div>
                  <div class="d-cell">
                    <span>唯一性</span>
                    <i><b style="background:#FB923C" [style.width.%]="activeEntry.redundancyScore"></b></i>
                    <em>{{ activeEntry.redundancyScore }}</em>
                  </div>
                  <div class="d-cell">
                    <span>翻看热度</span>
                    <i><b style="background:#F472B6" [style.width.%]="activeEntry.activityScore"></b></i>
                    <em>{{ activeEntry.activityScore }}</em>
                  </div>
                </div>
              }
            </div>

            <!-- 视图切换条 -->
            <div class="wr-view-bar">
              <div class="seg-group">
                <button
                  type="button"
                  class="seg-btn"
                  [class.active]="previewMode === 'rendered'"
                  (click)="setPreviewMode('rendered')"
                >
                  渲染视图
                </button>
                <button
                  type="button"
                  class="seg-btn"
                  [class.active]="previewMode === 'raw'"
                  (click)="setPreviewMode('raw')"
                >
                  原文源码
                </button>
              </div>
              <button type="button" class="copy-btn" (click)="copyActiveContent()">
                @if (copiedFeedback) {
                  <audit-icon name="check" [size]="12"></audit-icon>
                  <span>已复制全文</span>
                } @else {
                  <span>复制全文</span>
                }
              </button>
            </div>

            <!-- 完整正文审阅区（复用主笔记模块超大文档虚拟分段渲染引擎；加载遮罩仅覆盖右侧正文区） -->
            <div class="wr-content-stage">
              <div class="wr-content preview-container" #wrContentRef>
                @if (activeEntry.charCount === 0) {
                  <div class="wr-blank-note">
                    <div class="bn-title">（此笔记正文为空，仅包含标题）</div>
                    <div class="bn-sub">你可以直接点击下方「移入回收站」清理，或点右上角「在编辑器中打开」补充内容。</div>
                  </div>
                } @else if (previewMode === 'rendered') {
                  @if (deferredMdHash !== activeEntry.noteHash) {
                    <markdown-component
                      class="audit-md-host"
                      [noteId]="activeEntry.noteId"
                      [markdown]="activeEntry.content"
                      [title]="activeEntry.title"
                      [readonlyNote]="true"
                      [hideDocHeader]="true"
                      [active]="previewMode === 'rendered'"
                    ></markdown-component>
                  }
                } @else {
                  @if (isRawTruncated(activeEntry)) {
                    <div class="wb-raw-large-bar">
                      <span>
                        超大文档（{{ formatSize(activeEntry.content.length) }} · 共 {{ activeEntry.content.length.toLocaleString() }} 字），为防卡顿当前展示前 {{ rawVisibleChars.toLocaleString() }} 字
                      </span>
                      <div class="wrl-actions">
                        <button type="button" class="wb-btn sm" (click)="loadMoreRaw()">再加载 10 万字</button>
                        <button type="button" class="wb-btn sm primary" (click)="openInEditor(activeEntry)">在编辑器中完整查看</button>
                      </div>
                    </div>
                  }
                  <pre class="wb-raw-pre">{{ getRawPreviewText(activeEntry) }}</pre>
                }
              </div>
              <doc-loading-mask #auditDocMaskRef></doc-loading-mask>
            </div>

            <!-- 底部固定人工裁决栏 -->
            <footer class="wr-decision">
              <div class="wd-left">
                @if (activeEntry.tier !== 'protected') {
                  <button
                    type="button"
                    class="wb-btn danger-solid"
                    (click)="trashActiveEntry()"
                  >
                    <audit-icon name="trash" [size]="13"></audit-icon>
                    <span>移入回收站</span>
                  </button>
                } @else {
                  <span class="wd-lock-hint">
                    <audit-icon name="lock" [size]="13"></audit-icon>
                    <span>{{ activeEntry.result?.protectedByUser ? '已由你豁免保护' : '已受资产保护，防误删' }}</span>
                  </span>
                  @if (!activeEntry.result?.protectedByUser) {
                    <button
                      type="button"
                      class="wb-btn ghost"
                      (click)="dismissProtectionActive()"
                    >
                      <span>解除误报保护</span>
                    </button>
                  }
                }

                <button
                  type="button"
                  class="wb-btn"
                  [class.protect-active]="activeEntry.result?.protectedByUser"
                  (click)="toggleProtectActive()"
                >
                  <audit-icon name="shield" [size]="13"></audit-icon>
                  <span>{{ activeEntry.result?.protectedByUser ? '取消豁免保护' : '保留并豁免保护' }}</span>
                </button>

                <button type="button" class="wb-btn ghost" (click)="stepSelection(1)">
                  <audit-icon name="skip" [size]="13"></audit-icon>
                  <span>跳过看下一篇</span>
                </button>
              </div>

              <div class="wd-keys">
                <span>↑/↓ 切换</span>
                <span>D 移入回收站</span>
                <span>P 豁免保护</span>
              </div>
            </footer>
          }
        </section>
      </div>

      <!-- 移入回收站后的 5 秒撤销提示条 -->
      @if (undoToast) {
        <div class="wb-undo-toast">
          <span>{{ undoToast.label }}（已静默学习本次偏好）</span>
          <button type="button" class="undo-btn" (click)="undoLastTrash()">撤销恢复</button>
          <button type="button" class="undo-close" (click)="dismissUndo()">×</button>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-width: 0;
      min-height: 0;
      background: #181B23;
      color: #E2E8F0;
      font-family: SF Pro SC, SF Pro Text, PingFang SC, -apple-system, BlinkMacSystemFont, sans-serif;
    }
    .wb-shell {
      position: relative;
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 0;
    }

    /* 顶部栏（避开上方 drag strip，同时保持按钮在最上层可点） */
    .wb-header {
      position: relative;
      z-index: 12;
      padding: 16px 20px 13px;
      border-bottom: 1px solid rgba(255, 255, 255, .07);
      background: rgba(255, 255, 255, .018);
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: wrap;
    }
    .wb-h-left {
      min-width: 0;
    }
    .wb-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 4px;
    }
    .wb-spark {
      color: #A78BFA;
      font-size: 16px;
    }
    .wb-title {
      margin: 0;
      font-size: 15.5px;
      font-weight: 600;
      color: #F4F7FC;
    }
    .wb-sub {
      font-size: 12px;
      color: rgba(148, 163, 184, .82);
    }
    .wb-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      border: 1px solid transparent;
      &.ok {
        background: rgba(52, 211, 153, .13);
        border-color: rgba(52, 211, 153, .3);
        color: #6EE7B7;
      }
      &.warn {
        background: rgba(251, 191, 36, .14);
        border-color: rgba(251, 191, 36, .38);
        color: #FDE68A;
        cursor: pointer;
        &:hover { background: rgba(251, 191, 36, .24); }
      }
      &.violet {
        background: rgba(139, 92, 246, .16);
        border-color: rgba(167, 139, 250, .35);
        color: #DDD6FE;
        cursor: pointer;
        &:hover { background: rgba(139, 92, 246, .26); }
      }
    }
    .wb-h-actions {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
    }

    .wb-select {
      height: 30px;
      padding: 0 9px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, .11);
      background: #14171F;
      color: #E2E8F0;
      font-size: 12px;
      outline: none;
      cursor: pointer;
      &.mini { height: 28px; font-size: 11.5px; padding: 0 7px; }
      &:disabled { opacity: .5; cursor: not-allowed; }
    }

    .wb-btn {
      height: 30px;
      padding: 0 12px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, .12);
      background: rgba(255, 255, 255, .05);
      color: #E2E8F0;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      transition: background .15s ease, border-color .15s ease;
      &:hover:not(:disabled) { background: rgba(255, 255, 255, .11); }
      &:disabled { opacity: .45; cursor: not-allowed; }
      &.sm { height: 27px; padding: 0 10px; font-size: 11.5px; }
      &.lg { height: 36px; padding: 0 18px; font-size: 13px; }
      &.active {
        border-color: rgba(167, 139, 250, .55);
        background: rgba(139, 92, 246, .22);
        color: #EDE9FE;
      }
      &.primary {
        border-color: transparent;
        background: linear-gradient(135deg, #3B82F6 0%, #6366F1 100%);
        color: #FFF;
        font-weight: 600;
        &:hover:not(:disabled) { filter: brightness(1.08); }
      }
      &.warn-btn {
        border-color: rgba(251, 191, 36, .42);
        background: rgba(251, 191, 36, .16);
        color: #FDE68A;
      }
      &.danger {
        border-color: rgba(244, 63, 94, .48);
        background: rgba(244, 63, 94, .18);
        color: #FDA4AF;
        &:hover { background: rgba(244, 63, 94, .3); color: #FFF; }
      }
      &.danger-solid {
        border-color: transparent;
        background: #E11D48;
        color: #FFF;
        font-weight: 600;
        &:hover { background: #F43F5E; }
      }
      &.protect-active {
        border-color: rgba(167, 139, 250, .48);
        background: rgba(139, 92, 246, .22);
        color: #DDD6FE;
      }
      &.ghost {
        background: transparent;
        border-color: rgba(255, 255, 255, .08);
        color: #94A3B8;
        &:hover { color: #E2E8F0; background: rgba(255, 255, 255, .06); }
      }
    }

    /* 进度条 */
    .wb-progress {
      padding: 9px 20px;
      background: rgba(59, 130, 246, .08);
      border-bottom: 1px solid rgba(96, 165, 250, .2);
      display: flex;
      flex-direction: column;
      gap: 6px;
      &.has-err {
        background: rgba(244, 63, 94, .09);
        border-bottom-color: rgba(244, 63, 94, .26);
      }
      .p-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        font-size: 12px;
      }
      .p-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        color: #CBD5E1;
      }
      .p-pulse {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #38BDF8;
        box-shadow: 0 0 0 0 rgba(56, 189, 248, .7);
        animation: wbPulse 1.4s infinite;
        flex-shrink: 0;
      }
      .p-stage {
        padding: 1px 7px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 600;
        background: rgba(56, 189, 248, .18);
        color: #7DD3FC;
        flex-shrink: 0;
      }
      .p-msg {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .p-right {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      .p-chip {
        padding: 1px 7px;
        border-radius: 999px;
        font-size: 11px;
        background: rgba(255, 255, 255, .07);
        color: #CBD5E1;
        font-variant-numeric: tabular-nums;
        &.rose { background: rgba(244, 63, 94, .2); color: #FDA4AF; }
        &.amber { background: rgba(251, 191, 36, .18); color: #FDE68A; }
      }
      .p-eta {
        font-size: 11px;
        color: rgba(148, 163, 184, .9);
        font-variant-numeric: tabular-nums;
      }
      .p-pct {
        font-size: 12px;
        color: #93C5FD;
        font-variant-numeric: tabular-nums;
      }
      .p-dismiss {
        border: none;
        background: transparent;
        color: rgba(148, 163, 184, .75);
        font-size: 15px;
        cursor: pointer;
        padding: 0 4px;
        &:hover { color: #FFF; }
      }
      .p-track {
        height: 4px;
        border-radius: 999px;
        background: rgba(255, 255, 255, .1);
        overflow: hidden;
      }
      .p-fill {
        height: 100%;
        border-radius: 999px;
        background: linear-gradient(90deg, #38BDF8 0%, #8B5CF6 100%);
        transition: width .22s ease;
      }
      .p-err-line {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        font-size: 11.5px;
        color: #FDA4AF;
      }
      .p-retry-link {
        border: none;
        background: transparent;
        color: #FDE68A;
        text-decoration: underline;
        cursor: pointer;
        font-size: 11.5px;
      }
    }

    @keyframes wbPulse {
      0% { box-shadow: 0 0 0 0 rgba(56, 189, 248, .7); }
      70% { box-shadow: 0 0 0 6px rgba(56, 189, 248, 0); }
      100% { box-shadow: 0 0 0 0 rgba(56, 189, 248, 0); }
    }

    /* 快速滑杆抽屉 */
    .wb-quick-sliders {
      padding: 12px 20px;
      background: rgba(12, 15, 22, .65);
      border-bottom: 1px solid rgba(255, 255, 255, .07);
      .qs-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 10px 18px;
      }
      .qs-item { display: flex; flex-direction: column; gap: 5px; }
      .qs-label {
        display: flex;
        justify-content: space-between;
        font-size: 11.5px;
        color: #CBD5E1;
        .qs-dot {
          display: inline-block;
          width: 7px;
          height: 7px;
          border-radius: 50%;
          margin-right: 6px;
        }
        strong { font-variant-numeric: tabular-nums; color: #F8FAFC; }
      }
      .qs-range {
        -webkit-appearance: none;
        width: 100%;
        height: 5px;
        border-radius: 999px;
        outline: none;
        cursor: pointer;
        background: linear-gradient(
          to right,
          var(--accent, #60A5FA) 0%,
          var(--accent, #60A5FA) var(--pct, 50%),
          rgba(255, 255, 255, .12) var(--pct, 50%),
          rgba(255, 255, 255, .12) 100%
        );
        &::-webkit-slider-thumb {
          -webkit-appearance: none;
          width: 13px;
          height: 13px;
          border-radius: 50%;
          background: #FFF;
          border: 2px solid var(--accent, #60A5FA);
        }
        &.mini { width: 150px; }
      }
      .qs-foot {
        margin-top: 10px;
        padding-top: 8px;
        border-top: 1px solid rgba(255, 255, 255, .06);
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11.5px;
        color: rgba(148, 163, 184, .85);
      }
      .qs-th {
        display: flex;
        align-items: center;
        gap: 10px;
        strong { color: #FDA4AF; }
      }
    }

    /* 双栏主区 */
    .wb-split {
      flex: 1;
      min-height: 0;
      display: flex;
      overflow: hidden;
    }

    /* 左栏：增量列表 */
    .wb-left {
      width: clamp(320px, 34%, 420px);
      flex-shrink: 0;
      border-right: 1px solid rgba(255, 255, 255, .07);
      background: #161921;
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    .wl-tabs {
      padding: 10px 12px 8px;
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      border-bottom: 1px solid rgba(255, 255, 255, .06);
    }
    .wl-tab {
      height: 26px;
      padding: 0 8px;
      border-radius: 7px;
      border: 1px solid rgba(255, 255, 255, .07);
      background: rgba(255, 255, 255, .025);
      color: #94A3B8;
      font-size: 11.5px;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
      &:hover { background: rgba(255, 255, 255, .07); color: #E2E8F0; }
      &.active {
        background: rgba(59, 130, 246, .18);
        border-color: rgba(96, 165, 250, .48);
        color: #F8FAFC;
      }
      .cnt {
        font-style: normal;
        padding: 0 5px;
        border-radius: 999px;
        font-size: 10.5px;
        font-variant-numeric: tabular-nums;
        background: rgba(255, 255, 255, .08);
        &.rose { background: rgba(244, 63, 94, .22); color: #FDA4AF; }
        &.amber { background: rgba(251, 191, 36, .18); color: #FDE68A; }
        &.mint { background: rgba(52, 211, 153, .18); color: #6EE7B7; }
        &.violet { background: rgba(167, 139, 250, .2); color: #DDD6FE; }
      }
    }
    .wl-controls {
      padding: 8px 12px;
      display: flex;
      align-items: center;
      gap: 6px;
      border-bottom: 1px solid rgba(255, 255, 255, .06);
    }
    .wl-search {
      flex: 1;
      min-width: 0;
      height: 28px;
      padding: 0 9px;
      border-radius: 7px;
      border: 1px solid rgba(255, 255, 255, .09);
      background: #11141B;
      color: #E2E8F0;
      font-size: 12px;
      outline: none;
      &:focus { border-color: rgba(96, 165, 250, .55); }
      &::placeholder { color: rgba(148, 163, 184, .55); }
    }
    .wl-sel-all {
      height: 28px;
      padding: 0 8px;
      border-radius: 7px;
      border: 1px solid rgba(255, 255, 255, .09);
      background: rgba(255, 255, 255, .04);
      color: #CBD5E1;
      font-size: 11px;
      cursor: pointer;
      white-space: nowrap;
      &:hover { background: rgba(255, 255, 255, .1); }
      &.active { border-color: rgba(96, 165, 250, .5); color: #93C5FD; }
    }

    .wl-list {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .wl-empty {
      margin: auto;
      text-align: center;
      padding: 36px 16px;
      color: rgba(148, 163, 184, .75);
      .e-title {
        font-size: 13px;
        color: #CBD5E1;
        margin-bottom: 6px;
        &.clean-ok {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: #6EE7B7;
        }
      }
      .e-sub { font-size: 11.5px; line-height: 1.5; }
    }
    .wl-item {
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 9px 10px;
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, .06);
      background: rgba(255, 255, 255, .02);
      cursor: pointer;
      transition: background .14s ease, border-color .14s ease, box-shadow .2s ease;
      &:hover { background: rgba(255, 255, 255, .055); }
      &.tier-cleanup {
        border-color: rgba(244, 63, 94, .18);
        background: rgba(244, 63, 94, .035);
      }
      &.tier-protected {
        border-color: rgba(167, 139, 250, .18);
        background: rgba(139, 92, 246, .03);
      }
      &.selected {
        border-color: rgba(96, 165, 250, .42);
      }
      &.active {
        background: rgba(59, 130, 246, .16);
        border-color: rgba(96, 165, 250, .62);
        box-shadow: inset 3px 0 0 #60A5FA;
      }
      &.just-scanned {
        animation: itemStreamIn .7s ease;
      }
    }
    @keyframes itemStreamIn {
      0% { background: rgba(99, 102, 241, .28); border-color: rgba(129, 140, 248, .7); }
      100% {}
    }

    .wi-check {
      width: 18px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      input { width: 14px; height: 14px; accent-color: #3B82F6; cursor: pointer; }
      .lock-ic { font-size: 12px; opacity: .82; }
    }
    .wi-score {
      width: 34px;
      height: 32px;
      border-radius: 8px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
      background: rgba(255, 255, 255, .06);
      color: #94A3B8;
      border: 1px solid rgba(255, 255, 255, .08);
      &.cleanup { background: rgba(244, 63, 94, .18); border-color: rgba(244, 63, 94, .35); color: #FDA4AF; }
      &.review { background: rgba(251, 191, 36, .16); border-color: rgba(251, 191, 36, .34); color: #FDE68A; }
      &.keep { background: rgba(52, 211, 153, .15); border-color: rgba(52, 211, 153, .32); color: #6EE7B7; }
      &.protected { background: rgba(167, 139, 250, .18); border-color: rgba(167, 139, 250, .36); color: #DDD6FE; }
    }
    .wi-body {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .wi-top {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .wi-title {
      flex: 1;
      min-width: 0;
      font-size: 12.5px;
      font-weight: 600;
      color: #F1F5F9;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wi-cat {
      flex-shrink: 0;
      padding: 0 5px;
      border-radius: 5px;
      font-size: 10px;
      line-height: 17px;
      background: rgba(255, 255, 255, .07);
      color: #CBD5E1;
      &.gold { background: rgba(245, 185, 66, .18); color: #FDE68A; }
      &.sky { background: rgba(56, 189, 248, .16); color: #7DD3FC; }
      &.violet { background: rgba(167, 139, 250, .16); color: #DDD6FE; }
      &.amber { background: rgba(251, 146, 60, .16); color: #FED7AA; }
      &.rose { background: rgba(244, 63, 94, .18); color: #FDA4AF; }
    }
    .wi-verdict {
      font-size: 11px;
      color: rgba(148, 163, 184, .82);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      .prot-txt { color: #C4B5FD; }
    }

    .wl-bulk {
      padding: 9px 12px;
      border-top: 1px solid rgba(255, 255, 255, .08);
      background: rgba(15, 18, 26, .92);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      .bulk-cnt {
        font-size: 12px;
        color: #CBD5E1;
        strong { color: #FDA4AF; }
      }
      .bulk-btns { display: flex; gap: 6px; }
    }

    /* 右栏：审阅与决策区 */
    .wb-right {
      flex: 1;
      min-width: 0;
      min-height: 0;
      display: flex;
      flex-direction: column;
      background: #1B1F29;
    }
    .wr-empty {
      margin: auto;
      max-width: 440px;
      text-align: center;
      padding: 32px;
      .wr-empty-icon {
        font-size: 32px;
        color: #A78BFA;
        margin-bottom: 10px;
      }
      h3 {
        margin: 0 0 8px;
        font-size: 16px;
        font-weight: 600;
        color: #F1F5F9;
      }
      p {
        margin: 0 0 18px;
        font-size: 12.5px;
        line-height: 1.65;
        color: rgba(148, 163, 184, .88);
      }
      .wr-empty-btns {
        display: flex;
        justify-content: center;
        gap: 10px;
      }
    }

    .wr-head {
      padding: 16px 22px 13px;
      border-bottom: 1px solid rgba(255, 255, 255, .07);
      background: rgba(255, 255, 255, .016);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .wr-title-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }
    .wr-title {
      margin: 0;
      font-size: 17px;
      font-weight: 600;
      color: #F8FAFC;
      line-height: 1.35;
      user-select: text;
      word-break: break-word;
    }
    .wr-head-btns {
      display: flex;
      gap: 6px;
      flex-shrink: 0;
    }
    .wr-meta-row {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
    }
    .wr-tier-pill {
      padding: 2px 9px;
      border-radius: 7px;
      font-size: 11.5px;
      background: rgba(255, 255, 255, .07);
      color: #CBD5E1;
      &.cleanup { background: rgba(244, 63, 94, .18); color: #FDA4AF; }
      &.review { background: rgba(251, 191, 36, .16); color: #FDE68A; }
      &.keep { background: rgba(52, 211, 153, .16); color: #6EE7B7; }
      &.protected { background: rgba(167, 139, 250, .2); color: #DDD6FE; }
    }
    .wr-cat-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 8px;
      border-radius: 7px;
      font-size: 11px;
      background: rgba(255, 255, 255, .07);
      color: #CBD5E1;
      &.gold { background: rgba(245, 185, 66, .18); color: #FDE68A; }
      &.sky { background: rgba(56, 189, 248, .16); color: #7DD3FC; }
      &.violet { background: rgba(167, 139, 250, .16); color: #DDD6FE; }
      &.amber { background: rgba(251, 146, 60, .16); color: #FED7AA; }
      &.rose { background: rgba(244, 63, 94, .18); color: #FDA4AF; }
    }
    .wr-habit-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      border-radius: 7px;
      font-size: 11px;
      &.pos { background: rgba(52, 211, 153, .16); color: #6EE7B7; }
      &.neg { background: rgba(244, 63, 94, .16); color: #FDA4AF; }
    }
    .wr-trait-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      border-radius: 7px;
      font-size: 11px;
      background: rgba(56, 189, 248, .1);
      border: 1px solid rgba(56, 189, 248, .22);
      color: #BAE6FD;
    }
    .wr-warn-pill {
      padding: 2px 7px;
      border-radius: 7px;
      font-size: 11px;
      background: rgba(251, 191, 36, .16);
      color: #FDE68A;
    }
    .wr-dup-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 8px;
      border-radius: 7px;
      border: 1px solid rgba(251, 146, 60, .38);
      background: rgba(251, 146, 60, .14);
      color: #FED7AA;
      font-size: 11px;
      cursor: pointer;
      &:hover { background: rgba(251, 146, 60, .26); }
    }
    .wr-stat-text {
      font-size: 11.5px;
      color: rgba(148, 163, 184, .82);
    }

    .wr-verdict-box {
      padding: 8px 12px;
      border-radius: 9px;
      border: 1px solid rgba(255, 255, 255, .07);
      background: rgba(255, 255, 255, .03);
      display: flex;
      align-items: baseline;
      gap: 8px;
      font-size: 12.5px;
      line-height: 1.5;
      &.cleanup {
        border-color: rgba(244, 63, 94, .28);
        background: rgba(244, 63, 94, .08);
      }
      &.protected {
        border-color: rgba(167, 139, 250, .3);
        background: rgba(139, 92, 246, .09);
      }
      .vb-tag {
        flex-shrink: 0;
        padding: 1px 6px;
        border-radius: 5px;
        font-size: 10.5px;
        font-weight: 600;
        background: rgba(255, 255, 255, .1);
        color: #E2E8F0;
      }
      .vb-text { color: #E2E8F0; }
    }

    .wr-dims {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 7px;
      .d-cell {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 4px 8px;
        border-radius: 7px;
        background: rgba(255, 255, 255, .03);
        border: 1px solid rgba(255, 255, 255, .055);
        font-size: 10.5px;
        color: rgba(148, 163, 184, .88);
        span { white-space: nowrap; }
        i {
          flex: 1;
          min-width: 18px;
          height: 4px;
          border-radius: 999px;
          background: rgba(255, 255, 255, .1);
          overflow: hidden;
          display: block;
        }
        b { display: block; height: 100%; border-radius: 999px; }
        em { font-style: normal; font-weight: 600; font-variant-numeric: tabular-nums; color: #F1F5F9; }
      }
    }

    .wr-view-bar {
      padding: 7px 22px;
      border-bottom: 1px solid rgba(255, 255, 255, .055);
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: rgba(0, 0, 0, .14);
      .seg-group {
        display: inline-flex;
        padding: 2px;
        border-radius: 7px;
        background: rgba(255, 255, 255, .05);
      }
      .seg-btn {
        height: 24px;
        padding: 0 10px;
        border: none;
        border-radius: 5px;
        background: transparent;
        color: #94A3B8;
        font-size: 11.5px;
        cursor: pointer;
        &.active { background: rgba(255, 255, 255, .12); color: #F8FAFC; font-weight: 500; }
      }
      .copy-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 24px;
        padding: 0 9px;
        border-radius: 6px;
        border: 1px solid rgba(255, 255, 255, .09);
        background: transparent;
        color: #94A3B8;
        font-size: 11px;
        cursor: pointer;
        &:hover { color: #F8FAFC; background: rgba(255, 255, 255, .07); }
      }
    }

    .wr-content-stage {
      flex: 1;
      min-height: 0;
      position: relative;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .wr-content {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 18px 26px 28px;
      user-select: text;
    }
    .audit-md-host {
      background: transparent !important;
      min-height: auto;
    }
    .wb-raw-large-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 9px 12px;
      margin-bottom: 12px;
      border-radius: 9px;
      border: 1px solid rgba(96, 165, 250, .28);
      background: rgba(59, 130, 246, .1);
      color: #BFDBFE;
      font-size: 12px;
      .wrl-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
    }
    .wr-blank-note {
      margin: 40px auto;
      max-width: 380px;
      text-align: center;
      padding: 24px;
      border-radius: 12px;
      border: 1px dashed rgba(255, 255, 255, .14);
      background: rgba(255, 255, 255, .02);
      .bn-title { font-size: 13.5px; color: #CBD5E1; margin-bottom: 6px; }
      .bn-sub { font-size: 12px; color: rgba(148, 163, 184, .8); line-height: 1.6; }
    }
    .wb-raw-pre {
      margin: 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace;
      font-size: 12.5px;
      line-height: 1.68;
      color: #CBD5E1;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .wb-md-render {
      background: transparent !important;
      color: #DCE4F0;
      font-size: 14px;
      line-height: 1.72;
      max-width: 780px;
      ::ng-deep img { max-width: 100%; border-radius: 8px; }
      ::ng-deep pre {
        background: #12151E !important;
        border: 1px solid rgba(255, 255, 255, .08);
        border-radius: 8px;
        padding: 12px 14px;
        overflow-x: auto;
      }
      ::ng-deep code {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12.5px;
      }
      ::ng-deep a { color: #7DD3FC; }
      ::ng-deep blockquote {
        border-left: 3px solid rgba(148, 163, 184, .35);
        color: #94A3B8;
        padding-left: 12px;
        margin-left: 0;
      }
    }

    /* 底部决策栏 */
    .wr-decision {
      padding: 12px 22px;
      border-top: 1px solid rgba(255, 255, 255, .08);
      background: rgba(14, 17, 24, .92);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      .wd-left {
        display: flex;
        align-items: center;
        gap: 9px;
        flex-wrap: wrap;
      }
      .wd-lock-hint {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 10px;
        border-radius: 8px;
        font-size: 12px;
        background: rgba(139, 92, 246, .16);
        border: 1px solid rgba(167, 139, 250, .35);
        color: #DDD6FE;
      }
      .wd-keys {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 11px;
        color: rgba(148, 163, 184, .7);
      }
    }

    /* 撤销轻提示 */
    .wb-undo-toast {
      position: absolute;
      right: 22px;
      bottom: 66px;
      z-index: 30;
      padding: 9px 14px;
      border-radius: 10px;
      background: #10131B;
      border: 1px solid rgba(96, 165, 250, .42);
      box-shadow: 0 12px 32px rgba(0, 0, 0, .55);
      display: flex;
      align-items: center;
      gap: 12px;
      font-size: 12.5px;
      color: #E2E8F0;
      .undo-btn {
        height: 25px;
        padding: 0 10px;
        border-radius: 6px;
        border: none;
        background: #3B82F6;
        color: #FFF;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        &:hover { background: #60A5FA; }
      }
      .undo-close {
        border: none;
        background: transparent;
        color: #94A3B8;
        font-size: 16px;
        cursor: pointer;
        padding: 0 2px;
        &:hover { color: #FFF; }
      }
    }
  `],
})
export class NoteAuditWorkbenchComponent implements OnInit, OnDestroy {
  readonly dimensions = AUDIT_DIMENSIONS;

  quickSlidersOpen = false;
  progressDismissed = false;
  scanScope: NoteAuditScanScope = 'all';
  filter: FilterTab = 'cleanup';
  sortMode: SortMode = 'score_asc';
  previewMode: PreviewMode = 'rendered';
  searchKeyword = '';

  entries: NoteAuditScoredEntry[] = [];
  settings: NoteAuditSettings = createDefaultAuditSettings();
  habit: HabitProfile = createEmptyHabitProfile(createDefaultAuditSettings().weights);
  llmConfigured = false;
  llmModel = '';
  scanning = false;
  progress: NoteAuditProgressPayload | null = null;
  failedHashes: string[] = [];
  lastScanError: string | null = null;
  scanStartedAt: number | null = null;

  @ViewChild('wrContentRef') wrContentRef?: ElementRef<HTMLDivElement>;
  @ViewChild('auditDocMaskRef') auditDocMaskRef?: DocLoadingMaskComponent;

  activeHash: string | null = null;
  deferredMdHash: string | null = null;
  selectedHashes = new Set<string>();
  copiedFeedback = false;
  undoToast: UndoToastState | null = null;
  rawVisibleChars = 80_000;

  private subs = new Subscription();
  private rawCacheKey = '';
  private rawCacheText = '';
  private copyTimer: any = null;
  private undoTimer: any = null;
  private userChosenFilter = false;
  private selectSeq = 0;
  private activeMaskOwned = false;

  constructor(
    private auditService: NoteAuditService,
    private noteService: NoteService,
    private listBarService: ListBarService,
    private appService: AppService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    private markdownService: MarkdownService,
    private readerService: NoteReaderService
  ) {}

  ngOnInit(): void {
    this.subs.add(
      this.auditService.entries$.subscribe((list) => {
        this.entries = list;
        const map = new Map(list.map((e) => [e.noteHash, e]));
        for (const h of Array.from(this.selectedHashes)) {
          const item = map.get(h);
          if (!item || item.tier === 'protected') {
            this.selectedHashes.delete(h);
          }
        }
        // 首次进入且未扫过时，若用户还没点过 tab，切到「全部」方便看到笔记清单
        if (!this.userChosenFilter && list.length > 0) {
          if (this.counts.cleanup === 0 && this.counts.unscanned === list.length) {
            this.filter = 'all';
          } else if (this.counts.cleanup > 0 && this.filter === 'all' && this.scanning) {
            this.filter = 'cleanup';
          }
        }
        this.ensureValidSelection();
        this.cdr.markForCheck();
      })
    );

    this.subs.add(
      this.auditService.settings$.subscribe((s) => {
        this.settings = {...s, weights: {...s.weights}};
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.auditService.habitProfile$.subscribe((h) => {
        this.habit = h;
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.auditService.llmConfigured$.subscribe((ok) => {
        this.llmConfigured = ok;
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.auditService.llmModel$.subscribe((m) => {
        this.llmModel = m;
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.auditService.scanning$.subscribe((s) => {
        if (s) this.progressDismissed = false;
        this.scanning = s;
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.auditService.scanProgress$.subscribe((p) => {
        this.progress = p;
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.auditService.failedHashes$.subscribe((f) => {
        this.failedHashes = f;
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.auditService.lastScanError$.subscribe((e) => {
        this.lastScanError = e;
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.auditService.scanStartedAt$.subscribe((ts) => {
        this.scanStartedAt = ts;
        this.cdr.markForCheck();
      })
    );

    void this.auditService.ensureInitialized({ includeContent: true }).then(() => {
      void this.auditService.refreshState();
    });
  }

  ngOnDestroy(): void {
    this.selectSeq++;
    if (this.activeMaskOwned) {
      this.activeMaskOwned = false;
      this.auditDocMaskRef?.hide(0);
    }
    this.subs.unsubscribe();
    clearTimeout(this.copyTimer);
    clearTimeout(this.undoTimer);
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(ev: KeyboardEvent): void {
    if (isEditableKeyboardEvent(ev)) {
      return;
    }
    if (ev.metaKey || ev.ctrlKey || ev.altKey) {
      return;
    }
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      this.stepSelection(1);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      this.stepSelection(-1);
    } else if ((ev.key === 'd' || ev.key === 'D') && this.activeEntry && this.activeEntry.tier !== 'protected') {
      ev.preventDefault();
      void this.trashActiveEntry();
    } else if ((ev.key === 'p' || ev.key === 'P') && this.activeEntry) {
      ev.preventDefault();
      void this.toggleProtectActive();
    }
  }

  get showProgressStrip(): boolean {
    if (this.scanning) return true;
    if (this.progressDismissed) return false;
    return !!(this.progress && (this.progress.finished || this.progress.cancelled || this.lastScanError));
  }

  get progressPercent(): number {
    if (!this.progress || !this.progress.total) return 0;
    return Math.min(100, Math.round((this.progress.done / this.progress.total) * 100));
  }

  get etaText(): string {
    if (!this.scanning || !this.scanStartedAt || !this.progress || !this.progress.total) return '';
    const elapsedSec = Math.max(1, Math.round((Date.now() - this.scanStartedAt) / 1000));
    const llmDone = this.progress.llmCount || 0;
    const remaining = Math.max(0, this.progress.total - this.progress.done);
    if (llmDone >= 2 && remaining > 0) {
      const rate = elapsedSec / llmDone;
      const eta = Math.max(1, Math.round(rate * remaining));
      return `已用 ${elapsedSec}s · 约剩 ${eta}s`;
    }
    return `已用 ${elapsedSec}s`;
  }

  get counts() {
    let cleanup = 0;
    let review = 0;
    let keep = 0;
    let protectedCnt = 0;
    let unscanned = 0;
    for (const e of this.entries) {
      if (e.tier === 'cleanup') cleanup++;
      else if (e.tier === 'review') review++;
      else if (e.tier === 'keep') keep++;
      else if (e.tier === 'protected') protectedCnt++;
      else unscanned++;
    }
    return {
      all: this.entries.length,
      cleanup,
      review,
      keep,
      protected: protectedCnt,
      unscanned,
    };
  }

  get scopeCounts() {
    const now = Date.now();
    let stale30d = 0;
    let short200 = 0;
    for (const e of this.entries) {
      const refTime = Math.max(e.updateDate || 0, e.createDate || 0);
      if (!refTime || now - refTime >= 30 * 86_400_000) stale30d++;
      if (e.charCount <= 200) short200++;
    }
    return {all: this.entries.length, stale30d, short200};
  }

  get filteredEntries(): NoteAuditScoredEntry[] {
    const kw = this.searchKeyword.trim().toLowerCase();
    const base = this.entries.filter((e) => {
      if (this.filter !== 'all' && e.tier !== this.filter) return false;
      if (kw) {
        const hitTitle = e.title.toLowerCase().includes(kw);
        const hitVerdict = (e.result?.verdict || '').toLowerCase().includes(kw);
        if (!hitTitle && !hitVerdict) return false;
      }
      return true;
    });

    base.sort((a, b) => {
      if (this.sortMode === 'recent_scan') {
        const ta = a.justScannedAt || a.result?.updatedAt || 0;
        const tb = b.justScannedAt || b.result?.updatedAt || 0;
        if (tb !== ta) return tb - ta;
        return a.finalScore - b.finalScore;
      }
      if (this.sortMode === 'score_asc') {
        if (a.tier === 'unscanned' && b.tier !== 'unscanned') return 1;
        if (b.tier === 'unscanned' && a.tier !== 'unscanned') return -1;
        return a.finalScore - b.finalScore;
      }
      if (this.sortMode === 'score_desc') {
        if (a.tier === 'unscanned' && b.tier !== 'unscanned') return 1;
        if (b.tier === 'unscanned' && a.tier !== 'unscanned') return -1;
        return b.finalScore - a.finalScore;
      }
      return (b.updateDate || 0) - (a.updateDate || 0);
    });
    return base;
  }

  get activeEntry(): NoteAuditScoredEntry | null {
    if (!this.activeHash) return null;
    return this.entries.find((e) => e.noteHash === this.activeHash) || null;
  }

  get selectableVisibleCount(): number {
    return this.filteredEntries.filter((e) => e.tier !== 'protected').length;
  }

  get allVisibleSelected(): boolean {
    const selectable = this.filteredEntries.filter((e) => e.tier !== 'protected');
    return selectable.length > 0 && selectable.every((e) => this.selectedHashes.has(e.noteHash));
  }

  isRecentlyScanned(item: NoteAuditScoredEntry): boolean {
    return !!item.justScannedAt && Date.now() - item.justScannedAt < 3500;
  }

  setFilter(tab: FilterTab): void {
    this.userChosenFilter = true;
    this.filter = tab;
    this.ensureValidSelection(true);
  }

  setPreviewMode(mode: 'rendered' | 'raw'): void {
    if (this.previewMode === mode) {
      return;
    }
    this.previewMode = mode;
    const entry = this.activeEntry;
    if (mode === 'rendered' && entry) {
      this.scheduleMarkdownReveal(entry);
    } else {
      this.selectSeq++;
      this.deferredMdHash = null;
      if (this.activeMaskOwned) {
        this.activeMaskOwned = false;
        this.auditDocMaskRef?.hide(0);
      }
    }
  }

  selectEntry(entry: NoteAuditScoredEntry): void {
    const changed = this.activeHash !== entry.noteHash;
    this.activeHash = entry.noteHash;
    this.copiedFeedback = false;
    if (changed) {
      this.rawVisibleChars = 80_000;
      this.rawCacheKey = '';
      this.rawCacheText = '';
      if (this.wrContentRef?.nativeElement) {
        this.wrContentRef.nativeElement.scrollTop = 0;
      }
      if (this.previewMode === 'rendered') {
        this.scheduleMarkdownReveal(entry);
      }
    }
  }

  private scheduleMarkdownReveal(entry: NoteAuditScoredEntry): void {
    const seq = ++this.selectSeq;
    const len = entry.content?.length || entry.charCount || 0;
    const isLarge = this.markdownService.isLargeDocument(len);
    const planCached = isLarge && this.markdownService.hasCachedLargePlan(entry.content, entry.noteId);

    if (!isLarge || planCached) {
      this.deferredMdHash = null;
      if (this.activeMaskOwned) {
        this.activeMaskOwned = false;
        this.auditDocMaskRef?.hide(0);
      }
      return;
    }

    // 超大文档首次渲染：先挂起正文并仅在右侧正文区域展示加载动画，保持左侧列表与顶部诊断区稳定不闪动
    this.deferredMdHash = entry.noteHash;
    this.activeMaskOwned = true;
    this.cdr.detectChanges();
    this.auditDocMaskRef?.show(entry.title || '笔记', '超大 Markdown 文档解析中');

    void this.readerService.waitForMaskPaint().then(() => {
      if (seq !== this.selectSeq || this.activeHash !== entry.noteHash) {
        return;
      }
      this.deferredMdHash = null;
      this.cdr.detectChanges();
      this.zone.runOutsideAngular(() => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (seq === this.selectSeq) {
              this.activeMaskOwned = false;
              this.auditDocMaskRef?.hide(160);
            }
          });
        });
      });
    });
  }

  stepSelection(delta: number): void {
    const list = this.filteredEntries;
    if (!list.length) return;
    const idx = this.activeHash ? list.findIndex((e) => e.noteHash === this.activeHash) : -1;
    const nextIdx = idx < 0 ? 0 : Math.max(0, Math.min(list.length - 1, idx + delta));
    this.selectEntry(list[nextIdx]);
  }

  private ensureValidSelection(preferFirstInTab = false): void {
    const list = this.filteredEntries;
    if (!list.length) {
      if (preferFirstInTab) {
        this.activeHash = null;
      }
      return;
    }
    const stillVisible = this.activeHash && list.some((e) => e.noteHash === this.activeHash);
    if (!stillVisible) {
      this.selectEntry(list[0]);
    }
  }

  isRawTruncated(entry: NoteAuditScoredEntry): boolean {
    return (entry.content?.length || 0) > this.rawVisibleChars;
  }

  getRawPreviewText(entry: NoteAuditScoredEntry): string {
    const content = entry.content || '';
    const key = `${entry.noteHash}::${content.length}::${this.rawVisibleChars}`;
    if (key !== this.rawCacheKey) {
      this.rawCacheKey = key;
      this.rawCacheText = content.length > this.rawVisibleChars
        ? content.slice(0, this.rawVisibleChars)
        : content;
    }
    return this.rawCacheText;
  }

  loadMoreRaw(): void {
    this.rawVisibleChars += 100_000;
    this.rawCacheKey = '';
    this.cdr.markForCheck();
  }

  formatSize(charLen: number): string {
    if (charLen >= 1_048_576) return `${(charLen / 1_048_576).toFixed(1)} MiB`;
    if (charLen >= 1024) return `${(charLen / 1024).toFixed(1)} KiB`;
    return `${charLen} B`;
  }

  jumpToDuplicate(entry: NoteAuditScoredEntry): void {
    if (!entry.duplicateOfHash) return;
    const target = this.entries.find((e) => e.noteHash === entry.duplicateOfHash);
    if (!target) return;
    this.userChosenFilter = true;
    this.filter = 'all';
    this.searchKeyword = '';
    this.selectEntry(target);
  }

  toggleSelect(hash: string): void {
    if (this.selectedHashes.has(hash)) {
      this.selectedHashes.delete(hash);
    } else {
      this.selectedHashes.add(hash);
    }
  }

  toggleSelectAllVisible(): void {
    const selectable = this.filteredEntries.filter((e) => e.tier !== 'protected');
    if (this.allVisibleSelected) {
      for (const e of selectable) this.selectedHashes.delete(e.noteHash);
    } else {
      for (const e of selectable) this.selectedHashes.add(e.noteHash);
    }
  }

  startScan(force: boolean): void {
    this.progressDismissed = false;
    void this.auditService.startScan({force, scope: this.scanScope});
  }

  retryFailed(): void {
    if (!this.failedHashes.length) return;
    this.progressDismissed = false;
    void this.auditService.startScan({force: true, onlyNoteHashes: [...this.failedHashes]});
  }

  cancelScan(): void {
    void this.auditService.cancelScan();
  }

  rescanSingle(entry: NoteAuditScoredEntry): void {
    this.progressDismissed = false;
    void this.auditService.startScan({force: true, onlyNoteHashes: [entry.noteHash]});
  }

  openInEditor(entry: NoteAuditScoredEntry): void {
    void this.router.navigate(['/note', entry.noteId], {
      queryParams: {isContentPreview: 1},
    });
  }

  goToSetting(tab: 'llm' | 'note_audit'): void {
    void this.router.navigate(['/setting'], {queryParams: {tab}});
  }

  onQuickWeight(key: keyof NoteAuditWeights, val: number): void {
    this.settings = {
      ...this.settings,
      weights: {...this.settings.weights, [key]: Number(val)},
    };
    this.auditService.updateSettingsLive(this.settings);
  }

  onQuickThreshold(val: number): void {
    const num = Number(val);
    const next = {...this.settings, cleanupThreshold: num};
    if (next.keepThreshold < num + 10) {
      next.keepThreshold = Math.min(92, num + 10);
    }
    this.settings = next;
    this.auditService.updateSettingsLive(this.settings);
  }

  async copyActiveContent(): Promise<void> {
    if (!this.activeEntry) return;
    try {
      await navigator.clipboard.writeText(this.activeEntry.content || '');
      this.copiedFeedback = true;
      clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => {
        this.copiedFeedback = false;
        this.cdr.markForCheck();
      }, 1800);
      this.cdr.markForCheck();
    } catch {
      // ignore clipboard errors
    }
  }

  async toggleProtectActive(): Promise<void> {
    const entry = this.activeEntry;
    if (!entry) return;
    const nextHash = this.findNextHashAfterRemoving(entry.noteHash);
    const nextFlag = !entry.result?.protectedByUser;
    await this.auditService.setNoteProtected(entry, nextFlag);
    // 如果在「建议清理」或「待整理」中标为豁免保护，顺滑切到下一篇继续斟酌
    if (nextFlag && (this.filter === 'cleanup' || this.filter === 'review')) {
      this.activeHash = nextHash;
      this.ensureValidSelection(true);
    }
    this.cdr.markForCheck();
  }

  async dismissProtectionActive(): Promise<void> {
    const entry = this.activeEntry;
    if (!entry) return;
    await this.auditService.setNoteProtected(entry, false);
    this.cdr.markForCheck();
  }

  async trashActiveEntry(): Promise<void> {
    const entry = this.activeEntry;
    if (!entry || entry.tier === 'protected') return;
    const nextHash = this.findNextHashAfterRemoving(entry.noteHash);
    await this.trashEntries([entry], nextHash);
  }

  async moveSelectedToTrash(): Promise<void> {
    const targets = this.entries.filter(
      (e) => this.selectedHashes.has(e.noteHash) && e.tier !== 'protected'
    );
    if (!targets.length) return;
    const ok = await dialog.confirm(
      `确定将选中的 ${targets.length} 篇笔记移入回收站吗？移入后仍可在回收站随时恢复，系统会静默学习你的清理偏好。`,
      '批量移入回收站'
    );
    if (!ok) return;
    await this.trashEntries(targets, null);
  }

  private findNextHashAfterRemoving(hash: string): string | null {
    const list = this.filteredEntries;
    const idx = list.findIndex((e) => e.noteHash === hash);
    if (idx < 0) return null;
    if (idx + 1 < list.length) return list[idx + 1].noteHash;
    if (idx - 1 >= 0) return list[idx - 1].noteHash;
    return null;
  }

  private async trashEntries(targets: NoteAuditScoredEntry[], nextActiveHash: string | null): Promise<void> {
    const removedHashes = new Set(targets.map((t) => t.noteHash));
    const removedIds: number[] = [];

    // 1. 先立即从列表移除并切到下一篇，做到零延迟手感
    this.auditService.removeEntriesLocally(removedHashes);
    for (const h of removedHashes) {
      this.selectedHashes.delete(h);
    }
    if (nextActiveHash) {
      this.activeHash = nextActiveHash;
    }
    this.ensureValidSelection(true);
    this.cdr.markForCheck();

    // 2. 实际软删除并触发后台静默习惯学习
    for (const entry of targets) {
      const note = await db.get('note', entry.noteId);
      if (note) {
        void this.auditService.recordNoteFeedback(note as NoteItem, 'deleted');
      }
      this.noteService.deleteNoteItemEvent.emit(entry.noteId);
      await db.delete('note', entry.noteId);
      removedIds.push(entry.noteId);
    }
    this.appService.unreadEvent.emit();
    await this.listBarService.getNoteList();

    // 3. 弹出 6 秒撤销提示
    this.showUndoToast(
      removedIds,
      targets.length === 1 ? `已移入回收站：「${targets[0].title}」` : `已批量移入回收站：${targets.length} 篇`
    );
  }

  private showUndoToast(noteIds: number[], label: string): void {
    this.undoToast = {noteIds, label};
    clearTimeout(this.undoTimer);
    this.undoTimer = setTimeout(() => {
      this.undoToast = null;
      this.cdr.markForCheck();
    }, 6000);
    this.cdr.markForCheck();
  }

  dismissUndo(): void {
    clearTimeout(this.undoTimer);
    this.undoToast = null;
  }

  async undoLastTrash(): Promise<void> {
    const toast = this.undoToast;
    if (!toast) return;
    this.dismissUndo();
    for (const id of toast.noteIds) {
      await this.auditService.restoreNoteFromTrash(id);
    }
    await this.listBarService.getNoteList();
    this.cdr.markForCheck();
  }

  formatAge(entry: NoteAuditScoredEntry): string {
    const ts = Math.max(entry.updateDate || 0, entry.createDate || 0);
    if (!ts) return '时间未知';
    const days = Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
    if (days === 0) return '今天更新';
    if (days < 30) return `${days} 天前更新`;
    if (days < 365) return `${Math.floor(days / 30)} 个月前更新`;
    return `${(days / 365).toFixed(1)} 年前更新`;
  }

  tierLabel(tier: NoteAuditTier): string {
    switch (tier) {
      case 'cleanup': return '建议清理';
      case 'review': return '待整理';
      case 'keep': return '值得保留';
      case 'protected': return '资产保护';
      default: return '未检测';
    }
  }

  catLabel(cat: string): string {
    return CATEGORY_META[cat]?.label || cat;
  }

  catIcon(cat: string): string {
    return CATEGORY_META[cat]?.icon || 'doc';
  }

  catTone(cat: string): string {
    return CATEGORY_META[cat]?.tone || 'slate';
  }

  traitLabel(key: string): string {
    return TRAIT_META[key]?.label || key;
  }

  traitIcon(key: string): string {
    return TRAIT_META[key]?.icon || 'tag';
  }

  traitDesc(key: string): string {
    return TRAIT_META[key]?.desc || '';
  }

  habitDeltaTooltip(entry: NoteAuditScoredEntry): string {
    const fmt = (n: number) => (n > 0 ? `+${n}` : `${n}`);
    return `习惯微调总计 ${fmt(entry.habitDelta)}（结构特征偏置 ${fmt(entry.traitDelta)} · 分类偏置 ${fmt(entry.categoryDelta)}）`;
  }

  analyzedByLabel(by: string): string {
    if (by === 'local_empty') return '本地空废秒判（0 Token）';
    if (by === 'local_secret') return '本地凭据硬保护（未上传云端）';
    if (by === 'manual') return '用户手动保护';
    return 'LLM 语义评估';
  }
}
