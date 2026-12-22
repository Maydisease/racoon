import {ChangeDetectionStrategy, Component, Input} from '@angular/core';
import {IconPackId} from '../theme.manifest';

/**
 * 设置页子项图标薄壳（骨肉分离）：
 * SettingComponent 只管分组结构与路由状态；图标风格由 ThemeManifest.iconPack 决定。
 */
@Component({
  selector: 'rc-theme-setting-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {style: 'display:contents'},
  template: `
    @if (iconPack === 'snow-comic') {
      <svg viewBox="0 0 22 22" fill="none" stroke="#466471" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        @switch (name) {
          @case ('appearance') {
            <circle cx="11" cy="11" r="8" fill="#fff6d8"/>
            <path d="M11 3a8 8 0 0 1 0 16Z" fill="#6792aa"/>
            <path d="M6 9a5 5 0 0 1 2-2.4" stroke="#d69549"/>
          }
          @case ('security') {
            <path d="M11 2.5q4 2.4 7.2 2.8V11q0 5-7.2 8.5Q3.8 16 3.8 11V5.3Q7 5 11 2.5Z" fill="#f2c77e" stroke="#936532"/>
            <path d="m7.8 10.6 2.2 2.3 4.4-4.7" stroke="#714a26" stroke-width="1.8"/>
          }
          @case ('llm') {
            <path d="M9.2 3.8q1.3 6 6.9 7.3-5.6 1-6.9 7.5-1.2-6.4-6.9-7.5 5.7-1.2 6.9-7.3Z" fill="#ffd277" stroke="#925a28"/>
            <path d="M16.8 2.5v5.2m-2.6-2.6h5.2m-2.6 10v3.6M15 17h3.6" stroke="#237567" stroke-width="1.75"/>
          }
          @case ('cloud_sync') {
            <path d="M6 16.8a4 4 0 0 1-.6-8 5.9 5.9 0 0 1 11.2.8 3.65 3.65 0 0 1-.2 7.2Z" fill="#add7e9" stroke="#497288"/>
            <path d="M7.8 9.6Q8.5 7 11.1 7" stroke="#fff"/>
          }
          @case ('backup') {
            <path d="M4.5 6v10c0 3.4 13 3.4 13 0V6" fill="#95c8b8" stroke="#31685d"/>
            <ellipse cx="11" cy="6" rx="6.5" ry="2.7" fill="#e8faf3" stroke="#31685d"/>
            <path d="M4.5 11c0 3.4 13 3.4 13 0" stroke="#31685d"/>
          }
          @case ('note_editor') {
            <rect x="3.5" y="3.5" width="14" height="15" rx="2" fill="#fffdf3"/>
            <path d="M7 7.5h6M7 11h3"/>
            <path d="m11 18 1-3.6 6-6 2.4 2.4-6 6Z" fill="#efac67" stroke="#925630"/>
          }
          @case ('md_reader') {
            <path d="M2 11Q11-1 20 11 11 23 2 11Z" fill="#fffdf8"/>
            <circle cx="11" cy="11" r="3.2" fill="#80b5ce"/>
            <circle cx="12" cy="10" r="1" fill="white" stroke="none"/>
          }
          @case ('note_audit') {
            <path d="M3.5 5.5h15m-15 5.5h15m-15 5.5h15"/>
            <circle cx="8" cy="5.5" r="2" fill="#8fcab7"/><circle cx="14" cy="11" r="2" fill="#ffd48a"/><circle cx="6" cy="16.5" r="2" fill="#8fcab7"/>
          }
          @case ('news') {
            <path d="M15 7h4v9q0 2-2 2h-2" fill="#a8c8d6"/>
            <path d="M3 4h12v12q0 2 2 2H5q-2 0-2-2Z" fill="#fff9e9"/>
            <path d="M6.4 8h5.2" stroke="#bd6043" stroke-width="2.2"/>
            <path d="M6.4 11.5h5m-5 3h3"/>
          }
          @case ('tags') {
            <path d="M3.5 4h8l8 8-7.5 7.5-8.5-8.6Z" stroke="#9b533a" fill="#eea17e"/>
            <circle cx="8" cy="8" r="1.5" stroke="#9b533a" fill="#fff9ed"/>
          }
          @case ('quick_sticky') {
            <path d="M3 4h15.5v9L13 18.5H3Z" fill="#ffe5a3" stroke="#956c3a"/>
            <path d="M13 18v-5h5" stroke="#956c3a"/><path d="M7 4h7" stroke="#73aa9d" stroke-width="3.4"/>
          }
          @case ('voice') {
            <rect x="7.6" y="2.5" width="6.8" height="10" rx="3.4" fill="#95c6d2"/>
            <path d="M4.5 10a6.5 6.5 0 0 0 13 0M11 17v2m-3 0h6"/>
          }
          @case ('amap') {
            <path d="M11 19.5s6.7-6.5 6.7-10.3a6.7 6.7 0 1 0-13.4 0c0 3.8 6.7 10.3 6.7 10.3Z" fill="#e99978" stroke="#994d36"/>
            <circle cx="11" cy="9" r="2.5" fill="#fffdf4" stroke="#994d36"/>
          }
          @case ('vault_browser') {
            <rect x="2.5" y="4" width="17" height="14" rx="2.5" fill="#f9fcfe"/>
            <path d="M3 8h16"/><path d="M6 11.5h6m-6 3h3" stroke="#428374"/>
          }
          @case ('about_app') {
            <circle cx="11" cy="11" r="8" fill="#b6dfd3" stroke="#306459"/>
            <path d="M11 10v5m0-8.4v.15" stroke="#24584e" stroke-width="2.2"/>
          }
        }
      </svg>
    } @else {
      @switch (name) {
        @case ('appearance') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.3"/>
            <path d="M8 2a6 6 0 0 1 0 12Z" fill="currentColor"/>
          </svg>
        }
        @case ('llm') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 2.2 9.4 6 13.2 7.4 9.4 8.8 8 12.6 6.6 8.8 2.8 7.4 6.6 6 8 2.2Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
            <circle cx="12.5" cy="3.4" r="1" fill="currentColor" />
          </svg>
        }
        @case ('cloud_sync') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M4.6 12.2h7.1a2.5 2.5 0 0 0 .4-4.96A3.7 3.7 0 0 0 5 6.3a2.8 2.8 0 0 0-.4 5.9Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
          </svg>
        }
        @case ('backup') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <ellipse cx="8" cy="4.2" rx="4.8" ry="1.8" stroke="currentColor" stroke-width="1.3" />
            <path d="M3.2 4.2v7.6c0 1 2.15 1.8 4.8 1.8s4.8-.8 4.8-1.8V4.2" stroke="currentColor" stroke-width="1.3" />
            <path d="M3.2 8c0 1 2.15 1.8 4.8 1.8s4.8-.8 4.8-1.8" stroke="currentColor" stroke-width="1.2" />
          </svg>
        }
        @case ('note_editor') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="2.4" y="2.6" width="11.2" height="4.4" rx="1" stroke="currentColor" stroke-width="1.3" />
            <path d="M2.4 10h11.2M2.4 13h7.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
          </svg>
        }
        @case ('md_reader') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2.5 8S4.6 4.2 8 4.2 13.5 8 13.5 8 11.4 11.8 8 11.8 2.5 8 2.5 8Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" />
            <circle cx="8" cy="8" r="1.7" stroke="currentColor" stroke-width="1.3" />
          </svg>
        }
        @case ('note_audit') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
            <circle cx="6" cy="4.5" r="1.5" fill="#191B20" stroke="currentColor" stroke-width="1.3" />
            <circle cx="10.5" cy="8" r="1.5" fill="#191B20" stroke="currentColor" stroke-width="1.3" />
            <circle cx="5.2" cy="11.5" r="1.5" fill="#191B20" stroke="currentColor" stroke-width="1.3" />
          </svg>
        }
        @case ('news') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="2.3" y="2.8" width="9.2" height="10.4" rx="1.4" stroke="currentColor" stroke-width="1.3" />
            <path d="M11.5 5.2h1.6a1 1 0 0 1 1 1v5.8a1.2 1.2 0 0 1-1.2 1.2h-1.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
            <path d="M4.6 5.6h4.6M4.6 8.2h4.6M4.6 10.6h2.8" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" />
          </svg>
        }
        @case ('tags') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2.8 8.3V3.8a1 1 0 0 1 1-1h4.5l5 5a1 1 0 0 1 0 1.4l-4.1 4.1a1 1 0 0 1-1.4 0l-5-5Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
            <circle cx="5.8" cy="5.8" r="1" fill="currentColor" />
          </svg>
        }
        @case ('quick_sticky') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 3.2A1.2 1.2 0 0 1 4.2 2h7.6A1.2 1.2 0 0 1 13 3.2V10l-3.2 3.2H4.2A1.2 1.2 0 0 1 3 12V3.2Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
            <path d="M9.8 13.2V10H13" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
          </svg>
        }
        @case ('voice') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="5.8" y="2.2" width="4.4" height="7" rx="2.2" stroke="currentColor" stroke-width="1.35" />
            <path d="M3.6 7.8a4.4 4.4 0 0 0 8.8 0M8 12.2v2M6 14.2h4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
          </svg>
        }
        @case ('amap') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 13.8s4.2-3.6 4.2-7a4.2 4.2 0 1 0-8.4 0c0 3.4 4.2 7 4.2 7Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" />
            <circle cx="8" cy="6.8" r="1.45" stroke="currentColor" stroke-width="1.3" />
          </svg>
        }
        @case ('security') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 2.2 13 4.2v3.6c0 3.1-2.1 5.1-5 6.1-2.9-1-5-3-5-6.1V4.2L8 2.2Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
            <path d="M6 8.2l1.4 1.4L10.3 6.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        }
        @case ('about_app') {
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true">
            <circle cx="8" cy="8" r="5.6"/>
            <path d="M8 7.3v3.3M8 5.1v.3"/>
          </svg>
        }
        @case ('vault_browser') {
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="5.6" stroke="currentColor" stroke-width="1.3" />
            <circle cx="8" cy="8" r="2.1" stroke="currentColor" stroke-width="1.3" />
            <path d="M8 5.9h5.1M6.2 9.1 3.6 4.6M9.8 9.1l-2.5 4.4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
          </svg>
        }
      }
    }
  `,
})
export class ThemeSettingIconComponent {
  @Input({required: true}) name = '';
  @Input({required: true}) iconPack: IconPackId = 'line';
}
