import {ChangeDetectionStrategy, Component, effect, ElementRef, inject, Input, viewChild} from '@angular/core';
import {I18nService} from '../../i18n';

// 各姿态用相同的曲线节点，SVG 在轮廓之间插值。双颊与额头共用下颌线。
const chin = {
  rest: 'C103 90 83 98 60 98 C37 98 17 90 12 75',
  crouch: 'C106 99 86 103 60 103 C34 103 14 99 6 87',
  leap: 'C91 88 79 99 60 99 C41 99 29 88 25 66',
};
const head = {
  rest: `M60 29 C82 29 96 40 101 58 Q103 64 108 67 L104 69 Q109 73 108 75 ${chin.rest} Q11 73 16 69 L12 67 Q17 64 19 58 C24 40 38 29 60 29Z`,
  crouch: `M60 61 C86 61 98 67 106 76 Q109 79 114 80 L110 83 Q115 85 114 87 ${chin.crouch} Q5 85 10 83 L6 80 Q11 79 14 76 C22 67 34 61 60 61Z`,
  leap: `M60 12 C80 12 90 28 91 50 Q92 56 95 59 L92 60 Q96 64 95 66 ${chin.leap} Q24 64 28 60 L25 59 Q28 56 29 50 C30 28 40 12 60 12Z`,
};
const cheeks = {
  rest: `M60 52 C70 52 76 40 91 52 Q99 58 104 70 L108 75 ${chin.rest} L16 70 Q21 58 29 52 C44 40 50 52 60 52Z`,
  crouch: `M60 73 C73 73 82 67 96 75 Q104 78 110 84 L114 87 ${chin.crouch} L10 84 Q16 78 24 75 C38 67 47 73 60 73Z`,
  leap: `M60 37 C69 37 75 26 85 40 Q90 48 92 61 L95 66 ${chin.leap} L28 61 Q30 48 35 40 C45 26 51 37 60 37Z`,
};
const ear = {
  rest: 'M22 54 C15 43 14 21 23 20 Q35 19 48 36Z',
  crouch: 'M15 80 C7 77 2 59 12 59 Q27 58 42 70Z',
  leap: 'M31 38 C28 23 29 5 36 5 Q45 5 52 22Z',
};

function poses({rest, crouch, leap}: typeof head): string {
  return [rest, rest, crouch, leap, rest, rest, crouch, rest, rest].join(';');
}

const openEye = 'M-7.5 0 C-7.5 -10 7.5 -10 7.5 0 C7.5 4 4 7.5 0 7.5 C-4 7.5 -7.5 4 -7.5 0Z';
const smilingEye = 'M-8 2 C-8 -8 8 -8 8 2 C8 6 4 0 0 0 C-4 0 -8 6 -8 2Z';
let nextBrushId = 0;

/** 同一枚浣熊标记用于整页、行内与操作按钮。短请求在淡入前结束即可。 */
@Component({
  selector: 'racoon-loader',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.page]': "mode === 'page'",
    '[class.action]': "mode === 'action'",
    '[attr.role]': "mode === 'action' ? null : 'status'",
    '[attr.aria-label]': "mode === 'action' ? null : resolvedLabel",
    '[attr.aria-hidden]': "mode === 'action' ? 'true' : null",
  },
  templateUrl: './loader.component.html',
  styleUrls: ['./loader.component.scss'],
})
export class LoaderComponent {
  @Input() mode: 'page' | 'inline' | 'action' = 'inline';
  @Input() label?: string;
  private readonly i18n = inject(I18nService);

  protected get resolvedLabel(): string {
    return this.label || this.i18n.t('common.loadingPlain');
  }

  // 各实例独立使用遮罩，多个按钮同时操作时不会共用第一枚 SVG 的时间轴。
  protected readonly brushId = 'racoon-brush-' + nextBrushId++;
  protected readonly cycle = '3s';
  protected readonly strokes = [
    {transform: 'translate(0 12) skewY(-9)', times: '0;.13;.215;1'},
    {transform: 'translate(120 19) skewY(-10) scale(-1 1)', times: '0;.205;.29;1'},
    {transform: 'translate(0 66) skewY(-9)', times: '0;.28;.365;1'},
    {transform: 'translate(120 73) skewY(-10) scale(-1 1)', times: '0;.355;.44;1'},
  ];
  // 先上色，再压低、弹起、腾空、落地，最后回到原线稿。
  protected readonly times = '0;.46;.55;.62;.7;.745;.8;.875;1';
  protected readonly easing = '0 0 1 1;.55 0 .45 1;.45 0 .4 1;.23 .5 .33 1;0 0 1 1;.5 0 .65 1;.17 .76 .36 1;0 0 1 1';
  protected readonly rest = head.rest;
  protected readonly restCream = cheeks.rest;
  protected readonly restEar = ear.rest;
  protected readonly outline = poses(head);
  protected readonly cream = poses(cheeks);
  protected readonly ears = poses(ear);
  protected readonly patches = 'M0 -5 C-10 -5 -22 -24 -35 -10 Q-41 -4 -43 6 C-35 17 -21 21 -12 13 Q0 2 12 13 C21 21 35 17 43 6 Q41 -4 35 -10 C22 -24 10 -5 0 -5Z';
  protected readonly nose = 'M-6 10 C-6 6 6 6 6 10 Q6 13 0 16 Q-6 13 -6 10Z';
  protected readonly mouth = 'M-6 19 Q-4 23 0 19 Q4 23 6 19';
  protected readonly paw = 'M27 99 C27 86 46 85 46 98 Q46 105 36 105 Q27 105 27 99Z';
  protected readonly eye = openEye;
  protected readonly blink = [openEye, openEye, smilingEye, smilingEye, openEye, openEye, smilingEye, smilingEye, openEye, openEye].join(';');
  protected readonly sides = ['translate(0 0)', 'translate(120 0) scale(-1 1)'];

  private readonly art = viewChild<ElementRef<SVGSVGElement>>('art');

  constructor() {
    // CSS 的 animation: none 无法暂停 SVG 自己的时间轴。
    const system = matchMedia('(prefers-reduced-motion: reduce)');
    effect(onCleanup => {
      const svg = this.art()?.nativeElement;
      if (!svg) return;
      const sync = () => {
        if (system.matches) {
          svg.pauseAnimations();
          svg.setCurrentTime(0);
        } else if (svg.animationsPaused()) {
          svg.unpauseAnimations();
        }
      };
      sync();
      system.addEventListener('change', sync);
      onCleanup(() => system.removeEventListener('change', sync));
    });
  }
}
