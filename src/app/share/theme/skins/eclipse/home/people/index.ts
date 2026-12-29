import type {Brush} from '../../../../scenery/paint';
import {Pen} from '../../hearth/brush';
import {standard} from './standard';
import {mantleBack} from './mantle';
import {rear} from './back';
import {boots} from './boots';
import {coat,collar} from './coat';
import {lowerSleeve,sleeve} from './sleeve';
import {glove} from './gloves';
import {childBack,childFingers,childFront,smallLamp} from './little';
import {splint} from './splint';
import {gift,pocket,smallerPiece} from './loaf';
import {ironLamp} from './iron';
import {sparks,strike} from './flint';
import {portrait} from './face';
import type {HomeMarks,HomePose} from './performance';
import {markers,performance} from './contact';

export type {HomeMarks,HomePose} from './performance';

export function homeMarks(a:HomePose):HomeMarks {
  return markers(performance(a));
}

export function drawHome(ctx:Brush,a:HomePose):HomeMarks {
  const act=performance(a);
  const {g}=act;
  ctx.save();
  const p=new Pen(ctx);
  p.begin(a.x,a.y,g.scale,0,g.sign);
  standard(p,g);
  mantleBack(p,g);
  if(a.back) {
    rear(p,act);
    ironLamp(p,act);
    if(!a.solo) {
      smallLamp(p,act);
      gift(p,act);
    }
    p.end();
    ctx.restore();
    return markers(act);
  }
  boots(p,g);
  const far=sleeve(p,act,false);
  coat(p,g);
  portrait(p,g);
  collar(p,g);
  lowerSleeve(p,far);
  const child=!a.solo;
  if(g.t>=42) {
    if(child) gift(p,act);
    glove(p,far.hand,g.light,false);
  }
  if(child) childBack(p,act);
  const pass=()=>splint(p,act);
  ironLamp(p,act,child&&g.t>=17.61?pass:undefined);
  if(child) smallLamp(p,act,g.t<17.61?pass:undefined);
  if(child) {
    if(g.t<42) gift(p,act);
    smallerPiece(p,act);
    pocket(p,act);
    childFingers(p,act);
  }
  if(g.t<42) glove(p,far.hand,g.light,false);
  if(child) childFront(p,act);
  const near=sleeve(p,act,true);
  strike(p,act);
  glove(p,near.hand,g.light,true);
  sparks(p,act);
  p.end();
  ctx.restore();
  return markers(act);
}
