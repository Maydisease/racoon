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
import {shell} from '@tauri-apps/api';
import {Subscription} from 'rxjs';
import {
  AmapService,
  MAP_ANNOTATION_COLORS,
  MAP_STYLE_OPTIONS,
} from '../amap.service';
import {
  MapMarkerItem,
  MapNodeData,
  MapPathItem,
  MapStyleKind,
  WhiteboardNode,
} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';
import {I18nService} from '../../../share/i18n';

type MapDrawTool = 'pan' | 'marker' | 'polyline' | 'polygon';

interface SearchPlaceItem {
  name: string;
  address: string;
  lng: number;
  lat: number;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function computePathMeters(points: Array<[number, number]>, closed: boolean): number {
  if (!points || points.length < 2) return 0;
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const segDist = (a: [number, number], b: [number, number]) => {
    const dLat = toRad(b[1] - a[1]);
    const dLng = toRad(b[0] - a[0]);
    const lat1 = toRad(a[1]);
    const lat2 = toRad(b[1]);
    const h =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  };
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += segDist(points[i - 1], points[i]);
  }
  if (closed && points.length >= 3) {
    total += segDist(points[points.length - 1], points[0]);
  }
  return total;
}

@Component({
  selector: 'wb-map-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="wb-map-card"
      [class.is-interactive]="editing"
      [class.has-drawer]="drawerOpen"
    >
      <!-- Full-Bleed Frameless Map Viewport -->
      <div #mapBodyRef class="wb-map-body" [class.cursor-crosshair]="editing && drawTool !== 'pan'">
        <div #mapHostRef class="wb-map-canvas">
          @if (sandboxFrameActive) {
            <iframe
              #mapFrameRef
              class="wb-map-frame"
              src="assets/amap-sandbox.html"
              sandbox="allow-scripts"
              referrerpolicy="no-referrer"
              [title]="'whiteboard.map.sandboxTitle' | t"
              (load)="onSandboxFrameLoad()"
            ></iframe>
          }
        </div>

        <!-- Card-Mode Pointer Shield: lets users drag/pan whiteboard freely without trapping gestures -->
        @if (!editing && !needsConfig && !showConfigForm && !loadError) {
          <div class="wb-map-shield"></div>
        }

        <!-- Hover-Revealed (or Interactive-Pinned) Floating Action Pill -->
        @if (!needsConfig && !showConfigForm && !loadError) {
          <div
            class="wb-map-float-actions"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
          >
            @if (totalAnnotationCount > 0 && mapReady) {
              <button
                type="button"
                class="wb-map-fbtn"
                [title]="'whiteboard.map.fitAllTip' | t"
                (click)="fitAllAnnotations($event)"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M2.6 5.6V3.6a1 1 0 0 1 1-1h2M10.4 2.6h2a1 1 0 0 1 1 1v2M13.4 10.4v2a1 1 0 0 1-1 1h-2M5.6 13.4h-2a1 1 0 0 1-1-1v-2"/>
                  <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none"/>
                </svg>
              </button>
            }

            @if (mapReady) {
              <button
                type="button"
                class="wb-map-fbtn"
                [title]="'whiteboard.map.switchStyleTip' | t:{style: currentStyleLabel}"
                (click)="cycleMapStyle()"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M2.4 4.4 6.1 3l3.8 1.4 3.7-1.4v8.6L9.9 13 6.1 11.6 2.4 13V4.4Z"/>
                  <path d="M6.1 3v8.6M9.9 4.4V13"/>
                </svg>
              </button>
            }

            <button
              type="button"
              class="wb-map-fbtn"
              [class.active]="drawerOpen"
              [class.has-count]="totalAnnotationCount > 0"
              [title]="'whiteboard.map.annotationsListTip' | t"
              (click)="toggleDrawer($event)"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round">
                <path d="M3 4.5h10M3 8h10M3 11.5h6.5"/>
              </svg>
              @if (totalAnnotationCount > 0) {
                <span class="wb-map-fcount">{{ totalAnnotationCount }}</span>
              }
            </button>

            <button
              type="button"
              class="wb-map-fbtn"
              [class.active]="showConfigForm"
              [title]="'whiteboard.map.configKeyTip' | t"
              (click)="toggleConfigForm($event)"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="8" cy="8" r="2.2"/>
                <path d="M8 2.2v1.3M8 12.5v1.3M2.2 8h1.3M12.5 8h1.3M3.9 3.9l.95.95M11.15 11.15l.95.95M12.1 3.9l-.95.95M4.85 11.15l-.95.95"/>
              </svg>
            </button>

            <button
              type="button"
              class="wb-map-fmode"
              [class.active]="editing"
              (click)="toggleInteractive($event)"
            >
              {{ (editing ? 'common.done' : 'whiteboard.map.annotateBtn') | t }}
            </button>
          </div>
        }

        <!-- Loading Spinner -->
        @if (loadingSdk && !needsConfig && !showConfigForm) {
          <div class="wb-map-overlay">
            <div class="wb-map-spinner"></div>
            <div class="wb-map-state-text">{{ 'whiteboard.map.loading' | t }}</div>
          </div>
        }

        <!-- Error Overlay -->
        @if (loadError && !showConfigForm) {
          <div
            class="wb-map-overlay"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
          >
            <div class="wb-map-err-title">{{ 'whiteboard.map.loadFailedTitle' | t }}</div>
            <div class="wb-map-err-desc">{{ loadError }}</div>
            <div class="wb-map-err-actions">
              <button type="button" class="wb-map-btn primary" (click)="retryLoad()">{{ 'common.retry' | t }}</button>
              <button type="button" class="wb-map-btn" (click)="openConfigForm()">{{ 'whiteboard.map.checkKeyConfig' | t }}</button>
            </div>
          </div>
        }

        <!-- Inline AMap Key Setup Panel -->
        @if (needsConfig || showConfigForm) {
          <div
            class="wb-map-config"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (wheel)="$event.stopPropagation()"
          >
            <div class="wb-map-cfg-card">
              <div class="wb-map-cfg-title">{{ 'whiteboard.map.configTitle' | t }}</div>
              <div class="wb-map-cfg-sub">
                {{ 'whiteboard.map.configSubBefore' | t }}<strong>{{ 'whiteboard.map.configSubBold' | t }}</strong>{{ 'whiteboard.map.configSubAfter' | t }}
              </div>

              <label class="wb-map-cfg-label">
                <span>{{ 'whiteboard.map.configKeyLabel' | t }}</span>
                <input
                  type="text"
                  class="wb-map-cfg-input"
                  [placeholder]="'whiteboard.map.configKeyPlaceholder' | t"
                  [ngModel]="configKeyInput"
                  (ngModelChange)="configKeyInput = $event"
                />
              </label>

              <label class="wb-map-cfg-label">
                <span>{{ 'whiteboard.map.configSecLabel' | t }}</span>
                <input
                  type="text"
                  class="wb-map-cfg-input"
                  [placeholder]="'whiteboard.map.configSecPlaceholder' | t"
                  [ngModel]="configSecInput"
                  (ngModelChange)="configSecInput = $event"
                />
              </label>

              @if (configErr) {
                <div class="wb-map-cfg-err">{{ configErr }}</div>
              }

              <div class="wb-map-cfg-actions">
                <button type="button" class="wb-map-btn" (click)="openAmapConsole()">
                  {{ 'whiteboard.map.openConsole' | t }}
                </button>
                <div class="wb-map-cfg-right">
                  @if (!needsConfig) {
                    <button type="button" class="wb-map-btn" (click)="showConfigForm = false">{{ 'common.cancel' | t }}</button>
                  }
                  <button
                    type="button"
                    class="wb-map-btn primary"
                    [disabled]="savingConfig"
                    (click)="saveInlineConfig()"
                  >
                    {{ (savingConfig ? 'common.saving' : 'whiteboard.map.saveAndLoad') | t }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        }

        <!-- Interactive Mode: Top-Left Place Search Bar -->
        @if (editing && mapReady && !showConfigForm) {
          <div
            class="wb-map-search"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (wheel)="$event.stopPropagation()"
          >
            <div class="wb-map-search-box">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
                <circle cx="7.2" cy="7.2" r="4.3"/>
                <path d="m10.6 10.6 2.8 2.8"/>
              </svg>
              <input
                type="text"
                class="wb-map-search-input"
                [placeholder]="'whiteboard.map.searchPlaceholder' | t"
                [ngModel]="searchQuery"
                (ngModelChange)="searchQuery = $event"
                (keydown.enter)="runPlaceSearch()"
                (keydown.escape)="clearSearchResults()"
              />
              @if (searchQuery) {
                <button type="button" class="wb-map-search-clear" (click)="clearSearchResults(true)">×</button>
              }
              <button
                type="button"
                class="wb-map-search-go"
                [disabled]="searching || !searchQuery.trim()"
                (click)="runPlaceSearch()"
              >
                {{ searching ? '…' : ('whiteboard.map.searchGo' | t) }}
              </button>
            </div>

            @if (searchError) {
              <div class="wb-map-search-msg">{{ searchError }}</div>
            }

            @if (searchResults.length > 0) {
              <div class="wb-map-search-list">
                @for (item of searchResults; track item.name + '-' + $index) {
                  <div class="wb-map-search-row" (click)="flyToSearchItem(item, false)">
                    <div class="wb-map-search-info">
                      <div class="wb-map-search-name">{{ item.name }}</div>
                      @if (item.address) {
                        <div class="wb-map-search-addr">{{ item.address }}</div>
                      }
                    </div>
                    <button
                      type="button"
                      class="wb-map-search-pin"
                      [title]="'whiteboard.map.pinPlaceTip' | t"
                      (click)="flyToSearchItem(item, true, $event)"
                    >
                      {{ 'whiteboard.map.pinPlace' | t }}
                    </button>
                  </div>
                }
              </div>
            }
          </div>
        }

        <!-- Interactive Mode: Active Drawing Banner (Polyline / Polygon) -->
        @if (editing && (drawTool === 'polyline' || drawTool === 'polygon') && mapReady && !showConfigForm) {
          <div
            class="wb-map-draw-banner"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
          >
            <span class="wb-map-draw-tip">
              @if (draftPoints.length === 0) {
                {{ (drawTool === 'polygon' ? 'whiteboard.map.drawClickPolygon' : 'whiteboard.map.drawClickPolyline') | t }}
              } @else {
                {{ 'whiteboard.map.drawSelectedPoints' | t:{count: draftPoints.length} }}
                @if (draftDistanceLabel) {
                  · {{ draftDistanceLabel }}
                }
              }
            </span>
            @if (draftPoints.length > 0) {
              <button type="button" class="wb-map-mini-btn" (click)="undoDraftPoint()">{{ 'whiteboard.map.undoPoint' | t }}</button>
            }
            <button
              type="button"
              class="wb-map-mini-btn primary"
              [disabled]="draftPoints.length < (drawTool === 'polygon' ? 3 : 2)"
              (click)="commitDraftPath()"
            >{{ 'common.done' | t }}</button>
            <button type="button" class="wb-map-mini-btn" (click)="cancelDraftPath()">{{ 'common.cancel' | t }}</button>
          </div>
        }

        <!-- Selected Marker Inline Editor Popover -->
        @if (editing && selectedMarker; as mk) {
          <div
            class="wb-map-mk-pop"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (wheel)="$event.stopPropagation()"
          >
            <div class="wb-map-mk-head">
              <span class="wb-map-mk-dot" [style.background]="mk.color"></span>
              <span>{{ 'whiteboard.map.editMarker' | t }}</span>
              <button type="button" class="wb-map-pop-close" (click)="selectedMarkerId = null">×</button>
            </div>

            <input
              type="text"
              class="wb-map-mk-input"
              [placeholder]="'whiteboard.map.placeNamePlaceholder' | t"
              [value]="mk.title"
              (input)="updateMarkerField(mk.id, {title: $any($event.target).value})"
            />

            <textarea
              class="wb-map-mk-note"
              rows="2"
              [placeholder]="'whiteboard.map.placeNotePlaceholder' | t"
              [value]="mk.note || ''"
              (input)="updateMarkerField(mk.id, {note: $any($event.target).value})"
            ></textarea>

            <div class="wb-map-mk-colors">
              @for (c of annotationColors; track c) {
                <button
                  type="button"
                  class="wb-map-cswatch"
                  [style.background]="c"
                  [class.active]="mk.color === c"
                  (click)="updateMarkerField(mk.id, {color: c})"
                ></button>
              }
            </div>

            <div class="wb-map-mk-foot">
              <span class="wb-map-mk-coord">{{ mk.lng.toFixed(5) }}, {{ mk.lat.toFixed(5) }}</span>
              <button type="button" class="wb-map-mk-del" (click)="deleteMarker(mk.id)">{{ 'common.delete' | t }}</button>
            </div>
          </div>
        }

        <!-- Collapsible Annotations List Drawer -->
        @if (drawerOpen && !showConfigForm) {
          <div
            class="wb-map-drawer"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (wheel)="$event.stopPropagation()"
          >
            <div class="wb-map-drawer-head">
              <input
                type="text"
                class="wb-map-drawer-title"
                [value]="data.title || ''"
                [placeholder]="'whiteboard.map.titlePlaceholder' | t"
                (input)="onTitleInput($event)"
              />
              <span class="wb-map-drawer-cnt">{{ totalAnnotationCount }}</span>
              <button type="button" class="wb-map-pop-close" (click)="drawerOpen = false">×</button>
            </div>
            <div class="wb-map-drawer-list">
              @for (mk of markers; track mk.id; let idx = $index) {
                <div
                  class="wb-map-drawer-item"
                  [class.active]="selectedMarkerId === mk.id"
                  (click)="focusMarker(mk)"
                >
                  <span class="wb-map-drawer-num" [style.background]="mk.color">{{ idx + 1 }}</span>
                  <div class="wb-map-drawer-info">
                    <div class="wb-map-drawer-name">{{ mk.title || ('whiteboard.map.markerIndexed' | t:{index: idx + 1}) }}</div>
                    @if (mk.note) {
                      <div class="wb-map-drawer-sub">{{ mk.note }}</div>
                    }
                  </div>
                  <button
                    type="button"
                    class="wb-map-drawer-del"
                    [title]="'whiteboard.map.deleteMarkerTip' | t"
                    (click)="deleteMarker(mk.id, $event)"
                  >×</button>
                </div>
              }

              @for (pt of paths; track pt.id) {
                <div class="wb-map-drawer-item" (click)="focusPath(pt)">
                  <span class="wb-map-drawer-shape" [style.border-color]="pt.color" [style.background]="pt.kind === 'polygon' ? pt.color + '33' : 'transparent'"></span>
                  <div class="wb-map-drawer-info">
                    <div class="wb-map-drawer-name">{{ pt.title }}</div>
                    <div class="wb-map-drawer-sub">
                      {{ 'whiteboard.map.pathMeta' | t:{kind: ((pt.kind === 'polygon' ? 'whiteboard.map.area' : 'whiteboard.map.polyline') | t), count: pt.points.length, dist: formatPathLength(pt)} }}
                    </div>
                  </div>
                  <button
                    type="button"
                    class="wb-map-drawer-del"
                    [title]="'whiteboard.map.deletePathTip' | t"
                    (click)="deletePath(pt.id, $event)"
                  >×</button>
                </div>
              }

              @if (totalAnnotationCount === 0) {
                <div class="wb-map-drawer-empty">
                  {{ 'whiteboard.map.drawerEmpty' | t }}
                </div>
              }
            </div>
          </div>
        }

        <!-- Interactive Mode: Bottom Floating Annotation & Layer Toolbar -->
        @if (editing && mapReady && !showConfigForm) {
          <div
            class="wb-map-toolbar"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
          >
            <button
              type="button"
              class="wb-map-tbtn"
              [class.active]="drawTool === 'pan'"
              [title]="'whiteboard.map.toolPanTip' | t"
              (click)="setDrawTool('pan')"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                <path d="M5.8 8.4V4.2a.85.85 0 1 1 1.7 0v3.5m0-4.1a.85.85 0 1 1 1.7 0v4.1m0-3.3a.85.85 0 1 1 1.7 0v3.7m0-2.4a.85.85 0 1 1 1.7 0v3.6c0 2.4-1.6 3.8-4 3.8-2 0-3.4-1.1-4.3-3l-1-2a.85.85 0 0 1 1.45-.9l1.05 1.3"/>
              </svg>
              <span>{{ 'whiteboard.map.toolPan' | t }}</span>
            </button>

            <button
              type="button"
              class="wb-map-tbtn"
              [class.active]="drawTool === 'marker'"
              [title]="'whiteboard.map.toolMarkerTip' | t"
              (click)="setDrawTool('marker')"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                <path d="M8 14s4.2-3.5 4.2-7a4.2 4.2 0 1 0-8.4 0c0 3.5 4.2 7 4.2 7Z"/>
                <circle cx="8" cy="6.9" r="1.4"/>
              </svg>
              <span>{{ 'whiteboard.map.toolMarker' | t }}</span>
            </button>

            <button
              type="button"
              class="wb-map-tbtn"
              [class.active]="drawTool === 'polyline'"
              [title]="'whiteboard.map.toolPolylineTip' | t"
              (click)="setDrawTool('polyline')"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="3.2" cy="11.8" r="1.4"/>
                <circle cx="8" cy="4.4" r="1.4"/>
                <circle cx="12.8" cy="9.6" r="1.4"/>
                <path d="M4.2 10.6 7.1 5.6M9 5.5l2.8 3"/>
              </svg>
              <span>{{ 'whiteboard.map.polyline' | t }}</span>
            </button>

            <button
              type="button"
              class="wb-map-tbtn"
              [class.active]="drawTool === 'polygon'"
              [title]="'whiteboard.map.toolPolygonTip' | t"
              (click)="setDrawTool('polygon')"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">
                <polygon points="8,2.6 13.4,6.4 11.4,12.8 4.6,12.8 2.6,6.4" fill="currentColor" fill-opacity="0.18"/>
              </svg>
              <span>{{ 'whiteboard.map.area' | t }}</span>
            </button>

            <span class="wb-map-tsep"></span>

            <div class="wb-map-color-row">
              @for (c of annotationColors; track c) {
                <button
                  type="button"
                  class="wb-map-cswatch"
                  [style.background]="c"
                  [class.active]="activeColor === c"
                  (click)="activeColor = c"
                ></button>
              }
            </div>

            <span class="wb-map-tsep"></span>

            <button
              type="button"
              class="wb-map-tbtn compact"
              [title]="'whiteboard.map.switchStyleFullTip' | t:{style: currentStyleLabel}"
              (click)="cycleMapStyle()"
            >
              <span>{{ currentStyleLabel }}</span>
            </button>

            <button
              type="button"
              class="wb-map-tbtn compact"
              [class.active]="!!data.showTraffic"
              [title]="'whiteboard.map.trafficTip' | t"
              (click)="toggleTraffic()"
            >
              <span>{{ 'whiteboard.map.traffic' | t }}</span>
            </button>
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
    .wb-map-card {
      width: 100%;
      height: 100%;
      position: relative;
      border-radius: 14px;
      background: var(--rc-pane, #161A22);
      box-shadow: 0 10px 28px rgba(var(--rc-shadow-rgb), calc(0.36 * var(--rc-shadow-strength))), 0 0 0 1px rgba(255, 255, 255, 0.06);
      overflow: hidden;
      box-sizing: border-box;
      transition: box-shadow 0.18s ease;

      &.is-interactive {
        box-shadow: 0 14px 36px rgba(var(--rc-shadow-rgb), calc(0.48 * var(--rc-shadow-strength))), 0 0 0 1.5px rgba(96, 165, 250, 0.58);
      }

      &:hover .wb-map-float-actions,
      &.is-interactive .wb-map-float-actions,
      &.has-drawer .wb-map-float-actions {
        opacity: 1;
        transform: translateY(0);
        pointer-events: auto;
      }
    }
    .wb-map-body {
      position: relative;
      width: 100%;
      height: 100%;
      background: var(--rc-pane, #161A22);
      overflow: hidden;

      &.cursor-crosshair .wb-map-canvas {
        cursor: crosshair !important;
      }
    }
    .wb-map-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    .wb-map-frame {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      border: 0;
      display: block;
      background: var(--rc-pane, #181C24);
    }
    .wb-map-shield {
      position: absolute;
      inset: 0;
      z-index: 8;
      background: transparent;
    }

    /* Hover-Revealed Frameless Floating Action Pill */
    .wb-map-float-actions {
      position: absolute;
      top: 10px;
      right: 10px;
      z-index: 20;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 3px 4px;
      border-radius: 9px;
      background: rgba(var(--rc-layer-rgb, 18, 22, 30), 0.78);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.12);
      box-shadow: 0 6px 20px rgba(var(--rc-shadow-rgb), calc(0.34 * var(--rc-shadow-strength)));
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      opacity: 0;
      transform: translateY(-4px);
      pointer-events: none;
      transition: opacity 0.18s ease, transform 0.18s ease;
    }
    .wb-map-fbtn {
      height: 24px;
      min-width: 24px;
      padding: 0 5px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: rgba(var(--rc-dim-rgb, 226, 232, 240), 0.86);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 3px;
      cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease;

      svg {
        width: 13.5px;
        height: 13.5px;
        flex-shrink: 0;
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
    .wb-map-fcount {
      font-size: 10.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--rc-link, #93C5FD);
    }
    .wb-map-fmode {
      height: 24px;
      padding: 0 9px;
      border-radius: 6px;
      border: none;
      background: rgba(var(--rc-ink-rgb), 0.12);
      color: var(--rc-text-primary);
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease;

      &:hover {
        background: rgba(var(--rc-ink-rgb), 0.2);
      }

      &.active {
        background: #3B82F6;
        color: #FFFFFF;

        &:hover {
          background: #2563EB;
        }
      }
    }
    .wb-map-overlay {
      position: absolute;
      inset: 0;
      z-index: 20;
      background: rgba(var(--rc-layer-rgb, 20, 24, 32), 0.9);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 20px;
      text-align: center;
    }
    .wb-map-spinner {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 2.5px solid rgba(var(--rc-ink-rgb), 0.15);
      border-top-color: #60A5FA;
      animation: wbMapSpin 0.75s linear infinite;
    }
    @keyframes wbMapSpin {
      to { transform: rotate(360deg); }
    }
    .wb-map-state-text {
      font-size: 12.5px;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.82);
    }
    .wb-map-err-title {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--rc-negative, #FCA5A5);
    }
    .wb-map-err-desc {
      max-width: 340px;
      font-size: 12px;
      line-height: 1.5;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.78);
    }
    .wb-map-err-actions {
      display: flex;
      gap: 8px;
      margin-top: 4px;
    }

    /* Inline Setup Form */
    .wb-map-config {
      position: absolute;
      inset: 0;
      z-index: 30;
      background: rgba(var(--rc-layer-rgb, 18, 22, 30), 0.94);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      overflow-y: auto;
    }
    .wb-map-cfg-card {
      width: 100%;
      max-width: 380px;
      padding: 16px 18px;
      border-radius: 12px;
      background: rgba(var(--rc-layer-rgb, 34, 39, 50), 0.96);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.12);
      display: flex;
      flex-direction: column;
      gap: 11px;
    }
    .wb-map-cfg-title {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--rc-text-primary);
    }
    .wb-map-cfg-sub {
      font-size: 11.5px;
      line-height: 1.5;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.72);

      strong {
        color: var(--rc-link, #93C5FD);
        font-weight: 600;
      }
    }
    .wb-map-cfg-label {
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 11px;
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.8);
    }
    .wb-map-cfg-input {
      height: 31px;
      padding: 0 10px;
      border-radius: 7px;
      border: 1px solid rgba(var(--rc-ink-rgb), 0.14);
      background: rgba(var(--rc-layer-rgb, 12, 15, 21), 0.7);
      color: var(--rc-text-primary);
      font-size: 12px;
      font-family: ui-monospace, "SF Mono", Menlo, monospace;
      outline: none;
      user-select: text;
      -webkit-user-select: text;

      &:focus {
        border-color: #60A5FA;
      }
    }
    .wb-map-cfg-err {
      font-size: 11.5px;
      color: var(--rc-negative, #FDA4AF);
    }
    .wb-map-cfg-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 2px;
    }
    .wb-map-cfg-right {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .wb-map-btn {
      height: 29px;
      padding: 0 11px;
      border-radius: 7px;
      border: 1px solid rgba(var(--rc-ink-rgb), 0.14);
      background: rgba(var(--rc-ink-rgb), 0.06);
      color: var(--rc-ink, #DCE5F2);
      font-size: 11.5px;
      cursor: pointer;
      transition: background 0.14s ease;

      &:hover:not(:disabled) {
        background: rgba(var(--rc-ink-rgb), 0.12);
      }

      &.primary {
        border-color: rgba(96, 165, 250, 0.55);
        background: #2563EB;
        color: #FFFFFF;

        &:hover:not(:disabled) {
          background: #3B82F6;
        }
      }

      &:disabled {
        opacity: 0.5;
        cursor: default;
      }
    }

    /* Search Bar */
    .wb-map-search {
      position: absolute;
      top: 10px;
      left: 10px;
      z-index: 16;
      width: 236px;
      max-width: calc(100% - 20px);
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .wb-map-search-box {
      height: 30px;
      padding: 0 4px 0 8px;
      border-radius: 8px;
      background: rgba(var(--rc-layer-rgb, 20, 24, 32), 0.88);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.15);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      display: flex;
      align-items: center;
      gap: 6px;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.72);
      box-shadow: 0 6px 18px rgba(var(--rc-shadow-rgb), calc(0.34 * var(--rc-shadow-strength)));

      svg {
        width: 13px;
        height: 13px;
        flex-shrink: 0;
      }
    }
    .wb-map-search-input {
      flex: 1;
      min-width: 0;
      border: none;
      background: transparent;
      color: var(--rc-text-primary);
      font-size: 12px;
      outline: none;
      user-select: text;
      -webkit-user-select: text;

      &::placeholder {
        color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.45);
      }
    }
    .wb-map-search-clear {
      border: none;
      background: transparent;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.65);
      font-size: 14px;
      cursor: pointer;
      padding: 0 2px;
    }
    .wb-map-search-go {
      height: 22px;
      padding: 0 8px;
      border: none;
      border-radius: 5px;
      background: rgba(59, 130, 246, 0.85);
      color: var(--rc-ink, #FFFFFF);
      font-size: 11px;
      cursor: pointer;

      &:disabled {
        opacity: 0.4;
        cursor: default;
      }
    }
    .wb-map-search-msg {
      padding: 5px 9px;
      border-radius: 7px;
      background: rgba(var(--rc-layer-rgb, 20, 24, 32), 0.9);
      border: 1px solid rgba(248, 113, 113, 0.35);
      color: var(--rc-negative, #FCA5A5);
      font-size: 11px;
    }
    .wb-map-search-list {
      max-height: 190px;
      overflow-y: auto;
      border-radius: 9px;
      background: rgba(var(--rc-layer-rgb, 20, 24, 32), 0.94);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.14);
      box-shadow: 0 10px 24px rgba(var(--rc-shadow-rgb), calc(0.42 * var(--rc-shadow-strength)));
      padding: 4px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .wb-map-search-row {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 7px;
      border-radius: 6px;
      cursor: pointer;

      &:hover {
        background: rgba(var(--rc-ink-rgb), 0.08);
      }
    }
    .wb-map-search-info {
      flex: 1;
      min-width: 0;
    }
    .wb-map-search-name {
      font-size: 12px;
      color: var(--rc-ink, #EEF3FA);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wb-map-search-addr {
      font-size: 10.5px;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.58);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wb-map-search-pin {
      flex-shrink: 0;
      height: 22px;
      padding: 0 7px;
      border-radius: 5px;
      border: 1px solid rgba(96, 165, 250, 0.4);
      background: rgba(59, 130, 246, 0.2);
      color: var(--rc-link, #93C5FD);
      font-size: 10.5px;
      cursor: pointer;

      &:hover {
        background: rgba(59, 130, 246, 0.4);
        color: var(--rc-ink, #FFFFFF);
      }
    }

    /* Active Drawing Banner (sits cleanly above bottom toolbar) */
    .wb-map-draw-banner {
      position: absolute;
      left: 50%;
      bottom: 48px;
      transform: translateX(-50%);
      z-index: 16;
      padding: 5px 8px;
      border-radius: 8px;
      background: rgba(var(--rc-layer-rgb, 20, 24, 32), 0.9);
      border: 1px solid rgba(96, 165, 250, 0.36);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      display: flex;
      align-items: center;
      gap: 6px;
      box-shadow: 0 6px 18px rgba(var(--rc-shadow-rgb), calc(0.36 * var(--rc-shadow-strength)));
    }
    .wb-map-draw-tip {
      font-size: 11px;
      color: var(--rc-ink, #DCE7F7);
      white-space: nowrap;
    }
    .wb-map-mini-btn {
      height: 22px;
      padding: 0 8px;
      border-radius: 5px;
      border: 1px solid rgba(var(--rc-ink-rgb), 0.14);
      background: rgba(var(--rc-ink-rgb), 0.08);
      color: var(--rc-ink, #E2E8F0);
      font-size: 11px;
      cursor: pointer;

      &.primary {
        background: #2563EB;
        border-color: #60A5FA;
        color: #FFFFFF;
      }

      &:disabled {
        opacity: 0.4;
        cursor: default;
      }
    }

    /* Selected Marker Editor Popover */
    .wb-map-mk-pop {
      position: absolute;
      right: 10px;
      bottom: 52px;
      z-index: 18;
      width: 224px;
      padding: 10px;
      border-radius: 10px;
      background: rgba(var(--rc-layer-rgb, 22, 26, 35), 0.94);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.15);
      box-shadow: 0 12px 28px rgba(var(--rc-shadow-rgb), calc(0.48 * var(--rc-shadow-strength)));
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .wb-map-mk-head {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--rc-ink, #E5EDF8);
    }
    .wb-map-mk-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .wb-map-pop-close {
      margin-left: auto;
      border: none;
      background: transparent;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.7);
      font-size: 15px;
      line-height: 1;
      cursor: pointer;
      padding: 0 2px;

      &:hover {
        color: var(--rc-ink, #FFFFFF);
      }
    }
    .wb-map-mk-input,
    .wb-map-mk-note {
      width: 100%;
      box-sizing: border-box;
      padding: 5px 8px;
      border-radius: 6px;
      border: 1px solid rgba(var(--rc-ink-rgb), 0.13);
      background: rgba(var(--rc-layer-rgb, 11, 14, 20), 0.65);
      color: var(--rc-text-primary);
      font-size: 12px;
      font-family: inherit;
      outline: none;
      resize: none;
      user-select: text;
      -webkit-user-select: text;

      &:focus {
        border-color: #60A5FA;
      }
    }
    .wb-map-mk-colors {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .wb-map-mk-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding-top: 2px;
      border-top: 1px solid rgba(var(--rc-ink-rgb), 0.07);
    }
    .wb-map-mk-coord {
      font-size: 10px;
      font-family: ui-monospace, "SF Mono", Menlo, monospace;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.56);
    }
    .wb-map-mk-del {
      border: none;
      border-radius: 5px;
      background: rgba(244, 63, 94, 0.16);
      color: var(--rc-negative, #FDA4AF);
      padding: 2px 8px;
      font-size: 11px;
      cursor: pointer;

      &:hover {
        background: rgba(244, 63, 94, 0.3);
        color: var(--rc-ink, #FFE4E6);
      }
    }

    /* Annotations Side Drawer */
    .wb-map-drawer {
      position: absolute;
      top: 46px;
      right: 10px;
      bottom: 52px;
      z-index: 19;
      width: 214px;
      max-width: calc(100% - 20px);
      border-radius: 10px;
      background: rgba(var(--rc-layer-rgb, 20, 24, 33), 0.94);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.14);
      box-shadow: 0 12px 28px rgba(var(--rc-shadow-rgb), calc(0.48 * var(--rc-shadow-strength)));
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .wb-map-drawer-head {
      padding: 7px 8px 7px 9px;
      border-bottom: 1px solid rgba(var(--rc-ink-rgb), 0.08);
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--rc-ink, #E2E8F0);
    }
    .wb-map-drawer-title {
      flex: 1;
      min-width: 0;
      border: none;
      border-radius: 4px;
      background: transparent;
      padding: 2px 4px;
      color: var(--rc-ink, #EEF3FA);
      font-size: 12px;
      font-weight: 600;
      outline: none;
      user-select: text;
      -webkit-user-select: text;

      &:hover,
      &:focus {
        background: rgba(var(--rc-ink-rgb), 0.08);
      }
    }
    .wb-map-drawer-cnt {
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(59, 130, 246, 0.22);
      color: var(--rc-link, #93C5FD);
      font-size: 10px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }
    .wb-map-drawer-list {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 5px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .wb-map-drawer-item {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 6px 7px;
      border-radius: 7px;
      cursor: pointer;

      &:hover {
        background: rgba(var(--rc-ink-rgb), 0.07);
      }

      &.active {
        background: rgba(59, 130, 246, 0.22);
      }
    }
    .wb-map-drawer-num {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      color: var(--rc-ink, #FFFFFF);
      font-size: 10px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .wb-map-drawer-shape {
      width: 14px;
      height: 14px;
      border-radius: 3px;
      border: 2px solid #3B82F6;
      flex-shrink: 0;
      box-sizing: border-box;
    }
    .wb-map-drawer-info {
      flex: 1;
      min-width: 0;
    }
    .wb-map-drawer-name {
      font-size: 12px;
      color: var(--rc-ink, #EEF3FA);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wb-map-drawer-sub {
      font-size: 10.5px;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.58);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wb-map-drawer-del {
      border: none;
      background: transparent;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.55);
      font-size: 14px;
      cursor: pointer;
      padding: 0 3px;

      &:hover {
        color: var(--rc-negative, #FDA4AF);
      }
    }
    .wb-map-drawer-empty {
      padding: 16px 10px;
      text-align: center;
      font-size: 11.5px;
      line-height: 1.55;
      color: rgba(var(--rc-dim-rgb, 186, 200, 220), 0.56);
    }

    /* Bottom Floating Annotation Toolbar */
    .wb-map-toolbar {
      position: absolute;
      left: 50%;
      bottom: 10px;
      transform: translateX(-50%);
      z-index: 17;
      max-width: calc(100% - 16px);
      padding: 4px 6px;
      border-radius: 10px;
      background: rgba(var(--rc-layer-rgb, 18, 22, 30), 0.9);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.14);
      box-shadow: 0 8px 24px rgba(var(--rc-shadow-rgb), calc(0.44 * var(--rc-shadow-strength)));
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      display: flex;
      align-items: center;
      gap: 3px;
      overflow-x: auto;
    }
    .wb-map-tbtn {
      height: 26px;
      padding: 0 8px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: rgba(var(--rc-dim-rgb, 214, 224, 240), 0.84);
      font-size: 11px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
      cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease;

      svg {
        width: 13px;
        height: 13px;
        flex-shrink: 0;
      }

      &:hover {
        background: rgba(var(--rc-ink-rgb), 0.09);
        color: var(--rc-ink, #FFFFFF);
      }

      &.active {
        background: rgba(59, 130, 246, 0.28);
        color: var(--rc-link, #93C5FD);
      }

      &.compact {
        padding: 0 7px;
      }
    }
    .wb-map-tsep {
      width: 1px;
      height: 16px;
      background: rgba(var(--rc-ink-rgb), 0.12);
      margin: 0 2px;
      flex-shrink: 0;
    }
    .wb-map-color-row {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 0 3px;
    }
    .wb-map-cswatch {
      width: 13px;
      height: 13px;
      padding: 0;
      border-radius: 50%;
      border: 1.5px solid rgba(var(--rc-ink-rgb), 0.28);
      cursor: pointer;
      flex-shrink: 0;
      transition: transform 0.12s ease, box-shadow 0.12s ease;

      &:hover {
        transform: scale(1.16);
      }

      &.active {
        border-color: var(--rc-line, #FFFFFF);
        box-shadow: 0 0 0 2px rgba(96, 165, 250, 0.55);
      }
    }
  `],
})
export class MapWidgetComponent
  implements WhiteboardWidgetComponent<MapNodeData>, AfterViewInit, OnChanges, OnDestroy
{
  @Input() node!: WhiteboardNode<MapNodeData>;
  @Input() selected = false;
  @Input() editing = false;

  @Output() dataChange = new EventEmitter<Partial<MapNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  @ViewChild('mapBodyRef', {static: true}) mapBodyRef!: ElementRef<HTMLDivElement>;
  @ViewChild('mapHostRef', {static: true}) mapHostRef!: ElementRef<HTMLDivElement>;
  @ViewChild('mapFrameRef') mapFrameRef?: ElementRef<HTMLIFrameElement>;

  readonly annotationColors = MAP_ANNOTATION_COLORS;

  sandboxFrameActive = false;
  loadingSdk = false;
  mapReady = false;
  needsConfig = false;
  showConfigForm = false;
  loadError = '';

  configKeyInput = '';
  configSecInput = '';
  configErr = '';
  savingConfig = false;

  drawTool: MapDrawTool = 'pan';
  activeColor = MAP_ANNOTATION_COLORS[0];
  draftPoints: Array<[number, number]> = [];
  selectedMarkerId: string | null = null;
  drawerOpen = false;

  searchQuery = '';
  searching = false;
  searchError = '';
  searchResults: SearchPlaceItem[] = [];

  private readonly bridgeToken = makeId('amap-bridge');
  private sandboxBooted = false;
  private activeSearchReqId = 0;
  private resizeObserver: ResizeObserver | null = null;
  private resizeRafId: number | null = null;
  private configSub?: Subscription;
  private destroyed = false;

  // Native non-passive listeners to stop whiteboard wheel/pinch bubbling in Interactive Mode
  private boundStopWheel = (e: WheelEvent) => {
    if (this.editing) {
      e.stopPropagation();
    }
  };
  private boundStopGesture = (e: Event) => {
    if (this.editing) {
      e.stopPropagation();
    }
  };
  private boundStopPointerDown = (e: PointerEvent) => {
    if (this.editing) {
      e.stopPropagation();
    }
  };
  private boundOnSandboxMessage = (e: MessageEvent) => this.handleSandboxMessage(e);

  constructor(
    private amapService: AmapService,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {}

  get data(): MapNodeData {
    return this.node?.data || ({} as MapNodeData);
  }

  get markers(): MapMarkerItem[] {
    return Array.isArray(this.data.markers) ? this.data.markers : [];
  }

  get paths(): MapPathItem[] {
    return Array.isArray(this.data.paths) ? this.data.paths : [];
  }

  get totalAnnotationCount(): number {
    return this.markers.length + this.paths.length;
  }

  get displayZoom(): number {
    const z = typeof this.data.zoom === 'number' ? this.data.zoom : 12;
    return Math.round(z * 10) / 10;
  }

  get selectedMarker(): MapMarkerItem | null {
    if (!this.selectedMarkerId) return null;
    return this.markers.find((m) => m.id === this.selectedMarkerId) || null;
  }

  get currentStyleLabel(): string {
    const found = MAP_STYLE_OPTIONS.find((s) => s.kind === (this.data.mapStyle || 'dark'));
    return this.i18n.t(found?.labelKey || 'whiteboard.map.style.dark');
  }

  get draftDistanceLabel(): string {
    if (this.draftPoints.length < 2) return '';
    const meters = computePathMeters(this.draftPoints, this.drawTool === 'polygon');
    return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`;
  }

  ngAfterViewInit(): void {
    const bodyEl = this.mapBodyRef.nativeElement;
    const hostEl = this.mapHostRef.nativeElement;

    this.zone.runOutsideAngular(() => {
      bodyEl.addEventListener('wheel', this.boundStopWheel, {passive: false});
      bodyEl.addEventListener('gesturestart', this.boundStopGesture, {passive: false} as any);
      bodyEl.addEventListener('gesturechange', this.boundStopGesture, {passive: false} as any);
      bodyEl.addEventListener('gestureend', this.boundStopGesture, {passive: false} as any);
      bodyEl.addEventListener('pointerdown', this.boundStopPointerDown);
      window.addEventListener('message', this.boundOnSandboxMessage);

      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => {
          if (!this.mapReady || this.resizeRafId !== null) return;
          this.resizeRafId = requestAnimationFrame(() => {
            this.resizeRafId = null;
            this.postToSandbox('resize', {});
          });
        });
        this.resizeObserver.observe(hostEl);
      }
    });

    this.configSub = this.amapService.config$.subscribe((cfg) => {
      this.configKeyInput = cfg.key;
      this.configSecInput = cfg.securityJsCode;
      if (cfg.key && (this.needsConfig || !this.mapReady)) {
        this.needsConfig = false;
        void this.initMap();
      }
      this.cdr.markForCheck();
    });

    void this.bootstrap();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['editing']) {
      if (!this.editing) {
        this.drawTool = 'pan';
        this.selectedMarkerId = null;
        this.draftPoints = [];
        this.clearSearchResults();
      }
      if (this.mapReady) {
        this.syncSandboxState();
      }
    }
    if (changes['node'] && this.mapReady) {
      this.syncSandboxState();
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.configSub?.unsubscribe();
    if (this.resizeRafId !== null) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('message', this.boundOnSandboxMessage);

    const bodyEl = this.mapBodyRef?.nativeElement;
    if (bodyEl) {
      bodyEl.removeEventListener('wheel', this.boundStopWheel);
      bodyEl.removeEventListener('gesturestart', this.boundStopGesture);
      bodyEl.removeEventListener('gesturechange', this.boundStopGesture);
      bodyEl.removeEventListener('gestureend', this.boundStopGesture);
      bodyEl.removeEventListener('pointerdown', this.boundStopPointerDown);
    }

    this.destroyMapInstance();
  }

  private async bootstrap(): Promise<void> {
    const cfg = await this.amapService.ensureConfig();
    if (this.destroyed) return;
    this.configKeyInput = cfg.key;
    this.configSecInput = cfg.securityJsCode;
    if (!cfg.key) {
      this.needsConfig = true;
      this.cdr.markForCheck();
      return;
    }
    await this.initMap();
  }

  private buildSandboxStatePayload() {
    return {
      center: this.validCenter(this.data.center),
      zoom: typeof this.data.zoom === 'number' ? this.data.zoom : 12,
      mapStyle: this.data.mapStyle || 'dark',
      showTraffic: Boolean(this.data.showTraffic),
      markers: this.markers,
      paths: this.paths,
      selectedMarkerId: this.selectedMarkerId,
      editing: this.editing,
      drawTool: this.drawTool,
      activeColor: this.activeColor,
      draftPoints: this.draftPoints,
    };
  }

  private postToSandbox(type: string, payload: any): void {
    const win = this.mapFrameRef?.nativeElement?.contentWindow;
    if (!win) return;
    try {
      win.postMessage({__racoonAmapHost: true, bridgeToken: this.bridgeToken, type, payload}, '*');
    } catch {
      // ignore
    }
  }

  private syncSandboxState(): void {
    if (!this.mapReady) return;
    this.postToSandbox('sync', this.buildSandboxStatePayload());
  }

  onSandboxFrameLoad(): void {
    this.sandboxBooted = true;
    const cfg = this.amapService.currentConfig;
    if (cfg.key && this.loadingSdk) {
      this.postToSandbox('init', {
        key: cfg.key,
        securityJsCode: cfg.securityJsCode || '',
        locale: this.i18n.current,
        state: this.buildSandboxStatePayload(),
      });
    }
  }

  private handleSandboxMessage(event: MessageEvent): void {
    const win = this.mapFrameRef?.nativeElement?.contentWindow;
    if (!win || event.source !== win) return;
    const msg = event.data;
    if (!msg || !msg.__racoonAmapSandbox) return;

    if (msg.type === 'boot') {
      this.sandboxBooted = true;
      const cfg = this.amapService.currentConfig;
      if (cfg.key && (this.loadingSdk || !this.mapReady)) {
        this.postToSandbox('init', {
          key: cfg.key,
          securityJsCode: cfg.securityJsCode || '',
          locale: this.i18n.current,
          state: this.buildSandboxStatePayload(),
        });
      }
      return;
    }
    if (msg.bridgeToken !== this.bridgeToken || this.destroyed) return;

    switch (msg.type) {
      case 'ready':
        this.zone.run(() => {
          this.mapReady = true;
          this.loadingSdk = false;
          this.loadError = '';
          this.syncSandboxState();
          this.cdr.markForCheck();
        });
        break;
      case 'error':
        this.zone.run(() => {
          this.loadingSdk = false;
          this.mapReady = false;
          this.loadError = String(msg.payload?.message || this.i18n.t('whiteboard.map.loadFailedDefault'));
          this.cdr.markForCheck();
        });
        break;
      case 'viewport': {
        const nextLng = Number(msg.payload?.lng);
        const nextLat = Number(msg.payload?.lat);
        const nextZoom = Number(msg.payload?.zoom);
        if (!Number.isFinite(nextLng) || !Number.isFinite(nextLat) || !Number.isFinite(nextZoom)) return;
        const prevCenter = this.validCenter(this.data.center);
        const prevZoom = typeof this.data.zoom === 'number' ? this.data.zoom : 12;
        if (
          Math.abs(nextLng - prevCenter[0]) < 1e-5 &&
          Math.abs(nextLat - prevCenter[1]) < 1e-5 &&
          Math.abs(nextZoom - prevZoom) < 0.04
        ) {
          return;
        }
        this.zone.run(() => {
          this.dataChange.emit({center: [nextLng, nextLat], zoom: nextZoom});
        });
        break;
      }
      case 'map_click': {
        if (!this.editing || !this.mapReady || this.drawTool === 'pan') return;
        const lng = Number(msg.payload?.lng);
        const lat = Number(msg.payload?.lat);
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
        this.zone.run(() => {
          if (this.drawTool === 'marker') {
            this.addMarkerAt(lng, lat);
          } else if (this.drawTool === 'polyline' || this.drawTool === 'polygon') {
            this.draftPoints = [...this.draftPoints, [lng, lat]];
            this.syncSandboxState();
            this.cdr.markForCheck();
          }
        });
        break;
      }
      case 'map_dblclick':
        if (!this.editing || !this.mapReady) return;
        if (this.drawTool === 'polyline' || this.drawTool === 'polygon') {
          this.zone.run(() => {
            const minPts = this.drawTool === 'polygon' ? 3 : 2;
            if (this.draftPoints.length >= minPts) {
              this.commitDraftPath();
            }
          });
        }
        break;
      case 'marker_click': {
        const id = String(msg.payload?.id || '');
        if (!id) return;
        this.zone.run(() => {
          if (!this.editing) {
            this.editingChange.emit(true);
          }
          this.selectedMarkerId = id;
          this.syncSandboxState();
          this.cdr.markForCheck();
        });
        break;
      }
      case 'marker_dragend': {
        const id = String(msg.payload?.id || '');
        const lng = Number(msg.payload?.lng);
        const lat = Number(msg.payload?.lat);
        if (!id || !Number.isFinite(lng) || !Number.isFinite(lat)) return;
        this.zone.run(() => {
          this.updateMarkerField(id, {lng, lat});
        });
        break;
      }
      case 'search_result': {
        if (msg.payload?.reqId !== this.activeSearchReqId) return;
        const errCode = String(msg.payload?.error || '');
        const items: SearchPlaceItem[] = Array.isArray(msg.payload?.items) ? msg.payload.items : [];
        let errText = '';
        if (errCode === 'error') {
          errText = this.amapService.currentConfig.securityJsCode
            ? this.i18n.t('whiteboard.map.searchErrMatch')
            : this.i18n.t('whiteboard.map.searchErrNoSec');
        } else if (errCode === 'empty') {
          errText = this.i18n.t('whiteboard.map.searchErrEmpty');
        } else if (errCode) {
          errText = errCode;
        }
        this.zone.run(() => {
          this.searching = false;
          this.searchResults = items;
          this.searchError = errText;
          this.cdr.markForCheck();
        });
        break;
      }
      case 'regeo_result': {
        const markerId = String(msg.payload?.markerId || '');
        const defaultTitle = String(msg.payload?.defaultTitle || '');
        const niceName = String(msg.payload?.name || '').trim();
        if (!markerId || !niceName) return;
        this.zone.run(() => {
          const cur = this.markers.find((m) => m.id === markerId);
          if (!cur || cur.title !== defaultTitle) return;
          const nextMarkers = this.markers.map((m) =>
            m.id === markerId ? {...m, title: niceName.slice(0, 28)} : m,
          );
          this.dataChange.emit({markers: nextMarkers});
          this.cdr.markForCheck();
        });
        break;
      }
    }
  }

  private async initMap(): Promise<void> {
    if (this.destroyed || this.loadingSdk) return;
    const cfg = await this.amapService.ensureConfig();
    if (this.destroyed) return;
    if (!cfg.key) {
      this.needsConfig = true;
      this.cdr.markForCheck();
      return;
    }

    this.loadingSdk = true;
    this.loadError = '';
    this.needsConfig = false;
    this.sandboxFrameActive = true;
    this.cdr.markForCheck();

    if (this.sandboxBooted && this.mapFrameRef?.nativeElement?.contentWindow) {
      this.postToSandbox('init', {
        key: cfg.key,
        securityJsCode: cfg.securityJsCode || '',
        locale: this.i18n.current,
        state: this.buildSandboxStatePayload(),
      });
    }
  }

  private destroyMapInstance(): void {
    this.postToSandbox('destroy', {});
    this.mapReady = false;
  }

  retryLoad(): void {
    this.loadError = '';
    this.sandboxBooted = false;
    this.sandboxFrameActive = false;
    this.cdr.markForCheck();
    requestAnimationFrame(() => {
      if (!this.destroyed) {
        void this.initMap();
      }
    });
  }

  // ==================== Config & Header Actions ====================

  onTitleInput(event: Event): void {
    this.dataChange.emit({title: (event.target as HTMLInputElement).value});
  }

  toggleInteractive(event: MouseEvent): void {
    event.stopPropagation();
    this.editingChange.emit(!this.editing);
  }

  toggleDrawer(event: MouseEvent): void {
    event.stopPropagation();
    this.drawerOpen = !this.drawerOpen;
    this.cdr.markForCheck();
  }

  toggleConfigForm(event: MouseEvent): void {
    event.stopPropagation();
    this.showConfigForm = !this.showConfigForm;
    this.configErr = '';
    const cfg = this.amapService.currentConfig;
    this.configKeyInput = cfg.key;
    this.configSecInput = cfg.securityJsCode;
    this.cdr.markForCheck();
  }

  openConfigForm(): void {
    this.showConfigForm = true;
    this.configErr = '';
    const cfg = this.amapService.currentConfig;
    this.configKeyInput = cfg.key;
    this.configSecInput = cfg.securityJsCode;
    this.cdr.markForCheck();
  }

  openAmapConsole(): void {
    void shell.open('https://console.amap.com/dev/key/app').catch(() => {
      window.open('https://console.amap.com/dev/key/app', '_blank', 'noopener,noreferrer');
    });
  }

  async saveInlineConfig(): Promise<void> {
    const key = this.configKeyInput.trim();
    const sec = this.configSecInput.trim();
    if (!key) {
      this.configErr = this.i18n.t('whiteboard.map.errEnterKey');
      this.cdr.markForCheck();
      return;
    }
    this.savingConfig = true;
    this.configErr = '';
    this.cdr.markForCheck();
    try {
      await this.amapService.saveConfig(key, sec);
      this.showConfigForm = false;
      this.needsConfig = false;
      this.destroyMapInstance();
      this.sandboxBooted = false;
      this.sandboxFrameActive = false;
      this.cdr.markForCheck();
      requestAnimationFrame(() => {
        if (!this.destroyed) {
          void this.initMap();
        }
      });
    } catch (err: any) {
      this.configErr = String(err?.message || err || this.i18n.t('whiteboard.map.errSaveFailed'));
    } finally {
      this.savingConfig = false;
      this.cdr.markForCheck();
    }
  }

  // ==================== Map Style & Layers ====================

  private validCenter(center?: [number, number]): [number, number] {
    if (
      Array.isArray(center) &&
      center.length === 2 &&
      Number.isFinite(center[0]) &&
      Number.isFinite(center[1])
    ) {
      return [center[0], center[1]];
    }
    return [116.397428, 39.90923];
  }

  private resolveAmapStyle(style: MapStyleKind): string {
    const found = MAP_STYLE_OPTIONS.find((s) => s.kind === style);
    return found?.amapStyle || 'amap://styles/dark';
  }

  cycleMapStyle(): void {
    const cur = this.data.mapStyle || 'dark';
    const idx = MAP_STYLE_OPTIONS.findIndex((s) => s.kind === cur);
    const next = MAP_STYLE_OPTIONS[(idx + 1) % MAP_STYLE_OPTIONS.length];
    this.dataChange.emit({mapStyle: next.kind});
  }

  toggleTraffic(): void {
    this.dataChange.emit({showTraffic: !this.data.showTraffic});
  }

  // ==================== Markers ====================

  setDrawTool(tool: MapDrawTool): void {
    if (this.drawTool !== tool) {
      this.draftPoints = [];
      this.drawTool = tool;
      if (tool !== 'pan') {
        this.selectedMarkerId = null;
      }
      this.syncSandboxState();
      this.cdr.markForCheck();
    }
  }

  private addMarkerAt(lng: number, lat: number, presetTitle?: string, presetNote?: string): void {
    const nextIdx = this.markers.length + 1;
    const defaultTitle = presetTitle?.trim() || this.i18n.t('whiteboard.map.markerIndexed', {index: nextIdx});
    const item: MapMarkerItem = {
      id: makeId('mk'),
      lng,
      lat,
      title: defaultTitle,
      note: presetNote || '',
      color: this.activeColor,
      createdAt: Date.now(),
    };
    const nextMarkers = [...this.markers, item];
    this.selectedMarkerId = item.id;
    this.dataChange.emit({markers: nextMarkers});
    this.cdr.markForCheck();

    // Auto-fill concise place name via reverse geocoding when user dropped a raw pin
    if (!presetTitle && this.amapService.currentConfig.securityJsCode) {
      this.postToSandbox('regeo', {markerId: item.id, defaultTitle, lng, lat});
    }
  }

  updateMarkerField(markerId: string, patch: Partial<MapMarkerItem>): void {
    const nextMarkers = this.markers.map((m) => (m.id === markerId ? {...m, ...patch} : m));
    this.dataChange.emit({markers: nextMarkers});
  }

  deleteMarker(markerId: string, event?: MouseEvent): void {
    event?.stopPropagation();
    if (this.selectedMarkerId === markerId) {
      this.selectedMarkerId = null;
    }
    const nextMarkers = this.markers.filter((m) => m.id !== markerId);
    this.dataChange.emit({markers: nextMarkers});
    this.cdr.markForCheck();
  }

  focusMarker(mk: MapMarkerItem): void {
    if (!this.mapReady) return;
    this.postToSandbox('focus_point', {lng: mk.lng, lat: mk.lat, minZoom: 14});
    if (this.editing) {
      this.selectedMarkerId = mk.id;
      this.syncSandboxState();
      this.cdr.markForCheck();
    }
  }

  // ==================== Polylines & Polygons ====================

  undoDraftPoint(): void {
    if (!this.draftPoints.length) return;
    this.draftPoints = this.draftPoints.slice(0, -1);
    this.syncSandboxState();
    this.cdr.markForCheck();
  }

  cancelDraftPath(): void {
    this.draftPoints = [];
    this.drawTool = 'pan';
    this.syncSandboxState();
    this.cdr.markForCheck();
  }

  commitDraftPath(): void {
    const isPoly = this.drawTool === 'polygon';
    const minPts = isPoly ? 3 : 2;
    if (this.draftPoints.length < minPts) return;

    const count = this.paths.filter((p) => p.kind === (isPoly ? 'polygon' : 'polyline')).length + 1;
    const item: MapPathItem = {
      id: makeId(isPoly ? 'pg' : 'pl'),
      kind: isPoly ? 'polygon' : 'polyline',
      title: isPoly
        ? this.i18n.t('whiteboard.map.areaIndexed', {index: count})
        : this.i18n.t('whiteboard.map.routeIndexed', {index: count}),
      color: this.activeColor,
      points: [...this.draftPoints],
      createdAt: Date.now(),
    };

    this.draftPoints = [];
    this.drawTool = 'pan';
    this.dataChange.emit({paths: [...this.paths, item]});
    this.syncSandboxState();
    this.cdr.markForCheck();
  }

  deletePath(pathId: string, event?: MouseEvent): void {
    event?.stopPropagation();
    const nextPaths = this.paths.filter((p) => p.id !== pathId);
    this.dataChange.emit({paths: nextPaths});
    this.cdr.markForCheck();
  }

  focusPath(pt: MapPathItem): void {
    if (!this.mapReady) return;
    this.postToSandbox('focus_path', {id: pt.id});
  }

  formatPathLength(pt: MapPathItem): string {
    const meters = computePathMeters(pt.points, pt.kind === 'polygon');
    return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`;
  }

  fitAllAnnotations(event?: MouseEvent): void {
    event?.stopPropagation();
    if (!this.mapReady) return;
    if (this.markers.length === 1 && this.paths.length === 0) {
      this.focusMarker(this.markers[0]);
      return;
    }
    this.postToSandbox('fit_all', {});
  }

  // ==================== Place Search ====================

  clearSearchResults(clearInput = false): void {
    this.searchResults = [];
    this.searchError = '';
    if (clearInput) {
      this.searchQuery = '';
    }
    this.cdr.markForCheck();
  }

  async runPlaceSearch(): Promise<void> {
    const q = this.searchQuery.trim();
    if (!q || !this.mapReady) return;

    this.searching = true;
    this.searchError = '';
    this.searchResults = [];
    const reqId = ++this.activeSearchReqId;
    this.cdr.markForCheck();

    this.postToSandbox('search', {reqId, query: q});
  }

  flyToSearchItem(item: SearchPlaceItem, dropPin: boolean, event?: MouseEvent): void {
    event?.stopPropagation();
    if (!this.mapReady) return;
    this.postToSandbox('focus_point', {lng: item.lng, lat: item.lat, minZoom: 15});
    if (dropPin) {
      this.addMarkerAt(item.lng, item.lat, item.name, item.address);
    }
    this.clearSearchResults(false);
  }
}
