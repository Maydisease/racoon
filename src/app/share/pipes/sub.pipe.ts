import {Pipe, PipeTransform} from '@angular/core';

@Pipe({
  name: 'sub'
})

export class SubPipe implements PipeTransform {
  transform(value: any, len = 50): any {
    if (value) {
      let dot = value.length > len ? '...' : '';
      value = `${value.substring(0, len)}${dot}`;
    }
    return value
  }
}
