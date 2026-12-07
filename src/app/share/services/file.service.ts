// @ts-ignore
import BMF from 'browser-md5-file';


import {Injectable} from '@angular/core';

@Injectable({providedIn: 'root'})
export class FileService {

  constructor() {
  }

  getHash(file: any): Promise<string> {
    return new Promise((resolve, reject) => {
      const bmf = new BMF();
      bmf.md5(
        file,
        (err: any, md5: any) => {
          resolve(md5);
        },
        (progress: any) => {
        },
      );
    })
  }
}
