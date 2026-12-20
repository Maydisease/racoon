// 场景沿用原版画的 1774 × 887 坐标，时间单位为秒。
export type Point = { x: number; y: number };
export type Prop = 'paper' | 'head' | 'glasses' | 'tea' | 'cigarette';
type Action = 'read' | 'look' | 'turn' | 'adjust' | 'sip' | 'puff' | 'pat' | 'tug' | 'take';
const duration: Record<Action, number> = {
  read: 0, look: 2.45, turn: 1.88, adjust: 2.48, sip: 4.36, puff: 4.82, pat: 2.3, tug: 2.45, take: 3.22,
};
export const clamp = (x: number, min = 0, max = 1) => Math.max(min, Math.min(max, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
function ease(value: number) {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
}

// 一次完整动作包含准备、接触、停顿、回手，眼睛通常比手先动。
function track(t: number, start: number, peak: number, hold: number, end: number) {
  return ease((t - start) / (peak - start)) * ease((end - t) / (end - hold));
}

export class ReaderMotion {
  time = 0;
  action: Action = 'read';
  page = 0;
  private start = 0;
  private next = 1.5;
  private turnStart?: number;
  private blinkAt = .72;
  private lookUntil = -1;
  private sequence: Action[] = ['look', 'turn', 'adjust', 'sip', 'turn', 'puff'];
  private mouse = { x: 900, y: 340 };
  private hold?: { prop: Prop; at: Point; time: number; distance: number };
  private pull = { x: 0, y: 0 };
  private releaseTime = 0;
  private irritations = 0;
  private earAt = 3;
  private readonly p = {
    lift: 0, yaw: 0, tilt: 0, glance: 0, gazeY: 0, anger: 0, blink: 0, twitch: 0, flinch: 0,
    lower: 0, pageX: 0, pageY: 0, turn: 0, turnHand: 0, reach: 0, push: 0,
    teaX: 0, teaY: 0, grip: 0, sip: 0, tip: 0, puff: 0, coal: 0, exhale: 0, breath: 0,
  };
  get pose() { return this.p; }
  get active() {
    return this.action !== 'read' || !!this.hold || this.lookUntil > this.time - .5 ||
      Math.abs(this.time - this.blinkAt) < .25;
  }

  look(at: Point) {
    this.mouse = at;
    this.lookUntil = this.time + 1.28;
  }

  private act(action: Action) {
    if (action === 'turn') {
      if (this.turnStart != null) return;
      this.turnStart = this.time + .36;
    }
    this.action = action;
    this.start = this.time;
    if (action === 'read') this.next = this.time + 2.4 + Math.random() * 2.6;
    this.lookUntil = 0;
    if (action === 'tug' || action === 'pat') this.irritations++;
  }

  press(prop: Prop, at: Point) {
    this.mouse = at;
    this.hold = { prop, at, time: this.time, distance: 0 };
    if (prop === 'head') this.act('pat');
    if (prop === 'glasses') this.act('adjust');
    if (prop === 'cigarette') this.act('puff');
  }

  move(at: Point) {
    const h = this.hold;
    if (!h) return;
    this.mouse = at;
    const dx = at.x - h.at.x, dy = at.y - h.at.y;
    h.distance = Math.max(h.distance, Math.hypot(dx, dy));
    if (h.distance < 14) return;
    if (h.prop === 'paper') {
      if (this.action !== 'tug' || this.start < h.time) this.act('tug');
      // 越使劲，他攥得越紧。
      this.pull = { x: 174 * Math.tanh(dx / 193), y: 78 * Math.tanh(dy / 98) };
    }
    if (h.prop === 'tea') {
      if (this.action !== 'take' || this.start < h.time) this.act('take');
      this.pull = { x: clamp(dx, -157, 695), y: clamp(dy, -397, 74) };
    }
  }

  release(cancelled = false) {
    const h = this.hold;
    this.hold = undefined;
    if (!h) return;
    this.releaseTime = this.time;
    if (h.distance < 14 && !cancelled) {
      if (h.prop === 'tea') this.act('sip');
      if (h.prop === 'paper') this.act('turn');
    }
  }

  advance(dt: number, reduced = false) {
    this.time += dt;
    const now = this.time;
    if (this.action !== 'read' && now - this.start >= duration[this.action]) this.act('read');
    if (!reduced && !this.hold && this.action === 'read' && now > this.next) {
      if (!this.sequence.length) {
        const teaFirst = Math.random() < .5;
        this.sequence = ['turn', teaFirst ? 'sip' : 'puff', 'look', 'adjust', 'turn', teaFirst ? 'puff' : 'sip'];
      }
      this.act(this.sequence.shift()!);
    }
    if (now > this.blinkAt + .2) this.blinkAt = now + 2.2 + Math.random() * 3.5;
    if (now > this.earAt + .55) this.earAt = now + 3 + Math.random() * 6;

    const h = this.hold, p = this.p, a = this.action;
    let t = now - this.start;
    // 报纸被拉着不放时维持角力，茶杯即使不松手也会被他抢回去。
    if ((h?.prop === 'paper' && a === 'tug') || (h?.prop === 'head' && a === 'pat')) {
      if (t > .62) {
        t = .62;
        this.start = now - t;
      }
    }
    if (a === 'take' && h?.prop === 'tea') {
      if (now - h.time > 1.08) this.release(true);
      else if (t > .47) {
        t = .47;
        this.start = now - t;
      }
    }
    const when = (action: Action, ...times: [number, number, number, number]) =>
      action === a ? track(t, ...times) : 0;
    const grab = when('take', .09, .53, 1.42, 1.92);
    const pull = a === 'take' ? 1 - ease((t - .57) / .68) : 0;
    const drink = when('sip', .85, 1.82, 2.53, 3.43);
    const puff = when('puff', .47, 1.35, 2.23, 3.24);
    const push = when('adjust', .87, 1.12, 1.36, 2.03);
    const anger = Math.max(when('tug', .02, .27, 1.75, 2.39), when('pat', .04, .31, 1.68, 2.25));
    const glare = when('take', 1.08, 1.37, 2.58, 3.13);
    const follow = !reduced && (a === 'read' || a === 'look') ? ease((this.lookUntil - now) / .48) : 0;
    const look = Math.max(follow, glare, anger, when('look', .02, .45, 1.78, 2.41),
      when('adjust', .15, .61, 1.56, 2.31), when('puff', .14, .91, 3.31, 4.31));
    const checkTea = Math.max(when('take', 0, .17, .96, 1.23), when('sip', 0, .32, 1.12, 1.7));
    const tension = a === 'tug' ? (h?.prop === 'paper' && h.distance >= 14 ? 1 : Math.exp(-8 * (now - this.releaseTime)) *
      Math.cos((now - this.releaseTime) * 19)) : 0;
    const shake = a === 'tug' || a === 'pat' ? Math.sin(25 * t) * Math.exp(-4 * t) : 0;
    const breath = reduced ? 0 : Math.sin(now * 1.85) + .23 * Math.sin(now * 3.7 - 1);
    // 扫读一行，短促回视下一行。刻意避免所有关节同频。
    const line = now % 1.92;
    const scan = reduced ? 0 : ease(line / 1.7) - ease((line - 1.7) / .22) - .5;
    const gaze = clamp((this.mouse.x - 890) / 800, -1, 1);
    const approach = (from: number, to: number, speed = 16) =>
      reduced || Math.abs(to - from) < .0001 ? to : mix(from, to, 1 - Math.exp(-dt * speed));
    p.breath = breath;
    p.anger = approach(p.anger, anger + .39 * glare);
    p.flinch = approach(p.flinch, when('pat', 0, .12, .2, .55) + .36 * when('tug', 0, .14, .18, .51), 34);
    p.lift = approach(p.lift, look + .74 * drink - .33 * checkTea);
    p.yaw = approach(p.yaw, .42 * scan * (1 - look) + gaze * follow * .85 - .93 * checkTea +
      (a === 'pat' ? .35 : -.14) * anger, 10);
    p.tilt = approach(p.tilt, .024 * breath + .056 * follow * gaze - .09 * drink + .067 * puff +
      (this.irritations % 2 ? -.11 : .11) * anger + .18 * shake - .09 * glare, 23);
    const teaGaze = a === 'take' ? clamp((this.pull.x - 615) / 440, -1, .5) : -1;
    p.glance = approach(p.glance, scan * (1 - look) * 1.12 + gaze * follow + teaGaze * checkTea, 26);
    p.gazeY = approach(p.gazeY, 1 - look + follow * clamp((this.mouse.y - 380) / 740, -.58, .65), 29);
    p.twitch = reduced ? 0 : Math.sin((now - this.earAt) * 19) * track(now - this.earAt, 0, .08, .13, .37);
    p.blink = Math.max(reduced ? 0 : track(now - this.blinkAt, -.064, .016, .04, .168),
      .84 * p.flinch, .83 * when('sip', 1.68, 1.88, 2.37, 2.79), .75 * when('puff', 1.46, 1.87, 2.24, 2.68),
      .94 * when('adjust', .84, .99, 1.06, 1.26));
    p.lower = approach(p.lower, Math.max(.23 * look, .55 * anger, .44 * glare,
      when('sip', .19, .84, 3.51, 4.26), when('puff', .14, .84, 3.16, 4.17),
      when('adjust', .08, .62, 1.77, 2.42), .53 * grab));
    p.pageX = approach(p.pageX, this.pull.x * tension, 36);
    p.pageY = approach(p.pageY, this.pull.y * tension, 36);
    // 有人突然碰它时，松手的纸页靠惯性翻完，不让画面跳回上一版。
    if (this.turnStart != null) {
      if (a !== 'turn') this.turnStart -= dt * 2.6;
      p.turn = ease((now - this.turnStart) / 1.12);
      if (p.turn === 1) {
        this.page++;
        this.turnStart = undefined;
      }
    }
    if (p.turn === 1 && p.turnHand < .001) p.turn = 0;
    p.turnHand = approach(p.turnHand, when('turn', 0, .36, 1.09, 1.77));
    p.reach = approach(p.reach, when('adjust', .33, .86, 1.28, 1.97), 24);
    p.push = approach(p.push, push, 30);
    p.grip = approach(p.grip, Math.max(grab, when('sip', .18, .72, 3.56, 4.09)), 24);
    p.teaX = approach(p.teaX, this.pull.x * pull, 39);
    p.teaY = approach(p.teaY, this.pull.y * pull - 49 * Math.sin(Math.PI * pull), 39);
    p.sip = approach(p.sip, drink, 24);
    p.tip = approach(p.tip, when('sip', 1.66, 2.08, 2.32, 2.72));
    p.puff = approach(p.puff, puff, 24);
    p.coal = approach(p.coal, when('puff', 1.29, 1.72, 2.11, 2.55));
    p.exhale = a === 'puff' ? clamp((t - 2.27) / 2.4) : 0;
  }
}
