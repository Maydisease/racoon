import {ChangeDetectorRef, Component, EventEmitter, OnDestroy, OnInit, Output} from '@angular/core';
import {Router} from '@angular/router';
import {Subscription} from 'rxjs';
import {NoteAuditService} from '../../note/audit/note-audit.service';
import {
  AUDIT_DIMENSIONS,
  AUDIT_PRESETS,
  AuditPreset,
  CATEGORY_META,
  createDefaultAuditSettings,
  createEmptyHabitProfile,
  HabitLogRecord,
  HabitProfile,
  HabitWorkerStatus,
  NoteAuditFeedbackRecord,
  NoteAuditSettings,
  NoteAuditWeights,
  TRAIT_META,
} from '../../note/audit/note-audit.types';

@Component({
  selector: 'app-note-audit-setting',
  template: `
    <div class="na-set-wrap">
      <!-- 顶部标题卡 -->
      <div class="na-card na-head-card">
        <div class="na-head-row">
          <div>
            <div class="na-title">笔记 AI 体检与质量评分标准</div>
            <div class="na-sub">
              面向个人技术/工作笔记设计：拖动下方滑杆自定义你对各维度的重视程度。修改滑杆或阈值后，已检测笔记的分数与清理清单会<strong>瞬间本地重算，零额外 Token 消耗</strong>。
            </div>
          </div>
          <div class="na-head-right" cardSpotlightGroup>
            @if (llmConfigured) {
              <span class="na-status ok">模型已就绪 · {{ llmModel }}</span>
            } @else {
              <button type="button" racoonGlass variant="button" tone="subtle" size="sm" (click)="goToLlmTab.emit()">
                先配置大模型 ↗
              </button>
            }
            <button type="button" racoonGlass variant="button" tone="primary" size="sm" (click)="openAuditWorkbench()">
              <audit-icon name="sparkle" [size]="13"></audit-icon>
              <span>前往 AI 清理工作台 →</span>
            </button>
          </div>
        </div>

        <!-- 一键预设 -->
        <div class="na-presets" cardSpotlightGroup>
          @for (preset of presets; track preset.id) {
            <button
              type="button"
              racoonGlass
              variant="card"
              [interactive]="true"
              class="na-preset-btn"
              [active]="isPresetActive(preset)"
              (click)="applyPreset(preset)"
            >
              <span class="p-name">{{ preset.name }}</span>
              <span class="p-desc">{{ preset.desc }}</span>
            </button>
          }
        </div>
      </div>

      <!-- 一体化核心卡：评分维度权重（滑杆） × 清理习惯多维雷达画像 -->
      <div class="na-card na-unified-card">
        <div class="na-sec-head">
          <div>
            <div class="na-sec-title-row">
              <span class="na-sec-title">评分维度权重与清理习惯画像</span>
              @if (workerStatus.running) {
                <span class="na-fusion-pill running">
                  <i class="pulse-dot"></i>
                  {{ workerStatus.currentTask || '后台静默学习中…' }}
                </span>
              } @else if (!settings.enableHabitLearning) {
                <span class="na-fusion-pill muted">习惯融合已关闭</span>
              } @else if (habit.source === 'ai') {
                <span class="na-fusion-pill active">
                  <audit-icon name="sparkle" [size]="12"></audit-icon>
                  AI 已归纳 · 融合 {{ habit.confidence }}%
                </span>
              } @else if (habit.confidence > 0) {
                <span class="na-fusion-pill active">
                  本地统计 · 融合 {{ habit.confidence }}%
                </span>
              } @else {
                <span class="na-fusion-pill">待积累样本 · 当前按滑杆评定</span>
              }
            </div>
            <div class="na-sec-sub">
              拖动滑杆即时重算；日常删笔记/保护/恢复会在<strong>后台静默由大模型补评并归纳习惯</strong>，不干扰前台操作。
              已学习 <strong>{{ habit.totalSamples }}</strong> 次（清理 {{ habit.deletedCount }} · 保护 {{ habit.protectedCount }} · 恢复 {{ habit.restoredCount }}）。
            </div>
          </div>
          <div class="na-habit-btns" cardSpotlightGroup>
            @if (feedback.length && llmConfigured) {
              <button
                type="button"
                racoonGlass
                variant="button"
                tone="primary"
                size="sm"
                [disabled]="workerStatus.running"
                (click)="triggerAiSynthesis()"
              >
                <audit-icon name="sparkle" [size]="12"></audit-icon>
                <span>{{ workerStatus.running ? '后台归纳中…' : 'AI 立即归纳' }}</span>
              </button>
            }
            <button type="button" racoonGlass variant="button" tone="subtle" size="sm" [active]="showLogs" (click)="showLogs = !showLogs">
              {{ showLogs ? '收起日志' : '观测日志 (' + habitLogs.length + ')' }}
            </button>
            @if (feedback.length) {
              <button type="button" racoonGlass variant="button" tone="subtle" size="sm" [active]="showHistory" (click)="showHistory = !showHistory">
                {{ showHistory ? '收起样本' : '样本 (' + feedback.length + ')' }}
              </button>
              <button type="button" racoonGlass variant="button" tone="danger" size="sm" (click)="clearHabits()">重置</button>
            }
            <button type="button" racoonGlass variant="button" tone="subtle" size="sm" (click)="resetDefaults()">恢复默认</button>
          </div>
        </div>

        <!-- 左：六边形双层多维雷达  |  右：6 维可拖动交互滑杆 -->
        <div class="na-radar-layout">
          <div class="na-radar-box">
            <svg class="na-radar-svg" viewBox="0 0 300 264" fill="none" aria-label="六维权重与清理习惯雷达图">
              <defs>
                <radialGradient id="na-radar-bg" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stop-color="#8B5CF6" stop-opacity="0.16" />
                  <stop offset="100%" stop-color="#0F172A" stop-opacity="0" />
                </radialGradient>
                <linearGradient id="na-radar-habit-fill" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="#A78BFA" stop-opacity="0.44" />
                  <stop offset="55%" stop-color="#60A5FA" stop-opacity="0.32" />
                  <stop offset="100%" stop-color="#34D399" stop-opacity="0.28" />
                </linearGradient>
              </defs>

              <circle cx="150" cy="132" r="96" fill="url(#na-radar-bg)" />

              <!-- 同心六边形网格环 (25 / 50 / 75 / 100) -->
              @for (ring of radarGridRings; track ring) {
                <polygon
                  [attr.points]="ring"
                  fill="none"
                  stroke="rgba(255,255,255,0.085)"
                  stroke-width="1"
                />
              }

              <!-- 六条辐射轴 -->
              @for (axis of radarAxes; track axis.key) {
                <line
                  x1="150"
                  y1="132"
                  [attr.x2]="axis.outerX"
                  [attr.y2]="axis.outerY"
                  [attr.stroke]="hoveredDim === axis.key ? 'rgba(196,181,253,0.52)' : 'rgba(255,255,255,0.08)'"
                  stroke-width="1"
                />
              }

              <!-- 第一层：当前手动滑杆权重（青蓝虚线轮廓） -->
              <polygon
                class="radar-poly-slider"
                [attr.points]="sliderPolygonPoints"
                fill="rgba(96, 165, 250, 0.1)"
                stroke="#60A5FA"
                stroke-opacity="0.82"
                stroke-width="1.45"
                stroke-dasharray="4 3"
              />

              <!-- 第二层：实测 6 维清理习惯多边形（紫绿渐变实心） -->
              <polygon
                class="radar-poly-habit"
                [class.is-empty]="habit.totalSamples === 0"
                [attr.points]="habitPolygonPoints"
                fill="url(#na-radar-habit-fill)"
                stroke="#C4B5FD"
                stroke-width="1.8"
                stroke-linejoin="round"
              />

              <!-- 顶点发光点 -->
              @for (pt of habitVertices; track pt.key) {
                @if (hoveredDim === pt.key) {
                  <circle
                    [attr.cx]="pt.x"
                    [attr.cy]="pt.y"
                    r="8"
                    [attr.fill]="pt.color"
                    fill-opacity="0.24"
                  />
                }
                <circle
                  class="radar-dot"
                  [attr.cx]="pt.x"
                  [attr.cy]="pt.y"
                  [attr.r]="hoveredDim === pt.key ? 4.6 : 3.2"
                  [attr.fill]="pt.color"
                  stroke="#0F172A"
                  stroke-width="1.2"
                  (mouseenter)="hoveredDim = pt.key"
                  (mouseleave)="hoveredDim = null"
                />
              }

              <!-- 中心微光原点 -->
              <circle cx="150" cy="132" r="2.2" fill="rgba(226,232,240,0.45)" />

              <!-- 六个维度轴标签 -->
              @for (axis of radarAxes; track axis.key) {
                <text
                  class="radar-axis-label"
                  [class.active]="hoveredDim === axis.key"
                  [attr.x]="axis.labelX"
                  [attr.y]="axis.labelY"
                  [attr.text-anchor]="axis.anchor"
                  (mouseenter)="hoveredDim = axis.key"
                  (mouseleave)="hoveredDim = null"
                >
                  {{ axis.shortLabel }}
                </text>
              }
            </svg>

            <div class="na-radar-legend">
              <span class="lg-item">
                <i class="lg-swatch slider"></i>
                手动滑杆权重
              </span>
              <span class="lg-item">
                <i class="lg-swatch habit"></i>
                {{ habit.totalSamples > 0 ? '实测清理习惯' : '习惯画像（待学习）' }}
              </span>
            </div>
          </div>

          <!-- 右侧：6 维双轨明细（手动权重滑杆 + 实测清理习惯进度条 + 单行说明） -->
          <div class="na-habit-bars">
            @for (dim of dimensions; track dim.key) {
              <div
                class="na-hb-row"
                [class.hovered]="hoveredDim === dim.key"
                (mouseenter)="hoveredDim = dim.key"
                (mouseleave)="hoveredDim = null"
              >
                <div class="hb-top">
                  <div class="hb-name-wrap">
                    <span class="hb-dot" [style.background]="dim.color"></span>
                    <span class="hb-name">{{ shortDimLabel(dim.key) }}</span>
                    <span class="na-sl-badge">{{ dim.badge }}</span>
                  </div>
                  <div class="hb-nums">
                    <span
                      class="hb-eff"
                      [title]="'手动权重与清理习惯融合后，最终参与文章评定的生效权重'"
                    >生效 {{ effectiveWeights[dim.key] }}</span>
                    <span class="hb-pct">占比 {{ weightPercent(dim.key) }}%</span>
                  </div>
                </div>

                <!-- 第一条线：人为手动调整权重（可拖动滑杆） -->
                <div class="hb-dual-line">
                  <span class="dual-tag manual">手动</span>
                  <div class="dual-track">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      class="na-range"
                      [style.--accent]="dim.color"
                      [style.--pct]="settings.weights[dim.key] + '%'"
                      [ngModel]="settings.weights[dim.key]"
                      (ngModelChange)="onWeightChange(dim.key, $event)"
                    />
                  </div>
                  <strong class="dual-num" [style.color]="dim.color">{{ settings.weights[dim.key] }}</strong>
                </div>

                <!-- 第二条线：历史操作习得的清理习惯画像（对比进度条） -->
                <div class="hb-dual-line habit-line">
                  <span class="dual-tag habit">习惯</span>
                  <div class="dual-track">
                    <div class="habit-bar-track" [class.is-empty]="habit.totalSamples === 0">
                      <div
                        class="habit-bar-fill"
                        [style.width.%]="habit.totalSamples > 0 ? habitDimValue(dim.key) : 0"
                      ></div>
                    </div>
                  </div>
                  @if (habit.totalSamples > 0) {
                    <span class="dual-num habit-num">{{ habitDimValue(dim.key) }}</span>
                  } @else {
                    <span class="dual-num empty-num">--</span>
                  }
                </div>

                <div class="hb-desc" [title]="dim.desc">{{ dim.desc }}</div>
              </div>
            }
          </div>
        </div>

        <!-- AI 提炼的清理画像与专属评判准则 -->
        @if (habit.aiSummary || habit.personaRules) {
          <div class="na-persona-box">
            <div class="ps-head">
              <span class="ps-badge">
                <audit-icon name="sparkle" [size]="12"></audit-icon>
                AI 后台归纳结论
              </span>
              @if (habit.aiModel) {
                <span class="ps-meta">{{ habit.aiModel }} · {{ formatRelativeTime(habit.aiUpdatedAt) }}</span>
              }
            </div>
            @if (habit.aiSummary) {
              <div class="ps-summary">{{ habit.aiSummary }}</div>
            }
            @if (habit.personaRules) {
              <div class="ps-rules">
                <span class="ps-rules-label">注入后续体检的专属准则：</span>{{ habit.personaRules }}
              </div>
            }
          </div>
        }

        <!-- 结构特征级偏好（细粒度猜意图 + 一键静默/恢复纠偏） -->
        @if (hasTraitPreferences) {
          <div class="na-trait-box">
            <div class="tb-head">
              <span class="tb-title">
                <audit-icon name="target" [size]="13"></audit-icon>
                内容形态偏好（特征级加减分，防大类一刀切误伤）
              </span>
              <span class="tb-tip">点击特征右侧 × 可停用该条偏置</span>
            </div>

            @if (positiveTraitChips.length || habit.keepTraits.length) {
              <div class="tb-row">
                <span class="tb-label keep">偏爱保留</span>
                <div class="tb-chips">
                  @for (t of positiveTraitChips; track t.key) {
                    <span class="t-chip keep" [class.muted]="t.muted" [title]="t.desc">
                      <audit-icon [name]="t.icon" [size]="12"></audit-icon>
                      <span>{{ t.label }}</span>
                      <strong>+{{ t.bias }}</strong>
                      <button
                        type="button"
                        class="t-toggle"
                        [title]="t.muted ? '恢复此特征加分' : '停用此特征加分'"
                        (click)="toggleTraitMute(t.key, !t.muted)"
                      >
                        {{ t.muted ? '恢复' : '×' }}
                      </button>
                    </span>
                  }
                  @for (tag of habit.keepTraits; track tag) {
                    <span class="t-chip keep ai-tag">
                      <audit-icon name="sparkle" [size]="11"></audit-icon>
                      <span>{{ tag }}</span>
                    </span>
                  }
                </div>
              </div>
            }

            @if (negativeTraitChips.length || habit.cleanTraits.length) {
              <div class="tb-row">
                <span class="tb-label clean">倾向清理</span>
                <div class="tb-chips">
                  @for (t of negativeTraitChips; track t.key) {
                    <span class="t-chip clean" [class.muted]="t.muted" [title]="t.desc">
                      <audit-icon [name]="t.icon" [size]="12"></audit-icon>
                      <span>{{ t.label }}</span>
                      <strong>{{ t.bias }}</strong>
                      <button
                        type="button"
                        class="t-toggle"
                        [title]="t.muted ? '恢复此特征扣分' : '停用此特征扣分'"
                        (click)="toggleTraitMute(t.key, !t.muted)"
                      >
                        {{ t.muted ? '恢复' : '×' }}
                      </button>
                    </span>
                  }
                  @for (tag of habit.cleanTraits; track tag) {
                    <span class="t-chip clean ai-tag">
                      <audit-icon name="sparkle" [size]="11"></audit-icon>
                      <span>{{ tag }}</span>
                    </span>
                  }
                </div>
              </div>
            }
          </div>
        }

        @if (habit.insights.length) {
          <div class="na-insights">
            @for (line of habit.insights; track line) {
              <div class="na-insight-chip">{{ line }}</div>
            }
          </div>
        } @else {
          <div class="na-empty-habit">
            暂无操作样本。你在日常删笔记、点「豁免保护」或从回收站恢复后，后台静默队列会自动脱敏补评并调用大模型归纳你的 6 维习惯画像（过程可在上方「观测日志」实时查看）。
          </div>
        }

        @if (synthError) {
          <div class="na-err-tip">{{ synthError }}</div>
        }

        @if (habit.recommendedWeights; as rec) {
          <div class="na-rec-box">
            <div class="na-rec-text">
              <div class="na-rec-title">
                <audit-icon name="sparkle" [size]="13"></audit-icon>
                <span>发现更贴合你习惯的滑杆权重建议</span>
              </div>
              <div class="na-rec-desc">{{ habit.recommendationReason }}</div>
            </div>
            <button type="button" racoonGlass variant="button" tone="primary" size="sm" (click)="applyRecommendedWeights(rec)">
              一键对齐滑杆
            </button>
          </div>
        }

        <!-- 后台静默任务观测日志 -->
        @if (showLogs) {
          <div class="na-log-panel">
            <div class="log-panel-head">
              <span>后台静默学习观测日志（最近 {{ habitLogs.length }} 条）</span>
              @if (workerStatus.running) {
                <span class="log-live">● 正在后台执行（队列 {{ workerStatus.pendingCount }}）</span>
              } @else {
                <span class="log-idle">● 后台空闲</span>
              }
            </div>
            @if (!habitLogs.length) {
              <div class="log-empty">暂无后台执行记录。删除、保护或恢复一篇笔记后，这里会实时记录每一次脱敏补评与 AI 归纳的耗时和结论。</div>
            } @else {
              <div class="log-list">
                @for (log of habitLogs; track log.id) {
                  <div class="log-row">
                    <span class="log-dot" [class]="log.status"></span>
                    <div class="log-main">
                      <div class="log-top">
                        <span class="log-title">{{ log.title }}</span>
                        <span class="log-meta">
                          @if (log.model) {
                            <span>{{ log.model }}</span>
                          }
                          @if (log.durationMs > 0) {
                            <span>{{ formatDuration(log.durationMs) }}</span>
                          }
                          <span>{{ formatRelativeTime(log.createdAt) }}</span>
                        </span>
                      </div>
                      <div class="log-detail">{{ log.detail }}</div>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        }

        @if (showHistory && feedback.length) {
          <div class="na-fb-list">
            @for (item of feedback.slice(0, 20); track item.id) {
              <div class="na-fb-row">
                <span class="fb-act" [class]="item.action">
                  {{ actionLabel(item.action) }}
                </span>
                <span class="fb-eval" [class]="item.evalStatus || 'local'">
                  {{ evalStatusLabel(item.evalStatus) }}
                </span>
                <span class="fb-cat">{{ catLabel(item.category) }}</span>
                <span class="fb-title">{{ item.titleHint || '未命名笔记' }}</span>
                <span class="fb-meta">{{ item.charCount }} 字</span>
                <button
                  type="button"
                  class="fb-del"
                  title="移除这条样本"
                  (click)="removeFeedback(item.id)"
                >×</button>
              </div>
            }
          </div>
        }
      </div>

      <!-- 清理阈值与分档预览 -->
      <div class="na-card">
        <div class="na-sec-head">
          <div>
            <div class="na-sec-title">垃圾清理与分档阈值</div>
            <div class="na-sec-sub">综合分低于「清理线」将被标记为疑似空废/垃圾候选，供你人工复核后移入回收站。</div>
          </div>
          <div class="na-live-counts">
            <span class="lc cleanup">疑似清理 {{ tierStats.cleanup }}</span>
            <span class="lc review">待整理 {{ tierStats.review }}</span>
            <span class="lc keep">保留 {{ tierStats.keep }}</span>
            <span class="lc protect">保护 {{ tierStats.protected }}</span>
          </div>
        </div>

        <div class="na-band-bar">
          <div class="band cleanup" [style.width.%]="settings.cleanupThreshold">
            <span>垃圾 &lt;{{ settings.cleanupThreshold }}</span>
          </div>
          <div class="band review" [style.width.%]="settings.keepThreshold - settings.cleanupThreshold">
            <span>待整理</span>
          </div>
          <div class="band keep" [style.width.%]="100 - settings.keepThreshold">
            <span>优质 ≥{{ settings.keepThreshold }}</span>
          </div>
        </div>

        <div class="na-threshold-grid">
          <div class="na-th-item">
            <div class="na-th-head">
              <span>疑似垃圾清理线</span>
              <strong class="c-rose">&lt; {{ settings.cleanupThreshold }} 分</strong>
            </div>
            <input
              type="range"
              min="15"
              max="70"
              step="1"
              class="na-range"
              style="--accent: #F43F5E"
              [style.--pct]="((settings.cleanupThreshold - 15) / 55) * 100 + '%'"
              [ngModel]="settings.cleanupThreshold"
              (ngModelChange)="onThresholdChange('cleanupThreshold', $event)"
            />
          </div>
          <div class="na-th-item">
            <div class="na-th-head">
              <span>优质保留线</span>
              <strong class="c-mint">≥ {{ settings.keepThreshold }} 分</strong>
            </div>
            <input
              type="range"
              min="45"
              max="92"
              step="1"
              class="na-range"
              style="--accent: #34D399"
              [style.--pct]="((settings.keepThreshold - 45) / 47) * 100 + '%'"
              [ngModel]="settings.keepThreshold"
              (ngModelChange)="onThresholdChange('keepThreshold', $event)"
            />
          </div>
        </div>
      </div>

      <!-- 防误删底线保护与隐私开关 -->
      <div class="na-card">
        <div class="na-sec-title">底线硬保护与隐私策略</div>
        <div class="na-toggles">
          <label class="na-toggle-row">
            <div class="t-info">
              <div class="t-name">
                <span class="t-ic amber"><audit-icon name="lock" [size]="13"></audit-icon></span>
                <span>凭证与敏感资产硬保护（一票否决防误删）</span>
              </div>
              <div class="t-desc">命中账号、密码、API Key、私钥、服务器连接信息时直接锁分保护，无论内容多短绝不判为垃圾。</div>
            </div>
            <input
              type="checkbox"
              class="na-switch"
              [ngModel]="settings.protectCredentials"
              (ngModelChange)="onToggle('protectCredentials', $event)"
            />
          </label>

          <label class="na-toggle-row">
            <div class="t-info">
              <div class="t-name">
                <span class="t-ic sky"><audit-icon name="bolt" [size]="13"></audit-icon></span>
                <span>简短命令与代码片段豁免</span>
              </div>
              <div class="t-desc">包含 Shell 命令、SQL、Docker/Nginx 配置或代码块时，免除短篇幅低分惩罚。</div>
            </div>
            <input
              type="checkbox"
              class="na-switch"
              [ngModel]="settings.protectShortSnippets"
              (ngModelChange)="onToggle('protectShortSnippets', $event)"
            />
          </label>

          <label class="na-toggle-row">
            <div class="t-info">
              <div class="t-name">
                <span class="t-ic mint"><audit-icon name="shield" [size]="13"></audit-icon></span>
                <span>发送云端模型前本地敏感脱敏</span>
              </div>
              <div class="t-desc">纯凭据短笔记 0 Token 本地直接保护（绝不上传）；混合笔记自动把密码/密钥替换为 [REDACTED_SECRET] 后再送 AI。</div>
            </div>
            <input
              type="checkbox"
              class="na-switch"
              [ngModel]="settings.redactBeforeSend"
              (ngModelChange)="onToggle('redactBeforeSend', $event)"
            />
          </label>

          <label class="na-toggle-row">
            <div class="t-info">
              <div class="t-name">
                <span class="t-ic violet"><audit-icon name="brain" [size]="13"></audit-icon></span>
                <span>越用越聪明 · 学习我的清理与保护习惯</span>
              </div>
              <div class="t-desc">记录你删除、豁免保护和从回收站恢复的笔记特征（自动脱敏），动态校准分类偏好并作为 AI 评估参考。</div>
            </div>
            <input
              type="checkbox"
              class="na-switch"
              [ngModel]="settings.enableHabitLearning"
              (ngModelChange)="onToggle('enableHabitLearning', $event)"
            />
          </label>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }
    .na-set-wrap {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding-bottom: 36px;
      color: var(--rc-ink, #E2E8F0);
    }
    .na-card {
      padding: 18px 20px;
      border-radius: 14px;
      background: var(--rc-settings-card, rgba(var(--rc-ink-rgb), .035));
      box-shadow: var(--rc-settings-shadow, none);
      border: 1px solid var(--rc-border);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .na-head-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 14px;
    }
    .na-title {
      font-size: 15.5px;
      font-weight: 600;
      color: var(--rc-text-primary);
      margin-bottom: 5px;
    }
    .na-sub {
      font-size: 12.5px;
      line-height: 1.55;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), .68);
      strong { color: var(--rc-link, #93C5FD); font-weight: 500; }
    }
    .na-head-right {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 7px;
      flex-shrink: 0;
    }
    .na-status {
      flex-shrink: 0;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11.5px;
      background: rgba(52, 211, 153, .14);
      border: 1px solid rgba(52, 211, 153, .34);
      color: var(--rc-positive, #6EE7B7);
      white-space: nowrap;
    }
    .na-presets {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    .na-preset-btn {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      padding: 11px 13px;
      text-align: left;
      .p-name { font-size: 12.5px; font-weight: 600; color: var(--rc-ink, #E8EEF7); }
      .p-desc { font-size: 11px; line-height: 1.4; color: rgba(var(--rc-dim-rgb, 168, 180, 198), .78); }
      &.rg-active {
        .p-name { color: var(--rc-ink, #FFFFFF); }
        .p-desc { color: rgba(var(--rc-dim-rgb, 226, 234, 246), .78); }
      }
    }
    .na-sec-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }
    .na-sec-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--rc-ink, #F1F5F9);
    }
    .na-sec-sub {
      font-size: 12px;
      color: rgba(var(--rc-dim-rgb, 148, 163, 184), .82);
      margin-top: 3px;
      strong { color: var(--rc-ink, #E2E8F0); }
    }
    .na-ghost-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 28px;
      padding: 0 10px;
      border-radius: 7px;
      border: 1px solid rgba(var(--rc-ink-rgb), .12);
      background: rgba(var(--rc-ink-rgb), .04);
      color: var(--rc-ink, #CBD5E1);
      font-size: 11.5px;
      cursor: pointer;
      white-space: nowrap;
      &:hover:not(:disabled) { background: rgba(var(--rc-ink-rgb), .1); }
      &.accent {
        color: var(--rc-ink, #DDD6FE);
        border-color: rgba(167, 139, 250, .42);
        background: rgba(139, 92, 246, .16);
      }
      &.accent:hover:not(:disabled) { background: rgba(139, 92, 246, .28); }
      &.danger { color: var(--rc-negative, #FDA4AF); border-color: rgba(244, 63, 94, .3); }
      &.danger:hover:not(:disabled) { background: rgba(244, 63, 94, .16); }
      &:disabled { opacity: .5; cursor: not-allowed; }
    }
    .na-sliders {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .na-slider-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 235px;
      align-items: center;
      gap: 16px;
      padding: 10px 12px;
      border-radius: 10px;
      background: rgba(var(--rc-layer-rgb, 15, 19, 27), .42);
      border: 1px solid rgba(var(--rc-ink-rgb), .06);
    }
    .na-sl-title-line {
      display: flex;
      align-items: center;
      gap: 7px;
      margin-bottom: 3px;
    }
    .na-sl-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .na-sl-name {
      font-size: 13px;
      font-weight: 600;
      color: var(--rc-ink, #ECF2FA);
    }
    .na-sl-badge {
      padding: 1px 6px;
      border-radius: 5px;
      font-size: 10px;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), .75);
      background: rgba(var(--rc-ink-rgb), .07);
    }
    .na-sl-desc {
      font-size: 11.5px;
      line-height: 1.45;
      color: rgba(var(--rc-dim-rgb, 148, 163, 184), .82);
    }
    .na-sl-ctrl {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .na-sl-nums {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-variant-numeric: tabular-nums;
      .num-val { font-size: 12px; font-weight: 600; color: var(--rc-ink, #F1F5F9); }
      .num-pct { font-size: 11px; color: rgba(var(--rc-dim-rgb, 148, 163, 184), .82); }
    }
    .na-range {
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      height: 6px;
      border-radius: 999px;
      outline: none;
      cursor: pointer;
      background: linear-gradient(
        to right,
        var(--accent, #60A5FA) 0%,
        var(--accent, #60A5FA) var(--pct, 50%),
        rgba(var(--rc-ink-rgb), .12) var(--pct, 50%),
        rgba(var(--rc-ink-rgb), .12) 100%
      );
      &::-webkit-slider-thumb {
        -webkit-appearance: none;
        width: 15px;
        height: 15px;
        border-radius: 50%;
        background: #F8FAFC;
        border: 2px solid var(--accent, #60A5FA);
        box-shadow: 0 2px 6px rgba(var(--rc-shadow-rgb), calc(.4 * var(--rc-shadow-strength)));
        transition: transform .12s ease;
      }
      &::-webkit-slider-thumb:hover {
        transform: scale(1.14);
      }
    }
    .na-live-counts {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      .lc {
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        &.cleanup { background: rgba(244, 63, 94, .16); color: var(--rc-negative, #FDA4AF); }
        &.review { background: rgba(251, 191, 36, .14); color: var(--rc-warning, #FDE68A); }
        &.keep { background: rgba(52, 211, 153, .14); color: var(--rc-positive, #6EE7B7); }
        &.protect { background: rgba(167, 139, 250, .16); color: var(--rc-ink, #DDD6FE); }
      }
    }
    .na-band-bar {
      display: flex;
      height: 24px;
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid rgba(var(--rc-ink-rgb), .08);
      .band {
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 11px;
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        transition: width .15s ease;
        &.cleanup { background: rgba(244, 63, 94, .28); color: var(--rc-ink, #FECDD3); }
        &.review { background: rgba(251, 191, 36, .22); color: var(--rc-ink, #FEF3C7); }
        &.keep { background: rgba(52, 211, 153, .24); color: var(--rc-ink, #D1FAE5); }
      }
    }
    .na-threshold-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }
    .na-th-item {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 10px;
      background: rgba(var(--rc-layer-rgb, 15, 19, 27), .42);
      border: 1px solid rgba(var(--rc-ink-rgb), .06);
    }
    .na-th-head {
      display: flex;
      justify-content: space-between;
      font-size: 12.5px;
      color: var(--rc-ink, #CBD5E1);
      .c-rose { color: var(--rc-negative, #FDA4AF); }
      .c-mint { color: var(--rc-positive, #6EE7B7); }
    }
    .na-toggles {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .na-toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 10px 12px;
      border-radius: 10px;
      background: rgba(var(--rc-layer-rgb, 15, 19, 27), .42);
      border: 1px solid rgba(var(--rc-ink-rgb), .06);
      cursor: pointer;
      .t-name {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 13px;
        font-weight: 500;
        color: var(--rc-ink, #EEF2FA);
        margin-bottom: 4px;
      }
      .t-ic {
        width: 22px;
        height: 22px;
        border-radius: 6px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        &.amber { background: rgba(251, 191, 36, .14); color: var(--rc-warning, #FBBF24); }
        &.sky { background: rgba(56, 189, 248, .14); color: var(--rc-link, #38BDF8); }
        &.mint { background: rgba(52, 211, 153, .14); color: var(--rc-positive, #34D399); }
        &.violet { background: rgba(167, 139, 250, .14); color: var(--rc-violet, #A78BFA); }
      }
      .t-desc { font-size: 11.5px; line-height: 1.45; color: rgba(var(--rc-dim-rgb, 148, 163, 184), .82); padding-left: 30px; }
    }
    .na-switch {
      -webkit-appearance: none;
      appearance: none;
      width: 38px;
      height: 22px;
      border-radius: 999px;
      background: rgba(var(--rc-ink-rgb), .14);
      position: relative;
      flex-shrink: 0;
      cursor: pointer;
      transition: background .18s ease;
      &:after {
        content: '';
        position: absolute;
        left: 3px;
        top: 3px;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: #FFF;
        transition: transform .18s ease;
      }
      &:checked {
        background: #3B82F6;
        &:after { transform: translateX(16px); }
      }
    }
    .na-sec-title-row {
      display: flex;
      align-items: center;
      gap: 9px;
      flex-wrap: wrap;
    }
    .na-fusion-pill {
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), .78);
      background: rgba(var(--rc-ink-rgb), .07);
      border: 1px solid rgba(var(--rc-ink-rgb), .1);
      display: inline-flex;
      align-items: center;
      gap: 6px;
      &.active {
        color: var(--rc-ink, #DDD6FE);
        background: rgba(139, 92, 246, .2);
        border-color: rgba(167, 139, 250, .42);
      }
      &.running {
        color: var(--rc-link, #BAE6FD);
        background: rgba(14, 165, 233, .18);
        border-color: rgba(56, 189, 248, .44);
      }
      &.muted {
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), .75);
      }
      .pulse-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #38BDF8;
        box-shadow: 0 0 8px rgba(56, 189, 248, .9);
        animation: na-bg-pulse 1.3s ease-in-out infinite;
      }
    }
    @keyframes na-bg-pulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: .45; transform: scale(.75); }
    }
    .na-persona-box {
      padding: 12px 14px;
      border-radius: 10px;
      background: linear-gradient(135deg, rgba(139, 92, 246, .13) 0%, rgba(56, 189, 248, .08) 100%);
      border: 1px solid rgba(167, 139, 250, .3);
      display: flex;
      flex-direction: column;
      gap: 6px;
      .ps-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .ps-badge {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11.5px;
        font-weight: 600;
        color: var(--rc-ink, #DDD6FE);
      }
      .ps-meta {
        font-size: 11px;
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), .85);
      }
      .ps-summary {
        font-size: 13px;
        font-weight: 500;
        color: var(--rc-text-primary);
        line-height: 1.45;
      }
      .ps-rules {
        font-size: 11.5px;
        color: rgba(var(--rc-dim-rgb, 203, 213, 225), .82);
        line-height: 1.5;
        .ps-rules-label {
          color: var(--rc-link, #93C5FD);
          font-weight: 500;
        }
      }
    }
    .na-err-tip {
      font-size: 12px;
      color: var(--rc-negative, #FDA4AF);
    }
    .na-log-panel {
      border-radius: 10px;
      background: rgba(var(--rc-layer-rgb, 10, 12, 18), .58);
      border: 1px solid rgba(var(--rc-ink-rgb), .075);
      overflow: hidden;
      .log-panel-head {
        padding: 8px 12px;
        border-bottom: 1px solid rgba(var(--rc-ink-rgb), .065);
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11.5px;
        color: var(--rc-ink, #CBD5E1);
        .log-live { color: var(--rc-link, #38BDF8); font-weight: 500; }
        .log-idle { color: rgba(var(--rc-dim-rgb, 148, 163, 184), .78); }
      }
      .log-empty {
        padding: 12px;
        font-size: 11.5px;
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), .75);
      }
      .log-list {
        max-height: 220px;
        overflow-y: auto;
        padding: 6px 10px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .log-row {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        padding: 6px 8px;
        border-radius: 7px;
        background: rgba(var(--rc-ink-rgb), .025);
      }
      .log-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        margin-top: 5px;
        flex-shrink: 0;
        background: #94A3B8;
        &.done { background: #34D399; }
        &.skipped { background: #FBBF24; }
        &.error { background: #F43F5E; }
        &.running { background: #38BDF8; }
      }
      .log-main {
        flex: 1;
        min-width: 0;
      }
      .log-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 2px;
      }
      .log-title {
        font-size: 12px;
        font-weight: 500;
        color: var(--rc-ink, #E2E8F0);
      }
      .log-meta {
        display: flex;
        gap: 8px;
        font-size: 10.5px;
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), .75);
        flex-shrink: 0;
      }
      .log-detail {
        font-size: 11px;
        line-height: 1.45;
        color: rgba(var(--rc-dim-rgb, 186, 198, 218), .76);
      }
    }
    .fb-eval {
      padding: 1px 6px;
      border-radius: 5px;
      font-size: 10px;
      flex-shrink: 0;
      background: rgba(var(--rc-ink-rgb), .08);
      color: var(--rc-ink, #CBD5E1);
      &.llm { background: rgba(139, 92, 246, .22); color: var(--rc-ink, #DDD6FE); }
      &.pending, &.analyzing { background: rgba(56, 189, 248, .2); color: var(--rc-link, #7DD3FC); }
      &.failed { background: rgba(244, 63, 94, .2); color: var(--rc-negative, #FDA4AF); }
    }
    .na-radar-layout {
      display: grid;
      grid-template-columns: 286px minmax(0, 1fr);
      gap: 20px;
      align-items: center;
      padding: 14px 16px;
      border-radius: 12px;
      background: rgba(var(--rc-layer-rgb, 13, 16, 23), .54);
      border: 1px solid rgba(var(--rc-ink-rgb), .065);
    }
    .na-radar-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }
    .na-radar-svg {
      width: 100%;
      max-width: 286px;
      height: auto;
      display: block;
      overflow: visible;
    }
    .radar-poly-habit {
      transition: opacity .22s ease;
      &.is-empty {
        opacity: .55;
      }
    }
    .radar-dot {
      cursor: pointer;
      transition: r .15s ease;
    }
    .radar-axis-label {
      fill: rgba(var(--rc-dim-rgb, 203, 213, 225), .78);
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      user-select: none;
      transition: fill .15s ease;
      &.active {
        fill: var(--rc-ink, #FFFFFF);
        font-weight: 600;
      }
    }
    .na-radar-legend {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 16px;
      font-size: 11px;
      color: rgba(var(--rc-dim-rgb, 148, 163, 184), .85);
      .lg-item {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .lg-swatch {
        width: 14px;
        height: 4px;
        border-radius: 999px;
        display: inline-block;
        &.habit {
          background: linear-gradient(90deg, #A78BFA, #34D399);
        }
        &.slider {
          height: 0;
          border-top: 1.5px dashed #60A5FA;
        }
      }
    }
    .na-habit-bars {
      display: flex;
      flex-direction: column;
      gap: 9px;
      min-width: 0;
    }
    .na-hb-row {
      padding: 8px 11px;
      border-radius: 10px;
      background: rgba(var(--rc-ink-rgb), .028);
      border: 1px solid rgba(var(--rc-ink-rgb), .055);
      transition: background .15s ease, border-color .15s ease;
      &.hovered {
        background: rgba(139, 92, 246, .095);
        border-color: rgba(167, 139, 250, .34);
      }
    }
    .hb-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 6px;
    }
    .hb-name-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex-wrap: wrap;
    }
    .hb-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .hb-name {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--rc-ink, #ECF2FA);
      white-space: nowrap;
    }
    .hb-eff {
      padding: 1px 6px;
      border-radius: 5px;
      font-size: 10px;
      color: var(--rc-ink, #DDD6FE);
      background: rgba(139, 92, 246, .2);
      border: 1px solid rgba(167, 139, 250, .3);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .hb-nums {
      display: flex;
      align-items: center;
      gap: 7px;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
      .hb-val {
        font-size: 13px;
        font-weight: 700;
      }
      .hb-pct {
        font-size: 10.5px;
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), .82);
      }
    }
    .hb-dual-line {
      display: grid;
      grid-template-columns: 28px minmax(0, 1fr) 26px;
      align-items: center;
      gap: 8px;
      height: 15px;
      margin-bottom: 4px;

      &.habit-line {
        height: 12px;
        margin-bottom: 5px;
      }
    }
    .dual-tag {
      font-size: 10px;
      line-height: 1;
      white-space: nowrap;
      &.manual { color: rgba(var(--rc-dim-rgb, 203, 213, 225), .74); }
      &.habit { color: var(--rc-violet, rgba(196, 181, 253, .82)); }
    }
    .dual-track {
      min-width: 0;
      display: flex;
      align-items: center;
    }
    .dual-num {
      text-align: right;
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
      &.habit-num {
        color: var(--rc-violet, #C4B5FD);
        font-weight: 600;
      }
      &.empty-num {
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), .5);
        font-size: 10.5px;
      }
    }
    .habit-bar-track {
      width: 100%;
      height: 4px;
      border-radius: 999px;
      background: rgba(167, 139, 250, .12);
      overflow: hidden;
      &.is-empty {
        background: repeating-linear-gradient(
          90deg,
          rgba(167, 139, 250, .18) 0 4px,
          transparent 4px 8px
        );
      }
    }
    .habit-bar-fill {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #8B5CF6 0%, #60A5FA 55%, #34D399 100%);
      transition: width .28s cubic-bezier(.22, 1, .36, 1);
    }
    .hb-desc {
      font-size: 10.5px;
      line-height: 1.3;
      color: rgba(var(--rc-dim-rgb, 148, 163, 184), .68);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .na-habit-btns {
      display: flex;
      gap: 8px;
    }
    .na-insights {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .na-insight-chip {
      padding: 6px 11px;
      border-radius: 9px;
      font-size: 12px;
      color: var(--rc-ink, #DDD6FE);
      background: rgba(139, 92, 246, .14);
      border: 1px solid rgba(167, 139, 250, .28);
    }
    .na-trait-box {
      padding: 12px 14px;
      border-radius: 11px;
      background: rgba(var(--rc-layer-rgb, 15, 20, 30), .56);
      border: 1px solid rgba(var(--rc-ink-rgb), .075);
      display: flex;
      flex-direction: column;
      gap: 9px;
      .tb-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }
      .tb-title {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        font-weight: 600;
        color: var(--rc-ink, #E2E8F0);
      }
      .tb-tip {
        font-size: 11px;
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), .76);
      }
      .tb-row {
        display: flex;
        align-items: flex-start;
        gap: 8px;
      }
      .tb-label {
        flex-shrink: 0;
        margin-top: 3px;
        padding: 1px 7px;
        border-radius: 5px;
        font-size: 10.5px;
        font-weight: 600;
        &.keep { background: rgba(52, 211, 153, .16); color: var(--rc-positive, #6EE7B7); }
        &.clean { background: rgba(244, 63, 94, .16); color: var(--rc-negative, #FDA4AF); }
      }
      .tb-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        flex: 1;
        min-width: 0;
      }
      .t-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 8px;
        border-radius: 7px;
        font-size: 11.5px;
        border: 1px solid transparent;
        &.keep {
          background: rgba(16, 185, 129, .12);
          border-color: rgba(52, 211, 153, .28);
          color: var(--rc-positive, #A7F3D0);
          strong { color: var(--rc-positive, #34D399); font-variant-numeric: tabular-nums; }
        }
        &.clean {
          background: rgba(244, 63, 94, .11);
          border-color: rgba(244, 63, 94, .28);
          color: var(--rc-ink, #FECDD3);
          strong { color: var(--rc-negative, #FB7185); font-variant-numeric: tabular-nums; }
        }
        &.ai-tag {
          border-style: dashed;
          opacity: .92;
        }
        &.muted {
          opacity: .48;
          text-decoration: line-through;
          filter: grayscale(.5);
        }
      }
      .t-toggle {
        border: none;
        background: rgba(var(--rc-ink-rgb), .08);
        color: inherit;
        border-radius: 4px;
        padding: 0 5px;
        height: 17px;
        line-height: 17px;
        font-size: 10.5px;
        cursor: pointer;
        text-decoration: none;
        &:hover { background: rgba(var(--rc-ink-rgb), .18); }
      }
    }
    .na-empty-habit {
      padding: 12px 14px;
      border-radius: 10px;
      background: rgba(var(--rc-layer-rgb, 15, 19, 27), .38);
      font-size: 12px;
      color: rgba(var(--rc-dim-rgb, 148, 163, 184), .78);
    }
    .na-rec-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 12px 14px;
      border-radius: 10px;
      background: linear-gradient(90deg, rgba(139, 92, 246, .16) 0%, rgba(59, 130, 246, .14) 100%);
      border: 1px solid rgba(167, 139, 250, .38);
      .na-rec-title {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 13px;
        font-weight: 600;
        color: var(--rc-ink, #EDE9FE);
        margin-bottom: 3px;
      }
      .na-rec-desc { font-size: 11.5px; color: rgba(var(--rc-dim-rgb, 226, 232, 240), .78); line-height: 1.45; }
    }
    .na-primary-btn {
      flex-shrink: 0;
      height: 32px;
      padding: 0 14px;
      border-radius: 8px;
      border: none;
      background: linear-gradient(135deg, #7C3AED 0%, #3B82F6 100%);
      color: var(--rc-ink, #FFF);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      &:hover { filter: brightness(1.08); }
    }
    .na-fb-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 220px;
      overflow-y: auto;
    }
    .na-fb-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 7px 10px;
      border-radius: 8px;
      background: rgba(var(--rc-layer-rgb, 15, 19, 27), .48);
      font-size: 12px;
      .fb-act {
        padding: 1px 6px;
        border-radius: 5px;
        font-size: 10.5px;
        &.deleted { background: rgba(244, 63, 94, .18); color: var(--rc-negative, #FDA4AF); }
        &.protected { background: rgba(167, 139, 250, .2); color: var(--rc-ink, #DDD6FE); }
        &.restored { background: rgba(52, 211, 153, .18); color: var(--rc-positive, #6EE7B7); }
      }
      .fb-cat {
        font-size: 11px;
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), .85);
        flex-shrink: 0;
      }
      .fb-title {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--rc-ink, #E2E8F0);
      }
      .fb-meta {
        font-size: 11px;
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), .7);
        flex-shrink: 0;
      }
      .fb-del {
        border: none;
        background: transparent;
        color: rgba(var(--rc-dim-rgb, 148, 163, 184), .7);
        cursor: pointer;
        font-size: 14px;
        padding: 0 4px;
        &:hover { color: var(--rc-negative, #FDA4AF); }
      }
    }
  `],
})
export class NoteAuditSettingComponent implements OnInit, OnDestroy {
  @Output() goToLlmTab = new EventEmitter<void>();

