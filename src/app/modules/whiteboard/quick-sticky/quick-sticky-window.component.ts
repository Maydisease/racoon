import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import {CommonModule} from '@angular/common';
import {ActivatedRoute} from '@angular/router';
import {appWindow} from '@tauri-apps/api/window';
import {listen, UnlistenFn} from '@tauri-apps/api/event';
import {WhiteboardApi} from '../whiteboard.api';
import {WhiteboardAssetService} from '../whiteboard-asset.service';
import {I18nService, TPipe} from '../../../share/i18n';
import {
  VoiceLiveUpdate,
  VoiceService,
  formatVoiceDuration,
  mergeVoiceText,
} from '../voice.service';
import {
  QuickStickyNodeSummary,
  STICKY_PALETTES,
  StickyAttachment,
  StickyColorKey,
  StickyVoiceClip,
} from '../whiteboard.types';

type QuickStickyThemeId =
  | 'warmSand'
  | 'rosePink'
  | 'mintGreen'
  | 'mistBlue'
  | 'lavender'
  | 'graphite';

interface QuickStickyThemeColors {
  paper: string;
  paperEnd: string;
  toolbar: string;
  ruledLine: string;
  icon: string;
  placeholder: string;
  secondaryText: string;
  selectedBackground: string;
  fold: string;
  foldHighlight: string;
  accent: string;
  text: string;
  border: string;
  swatch: string;
  toolbarDivider: string;
  voiceButtonBorder: string;
  voiceButtonBackground: string;
  selectionRing: string;
  cursor: string;
  shadow: string;
  foldShadow: string;
}

interface QuickStickyThemeDefinition {
  nameKey: string;
  appearance: 'light' | 'dark';
  colors: QuickStickyThemeColors;
}

interface QuickStickyThemeSpec {
  schemaVersion: number;
  colorFormat: string;
  defaultTheme: QuickStickyThemeId;
  themeOrder: QuickStickyThemeId[];
  themes: Record<QuickStickyThemeId, QuickStickyThemeDefinition>;
}

interface PaperPalette extends QuickStickyThemeDefinition {
  key: StickyColorKey;
  themeId: QuickStickyThemeId;
}

const QUICK_STICKY_THEME_SPEC: QuickStickyThemeSpec = {
  schemaVersion: 1,
  colorFormat: '#RRGGBB or #RRGGBBAA',
  defaultTheme: 'warmSand',
  themeOrder: [
    'warmSand',
    'rosePink',
    'mintGreen',
    'mistBlue',
    'lavender',
    'graphite',
  ],
  themes: {
    warmSand: {
      nameKey: 'whiteboard.palette.qs.warmSand',
      appearance: 'light',
      colors: {
        paper: '#FCF1E6',
        paperEnd: '#FBEFE5',
        toolbar: '#FAEBDF',
        ruledLine: '#E4CFBE',
        icon: '#92765F',
        placeholder: '#A59588',
        secondaryText: '#90735C',
        selectedBackground: '#F4DDC9',
        fold: '#F1D1A8',
        foldHighlight: '#FDF2E2',
        accent: '#B97B36',
        text: '#554438',
        border: '#E6D4C3',
        swatch: '#E4A536',
        toolbarDivider: '#E4CFBE',
        voiceButtonBorder: '#E6D4C3',
        voiceButtonBackground: '#00000000',
        selectionRing: '#B97B36',
        cursor: '#B97B36',
        shadow: '#00000026',
        foldShadow: '#00000014',
      },
    },
    rosePink: {
      nameKey: 'whiteboard.palette.qs.rosePink',
      appearance: 'light',
      colors: {
        paper: '#FEF1F1',
        paperEnd: '#FDEEEF',
        toolbar: '#FBE3E5',
        ruledLine: '#E4C2C5',
        icon: '#925754',
        placeholder: '#C39496',
        secondaryText: '#925754',
        selectedBackground: '#F9CCD7',
        fold: '#F4BFCC',
        foldHighlight: '#FEDAE2',
        accent: '#CE567D',
        text: '#603B3E',
        border: '#F0CDD1',
        swatch: '#EB84A1',
        toolbarDivider: '#E4C2C5',
        voiceButtonBorder: '#F0CDD1',
        voiceButtonBackground: '#00000000',
        selectionRing: '#CE567D',
        cursor: '#CE567D',
        shadow: '#00000026',
        foldShadow: '#00000014',
      },
    },
    mintGreen: {
      nameKey: 'whiteboard.palette.qs.mintGreen',
      appearance: 'light',
      colors: {
        paper: '#EEFAEF',
        paperEnd: '#EDF9EE',
        toolbar: '#E1F2E5',
        ruledLine: '#C0D9C9',
        icon: '#526D5D',
        placeholder: '#97AF9F',
        secondaryText: '#637B6C',
        selectedBackground: '#CAE6D1',
        fold: '#BCE7C3',
        foldHighlight: '#E2F9E4',
        accent: '#4C9D70',
        text: '#304D3D',
        border: '#CCE2D2',
        swatch: '#64C798',
        toolbarDivider: '#C0D9C9',
        voiceButtonBorder: '#CCE2D2',
        voiceButtonBackground: '#00000000',
        selectionRing: '#4C9D70',
        cursor: '#4C9D70',
        shadow: '#00000026',
        foldShadow: '#00000014',
      },
    },
    mistBlue: {
      nameKey: 'whiteboard.palette.qs.mistBlue',
      appearance: 'light',
      colors: {
        paper: '#E7F1FE',
        paperEnd: '#DEEBFD',
        toolbar: '#C7DCF6',
        ruledLine: '#BACDE7',
        icon: '#435F80',
        placeholder: '#8499B4',
        secondaryText: '#637A9A',
        selectedBackground: '#C2D8F2',
        fold: '#A0CCFB',
        foldHighlight: '#E4F2FE',
        accent: '#3694D9',
        text: '#344B67',
        border: '#C2D5EC',
        swatch: '#6CB6EF',
        toolbarDivider: '#BACDE7',
        voiceButtonBorder: '#C2D5EC',
        voiceButtonBackground: '#00000000',
        selectionRing: '#3694D9',
        cursor: '#3694D9',
        shadow: '#00000026',
        foldShadow: '#00000014',
      },
    },
    lavender: {
      nameKey: 'whiteboard.palette.qs.lavender',
      appearance: 'light',
      colors: {
        paper: '#F1ECFE',
        paperEnd: '#EEE9FD',
        toolbar: '#E8E2FD',
        ruledLine: '#D2C5EF',
        icon: '#695A8D',
        placeholder: '#AB9DCF',
        secondaryText: '#7A6E9B',
        selectedBackground: '#DDD1FD',
        fold: '#D3BCFC',
        foldHighlight: '#E0CFFC',
        accent: '#9865E9',
        text: '#4A3E68',
        border: '#DCD2F4',
        swatch: '#AC87EA',
        toolbarDivider: '#D2C5EF',
        voiceButtonBorder: '#DCD2F4',
        voiceButtonBackground: '#00000000',
        selectionRing: '#9865E9',
        cursor: '#9865E9',
        shadow: '#00000026',
        foldShadow: '#00000014',
      },
    },
    graphite: {
      nameKey: 'whiteboard.palette.qs.graphite',
      appearance: 'dark',
      colors: {
        paper: '#2A2B32',
        paperEnd: '#282930',
        toolbar: '#383940',
        ruledLine: '#5C5C62',
        icon: '#C2BFBE',
        placeholder: '#9A9595',
        secondaryText: '#BEB8B7',
        selectedBackground: '#47474C',
        fold: '#5B534F',
        foldHighlight: '#908580',
        accent: '#E7C87A',
        text: '#E7E5E7',
        border: '#55565D',
        swatch: '#A9ABB4',
        toolbarDivider: '#5C5C62',
        voiceButtonBorder: '#55565D',
        voiceButtonBackground: '#00000000',
        selectionRing: '#E7C87A',
        cursor: '#E7C87A',
        shadow: '#00000066',
        foldShadow: '#00000033',
      },
    },
  },
};

const THEME_ID_TO_KEY: Record<QuickStickyThemeId, StickyColorKey> = {
  warmSand: 'amber',
  rosePink: 'rose',
  mintGreen: 'mint',
  mistBlue: 'sky',
  lavender: 'violet',
  graphite: 'slate',
};

