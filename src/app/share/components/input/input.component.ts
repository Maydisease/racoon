import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  signal,
  SimpleChanges,
  ViewChild
} from '@angular/core';

@Component({
  selector: 'easy-input',
  templateUrl: 'input.component.html',
  styleUrls: ['./input.component.scss']
})

export class InputComponent implements OnInit, OnChanges {

  @ViewChild('inputRef', {static: true}) inputRef!: ElementRef<HTMLInputElement>;

  @Input('width') width?: number;
  @Input('defaultValue') defaultValue?: string;
  @Output('inputChange') change = new EventEmitter<string>();
  @Output('actionEvent') actionEvent = new EventEmitter<string>();
  @Input('actionText') actionText?: string;
  value = signal<string>('');
  len = signal<number>(0);
  isFocus = signal<boolean>(false);

  constructor() {
  }

  ngOnInit() {
    const inputElement = this.inputRef.nativeElement;
    inputElement.value = this.defaultValue || "";
    this.value.set(inputElement.value);
    this.len.set(inputElement.value?.length || 0);
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['defaultValue']) {
      const value = changes['defaultValue'].currentValue;
      this.value.set(value);
      this.len.set(value?.length || 0);
      this.inputRef.nativeElement.value = value;
    }
  }

  changeHandle($event: any) {
    let _value = ($event.target as HTMLInputElement).value;
    this.change.emit(_value);
    this.value.set(_value);
    this.len.set(_value.length);
  }

  actionEventHandle() {
    this.actionEvent.emit(this.value());
  }
}
