import {Pipe, PipeTransform} from '@angular/core';
import {prettyBytes} from '../utils/prettyBytes';

@Pipe({
  name: 'prettyBytes'
})

export class PrettyBytesPipe implements PipeTransform {
  transform(value: number = 1): string {
    return prettyBytes(value || 1, {});
  }
}
