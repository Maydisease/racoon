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

    const normalizedMs =
      value >= 1_000_000_000 && value < 100_000_000_000 ? value * 1000 : value;

    let date = '';
    const dateFnsLocale = DATE_FNS_LOCALES[loc] ?? zhCN;

    if (f === 'localUTC') {
      date = new Date(normalizedMs).toLocaleString(toIntlLocale(loc));
    } else if (f === 'distance') {
      date = formatDistanceToNow(normalizedMs, {addSuffix: true, locale: dateFnsLocale});
    } else {
      date = format(new Date(normalizedMs), f, {locale: dateFnsLocale});
    }

    this.lastLocale = loc;
    this.lastValue = value;
    this.lastFormat = f;
    this.lastResult = date;
    return date;
  }
}
