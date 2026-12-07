import {Component, OnInit} from '@angular/core';
import {VaultService} from "./vault.service";

@Component({
  selector: 'vault',
  templateUrl: 'vault.component.html',
  styleUrls: ['./vault.component.scss']
})
export class VaultComponent implements OnInit {

  constructor(public vault: VaultService) {
  }

  ngOnInit() {
    void this.vault.refreshStatus(true);
  }
}
