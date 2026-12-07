import {format, formatDistanceToNow} from 'date-fns';
import {Pipe, PipeTransform} from '@angular/core';

@Pipe({name: 'dateFormat'})
export class DateFormatPipe implements PipeTransform {
  transform(value?: number, f: string = 'yyyy-MM-dd HH:ss:mm'): string {

    if(!value){
      return `${value}`;
    }

    let date = '';

    if (f === 'localUTC') {
      date = new Date(value).toLocaleString();
    } else if (f === "distance") {
      date = formatDistanceToNow(value, {addSuffix: true});
    } else {
      date = format(new Date(value), f);
    }


    return date;
  }
}
