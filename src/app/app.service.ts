import {EventEmitter, Injectable} from '@angular/core';

export enum MODULE_BAR_STATUS {
  CLOSE = 'close',
  OPEN = 'open'
}

@Injectable({providedIn: 'root'})
export class AppService {

  noteUnreadCount = 0;
  unreadEvent = new EventEmitter();
  isOpenModuleBar: MODULE_BAR_STATUS = MODULE_BAR_STATUS.OPEN;

  constructor() {
  }

  changeModuleBarStatus(status?: MODULE_BAR_STATUS) {
    if (status) {
      this.isOpenModuleBar = status;
    } else {
      if (this.isOpenModuleBar === MODULE_BAR_STATUS.CLOSE) {
        this.isOpenModuleBar = MODULE_BAR_STATUS.OPEN;
      } else {
        this.isOpenModuleBar = MODULE_BAR_STATUS.CLOSE;
      }
    }
  }
}
