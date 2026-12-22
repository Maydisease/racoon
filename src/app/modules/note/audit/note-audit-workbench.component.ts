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
import {AiGateService} from '../../../share/services/ai-gate.service';
import {I18nService} from '../../../share/i18n';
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
      <!-- Minimal single-row header -->
      <header class="wb-header">
        <div class="wb-h-left">
          <h1 class="wb-title">{{ 'note.audit.title' | t }}</h1>
          @if (!llmConfigured) {
            <button type="button" class="wb-warn-link" (click)="goToSetting('llm')">
              {{ 'note.audit.aiNotReady' | t }}
            </button>
          }
        </div>

        <div class="wb-h-actions">
          <select
            class="wb-select"
            [(ngModel)]="scanScope"
            [disabled]="scanning"
            [attr.aria-label]="'note.audit.scopeAria' | t"
          >
            <option value="all">{{ 'note.audit.scopeAll' | t: {count: scopeCounts.all} }}</option>
            <option value="stale_30d">{{ 'note.audit.scopeStale30d' | t: {count: scopeCounts.stale30d} }}</option>
            <option value="short_200">{{ 'note.audit.scopeShort200' | t: {count: scopeCounts.short200} }}</option>
          </select>

          @if (!scanning) {
            @if (failedHashes.length > 0) {
              <button type="button" class="wb-btn ghost" (click)="retryFailed()">
                {{ 'note.audit.retryFailedCount' | t: {count: failedHashes.length} }}
              </button>
            }
            <button type="button" class="wb-btn primary" (click)="startScan(true)">
              {{ 'note.audit.startScan' | t }}
            </button>
          } @else {
            <button type="button" class="wb-btn danger" (click)="cancelScan()">
              {{ 'note.auditDock.stop' | t }}
            </button>
          }

          <button
            type="button"
            class="wb-icon-btn"
            [title]="'note.audit.settingsTitle' | t"
            [attr.aria-label]="'note.audit.settingsAria' | t"
            (click)="goToSetting('note_audit')"
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="8" cy="8" r="2.2"/>
              <path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1"/>
            </svg>
          </button>
        </div>
      </header>

      <!-- Minimal scan progress strip -->
      @if (showProgressStrip) {
        <div class="wb-progress" [class.has-err]="!!lastScanError && !scanning">
          <div class="p-row">
            <div class="p-left">
              @if (scanning) {
                <span class="p-dot"></span>
                <span class="p-msg">
                  {{ 'note.audit.evaluating' | t: {done: progress?.done || 0, total: progress?.total || 0} }}
                  @if (progress?.currentTitle) {
                    <span class="p-title">· {{ progress?.currentTitle }}</span>
                  }
                </span>
              } @else if (lastScanError) {
                <span class="p-err">{{ lastScanError }}</span>
              } @else if (progress?.cancelled) {
                <span class="p-msg">{{ 'note.audit.stopped' | t: {done: progress?.done || 0, total: progress?.total || 0} }}</span>
              } @else if (progress?.finished) {
                <span class="p-msg">
                  @if ((progress?.total || 0) === 0) {
                    {{ 'note.audit.allUpToDate' | t }}
                  } @else {
                    {{ 'note.audit.scanComplete' | t: {done: progress?.done || 0} }}
                  }
                </span>
              }
            </div>

            <div class="p-right">
              @if (scanning && etaText) {
                <span class="p-eta">{{ etaText }}</span>
              }
              @if (scanning && progress && progress.total > 0) {
                <span class="p-pct">{{ progressPercent }}%</span>
              }
              @if (!scanning && failedHashes.length > 0) {
                <button type="button" class="p-link" (click)="retryFailed()">{{ 'note.audit.retryFailed' | t }}</button>
              }
              @if (!scanning) {
                <button type="button" class="p-dismiss" (click)="progressDismissed = true" [attr.aria-label]="'common.close' | t">×</button>
              }
            </div>
          </div>

          @if (scanning && progress && progress.total > 0) {
            <div class="p-track">
              <div class="p-fill" [style.width.%]="progressPercent"></div>
            </div>
          }
        </div>
      }

      <!-- Two-pane workspace -->
      <div class="wb-split">
        <!-- Left pane: tier tabs & list -->
        <aside class="wb-left">
          <nav class="wl-tabs" [attr.aria-label]="'note.audit.tiersAria' | t">
            <button type="button" class="wl-tab" [class.active]="filter === 'cleanup'" (click)="setFilter('cleanup')">
              <span>{{ 'note.audit.tier.cleanupShort' | t }}</span>
              @if (counts.cleanup > 0) {
                <i class="cnt rose">{{ counts.cleanup }}</i>
              }
            </button>
            <button type="button" class="wl-tab" [class.active]="filter === 'review'" (click)="setFilter('review')">
              <span>{{ 'note.audit.tier.reviewShort' | t }}</span>
              @if (counts.review > 0) {
                <i class="cnt">{{ counts.review }}</i>
              }
            </button>
            <button type="button" class="wl-tab" [class.active]="filter === 'keep'" (click)="setFilter('keep')">
              <span>{{ 'note.audit.tier.keepShort' | t }}</span>
              @if (counts.keep > 0) {
                <i class="cnt">{{ counts.keep }}</i>
              }
            </button>
            <button type="button" class="wl-tab" [class.active]="filter === 'protected'" (click)="setFilter('protected')">
              <span>{{ 'note.audit.tier.protectedShort' | t }}</span>
              @if (counts.protected > 0) {
                <i class="cnt">{{ counts.protected }}</i>
              }
            </button>
            <button type="button" class="wl-tab" [class.active]="filter === 'all'" (click)="setFilter('all')">
              <span>{{ 'common.all' | t }}</span>
              <i class="cnt">{{ counts.all }}</i>
            </button>
          </nav>

          <div class="wl-controls">
            <input
              type="text"
              class="wl-search"
              [(ngModel)]="searchKeyword"
              [placeholder]="'note.audit.searchPlaceholder' | t"
            />
            <select class="wb-select mini" [(ngModel)]="sortMode" [attr.aria-label]="'note.audit.sortAria' | t">
              <option value="score_asc">{{ 'note.audit.sort.scoreAsc' | t }}</option>
              <option value="recent_scan">{{ 'note.audit.sort.recentScan' | t }}</option>
              <option value="score_desc">{{ 'note.audit.sort.scoreDesc' | t }}</option>
              <option value="updated_desc">{{ 'note.audit.sort.updatedDesc' | t }}</option>
            </select>
            @if (selectableVisibleCount > 1) {
              <button
                type="button"
                class="wl-sel-all"
                [class.active]="allVisibleSelected"
                (click)="toggleSelectAllVisible()"
              >
                {{ (allVisibleSelected ? 'common.cancel' : 'common.selectAll') | t }}
              </button>
            }
          </div>

          <div class="wl-list" [class.has-selection]="selectedHashes.size > 0">
            @if (!filteredEntries.length) {
              <div class="wl-empty">
                @if (entries.length === 0) {
                  <div class="e-title">{{ 'note.audit.empty.noNotes' | t }}</div>
                } @else if (scanning && filter === 'cleanup') {
                  <div class="e-title">{{ 'note.audit.empty.scanning' | t }}</div>
                  <div class="e-sub">{{ 'note.audit.empty.scanningSub' | t }}</div>
                } @else if (counts.unscanned === entries.length && filter !== 'all') {
                  <div class="e-title">{{ 'note.audit.empty.unscanned' | t }}</div>
                  <div class="e-sub">{{ 'note.audit.empty.unscannedSub' | t }}</div>
                } @else if (filter === 'cleanup') {
                  <div class="e-title clean-ok">{{ 'note.audit.empty.cleanOk' | t }}</div>
                  <div class="e-sub">{{ 'note.audit.empty.cleanOkSub' | t }}</div>
                } @else {
                  <div class="e-title">{{ 'note.audit.empty.groupEmpty' | t }}</div>
                }
              </div>
            } @else {
              @for (item of filteredEntries; track item.noteHash) {
                <div
                  class="wl-item"
                  [class.active]="activeHash === item.noteHash"
                  [class.selected]="selectedHashes.has(item.noteHash)"
                  [class.just-scanned]="isRecentlyScanned(item)"
                  (click)="selectEntry(item)"
                >
                  <div class="wi-check" (click)="$event.stopPropagation()">
                    @if (item.tier === 'protected') {
                      <span class="lock-ic" [title]="'note.audit.tier.protected' | t">
                        <audit-icon name="lock" [size]="12"></audit-icon>
                      </span>
                    } @else {
                      <input
                        type="checkbox"
                        [checked]="selectedHashes.has(item.noteHash)"
                        (change)="toggleSelect(item.noteHash)"
                      />
                    }
                  </div>

                  <div class="wi-body">
                    <div class="wi-top">
                      <span class="wi-title">{{ item.title }}</span>
                      @if (item.tier !== 'unscanned') {
                        <span class="wi-score" [class]="item.tier">{{ item.finalScore }}</span>
                      }
                    </div>
                    <div class="wi-verdict">
                      @if (item.protectionReason) {
                        {{ item.protectionReason }}
                      } @else if (item.result?.verdict) {
                        {{ item.result?.verdict }}
                      } @else {
                        {{ 'note.audit.unscannedMeta' | t: {chars: formatCharCount(item.charCount)} }}
                      }
                    </div>
                  </div>
                </div>
              }
            }
          </div>

          @if (selectedHashes.size > 0) {
            <div class="wl-bulk">
              <span class="bulk-cnt">{{ 'note.audit.selectedSummary' | t: {count: selectedHashes.size} }}</span>
              <div class="bulk-btns">
                <button type="button" class="wb-btn sm ghost" (click)="selectedHashes.clear()">{{ 'common.cancel' | t }}</button>
                <button type="button" class="wb-btn sm danger-solid" (click)="moveSelectedToTrash()">
                  {{ 'note.menu.moveToTrash' | t }}
                </button>
              </div>
            </div>
          }
        </aside>

        <!-- Right pane: focused content review & decisions -->
        <section class="wb-right">
          @if (!activeEntry) {
            <div class="wr-empty">
              @if (counts.unscanned === entries.length && entries.length > 0) {
                <h3>{{ 'note.audit.hero.startTitle' | t }}</h3>
                <p>{{ 'note.audit.hero.startDesc' | t }}</p>
                <button type="button" class="wb-btn primary" [disabled]="scanning" (click)="startScan(true)">
                  {{ (scanning ? 'note.audit.empty.scanning' : 'note.audit.startScan') | t }}
                </button>
              } @else if (filter === 'cleanup' && counts.cleanup === 0) {
                <h3>{{ 'note.audit.hero.cleanTitle' | t }}</h3>
                <p>{{ 'note.audit.hero.cleanDesc' | t }}</p>
                <div class="wr-empty-btns">
                  @if (counts.review > 0) {
                    <button type="button" class="wb-btn ghost" (click)="setFilter('review')">
                      {{ 'note.audit.hero.viewReview' | t: {count: counts.review} }}
                    </button>
                  }
                  <button type="button" class="wb-btn ghost" (click)="setFilter('all')">
                    {{ 'note.audit.hero.viewAll' | t: {count: counts.all} }}
                  </button>
                </div>
              } @else {
                <h3>{{ 'note.audit.hero.pickTitle' | t }}</h3>
                <p>{{ 'note.audit.hero.pickDesc' | t }}</p>
              }
            </div>
          } @else {
            <!-- Compact review header -->
            <div class="wr-head">
              <div class="wr-title-row">
                <h2 class="wr-title" [title]="activeEntry.title">{{ activeEntry.title }}</h2>
                <div class="wr-head-acts">
                  <div class="seg-group">
                    <button
                      type="button"
                      class="seg-btn"
                      [class.active]="previewMode === 'rendered'"
                      (click)="setPreviewMode('rendered')"
                    >
                      {{ 'common.preview' | t }}
                    </button>
                    <button
                      type="button"
                      class="seg-btn"
                      [class.active]="previewMode === 'raw'"
                      (click)="setPreviewMode('raw')"
                    >
                      {{ 'note.audit.sourceMode' | t }}
                    </button>
                  </div>
                  <button type="button" class="wb-link-act" (click)="copyActiveContent()">
                    {{ (copiedFeedback ? 'common.copied' : 'common.copy') | t }}
                  </button>
                  <button
                    type="button"
                    class="wb-link-act"
                    [disabled]="scanning"
                    (click)="rescanSingle(activeEntry)"
                  >
                    {{ 'note.audit.rescan' | t }}
                  </button>
                  <button type="button" class="wb-link-act" (click)="openInEditor(activeEntry)">
                    {{ 'note.audit.openExternal' | t }}
                  </button>
                </div>
              </div>

              <div class="wr-verdict-row">
                <span class="wr-score-tag" [class]="activeEntry.tier">
                  @if (activeEntry.tier === 'unscanned') {
                    {{ 'note.audit.tier.unscanned' | t }}
                  } @else {
                    {{ 'note.audit.scoreTag' | t: {score: activeEntry.finalScore, tier: tierLabel(activeEntry.tier)} }}
                  }
                </span>

                <span class="wr-verdict-text">
                  @if (activeEntry.protectionReason) {
                    {{ activeEntry.protectionReason }}
                  } @else if (activeEntry.result?.verdict) {
                    {{ activeEntry.result?.verdict }}
                  } @else {
                    {{ 'note.audit.notEvaluatedYet' | t }}
                  }
                </span>

                @if (activeEntry.duplicateOfTitle) {
                  <button
                    type="button"
                    class="wr-dup-link"
                    [title]="'note.audit.dupLinkTitle' | t"
                    (click)="jumpToDuplicate(activeEntry)"
                  >
                    {{ 'note.audit.dupSimilarTo' | t: {title: activeEntry.duplicateOfTitle} }}
                  </button>
                }

                @if (activeEntry.result) {
                  <button
                    type="button"
                    class="wr-detail-toggle"
                    [attr.aria-expanded]="detailsOpen"
                    (click)="detailsOpen = !detailsOpen"
                  >
                    <span>{{ (detailsOpen ? 'common.collapse' : 'note.audit.details') | t }}</span>
                    <svg class="dt-chev" [class.open]="detailsOpen" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M3 4.5 6 7.5 9 4.5"/>
                    </svg>
                  </button>
                }
              </div>

              <!-- Optional expandable evaluation details -->
              @if (detailsOpen && activeEntry.result; as res) {
                <div class="wr-details-drawer">
                  <div class="wrd-meta">
                    <span>{{ formatCharCount(activeEntry.charCount) }}</span>
                    <span>·</span>
                    <span>{{ 'note.audit.visitCount' | t: {count: activeEntry.visitCount} }}</span>
                    <span>·</span>
                    <span>{{ formatAge(activeEntry) }}</span>
                    <span>·</span>
                    <span>{{ catLabel(res.category) }}</span>
                    @if (activeEntry.stale) {
                      <span>·</span>
                      <span class="wrd-stale">{{ 'note.audit.contentModified' | t }}</span>
                    }
                  </div>
                  <div class="wrd-dims">
                    <div class="d-cell">
                      <span>{{ 'note.audit.dimShort.irreplaceability' | t }}</span>
                      <i><b [style.width.%]="res.irreplaceability"></b></i>
                      <em>{{ res.irreplaceability }}</em>
                    </div>
                    <div class="d-cell">
                      <span>{{ 'note.audit.dimShort.reusability' | t }}</span>
                      <i><b [style.width.%]="res.reusability"></b></i>
                      <em>{{ res.reusability }}</em>
                    </div>
                    <div class="d-cell">
                      <span>{{ 'note.audit.dimShort.signal' | t }}</span>
                      <i><b [style.width.%]="res.signal"></b></i>
                      <em>{{ res.signal }}</em>
                    </div>
                    <div class="d-cell">
                      <span>{{ 'note.audit.dimShort.longevity' | t }}</span>
                      <i><b [style.width.%]="res.longevity"></b></i>
                      <em>{{ res.longevity }}</em>
                    </div>
                    <div class="d-cell">
                      <span>{{ 'note.audit.dimShort.redundancy' | t }}</span>
                      <i><b [style.width.%]="activeEntry.redundancyScore"></b></i>
                      <em>{{ activeEntry.redundancyScore }}</em>
                    </div>
                    <div class="d-cell">
                      <span>{{ 'note.audit.dimShort.activity' | t }}</span>
                      <i><b [style.width.%]="activeEntry.activityScore"></b></i>
                      <em>{{ activeEntry.activityScore }}</em>
                    </div>
                  </div>
                </div>
              }
            </div>

            <!-- Content review area -->
            <div class="wr-content-stage">
              <div class="wr-content preview-container" #wrContentRef>
                @if (activeEntry.charCount === 0) {
                  <div class="wr-blank-note">
                    <div class="bn-title">{{ 'note.audit.blankTitle' | t }}</div>
                    <div class="bn-sub">{{ 'note.audit.blankSub' | t }}</div>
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
                        {{ 'note.audit.rawLargeBar' | t: {size: formatSize(activeEntry.content.length), chars: rawVisibleChars.toLocaleString()} }}
                      </span>
                      <div class="wrl-actions">
                        <button type="button" class="wb-btn sm ghost" (click)="loadMoreRaw()">{{ 'note.audit.loadMore' | t }}</button>
                        <button type="button" class="wb-btn sm" (click)="openInEditor(activeEntry)">{{ 'note.audit.openInEditor' | t }}</button>
                      </div>
                    </div>
                  }
                  <pre class="wb-raw-pre">{{ getRawPreviewText(activeEntry) }}</pre>
                }
              </div>
              <doc-loading-mask #auditDocMaskRef></doc-loading-mask>
            </div>

            <!-- Minimal bottom decision bar -->
            <footer class="wr-decision">
              <div class="wd-left">
                @if (activeEntry.tier !== 'protected') {
                  <button
                    type="button"
                    class="wb-btn danger-solid"
                    (click)="trashActiveEntry()"
                  >
                    {{ 'note.menu.moveToTrash' | t }}
                  </button>
                } @else {
                  <span class="wd-lock-hint">
                    <audit-icon name="lock" [size]="12"></audit-icon>
                    <span>{{ (activeEntry.result?.protectedByUser ? 'note.audit.protectedManual' : 'note.audit.protectedAuto') | t }}</span>
                  </span>
                  @if (!activeEntry.result?.protectedByUser) {
                    <button type="button" class="wb-btn ghost" (click)="dismissProtectionActive()">
                      {{ 'note.audit.dismissProtect' | t }}
                    </button>
                  }
                }

                <button
                  type="button"
                  class="wb-btn"
                  [class.protect-active]="activeEntry.result?.protectedByUser"
                  (click)="toggleProtectActive()"
                >
                  {{ (activeEntry.result?.protectedByUser ? 'note.audit.unprotect' : 'note.audit.tier.keep') | t }}
                </button>

                <button type="button" class="wb-btn ghost" (click)="stepSelection(1)">
                  {{ 'note.audit.nextNote' | t }}
                </button>
              </div>

              <div class="wd-keys">
                <span>{{ 'note.audit.keyNav' | t }}</span>
                <span>{{ 'note.audit.keyTrash' | t }}</span>
                <span>{{ 'note.audit.keyKeep' | t }}</span>
              </div>
            </footer>
          }
        </section>
      </div>

      <!-- Undo trash bar -->
      @if (undoToast) {
        <div class="wb-undo-toast">
          <span>{{ undoToast.label }}</span>
          <button type="button" class="undo-btn" (click)="undoLastTrash()">{{ 'note.audit.undo' | t }}</button>
          <button type="button" class="undo-close" (click)="dismissUndo()" [attr.aria-label]="'common.close' | t">×</button>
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
      background: var(--rc-pane, #181B23);
      color: var(--rc-ink, #E2E8F0);
      color-scheme: inherit;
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

    /* 极简单行顶栏 */
    .wb-header {
      position: relative;
      z-index: 12;
      height: 50px;
      padding: 0 20px;
      border-bottom: 1px solid rgba(var(--rc-ink-rgb), .06);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-shrink: 0;
    }
    .wb-h-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .wb-title {
      margin: 0;
      font-size: 14.5px;
      font-weight: 600;
      color: var(--rc-ink, #F1F5F9);
      letter-spacing: -.01em;
    }
    .wb-warn-link {
      border: none;
      background: rgba(245, 158, 11, .12);
      color: var(--rc-warning, #FCD34D);
      border-radius: 6px;
      padding: 3px 8px;
      font-size: 11.5px;
      cursor: pointer;
      transition: background .15s ease;
    }
    .wb-warn-link:hover {
      background: rgba(245, 158, 11, .2);
    }
    .wb-h-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    /* 通用控件 */
    .wb-select {
      height: 28px;
      padding: 0 9px;
      border-radius: 7px;
      border: 1px solid rgba(var(--rc-ink-rgb), .08);
      background: rgba(var(--rc-ink-rgb), .03);
      color: var(--rc-ink, #CBD5E1);
      font-size: 12px;
      outline: none;
      cursor: pointer;
    }
    .wb-select:hover:not(:disabled) {
      border-color: rgba(var(--rc-ink-rgb), .15);
    }
    .wb-select.mini {
      height: 26px;
      padding: 0 6px;
      font-size: 11.5px;
    }
    .wb-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 28px;
      padding: 0 12px;
      border-radius: 7px;
      border: 1px solid rgba(var(--rc-ink-rgb), .09);
      background: rgba(var(--rc-ink-rgb), .04);
      color: var(--rc-ink, #E2E8F0);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background .14s ease, border-color .14s ease, color .14s ease;
    }
    .wb-btn:hover:not(:disabled) {
      background: rgba(var(--rc-ink-rgb), .09);
      border-color: rgba(var(--rc-ink-rgb), .16);
    }
    .wb-btn:disabled {
      opacity: .42;
      cursor: not-allowed;
    }
    .wb-btn.sm {
      height: 26px;
      padding: 0 10px;
      font-size: 11.5px;
    }
    .wb-btn.primary {
      background: #2563EB;
      border-color: transparent;
      color: #FFFFFF;
    }
    .wb-btn.primary:hover:not(:disabled) {
      background: #3B82F6;
    }
    .wb-btn.danger {
      background: rgba(244, 63, 94, .14);
      border-color: rgba(244, 63, 94, .32);
      color: var(--rc-negative, #FDA4AF);
    }
    .wb-btn.danger:hover:not(:disabled) {
      background: rgba(244, 63, 94, .22);
    }
    .wb-btn.danger-solid {
      background: #E11D48;
      border-color: transparent;
      color: #FFFFFF;
    }
    .wb-btn.danger-solid:hover:not(:disabled) {
      background: #F43F5E;
    }
    .wb-btn.ghost {
      background: transparent;
      border-color: transparent;
      color: var(--rc-muted, #94A3B8);
    }
    .wb-btn.ghost:hover:not(:disabled) {
      background: var(--rc-hover);
      color: var(--rc-ink, #E2E8F0);
    }
    .wb-btn.protect-active {
      background: rgba(16, 185, 129, .14);
      border-color: rgba(16, 185, 129, .3);
      color: var(--rc-positive, #6EE7B7);
    }
    .wb-icon-btn {
      width: 28px;
      height: 28px;
      border-radius: 7px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--rc-muted, #94A3B8);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background .14s ease, color .14s ease;
    }
    .wb-icon-btn svg {
      width: 15px;
      height: 15px;
    }
    .wb-icon-btn:hover {
      background: var(--rc-hover);
      color: var(--rc-ink, #E2E8F0);
    }

    /* 极简扫描进度细条 */
    .wb-progress {
      position: relative;
      padding: 7px 20px;
      border-bottom: 1px solid rgba(var(--rc-ink-rgb), .06);
      background: rgba(var(--rc-ink-rgb), .018);
      flex-shrink: 0;
    }
    .wb-progress.has-err {
      background: rgba(244, 63, 94, .06);
    }
    .p-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 12px;
    }
    .p-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      color: var(--rc-ink, #CBD5E1);
    }
    .p-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #60A5FA;
      flex-shrink: 0;
      animation: wbPulse 1.4s ease-in-out infinite;
    }
    @keyframes wbPulse {
      0%, 100% { opacity: 1; }
      50% { opacity: .35; }
    }
    .p-msg {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .p-title {
      color: var(--rc-subtle, #64748B);
      margin-left: 4px;
    }
    .p-err {
      color: var(--rc-negative, #FDA4AF);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .p-right {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .p-eta {
      font-size: 11.5px;
      color: var(--rc-subtle, #64748B);
    }
    .p-pct {
      font-size: 12px;
      font-weight: 600;
      color: var(--rc-link, #93C5FD);
    }
    .p-link {
      border: none;
      background: transparent;
      color: var(--rc-link, #93C5FD);
      font-size: 11.5px;
      cursor: pointer;
      padding: 0;
    }
    .p-link:hover {
      text-decoration: underline;
    }
    .p-dismiss {
      border: none;
      background: transparent;
      color: var(--rc-subtle, #64748B);
      font-size: 15px;
      line-height: 1;
      cursor: pointer;
      padding: 0 2px;
    }
    .p-dismiss:hover {
      color: var(--rc-ink, #CBD5E1);
    }
    .p-track {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 2px;
      background: rgba(var(--rc-ink-rgb), .04);
    }
    .p-fill {
      height: 100%;
      background: #3B82F6;
      transition: width .22s ease;
    }

    /* 主体双栏 */
    .wb-split {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: 304px minmax(0, 1fr);
    }

    /* 左栏：单行分档 + 轻量列表 */
    .wb-left {
      display: flex;
      flex-direction: column;
      min-height: 0;
      border-right: 1px solid rgba(var(--rc-ink-rgb), .06);
      background: rgba(var(--rc-shade-rgb, 0, 0, 0), .08);
    }
    .wl-tabs {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      padding: 0 12px;
      height: 38px;
      border-bottom: 1px solid rgba(var(--rc-ink-rgb), .06);
      overflow-x: auto;
      scrollbar-width: none;
      flex-shrink: 0;
    }
    .wl-tabs::-webkit-scrollbar {
      display: none;
    }
    .wl-tab {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      height: 38px;
      padding: 0 2px;
      border: none;
      background: transparent;
      color: var(--rc-subtle, #64748B);
      font-size: 11.5px;
      font-weight: 500;
      white-space: nowrap;
      flex-shrink: 0;
      cursor: pointer;
      transition: color .14s ease;
    }
    .wl-tab:hover {
      color: var(--rc-ink, #CBD5E1);
    }
    .wl-tab.active {
      color: var(--rc-ink, #F8FAFC);
    }
    .wl-tab.active::after {
      content: '';
      position: absolute;
      left: 2px;
      right: 2px;
      bottom: 0;
      height: 2px;
      border-radius: 2px;
      background: #3B82F6;
    }
    .wl-tab .cnt {
      font-style: normal;
      font-size: 10.5px;
      font-variant-numeric: tabular-nums;
      color: var(--rc-subtle, #64748B);
    }
    .wl-tab.active .cnt {
      color: var(--rc-muted, #94A3B8);
    }
    .wl-tab .cnt.rose {
      color: var(--rc-negative, #FB7185);
      font-weight: 600;
    }

    .wl-controls {
      padding: 8px 10px;
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .wl-search {
      flex: 1;
      min-width: 0;
      height: 26px;
      padding: 0 9px;
      border-radius: 6px;
      border: 1px solid rgba(var(--rc-ink-rgb), .07);
      background: rgba(var(--rc-ink-rgb), .025);
      color: var(--rc-ink, #E2E8F0);
      font-size: 12px;
      outline: none;
    }
    .wl-search::placeholder {
      color: var(--rc-subtle, #475569);
    }
    .wl-search:focus {
      border-color: rgba(59, 130, 246, .45);
    }
    .wl-sel-all {
      height: 26px;
      padding: 0 7px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: var(--rc-subtle, #64748B);
      font-size: 11.5px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .wl-sel-all:hover,
    .wl-sel-all.active {
      color: var(--rc-ink, #E2E8F0);
      background: var(--rc-hover);
    }

    .wl-list {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 2px 8px 12px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      scrollbar-color: rgba(255, 255, 255, .14) transparent;
      scrollbar-width: thin;
    }
    .wl-list::-webkit-scrollbar,
    .wr-content::-webkit-scrollbar {
      width: 6px;
      height: 6px;
      background: transparent;
    }
    .wl-list::-webkit-scrollbar-track,
    .wr-content::-webkit-scrollbar-track {
      background: transparent;
    }
    .wl-list::-webkit-scrollbar-thumb,
    .wr-content::-webkit-scrollbar-thumb {
      background: rgba(var(--rc-ink-rgb), .14);
      border-radius: 999px;
    }
    .wl-list::-webkit-scrollbar-thumb:hover,
    .wr-content::-webkit-scrollbar-thumb:hover {
      background: rgba(var(--rc-ink-rgb), .26);
    }
    .wl-list::-webkit-scrollbar-corner,
    .wr-content::-webkit-scrollbar-corner {
      background: transparent;
    }
    .wl-empty {
      padding: 48px 18px;
      text-align: center;
      color: var(--rc-subtle, #64748B);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }
    .wl-empty .e-title {
      font-size: 13px;
      font-weight: 500;
      color: var(--rc-muted, #94A3B8);
    }
    .wl-empty .e-title.clean-ok {
      color: var(--rc-positive, #6EE7B7);
    }
    .wl-empty .e-sub {
      font-size: 11.5px;
      color: var(--rc-subtle, #64748B);
    }

    .wl-item {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 9px 10px;
      border-radius: 8px;
      cursor: pointer;
      transition: background .12s ease;
    }
    .wl-item:hover {
      background: rgba(var(--rc-ink-rgb), .04);
    }
    .wl-item.active {
      background: rgba(59, 130, 246, .13);
    }
    .wl-item.selected:not(.active) {
      background: rgba(244, 63, 94, .08);
    }
    .wl-item.just-scanned {
      animation: wbRowFlash .9s ease-out;
    }
    @keyframes wbRowFlash {
      from { background: rgba(59, 130, 246, .2); }
      to { background: transparent; }
    }

    .wi-check {
      padding-top: 2px;
      flex-shrink: 0;
      width: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .wi-check input {
      width: 13px;
      height: 13px;
      accent-color: #E11D48;
      cursor: pointer;
      opacity: .25;
      transition: opacity .12s ease;
    }
    .wl-item:hover .wi-check input,
    .wl-item.selected .wi-check input,
    .wl-list.has-selection .wi-check input {
      opacity: 1;
    }
    .lock-ic {
      color: var(--rc-subtle, #64748B);
      display: inline-flex;
      opacity: .65;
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
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .wi-title {
      font-size: 12.8px;
      font-weight: 500;
      color: var(--rc-ink, #E2E8F0);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wl-item.active .wi-title {
      color: var(--rc-ink, #F8FAFC);
    }
    .wi-score {
      font-size: 11.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }
    .wi-score.cleanup { color: var(--rc-negative, #FB7185); }
    .wi-score.review { color: var(--rc-warning, #FBBF24); }
    .wi-score.keep { color: var(--rc-positive, #34D399); }
    .wi-score.protected { color: var(--rc-violet, #A78BFA); }

    .wi-verdict {
      font-size: 11.5px;
      color: var(--rc-subtle, #64748B);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      line-height: 1.4;
    }
    .wl-item.active .wi-verdict {
      color: var(--rc-muted, #94A3B8);
    }

    .wl-bulk {
      padding: 9px 12px;
      border-top: 1px solid rgba(var(--rc-ink-rgb), .07);
      background: rgba(var(--rc-layer-rgb, 15, 18, 25), .85);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-shrink: 0;
    }
    .bulk-cnt {
      font-size: 12px;
      color: var(--rc-ink, #CBD5E1);
    }
    .bulk-btns {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    /* 右栏：极简正文审阅台 */
    .wb-right {
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
    }
    .wr-empty {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 40px;
      gap: 10px;
    }
    .wr-empty h3 {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      color: var(--rc-ink, #E2E8F0);
    }
    .wr-empty p {
      margin: 0 0 6px;
      font-size: 12.5px;
      color: var(--rc-subtle, #64748B);
      max-width: 360px;
      line-height: 1.6;
    }
    .wr-empty-btns {
      display: flex;
      gap: 8px;
    }

    /* 精简审阅头（两行结构） */
    .wr-head {
      padding: 14px 24px 12px;
      border-bottom: 1px solid rgba(var(--rc-ink-rgb), .06);
      display: flex;
      flex-direction: column;
      gap: 9px;
      flex-shrink: 0;
    }
    .wr-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }
    .wr-title {
      margin: 0;
      font-size: 16.5px;
      font-weight: 600;
      color: var(--rc-ink, #F8FAFC);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .wr-head-acts {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }
    .seg-group {
      display: inline-flex;
      background: rgba(var(--rc-ink-rgb), .04);
      border-radius: 6px;
      padding: 2px;
    }
    .seg-btn {
      border: none;
      background: transparent;
      color: var(--rc-subtle, #64748B);
      font-size: 11.5px;
      padding: 3px 9px;
      border-radius: 4px;
      cursor: pointer;
      transition: background .12s ease, color .12s ease;
    }
    .seg-btn.active {
      background: rgba(var(--rc-ink-rgb), .1);
      color: var(--rc-ink, #F1F5F9);
    }
    .wb-link-act {
      border: none;
      background: transparent;
      color: var(--rc-muted, #94A3B8);
      font-size: 12px;
      padding: 3px 4px;
      cursor: pointer;
      transition: color .12s ease;
    }
    .wb-link-act:hover:not(:disabled) {
      color: var(--rc-ink, #F1F5F9);
    }
    .wb-link-act:disabled {
      opacity: .4;
      cursor: not-allowed;
    }

    /* 单行清爽结论条 */
    .wr-verdict-row {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .wr-score-tag {
      font-size: 11.5px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 5px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .wr-score-tag.cleanup {
      background: rgba(244, 63, 94, .14);
      color: var(--rc-negative, #FDA4AF);
    }
    .wr-score-tag.review {
      background: rgba(245, 158, 11, .14);
      color: var(--rc-warning, #FCD34D);
    }
    .wr-score-tag.keep {
      background: rgba(16, 185, 129, .14);
      color: var(--rc-positive, #6EE7B7);
    }
    .wr-score-tag.protected {
      background: rgba(139, 92, 246, .14);
      color: var(--rc-violet, #C4B5FD);
    }
    .wr-score-tag.unscanned {
      background: rgba(var(--rc-dim-rgb, 148, 163, 184), .12);
      color: var(--rc-muted, #94A3B8);
    }
    .wr-verdict-text {
      flex: 1;
      min-width: 0;
      font-size: 12.5px;
      color: var(--rc-ink, #CBD5E1);
      line-height: 1.5;
    }
    .wr-dup-link {
      border: none;
      background: rgba(245, 158, 11, .12);
      color: var(--rc-warning, #FCD34D);
      border-radius: 5px;
      padding: 2px 8px;
      font-size: 11.5px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .wr-dup-link:hover {
      background: rgba(245, 158, 11, .2);
    }
    .wr-detail-toggle {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      border: none;
      background: transparent;
      color: var(--rc-subtle, #64748B);
      font-size: 11.5px;
      padding: 2px 4px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .wr-detail-toggle:hover {
      color: var(--rc-ink, #CBD5E1);
    }
    .dt-chev {
      width: 12px;
      height: 12px;
      transition: transform .16s ease;
    }
    .dt-chev.open {
      transform: rotate(180deg);
    }

    /* 可选详情抽屉（克制的单色体系，默认折叠） */
    .wr-details-drawer {
      margin-top: 2px;
      padding: 10px 12px;
      border-radius: 8px;
      background: rgba(var(--rc-ink-rgb), .025);
      border: 1px solid rgba(var(--rc-ink-rgb), .06);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .wrd-meta {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 11.5px;
      color: var(--rc-muted, #94A3B8);
    }
    .wrd-stale {
      color: var(--rc-warning, #FCD34D);
    }
    .wrd-dims {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px 18px;
    }
    .d-cell {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 11.5px;
      color: var(--rc-muted, #94A3B8);
    }
    .d-cell span {
      width: 52px;
      flex-shrink: 0;
    }
    .d-cell i {
      flex: 1;
      height: 3px;
      border-radius: 2px;
      background: rgba(var(--rc-ink-rgb), .08);
      overflow: hidden;
    }
    .d-cell b {
      display: block;
      height: 100%;
      border-radius: 2px;
      background: rgba(148, 163, 184, .65);
    }
    .d-cell em {
      font-style: normal;
      font-variant-numeric: tabular-nums;
      width: 24px;
      text-align: right;
      color: var(--rc-ink, #CBD5E1);
    }

    /* 正文审阅区 */
    .wr-content-stage {
      position: relative;
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .wr-content {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 22px 32px 48px;
      font-size: 14px;
      line-height: 1.75;
      color: var(--rc-ink, #CBD5E1);
      user-select: text;
      scrollbar-color: rgba(255, 255, 255, .14) transparent;
      scrollbar-width: thin;
    }
    .audit-md-host {
      display: block;
      width: 100%;
      background: transparent !important;
      min-height: auto !important;
    }
    .wr-content ::ng-deep .audit-md-host .preview,
    .wr-content ::ng-deep .audit-md-host .preview.is-embedded {
      background: transparent !important;
      padding: 0 0 28px !important;
      margin: 0 auto !important;
      max-width: 780px !important;
      min-height: auto !important;
    }
    .wr-blank-note {
      max-width: 780px;
      margin: 0 auto;
      padding: 64px 20px;
      text-align: center;
      color: var(--rc-subtle, #64748B);
    }
    .bn-title {
      font-size: 14px;
      color: var(--rc-muted, #94A3B8);
      margin-bottom: 6px;
    }
    .bn-sub {
      font-size: 12px;
    }
    .wb-raw-large-bar {
      max-width: 780px;
      margin: 0 auto 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 12px;
      border-radius: 7px;
      background: rgba(var(--rc-ink-rgb), .03);
      border: 1px solid rgba(var(--rc-ink-rgb), .07);
      font-size: 12px;
      color: var(--rc-muted, #94A3B8);
    }
    .wrl-actions {
      display: flex;
      gap: 6px;
      flex-shrink: 0;
    }
    .wb-raw-pre {
      max-width: 780px;
      margin: 0 auto;
      white-space: pre-wrap;
      word-break: break-word;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      line-height: 1.65;
      color: var(--rc-ink, #CBD5E1);
    }

    /* 极简底部决策栏 */
    .wr-decision {
      height: 52px;
      padding: 0 24px;
      border-top: 1px solid rgba(var(--rc-ink-rgb), .06);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-shrink: 0;
    }
    .wd-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .wd-lock-hint {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 12px;
      color: var(--rc-violet, #A78BFA);
      padding-right: 4px;
    }
    .wd-keys {
      display: flex;
      align-items: center;
      gap: 12px;
      font-size: 11px;
      color: rgba(var(--rc-dim-rgb, 148, 163, 184), .45);
      user-select: none;
    }

    /* 撤销提示条 */
    .wb-undo-toast {
      position: absolute;
      left: 50%;
      bottom: 66px;
      transform: translateX(-50%);
      z-index: 40;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 14px;
      border-radius: 9px;
      background: var(--rc-recessed, #0F131B);
      border: 1px solid rgba(var(--rc-ink-rgb), .12);
      box-shadow: 0 10px 28px rgba(var(--rc-shadow-rgb), calc(.45 * var(--rc-shadow-strength)));
      font-size: 12.5px;
      color: var(--rc-ink, #E2E8F0);
    }
    .undo-btn {
      border: none;
      background: rgba(59, 130, 246, .18);
      color: var(--rc-link, #93C5FD);
      border-radius: 5px;
      padding: 3px 9px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }
    .undo-btn:hover {
      background: rgba(59, 130, 246, .28);
    }
    .undo-close {
      border: none;
      background: transparent;
      color: var(--rc-subtle, #64748B);
      font-size: 15px;
      line-height: 1;
      cursor: pointer;
      padding: 0 2px;
    }
    .undo-close:hover {
      color: var(--rc-ink, #CBD5E1);
    }
  `],
})
export class NoteAuditWorkbenchComponent implements OnInit, OnDestroy {
  readonly dimensions = AUDIT_DIMENSIONS;

  detailsOpen = false;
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
    private aiGate: AiGateService,
    private noteService: NoteService,
    private listBarService: ListBarService,
    private appService: AppService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    private markdownService: MarkdownService,
    private readerService: NoteReaderService,
    private i18n: I18nService,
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
      return this.i18n.t('note.audit.etaSeconds', {seconds: eta});
    }
    return `${elapsedSec}s`;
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
      this.detailsOpen = false;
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

    this.deferredMdHash = entry.noteHash;
    this.activeMaskOwned = true;
    this.cdr.detectChanges();
    this.auditDocMaskRef?.show(
      entry.title || this.i18n.t('note.singleNote'),
      this.i18n.t('note.mask.loadingLarge'),
    );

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
    if (charLen >= 1_048_576) return `${(charLen / 1_048_576).toFixed(1)} MB`;
    if (charLen >= 1024) return `${(charLen / 1024).toFixed(1)} KB`;
    return this.i18n.t('note.audit.charsShort', {count: charLen});
  }

  formatCharCount(charLen: number): string {
    if (this.i18n.current === 'en') {
      return this.i18n.t('note.audit.charsShort', {count: charLen.toLocaleString('en-US')});
    }
    if (charLen >= 100_000) return this.i18n.t('note.audit.charsWan', {count: (charLen / 10_000).toFixed(1)});
    return this.i18n.t('note.audit.charsShort', {count: charLen});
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

  async startScan(force: boolean): Promise<void> {
    const ok = await this.aiGate.ensureEnabled(this.i18n.t('note.auditDock.gateFeature'));
    if (!ok) return;
    this.progressDismissed = false;
    void this.auditService.startScan({force, scope: this.scanScope});
  }

  async retryFailed(): Promise<void> {
    if (!this.failedHashes.length) return;
    const ok = await this.aiGate.ensureEnabled(this.i18n.t('note.auditDock.gateFeature'));
    if (!ok) return;
    this.progressDismissed = false;
    void this.auditService.startScan({force: true, onlyNoteHashes: [...this.failedHashes]});
  }

  cancelScan(): void {
    void this.auditService.cancelScan();
  }

  async rescanSingle(entry: NoteAuditScoredEntry): Promise<void> {
    const ok = await this.aiGate.ensureEnabled(this.i18n.t('note.auditDock.gateFeature'));
    if (!ok) return;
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
      this.i18n.t('note.audit.confirmBatchTrash', {count: targets.length}),
      this.i18n.t('note.menu.moveToTrash'),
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

    this.auditService.removeEntriesLocally(removedHashes);
    for (const h of removedHashes) {
      this.selectedHashes.delete(h);
    }
    if (nextActiveHash) {
      this.activeHash = nextActiveHash;
    }
    this.ensureValidSelection(true);
    this.cdr.markForCheck();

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

    this.showUndoToast(
      removedIds,
      targets.length === 1
        ? this.i18n.t('note.audit.trashedOne', {title: targets[0].title})
        : this.i18n.t('note.audit.trashedMany', {count: targets.length}),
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
    if (!ts) return this.i18n.t('note.audit.ageUnknown');
    const days = Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
    if (days === 0) return this.i18n.t('note.audit.ageToday');
    if (days < 30) return this.i18n.t('note.audit.ageDays', {days});
    if (days < 365) return this.i18n.t('note.audit.ageMonths', {months: Math.floor(days / 30)});
    return this.i18n.t('note.audit.ageYears', {years: (days / 365).toFixed(1)});
  }

  tierLabel(tier: NoteAuditTier): string {
    switch (tier) {
      case 'cleanup': return this.i18n.t('note.audit.tier.cleanup');
      case 'review': return this.i18n.t('note.audit.tier.review');
      case 'keep': return this.i18n.t('note.audit.tier.keep');
      case 'protected': return this.i18n.t('note.audit.tier.protected');
      default: return this.i18n.t('note.audit.tier.unscanned');
    }
  }

  catLabel(cat: string): string {
    return CATEGORY_META[cat]?.label || cat;
  }
}
