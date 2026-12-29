import type {Kit} from './art';

const edge='#372131',leather='#8e472c',thread='#ffca7f';

/** Origin at the grip, soles of the gusset at y=54. Both handles carry
 * the same load. Once the weight is on the ground they fold apart. */
export function canvasBag(b:Kit,tilt:number,slack=0) {
  const {ctx,fill,line,wash,oval,mask,rounded,stipple}=b;
  ctx.save();
  ctx.rotate(tilt);
  const strap=(rear:boolean)=>{
    const x=(rear?-1.55:.38)+(rear?4.8:-3.1)*slack;
    const y=(rear?-.66:.46)+(rear?6.4:4.1)*slack;
    const path=new Path2D();
    path.moveTo(rear?-12:-8.1,14.7);
    path.bezierCurveTo(-8,9,x-6,y+.74,x-3,y);
    path.quadraticCurveTo(x,y-1.04,x+3.1,y-.52);
    path.bezierCurveTo(x+5.76,y+.29,rear?5.1:9,9.6,rear?6:10,15.3);
    line(path,edge,3.08);
    line(path,rear?'#7d4130':leather,2.18);
    ctx.save();
    ctx.translate(-.29,-.64);
    line(path,rear?'#c37745':thread,.39);
    ctx.restore();
  };
  strap(true);
  fill('M-16 11L-13 8.3Q-8 7.6-3.2 8.6L6 7.5Q12 7.2 14 10.1L14.7 13-13.8 16Z',
    wash(-7,7,8,14,'#562431','#643033','#331d32'),edge,.79);
  fill('M-11 11L-10 8.7 2.9 9 2.5 12M-7.1 11L-5.6 9.9 8.8 8.3 9.6 12.8Z',
    '#ffdda2','#674040',.54);
  line('M-5 10.2L5 9.1M-10 8.8L-3 9','#fffad4',.62);
  strap(false);

  const body='M-16.1 11.4Q-13.4 9.6-9 10.4L-1.8 11.72Q3 10.2 11.6 9.7L13.9 10.5 17.7 24.2 17.5 29.9 19.3 36.9 18.7 40.6 21.5 48.9Q20.7 53.8 16.1 53.8L-8.2 54.6-17.8 53.9Q-21.6 52.7-20.7 48.1L-19.6 43.7-21.1 40.6-18.2 26.2Z';
  fill(body,wash(-20,27,18,20,'#6f3941','#ac6740','#d79955','#ffe2a1','#e6a460'),edge,1.07);
  mask(body,()=>{
    fill('M-18.7 11.1L-9.1 10.3-9.6 18.9-13.8 27.3-11.8 25.4-14.5 39.2-12 44.7-14.8 49.2-9.9 53.1-21 53.8-25 35Z',
      wash(-22,17,-13,44,'#6a3140','#985235','#743c32'));
    fill('M-15 12L-15.8 24-19.6 39-15.9 36-18.8 44-13.9 47-20 46-18.1 52-23 50Z','#482435ac');
    fill('M-8.1 15.7L-4.3 19-1.9 29.2-2.1 18.5 2.3 15.6 5.8 27.1 5.1 15.9 14.1 16.7 13.9 11-13.8 10.3Z','#77382e75');
    fill('M13.5 15.3L11.6 18.7 14.3 27 12.6 36.9 17.9 49.1 15.1 48.6 13.9 43.6 8.4 40.7 10.4 47.3 3.2 49.3-12.7 46.7-8.8 53.7 22.5 55.5 22 44Z','#9d50374f');
    fill('M-9 24L-5.4 16.5-6.4 23.1-8.2 28.1M-8.1 45.2L-3.1 48.2 7.5 48.6 1.9 49.2-9.6 48.4Z','#ffd480');
    line('M-10.3 14.1L-11.1 19.2-15.4 33.8-15 38.4M-14 39L-11.8 45-13.7 49.1-11.3 52M-2.8 16.8L-.6 24.6M13 39.8L17.6 49.4M16.6 25L17.4 30.8',
      '#743f35',.52);
    line('M-14.3 35.2L-13.8 38.4-10.9 44.9M12.5 16.4L16 25.6 15.1 30.1 16.1 32.4M18.2 43.7L20.2 49.1','#fff0ad',.63);
    // Slubbed canvas and a dark, double-stitched leather foot.
    stipple(-20,9,42,46,620,'#64273b56',.92,-.14);
    stipple(-20,8,42,44,390,'#fffbde69',.69,.18);
    fill('M-24 48L-13.9 48.1Q-1.2 51.2 21.7 47L22 57-27 54Z',wash(-12,46,-8,54,'#663130','#a2542e','#642833'),edge,.72);
    line('M-20 49.3L-14 49.4Q.1 52.3 20 48.3','#c5723d',.78);
    ctx.setLineDash([.75,.85]);
    line('M-12 50.7Q1.8 52.9 20.4 49.7M-11.2 19.2L-15.9 36.7-13.4 44.7-14.4 48.8',thread,.31);
    ctx.setLineDash([]);
    // Hem, keeper tabs and two brass rivets take the strain.
    fill('M-17 11Q-13 9-7 10.5L-1.9 11.3Q6.4 9.4 14.4 9.5L15.1 15Q6.7 14.5-2.2 16.3L-16.8 14.8Z',
      wash(-12,11,14,16,'#a5613d','#ebae64','#ffc87c'),'#723839',.62);
    line('M-15.4 11.6L-12 10.8-3.1 12.4M.4 11.7L10.6 10.3','#ffe398',.71);
  });
  for(const x of [-8.1,9.4]){
    const y=x>0?10.3:11;
    rounded(x-1.72,y-.57,3.51,6.8,.84,leather,edge,.47);
    line([x-1.25,y+1,x-1.17,y+5.32,x+.93,y+5.3],thread,.26);
    oval(x,y+2.57,1.12,1.12,wash(x,y+1.51,x,y+3.7,'#ffefba','#f1aa46','#844120'),edge,.38);
    oval(x-.31,y+2.17,.42,.4,'#fff8d3');
  }
  // The envelope is sewn on. The white cord turns over the same diagonal
  // crease as the cloth, including in the silent insert on the way home.
  ctx.save();ctx.translate(1.9,32.7);ctx.rotate(-.063);
  const badge='M-11-6.9L-3-6.3 9.8-7 11.1-6.2 11.8 6Q7.2 6.2 3.3 7L-10.7 6.63Z';
  fill(badge,wash(-10,-5,11,6,'#a12b26','#cc3620','#ed5c32'),'#8b3925',.54);
  line('M-10.1 5.4L-3.1-.7M9.8 5.2L3.2-.76M-10.3-5.7L.1 1.66 10.3-5.92','#ffe5b7',1.12);
  line('M-11 7.3L3.6 7.71 11.9 6.62','#9e4b36',.41);
  ctx.setLineDash([.6,.65]);
  line('M-10.35-6.21L-3-5.73 10-6.3 11.1 5.4 3.1 6.29-10 6.04Z','#ffc582',.29);
  ctx.restore();
  ctx.restore();
}
