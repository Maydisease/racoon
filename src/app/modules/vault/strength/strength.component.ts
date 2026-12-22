import {Component, Input} from '@angular/core';
import {Strength} from "../vault.api";
import {TranslationKey} from "../../../share/i18n";

const LABEL_KEYS: readonly TranslationKey[] = [
  'vault.strength.veryWeak',
  'vault.strength.weak',
  'vault.strength.fair',
  'vault.strength.strong',
  'vault.strength.veryStrong',
];

@Component({
  selector: 'vault-strength',
  templateUrl: 'strength.component.html',
  styleUrls: ['./strength.component.scss']
})
export class StrengthComponent {
  @Input() strength: Strength | null = null;
  @Input() detailed = true;

  public readonly segments = [1, 2, 3, 4];

  get labelKey(): TranslationKey | '' {
    return this.strength ? LABEL_KEYS[this.strength.score] ?? '' : '';
  }
}
