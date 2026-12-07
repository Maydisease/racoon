import {EventEmitter, Injectable} from '@angular/core';
import Mark from 'mark.js';

export enum SEARCH_MODE {
  GLOBAL,
  CONTENT
}

@Injectable({providedIn: 'root'})
export class SearchPanelService {

  public keyword = '';
  public searchMode = SEARCH_MODE.GLOBAL;
  public isOpenSearchPanel = false;
  public findKeywordMarkCount = 0;
  public currentMatchIndex = 0;
  public searchContentEvent = new EventEmitter();
  public searchModeEvent = new EventEmitter();
  public searchStepEvent = new EventEmitter<1 | -1>();

  private previewMatchElements: HTMLElement[] = [];
  private isComposing = false;
  private contentSearchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
  }

  public compositionStartHandle() {
    this.isComposing = true;
  }

  public compositionEndHandle($event: CompositionEvent) {
    this.isComposing = false;
    this.searchHandle($event);
  }

  focusHandle($event: FocusEvent) {
    const element = $event.target as HTMLInputElement | undefined;
    if (element) {
      if (element.value.trim() && this.searchMode === SEARCH_MODE.GLOBAL) {
        this.isOpenSearchPanel = true;
      } else {
        this.isOpenSearchPanel = false;
      }
    }
  }

  public searchHandle($event: Event) {
    if (this.isComposing) {
      return;
    }
    const element = $event.target as HTMLInputElement | undefined;
    if (element) {
      const value = element.value;
      if (value.trim() && this.searchMode === SEARCH_MODE.GLOBAL) {
        this.isOpenSearchPanel = true;
      } else {
        this.isOpenSearchPanel = false;
      }

      this.keyword = value;
      this.currentMatchIndex = 0;

      if (this.searchMode === SEARCH_MODE.CONTENT) {
        this.clearContentSearchTimer();
        if (!value) {
          this.searchContentEvent.emit();
        } else {
          this.contentSearchTimer = setTimeout(() => {
            this.contentSearchTimer = null;
            this.searchContentEvent.emit();
          }, 90);
        }
      }
    }
  }

  private clearContentSearchTimer() {
    if (this.contentSearchTimer !== null) {
      clearTimeout(this.contentSearchTimer);
      this.contentSearchTimer = null;
    }
  }

  clearSearchKeyword() {
    this.clearContentSearchTimer();
    this.isComposing = false;
    this.keyword = '';
    this.findKeywordMarkCount = 0;
    this.currentMatchIndex = 0;
    this.previewMatchElements = [];
    this.isOpenSearchPanel = false;
    setTimeout(() => {
      this.searchContentEvent.emit();
    }, 60);
  }

  public changeSearchModeHandle(mode?: SEARCH_MODE) {
    this.clearContentSearchTimer();
    if (mode === undefined) {
      this.searchMode = this.searchMode === SEARCH_MODE.GLOBAL ? SEARCH_MODE.CONTENT : SEARCH_MODE.GLOBAL;
    } else {
      this.searchMode = mode;
    }

    this.currentMatchIndex = 0;
    if (this.searchMode === SEARCH_MODE.CONTENT) {
      this.isOpenSearchPanel = false;
      this.searchContentEvent.emit();
    } else {
      this.previewMatchElements = [];
      if (this.keyword.trim()) {
        this.isOpenSearchPanel = true;
      }
    }

    this.searchModeEvent.emit();
  }

  public stepMatch(delta: 1 | -1) {
    if (this.searchMode !== SEARCH_MODE.CONTENT || this.findKeywordMarkCount <= 0) {
      return;
    }
    this.currentMatchIndex =
      (this.currentMatchIndex + delta + this.findKeywordMarkCount) % this.findKeywordMarkCount;

    if (this.previewMatchElements.length === this.findKeywordMarkCount) {
      this.focusPreviewMatchAt(this.currentMatchIndex);
    }
    this.searchStepEvent.emit(delta);
  }

  private focusPreviewMatchAt(index: number) {
    for (let i = 0; i < this.previewMatchElements.length; i++) {
      this.previewMatchElements[i].classList.toggle('is-current', i === index);
    }
    const target = this.previewMatchElements[index];
    if (target) {
      target.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }

  public unSearchKeywordMark(markInstance: Mark | null, callback: () => void) {
    this.previewMatchElements = [];
    this.currentMatchIndex = 0;
    if (!markInstance) {
      return;
    }
    markInstance.unmark({
      element: 'span',
      className: 'search-keyword-highlight',
      exclude: ['.hljs-line-numbers', '.code-head-bar', '.code-fold-bar', '.doc-meta-row'],
      separateWordSearch: false,
      done: () => {
        this.findKeywordMarkCount = 0;
        callback();
      }
    });
  }

  setSearchKeywordMark(
    markInstance: Mark | null,
    callback: () => void,
    beforeScroll?: (matches: HTMLElement[]) => void,
  ) {
    if (!markInstance) {
      return;
    }

    this.findKeywordMarkCount = 0;
    this.currentMatchIndex = 0;
    const findElementList: HTMLElement[] = [];

    markInstance.mark(this.keyword, {
      element: 'span',
      className: 'search-keyword-highlight',
      exclude: ['.hljs-line-numbers', '.code-head-bar', '.code-fold-bar', '.doc-meta-row'],
      separateWordSearch: false,
      acrossElements: true,
      done: (count: number) => {
        this.findKeywordMarkCount = count;
        this.previewMatchElements = findElementList;

        // 先展开命中关键字的折叠代码块，再定位当前第 1 处命中项
        beforeScroll?.(findElementList);

        if (findElementList.length) {
          this.currentMatchIndex = 0;
          this.focusPreviewMatchAt(0);
        }

        callback();
      },
      each: (item: HTMLElement) => {
        findElementList.push(item);
      }
    });
  }
}
