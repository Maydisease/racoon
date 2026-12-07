import {Component, Input, OnChanges, OnInit, SimpleChanges} from '@angular/core';

@Component({
  selector: 'tooltip',
  templateUrl: 'tooltip.component.html',
  styleUrls: ['./tooltip.component.scss']
})
export class TooltipComponent implements OnInit, OnChanges {

  @Input('text') text?: string = '';
  @Input() placement: 'top' | 'bottom' = 'bottom';
  @Input() arrowLeft: number | null = null;
  public contentList: string[] = [];

  ngOnInit() {
    this.format(this.text);
  }

  format(text?: string) {
    if (text && text.includes('\n')) {
      this.contentList = text.split('\n');
    } else {
      this.contentList = [text || ''];
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['text']) {
      this.format(changes['text'].currentValue);
    }
  }
}
