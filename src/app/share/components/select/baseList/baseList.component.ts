import {Component, EventEmitter, Input, OnInit, Output} from '@angular/core';

export type MenusItem = {
  name: string;
  code: any;
}

export type Menus = MenusItem[];

export type SelectMenus = Menus;

export type ChangeParams = { code: any, record: MenusItem, index: number };

@Component({
  selector: 'select-base-list',
  templateUrl: 'baseList.component.html',
  styleUrls: ['./baseList.component.scss']
})

export class BaseListComponent implements OnInit {

  @Input('data') data: Menus = [];
  @Input('activeCode') activeCode: any;
  @Input('injectEvent') injectEvent?: EventEmitter<ChangeParams>;
  change = new EventEmitter<ChangeParams>();

  constructor(
  ) {
  }

  ngOnInit() {
  }

  handle(item: MenusItem, index: number) {
    this.injectEvent?.emit({code: item.code, record: item, index});
  }
}
