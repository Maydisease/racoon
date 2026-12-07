import {AfterViewInit, Component, ElementRef, EventEmitter, Input, Output, ViewChild} from '@angular/core';

@Component({
  selector: 'vault-secret-input',
  templateUrl: 'secretInput.component.html',
  styleUrls: ['./secretInput.component.scss']
})
export class SecretInputComponent implements AfterViewInit {
  @Input() value = '';
  @Input() inputId: string | null = null;
  @Input() placeholder = '';
  @Input() autofocus = false;
  @Input() disabled = false;
  @Input() plain = false;
  @Output() valueChange = new EventEmitter<string>();
  @Output() enter = new EventEmitter<void>();
  @ViewChild('inputRef', {static: true}) inputRef!: ElementRef<HTMLInputElement>;

  public visible = false;

  ngAfterViewInit() {
    if (this.autofocus) {
      setTimeout(() => this.focus());
    }
  }

  focus() {
    this.inputRef.nativeElement.focus();
  }
}
