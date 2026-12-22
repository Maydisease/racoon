import {ChangeDetectorRef, Component, EventEmitter, Output, inject} from '@angular/core';
import {LiquidGlassScene} from '../../../share/components/liquidGlass/liquid-glass.component';
import {GlassParams} from '../../../share/components/liquidGlass/liquid-glass-renderer';
import {TPipe, TranslationKey} from '../../../share/i18n';

@Component({
  selector: 'vault-glass-debug',
  standalone: true,
  imports: [TPipe],
  templateUrl: './glass-debug.component.html',
  styleUrls: ['./glass-debug.component.scss'],
  host: {
    '[class.expanded]': 'open',
    '(keydown)': '$event.stopPropagation()',
    '(keydown.escape)': 'open = false',
  },
})
export class GlassDebugComponent {
  @Output() adjusted = new EventEmitter<GlassParams>();
  readonly scene = inject(LiquidGlassScene);
  private readonly changes = inject(ChangeDetectorRef);
  private readonly initial = this.scene.get();
  readonly controls: ReadonlyArray<{key: keyof GlassParams; labelKey: TranslationKey; min: number; max: number; unit: string}> = [
    {key: 'blur', labelKey: 'vault.glassDebug.blur', min: 0, max: 64, unit: ''},
    {key: 'bend', labelKey: 'vault.glassDebug.bend', min: 0, max: 120, unit: ''},
    {key: 'tint', labelKey: 'vault.glassDebug.tint', min: 0, max: 100, unit: '%'},
    {key: 'rim', labelKey: 'vault.glassDebug.rim', min: 0, max: 200, unit: '%'},
    {key: 'width', labelKey: 'vault.glassDebug.width', min: 1, max: 32, unit: ' px'},
    {key: 'angle', labelKey: 'vault.glassDebug.angle', min: 0, max: 360, unit: '°'},
  ];
  open = false;
  params = this.initial;
  json = JSON.stringify(this.params, null, 2);
  copyLabelKey: TranslationKey = 'common.copy';
  unavailable = false;

  change(key: keyof GlassParams, value: number): void {
    this.apply({...this.params, [key]: value});
  }

  reset(): void {
    this.apply(this.initial);
  }

  private apply(params: GlassParams): void {
    this.scene.set(params);
    this.params = params;
    this.json = JSON.stringify(params, null, 2);
    this.copyLabelKey = 'common.copy';
    this.adjusted.emit(params);
  }

  toggleRenderer(): void {
    const enable = this.scene.getRenderer() !== 'webgl';
    this.scene.setRenderer(enable ? 'webgl' : 'canvas');
    this.unavailable = enable && this.scene.getRenderer() !== 'webgl';
  }

  async copy(output: HTMLElement): Promise<void> {
    const text = this.json;
    try {
      await navigator.clipboard.writeText(text);
      if (!output.isConnected || this.json !== text) return;
      this.copyLabelKey = 'common.copied';
    } catch {
      if (!output.isConnected || this.json !== text) return;
      const range = document.createRange();
      range.selectNodeContents(output);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      this.copyLabelKey = 'vault.glassDebug.pressCmdC';
    }
    this.changes.detectChanges();
  }
}