const PAPER_PALETTES: Record<StickyColorKey, PaperPalette> = {
  amber: {key: 'amber', themeId: 'warmSand', ...QUICK_STICKY_THEME_SPEC.themes.warmSand},
  rose: {key: 'rose', themeId: 'rosePink', ...QUICK_STICKY_THEME_SPEC.themes.rosePink},
  mint: {key: 'mint', themeId: 'mintGreen', ...QUICK_STICKY_THEME_SPEC.themes.mintGreen},
  sky: {key: 'sky', themeId: 'mistBlue', ...QUICK_STICKY_THEME_SPEC.themes.mistBlue},
  violet: {key: 'violet', themeId: 'lavender', ...QUICK_STICKY_THEME_SPEC.themes.lavender},
  slate: {key: 'slate', themeId: 'graphite', ...QUICK_STICKY_THEME_SPEC.themes.graphite},
};

const PAPER_PALETTE_LIST: PaperPalette[] = QUICK_STICKY_THEME_SPEC.themeOrder.map(
  (themeId) => PAPER_PALETTES[THEME_ID_TO_KEY[themeId]],
);

function normalizeStickyColorKey(raw?: string | null): StickyColorKey {
  if (!raw) return THEME_ID_TO_KEY[QUICK_STICKY_THEME_SPEC.defaultTheme];
  if (STICKY_PALETTES[raw as StickyColorKey]) {
    return raw as StickyColorKey;
  }
  if (THEME_ID_TO_KEY[raw as QuickStickyThemeId]) {
    return THEME_ID_TO_KEY[raw as QuickStickyThemeId];
  }
  return THEME_ID_TO_KEY[QUICK_STICKY_THEME_SPEC.defaultTheme];
}

function splitHexAlpha(hex: string): {rgb: string; alpha: number} {
  const clean = hex.trim();
  if (/^#[0-9a-fA-F]{8}$/.test(clean)) {
    const alphaInt = parseInt(clean.slice(7, 9), 16);
    return {
      rgb: clean.slice(0, 7),
      alpha: Math.round((alphaInt / 255) * 1000) / 1000,
    };
  }
  return {rgb: clean, alpha: 1};
}

