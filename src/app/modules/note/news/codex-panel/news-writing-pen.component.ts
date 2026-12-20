import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, ViewChild,
} from '@angular/core';

const LOOP = { duration: 3240, iterations: Infinity };
const FRAMES = 162;
const COLUMNS = 9;
const INK_TOP = 23;
const INK_HEIGHT = 28;
const INK_WIDTH = 80;

// 每段依次标出「循环中的时刻、走过的弧长比例」。回锋减速，长捺加速，段间提笔不出墨。
const STROKES = [
  [[.025, 0], [.085, .44], [.102, .48], [.16, 1]],
  [[.205, 0], [.278, .122], [.305, .145], [.35, .227], [.365, .24], [.41, .32],
    [.50, .465], [.565, .57], [.642, .72], [.71, .865], [.765, 1]],
  [[.825, 0], [.845, .09], [.91, 1]],
] as const;

@Component({
  selector: 'racoon-news-writing-pen',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <svg #guide viewBox="0 0 116 54" fill="none" stroke="currentColor" stroke-linecap="round">
      <path d="M2 42 C8 39 16 28 17 27 C19 25 11 37 6 46" stroke-width="1.55"/>
      <path d="M6 34 C15 22 34 22 27 31 C24 35 17 36 14 36 C22 34 13 48 23 43
               Q26 41 30 36 C27 34 21 45 26 43 Q29 42 33 35 Q26 49 37 37
               C42 31 41 37 39 37 C43 31 36 35 35 40 C34 45 42 40 45 36
               C50 30 49 39 44 41 C39 43 43 33 47 34 Q49 36 53 35
               C59 30 57 38 53 40 C48 42 51 32 55 33 Q57 36 62 33
               L58 40 Q69 27 65 36 C61 44 73 33 77 33" stroke-width="1.26"/>
      <path d="M12 50 Q37 43 75 41" stroke-width=".98"/>
    </svg>
    <span><canvas #ink></canvas></span>
    <i #pen></i>`,
  styles: [`
    :host { display: block; position: relative; width: 116px; height: 54px; color: var(--red); }
    svg { display: block; width: 100%; height: 100%; }
    span { position: absolute; top: 23px; left: 0; height: 28px; width: 80px; overflow: hidden; }
    canvas { display: block; width: ${COLUMNS * INK_WIDTH}px; max-width: none; }
    @media (prefers-reduced-motion: no-preference) { svg { display: none; } }
    @media (prefers-reduced-motion: reduce) { span { display: none; } }
    i {
      position: absolute;
      top: -6px;
      left: 0;
      width: 48px;
      height: 12px;
      background: url('/assets/news-pen.svg') center / contain no-repeat;
      transform-origin: 0 50%;
      transform: translate(75px, 39px) rotate(-41deg);
    }
    i::before {
      content: "";
      position: absolute;
      inset: 6px 5px -3px 1px;
      background: radial-gradient(ellipse, #55301538, transparent 70%);
      transform-origin: left center;
      transform: rotate(8deg);
    }
  `],
})
export class NewsWritingPenComponent implements AfterViewInit, OnDestroy {
  @ViewChild('guide') private guide!: ElementRef<SVGSVGElement>;
  @ViewChild('ink') private ink!: ElementRef<HTMLCanvasElement>;
  @ViewChild('pen') private pen!: ElementRef<HTMLElement>;

  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private animations: Animation[] = [];

  ngAfterViewInit(): void {
    this.reducedMotion.addEventListener('change', this.syncMotion);
    this.syncMotion();
  }

  ngOnDestroy(): void {
    this.reducedMotion.removeEventListener('change', this.syncMotion);
    this.stop();
  }

  private stop(): void {
    this.animations.forEach(animation => animation.cancel());
    this.animations = [];
  }

  private syncMotion = (): void => {
    this.stop();
    if (this.reducedMotion.matches) return;

    // 笔尖与墨迹共用同一条曲线和同一时钟。仅挂载时采样，运笔期间不运行 JS。
    const ink = this.ink.nativeElement;
    // WKWebView 会为逐帧改变的 SVG 描边不断重绘。将墨迹预绘成帧表，只合成位移和透明度。
    const scale = Math.min(2, Math.ceil(devicePixelRatio));
    ink.width = INK_WIDTH * COLUMNS * scale;
    ink.height = INK_HEIGHT * Math.ceil(FRAMES / COLUMNS) * scale;
    const ctx = ink.getContext('2d')!;
    ctx.strokeStyle = getComputedStyle(ink).color;
    ctx.lineCap = 'round';
    const cell = (i: number) => [i % COLUMNS * INK_WIDTH, Math.floor(i / COLUMNS) * INK_HEIGHT];
    const frames: Keyframe[] = [];
    const pose = (offset: number, x: number, y: number, angle: number) => {
      frames.push({ offset, transform: `translate(${x}px, ${y}px) rotate(${angle}deg)` });
    };
    pose(0, 3, 38, -37);
    this.guide.nativeElement.querySelectorAll('path').forEach((path, index) => {
      if (index === 1) pose(.182, 4, 39, -37);
      if (index === 2) {
        pose(.78, 78, 30, -30);
        pose(.80, 43, 34, -31);
        pose(.815, 14, 45, -39);
      }
      const length = path.getTotalLength();
      const timing = STROKES[index];
      const stroke = new Path2D(path.getAttribute('d')!);
      ctx.lineWidth = Number(path.getAttribute('stroke-width'));
      ctx.setLineDash([length + 1]);
      let segment = 1;
      for (let frame = 0; frame < FRAMES; frame++) {
        const time = (frame + .5) / FRAMES;
        while (segment < timing.length - 1 && time > timing[segment][0]) segment++;
        const [start, from] = timing[segment - 1];
        const [end, to] = timing[segment];
        if (time >= start) {
          const distance = from + (to - from) * Math.min(1, (time - start) / (end - start));
          ctx.lineDashOffset = 1 + length * (1 - distance);
          const [x, y] = cell(frame);
          ctx.setTransform(scale, 0, 0, scale, scale * x, scale * (y - INK_TOP));
          ctx.stroke(stroke);
        }
      }
      for (let i = 1; i < timing.length; i++) {
        const [start, from] = timing[i - 1];
        const [end, to] = timing[i];
        const steps = Math.ceil((to - from) * length);
        for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
          const t = j / steps;
          const { x, y } = path.getPointAtLength(length * (from + t * (to - from)));
          pose(start + (end - start) * t, x, y, -39 - (y - 36) * .35 + (x - 24) * .09);
        }
      }
    });
    pose(.925, 78, 37, -36);
    pose(.94, 73, 33, -32);
    pose(.967, 40, 30, -30);
    pose(.99, 8, 35, -35);
    pose(1, 3, 38, -37);
    // WebKit 中 steps() 会退出合成路径，同一帧起止保持相同位移。
    const strip = Array.from({ length: FRAMES }, (_, i) => {
      const [x, y] = cell(i);
      const transform = `translate(-${x}px, -${y}px)`;
      return [{ offset: i / FRAMES, transform }, { offset: i === FRAMES - 1 ? 1 : (i + .9999) / FRAMES, transform }];
    }).flat();
    this.animations.push(
      this.pen.nativeElement.animate(frames, LOOP),
      ink.animate(strip, LOOP),
      ink.parentElement!.animate([{ opacity: 1 }, { offset: .91, opacity: 1 }, { opacity: 0 }], LOOP),
    );
  };
}
