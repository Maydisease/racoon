import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
} from '@angular/core';
import {CommonModule} from '@angular/common';
import {TPipe} from '../../../share/i18n';
import {WhiteboardAssetService} from '../whiteboard-asset.service';
import {StickyVoiceClip} from '../whiteboard.types';
import {formatVoiceDuration} from '../voice.service';

@Component({
  selector: 'wb-voice-clip-strip',
  standalone: true,
  imports: [CommonModule, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="vc-dots"
      [class.is-light]="lightSurface"
      (mousedown)="$event.stopPropagation()"
      (pointerdown)="$event.stopPropagation()"
      (dblclick)="$event.stopPropagation()"
      (wheel)="$event.stopPropagation()"
    >
      @for (entry of visibleClips; track entry.clip.assetId + '-' + entry.index) {
        <button
          type="button"
          class="vc-dot"
          [class.playing]="playingIndex === entry.index && !paused"
          [attr.title]="
            ((playingIndex === entry.index && !paused ? 'whiteboard.qs.voicePauseTip' : 'whiteboard.qs.voicePlayTip')
              | t:{dur: formatDur(entry.clip.durationMs)}) +
            (removable ? ('whiteboard.qs.voiceRightClickDel' | t) : '')
          "
          (click)="togglePlay(entry.index, entry.clip, $event)"
          (contextmenu)="onRemove(entry.index, $event)"
        ></button>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }
    .vc-dots {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      min-height: 14px;
    }
    .vc-dot {
      width: 8px;
      height: 8px;
      padding: 0;
      border-radius: 50%;
      border: 1px solid rgba(var(--rc-ink-rgb), 0.28);
      background: rgba(var(--rc-ink-rgb), 0.42);
      cursor: pointer;
      transition: background 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;

      &:hover {
        box-shadow: 0 0 0 2px rgba(147, 197, 253, 0.45);
        background: rgba(147, 197, 253, 0.92);
        border-color: rgba(191, 219, 254, 0.9);
      }

      &.playing {
        background: #60A5FA;
        border-color: #BFDBFE;
        animation: vcDotBlink 0.9s ease-in-out infinite;
      }
    }
    .vc-dots.is-light .vc-dot {
      border-color: var(--rc-line, rgba(15, 23, 42, 0.2));
      background: rgba(var(--rc-layer-rgb, 15, 23, 42), 0.28);

      &:hover {
        background: rgba(37, 99, 235, 0.85);
        border-color: rgba(59, 130, 246, 0.9);
      }

      &.playing {
        background: #2563EB;
        border-color: #93C5FD;
      }
    }
    @keyframes vcDotBlink {
      0%, 100% {
        opacity: 1;
        transform: scale(1.18);
        box-shadow: 0 0 0 0 rgba(96, 165, 250, 0.55);
      }
      50% {
        opacity: 0.42;
        transform: scale(0.95);
        box-shadow: 0 0 0 5px rgba(96, 165, 250, 0);
      }
    }
  `],
})
export class VoiceClipStripComponent implements OnDestroy {
  @Input() clips: StickyVoiceClip[] = [];
  @Input() removable = true;
  @Input() lightSurface = false;
  @Output() removeClip = new EventEmitter<number>();

  playingIndex = -1;
  paused = true;

  private audioEl: HTMLAudioElement | null = null;

  constructor(
    private assets: WhiteboardAssetService,
    private cdr: ChangeDetectorRef,
  ) {}

  get visibleClips(): Array<{clip: StickyVoiceClip; index: number}> {
    const start = Math.max(0, this.clips.length - 3);
    return this.clips.slice(start).map((clip, offset) => ({clip, index: start + offset}));
  }

  ngOnDestroy(): void {
    this.stopAudio();
  }

  formatDur(ms: number): string {
    return formatVoiceDuration(ms);
  }

  async togglePlay(index: number, clip: StickyVoiceClip, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    if (this.playingIndex === index && this.audioEl) {
      if (this.audioEl.paused) {
        this.paused = false;
        void this.audioEl.play();
      } else {
        this.paused = true;
        this.audioEl.pause();
      }
      this.cdr.markForCheck();
      return;
    }

    this.stopAudio();
    try {
      const url = await this.assets.resolveUrl(clip.assetId);
      const audio = new Audio(url);
      this.audioEl = audio;
      this.playingIndex = index;
      this.paused = false;

      audio.onended = () => {
        this.stopAudio();
        this.cdr.markForCheck();
      };
      audio.onerror = () => {
        this.stopAudio();
        this.cdr.markForCheck();
      };

      await audio.play();
      this.cdr.markForCheck();
    } catch {
      this.stopAudio();
      this.cdr.markForCheck();
    }
  }

  onRemove(index: number, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.removable) return;
    if (this.playingIndex === index) {
      this.stopAudio();
    }
    this.removeClip.emit(index);
  }

  private stopAudio(): void {
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.src = '';
      } catch {
        // ignore
      }
      this.audioEl = null;
    }
    this.playingIndex = -1;
    this.paused = true;
  }
}
