import {Component, ElementRef, OnDestroy, ViewChild} from '@angular/core';
import {i18nT} from '../../../../share/i18n';

let nextDocMaskUid = 0;

/**
 * 应用内局部文档加载遮罩（仅覆盖宿主右侧主内容区域，不遮挡左侧导航栏与列表，彻底消除列表闪动）。
 * 视觉与动画和外部打开 MD 文档时的全局遮罩保持一致，常驻态 0% CPU（隐藏时停止全部动画，且仅动 transform/opacity）。
 */
@Component({
  selector: 'doc-loading-mask',
  template: `
    <div #maskEl class="dlm-overlay" aria-hidden="true">
      <div class="dlm-card">
        <div class="dlm-emblem">
          <svg class="dlm-svg" viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <defs>
              <radialGradient [attr.id]="idHalo" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#3B82F6" stop-opacity="0.28"/>
                <stop offset="65%" stop-color="#38BDF8" stop-opacity="0.06"/>
                <stop offset="100%" stop-color="#38BDF8" stop-opacity="0"/>
              </radialGradient>
              <linearGradient [attr.id]="idArc1" x1="40" y1="6" x2="8.05" y2="51.63" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#E0F2FE" stop-opacity="1"/>
                <stop offset="38%" stop-color="#60A5FA" stop-opacity="0.82"/>
                <stop offset="100%" stop-color="#3B82F6" stop-opacity="0"/>
              </linearGradient>
              <linearGradient [attr.id]="idArc2" x1="54.25" y1="64.68" x2="16.65" y2="56.35" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#A5F3FC" stop-opacity="0.82"/>
                <stop offset="48%" stop-color="#818CF8" stop-opacity="0.4"/>
                <stop offset="100%" stop-color="#6366F1" stop-opacity="0"/>
              </linearGradient>
              <linearGradient [attr.id]="idDocBg" x1="23" y1="18" x2="57" y2="62" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#273147"/>
                <stop offset="100%" stop-color="#1A2030"/>
              </linearGradient>
              <linearGradient [attr.id]="idDocStroke" x1="23" y1="18" x2="57" y2="62" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#93C5FD" stop-opacity="0.72"/>
                <stop offset="50%" stop-color="#60A5FA" stop-opacity="0.32"/>
                <stop offset="100%" stop-color="#94A3B8" stop-opacity="0.16"/>
              </linearGradient>
              <linearGradient [attr.id]="idBeam" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#38BDF8" stop-opacity="0"/>
                <stop offset="72%" stop-color="#60A5FA" stop-opacity="0.32"/>
                <stop offset="100%" stop-color="#E0F2FE" stop-opacity="0.95"/>
              </linearGradient>
              <clipPath [attr.id]="idClip">
                <path d="M24 22C24 19.79 25.79 18 28 18H45.5L56 28.5V58C56 60.21 54.21 62 52 62H28C25.79 62 24 60.21 24 58V22Z"/>
              </clipPath>
            </defs>

            <circle cx="40" cy="40" r="36" [attr.fill]="'url(#' + idHalo + ')'"/>
            <circle cx="40" cy="40" r="34" stroke="rgba(148, 163, 184, 0.14)" stroke-width="1"/>

            <g class="dlm-orbit-cw">
              <path
                d="M 8.05 51.63 A 34 34 0 0 1 40 6"
                [attr.stroke]="'url(#' + idArc1 + ')'"
                stroke-width="2"
                stroke-linecap="round"
              />
              <circle cx="40" cy="6" r="4.2" fill="#7DD3FC" opacity="0.28"/>
              <circle cx="40" cy="6" r="2.05" fill="#F0F9FF"/>
            </g>

            <g class="dlm-orbit-ccw">
              <path
                d="M 16.65 56.35 A 28.5 28.5 0 0 0 54.25 64.68"
                [attr.stroke]="'url(#' + idArc2 + ')'"
                stroke-width="1.3"
                stroke-linecap="round"
              />
              <circle cx="54.25" cy="64.68" r="1.35" fill="#BAE6FD" opacity="0.88"/>
            </g>

            <g class="dlm-spark-1">
              <path d="M64 17.2L64.7 19.3L66.8 20L64.7 20.7L64 22.8L63.3 20.7L61.2 20L63.3 19.3L64 17.2Z" fill="#BAE6FD"/>
            </g>
            <g class="dlm-spark-2">
              <circle cx="16" cy="58" r="1.6" fill="#7DD3FC"/>
            </g>

            <g class="dlm-doc-float">
              <path
                d="M24 22C24 19.79 25.79 18 28 18H45.5L56 28.5V58C56 60.21 54.21 62 52 62H28C25.79 62 24 60.21 24 58V22Z"
                [attr.fill]="'url(#' + idDocBg + ')'"
                [attr.stroke]="'url(#' + idDocStroke + ')'"
                stroke-width="1.35"
                stroke-linejoin="round"
              />
              <path
                d="M45.5 18V25.5C45.5 27.16 46.84 28.5 48.5 28.5H56"
                fill="rgba(147, 197, 253, 0.14)"
                stroke="rgba(147, 197, 253, 0.45)"
                stroke-width="1.15"
                stroke-linejoin="round"
              />

              <g [attr.clip-path]="'url(#' + idClip + ')'">
                <path
                  d="M29.2 33.2V26.4L32 29.8L34.8 26.4V33.2"
                  stroke="#93C5FD"
                  stroke-width="1.65"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
                <path
                  d="M39.5 26.5V32.8M37.5 30.8L39.5 33L41.5 30.8"
                  stroke="#7DD3FC"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />

                <rect class="dlm-line dlm-line-1" x="29" y="38.5" width="21" height="2.4" rx="1.2" fill="#93C5FD"/>
                <rect class="dlm-line dlm-line-2" x="29" y="44.2" width="16.5" height="2.4" rx="1.2" fill="#60A5FA"/>
                <rect class="dlm-line dlm-line-3" x="29" y="49.9" width="19" height="2.4" rx="1.2" fill="#7DD3FC"/>

                <g class="dlm-scan-beam">
                  <rect x="24" y="20" width="32" height="12" [attr.fill]="'url(#' + idBeam + ')'"/>
                  <rect x="24" y="31.2" width="32" height="1.2" fill="#E0F2FE"/>
                </g>
              </g>
            </g>
          </svg>
        </div>

        <div class="dlm-copy">
          <div #labelEl class="dlm-label">{{ 'note.mask.opening' | t }}</div>
          <div #subEl class="dlm-sub">{{ 'note.mask.parsingLarge' | t }}</div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: contents;
    }

    .dlm-overlay {
      position: absolute;
      inset: 0;
      z-index: 80;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(var(--rc-layer-rgb, 24, 27, 35), 0.84);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity 180ms cubic-bezier(.22, 1, .36, 1), visibility 0s linear 180ms;
      user-select: none;
      -webkit-user-select: none;
    }

    .dlm-overlay.is-visible {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      backdrop-filter: blur(16px) saturate(135%);
      -webkit-backdrop-filter: blur(16px) saturate(135%);
      transition: opacity 85ms ease-out, visibility 0s linear 0s;
    }

    .dlm-card {
      min-width: 240px;
      max-width: min(420px, calc(100% - 48px));
      padding: 22px 30px 20px;
      border-radius: 18px;
      background: linear-gradient(180deg, rgba(var(--rc-layer-rgb, 30, 35, 48), 0.92) 0%, rgba(var(--rc-layer-rgb, 22, 26, 36), 0.94) 100%);
      border: 1px solid rgba(147, 197, 253, 0.16);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.1),
        0 20px 52px rgba(var(--rc-shadow-rgb), calc(0.48 * var(--rc-shadow-strength))),
        0 0 0 0.5px rgba(var(--rc-shadow-rgb), calc(0.36 * var(--rc-shadow-strength)));
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 13px;
      transform: scale(0.96);
      transition: transform 160ms cubic-bezier(.22, 1, .36, 1);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
    }

    .dlm-overlay.is-visible .dlm-card {
      transform: scale(1);
    }

    .dlm-emblem {
      width: 74px;
      height: 74px;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
    }

    .dlm-svg {
      width: 74px;
      height: 74px;
      display: block;
      overflow: visible;
    }

    .dlm-orbit-cw {
      transform-origin: 40px 40px;
      animation: dlmOrbitCW 2.4s linear infinite;
    }

    .dlm-orbit-ccw {
      transform-origin: 40px 40px;
      animation: dlmOrbitCCW 3.8s linear infinite;
    }

    .dlm-doc-float {
      transform-origin: 40px 40px;
      animation: dlmDocFloat 2.2s ease-in-out infinite;
    }

    .dlm-scan-beam {
      animation: dlmScanSweep 1.55s cubic-bezier(.4, 0, .2, 1) infinite;
    }

    .dlm-line {
      transform-origin: 29px 0;
    }

    .dlm-line-1 {
      animation: dlmLinePulse 1.55s ease-in-out 0s infinite;
    }

    .dlm-line-2 {
      animation: dlmLinePulse 1.55s ease-in-out 0.22s infinite;
    }

    .dlm-line-3 {
      animation: dlmLinePulse 1.55s ease-in-out 0.44s infinite;
    }

    .dlm-spark-1 {
      transform-origin: 64px 20px;
      animation: dlmSpark 1.8s ease-in-out 0s infinite;
    }

    .dlm-spark-2 {
      transform-origin: 16px 58px;
      animation: dlmSpark 1.8s ease-in-out 0.9s infinite;
    }

    .dlm-overlay.is-visible .dlm-orbit-cw,
    .dlm-overlay.is-visible .dlm-orbit-ccw,
    .dlm-overlay.is-visible .dlm-doc-float {
      will-change: transform;
    }

    .dlm-overlay.is-visible .dlm-scan-beam,
    .dlm-overlay.is-visible .dlm-line,
    .dlm-overlay.is-visible .dlm-spark-1,
    .dlm-overlay.is-visible .dlm-spark-2 {
      will-change: transform, opacity;
    }

    .dlm-overlay:not(.is-visible) .dlm-orbit-cw,
    .dlm-overlay:not(.is-visible) .dlm-orbit-ccw,
    .dlm-overlay:not(.is-visible) .dlm-doc-float,
    .dlm-overlay:not(.is-visible) .dlm-scan-beam,
    .dlm-overlay:not(.is-visible) .dlm-line,
    .dlm-overlay:not(.is-visible) .dlm-spark-1,
    .dlm-overlay:not(.is-visible) .dlm-spark-2 {
      animation: none;
    }

    .dlm-copy {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      max-width: 100%;
    }

    .dlm-label {
      font-size: 13.5px;
      font-weight: 550;
      color: var(--rc-ink, #E8F0FC);
      letter-spacing: 0.01em;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .dlm-sub {
      font-size: 11.5px;
      color: var(--rc-muted, #8292AA);
      letter-spacing: 0.02em;
    }

    @keyframes dlmOrbitCW {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    @keyframes dlmOrbitCCW {
      from { transform: rotate(360deg); }
      to { transform: rotate(0deg); }
    }

    @keyframes dlmDocFloat {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-2px); }
    }

    @keyframes dlmScanSweep {
      0% { transform: translateY(-10px); opacity: 0; }
      15% { opacity: 1; }
      82% { opacity: 0.95; }
      100% { transform: translateY(34px); opacity: 0; }
    }

    @keyframes dlmLinePulse {
      0%, 100% { opacity: 0.38; transform: scaleX(0.86); }
      45% { opacity: 1; transform: scaleX(1); }
    }

    @keyframes dlmSpark {
      0%, 100% { opacity: 0.25; transform: scale(0.75); }
      50% { opacity: 1; transform: scale(1.18); }
    }
  `],
})
export class DocLoadingMaskComponent implements OnDestroy {
  @ViewChild('maskEl', {static: true}) maskEl?: ElementRef<HTMLDivElement>;
  @ViewChild('labelEl', {static: true}) labelEl?: ElementRef<HTMLDivElement>;
  @ViewChild('subEl', {static: true}) subEl?: ElementRef<HTMLDivElement>;

