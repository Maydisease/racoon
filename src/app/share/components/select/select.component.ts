import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  signal,
  ViewChild
} from '@angular/core';
import {BaseListComponent, ChangeParams, Menus} from "./baseList/baseList.component";
import {Subscription} from "rxjs";
import {ConnectionPositionPair} from "@angular/cdk/overlay";
import {GlassButtonSize, GlassButtonTone} from "../glassView/glass-view.component";

@Component({
  selector: 'easy-select',
  templateUrl: 'select.component.html',
  styleUrls: ['./select.component.scss'],
})

export class SelectComponent implements OnInit, OnChanges, OnDestroy {

  @Input('data') data: Menus = [];
  @Input('defaultCode') defaultCode: any;
  @Input('size') size: GlassButtonSize = 'md';
  @Input('tone') tone: GlassButtonTone = 'default';
  @Input('disabled') disabled = false;
  @Output('change') change = new EventEmitter<ChangeParams>();
  @ViewChild('selectBaseList', {static: true}) selectBaseList: BaseListComponent | undefined;
  public injectEvent = new EventEmitter<ChangeParams>();
  public injectEventSubscription: Subscription | undefined;

  public isOpen = signal<boolean>(false);
  public name = signal<string>("");
  public code = signal<any>(null);

  positions: ConnectionPositionPair[] = [
    new ConnectionPositionPair(
      {originX: 'start', originY: 'bottom'},
      {overlayX: 'start', overlayY: 'top'},
      0,
      6
    ),
    new ConnectionPositionPair(
      {originX: 'end', originY: 'bottom'},
      {overlayX: 'end', overlayY: 'top'},
      0,
      6
    ),
    new ConnectionPositionPair(
      {originX: 'start', originY: 'top'},
      {overlayX: 'start', overlayY: 'bottom'},
      0,
      -6
    ),
    new ConnectionPositionPair(
      {originX: 'end', originY: 'top'},
      {overlayX: 'end', overlayY: 'bottom'},
      0,
      -6
    ),
  ];

  constructor() {
  }

  ngOnInit() {
    this.syncFromInputs();

    this.injectEventSubscription = this.injectEvent.subscribe((params) => {
      this.code.set(params.code);
      const findName = this.findMenuNameByCode(params.code);
      if (findName) {
        this.name.set(findName);
      }
      this.change.emit(params);
    });
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['defaultCode'] || changes['data']) {
      this.syncFromInputs();
    }
  }

  private syncFromInputs() {
    const targetCode = this.defaultCode;
    this.code.set(targetCode);
    const findItem = this.data?.find((item) => item.code === targetCode);
    if (findItem) {
      this.name.set(findItem.name);
    }
  }

  findMenuNameByCode(code: any) {
    const findItem = this.data.find((item) => item.code === code);
    return findItem ? findItem.name : null;
  }

  menuStateHandle(isOpen: boolean) {
    this.isOpen.set(isOpen);
  }

  ngOnDestroy() {
    this.injectEventSubscription?.unsubscribe();
  }

}
