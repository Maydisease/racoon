import {
  Component,
  ContentChildren,
  Directive,
  EventEmitter,
  Input, OnChanges,
  OnInit,
  Output,
  QueryList,
  TemplateRef,
  SimpleChanges
} from '@angular/core';

export type TabsDataItem = {
  label: string;
  value: any;
}

export type TabsData = TabsDataItem[];

export type TabsChangeParams = { value: any, tab: TabsDataItem }

@Directive({
  selector: '[tab-content]'
})
export class TabsContentDirective {
  @Input() value!: any;

  constructor(public template: TemplateRef<any>) {
  }
}

@Component({
  selector: 'tabs',
  templateUrl: 'tabs.component.html',
  styleUrls: ['./tabs.component.scss']
})

export class TabsComponent implements OnInit, OnChanges {

  @Input('defaultValue') defaultValue: any;
  @Input('tabs') tabs: TabsData = [];
  @Input('size') size: "large" | "middle" | "small" = "middle";
  @Output('change') change = new EventEmitter<TabsChangeParams>();
  @ContentChildren(TabsContentDirective, {read: TabsContentDirective}) tabsContainers!: QueryList<TabsContentDirective>;

  public activeTab: any;

  constructor() {

  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['defaultValue'] && !changes['defaultValue'].firstChange) {
      this.activeTab = changes['defaultValue'].currentValue;
    }
  }

  selectTabHandle(tab: TabsDataItem) {
    this.activeTab = tab.value;
    this.change.emit({value: tab.value, tab});
  }

  shouldShow(container: TabsContentDirective): boolean {
    return container.value === this.activeTab;
  }

  ngOnInit() {
    this.activeTab = this.defaultValue;
  }
}
