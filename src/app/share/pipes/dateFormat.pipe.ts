import {format, formatDistanceToNow} from 'date-fns';
import {enUS, zhCN, zhTW} from 'date-fns/locale';
import {Optional, Pipe, PipeTransform} from '@angular/core';
import {getActiveLocale, I18nService, LocaleId, toIntlLocale} from '../i18n';

const DATE_FNS_LOCALES = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  'en': enUS,
} as const;

@Pipe({
  name: 'dateFormat',
  pure: false,
})
export class DateFormatPipe implements PipeTransform {
  private lastLocale?: LocaleId;
  private lastValue?: number;
  private lastFormat?: string;
  private lastResult = '';

  constructor(@Optional() private readonly i18n?: I18nService) {}

  transform(value?: number, f: string = 'yyyy-MM-dd HH:ss:mm'): string {
    const loc = this.i18n ? this.i18n.locale() : getActiveLocale();

    if (!value) {
      return `${value}`;
    }

    if (loc === this.lastLocale && value === this.lastValue && f === this.lastFormat) {
      return this.lastResult;
    }

    let date = '';
    const dateFnsLocale = DATE_FNS_LOCALES[loc] ?? zhCN;

    if (f === 'localUTC') {
      date = new Date(value).toLocaleString(toIntlLocale(loc));
    } else if (f === 'distance') {
      date = formatDistanceToNow(value, {addSuffix: true, locale: dateFnsLocale});
    } else {
      date = format(new Date(value), f, {locale: dateFnsLocale});
    }

    this.lastLocale = loc;
    this.lastValue = value;
    this.lastFormat = f;
    this.lastResult = date;
    return date;
  }
}