@Component({
  selector: 'wb-quick-sticky-window',
  standalone: true,
  imports: [CommonModule, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="qs-stage"
      [class.is-active]="menuOpen || voiceRecording || isDragOver"
      [class.is-previewing]="isPreviewing"
      [class.is-dark]="paper.appearance === 'dark'"
      [style.color-scheme]="paper.appearance"
      [style.--qs-paper]="paper.colors.paper"
      [style.--qs-paper-end]="paper.colors.paperEnd"
      [style.--qs-toolbar]="paper.colors.toolbar"
      [style.--qs-toolbar-divider]="paper.colors.toolbarDivider"
      [style.--qs-ruled-line]="paper.colors.ruledLine"
      [style.--qs-icon]="paper.colors.icon"
      [style.--qs-placeholder]="paper.colors.placeholder"
      [style.--qs-secondary-text]="paper.colors.secondaryText"
      [style.--qs-selected-bg]="paper.colors.selectedBackground"
      [style.--qs-fold]="paper.colors.fold"
      [style.--qs-fold-highlight]="paper.colors.foldHighlight"
      [style.--qs-accent]="paper.colors.accent"
      [style.--qs-text]="paper.colors.text"
      [style.--qs-border]="paper.colors.border"
      [style.--qs-swatch]="paper.colors.swatch"
      [style.--qs-voice-btn-border]="paper.colors.voiceButtonBorder"
      [style.--qs-voice-btn-bg]="paper.colors.voiceButtonBackground"
      [style.--qs-selection-ring]="paper.colors.selectionRing"
      [style.--qs-cursor]="paper.colors.cursor"
      [style.--qs-shadow]="paper.colors.shadow"
      [style.--qs-fold-shadow]="paper.colors.foldShadow"
      [style.--qs-lh.px]="displayedLineHeight"
      (pointerdown)="onFramePointerDown($event)"
      (dragenter)="onDragOver($event)"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave($event)"
      (drop)="onDrop($event)"
    >
      <!-- True Cut-Out Origami Paper Sheet -->
      <div
        class="qs-paper"
        [class.is-drag-over]="isDragOver"
      >
        <!-- Solid Adhesive Top Strip (Drag Handle) -->
        <header
          class="qs-bar"
          (mousedown)="onDragBarMouseDown($event)"
        >
          <div
            class="qs-palette"
            (mousedown)="$event.stopPropagation()"
            (pointerdown)="$event.stopPropagation()"
          >
            @for (p of palettes; track p.key) {
              <button
                type="button"
                class="qs-dot"
                [class.active]="displayedColor === p.key"
                [style.background]="p.colors.swatch"
                [attr.title]="p.nameKey | t"
                (click)="setColor(p.key)"
              ></button>
            }
          </div>

          <span class="qs-status" [class.is-saving]="saveState === 'saving'">
            @if (isPreviewing) {
              {{ 'whiteboard.qs.previewing' | t }}
            } @else if (saveState === 'saving') {
              {{ 'common.saving' | t }}
            } @else if (hasSavedOnce) {
              {{ 'common.saved' | t }}
            }
          </span>

          <div
            class="qs-actions"
            (mousedown)="$event.stopPropagation()"
            (pointerdown)="$event.stopPropagation()"
          >
            <button
              type="button"
              class="qs-btn"
              [attr.title]="'whiteboard.qs.openMainAppTip' | t"
              (click)="openMainApp()"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9.5 2.8h3.7v3.7"/>
                <path d="M7.2 8.8 13.2 2.8"/>
                <path d="M12.6 9.2v2.4a1.6 1.6 0 0 1-1.6 1.6H4.4a1.6 1.6 0 0 1-1.6-1.6V5a1.6 1.6 0 0 1 1.6-1.6h2.4"/>
              </svg>
            </button>

            <button
              type="button"
              class="qs-btn"
              [class.active]="alwaysOnTop"
              [attr.title]="(alwaysOnTop ? 'whiteboard.qs.unpinTip' : 'whiteboard.qs.pinTip') | t"
              (click)="togglePin()"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9.8 2.8 13.2 6.2 10.6 8.8l-.6 2.8-5.6-5.6 2.8-.6 2.6-2.6Z"/>
                <path d="M5.6 10.4 2.8 13.2"/>
              </svg>
            </button>

            <button
              type="button"
              class="qs-btn"
              [attr.title]="'whiteboard.qs.spawnAnotherTip' | t"
              (click)="spawnAnother()"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <path d="M8 3.2v9.6M3.2 8h9.6"/>
              </svg>
            </button>

            @if (hasSavedOnce && !isPreviewing) {
              <button
                type="button"
                class="qs-btn danger"
                [attr.title]="'whiteboard.qs.deleteTip' | t"
                (click)="deleteAndClose()"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3.2 4.5h9.6M6.2 4.5V3.3a.8.8 0 0 1 .8-.8h2a.8.8 0 0 1 .8.8v1.2"/>
                  <path d="M4.6 4.5l.6 8a1 1 0 0 0 1 .9h3.6a1 1 0 0 0 1-.9l.6-8"/>
                </svg>
              </button>
            }

            <button
              type="button"
              class="qs-btn"
              [attr.title]="'whiteboard.qs.closeTip' | t"
              (click)="closeWindow()"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <path d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8"/>
              </svg>
            </button>
          </div>
        </header>

        <!-- Clean Paper Writing Surface -->
        <div class="qs-body">
          <textarea
            #editorRef
            class="qs-editor"
            [value]="displayedText"
            [readOnly]="isPreviewing"
            [style.font-size.px]="displayedFontSize"
            [style.line-height.px]="displayedLineHeight"
            [placeholder]="'whiteboard.qs.placeholder' | t"
            (input)="onInput($event)"
            (blur)="onEditorBlur()"
          ></textarea>

          @if (voiceError && !voiceRecording) {
            <div
              class="qs-voice-err"
              (pointerdown)="$event.stopPropagation()"
              (mousedown)="$event.stopPropagation()"
            >
              <span class="qs-vl-err">{{ voiceError }}</span>
              <button type="button" class="qs-vl-close" (click)="voiceError = ''">×</button>
            </div>
          }

          @if (displayedAttachments.length > 0 || uploadingCount > 0) {
            <div
              class="qs-attach-strip"
              (pointerdown)="$event.stopPropagation()"
              (mousedown)="$event.stopPropagation()"
            >
              @for (att of displayedAttachments; track att.assetId + '-' + $index) {
                <div class="qs-thumb" [attr.title]="att.name || ('whiteboard.imageAttachment' | t)">
                  @if (thumbUrls.get(att.assetId)) {
                    <img
                      class="qs-thumb-img"
                      [src]="thumbUrls.get(att.assetId)"
                      [alt]="att.name || ('whiteboard.imageAttachment' | t)"
                      decoding="async"
                      draggable="false"
                    />
                  } @else {
                    <div class="qs-thumb-loading"></div>
                  }

                  @if (!isPreviewing) {
                    <button
                      type="button"
                      class="qs-thumb-zoom"
                      [attr.title]="'whiteboard.qs.zoomAttachmentTip' | t"
                      (click)="openAttachmentLightbox(att, $event)"
                    >
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
                        <circle cx="7" cy="7" r="4.1"/>
                        <path d="m10.2 10.2 2.9 2.9"/>
                        <path d="M5.4 7h3.2M7 5.4v3.2" stroke-width="1.4"/>
                      </svg>
                    </button>

                    <button
                      type="button"
                      class="qs-thumb-del"
                      [attr.title]="'whiteboard.qs.removeAttachmentTip' | t"
                      (click)="removeAttachment($index, $event)"
                    >
                      <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
                        <path d="M3 3 9 9M9 3 3 9"/>
                      </svg>
                    </button>
                  }
                </div>
              }

              @if (uploadingCount > 0 && !isPreviewing) {
                <div class="qs-thumb qs-thumb-uploading" [attr.title]="'whiteboard.qs.uploadingImageTip' | t">
                  <span class="qs-thumb-spinner"></span>
                </div>
              }
            </div>
          }

          @if (isPreviewing) {
            <div class="qs-preview-veil" aria-hidden="true">
              <span class="qs-preview-pill">{{ 'whiteboard.qs.previewVeil' | t }}</span>
            </div>
          }
        </div>

        <!-- Minimal Transparent Paper Footer (clears the 28px origami fold on the right) -->
        <footer class="qs-footer">
          <button
            type="button"
            class="qs-switcher-btn"
            [class.open]="menuOpen"
            [attr.title]="'whiteboard.qs.switcherTip' | t"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (click)="toggleStickyMenu($event)"
          >
            <span class="qs-switcher-label">{{ 'whiteboard.qs.switcherLabel' | t }}</span>
            <span class="qs-switcher-count">{{ stickyList.length }}</span>
            <svg class="qs-switcher-caret" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 7.5 6 4.5 9 7.5"/>
            </svg>
          </button>

          <div
            class="qs-footer-right"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
          >
            @if (voiceRecording) {
              <div class="qs-wave is-live" aria-hidden="true" [attr.title]="voiceEngineKey | t">
                @for (b of voiceMeterBars; track $index) {
                  <span class="qs-wave-bar" [style.height.%]="b"></span>
                }
              </div>
            } @else if (recentVoiceClips.length > 0) {
              <div class="qs-clip-dots">
                @for (clip of recentVoiceClips; track clip.assetId + '-' + $index) {
                  <button
                    type="button"
                    class="qs-clip-dot"
                    [class.playing]="clipPlaying && clipPlayingAssetId === clip.assetId"
                    [attr.title]="
                      ((clipPlaying && clipPlayingAssetId === clip.assetId
                        ? 'whiteboard.qs.voicePauseTip'
                        : 'whiteboard.qs.voicePlayTip') | t:{dur: formatDur(clip.durationMs)}) +
                      (isPreviewing ? '' : ('whiteboard.qs.voiceRightClickDel' | t))
                    "
                    (click)="toggleClipPlay(clip, $event)"
                    (contextmenu)="removeClipByAsset(clip.assetId, $event)"
                  ></button>
                }
              </div>
            }

            <button
              type="button"
              class="qs-voice-btn"
              [class.recording]="voiceRecording"
              [disabled]="voiceStarting || isPreviewing"
              [attr.title]="(voiceRecording ? 'whiteboard.qs.voiceStopTip' : 'whiteboard.qs.voiceStartTip') | t"
              (click)="toggleVoiceRecording()"
            >
              @if (voiceRecording) {
                <span class="qs-rec-dot"></span>
                <span>{{ formatDur(voiceElapsedMs) }}</span>
              } @else {
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="5.6" y="2.2" width="4.8" height="7.4" rx="2.4"/>
                  <path d="M3.4 7.8a4.6 4.6 0 0 0 9.2 0M8 12.4v2M6 14.4h4"/>
                </svg>
                <span>{{ 'whiteboard.qs.voiceBtn' | t }}</span>
              }
            </button>
          </div>
        </footer>
      </div>

      <!-- Real 3D Origami Dog-Ear Folded Corner -->
      <div class="qs-origami" aria-hidden="true">
        <svg viewBox="0 0 32 32" class="qs-origami-svg">
          <defs>
            <linearGradient [attr.id]="foldGradId" x1="0%" y1="0%" x2="50%" y2="50%">
              <stop offset="0%" [attr.stop-color]="paper.colors.foldHighlight" />
              <stop offset="32%" [attr.stop-color]="paper.colors.foldHighlight" />
              <stop offset="100%" [attr.stop-color]="paper.colors.fold" />
            </linearGradient>
            <clipPath [attr.id]="foldClipId">
              <path d="M-4,-4 L32,-4 L32,4 L4,32 L-4,32 Z" />
            </clipPath>
            <filter [attr.id]="foldShadowId" x="-45%" y="-45%" width="190%" height="190%">
              <feGaussianBlur in="SourceAlpha" stdDeviation="1.45" result="blur" />
              <feOffset in="blur" dx="-1.4" dy="-1.4" result="offsetBlur" />
              <feFlood
                [attr.flood-color]="foldShadowParts.rgb"
                [attr.flood-opacity]="foldShadowParts.alpha"
                result="shadowColor"
              />
              <feComposite in="shadowColor" in2="offsetBlur" operator="in" result="coloredShadow" />
              <feMerge>
                <feMergeNode in="coloredShadow" />
              </feMerge>
            </filter>
          </defs>
          <!-- Inward shadow cast strictly onto the paper sheet beneath the curled corner -->
          <g [attr.clip-path]="'url(#' + foldClipId + ')'">
            <path
              d="M4,32 L32,4 L6,4 Q4,4 4,6 Z"
              fill="#000000"
              [attr.filter]="'url(#' + foldShadowId + ')'"
            />
          </g>
          <!-- Folded paper underside triangle -->
          <path
            d="M4,32 L32,4 L6,4 Q4,4 4,6 Z"
            [attr.fill]="'url(#' + foldGradId + ')'"
          />
          <!-- Crisp light catch along the top & left edges of the peeled flap -->
          <path
            d="M4.45,31.3 L4.45,6.1 Q4.45,4.45 6.1,4.45 L31.3,4.45"
            fill="none"
            [attr.stroke]="paper.colors.foldHighlight"
            stroke-width="0.85"
            stroke-linecap="round"
          />
          <!-- Delicate crease line along the diagonal fold -->
          <path
            d="M4.1,31.9 L31.9,4.1"
            fill="none"
            [attr.stroke]="paper.colors.border"
            stroke-width="0.9"
            stroke-linecap="round"
          />
        </svg>
      </div>

      <!-- Unclipped Floating Sticky List Popover -->
      @if (menuOpen) {
        <div
          class="qs-menu"
          role="listbox"
          [attr.aria-label]="'whiteboard.qs.listAria' | t"
          (pointerdown)="$event.stopPropagation()"
          (mousedown)="$event.stopPropagation()"
        >
          <div class="qs-menu-head">
            <span>{{ 'whiteboard.qs.listHint' | t }}</span>
          </div>
          <div class="qs-menu-list" (mouseleave)="clearPreview()">
            @for (item of stickyList; track item.id) {
              <button
                type="button"
                class="qs-menu-item"
                [class.is-current]="item.id === nodeId"
                [class.is-preview]="previewNode?.id === item.id"
                (mouseenter)="onMenuItemHover(item)"
                (click)="selectStickyFromMenu(item)"
              >
                <span
                  class="qs-menu-dot"
                  [style.background]="getSwatch(item.color)"
                ></span>
                <span class="qs-menu-title">{{ item.title }}</span>
                @if (item.attachments && item.attachments.length > 0) {
                  <span class="qs-menu-img-badge" [attr.title]="'whiteboard.qs.attachmentCountTip' | t:{count: item.attachments.length}">
                    <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round">
                      <rect x="2" y="2.6" width="10" height="8.8" rx="1.6"/>
                      <circle cx="5.2" cy="5.7" r="1"/>
                      <path d="M2.6 10.2 5.6 7.4l2.1 2 1.8-1.6 2 2.4"/>
                    </svg>
                    <span>{{ item.attachments.length }}</span>
                  </span>
                }
                @if (item.id === nodeId) {
                  <span class="qs-menu-tag">{{ 'whiteboard.qs.currentTag' | t }}</span>
                }
              </button>
            } @empty {
              <div class="qs-menu-empty">{{ 'whiteboard.qs.listEmpty' | t }}</div>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100vw;
      height: 100vh;
      box-sizing: border-box;
      padding: 7px 11px 15px 11px;
      margin: 0;
      overflow: hidden;
      background: transparent;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", sans-serif;
    }

    .qs-stage {
      position: relative;
      width: 100%;
      height: 100%;
      /* Soft contact & lift shadow strictly within :host padding so zero edge clipping occurs */
      filter: drop-shadow(0 3px 4.5px var(--qs-shadow));
    }

    .qs-stage:hover .qs-bar,
    .qs-stage.is-active .qs-bar {
      .qs-palette,
      .qs-actions,
      .qs-status {
        opacity: 1;
      }
    }

    .qs-stage:hover .qs-switcher-btn,
    .qs-stage.is-active .qs-switcher-btn,
    .qs-stage:hover .qs-voice-btn,
    .qs-stage.is-active .qs-voice-btn {
      opacity: 1;
    }

    .qs-paper {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      border-radius: 4px 4px 0 4px;
      border: 1px solid var(--qs-border);
      background: linear-gradient(180deg, var(--qs-paper) 0%, var(--qs-paper-end) 100%);
      color: var(--qs-text);
      overflow: hidden;
      box-sizing: border-box;
      /* Cut out bottom-right 28x28 corner so real macOS desktop shows behind the origami fold */
      clip-path: polygon(
        0 0,
        100% 0,
        100% calc(100% - 28px),
        calc(100% - 28px) 100%,
        0 100%
      );
      transition: background 0.18s ease, border-color 0.18s ease, color 0.16s ease;

      &.is-drag-over {
        box-shadow: inset 0 0 0 2px var(--qs-accent);
      }
    }

    /* Top Toolbar Strip (Drag Area) */
    .qs-bar {
      position: relative;
      z-index: 2;
      height: 31px;
      padding: 0 8px 0 12px;
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
      background: var(--qs-toolbar);
      border-bottom: 1px solid var(--qs-toolbar-divider);
      box-sizing: border-box;
      cursor: grab;
      transition: background 0.18s ease, border-color 0.18s ease;

      &:active {
        cursor: grabbing;
      }
    }

    .qs-palette {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
      opacity: 0.92;
      transition: opacity 0.16s ease;
    }

    .qs-dot {
      width: 10px;
      height: 10px;
      padding: 0;
      border-radius: 50%;
      border: none;
      box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.12);
      cursor: pointer;
      transition: transform 0.14s ease, box-shadow 0.14s ease;

      &:hover {
        transform: scale(1.18);
      }

      &.active {
        transform: scale(1.06);
        box-shadow:
          0 0 0 1.5px var(--qs-toolbar),
          0 0 0 3px var(--qs-selection-ring);
      }
    }

    .qs-status {
      flex: 1;
      min-width: 0;
      text-align: center;
      font-size: 10.5px;
      font-weight: 500;
      letter-spacing: 0.02em;
      color: var(--qs-secondary-text);
      opacity: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      pointer-events: none;
      transition: opacity 0.18s ease, color 0.16s ease;

      &.is-saving {
        opacity: 0.9;
      }
    }

    .qs-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
      opacity: 0.86;
      transition: opacity 0.16s ease;
    }

    .qs-btn {
      width: 22px;
      height: 22px;
      padding: 0;
      border: none;
      border-radius: 5px;
      background: transparent;
      color: var(--qs-icon);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease;

      svg {
        width: 12.5px;
        height: 12.5px;
      }

      &:hover {
        background: color-mix(in srgb, var(--qs-selected-bg) 74%, transparent);
        color: var(--qs-text);
      }

      &.active {
        background: var(--qs-selected-bg);
        color: var(--qs-icon);

        &:hover {
          color: var(--qs-text);
        }
      }

      &.danger:hover {
        background: rgba(206, 86, 125, 0.16);
        color: #CE4A5B;
      }
    }

    /* Writing Area */
    .qs-body {
      position: relative;
      z-index: 2;
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
    }

    .qs-editor {
      flex: 1;
      width: 100%;
      height: 100%;
      min-height: 0;
      margin: 0;
      padding: 8px 18px 8px;
      border: none;
      outline: none;
      resize: none;
      box-sizing: border-box;
      background-color: transparent;
      /* Crisp ruled sticky-note horizontal lines locked to line-height & scrolling with text */
      background-image: repeating-linear-gradient(
        to bottom,
        transparent 0px,
        transparent calc(var(--qs-lh, 27px) - 1px),
        var(--qs-ruled-line) calc(var(--qs-lh, 27px) - 1px),
        var(--qs-ruled-line) var(--qs-lh, 27px)
      );
      background-attachment: local;
      background-origin: content-box;
      background-clip: content-box;
      color: var(--qs-text);
      caret-color: var(--qs-cursor);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", sans-serif;
      font-weight: 400;
      letter-spacing: 0.01em;
      white-space: pre-wrap;
      word-break: break-word;
      user-select: text;
      -webkit-user-select: text;

      &::placeholder {
        color: var(--qs-placeholder);
        opacity: 1;
      }

      &::selection {
        background: var(--qs-selected-bg);
        color: var(--qs-text);
      }

      &::-webkit-scrollbar {
        width: 6px;
        height: 6px;
      }

      &::-webkit-scrollbar-track {
        background: transparent;
      }

      &::-webkit-scrollbar-thumb {
        border-radius: 999px;
        background: color-mix(in srgb, var(--qs-icon) 30%, transparent);
        border: 1.5px solid transparent;
        background-clip: padding-box;

        &:hover {
          background: color-mix(in srgb, var(--qs-icon) 50%, transparent);
          border: 1.5px solid transparent;
          background-clip: padding-box;
        }
      }
    }

    /* Polaroid-style Paper Attachments */
    .qs-attach-strip {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 16px 6px;
      overflow-x: auto;
      overflow-y: hidden;

      &::-webkit-scrollbar {
        height: 4px;
      }

      &::-webkit-scrollbar-track {
        background: transparent;
      }

      &::-webkit-scrollbar-thumb {
        border-radius: 999px;
        background: color-mix(in srgb, var(--qs-icon) 30%, transparent);
      }
    }

    .qs-thumb {
      position: relative;
      width: 50px;
      height: 50px;
      flex-shrink: 0;
      border-radius: 4px;
      overflow: hidden;
      background: var(--qs-selected-bg);
      border: 1.5px solid var(--qs-border);
      box-shadow: 0 2px 6px var(--qs-fold-shadow);
      transition: transform 0.15s ease;

      &:hover {
        transform: translateY(-1px);
      }

      &:hover .qs-thumb-zoom,
      &:hover .qs-thumb-del {
        opacity: 1;
        transform: scale(1);
      }
    }

    .qs-thumb-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      user-select: none;
      -webkit-user-select: none;
    }

    .qs-thumb-loading {
      width: 100%;
      height: 100%;
      background: linear-gradient(
        120deg,
        color-mix(in srgb, var(--qs-selected-bg) 40%, transparent) 30%,
        var(--qs-selected-bg) 50%,
        color-mix(in srgb, var(--qs-selected-bg) 40%, transparent) 70%
      );
      background-size: 200% 100%;
      animation: qsThumbShimmer 1.2s infinite linear;
    }

    @keyframes qsThumbShimmer {
      from { background-position: 100% 0; }
      to { background-position: -100% 0; }
    }

    .qs-thumb-zoom {
      position: absolute;
      top: 2px;
      right: 2px;
      width: 20px;
      height: 20px;
      padding: 0;
      border-radius: 50%;
      border: none;
      background: rgba(24, 24, 27, 0.72);
      color: #FFFFFF;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      opacity: 0;
      transform: scale(0.88);
      transition: opacity 0.14s ease, transform 0.14s ease, background 0.14s ease;

      svg {
        width: 11px;
        height: 11px;
      }

      &:hover {
        background: #2563EB;
      }
    }

    .qs-thumb-del {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 17px;
      height: 17px;
      padding: 0;
      border-radius: 50%;
      border: none;
      background: rgba(24, 24, 27, 0.68);
      color: #FFFFFF;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      opacity: 0;
      transform: scale(0.88);
      transition: opacity 0.14s ease, transform 0.14s ease, background 0.14s ease;

      svg {
        width: 8.5px;
        height: 8.5px;
      }

      &:hover {
        background: #E11D48;
      }
    }

    .qs-thumb-uploading {
      display: flex;
      align-items: center;
      justify-content: center;
      border-style: dashed;
      border-color: var(--qs-border);
      background: var(--qs-toolbar);
    }

    .qs-thumb-spinner {
      width: 15px;
      height: 15px;
      border-radius: 50%;
      border: 2px solid var(--qs-border);
      border-top-color: var(--qs-accent);
      animation: qsSpin 0.7s linear infinite;
    }

    @keyframes qsSpin {
      to { transform: rotate(360deg); }
    }

    /* Soft Preview Veil */
    .qs-preview-veil {
      position: absolute;
      inset: 0;
      z-index: 12;
      pointer-events: none;
      background: color-mix(in srgb, var(--qs-paper) 42%, transparent);
      backdrop-filter: grayscale(0.45);
      -webkit-backdrop-filter: grayscale(0.45);
      display: flex;
      align-items: flex-start;
      justify-content: flex-end;
      padding: 6px 12px;
      animation: qsVeilIn 0.14s ease-out;
    }

    .qs-preview-pill {
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--qs-toolbar);
      border: 1px solid var(--qs-border);
      color: var(--qs-secondary-text);
      font-size: 10px;
      font-weight: 500;
      letter-spacing: 0.02em;
    }

    @keyframes qsVeilIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    /* Clean Paper Footer (sits directly on the paper, clears the 28px folded corner) */
    .qs-footer {
      position: relative;
      z-index: 2;
      height: 32px;
      padding: 0 36px 5px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-shrink: 0;
    }

    .qs-switcher-btn {
      height: 22px;
      padding: 0 6px;
      border: none;
      border-radius: 5px;
      background: transparent;
      color: var(--qs-secondary-text);
      opacity: 0.88;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.14s ease, opacity 0.14s ease, color 0.14s ease;

      &:hover,
      &.open {
        opacity: 1 !important;
        background: var(--qs-selected-bg);
        color: var(--qs-text);
      }

      &.open .qs-switcher-caret {
        transform: rotate(180deg);
      }
    }

    .qs-switcher-count {
      font-size: 10.5px;
      opacity: 0.82;
      font-variant-numeric: tabular-nums;
    }

    .qs-switcher-caret {
      width: 10px;
      height: 10px;
      color: var(--qs-icon);
      transition: transform 0.16s ease;
    }

    .qs-footer-right {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    /* Live Recording Waveform */
    .qs-wave {
      height: 14px;
      display: inline-flex;
      align-items: flex-end;
      gap: 2.2px;
      flex-shrink: 0;
    }

    .qs-wave-bar {
      width: 2.4px;
      min-height: 3px;
      border-radius: 2px;
      background: var(--qs-accent);
      opacity: 0.92;
      transition: height 0.06s linear;
    }

    /* Minimal Saved Voice Dots (max 3) */
    .qs-clip-dots {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 0 2px;
    }

    .qs-clip-dot {
      width: 8px;
      height: 8px;
      padding: 0;
      border-radius: 50%;
      border: 1px solid var(--qs-voice-btn-border);
      background: color-mix(in srgb, var(--qs-icon) 42%, transparent);
      cursor: pointer;
      transition: transform 0.14s ease, background 0.14s ease, border-color 0.14s ease;

      &:hover {
        transform: scale(1.26);
        background: var(--qs-accent);
        border-color: var(--qs-accent);
      }

      &.playing {
        background: var(--qs-accent);
        border-color: var(--qs-accent);
        animation: qsClipDotBlink 0.9s ease-in-out infinite;
      }
    }

    @keyframes qsClipDotBlink {
      0%, 100% {
        opacity: 1;
        transform: scale(1.2);
        box-shadow: 0 0 0 0 color-mix(in srgb, var(--qs-accent) 45%, transparent);
      }
      50% {
        opacity: 0.38;
        transform: scale(0.92);
        box-shadow: 0 0 0 5px color-mix(in srgb, var(--qs-accent) 0%, transparent);
      }
    }

    .qs-voice-btn {
      height: 23px;
      padding: 0 9px;
      border-radius: 999px;
      border: 1px solid var(--qs-voice-btn-border);
      background: var(--qs-voice-btn-bg);
      color: var(--qs-secondary-text);
      opacity: 0.92;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      transition: background 0.14s ease, opacity 0.14s ease, border-color 0.14s ease, color 0.14s ease;

      svg {
        width: 11.5px;
        height: 11.5px;
        color: var(--qs-icon);
        transition: color 0.14s ease;
      }

      &:hover:not(:disabled) {
        opacity: 1 !important;
        background: var(--qs-selected-bg);
        border-color: var(--qs-selection-ring);
        color: var(--qs-text);

        svg {
          color: var(--qs-text);
        }
      }

      &.recording {
        opacity: 1 !important;
        background: var(--qs-selected-bg);
        border-color: var(--qs-accent);
        color: var(--qs-text);
      }

      &:disabled {
        opacity: 0.35;
        cursor: default;
      }
    }

    .qs-rec-dot {
      width: 6.5px;
      height: 6.5px;
      border-radius: 50%;
      background: #D9485A;
      box-shadow: 0 0 0 2.5px rgba(217, 72, 90, 0.24);
      flex-shrink: 0;
    }

    .qs-voice-err {
      flex-shrink: 0;
      margin: 0 14px 4px;
      padding: 4px 8px;
      border-radius: 6px;
      background: rgba(205, 70, 84, 0.12);
      border: 1px solid rgba(205, 70, 84, 0.3);
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
    }

    .qs-vl-err {
      flex: 1;
      color: var(--qs-text);
      line-height: 1.35;
    }

    .qs-vl-close {
      border: none;
      background: transparent;
      color: var(--qs-icon);
      font-size: 14px;
      cursor: pointer;
      padding: 0 2px;
    }

    /* Real 3D Origami Dog-Ear Folded Corner */
    .qs-origami {
      position: absolute;
      right: 0;
      bottom: 0;
      width: 32px;
      height: 32px;
      pointer-events: none;
      z-index: 6;
      transform-origin: 4px 28px;
      transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .qs-stage:hover .qs-origami {
      transform: scale(1.025);
    }

    .qs-origami-svg {
      width: 100%;
      height: 100%;
      display: block;
      overflow: visible;
    }

    /* Theme-Matched Floating Sticky List Menu */
    .qs-menu {
      position: absolute;
      left: 8px;
      bottom: 35px;
      width: 224px;
      max-width: calc(100% - 16px);
      border-radius: 10px;
      background: var(--qs-paper);
      border: 1px solid var(--qs-border);
      box-shadow: 0 8px 22px var(--qs-shadow);
      overflow: hidden;
      z-index: 40;
      color: var(--qs-text);
      animation: qsMenuUp 0.14s cubic-bezier(0.22, 1, 0.36, 1);
    }

    @keyframes qsMenuUp {
      from {
        opacity: 0;
        transform: translateY(4px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    .qs-menu-head {
      padding: 6px 10px 5px;
      font-size: 10px;
      background: var(--qs-toolbar);
      color: var(--qs-secondary-text);
      border-bottom: 1px solid var(--qs-toolbar-divider);
      letter-spacing: 0.02em;
    }

    .qs-menu-list {
      max-height: 164px;
      overflow-y: auto;
      padding: 4px;
      display: flex;
      flex-direction: column;
      gap: 2px;

      &::-webkit-scrollbar {
        width: 5px;
      }

      &::-webkit-scrollbar-track {
        background: transparent;
      }

      &::-webkit-scrollbar-thumb {
        border-radius: 999px;
        background: color-mix(in srgb, var(--qs-icon) 30%, transparent);
      }
    }

    .qs-menu-item {
      width: 100%;
      padding: 6px 8px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--qs-text);
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 12px;
      text-align: left;
      cursor: pointer;
      transition: background 0.12s ease;

      &:hover,
      &.is-preview {
        background: color-mix(in srgb, var(--qs-selected-bg) 68%, transparent);
      }

      &.is-current {
        background: var(--qs-selected-bg);
        font-weight: 500;
      }
    }

    .qs-menu-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      border: 1px solid var(--qs-border);
      flex-shrink: 0;
    }

    .qs-menu-title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .qs-menu-img-badge {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      gap: 2.5px;
      padding: 1px 4.5px;
      border-radius: 4px;
      background: var(--qs-toolbar);
      color: var(--qs-secondary-text);
      font-size: 9.5px;
      font-variant-numeric: tabular-nums;

      svg {
        width: 10px;
        height: 10px;
      }
    }

    .qs-menu-tag {
      flex-shrink: 0;
      padding: 1px 5px;
      border-radius: 4px;
      background: color-mix(in srgb, var(--qs-accent) 16%, transparent);
      color: var(--qs-accent);
      font-size: 9.5px;
      font-weight: 600;
    }

    .qs-menu-empty {
      padding: 14px 8px;
      text-align: center;
      font-size: 11.5px;
      color: var(--qs-placeholder);
    }
  `],
})
export class QuickStickyWindowComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('editorRef') editorRef?: ElementRef<HTMLTextAreaElement>;

  readonly palettes = PAPER_PALETTE_LIST;
  private readonly uid = Math.random().toString(36).slice(2, 8);
  readonly foldGradId = `qsFoldGrad-${this.uid}`;
  readonly foldClipId = `qsFoldClip-${this.uid}`;
  readonly foldShadowId = `qsFoldShadow-${this.uid}`;

  // Committed state of the active sticky (never mutated during hover preview!)
  nodeId = '';
  color: StickyColorKey = 'amber';
  fontSize = 15;
  text = '';
  attachments: StickyAttachment[] = [];
  thumbUrls = new Map<string, string>();
  isDragOver = false;
  uploadingCount = 0;
  alwaysOnTop = true;
  saveState: 'idle' | 'saving' | 'saved' = 'idle';
  hasSavedOnce = false;

  // Bottom-left switcher dropdown & ephemeral hover-preview state
  stickyList: QuickStickyNodeSummary[] = [];
  menuOpen = false;
  previewNode: QuickStickyNodeSummary | null = null;

  // Live voice dictation & compact dot audio player
  voiceClips: StickyVoiceClip[] = [];
  voiceRecording = false;
  voiceStarting = false;
  voiceSessionId = '';
  voiceBaseText = '';
  voiceEngineKey = 'whiteboard.voice.engine.live';
  voiceElapsedMs = 0;
  voiceError = '';
  voiceMeterBars: number[] = Array(10).fill(18);
  clipPlaying = false;
  clipPlayingAssetId = '';
  private clipAudioEl: HTMLAudioElement | null = null;

  private saveTimer: any = null;
  private dirty = false;
  private deleted = false;
  private unlistenUpdated?: UnlistenFn;
  private unlistenVoice?: UnlistenFn;

  constructor(
    private route: ActivatedRoute,
    private api: WhiteboardApi,
    private assetService: WhiteboardAssetService,
    private voice: VoiceService,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    private i18n: I18nService,
  ) {}

  get isPreviewing(): boolean {
    return this.menuOpen && this.previewNode !== null;
  }

  get hasContent(): boolean {
    return Boolean(this.text.trim() || this.attachments.length > 0 || this.voiceClips.length > 0);
  }

  get displayedText(): string {
    return this.isPreviewing ? this.previewNode!.text : this.text;
  }

  get displayedAttachments(): StickyAttachment[] {
    if (this.isPreviewing) {
      return this.previewNode?.attachments || [];
    }
    return this.attachments;
  }

  get displayedVoiceClips(): StickyVoiceClip[] {
    if (this.isPreviewing) {
      return this.previewNode?.voice_clips || [];
    }
    return this.voiceClips;
  }

  get recentVoiceClips(): StickyVoiceClip[] {
    const list = this.displayedVoiceClips;
    return list.length > 3 ? list.slice(list.length - 3) : list;
  }

  formatDur(ms: number): string {
    return formatVoiceDuration(ms);
  }

  get displayedColor(): StickyColorKey {
    const raw = this.isPreviewing ? this.previewNode!.color : this.color;
    return normalizeStickyColorKey(raw);
  }

  get displayedFontSize(): number {
    return this.isPreviewing ? this.previewNode!.font_size || 15 : this.fontSize;
  }

  get displayedLineHeight(): number {
    return Math.round(this.displayedFontSize * 1.8);
  }

  get paper(): PaperPalette {
    return PAPER_PALETTES[this.displayedColor] || PAPER_PALETTES.amber;
  }

  get foldShadowParts(): {rgb: string; alpha: number} {
    return splitHexAlpha(this.paper.colors.foldShadow);
  }

  getSwatch(color: string): string {
    return PAPER_PALETTES[normalizeStickyColorKey(color)].colors.swatch;
  }

  async ngOnInit(): Promise<void> {
    const paramId = this.route.snapshot.paramMap.get('id') || '';
    const queryColor = this.route.snapshot.queryParamMap.get('color');
    this.nodeId = paramId || `qs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    if (queryColor) {
      this.color = normalizeStickyColorKey(queryColor);
    }

    try {
      const existing = await this.api.getQuickStickyNode(this.nodeId);
      if (existing) {
        this.text = existing.text || '';
        this.color = existing.color ? normalizeStickyColorKey(existing.color) : this.color;
        this.fontSize = existing.font_size || 15;
        this.attachments = Array.isArray(existing.attachments) ? existing.attachments : [];
        this.voiceClips = Array.isArray(existing.voice_clips) ? existing.voice_clips : [];
        this.ensureThumbUrls(this.attachments);
        this.hasSavedOnce = true;
        this.saveState = 'saved';
      }
    } catch {
      // Brand new sticky node
    }

    await this.refreshStickyList();
    this.cdr.markForCheck();

    listen('WHITEBOARD_QUICK_STICKY_UPDATED', () => {
      this.zone.run(() => {
        void this.refreshStickyList();
      });
    })
      .then((unlisten) => {
        this.unlistenUpdated = unlisten;
      })
      .catch(() => {});

    this.voice
      .onLiveUpdate((ev) => {
        this.zone.run(() => this.handleVoiceUpdate(ev));
      })
      .then((unlisten) => {
        this.unlistenVoice = unlisten;
      })
      .catch(() => {});

    void this.voice.prewarm().catch(() => {});
  }

  ngAfterViewInit(): void {
    this.focusEditor();
  }

  ngOnDestroy(): void {
    this.stopClipAudio();
    if (this.voiceRecording) {
      void this.voice.cancel();
    }
    this.unlistenVoice?.();
    this.unlistenUpdated?.();
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.deleted && this.dirty) {
      void this.flushSave();
    }
  }

  private focusEditor(): void {
    setTimeout(() => {
      const el = this.editorRef?.nativeElement;
      if (el && !this.isPreviewing) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 50);
  }

  async refreshStickyList(): Promise<void> {
    try {
      this.stickyList = await this.api.listQuickStickyNodes();
    } catch {
      // ignore
    } finally {
      this.cdr.markForCheck();
    }
  }

  // ==================== Bottom-Left List Menu & Hover Preview ====================

  async toggleStickyMenu(event: MouseEvent): Promise<void> {
    event.stopPropagation();
    if (this.menuOpen) {
      this.closeMenuAndRestore();
      return;
    }
    if (this.dirty) {
      await this.flushSave();
    }
    await this.refreshStickyList();
    this.menuOpen = true;
    this.previewNode = null;
    this.cdr.markForCheck();
  }

  onMenuItemHover(item: QuickStickyNodeSummary): void {
    if (!this.menuOpen) return;
    this.previewNode = item.id === this.nodeId ? null : item;
    if (this.previewNode?.attachments?.length) {
      this.ensureThumbUrls(this.previewNode.attachments);
    }
    this.cdr.markForCheck();
  }

  clearPreview(): void {
    if (this.previewNode !== null) {
      this.previewNode = null;
      this.cdr.markForCheck();
    }
  }

  closeMenuAndRestore(): void {
    if (!this.menuOpen && !this.previewNode) return;
    this.menuOpen = false;
    this.previewNode = null;
    this.cdr.markForCheck();
    this.focusEditor();
  }

  async selectStickyFromMenu(item: QuickStickyNodeSummary): Promise<void> {
    if (item.id === this.nodeId) {
      this.closeMenuAndRestore();
      return;
    }
    this.stopClipAudio();
    if (this.dirty) {
      await this.flushSave();
    }
    this.nodeId = item.id;
    this.text = item.text || '';
    this.color = normalizeStickyColorKey(item.color);
    this.fontSize = item.font_size || 15;
    this.attachments = Array.isArray(item.attachments) ? [...item.attachments] : [];
    this.voiceClips = Array.isArray(item.voice_clips) ? [...item.voice_clips] : [];
    this.ensureThumbUrls(this.attachments);
    this.hasSavedOnce = true;
    this.dirty = false;
    this.deleted = false;
    this.saveState = 'saved';
    this.menuOpen = false;
    this.previewNode = null;
    this.cdr.markForCheck();
    this.focusEditor();
  }

  onFramePointerDown(_event: PointerEvent): void {
    if (this.menuOpen) {
      this.closeMenuAndRestore();
    }
  }

  // ==================== Image Attachments (Paste, Drop, Lightbox) ====================

  private ensureThumbUrls(list: StickyAttachment[]): void {
    for (const att of list) {
      if (!att?.assetId || this.thumbUrls.has(att.assetId)) continue;
      const cached =
        this.assetService.getCachedDisplayUrl(att.assetId) ||
        this.assetService.getCachedUrl(att.assetId);
      if (cached) {
        this.thumbUrls.set(att.assetId, cached);
        continue;
      }
      this.assetService
        .resolveDisplayUrl(att.assetId, att.naturalWidth, att.naturalHeight)
        .then((url) => {
          this.thumbUrls.set(att.assetId, url);
          this.cdr.markForCheck();
        })
        .catch(() => {});
    }
  }

  @HostListener('window:paste', ['$event'])
  onWindowPaste(event: ClipboardEvent): void {
    if (this.isPreviewing) return;
    const files = this.extractImageFiles(event.clipboardData);
    if (!files.length) return;
    event.preventDefault();
    void this.attachImageFiles(files);
  }

  onDragOver(event: DragEvent): void {
    if (this.isPreviewing) return;
    const hasFiles = Array.from(event.dataTransfer?.types || []).includes('Files');
    if (!hasFiles) return;
    event.preventDefault();
    event.stopPropagation();
    if (!this.isDragOver) {
      this.isDragOver = true;
      this.cdr.markForCheck();
    }
  }

  onDragLeave(event: DragEvent): void {
    if (!this.isDragOver) return;
    const rel = event.relatedTarget as Node | null;
    const cur = event.currentTarget as HTMLElement | null;
    if (rel && cur?.contains(rel)) return;
    this.isDragOver = false;
    this.cdr.markForCheck();
  }

  @HostListener('window:dragend')
  @HostListener('window:blur')
  onWindowDragReset(): void {
    if (this.isDragOver) {
      this.isDragOver = false;
      this.cdr.markForCheck();
    }
  }

  onDrop(event: DragEvent): void {
    this.isDragOver = false;
    this.cdr.markForCheck();
    if (this.isPreviewing) return;
    const files = this.extractImageFiles(event.dataTransfer);
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    void this.attachImageFiles(files);
  }

  private extractImageFiles(dt: DataTransfer | null | undefined): File[] {
    if (!dt) return [];
    const isImageFile = (f: File) =>
      f.type.startsWith('image/') ||
      /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|heic)$/i.test(f.name || '');
    const out: File[] = [];
    if (dt.items && dt.items.length > 0) {
      for (const item of Array.from(dt.items)) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f && isImageFile(f)) out.push(f);
        }
      }
    }
    if (!out.length && dt.files && dt.files.length > 0) {
      for (const f of Array.from(dt.files)) {
        if (isImageFile(f)) {
          out.push(f);
        }
      }
    }
    return out;
  }

  private async attachImageFiles(files: File[]): Promise<void> {
    if (this.menuOpen) {
      this.closeMenuAndRestore();
    }
    this.uploadingCount += files.length;
    this.cdr.markForCheck();
    let added = false;
    for (const file of files) {
      try {
        const fallbackName = file.name && file.name !== 'image.png'
          ? file.name
          : `${this.i18n.t('whiteboard.stickyImagePrefix')}-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.png`;
        const saved = await this.assetService.saveBlob(file, fallbackName);
        this.thumbUrls.set(saved.assetId, saved.url);
        this.attachments = [
          ...this.attachments,
          {
            assetId: saved.assetId,
            name: saved.name,
            naturalWidth: saved.naturalWidth,
            naturalHeight: saved.naturalHeight,
          },
        ];
        added = true;
      } catch (err) {
        console.error('[QuickSticky] save pasted image failed:', err);
      } finally {
        this.uploadingCount = Math.max(0, this.uploadingCount - 1);
        this.cdr.markForCheck();
      }
    }
    if (added) {
      this.scheduleSave(80);
    }
  }

  removeAttachment(index: number, event: MouseEvent): void {
    event.stopPropagation();
    if (this.isPreviewing) return;
    if (index < 0 || index >= this.attachments.length) return;
    this.attachments = this.attachments.filter((_, i) => i !== index);
    this.cdr.markForCheck();
    if (this.hasContent || this.hasSavedOnce) {
      this.scheduleSave(80);
    }
  }

  // ==================== Voice Dictation & Dot Audio Player ====================

  async toggleClipPlay(clip: StickyVoiceClip, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    if (this.clipAudioEl && this.clipPlayingAssetId === clip.assetId) {
      if (this.clipAudioEl.paused) {
        this.clipPlaying = true;
        void this.clipAudioEl.play();
      } else {
        this.clipPlaying = false;
        this.clipAudioEl.pause();
      }
      this.cdr.markForCheck();
      return;
    }
    this.stopClipAudio();
    try {
      const url = await this.assetService.resolveUrl(clip.assetId);
      const audio = new Audio(url);
      this.clipAudioEl = audio;
      this.clipPlayingAssetId = clip.assetId;
      this.clipPlaying = true;
      audio.onended = () => {
        this.stopClipAudio();
        this.cdr.markForCheck();
      };
      audio.onerror = () => {
        this.stopClipAudio();
        this.cdr.markForCheck();
      };
      await audio.play();
      this.cdr.markForCheck();
    } catch {
      this.stopClipAudio();
      this.cdr.markForCheck();
    }
  }

  removeClipByAsset(assetId: string, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.isPreviewing) return;
    if (this.clipPlayingAssetId === assetId) {
      this.stopClipAudio();
    }
    this.voiceClips = this.voiceClips.filter((c) => c.assetId !== assetId);
    this.cdr.markForCheck();
    if (this.hasContent || this.hasSavedOnce) {
      this.scheduleSave(80);
    }
  }

  private stopClipAudio(): void {
    if (this.clipAudioEl) {
      try {
        this.clipAudioEl.pause();
        this.clipAudioEl.src = '';
      } catch {
        // ignore
      }
      this.clipAudioEl = null;
    }
    this.clipPlaying = false;
    this.clipPlayingAssetId = '';
  }

  async toggleVoiceRecording(): Promise<void> {
    if (this.voiceRecording) {
      try {
        const res = await this.voice.stop();
        this.voiceRecording = false;
        this.voiceSessionId = '';
        this.voiceMeterBars = Array(10).fill(18);
        if (res.text) {
          this.text = mergeVoiceText(this.voiceBaseText, res.text, '');
        }
        if (res.assetId) {
          this.voiceClips = [
            ...this.voiceClips,
            {
              assetId: res.assetId,
              durationMs: res.durationMs,
              createdAt: Date.now(),
              engine: res.engine,
            },
          ];
        }
        this.scheduleSave(60);
        this.cdr.markForCheck();
      } catch (err) {
        this.voiceRecording = false;
        this.voiceError = String(err);
        this.cdr.markForCheck();
      }
      return;
    }

    if (this.menuOpen) this.closeMenuAndRestore();
    this.stopClipAudio();
    this.voiceStarting = true;
    this.voiceRecording = true;
    this.voiceSessionId = '';
    this.voiceError = '';
    this.voiceBaseText = this.text;
    this.voiceElapsedMs = 0;
    this.cdr.markForCheck();
    try {
      const started = await this.voice.start();
      this.voiceSessionId = started.sessionId;
      this.voiceEngineKey =
        started.engine === 'sherpa_sensevoice'
          ? 'whiteboard.voice.engine.sensevoice'
          : started.engine === 'sherpa_paraformer'
            ? 'whiteboard.voice.engine.paraformer'
            : 'whiteboard.voice.engine.apple';
    } catch (err) {
      this.voiceRecording = false;
      this.voiceError = String(err);
    } finally {
      this.voiceStarting = false;
      this.cdr.markForCheck();
    }
  }

  private handleVoiceUpdate(ev: VoiceLiveUpdate): void {
    if (!this.voiceRecording || (this.voiceSessionId && ev.sessionId !== this.voiceSessionId)) return;
    this.voiceElapsedMs = ev.elapsedMs;
    if (ev.engineDetail) {
      this.voiceEngineKey =
        ev.engine === 'sherpa_sensevoice'
          ? 'whiteboard.voice.engine.sensevoice'
          : ev.engine === 'sherpa_paraformer'
            ? 'whiteboard.voice.engine.paraformer'
            : 'whiteboard.voice.engine.apple';
    }
    const lvl = Math.max(0.1, Math.min(1, ev.level || 0));
    this.voiceMeterBars = this.voiceMeterBars.map((_, idx) => {
      const w = 0.65 + 0.35 * Math.sin(Date.now() * 0.016 + idx * 0.85);
      return Math.round(Math.max(18, Math.min(100, lvl * 100 * w)));
    });
    if (ev.confirmedText || ev.partialText) {
      this.text = mergeVoiceText(this.voiceBaseText, ev.confirmedText, ev.partialText);
      const el = this.editorRef?.nativeElement;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }
    if (ev.error) {
      this.voiceError = ev.error;
    }
    this.cdr.markForCheck();
  }

  async openAttachmentLightbox(att: StickyAttachment, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    if (this.isPreviewing) return;
    if (this.dirty || (this.hasContent && !this.hasSavedOnce)) {
      await this.flushSave();
    }
    try {
      await this.api.openMainApp(true, att.assetId, att.name || this.i18n.t('whiteboard.stickyImagePrefix'));
    } catch (err) {
      console.error('[QuickSticky] open lightbox failed:', err);
    }
  }

  // ==================== Top Bar Actions ====================

  onDragBarMouseDown(event: MouseEvent): void {
    if (event.button !== 0) return;
    if (this.menuOpen) {
      this.closeMenuAndRestore();
    }
    event.preventDefault();
    void appWindow.startDragging().catch(() => {});
  }

  async openMainApp(): Promise<void> {
    this.closeMenuAndRestore();
    if (this.dirty || (this.hasContent && !this.hasSavedOnce)) {
      await this.flushSave();
    }
    try {
      await this.api.openMainApp(true);
    } catch (err) {
      console.error('[QuickSticky] open main app failed:', err);
    }
  }

  onInput(event: Event): void {
    if (this.isPreviewing) return;
    this.text = (event.target as HTMLTextAreaElement).value;
    this.scheduleSave();
  }

  onEditorBlur(): void {
    if (!this.isPreviewing) {
      void this.flushSave();
    }
  }

  setColor(next: StickyColorKey): void {
    if (this.menuOpen) {
      this.closeMenuAndRestore();
    }
    if (this.color === next) return;
    this.color = next;
    this.cdr.markForCheck();
    if (this.hasContent || this.hasSavedOnce) {
      this.scheduleSave(80);
    }
  }

  async togglePin(): Promise<void> {
    this.alwaysOnTop = !this.alwaysOnTop;
    this.cdr.markForCheck();
    try {
      await this.api.setQuickStickyAlwaysOnTop(this.alwaysOnTop);
    } catch {
      // ignore
    }
  }

  async spawnAnother(): Promise<void> {
    try {
      await this.api.spawnQuickSticky();
    } catch {
      // ignore
    }
  }

  async deleteAndClose(): Promise<void> {
    this.deleted = true;
    this.dirty = false;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      if (this.hasSavedOnce) {
        await this.api.deleteQuickStickyNode(this.nodeId);
      }
    } finally {
      await appWindow.close().catch(() => {});
    }
  }

  async closeWindow(): Promise<void> {
    if (this.voiceRecording) {
      await this.toggleVoiceRecording();
    }
    if (!this.deleted && (this.dirty || (this.hasContent && !this.hasSavedOnce))) {
      await this.flushSave();
    }
    await appWindow.close().catch(() => {});
  }

  private scheduleSave(delayMs = 320): void {
    this.dirty = true;
    this.saveState = 'saving';
    this.cdr.markForCheck();
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flushSave();
    }, delayMs);
  }

  async flushSave(): Promise<void> {
    if (this.deleted) return;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.dirty) return;
    if (!this.hasContent && !this.hasSavedOnce) {
      this.dirty = false;
      this.saveState = 'idle';
      this.cdr.markForCheck();
      return;
    }
    this.dirty = false;
    this.saveState = 'saving';
    this.cdr.markForCheck();
    try {
      await this.api.upsertQuickSticky(
        this.nodeId,
        this.text,
        this.color,
        this.fontSize,
        this.attachments,
        this.voiceClips,
      );
      this.hasSavedOnce = true;
      this.saveState = 'saved';
    } catch (err) {
      console.error('[QuickSticky] save failed:', err);
      this.dirty = true;
      this.saveState = 'idle';
    } finally {
      this.cdr.markForCheck();
    }
  }

  @HostListener('window:blur')
  onWindowBlur(): void {
    if (this.menuOpen) {
      this.closeMenuAndRestore();
    }
  }

  @HostListener('window:beforeunload')
  onBeforeUnload(): void {
    if (!this.deleted && this.dirty) {
      void this.flushSave();
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();

    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.menuOpen) {
        this.closeMenuAndRestore();
      } else {
        void this.closeWindow();
      }
      return;
    }
    if (mod && key === 'w') {
      event.preventDefault();
      void this.closeWindow();
      return;
    }
    if (mod && key === 'n') {
      event.preventDefault();
      void this.spawnAnother();
      return;
    }
    if (mod && key === 'p') {
      event.preventDefault();
      void this.togglePin();
      return;
    }
    if (mod && (key === '=' || key === '+')) {
      event.preventDefault();
      if (this.menuOpen) this.closeMenuAndRestore();
      this.fontSize = Math.min(26, this.fontSize + 1);
      this.cdr.markForCheck();
      if (this.hasContent || this.hasSavedOnce) this.scheduleSave(160);
      return;
    }
    if (mod && key === '-') {
      event.preventDefault();
      if (this.menuOpen) this.closeMenuAndRestore();
      this.fontSize = Math.max(12, this.fontSize - 1);
      this.cdr.markForCheck();
      if (this.hasContent || this.hasSavedOnce) this.scheduleSave(160);
    }
  }
}