  readonly dimensions = AUDIT_DIMENSIONS;
  readonly presets = AUDIT_PRESETS;
  readonly radarCx = 150;
  readonly radarCy = 132;
  readonly radarRadius = 82;

  private readonly shortLabels: Record<keyof NoteAuditWeights, string> = {
    irreplaceability: '不可替代',
    reusability: '实操复用',
    signal: '信息有效',
    longevity: '长期保鲜',
    redundancy: '唯一性',
    activity: '翻看热度',
  };

  settings: NoteAuditSettings = createDefaultAuditSettings();
  habit: HabitProfile = createEmptyHabitProfile(createDefaultAuditSettings().weights);
  feedback: NoteAuditFeedbackRecord[] = [];
  habitLogs: HabitLogRecord[] = [];
  workerStatus: HabitWorkerStatus = {running: false, pendingCount: 0, currentTask: null};
  llmConfigured = false;
  llmModel = '';
  showHistory = false;
  showLogs = false;
  synthError = '';
  hoveredDim: keyof NoteAuditWeights | null = null;
  tierStats = {cleanup: 0, review: 0, keep: 0, protected: 0};

  readonly radarGridRings: string[] = [0.25, 0.5, 0.75, 1].map((scale) =>
    this.buildHexPoints(this.radarRadius * scale)
  );

