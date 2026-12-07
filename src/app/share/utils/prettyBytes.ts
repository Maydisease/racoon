'use strict';
// @ts-ignore
const BYTE_UNITS = [
  'B',
  'kB',
  'MB',
  'GB',
  'TB',
  'PB',
  'EB',
  'ZB',
  'YB'
];

const BIBYTE_UNITS = [
  'B',
  'kiB',
  'MiB',
  'GiB',
  'TiB',
  'PiB',
  'EiB',
  'ZiB',
  'YiB'
];

const BIT_UNITS = [
  'b',
  'kbit',
  'Mbit',
  'Gbit',
  'Tbit',
  'Pbit',
  'Ebit',
  'Zbit',
  'Ybit'
];

const BIBIT_UNITS = [
  'b',
  'kibit',
  'Mibit',
  'Gibit',
  'Tibit',
  'Pibit',
  'Eibit',
  'Zibit',
  'Yibit'
];

/*
 Formats the given number using `Number#toLocaleString`.
 - If locale is a string, the value is expected to be a locale-key (for example: `de`).
 - If locale is true, the system default locale is used for translation.
 - If no value for locale is specified, the number is returned unmodified.
 */
const toLocaleString = (num: number, locale: any) => {
  let result: any = num;
  if (typeof locale === 'string') {
    result = num.toLocaleString(locale);
  } else if (locale === true) {
    result = num.toLocaleString();
  }

  return result;
};

const prettyBytes = (num: number, options: any) => {
  if (!Number.isFinite(num)) {
    throw new TypeError(`Expected a finite number, got ${typeof num}: ${num}`);
  }

  options = Object.assign({
    bits: false,
    binary: false
  }, options);
  const UNITS = options.bits ?
    (options.binary ? BIBIT_UNITS : BIT_UNITS) :
    (options.binary ? BIBYTE_UNITS : BYTE_UNITS);

  if (options.signed && num === 0) {
    return ' 0 ' + UNITS[0];
  }

  const isNegative = num < 0;
  const prefix = isNegative ? '-' : (options.signed ? '+' : '');

  if (isNegative) {
    num = -num;
  }

  let numberString = '';
  if (num < 1) {
    numberString = toLocaleString(num, options.locale);
    return prefix + numberString + ' ' + UNITS[0];
  }

  const exponent = Math.min(Math.floor(options.binary ? Math.log(num) / Math.log(1024) : Math.log10(num) / 3), UNITS.length - 1);
  num = Number((num / Math.pow(options.binary ? 1024 : 1000, exponent)).toPrecision(3));
  numberString = toLocaleString(num, options.locale);

  const unit = UNITS[exponent];

  return prefix + numberString + ' ' + unit;
};


export {
  toLocaleString,
  prettyBytes
};
