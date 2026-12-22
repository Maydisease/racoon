import {ChangeDetectionStrategy, Component, Input} from '@angular/core';
import {IconPackId} from '../theme.manifest';

/**
 * 主导航模块图标薄壳（骨肉分离）：
 * AppComponent 只管模块顺序、未读态与拖拽；图标形态完全由 ThemeManifest.iconPack 决定。
 */
@Component({
  selector: 'rc-theme-rail-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {style: 'display:contents'},
  template: `
    @if (iconPack === 'snow-comic') {
      <svg class="rail-svg snow-glyph" viewBox="0 0 28 28" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        @switch (modId) {
          @case ('note') {
            <defs>
              <linearGradient id="snow-cover" x2=".3" y2="1">
                <stop stop-color="#66a899"/><stop offset="1" stop-color="#256960"/>
              </linearGradient>
            </defs>
            <rect x="5" y="3.5" width="18" height="21" rx="3.5" fill="#fffcf3" stroke="#205950" stroke-width="1.6"/>
            <path d="M5 21.7V7a3.5 3.5 0 0 1 3.5-3.5H20a3 3 0 0 1 3 3V19H8.5Q5.5 19 5 21.7Z" fill="url(#snow-cover)" stroke="#225e55" stroke-width="1.4"/>
            <path d="M9 4.5V18M8.5 21.8H21" stroke="#173d40" stroke-opacity=".27"/>
            <path d="M12.4 9h7M12.4 12.4H17" stroke="#f5fff7" stroke-width="1.55"/>
            <path d="M16.5 19h3.8v7l-1.9-1.5-1.9 1.5Z" fill="#d07a4e"/>
          }
          @case ('whiteboard') {
            <rect x="3.5" y="4.5" width="21" height="17" rx="3.5" stroke="#4d6773" stroke-width="1.6" fill="#f9fcfe"/>
            <path d="M11 21.5 9 25m8-3.5 2 3.5" stroke="#4d6773" stroke-width="1.8"/>
            <rect x="7" y="8" width="8.5" height="8" rx="1.8" fill="#7dacc2" stroke="#507f9b" stroke-width="1.2"/>
            <circle cx="17.8" cy="14.8" r="3.8" fill="#efb28b" stroke="#b96946" stroke-width="1.2"/>
          }
          @case ('bookmark') {
            <path d="M9.5 4H20a2 2 0 0 1 2 2v16l-7-4-5.5 3Z" fill="#fff8ea" stroke="#996849" stroke-width="1.4" transform="rotate(8 15 13)"/>
            <path d="M6.5 6A2.5 2.5 0 0 1 9 3.5h8A2.5 2.5 0 0 1 19.5 6v18L13 19.8 6.5 24Z" fill="#d78463" stroke="#994d36" stroke-width="1.5"/>
            <path d="M10.2 8.7h5.6" stroke="#fff5e8" stroke-width="1.7"/>
          }
          @case ('transform') {
            <path d="m8.4 8.4-5.5 5.5 5.5 5.6M19.6 8.4l5.5 5.5-5.5 5.6" stroke="#446478" stroke-width="2.5"/>
            <path d="M16.3 5.5 11.7 22.5" stroke="#439282" stroke-width="2.6"/>
          }
          @case ('vault') {
            <path d="M14 3q4.7 3 9.2 3.5v6.4q0 8.1-9.2 12.1-9.2-4-9.2-12.1V6.5Q9.3 6 14 3Z" fill="#e7b966" stroke="#906733" stroke-width="1.6"/>
            <path d="M14 4v19.7Q5.7 20 5.7 13V7.2Q10 6.5 14 4Z" fill="#fff1b5" opacity=".45"/>
            <circle cx="14" cy="12.2" r="2.6" fill="#765227"/>
            <path d="M14 14v3.8" stroke="#765227" stroke-width="2.5"/>
          }
        }
      </svg>
    } @else {
      @switch (modId) {
        @case ('note') {
          <svg class="rail-svg" viewBox="0 0 24 24" aria-hidden="true">
            <rect class="tone-fill" x="5" y="3.5" width="14" height="17" rx="2.8"/>
            <path class="tone-band" d="M5 6.3A2.8 2.8 0 0 1 7.8 3.5h8.4A2.8 2.8 0 0 1 19 6.3V8.2H5V6.3Z"/>
            <rect class="tone-stroke" x="5" y="3.5" width="14" height="17" rx="2.8"/>
            <path class="tone-stroke" d="M5 8.2h14"/>
            <path class="tone-detail" d="M8.5 12h7M8.5 15.5h4.5"/>
          </svg>
        }
        @case ('whiteboard') {
          <svg class="rail-svg" viewBox="0 0 24 24" aria-hidden="true">
            <rect class="tone-fill" x="3.5" y="4.5" width="17" height="15" rx="3"/>
            <rect class="tone-band" x="6.25" y="7.25" width="5.5" height="5.5" rx="1.4"/>
            <rect class="tone-stroke" x="3.5" y="4.5" width="17" height="15" rx="3"/>
            <rect class="tone-detail" x="6.25" y="7.25" width="5.5" height="5.5" rx="1.4"/>
            <circle class="tone-detail" cx="15.5" cy="14.25" r="2.35"/>
            <path class="tone-detail" d="M11.75 10.5c1.6 0 2.55.75 2.9 1.75"/>
          </svg>
        }
        @case ('bookmark') {
          <svg class="rail-svg" viewBox="0 0 24 24" aria-hidden="true">
            <path class="tone-fill" d="M6.25 4.75A2.25 2.25 0 0 1 8.5 2.5h7a2.25 2.25 0 0 1 2.25 2.25V20.5L12 16.85 6.25 20.5V4.75Z"/>
            <path class="tone-band" d="M6.25 4.75A2.25 2.25 0 0 1 8.5 2.5h7a2.25 2.25 0 0 1 2.25 2.25V7.5H6.25V4.75Z"/>
            <path class="tone-stroke" d="M6.25 4.75A2.25 2.25 0 0 1 8.5 2.5h7a2.25 2.25 0 0 1 2.25 2.25V20.5L12 16.85 6.25 20.5V4.75Z"/>
            <path class="tone-detail" d="M9.25 9.25h5.5M9.25 12.25h3.5"/>
          </svg>
        }
        @case ('transform') {
          <svg class="rail-svg" viewBox="0 0 24 24" aria-hidden="true">
            <rect class="tone-fill" x="4.5" y="6.5" width="15" height="11" rx="3.25"/>
            <path class="tone-stroke" d="M4.5 11V9.75A3.25 3.25 0 0 1 7.75 6.5h10.5m-2.6-2.6 2.85 2.6-2.85 2.6"/>
            <path class="tone-detail" d="M19.5 13v1.25a3.25 3.25 0 0 1-3.25 3.25H5.75m2.6 2.6-2.85-2.6 2.85-2.6"/>
          </svg>
        }
        @case ('com') {
          <svg class="rail-svg" viewBox="0 0 24 24" aria-hidden="true">
            <rect class="tone-fill" x="4" y="4" width="6.5" height="6.5" rx="1.75"/>
            <rect class="tone-band" x="13.5" y="4" width="6.5" height="6.5" rx="1.75"/>
            <rect class="tone-fill" x="4" y="13.5" width="6.5" height="6.5" rx="1.75"/>
            <rect class="tone-fill" x="13.5" y="13.5" width="6.5" height="6.5" rx="1.75"/>
            <rect class="tone-stroke" x="4" y="4" width="6.5" height="6.5" rx="1.75"/>
            <rect class="tone-detail" x="13.5" y="4" width="6.5" height="6.5" rx="1.75"/>
            <rect class="tone-stroke" x="4" y="13.5" width="6.5" height="6.5" rx="1.75"/>
            <rect class="tone-stroke" x="13.5" y="13.5" width="6.5" height="6.5" rx="1.75"/>
          </svg>
        }
        @case ('vault') {
          <svg class="rail-svg" viewBox="0 0 24 24" aria-hidden="true">
            <path class="tone-detail" d="M8.25 10.5V7.5a3.75 3.75 0 0 1 7.5 0v3"/>
            <rect class="tone-fill" x="4.75" y="10.5" width="14.5" height="9.5" rx="2.5"/>
            <rect class="tone-stroke" x="4.75" y="10.5" width="14.5" height="9.5" rx="2.5"/>
            <circle class="tone-detail" cx="12" cy="14.65" r="1.05"/>
            <path class="tone-detail" d="M12 15.7v1.65"/>
          </svg>
        }
      }
    }
  `,
})
export class ThemeRailIconComponent {
  @Input({required: true}) modId = '';
  @Input({required: true}) iconPack: IconPackId = 'line';
}
