import {Component, Input} from '@angular/core';

@Component({
  selector: 'vault-icon',
  templateUrl: 'vaultIcon.component.html',
  styleUrls: ['./vaultIcon.component.scss']
})
export class VaultIconComponent {
  @Input() name = '';
  @Input() size = 16;
}
