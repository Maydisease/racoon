import {Component, Input} from '@angular/core';
import {Strength} from "../vault.api";

const LABELS = ['很弱', '弱', '一般', '强', '很强'];

@Component({
  selector: 'vault-strength',
  templateUrl: 'strength.component.html',
  styleUrls: ['./strength.component.scss']
})
export class StrengthComponent {
  @Input() strength: Strength | null = null;
  @Input() detailed = true;

  public readonly segments = [1, 2, 3, 4];

  get label(): string {
    return this.strength ? LABELS[this.strength.score] ?? '' : '';
  }
}
