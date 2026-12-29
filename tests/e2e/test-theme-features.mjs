#!/usr/bin/env node
// Drive the real chapter schedule and cache with small, individually owned
// stand-ins for the WebKit bitmaps. No database, window or GPU is needed.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
if (!require.extensions['.ts']) {
  require('ts-node').register({
    project: fileURLToPath(new URL('../../tsconfig.app.json', import.meta.url)),
    transpileOnly: true, compilerOptions: {module: 'CommonJS'},
  });
}
const {feature, filmView} = require('../../src/app/share/theme/scenery/feature.ts');
const {cueAt, duration, lengthOf, joining} = require('../../src/app/share/theme/scenery/score.ts');
assert.equal(duration, 600);

// The backlit letter moves as a single retained path. Its speckles must
// still be in the same places as a layer painted using the seeded brush.
{
  const {kit, randomStream, stipplePath} = require('../../src/app/share/theme/skins/eva/tram/art.ts');
  const capture = () => {
    const marks = [];
    return {marks, beginPath() {}, fill() {},
      moveTo(x, y) { marks.push(['M', x, y]); },
      lineTo(x, y) { marks.push(['L', x, y]); }};
  };
  const page = capture(), path = capture();
  const brush = kit(page, 54831);
  const bounds = [-881, -115, 919, 247, 2573];
  brush.stipple(...bounds, '#a7593d36', 2.71, -.137);
  stipplePath(path, randomStream(54831), ...bounds, 2.71, -.137);
  assert.equal(path.marks.length, 4 * bounds[4]);
  assert.deepEqual(path.marks, page.marks);
  const stream = randomStream(54831);
  for (let n = 0; n < 4 * bounds[4]; n++) stream();
  assert.equal(brush.rand(), stream(), 'painting the paper shifted the subsequent strokes');
}

// Evaluate the physical contacts in their own coordinate system. The
// camera, deck and performer all rotate independently in this sequence.
const {lightningEnvelope} = require('../../src/app/share/theme/skins/eclipse/airway/tempest.ts');
const {grip, releaseGrip, grade, deck, tether} = require('../../src/app/share/theme/skins/eclipse/airway/snap.ts');
const {loss, drop, contact, edge, rimSupport} = require('../../src/app/share/theme/skins/eclipse/airway/loss.ts');
const {offset, rot, joint} = require('../../src/app/share/theme/skins/eclipse/hearth/brush.ts');
const {travel} = require('../../src/app/share/theme/scenery/lens.ts');
const storm = time => loss({time, seconds: 226 + time});
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
let flashes = 0, lastLight = 0;
for (let frame = 0; frame <= 44 * 60; frame++) {
  const time = frame / 60;
  const light = lightningEnvelope(time);
  assert.ok(light >= 0 && light <= 1);
  if (!lastLight && light > 0) flashes++;
  lastLight = light;
  if (time >= contact && time <= edge) {
    const {candle} = storm(time);
    const hinge = deck(time, 0);
    const [, y] = rot(candle.wick[0] - hinge[0], candle.wick[1] - hinge[1], -grade(time));
    const [, floor] = rimSupport(candle.angle - grade(time));
    assert.ok(y <= floor + 1e-6, 'lantern passed through wet deck at ' + time);
  }
  if (time >= grip && time < releaseGrip) {
    const {foot, body, a} = storm(time);
    const hand = offset(foot, ...body.a.far.at, a);
    const cord = tether(time, .673 + .302 * travel(time, grip, releaseGrip, .24));
    assert.ok(distance(hand, cord) < 1e-5, 'lost grip on tether at ' + time);
  }
}
assert.equal(flashes, 4);
assert.equal(lastLight, 0);
for (const t of [drop, contact, edge, grip, releaseGrip]) {
  const before = storm(t - 1e-7), after = storm(t + 1e-7);
  assert.ok(distance(before.foot, after.foot) < .001, 'foot jumped at ' + t);
  assert.ok(distance(before.candle.wick, after.candle.wick) < .001, 'lamp jumped at ' + t);
  assert.ok(Math.abs(before.candle.angle - after.candle.angle) < .001, 'lamp spun at ' + t);
}