  readonly radarAxes: Array<{
    key: keyof NoteAuditWeights;
    shortLabel: string;
    color: string;
    outerX: number;
    outerY: number;
    labelX: number;
    labelY: number;
    anchor: 'start' | 'middle' | 'end';
  }> = AUDIT_DIMENSIONS.map((dim, idx) => {
    const angle = (-Math.PI / 2) + (idx * Math.PI) / 3;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const outerX = +(this.radarCx + this.radarRadius * cos).toFixed(1);
    const outerY = +(this.radarCy + this.radarRadius * sin).toFixed(1);
    const labelR = this.radarRadius + 20;
    const labelX = +(this.radarCx + labelR * cos).toFixed(1);
    const labelY = +(this.radarCy + labelR * sin + (idx === 0 ? -2 : idx === 3 ? 8 : 4)).toFixed(1);
    const anchor: 'start' | 'middle' | 'end' =
      idx === 0 || idx === 3 ? 'middle' : idx === 1 || idx === 2 ? 'start' : 'end';
    return {
      key: dim.key,
      shortLabel:
        dim.key === 'irreplaceability'
          ? '不可替代'
          : dim.key === 'reusability'
          ? '实操复用'
          : dim.key === 'signal'
          ? '信息有效'
          : dim.key === 'longevity'
          ? '长期保鲜'
          : dim.key === 'redundancy'
          ? '唯一性'
          : '翻看热度',
      color: dim.color,
      outerX,
      outerY,
      labelX,
      labelY,
      anchor,
    };
  });

