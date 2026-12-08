import {Component, EventEmitter, HostListener, Input, OnChanges, Output, SimpleChanges} from '@angular/core';

export interface MenuDataItem {
  label: string;
  action: string;
  iconName?: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  divider?: boolean;
  checked?: boolean;
  handle: (data: any) => void;
}

@Component({
  selector: 'context-menu',
  templateUrl: 'contextMenu.component.html',
  styleUrls: ['contextMenu.component.scss'],
})
export class ContextMenuComponent implements OnChanges {

  @Input() menuData: MenuDataItem[] = [];
  @Input() externalActiveIndex: number | null = null;
  @Output() menuPanelCloseEvent = new EventEmitter();

  activeIndex: number | null = null;
  private keyboardNavigating = false;

  ngOnChanges(changes: SimpleChanges) {
    if (changes['externalActiveIndex'] || changes['menuData']) {
      if (this.externalActiveIndex !== null) {
        this.activeIndex = null;
      }
    }
  }

  get effectiveActiveIndex(): number | null {
    return this.activeIndex !== null ? this.activeIndex : this.externalActiveIndex;
  }

  get hasIcons(): boolean {
    return this.menuData.some(item => !!item.iconName);
  }

  @HostListener('keydown', ['$event'])
  onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
      this.keyboardNavigating = true;
    }
  }

  onItemEnter(index: number, item: MenuDataItem) {
    this.keyboardNavigating = false;
    this.activeIndex = item.disabled ? null : index;
  }

  onItemFocus(index: number, item: MenuDataItem) {
    if (this.keyboardNavigating && !item.disabled) {
      this.activeIndex = index;
    }
  }

  onMenuLeave() {
    this.keyboardNavigating = false;
    this.activeIndex = null;
  }
}