// Walk the ramp in stone coordinates. The camera and the apparent size
// of the shoes both change during stance, but the prints must not slide.
{
  const {climb} = require('../../src/app/share/theme/skins/eclipse/hearth/climb.ts');
  const {locate, marks} = require('../../src/app/share/theme/skins/eclipse/hearth/figure.ts');
  for (const [w, h, inset] of [
    [1920,1200,0], [984,790,296], [984,790,311], [1280,800,444],
    [1280,800,459], [1380,870,496], [1540,768,574],
    [1200,800,404], [1200,1050,404], [1200,1200,404], [1200,1440,404],
    [1200,1600,404], [1200,1800,404], [1600,800,604], [2560,1080,1084],
  ]) {
    const view = filmView(w,h);
    const [left,,width] = view;
    const room = width * inset / w;
    const panel = inset ? {left:left+room, right:left+width-room} : undefined;
    const previous = new Map(), landings = new Set();
    for (let i = 0; i < 318; i++) {
      const {family, pan, tilt, zoom, parallax} = climb({view, panel}, 40.7 + i/60);
      const project = x => 793 + (x-pan)*zoom;
      const bell = project(1244 + .47*parallax);
      if (panel) {
        assert.ok(bell > panel.right+90 && bell < left+width-90, 'bell clipped');
        assert.ok(496+(253-tilt)*zoom > view[1]+25, 'top of bell cropped');
      }
      for (const a of family) {
        const rig = locate(a);
        const {head, wick} = marks(rig);
        if (panel) {
          assert.ok(project(head[0]-66*rig.s) > left, 'head cropped');
          assert.ok(project(head[0]+66*rig.s) < panel.left, 'head behind glass');
          assert.ok(project(wick[0]+50*rig.s) < panel.left, 'lamp behind glass');
        }
        assert.ok(a.feet.some(f => !f.lift), 'both soles off the stones');
        for (const [side, foot] of a.feet.entries()) {
          const key = a.role+side, prev = previous.get(key);
          const sole = rig.world([foot.ankle[0], foot.ankle[1]+23*rig.shoe]);
          const start = offset(rig.hip, (side ? -15 : 15)*rig.shoe, -7);
          assert.ok(distance(start, foot.ankle) < rig.thigh+rig.shin, 'knee locked');
          const knee = rig.world(joint(start, foot.ankle, rig.thigh, rig.shin, -1));
          if (prev) {
            if (side === 0) assert.ok(a.x > prev.x && a.y < prev.y, 'walker reversed on the ramp');
            assert.ok(distance(prev.sole, sole) < 8 && distance(prev.knee, knee) < 10, 'leg jumped');
            if (!foot.lift && !prev.lift) assert.ok(distance(prev.sole, sole) < 1e-6, 'sliding boot');
            if (!foot.lift && prev.lift) landings.add(key);
          }
          previous.set(key, {x:a.x, y:a.y, sole, knee, lift:foot.lift});
        }
      }
    }
    assert.equal(landings.size, 6);
  }
}

// Every moving part is cut from the same illustration. Density applies
// to both crop dimensions, including all the distant ship impressions.
const {machineryLayout, machinery} = require('../../src/app/share/theme/skins/eclipse/airway/parts.ts');
const [, , sheetW, sheetH] = machinery.bounds;
const footprints = [];
for (const [name, [x, y, , , w, h, , detail = 1]] of Object.entries(machineryLayout)) {
  const right = x + w * detail, bottom = y + h * detail;
  assert.ok(w > 0 && h > 0 && detail > 0);
  assert.ok(x >= 1 && y >= 1 && right <= sheetW - 1 && bottom <= sheetH - 1, name + ' out of bounds');
  for (const p of footprints) {
    assert.ok(x >= p.right + 1 || y >= p.bottom + 1 || right + 1 <= p.x || bottom + 1 <= p.y,
      name + ' bleeds into ' + p.name);
  }
  footprints.push({name, x, y, right, bottom});
}

