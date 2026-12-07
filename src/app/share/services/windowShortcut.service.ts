import {EventEmitter, Injectable} from '@angular/core';
import Mousetrap from 'mousetrap';

export enum SHORTCUT_KEY {
  COMMAND_F = 'command+f',
  SHIFT_COMMAND_F = 'shift+command+f',
  TAB = 'tab',
  COMMAND_E = 'command+e',
  CTRL_N = 'ctrl+n',
  COMMAND_BACKSLASH = 'command+\\',
  ESCAPE = 'escape',
}

@Injectable({providedIn: 'root'})
export class WindowShortcutService {

  public listenEvent = new EventEmitter<string>();

  constructor() {
    this.init();
  }

  listen(key: string, call: () => void) {
    Mousetrap.bind(key, function (_) {
      call();
    });
  }

  private isReaderOverlayOpen(): boolean {
    return !!document.querySelector('.md-reader-overlay-host');
  }

  init() {
    this.listen(SHORTCUT_KEY.COMMAND_E, async () => {
      if (this.isReaderOverlayOpen()) return;
      this.listenEvent.emit(SHORTCUT_KEY.COMMAND_E);
    });

    document.addEventListener('keydown', (e) => {
      if (this.isReaderOverlayOpen()) {
        return;
      }
      if (e.key === 'Tab' && document.activeElement && ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        this.listenEvent.emit(SHORTCUT_KEY.TAB);
      }
      if (e.ctrlKey && e.key === "n") {
        this.listenEvent.emit(SHORTCUT_KEY.CTRL_N);
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === '\\') {
        e.preventDefault();
        this.listenEvent.emit(SHORTCUT_KEY.COMMAND_BACKSLASH);
      }
      if (e.key === 'Escape') {
        const activeTag = document.activeElement?.tagName || '';
        const hasOverlay = !!document.querySelector('easy-dialog, context-menu, .cdk-overlay-pane, .img-lightbox-backdrop');
        if (!['INPUT', 'TEXTAREA'].includes(activeTag) && !hasOverlay) {
          this.listenEvent.emit(SHORTCUT_KEY.ESCAPE);
        }
      }
    });
  }

}
