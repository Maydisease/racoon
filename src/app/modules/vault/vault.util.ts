import {Strength, VaultApi} from "./vault.api";
import {getIntlLocale} from "../../share/i18n";

export interface PasswordChar {
  ch: string;
  kind: 'letter' | 'digit' | 'symbol';
}

export const MIN_MASTER_PASSWORD_LENGTH = 12;

const AVATAR_HUES = [212, 262, 340, 16, 38, 152, 186, 290];

export function hostOf(url: string): string {
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`).host || url;
  } catch {
    return url;
  }
}

export function avatarInitial(text: string): string {
  const first = [...text.trim()][0];
  return first ? first.toUpperCase() : '?';
}

export const CARD_COLORS = ['#3E76A8', '#7461A8', '#B2566F', '#B5694A', '#A9862F', '#4B9460', '#17868A', '#8E5A9E'];

export function paletteIndex(text: string): number {
  let hash = 0;
  for (const ch of text) {
    hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  }
  return hash % AVATAR_HUES.length;
}

export function avatarHue(text: string): number {
  return AVATAR_HUES[paletteIndex(text)];
}

export function cardColor(text: string): string {
  return CARD_COLORS[paletteIndex(text)];
}

export function avatarColor(text: string): string {
  return `hsl(${avatarHue(text)}, 42%, 40%)`;
}

let collatorLocale = '';
let collator = new Intl.Collator('zh-CN', {numeric: true, sensitivity: 'base'});

export function compareText(a: string, b: string): number {
  const loc = getIntlLocale();
  if (loc !== collatorLocale) {
    collatorLocale = loc;
    collator = new Intl.Collator(loc, {numeric: true, sensitivity: 'base'});
  }
  return collator.compare(a, b);
}

export function splitChars(value: string): PasswordChar[] {
  return [...value].map((ch) => ({
    ch,
    kind: /\d/.test(ch) ? 'digit' : /\p{L}/u.test(ch) ? 'letter' : 'symbol',
  }));
}

export function formatRecoveryKey(key: string): string[] {
  return key.split('-');
}

export class StrengthProbe {
  value: Strength | null = null;
  private timer: any = null;
  private sequence = 0;

  update(password: string) {
    clearTimeout(this.timer);
    const sequence = ++this.sequence;
    if (!password) {
      this.value = null;
      return;
    }
    this.timer = setTimeout(() => {
      VaultApi.passwordStrength(password).then((strength) => {
        if (sequence === this.sequence) {
          this.value = strength;
        }
      }).catch(() => {
      });
    }, 180);
  }

  cancel() {
    clearTimeout(this.timer);
    this.sequence++;
  }
}
