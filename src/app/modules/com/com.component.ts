import {Component, OnInit} from '@angular/core';
import {TabsData} from "../../share/components/tabs/tabs.component";
import {ChangeParams} from "../../share/components/select/baseList/baseList.component";

@Component({
  templateUrl: './com.component.html',
  styleUrls: ['./com.component.scss']
})

export class ComComponent implements OnInit {

  tabsData: TabsData = [
    {label: "AAA", value: 111},
    {label: "BBB", value: 222},
    {label: "CCC", value: 333},
    {label: "DDD", value: 444},
  ]

  selectChangeHandle(params: ChangeParams) {
    console.log('selectChangeHandle:params:', params);
  }

  constructor() {
  }

  ngOnInit() {
  }
}
