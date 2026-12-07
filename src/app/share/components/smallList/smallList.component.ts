import {Component, Input, OnInit} from '@angular/core';

export namespace SmallList {

  export interface DataSourceItem {
    [key: string]: any
  }

  export interface ColumnItem {
    id?: number | string;
    dataIndex: string;
    title: string;
  }

  export interface ActionItem<T = any> {
    label: string;
    secTip?: string;
    icon?: string;
    handle: (record: T) => void
  }
}


@Component({
  selector: 'app-small-list',
  templateUrl: 'smallList.component.html',
  styleUrls: ['smallList.component.scss']
})
export class SmallListComponent implements OnInit {

  @Input('dataSource') public dataSource: SmallList.DataSourceItem[] = [];
  @Input('columns') public columns: SmallList.ColumnItem[] = [];
  @Input('actions') public actions: (SmallList.ActionItem)[] = [];

  constructor() {
  }

  ngOnInit() {
  }

  protected readonly Object = Object;

  confirmHandle(handle: (record: any) => void, record: any) {
    handle(record);
  }

}