  get effectiveWeights(): NoteAuditWeights {
    return this.auditService.getEffectiveWeights(this.settings, this.habit);
  }

  get sliderPolygonPoints(): string {
    return this.buildWeightedPoints(this.settings.weights);
  }

  get habitPolygonPoints(): string {
    if (this.habit.totalSamples === 0) {
      return this.buildHexPoints(this.radarRadius * 0.22);
    }
    return this.buildWeightedPoints(this.habit.dimensionScores);
  }

  get habitVertices(): Array<{key: keyof NoteAuditWeights; color: string; x: number; y: number}> {
    const src = this.settings.weights;
    return AUDIT_DIMENSIONS.map((dim, idx) => {
      const angle = (-Math.PI / 2) + (idx * Math.PI) / 3;
      const r = this.radarRadius * (Math.max(8, Math.min(100, src[dim.key])) / 100);
      return {
        key: dim.key,
        color: dim.color,
        x: +(this.radarCx + r * Math.cos(angle)).toFixed(1),
        y: +(this.radarCy + r * Math.sin(angle)).toFixed(1),
      };
    });
  }

  shortDimLabel(key: keyof NoteAuditWeights): string {
    return this.shortLabels[key];
  }

  habitDimValue(key: keyof NoteAuditWeights): number {
    return this.habit.totalSamples > 0
      ? this.habit.dimensionScores[key]
      : this.settings.weights[key];
  }

