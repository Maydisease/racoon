import {Component, Input} from '@angular/core';

export type AuditIconName =
  | 'sparkle'
  | 'brain'
  | 'trash'
  | 'note'
  | 'shield'
  | 'lock'
  | 'clock'
  | 'bolt'
  | 'refresh'
  | 'skip'
  | 'alert'
  | 'check'
  | 'check-circle'
  | 'target'
  | 'table'
  | 'terminal'
  | 'image'
  | 'list'
  | 'link'
  | 'scissors'
  | 'calendar'
  | 'book'
  | 'doc'
  | 'tag';

@Component({
  selector: 'audit-icon',
  template: `
    <svg
      class="audit-svg-ic"
      [attr.width]="size"
      [attr.height]="size"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.45"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      @switch (name) {
        @case ('sparkle') {
          <path d="M8 2.2 9.45 6.05 13.3 7.5 9.45 8.95 8 12.8 6.55 8.95 2.7 7.5 6.55 6.05 8 2.2Z"/>
          <path d="M12.6 2.4v2M11.6 3.4h2"/>
        }
        @case ('brain') {
          <path d="M6.2 3.2a2.1 2.1 0 0 0-3.6 1.5c0 .4.1.7.3 1a2.1 2.1 0 0 0-.7 3.7 2.1 2.1 0 0 0 2.5 3.1c.6.3 1.5.1 1.5-.7V3.2Z"/>
          <path d="M9.8 3.2a2.1 2.1 0 0 1 3.6 1.5c0 .4-.1.7-.3 1a2.1 2.1 0 0 1 .7 3.7 2.1 2.1 0 0 1-2.5 3.1c-.6.3-1.5.1-1.5-.7V3.2Z"/>
          <path d="M6.2 6.6h-1.4M9.8 6.6h1.4M6.2 9.8H4.6M9.8 9.8h1.6"/>
        }
        @case ('trash') {
          <path d="M3 4.5h10M6.2 2.8h3.6M4.4 4.5l.6 8.3a1.2 1.2 0 0 0 1.2 1.1h3.6a1.2 1.2 0 0 0 1.2-1.1l.6-8.3"/>
          <path d="M6.7 7.2v4.1M9.3 7.2v4.1"/>
        }
        @case ('note') {
          <path d="M11.3 2.7a1.45 1.45 0 0 1 2 2L6.2 11.8 3.3 12.5 4 9.6l7.3-6.9Z"/>
          <path d="M9.8 4.2 11.8 6.2"/>
        }
        @case ('shield') {
          <path d="M8 2.2 13 4.2v3.6c0 3.1-2.1 5.1-5 6.1-2.9-1-5-3-5-6.1V4.2L8 2.2Z"/>
          <path d="M5.8 8.1 7.3 9.6 10.4 6.5"/>
        }
        @case ('lock') {
          <rect x="3.5" y="7" width="9" height="6.5" rx="1.6"/>
          <path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"/>
          <circle cx="8" cy="10.2" r="0.8" fill="currentColor" stroke="none"/>
        }
        @case ('clock') {
          <circle cx="8" cy="8" r="5.6"/>
          <path d="M8 4.8v3.4l2.3 1.4"/>
        }
        @case ('bolt') {
          <path d="M9 1.9 3.6 8.7h4L7 14.1l5.4-6.8h-4L9 1.9Z"/>
        }
        @case ('refresh') {
          <path d="M13 4.6A5.5 5.5 0 0 0 3.5 5.7M3 11.4a5.5 5.5 0 0 0 9.5-1.1"/>
          <path d="M13 2.5v2.6h-2.6M3 13.5v-2.6h2.6"/>
        }
        @case ('skip') {
          <path d="M3.5 4.2 8.8 8l-5.3 3.8V4.2Z"/>
          <path d="M11.8 4.2v7.6"/>
        }
        @case ('alert') {
          <path d="M8 2.4 13.8 12.8a.9.9 0 0 1-.8 1.3H3a.9.9 0 0 1-.8-1.3L8 2.4Z"/>
          <path d="M8 6.4v3.1"/>
          <circle cx="8" cy="11.6" r="0.7" fill="currentColor" stroke="none"/>
        }
        @case ('check') {
          <path d="M3.2 8.4 6.4 11.6 12.8 4.8"/>
        }
        @case ('check-circle') {
          <circle cx="8" cy="8" r="5.7"/>
          <path d="M5.4 8.2 7.2 10 10.8 6.3"/>
        }
        @case ('target') {
          <circle cx="8" cy="8" r="5.6"/>
          <circle cx="8" cy="8" r="2.8"/>
          <circle cx="8" cy="8" r="0.8" fill="currentColor" stroke="none"/>
        }
        @case ('table') {
          <rect x="2.4" y="3" width="11.2" height="10" rx="1.6"/>
          <path d="M2.4 6.5h11.2M2.4 9.8h11.2M7 6.5V13"/>
        }
        @case ('terminal') {
          <rect x="2.2" y="3" width="11.6" height="10" rx="1.8"/>
          <path d="M4.8 6.4 6.9 8.2 4.8 10M8.2 10h2.8"/>
        }
        @case ('image') {
          <rect x="2.4" y="3" width="11.2" height="10" rx="1.8"/>
          <circle cx="5.7" cy="6.1" r="1" fill="currentColor" stroke="none"/>
          <path d="M3.4 11.6 6.4 8.6 8.6 10.5 10.4 8.8 12.6 11.6"/>
        }
        @case ('list') {
          <path d="M5.8 4.4h7.4M5.8 8h7.4M5.8 11.6h7.4"/>
          <circle cx="3.2" cy="4.4" r="0.75" fill="currentColor" stroke="none"/>
          <circle cx="3.2" cy="8" r="0.75" fill="currentColor" stroke="none"/>
          <circle cx="3.2" cy="11.6" r="0.75" fill="currentColor" stroke="none"/>
        }
        @case ('link') {
          <path d="M6.7 9.3a2.6 2.6 0 0 0 3.7 0l1.6-1.6a2.6 2.6 0 0 0-3.7-3.7l-.9.9"/>
          <path d="M9.3 6.7a2.6 2.6 0 0 0-3.7 0L4 8.3A2.6 2.6 0 0 0 7.7 12l.9-.9"/>
        }
        @case ('scissors') {
          <circle cx="4.8" cy="4.8" r="1.7"/>
          <circle cx="4.8" cy="11.2" r="1.7"/>
          <path d="M6.3 5.8 13.2 11M6.3 10.2 13.2 5"/>
        }
        @case ('calendar') {
          <rect x="2.5" y="3.6" width="11" height="9.8" rx="1.6"/>
          <path d="M5.2 2.2v2.4M10.8 2.2v2.4M2.5 6.8h11"/>
        }
        @case ('book') {
          <path d="M2.5 3.6h4a2 2 0 0 1 1.5.7 2 2 0 0 1 1.5-.7h4v9.2h-4a1.6 1.6 0 0 0-1.5.8 1.6 1.6 0 0 0-1.5-.8h-4V3.6Z"/>
          <path d="M8 4.3v9.2"/>
        }
        @case ('tag') {
          <path d="M2.8 7.8V3.5a.7.7 0 0 1 .7-.7h4.3l5.4 5.4a1 1 0 0 1 0 1.4l-3.6 3.6a1 1 0 0 1-1.4 0L2.8 7.8Z"/>
          <circle cx="5.6" cy="5.6" r="0.8" fill="currentColor" stroke="none"/>
        }
        @default {
          <path d="M4 2.4h5.2l2.8 2.8v8.4a.8.8 0 0 1-.8.8H4a.8.8 0 0 1-.8-.8V3.2a.8.8 0 0 1 .8-.8Z"/>
          <path d="M9.2 2.4v2.8H12M5.6 8.2h4.8M5.6 10.8h3.4"/>
        }
      }
    </svg>
  `,
  styles: [`
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      line-height: 1;
      vertical-align: middle;
    }
    .audit-svg-ic {
      display: block;
    }
  `],
})
export class AuditIconComponent {
  @Input() name: AuditIconName | string = 'doc';
  @Input() size = 14;
}