for (const [width, height] of [[1280,800], [1550,730], [1280,1280], [1200,1600], [2100,900]]) {
  const [left, top, w, h] = filmView(width, height);
  assert.ok(Math.abs(width / w - height / h) < 1e-6);
  assert.ok(Math.abs(w + 2 * left - 1586) < 1e-6);
  assert.ok(top > -1e-6 && left > -1e-6 && left + w <= 1586.0001 && top + h <= 992.0001);
}

const noop = () => {};
const context = () => ({
  canvas: {width: 1586, height: 992}, save: noop, restore: noop, resetTransform: noop,
  setTransform: noop, clearRect: noop, drawImage: noop, fillRect: noop,
});
const globals = {Worker: class {}, OffscreenCanvas: class {}, document: {
  createElement: () => ({getContext: (_, options) => options ? context() : null}),
}};
const saved = Object.keys(globals).map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
const flush = () => new Promise(resolve => setImmediate(resolve));

// The sun moves behind the clouds. Its falloff can be reused, but a
// layer's position, compositing mode and opacity all belong to the frame.
function checkSunlight() {
  const {ReelSurfaces} = require('../../src/app/share/theme/scenery/reel.ts');
  const {wash} = require('../../src/app/share/theme/skins/eclipse/home/land/frame.ts');
  const glow = wash('#fffccc', '#fff8c294', '#ffb14500');
  const create = document.createElement;
  const first = new ReelSurfaces(false), second = new ReelSurfaces(false);
  const stops = [], exposures = [], images = [];
  const brush = {
    ...context(), scale: noop, translate: noop, globalAlpha: 1,
    createRadialGradient: () => ({addColorStop: (...args) => stops.push(args)}),
  };
  const target = {
    globalAlpha: .6, globalCompositeOperation: 'lighter',
    drawImage(...args) { exposures.push([this.globalAlpha, this.globalCompositeOperation, ...args]); },
  };
  try {
    document.createElement = () => {
      const image = {getContext: () => ({...brush})};
      images.push(image);
      return image;
    };
    glow(target, {surfaces:first}, 14, 43, 21, 17, 0);
    assert.equal(images.length, 0);
    glow(target, {surfaces:first}, 14, 43, 21, 17, .5);
    glow(target, {surfaces:first}, 85, 22, 49, 24, 1);
    assert.equal(images.length, 1);
    assert.deepEqual(stops, [[0,'#fffccc'], [.5,'#fff8c294'], [1,'#ffb14500']]);
    assert.deepEqual(exposures, [
      [.3,'lighter',images[0],-7,26,42,34],
      [.6,'lighter',images[0],36,-2,98,48],
    ]);
    assert.equal(target.globalAlpha, .6);
    glow(target, {surfaces:second}, 85, 22, 49, 24, 1);
    first.destroy();
    assert.equal(images[0].width, 0);
    assert.ok(images[1].width > 0);
    second.destroy();
    assert.equal(images[1].width, 0);
    document.createElement = () => ({getContext: () => null});
    glow(brush, {surfaces:first}, 85, 22, 49, 24, .75);
    assert.deepEqual(stops.slice(6), stops.slice(0,3));
  } finally {
    first.destroy();
    second.destroy();
    document.createElement = create;
  }
}

