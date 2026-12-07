import {Injectable} from '@angular/core';
import { listen } from '@tauri-apps/api/event';


@Injectable({providedIn: 'root'})
export class MainThreadEventService {

  constructor() {
    this.testEvent();
  }

  async testEvent() {
    console.log('testEvent');

  }
}
