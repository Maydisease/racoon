import {ChangeDetectorRef, Component, EventEmitter, Output, inject} from '@angular/core';
import {LiquidGlassScene} from '../../../share/components/liquidGlass/liquid-glass.component';
import {GlassParams} from '../../../share/components/liquidGlass/liquid-glass-renderer';

@Component({
  selector: 'vault-glass-debug',
  standalone: true,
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
  readonly controls = [
    {key: 'blur', label: '模糊度', min: 0, max: 64, unit: ''},
    {key: 'bend', label: '折射强度', min: 0, max: 120, unit: ''},
    {key: 'tint', label: '玻璃亮度', min: 0, max: 100, unit: '%'},
    {key: 'rim', label: '强度', min: 0, max: 200, unit: '%'},
    {key: 'width', label: '宽度', min: 1, max: 32, unit: ' px'},
    {key: 'angle', label: '光源方向', min: 0, max: 360, unit: '°'},
  ] as const;
  open = false;
  params = this.initial;
  json = JSON.stringify(this.params, null, 2);
  copyLabel = '复制';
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
    this.copyLabel = '复制';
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
      this.copyLabel = '已复制';
    } catch {
      if (!output.isConnected || this.json !== text) return;
      const range = document.createRange();
      range.selectNodeContents(output);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      this.copyLabel = '按 ⌘C 复制';
    }
    this.changes.detectChanges();
  }
}