// A 1.25× source puts the bottom of both sleeves at 1222. Rounding
// 1222.0000000000002 up to the next pixel loses both arms in WebKit.
function checkCostumes() {
  const {ReelSurfaces} = require('../../src/app/share/theme/scenery/reel.ts');
  const {coats, costumes, dressed} = require('../../src/app/share/theme/skins/eclipse/hearth/guild.ts');
  const names = ['head', 'chest', 'upper', 'lower', 'fist', 'boot', 'loose'];
  const [, , width, height] = costumes.bounds;
  const create = document.createElement;
  try {
    for (const factor of [.5, 1, 1.25, 1.5]) {
      const z = factor < 1 ? factor : factor * costumes.density;
      const sheet = {width: Math.ceil(width*z), height: Math.ceil(height*z)};
      const layers = [null, null, null, sheet];
      const cuts = new Map(), surfaces = new ReelSurfaces(false);
      document.createElement = () => {
        const image = {};
        image.getContext = () => ({drawImage(src, x, y, w, h, ...dest) {
          assert.equal(src, sheet);
          assert.ok([x, y, w, h].every(Number.isInteger));
          assert.ok(x >= 0 && y >= 0 && x+w <= src.width && y+h <= src.height);
          assert.deepEqual(dest, [0, 0, w, h]);
          assert.equal(w, image.width);
          assert.equal(h, image.height);
          cuts.set(image, [x, y]);
        }});
        return image;
      };
      const draw = (frame, i, part) => {
        let args;
        dressed({ctx: {drawImage(...call) { args = call; }}}, frame, i, part);
        return args;
      };
      for (const i of coats.keys()) for (const part of names) {
        const [, sx, sy, sw, sh, x, y, w, h] = draw({layers}, i, part);
        const [image, dx, dy, dw, dh] = draw({layers, surfaces}, i, part);
        assert.equal(draw({layers, surfaces}, i, part)[0], image);
        const [left, top] = cuts.get(image);
        assert.ok(Math.abs(dx + (sx-left)*dw/image.width - x) < 1e-6);
        assert.ok(Math.abs(dy + (sy-top)*dh/image.height - y) < 1e-6);
        assert.ok(Math.abs(sw*dw/image.width - w) < 1e-6);
        assert.ok(Math.abs(sh*dh/image.height - h) < 1e-6);
      }
      assert.equal(cuts.size, names.length * coats.length);
      surfaces.destroy();
      for (const image of cuts.keys()) assert.equal(image.width, 0);
    }
  } finally {
    document.createElement = create;
  }
}

