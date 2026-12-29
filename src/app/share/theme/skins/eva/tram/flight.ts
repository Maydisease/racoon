import {Brush,ReelFrame,fract,glow,kit,unit} from './art';
import {crop} from '../../../scenery/paint';
import {capeLight,paintCape,signal} from './cape';
import {surf,waterline} from './reef';
import {paperPlane} from '../letter';

export const capeCel=crop(paintCape,[-465,-390,860,650],1.64);
export function headland(ctx:Brush,f:ReelFrame,x:number,y:number,size:number,
  seconds:number,layer=3,weather:'day'|'rain'|'dusk'='day') {
  const b=kit(ctx,7191);
  ctx.save();ctx.translate(x,y);ctx.scale(size,size);
  const coast=waterline(seconds,weather);
  b.mask(coast.cut,()=>{
    f.blit(layer);
    if(weather==='rain'){
      b.fill([-463,234,-385,133,-288,60,-238,36,-17,60,102,31,262,77,395,237], '#14193780');
    }
  });
  if(weather==='rain'&&signal(seconds)>.01) {
    const k=signal(seconds);
    ctx.save();ctx.globalAlpha*=k;
    b.fill([0,-297,-1017,-336,-1007,-151,6,-284],
      b.wash(-945,-287,0,-287,'#ffefb700','#fff1b547','#fff2caa5'));
    ctx.restore();
  }
  capeLight(ctx,seconds,1);
  surf(b,coast);
  ctx.restore();
}

export function shadow(ctx:Brush,x:number,y:number,height:number,light=1) {
  ctx.save();ctx.globalAlpha*=unit(light);
  const {oval}=kit(ctx);
  oval(x-height*.04,y+height*.007,height*.222,height*.032,'#1812364f');
  oval(x,y+height*.006,height*.143,height*.018,'#190e2994');
  ctx.restore();
}

export function signalPaper(ctx:Brush,x:number,y:number,size:number,angle:number,t:number,roll=.7) {
  paperPlane(ctx,x,y,size,angle,roll+.1*Math.sin(t*2.13),.14+.13*Math.sin(t*1.74),true,1);
}

export {gull,flock} from './gulls';

export function sparks(ctx:Brush,x:number,y:number,time:number,size:number,power:number,ice=false) {
  if(power<.01)return;
  const {line,rand}=kit(ctx,7583);
  ctx.save();ctx.translate(x,y);ctx.scale(size,size);
  ctx.globalAlpha*=unit(power*1.4);
  glow(ctx,0,0,97,ice?'#67dfff':'#ff7026',power);
  glow(ctx,0,0,42,ice?'#e8ffff':'#fffa9c',power);
  for(let j=0;j<53;j++){
    const u=fract(time*(1.05+rand()*2.63)+j*.3164);
    const dx=(ice?rand()-.6:-rand())*(64+rand()*186);
    const dy=(rand()-(ice ? .5 : .8))*(34+rand()*137);
    const d=dy*u+67*u*u;
    if(u>power+.15)continue;
    const q=.024+rand()*.108;
    line([dx*(u-q),d-dy*q-132*u*q,dx*u,d],
      ice?(j%2?'#88ecff':'#faffe9'):(j%3?'#ffca5f':'#ffffbc'),(.79+rand()*2.48)*(1-u));
  }
  ctx.restore();
}
