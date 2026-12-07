import {Component, OnInit} from '@angular/core';
import {routers} from "./transform.module";

@Component({
  selector: '',
  templateUrl: 'transform.component.html',
  styleUrls: ['./transform.component.scss']
})

export class TransformComponent implements OnInit {

  public transformList = routers[0].children!.map((item) => {
    return {
      label: item.data!['title'],
      value: item.path
    }
  });

  ngOnInit() {
  }
}