  habitDiff(key: keyof NoteAuditWeights): number {
    return this.habitDimValue(key) - this.settings.weights[key];
  }

  private buildHexPoints(radius: number): string {
    return Array.from({length: 6}, (_, idx) => {
      const angle = (-Math.PI / 2) + (idx * Math.PI) / 3;
      const x = (this.radarCx + radius * Math.cos(angle)).toFixed(1);
      const y = (this.radarCy + radius * Math.sin(angle)).toFixed(1);
      return `${x},${y}`;
    }).join(' ');
  }

  private buildWeightedPoints(weights: NoteAuditWeights): string {
    return AUDIT_DIMENSIONS.map((dim, idx) => {
      const angle = (-Math.PI / 2) + (idx * Math.PI) / 3;
      const r = this.radarRadius * (Math.max(8, Math.min(100, weights[dim.key])) / 100);
      const x = (this.radarCx + r * Math.cos(angle)).toFixed(1);
      const y = (this.radarCy + r * Math.sin(angle)).toFixed(1);
      return `${x},${y}`;
    }).join(' ');
  }

  private subs = new Subscription();

  constructor(
    private auditService: NoteAuditService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  openAuditWorkbench(): void {
    void this.router.navigate(['/note/audit']);
  }

  get hasTraitPreferences(): boolean {
    return (
      this.positiveTraitChips.length > 0 ||
      this.negativeTraitChips.length > 0 ||
      (this.habit.keepTraits?.length || 0) > 0 ||
      (this.habit.cleanTraits?.length || 0) > 0
    );
  }

  get positiveTraitChips() {
    return this.buildTraitChips(true);
  }

  get negativeTraitChips() {
    return this.buildTraitChips(false);
  }

  private buildTraitChips(positive: boolean) {
    const raw = this.habit.rawTraitBias || this.habit.traitBias || {};
    const mutedSet = new Set(this.habit.mutedTraits || []);
    return Object.entries(raw)
      .filter(([, bias]) => (positive ? bias > 0 : bias < 0))
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
      .map(([key, bias]) => ({
        key,
        bias,
        muted: mutedSet.has(key),
        label: TRAIT_META[key]?.label || key,
        icon: TRAIT_META[key]?.icon || 'tag',
        desc: TRAIT_META[key]?.desc || '',
      }));
  }

  async toggleTraitMute(traitKey: string, muted: boolean): Promise<void> {
    await this.auditService.toggleMutedTrait(traitKey, muted);
    this.cdr.markForCheck();
  }

  ngOnInit(): void {
    void this.auditService.ensureInitialized();
    this.subs.add(
      this.auditService.settings$.subscribe((s) => {
        this.settings = {
          ...s,
          weights: {...s.weights},
        };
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
      this.auditService.feedback$.subscribe((fb) => {
        this.feedback = fb;
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.auditService.habitLogs$.subscribe((logs) => {
        this.habitLogs = logs;
        this.cdr.markForCheck();
      })
    );
    this.subs.add(
      this.auditService.workerStatus$.subscribe((st) => {
        this.workerStatus = st;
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
      this.auditService.entries$.subscribe((entries) => {
        const stats = {cleanup: 0, review: 0, keep: 0, protected: 0};
        for (const e of entries) {
          if (e.tier === 'cleanup') stats.cleanup++;
          else if (e.tier === 'review') stats.review++;
          else if (e.tier === 'keep') stats.keep++;
          else if (e.tier === 'protected') stats.protected++;
        }
        this.tierStats = stats;
        this.cdr.markForCheck();
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  weightPercent(key: keyof NoteAuditWeights): number {
    const w = this.settings.weights;
    const sum =
      w.irreplaceability +
      w.reusability +
      w.signal +
      w.longevity +
      w.redundancy +
      w.activity;
    if (sum <= 0) return 0;
    return Math.round((w[key] / sum) * 100);
  }

  onWeightChange(key: keyof NoteAuditWeights, val: number): void {
    this.settings = {
      ...this.settings,
      weights: {
        ...this.settings.weights,
        [key]: Number(val),
      },
    };
    this.auditService.updateSettingsLive(this.settings);
  }

  onThresholdChange(key: 'cleanupThreshold' | 'keepThreshold', val: number): void {
    const num = Number(val);
    const next = {...this.settings, [key]: num};
    if (key === 'cleanupThreshold' && next.keepThreshold < num + 10) {
      next.keepThreshold = Math.min(92, num + 10);
    }
    if (key === 'keepThreshold' && next.cleanupThreshold > num - 10) {
      next.cleanupThreshold = Math.max(15, num - 10);
    }
    this.settings = next;
    this.auditService.updateSettingsLive(this.settings);
  }

  onToggle(
    key: 'protectCredentials' | 'protectShortSnippets' | 'redactBeforeSend' | 'enableHabitLearning',
    val: boolean
  ): void {
    this.settings = {...this.settings, [key]: !!val};
    this.auditService.updateSettingsLive(this.settings, true);
  }

  isPresetActive(preset: AuditPreset): boolean {
    const pw = preset.settings.weights;
    if (!pw) return false;
    const cw = this.settings.weights;
    return (
      cw.irreplaceability === pw.irreplaceability &&
      cw.reusability === pw.reusability &&
      cw.signal === pw.signal &&
      cw.longevity === pw.longevity &&
      cw.redundancy === pw.redundancy &&
      cw.activity === pw.activity &&
      this.settings.cleanupThreshold === preset.settings.cleanupThreshold
    );
  }

  applyPreset(preset: AuditPreset): void {
    const next: NoteAuditSettings = {
      ...this.settings,
      ...preset.settings,
      weights: {...this.settings.weights, ...(preset.settings.weights || {})},
    };
    this.settings = next;
    this.auditService.updateSettingsLive(next, true);
  }

  applyRecommendedWeights(rec: NoteAuditWeights): void {
    const next: NoteAuditSettings = {
      ...this.settings,
      weights: {...rec},
    };
    this.settings = next;
    this.auditService.updateSettingsLive(next, true);
  }

  resetDefaults(): void {
    const def = createDefaultAuditSettings();
    this.settings = def;
    this.auditService.updateSettingsLive(def, true);
  }

  actionLabel(act: string): string {
    if (act === 'deleted') return '清理';
    if (act === 'protected') return '保护';
    if (act === 'restored') return '恢复';
    return act;
  }

  catLabel(cat: string): string {
    return CATEGORY_META[cat]?.label || cat;
  }

  async triggerAiSynthesis(): Promise<void> {
    this.synthError = '';
    this.showLogs = true;
    try {
      await this.auditService.triggerHabitSynthesis();
    } catch (e: any) {
      this.synthError = String(e?.message || e || '触发 AI 归纳失败');
    } finally {
      this.cdr.markForCheck();
    }
  }

  evalStatusLabel(status?: string): string {
    if (status === 'llm') return 'AI 评估';
    if (status === 'pending' || status === 'analyzing') return '分析中';
    if (status === 'failed') return '失败';
    return '本地';
  }

  formatDuration(ms: number): string {
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  }

  formatRelativeTime(ts?: number | null): string {
    if (!ts) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return '刚刚';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
    return `${Math.floor(diffSec / 86400)} 天前`;
  }

  async removeFeedback(id: number): Promise<void> {
    await this.auditService.deleteFeedback(id);
  }

  async clearHabits(): Promise<void> {
    await this.auditService.clearFeedback();
  }
}
