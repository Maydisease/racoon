import {inject, Pipe, PipeTransform} from '@angular/core';
import {I18nService} from './i18n.service';
import {LocaleId, TranslationParams} from './i18n.types';
import {TranslationKey} from './locales';
import {translateForLocale} from './i18n';

/**
 * Signal-backed translation pipe.
 * Reading `this.i18n.locale()` inside `transform` registers the host view (including OnPush)
 * as a reactive consumer in Angular 17, while O(1) memoization keeps repeated CD ticks zero-alloc.
 */
@Pipe({
  name: 't',
  standalone: true,
  pure: false,
})
export class TPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  private lastLocale?: LocaleId;
  private lastKey?: string;
  private lastParams?: TranslationParams;
  private lastParamsSig?: string;
  private lastResult = '';

  transform(
    key: TranslationKey | (string & {}) | null | undefined,
    params?: TranslationParams,
  ): string {
    const loc = this.i18n.locale();
    if (!key) return '';

    if (loc === this.lastLocale && key === this.lastKey) {
      if (!params && !this.lastParams) {
        return this.lastResult;
      }
      if (params === this.lastParams) {
        return this.lastResult;
      }
      if (params && this.lastParams) {
        const sig = serializeParams(params);
        if (sig === this.lastParamsSig) {
          return this.lastResult;
        }
        this.lastParams = params;
        this.lastParamsSig = sig;
        this.lastResult = translateForLocale(loc, key, params);
        return this.lastResult;
      }
    }

    this.lastLocale = loc;
    this.lastKey = key;
    this.lastParams = params;
    this.lastParamsSig = params ? serializeParams(params) : undefined;
    this.lastResult = translateForLocale(loc, key, params);
    return this.lastResult;
  }
}

function serializeParams(params: TranslationParams): string {
  let out = '';
  for (const k in params) {
    if (Object.prototype.hasOwnProperty.call(params, k)) {
      out += k + '=' + String(params[k]) + '\x1f';
    }
  }
  return out;
}
