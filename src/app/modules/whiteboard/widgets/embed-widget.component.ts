import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {DomSanitizer, SafeResourceUrl} from '@angular/platform-browser';
import {shell} from '@tauri-apps/api';
import {WhiteboardApi} from '../whiteboard.api';
import {EmbedNodeData, WhiteboardNode} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';
import {I18nService, i18nT} from '../../../share/i18n';

interface ResolvedEmbed {
  embedUrl: string;
  openUrl: string;
  badge: string;
  host: string;
  skipProbe: boolean;
}

export function resolveSmartEmbedUrl(rawUrl: string): ResolvedEmbed | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, '');

  // Bilibili video -> official embed player
  if (host.includes('bilibili.com')) {
    const bvMatch = parsed.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/i);
    if (bvMatch) {
      const p = parsed.searchParams.get('p') || '1';
      return {
        embedUrl: `https://player.bilibili.com/player.html?bvid=${bvMatch[1]}&page=${encodeURIComponent(p)}&high_quality=1&autoplay=0`,
        openUrl: parsed.href,
        badge: i18nT('whiteboard.embed.bilibiliBadge'),
        host,
        skipProbe: true,
      };
    }
  }

  // YouTube -> official embed player
  if (host === 'youtu.be' || host.includes('youtube.com')) {
    let vid = '';
    if (host === 'youtu.be') {
      vid = parsed.pathname.slice(1).split('/')[0];
    } else if (parsed.pathname.startsWith('/shorts/')) {
      vid = parsed.pathname.split('/')[2] || '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      vid = parsed.pathname.split('/')[2] || '';
    } else {
      vid = parsed.searchParams.get('v') || '';
    }
    if (vid) {
      return {
        embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(vid)}`,
        openUrl: parsed.href,
        badge: 'YouTube',
        host,
        skipProbe: true,
      };
    }
  }

  // Figma file / design / proto -> official embed endpoint
  if (host.includes('figma.com') && !parsed.pathname.startsWith('/embed')) {
    return {
      embedUrl: `https://www.figma.com/embed?embed_host=racoon&url=${encodeURIComponent(parsed.href)}`,
      openUrl: parsed.href,
      badge: 'Figma',
      host,
      skipProbe: true,
    };
  }

  return {
    embedUrl: parsed.href,
    openUrl: parsed.href,
    badge: host === 'localhost' || host === '127.0.0.1' ? i18nT('whiteboard.embed.localPreviewBadge') : host,
    host,
    skipProbe: false,
  };
}

