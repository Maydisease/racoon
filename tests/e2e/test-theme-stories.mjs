#!/usr/bin/env node
// Sample the actual lock-screen choreography. No animation clock, images,
// database or GPU needed. This also catches non-determinism after scrubbing.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';

const require = createRequire(import.meta.url);
if (!require.extensions['.ts']) {
  require('ts-node').register({
    project: fileURLToPath(new URL('../../tsconfig.app.json', import.meta.url)),
    transpileOnly: true, compilerOptions: {module: 'CommonJS'},
  });
}
const {project} = require('../../src/app/share/theme/scenery/direction.ts');
const {framing, spanOffset} = require('../../src/app/share/theme/scenery/stage.ts');
const {eclipseShot} = require('../../src/app/share/theme/skins/eclipse/direction.ts');
const {seaShot, release, contact, catchTime} = require('../../src/app/share/theme/skins/eva/direction.ts');
const {letterPose} = require('../../src/app/share/theme/skins/eva/letter.ts');

function near(a,b,epsilon=1e-6) {
  assert.ok(Math.abs(a-b) < epsilon, `${a} != ${b} within ${epsilon}`);
}
function finite(value) {
  if (typeof value === 'number') assert.ok(Number.isFinite(value));
  else if (value && typeof value === 'object') Object.values(value).forEach(finite);
}

// The widest panel in the app is the 392 x 476 recovery form. Top padding
// is 22 px larger than bottom padding. Units here are CSS pixels.
function recovery(width,height) {
  const [crop,y,w,h] = framing(width,height);
  return {extra:w+2*crop-1586, safe:{
    crop, top:y+h*(.5-227/height), bottom:y+h*(.5+249/height), left:crop+w*(.5-196/width),
  }};
}

for (const id of ['eclipse','eva']) {
  const {planes} = require(`../../src/app/share/theme/skins/${id}/planes.ts`);
  assert.equal(planes.length,6);
  assert.ok(planes.every(p => typeof p === 'function'));

  // Follow the actual login loader, including lazy imports. A long film
  // would replace the second lap and preload chapters behind the form.
  const {metafile} = buildSync({
    absWorkingDir: fileURLToPath(new URL('../../', import.meta.url)),
    entryPoints: [`src/app/share/theme/skins/${id}/manifest.ts`],
    bundle: true, format: 'esm', write: false, metafile: true,
  });
  const modules = Object.keys(metafile.inputs);
  assert.ok(modules.some(p => p.endsWith(`/${id}/motion.ts`)), id + ' missing login motion');
  assert.ok(!modules.some(p => p.endsWith('/scenery/feature.ts') || p.endsWith(`/${id}/library.ts`)),
    id + ' login must loop the short story without loading the film');
}

for (const [width,height] of [[1200,800],[1280,824],[1440,900],[1600,800],[2560,1080],
  [1200,1050],[1200,1200],[1200,1440],[1200,1600]]) {
  const {extra,safe} = recovery(width,height);
  const fromCentre = x => Math.abs(x-793-extra/2)-(793+extra/2-safe.left);
  const ember = t => eclipseShot(t,extra,safe);
  const sea = t => seaShot(t,extra,safe);
  const sample = ember(22.85);
  const frame = letterPose(sea(18.55));
  let crossed=0;
  for (let i=0; i<34*60; ++i) {
    const t = i/60;
    const seaFrame=sea(t), plane=letterPose(seaFrame);
    finite(seaFrame);
    finite(plane);
    if (plane) {
      assert.ok(plane.size>0 && plane.opacity>=0 && plane.opacity<=1);
      if (plane.opacity>.1) {
        assert.ok(Math.max(fromCentre(plane.x),safe.top-plane.y)>0,
          `letter behind recovery panel at ${t}s, ${width}x${height}`);
      }
    }
    if (t>=24 && t<=28.5) {
      assert.ok(project(seaFrame.near,236,641)[0]>safe.crop,'waving hand outside the view');
    }
    if (t>=32) continue;
    const shot=ember(t), {span,child,light}=shot;
    finite(shot);
    assert.ok(span.width>0);
    near(span.x+span.width,project(shot.distant,989+spanOffset(989,extra),771)[0]);
    if (!child) continue;
    const [x,y]=project(shot.near,child.x,child.y);
    const scale=shot.near[0]*child.scale;
    if (t>14 && t<26) {
      assert.ok(Math.max(fromCentre(x)-10*scale,y-47*scale-safe.bottom)>0,
        `hood behind recovery panel at ${t}s, ${width}x${height}`);
    }
    if (t<21.74 && x>span.x && x<span.x+span.width) {
      near(y,span.y+span.drop*(x-span.x)/span.width);
      near(Math.max(child.left[1],child.right[1]),0);
      crossed++;
    }
    if (t>=22.72 && t<=23.25) {
      near(light.wickX,child.flameX);
      near(light.wickY+2.5,child.flameY);
    }
  }
  assert.ok(crossed>120);
  assert.ok(!ember(22.25).child.glow && ember(22.25).fire>0);
  assert.ok(ember(24).child.glow>.8 && !ember(24).fire);
  assert.equal(ember(31.99).child.glow,0);
  assert.deepEqual(ember(22.85),sample);
  assert.deepEqual(letterPose(sea(18.55)),frame);
  assert.equal(sea(25).memory,1);
  assert.ok(!sea(29).memory && sea(29).link>0,'the boy keeps his hand out after the memory fades');
  for (const t of [release,catchTime,34+release,34+catchTime]) {
    const [x,y]=sea(t).hand;
    for (const d of [-1e-7,1e-7]) {
      const p=letterPose(sea(t+d));
      near(p.x,x,.001);
      near(p.y,y,.001);
    }
  }
  for (const t of [contact,15.42]) {
    const shot=sea(t), p=letterPose(shot);
    near(p.x,shot.dock[0]);
    near(p.y,shot.dock[1]);
    near(p.opacity,0);
  }
  for (const [at,period] of [[sea,34],[ember,32]]) {
    for (const lap of [1, 2, 10]) near(at(lap*period+1.5).beat,1.5);
    const before=at(period-1e-6), after=at(period+1e-6);
    for(const part of ['near','distant','rear','body']) {
      before[part].forEach((p,i)=>near(p,after[part][i],.001));
    }
  }
}
console.log('Lock stories passed at 60 Hz across 9 window sizes (bridge, fire, flight, handoff, loop)');