async function check(id) {
  const {score} = require('../../src/app/share/theme/skins/' + id + '/score.ts');
  const {library} = require('../../src/app/share/theme/skins/' + id + '/library.ts');
  const opening = id === 'eclipse' ? 32 : 34;
  assert.equal(score.length, 13);
  assert.equal(score[0].at, 0);
  assert.equal(score[1].at, opening);
  assert.equal(new Set(score.map(c => c.title)).size, score.length);
  assert.deepEqual(Object.keys(library).sort(), score.slice(1).map(c => c.key).sort());
  const counts = score.map(() => 0);
  for (let frame = 0; frame < duration * 60; frame++) {
    const t = frame / 60, i = cueAt(score, t);
    assert.ok(t >= score[i].at && t < score[i].at + lengthOf(score, i));
    counts[i]++;
  }
  for (const [i, cue] of score.entries()) {
    assert.ok(counts[i] > 60 * joining(cue));
    assert.equal(counts[i], 60 * lengthOf(score, i));
    assert.equal(cueAt(score, cue.at), i);
    if (!i) continue;
    assert.equal(cueAt(score, cue.at - 1 / 60), i - 1);
    const reel = library[cue.key];
    assert.equal(typeof reel.draw, 'function');
    assert.ok(reel.layers.length && reel.layers.every(p => typeof p === 'function'));
  }

  // A missing layer, wrong order, early close or double release is a failure.
  const live = new Set(), jobs = [], shown = [], exposures = new Map();
  let projection;
  const surfaces = new Map();
  const unavailable = () => { ++misses; return null; };
  let misses = 0, software = false;
  const create = () => ({
    destroy() {
      assert.ok(surfaces.delete(this), 'auxiliary surface released twice');
    },
  });
  let imports = 0, pending = false, cancelled = 0, destroyed = 0, retry = false;
  const worker = () => ({
    closed: false,
    postMessage({key, indices, background}) {
      const job = {key, indices, background, owner: this};
      jobs.push(job);
      if (pending) return;
      queueMicrotask(() => {
        if (!this.onmessage) return;
        job.done = true;
        this.onmessage({data: indices.map(i => {
          const cel = {owner: this, painter: library[key].layers[i], close() { assert.ok(live.delete(cel)); }};
          live.add(cel);
          return cel;
        })});
      });
    },
    terminate() {
      assert.ok(!this.closed, 'worker terminated twice');
      this.closed = true;
      if (pending) cancelled++;
    },
  });
  const load = async () => {
    imports++;
    if (retry) { retry = false; throw new Error('transient module failure'); }
    return Object.fromEntries(Object.entries(library).map(([key, reel]) => [key, {
      layers: reel.layers,
      draw(_, frame) {
        projection = {view: frame.view, panel: frame.panel};
        assert.equal(frame.surfaces.software, software);
        const surface = frame.surfaces.get(create);
        assert.equal(surface, frame.surfaces.get(create), 'one projection cache per chapter');
        const expected = misses + (surfaces.has(surface) ? 0 : 1);
        assert.equal(frame.surfaces.get(unavailable), null);
        assert.equal(frame.surfaces.get(unavailable), null);
        assert.equal(misses, expected, 'do not request an unavailable GPU context each frame');
        surfaces.set(surface, key);
        assert.equal(frame.layers.length, reel.layers.length);
        frame.layers.forEach((cel, i) => {
          assert.ok(live.has(cel));
          assert.ok(!cel.owner.closed, 'producer retired while its bitmap is visible');
          assert.equal(cel.painter, reel.layers[i]);
        });
        assert.ok(frame.time >= 0 && frame.time < frame.duration);
        const cue = score.find(c => c.key === key);
        assert.ok(Math.abs(frame.seconds - (cue.at + frame.time)) < 1e-8);
        exposures.set(key, frame.seconds);
        shown.push(key);
      },
    }]));
  };
  const prologue = {layers: [], async createSurface() {
    return {draw(t) { assert.ok(t >= 0 && t < opening); shown.push('opening'); }, destroy() { destroyed++; }};
  }};
  const story = feature(prologue, score, load, worker);
  const controller = new AbortController();
  let player = await story.createSurface({width: 1586}, [], controller.signal);
  const draw = async t => {
    await player.prepareAt(t);
    player.draw(t, 1586, 992);
    player.drawOverlay(context(), t);
  };
  await draw(0);
  await draw(opening - 13);
  assert.equal(imports, 0, 'a brief visit to the lock screen should not load either feature');
  let total = 0, painted = 0;
  for (const [i, cue] of score.entries()) {
    if (!i) continue;
    const previous = score[i - 1];
    const existing = new Set(library[previous.key]?.layers ?? []);
    const missing = library[cue.key].layers.filter(p => !existing.has(p));
    total += library[cue.key].layers.length;
    const before = jobs.length;
    await draw(cue.at - 4);
    await flush();
    assert.equal(jobs.length - before, missing.length ? 1 : 0);
    if (missing.length) {
      const job = jobs.at(-1);
      assert.equal(job.key, cue.key);
      assert.equal(job.background, true);
      assert.deepEqual(job.indices.map(j => library[cue.key].layers[j]), missing);
      painted += job.indices.length;
    }
    assert.equal(live.size, new Set([...existing, ...missing]).size);
    shown.length = 0;
    await draw(cue.at);
    assert.deepEqual(shown, joining(cue) ? [previous.key, cue.key] : [cue.key]);
    assert.equal(exposures.get(cue.key), cue.at, 'incoming frame starts at the chapter boundary');
    if (joining(cue)) {
      let prior = exposures.get(previous.key);
      const half = cue.at + joining(cue) * .5;
      await draw(half);
      const once = exposures.get(previous.key);
      assert.ok(once > prior && once < cue.at, 'outgoing movement continues through a soft transition');
      await draw(cue.at + joining(cue) - 1 / 60);
      prior = exposures.get(previous.key);
      assert.ok(prior > once && prior < cue.at, 'outgoing movement reaches the final pose without a freeze');
      await draw(half);
      assert.equal(exposures.get(previous.key), once, 'reverse seek must find exactly the same pose');
    }
    await draw(cue.at + 2);
    assert.deepEqual([...surfaces.values()], [cue.key], 'retire textures from the previous chapter');
    assert.equal(live.size, new Set(library[cue.key].layers).size);
    assert.deepEqual(new Set(jobs.filter(j => !j.owner.closed).map(j => j.owner)),
      new Set([...live].map(cel => cel.owner)), 'workers should only own live drawings');
  }
  assert.ok(painted < total);
  assert.equal(imports, 1);
  // A paused film can move straight from sign-in to recovery or to the
  // unobstructed player. Match the physical panel even on a Retina crop.
  const still = score.at(-1).at + 20;
  for (const [w, h, left, top, bottom] of [
    [1380, 870, 509, 301, 591], [984, 790, 296, 168, 644], [1200, 800, 404, 173, 649],
  ]) {
    const panel = {left: left / w, top: top / h, bottom: bottom / h};
    const ctx = context();
    ctx.canvas = {width: w * 2, height: h * 2};
    player.draw(still, w * 2, h * 2, panel);
    player.drawOverlay(ctx, still);
    const [x, y, width, height] = filmView(w, h);
    assert.deepEqual(projection.view, [x, y, width, height]);
    const bounds = projection.panel;
    assert.ok(Math.abs((bounds.left - x) * w / width - left) < 1e-6);
    assert.ok(Math.abs((bounds.right - x) * w / width - (w - left)) < 1e-6);
    assert.ok(Math.abs((bounds.top - y) * h / height - top) < 1e-6);
    assert.ok(Math.abs((bounds.bottom - y) * h / height - bottom) < 1e-6);
    await draw(still);
    assert.equal(projection.panel, undefined, 'the player inherited the previous login crop');
  }
  await draw(599.99);
  await draw(600);
  assert.equal(shown.at(-1), 'opening');
  assert.equal(live.size, 0);
  assert.equal(surfaces.size, 0);
  assert.ok(jobs.every(j => j.owner.closed));

  // Cancel an in-flight prefetch, then seek directly into a cross-dissolve.
  pending = true;
  const stale = player.prepareAt(opening + 1);
  await flush();
  await draw(0);
  await stale;
  assert.equal(cancelled, 1);
  pending = false;
  const cut = score.findLastIndex(c => joining(c) > 0);
  shown.length = 0;
  await draw(score[cut].at + .3);
  assert.deepEqual(shown, [score[cut - 1].key, score[cut].key]);
  assert.equal(surfaces.size, 2, 'a dissolve has two independent cameras');
  await draw(score[cut].at + 2);
  assert.equal(live.size, new Set(library[score[cut].key].layers).size);
  controller.abort();
  player.destroy();
  assert.equal(live.size, 0);
  assert.equal(surfaces.size, 0);
  assert.ok(jobs.every(j => j.owner.closed));
  assert.equal(destroyed, 1);

  retry = true;
  software = true;
  player = await story.createSurface({width: 1586}, [], new AbortController().signal, true);
  await assert.rejects(draw(opening + 4), /Cannot draw cue/);
  await draw(0);
  await draw(opening + 4);
  assert.equal(shown.at(-1), score[1].key);
  player.destroy();
  assert.equal(live.size, 0);
  assert.equal(surfaces.size, 0);
  console.log(id + ': 36,000 frames scheduled, 13 chapters, ' + (total - painted) +
    ' shared layers, cancellation, seek, loop and retry passed');
}

try {
  Object.assign(globalThis, globals);
  checkSunlight();
  checkCostumes();
  for (const id of ['eclipse', 'eva']) await check(id);
} finally {
  for (const [k, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, k, descriptor);
    else delete globalThis[k];
  }
}
