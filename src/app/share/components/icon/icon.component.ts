import {Component, Input, OnInit} from '@angular/core';

@Component({
  selector: 'easy-icon',
  templateUrl: 'icon.component.html',
  styleUrls: ['icon.component.scss']
})

export class IconComponent implements OnInit {

  @Input('type') type!: string;
  @Input('size') size!: number;
  @Input('width') width!: number;
  @Input('height') height!: number;
  @Input('disabledAnime') disabledAnime!: boolean;
  @Input('class') classNames!: string;
  @Input('color') color?: string = "#999";
  @Input('autoColor') autoColor?: boolean = false;
  @Input('padding') padding!: number;
  @Input('active') active?: boolean;
  @Input('disable') disable: boolean = false;

  constructor() {
  }

  ngOnInit() {
  }

  get colorStyle() {

    let color = this.color || "#999999";

    if (this.active) {
      color = "#466FC2"
    }

    if (this.disable) {
      color = "#555555"
    }

    return color
  }
}
