import type {Brush,Cel} from './paint';
import type {ReelFrame} from './reel';

/** The glass, water and mist in front of a person must attenuate a whole
 * drawing once. Applying alpha to each stroke lets the shoulders show
 * through a chin, or the far hand through the near one. Reuse one clear
 * backing store for consecutive passes, owned by the current location. */
const sheets=new WeakMap<readonly Cel[],Brush>();

export function veil(c:Brush,f:ReelFrame,left:number,top:number,width:number,height:number,
                     opacity:number,draw:(plate:Brush)=>void,density=1.5) {
  if(opacity<=.001)return;
  if(opacity>=.999) { draw(c);return; }
  let sheet=sheets.get(f.layers);
  if(!sheet) {
    const ctx=document.createElement('canvas').getContext('2d');
    if(!ctx) {
      c.save();c.globalAlpha*=opacity;draw(c);c.restore();
      return;
    }
    sheet=ctx;
    sheets.set(f.layers,sheet);
  }
  const w=Math.ceil(width*density),h=Math.ceil(height*density);
  if(sheet.canvas.width<w) sheet.canvas.width=w;
  if(sheet.canvas.height<h) sheet.canvas.height=h;
  sheet.clearRect(0,0,w,h);
  sheet.save();
  sheet.scale(w/width,h/height);
  sheet.translate(-left,-top);
  sheet.lineJoin=sheet.lineCap='round';
  draw(sheet);
  sheet.restore();
  c.save();c.globalAlpha*=opacity;
  c.drawImage(sheet.canvas,0,0,w,h,left,top,width,height);
  c.restore();
}

