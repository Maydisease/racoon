import {Component, OnInit} from '@angular/core';
import {ShortcutService} from "../../../configs/shortcut.config";

@Component({
  templateUrl: 'default.component.html',
  styleUrls: ['./default.component.scss']
})

export class DefaultComponent implements OnInit {
  constructor(
    public shortcutService: ShortcutService,
  ) {
  }

  ngOnInit() {
  }
}