  private readonly uid = ++nextDocMaskUid;
  public readonly idHalo = `dlmHalo-${this.uid}`;
  public readonly idArc1 = `dlmArc1-${this.uid}`;
  public readonly idArc2 = `dlmArc2-${this.uid}`;
  public readonly idDocBg = `dlmDocBg-${this.uid}`;
  public readonly idDocStroke = `dlmDocStroke-${this.uid}`;
  public readonly idBeam = `dlmBeam-${this.uid}`;
  public readonly idClip = `dlmClip-${this.uid}`;

  private shownAt = 0;
  private hideTimer: any = null;
  private watchdogTimer: any = null;

  public show(title?: string, subtitle?: string): void {
    const el = this.maskEl?.nativeElement;
    if (!el) return;
    clearTimeout(this.hideTimer);
    clearTimeout(this.watchdogTimer);
    if (this.labelEl?.nativeElement) {
      this.labelEl.nativeElement.textContent = title
        ? i18nT('note.mask.openingTitle', {title})
        : i18nT('note.mask.opening');
    }
    if (this.subEl?.nativeElement) {
      this.subEl.nativeElement.textContent = subtitle || i18nT('note.mask.parsingLarge');
    }
    if (!el.classList.contains('is-visible')) {
      this.shownAt = performance.now();
      el.classList.add('is-visible');
    }
    this.watchdogTimer = setTimeout(() => {
      el.classList.remove('is-visible');
    }, 6000);
  }

  public hide(minHoldMs = 150): void {
    const el = this.maskEl?.nativeElement;
    if (!el) return;
    clearTimeout(this.hideTimer);
    clearTimeout(this.watchdogTimer);
    if (!el.classList.contains('is-visible')) return;
    const elapsed = performance.now() - this.shownAt;
    const remain = Math.max(0, minHoldMs - elapsed);
    if (remain === 0) {
      el.classList.remove('is-visible');
    } else {
      this.hideTimer = setTimeout(() => {
        el.classList.remove('is-visible');
      }, remain);
    }
  }

  public get isVisible(): boolean {
    return !!this.maskEl?.nativeElement?.classList.contains('is-visible');
  }

  ngOnDestroy(): void {
    clearTimeout(this.hideTimer);
    clearTimeout(this.watchdogTimer);
  }
}
