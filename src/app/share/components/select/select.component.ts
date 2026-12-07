import {
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  signal,
  ViewChild
} from '@angular/core';
import {BaseListComponent, ChangeParams, Menus, MenusItem} from "./baseList/baseList.component";
import {Subscription} from "rxjs";
import {ConnectionPositionPair} from "@angular/cdk/overlay";

@Component({
  selector: 'easy-select',
  templateUrl: 'select.component.html',
  styleUrls: ['./select.component.scss'],
})

export class SelectComponent implements OnInit, OnDestroy {

  @Input('data') data: Menus = [];
  @Input('defaultCode') defaultCode: any;
  @Output('change') change = new EventEmitter<ChangeParams>();
  @ViewChild('selectBaseList', {static: true}) selectBaseList: BaseListComponent | undefined;
  public injectEvent = new EventEmitter<ChangeParams>();
  public injectEventSubscription: Subscription | undefined;

  public isOpen = signal<boolean>(false);
  public name = signal<string>("");
  public code = signal<any>(null);

  positions: ConnectionPositionPair[] = [
    new ConnectionPositionPair(
      {
        originX: 'start',
        originY: 'bottom',
      },
      {
        overlayX: 'start',
        overlayY: 'top',
      },
      0,
      5
    ),
  ];

  constructor() {
  }

  ngOnInit() {
    const findItem = this.data.find((item) => item.code === this.defaultCode);
    if (findItem) {
      this.name.set(findItem.name);
    }

    this.injectEvent.subscribe((params) => {
      this.code.set(params.code);
      const findName = this.findMenuNameByCode(params.code);
      if (findName) {
        this.name.set(findName);
      }
      this.change.emit(params);
    })
  }

  findMenuNameByCode(code: string) {
    const findItem = this.data.find((item) => item.code === code);
    if (findItem) {
      return findItem.name;
    } else {
      return null;
    }
  }

  menuStateHandle(isOpen: boolean) {
    this.isOpen.set(isOpen);
  }

  ngOnDestroy() {
    this.injectEventSubscription?.unsubscribe();
  }

}