@Component({
  selector: 'wb-embed-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="wb-emb-card"
      [class.is-interactive]="editing"
      [class.has-url-bar]="urlBarOpen"
    >
      <div #bodyRef class="wb-emb-body">
        <!-- Live Embed Iframe (only when URL allows framing) -->
        @if (safeEmbedUrl && !blockedReason && !probing) {
          <iframe
            class="wb-emb-frame"
            [src]="safeEmbedUrl"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
            allow="fullscreen; autoplay"
            allowfullscreen
            referrerpolicy="no-referrer-when-downgrade"
          ></iframe>
        }

        <!-- Probing Spinner -->
        @if (probing) {
          <div class="wb-emb-state">
            <div class="wb-emb-spinner"></div>
            <div class="wb-emb-state-txt">{{ 'whiteboard.embed.loading' | t }}</div>
          </div>
        }

        <!-- Rich Fallback Card when target website forbids iframe (X-Frame-Options / CSP frame-ancestors) -->
        @if (hasUrl && blockedReason && !probing) {
          <div class="wb-emb-blocked">
            @if (data.imageUrl) {
              <div class="wb-emb-cover">
                <img [src]="data.imageUrl" alt="" decoding="async" draggable="false" />
                <div class="wb-emb-cover-fade"></div>
              </div>
            }
            <div class="wb-emb-blocked-body">
              <div class="wb-emb-domain-row">
                <span class="wb-emb-domain-pill">{{ displayHost }}</span>
                <span class="wb-emb-lock-tag">{{ 'whiteboard.embed.blockedTag' | t }}</span>
              </div>
              <div class="wb-emb-blocked-title">{{ data.title || displayHost }}</div>
              @if (data.description) {
                <div class="wb-emb-blocked-desc">{{ data.description }}</div>
              } @else {
                <div class="wb-emb-blocked-desc">
                  {{ 'whiteboard.embed.blockedDesc' | t:{host: displayHost, reason: blockedReason} }}
                </div>
              }
              <div
                class="wb-emb-blocked-actions"
                (pointerdown)="$event.stopPropagation()"
                (mousedown)="$event.stopPropagation()"
              >
                <button type="button" class="wb-emb-act primary" (click)="openInAppWindow($event)">
                  {{ 'whiteboard.embed.openInWindow' | t }}
                </button>
                <button type="button" class="wb-emb-act" (click)="openExternal($event)">
                  {{ 'whiteboard.embed.openExternal' | t }}
                </button>
              </div>
            </div>
          </div>
        }

        <!-- Card-Mode Pointer Shield (for live iframes only): lets whiteboard pan/zoom/drag smoothly -->
        @if (!editing && safeEmbedUrl && !blockedReason && !probing && !urlBarOpen) {
          <div class="wb-emb-shield"></div>
        }

        <!-- Hover-Revealed Top-Right Floating Glass Pill -->
        @if (hasUrl) {
          <div
            class="wb-emb-float"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
          >
            <button
              type="button"
              class="wb-emb-fbtn"
              [class.active]="urlBarOpen"
              [title]="'whiteboard.embed.editUrlTip' | t"
              (click)="toggleUrlBar($event)"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                <path d="M6.6 9.4a2.8 2.8 0 0 0 4 0l2-2a2.8 2.8 0 0 0-4-4L7.5 4.5"/>
                <path d="M9.4 6.6a2.8 2.8 0 0 0-4 0l-2 2a2.8 2.8 0 0 0 4 4l1.1-1.1"/>
              </svg>
            </button>

            <button
              type="button"
              class="wb-emb-fbtn"
              [title]="'whiteboard.embed.openInWindowTip' | t"
              (click)="openInAppWindow($event)"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                <rect x="2.4" y="3" width="11.2" height="10" rx="1.8"/>
                <path d="M2.4 6h11.2"/>
              </svg>
            </button>

            @if (!blockedReason) {
              <button
                type="button"
                class="wb-emb-fbtn"
                [title]="'whiteboard.embed.reloadTip' | t"
                (click)="reloadFrame($event)"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M13.2 8a5.2 5.2 0 1 1-1.4-3.6"/>
                  <path d="M13.2 3.2v2.6h-2.6"/>
                </svg>
              </button>
            }

            <button
              type="button"
              class="wb-emb-fbtn"
              [title]="'whiteboard.embed.openBrowserTip' | t"
              (click)="openExternal($event)"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9.5 3h3.5v3.5M12.8 3.2 7.6 8.4"/>
                <path d="M11.8 9.2v2.4a1.2 1.2 0 0 1-1.2 1.2H4.4a1.2 1.2 0 0 1-1.2-1.2V5.4a1.2 1.2 0 0 1 1.2-1.2h2.4"/>
              </svg>
            </button>

            @if (!blockedReason) {
              <button
                type="button"
                class="wb-emb-fmode"
                [class.active]="editing"
                (click)="toggleInteractive($event)"
              >
                {{ (editing ? 'common.done' : 'whiteboard.embed.interact') | t }}
              </button>
            }
          </div>
        }

        <!-- Floating URL Switcher Popover -->
        @if (hasUrl && urlBarOpen) {
          <div
            class="wb-emb-url-pop"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (wheel)="$event.stopPropagation()"
          >
            <input
              type="text"
              class="wb-emb-input"
              [placeholder]="'whiteboard.embed.urlPlaceholder' | t"
              [ngModel]="urlInput"
              (ngModelChange)="urlInput = $event"
              (keydown.enter)="applyUrl()"
              (keydown.escape)="urlBarOpen = false"
            />
            <button type="button" class="wb-emb-go" (click)="applyUrl()">{{ 'whiteboard.embed.load' | t }}</button>
          </div>
        }

        <!-- Empty Initial Setup Card -->
        @if (!hasUrl) {
          <div class="wb-emb-empty">
            <div class="wb-emb-empty-card">
              <div class="wb-emb-empty-title">{{ 'whiteboard.embed.emptyTitle' | t }}</div>
              <div class="wb-emb-empty-sub">
                {{ 'whiteboard.embed.emptySub' | t }}
              </div>
              <div
                class="wb-emb-empty-row"
                (pointerdown)="$event.stopPropagation()"
                (mousedown)="$event.stopPropagation()"
              >
                <input
                  type="text"
                  class="wb-emb-input"
                  [placeholder]="'whiteboard.embed.emptyPlaceholder' | t"
                  [ngModel]="urlInput"
                  (ngModelChange)="urlInput = $event"
                  (keydown.enter)="applyUrl()"
                />
                <button
                  type="button"
                  class="wb-emb-go"
                  [disabled]="!urlInput.trim()"
                  (click)="applyUrl()"
                >{{ 'whiteboard.embed.embedBtn' | t }}</button>
              </div>
              @if (urlError) {
                <div class="wb-emb-err">{{ urlError }}</div>
              }
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
    .wb-emb-card {
      position: relative;
      width: 100%;
      height: 100%;
      border-radius: 14px;
      background: var(--rc-pane, #161A22);
      box-shadow: 0 10px 28px rgba(var(--rc-shadow-rgb), calc(0.36 * var(--rc-shadow-strength))), 0 0 0 1px rgba(255, 255, 255, 0.07);
      overflow: hidden;
      box-sizing: border-box;
      transition: box-shadow 0.18s ease;

      &.is-interactive {
        box-shadow: 0 14px 36px rgba(var(--rc-shadow-rgb), calc(0.48 * var(--rc-shadow-strength))), 0 0 0 1.5px rgba(96, 165, 250, 0.58);
      }

      &:hover .wb-emb-float,
      &.is-interactive .wb-emb-float,
      &.has-url-bar .wb-emb-float {
        opacity: 1;
        transform: translateY(0);
        pointer-events: auto;
      }
    }
    .wb-emb-body {
      position: relative;
      width: 100%;
      height: 100%;
    }
    .wb-emb-frame {
      width: 100%;
      height: 100%;
      border: none;
      display: block;
      background: var(--rc-pane, #141820);
    }
    .wb-emb-shield {
      position: absolute;
      inset: 0;
      z-index: 8;
      background: transparent;
    }
    .wb-emb-state {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      background: var(--rc-pane, #161A22);
    }
    .wb-emb-spinner {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 2.5px solid rgba(var(--rc-ink-rgb), 0.14);
      border-top-color: #60A5FA;
      animation: wbEmbSpin 0.75s linear infinite;
    }
    @keyframes wbEmbSpin {
      to { transform: rotate(360deg); }
    }
    .wb-emb-state-txt {
      font-size: 12px;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.76);
    }

    /* Rich Fallback Card for X-Frame-Options / frame-ancestors Sites */
    .wb-emb-blocked {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      background: radial-gradient(circle at 50% 20%, rgba(56, 189, 248, 0.11), transparent 64%), var(--rc-pane, #181D27);
      overflow: hidden;
    }
    .wb-emb-cover {
      position: absolute;
      inset: 0;
      overflow: hidden;
      pointer-events: none;

      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        opacity: 0.24;
        filter: blur(2px);
        transform: scale(1.04);
      }
    }
    .wb-emb-cover-fade {
      position: absolute;
      inset: 0;
      background: radial-gradient(circle at 50% 45%, rgba(var(--rc-layer-rgb, 24, 29, 39), 0.45) 0%, rgba(var(--rc-layer-rgb, 24, 29, 39), 0.92) 100%);
    }
    .wb-emb-blocked-body {
      position: relative;
      z-index: 2;
      width: 100%;
      max-width: 390px;
      padding: 22px 24px;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }
    .wb-emb-domain-row {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: 7px;
    }
    .wb-emb-domain-pill {
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(56, 189, 248, 0.18);
      color: var(--rc-link, #7DD3FC);
      font-size: 11px;
      font-weight: 500;
    }
    .wb-emb-lock-tag {
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(245, 158, 11, 0.16);
      color: var(--rc-warning, #FCD34D);
      font-size: 10.5px;
    }
    .wb-emb-blocked-title {
      font-size: 17px;
      font-weight: 600;
      color: var(--rc-text-primary);
      line-height: 1.35;
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .wb-emb-blocked-desc {
      font-size: 12px;
      line-height: 1.6;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.72);
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
    }
    .wb-emb-blocked-actions {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      margin-top: 6px;
    }
    .wb-emb-act {
      height: 31px;
      padding: 0 13px;
      border-radius: 8px;
      border: 1px solid rgba(var(--rc-ink-rgb), 0.14);
      background: rgba(var(--rc-ink-rgb), 0.06);
      color: var(--rc-ink, #E2E8F0);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.14s ease;

      &:hover {
        background: rgba(var(--rc-ink-rgb), 0.13);
      }

      &.primary {
        border-color: rgba(96, 165, 250, 0.45);
        background: #2563EB;
        color: #FFFFFF;

        &:hover {
          background: #3B82F6;
        }
      }
    }

    .wb-emb-float {
      position: absolute;
      top: 10px;
      right: 10px;
      z-index: 20;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 3px 4px;
      border-radius: 9px;
      background: rgba(var(--rc-layer-rgb, 18, 22, 30), 0.8);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.12);
      box-shadow: 0 6px 20px rgba(var(--rc-shadow-rgb), calc(0.34 * var(--rc-shadow-strength)));
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      opacity: 0;
      transform: translateY(-4px);
      pointer-events: none;
      transition: opacity 0.18s ease, transform 0.18s ease;
    }
    .wb-emb-fbtn {
      width: 24px;
      height: 24px;
      padding: 0;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: rgba(var(--rc-dim-rgb, 226, 232, 240), 0.86);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;

      svg {
        width: 13.5px;
        height: 13.5px;
      }

      &:hover {
        background: rgba(var(--rc-ink-rgb), 0.13);
        color: var(--rc-ink, #FFFFFF);
      }
      &.active {
        background: rgba(96, 165, 250, 0.26);
        color: var(--rc-link, #93C5FD);
      }
    }
    .wb-emb-fmode {
      height: 24px;
      padding: 0 9px;
      border: none;
      border-radius: 6px;
      background: rgba(var(--rc-ink-rgb), 0.12);
      color: var(--rc-text-primary);
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;

      &:hover {
        background: rgba(var(--rc-ink-rgb), 0.2);
      }
      &.active {
        background: #3B82F6;
        color: #FFFFFF;
      }
    }
    .wb-emb-url-pop {
      position: absolute;
      top: 46px;
      left: 10px;
      right: 10px;
      z-index: 21;
      padding: 6px;
      border-radius: 10px;
      background: rgba(var(--rc-layer-rgb, 20, 24, 33), 0.94);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.14);
      box-shadow: 0 12px 28px rgba(var(--rc-shadow-rgb), calc(0.48 * var(--rc-shadow-strength)));
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      display: flex;
      gap: 6px;
    }
    .wb-emb-empty {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 18px;
      background: radial-gradient(circle at 50% 0%, rgba(59, 130, 246, 0.08), transparent 65%), var(--rc-pane, #161A22);
    }
    .wb-emb-empty-card {
      width: 100%;
      max-width: 390px;
      padding: 16px 18px;
      border-radius: 12px;
      background: rgba(var(--rc-layer-rgb, 31, 36, 46), 0.92);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.11);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .wb-emb-empty-title {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--rc-text-primary);
    }
    .wb-emb-empty-sub {
      font-size: 11.5px;
      line-height: 1.55;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.72);
    }
    .wb-emb-empty-row {
      display: flex;
      gap: 6px;
    }
    .wb-emb-input {
      flex: 1;
      min-width: 0;
      height: 31px;
      padding: 0 10px;
      border-radius: 7px;
      border: 1px solid rgba(var(--rc-ink-rgb), 0.14);
      background: rgba(var(--rc-layer-rgb, 11, 14, 20), 0.72);
      color: var(--rc-text-primary);
      font-size: 12px;
      outline: none;
      user-select: text;
      -webkit-user-select: text;

      &:focus {
        border-color: #60A5FA;
      }
    }
    .wb-emb-go {
      height: 31px;
      padding: 0 12px;
      border: none;
      border-radius: 7px;
      background: #2563EB;
      color: #FFFFFF;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      flex-shrink: 0;

      &:hover:not(:disabled) {
        background: #3B82F6;
      }
      &:disabled {
        opacity: 0.45;
        cursor: default;
      }
    }
    .wb-emb-err {
      font-size: 11.5px;
      color: var(--rc-negative, #FDA4AF);
    }
  `],
})
export class EmbedWidgetComponent
  implements WhiteboardWidgetComponent<EmbedNodeData>, AfterViewInit, OnChanges, OnDestroy
{
  @Input() node!: WhiteboardNode<EmbedNodeData>;
  @Input() selected = false;
  @Input() editing = false;

  @Output() dataChange = new EventEmitter<Partial<EmbedNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  @ViewChild('bodyRef', {static: true}) bodyRef!: ElementRef<HTMLDivElement>;

  urlInput = '';
  urlBarOpen = false;
  urlError = '';
  probing = false;
  blockedReason = '';
  displayHost = '';
  safeEmbedUrl: SafeResourceUrl | null = null;

  private lastProbedRaw = '';
  private probeSeq = 0;
  private reloadNonce = 0;
  private destroyed = false;

  private boundStopWheel = (e: WheelEvent) => {
    if (this.editing && !this.blockedReason && this.safeEmbedUrl) e.stopPropagation();
  };
  private boundStopGesture = (e: Event) => {
    if (this.editing && !this.blockedReason && this.safeEmbedUrl) e.stopPropagation();
  };
  private boundStopPointerDown = (e: PointerEvent) => {
    if (this.editing && !this.blockedReason && this.safeEmbedUrl) e.stopPropagation();
  };

  constructor(
    private sanitizer: DomSanitizer,
    private api: WhiteboardApi,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {}

  get data(): EmbedNodeData {
    return this.node?.data || ({} as EmbedNodeData);
  }

  get hasUrl(): boolean {
    return Boolean((this.data.url || '').trim());
  }

  ngAfterViewInit(): void {
    const el = this.bodyRef.nativeElement;
    this.zone.runOutsideAngular(() => {
      el.addEventListener('wheel', this.boundStopWheel, {passive: false});
      el.addEventListener('gesturestart', this.boundStopGesture, {passive: false} as any);
      el.addEventListener('gesturechange', this.boundStopGesture, {passive: false} as any);
      el.addEventListener('gestureend', this.boundStopGesture, {passive: false} as any);
      el.addEventListener('pointerdown', this.boundStopPointerDown);
    });
    this.syncEmbedUrl();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['node']) {
      this.syncEmbedUrl();
    }
    if (changes['editing']) {
      if (!this.editing) {
        this.urlBarOpen = false;
      } else if (this.blockedReason || !this.hasUrl) {
        queueMicrotask(() => this.editingChange.emit(false));
      }
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    const el = this.bodyRef?.nativeElement;
    if (el) {
      el.removeEventListener('wheel', this.boundStopWheel);
      el.removeEventListener('gesturestart', this.boundStopGesture);
      el.removeEventListener('gesturechange', this.boundStopGesture);
      el.removeEventListener('gestureend', this.boundStopGesture);
      el.removeEventListener('pointerdown', this.boundStopPointerDown);
    }
  }

  private syncEmbedUrl(forceReload = false): void {
    const raw = (this.data.url || '').trim();
    if (!forceReload && raw === this.lastProbedRaw) {
      if (this.data.blockedReason && !this.blockedReason) {
        this.blockedReason = this.data.blockedReason;
      }
      return;
    }
    this.lastProbedRaw = raw;
    this.urlInput = raw;

    const resolved = resolveSmartEmbedUrl(raw);
    if (!resolved) {
      this.safeEmbedUrl = null;
      this.blockedReason = '';
      this.displayHost = '';
      this.probing = false;
      this.cdr.markForCheck();
      return;
    }

    this.displayHost = resolved.host;

    if (resolved.skipProbe) {
      this.probing = false;
      this.blockedReason = '';
      this.applyIframeSrc(resolved.embedUrl, forceReload);
      return;
    }

    // Use cached blocked state immediately if available on reload from disk
    if (!forceReload && this.data.blockedReason) {
      this.blockedReason = this.data.blockedReason;
      this.safeEmbedUrl = null;
      this.probing = false;
      this.cdr.markForCheck();
      return;
    }

    void this.probeAndLoad(resolved, forceReload);
  }

  private async probeAndLoad(resolved: ResolvedEmbed, forceReload: boolean): Promise<void> {
    const seq = ++this.probeSeq;
    this.probing = true;
    this.blockedReason = '';
    this.safeEmbedUrl = null;
    this.cdr.markForCheck();

    try {
      const res = await this.api.inspectEmbedUrl(resolved.embedUrl);
      if (this.destroyed || seq !== this.probeSeq) return;
      this.probing = false;

      const patch: Partial<EmbedNodeData> = {};
      if (res.title && res.title !== this.data.title) patch.title = res.title;
      if (res.description !== (this.data.description || '')) patch.description = res.description;
      if (res.imageUrl !== (this.data.imageUrl || '')) patch.imageUrl = res.imageUrl;

      if (!res.embeddable) {
        this.blockedReason = res.blockReason || 'X-Frame-Options';
        patch.blockedReason = this.blockedReason;
        if (Object.keys(patch).length) {
          this.dataChange.emit(patch);
        }
        this.cdr.markForCheck();
        return;
      }

      if (this.data.blockedReason) {
        patch.blockedReason = '';
      }
      if (Object.keys(patch).length) {
        this.dataChange.emit(patch);
      }
      this.blockedReason = '';
      this.applyIframeSrc(resolved.embedUrl, forceReload);
    } catch {
      if (this.destroyed || seq !== this.probeSeq) return;
      // Fallback: try iframe directly if probe fails (e.g., offline dev server or custom cert)
      this.probing = false;
      this.blockedReason = '';
      this.applyIframeSrc(resolved.embedUrl, forceReload);
    }
  }

  private applyIframeSrc(url: string, forceReload: boolean): void {
    let finalUrl = url;
    if (forceReload) {
      this.reloadNonce++;
      const sep = finalUrl.includes('?') ? '&' : '?';
      finalUrl = `${finalUrl}${sep}_r=${this.reloadNonce}`;
    }
    this.safeEmbedUrl = this.sanitizer.bypassSecurityTrustResourceUrl(finalUrl);
    this.cdr.markForCheck();
  }

  toggleInteractive(event: MouseEvent): void {
    event.stopPropagation();
    this.editingChange.emit(!this.editing);
  }

  toggleUrlBar(event: MouseEvent): void {
    event.stopPropagation();
    this.urlBarOpen = !this.urlBarOpen;
    this.urlInput = this.data.url || '';
    this.urlError = '';
    this.cdr.markForCheck();
  }

  applyUrl(): void {
    const raw = this.urlInput.trim();
    const resolved = resolveSmartEmbedUrl(raw);
    if (!resolved) {
      this.urlError = this.i18n.t('whiteboard.embed.invalidUrl');
      this.cdr.markForCheck();
      return;
    }
    this.urlError = '';
    this.urlBarOpen = false;
    this.dataChange.emit({
      url: raw,
      title: resolved.badge,
      description: '',
      imageUrl: '',
      blockedReason: '',
    });
    this.lastProbedRaw = '';
    this.syncEmbedUrl(false);
  }

  reloadFrame(event: MouseEvent): void {
    event.stopPropagation();
    this.lastProbedRaw = '';
    this.syncEmbedUrl(true);
  }

  openInAppWindow(event: MouseEvent): void {
    event.stopPropagation();
    const raw = (this.data.url || '').trim();
    const resolved = resolveSmartEmbedUrl(raw);
    if (!resolved) return;
    void this.api.openWebWindow(resolved.openUrl, this.data.title || resolved.host).catch(() => {
      this.openExternal(event);
    });
  }

  openExternal(event: MouseEvent): void {
    event.stopPropagation();
    const raw = (this.data.url || '').trim();
    const resolved = resolveSmartEmbedUrl(raw);
    if (!resolved) return;
    void shell.open(resolved.openUrl).catch(() => window.open(resolved.openUrl, '_blank', 'noopener,noreferrer'));
  }
}
