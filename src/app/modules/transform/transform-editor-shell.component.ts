import {ChangeDetectionStrategy, Component} from '@angular/core';
import {LiquidGlassComponent} from '../../share/components/liquidGlass/liquid-glass.component';

/** Editor slots and opt-in configuration panels share the same glass surface. */
@Component({
  selector: 'div.tf-editor-shell, section.tf-config-card',
  standalone: true,
  imports: [LiquidGlassComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<racoon-liquid-glass><ng-content></ng-content></racoon-liquid-glass>',
  styleUrls: ['./transform-editor-shell.component.scss'],
})
export class TransformEditorShellComponent {}
