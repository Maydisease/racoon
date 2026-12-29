import {Brushes, ink, rim} from './ink';
import {mount} from '../../../scenery/direction';
import type {SeaShot} from '../direction';

const boot = '#0e0d18';
const linen = '#ffebc6';
const seam = '#493535';

export function traveller(b: Brushes, shot: SeaShot) {
  const {ctx,line,fill,wash,dab} = b;
  const {seconds: t, wind, body, head, throwArm, read, link} = shot;
  fill([293,782.2,312,780.4,328,780.4,335,779.3,356,779.9,360,781.2,337,781.7,318,782], '#19131fde');
  line([310,781.4,325,780.7,352,780.5], ink, .95);
  fill('M338 779.9Q341.8 779.7 341.5 775.5L346.3 775.6L346.6 781L338.5 781Z', boot, '#161521', .5);
  fill('M350.2 776L356.2 775.4L357.1 778.7Q361.3 779.6 360 781L350 781Z', ink, boot, .63);
  line('M357 778.7L359.4 779.5M341 778.9L340 779.5', '#786151', .66);

  // The facing edges of the trouser legs are nearly lost in shadow. A
  // sliver of the sea between them keeps the stance legible at small sizes.
  fill('M340.5 730L358.5 730L358.9 744L357.1 760.3L357.5 761.4L356.1 774.2L356.6 776L350.4 776.6L350 775.1L350.8 754.8L350 749.6L349 750.6L347.7 758.8L347.1 774.6L346.1 776.3L340.9 776L340 773.8L340.9 753.4L340.3 744.2Z',
    wash(340,739,358,740,'#161825','#1e202a','#080b14','#39313a'),boot,.87);
  fill('M341 733L346 733L346.4 754L344.9 758L341.8 761L345 754L343 757ZM341.2 775L341.8 762L343.8 770.6L343.1 773.8L346.3 773Z', '#0d101b');
  fill('M351.5 749L358.4 742.8L358.2 747.4L353.9 752L354.8 752.4L352 758L356.7 751L355.3 767L352.6 772.2L351.5 768Z', '#493841a8');
  fill('M350.4 772L356.1 773.2L351.8 774.8M343.9 774.4L346 771L345.6 774.9', '#72584985');
  line('M357.9 749L356.6 761L357 761.8L355.9 772M346.4 764L345.8 771.2', '#6c5250',.55);

  ctx.save();
  mount(ctx, body);

  fill('M346.6 698L353.3 696.8L353.4 704.2L346 704.8Z', '#af6743',seam,.6);
  fill('M346.1 701.7L353.7 701L354.3 705.1L345.4 705.5Z', linen,seam,.81);
  fill('M335 718.5Q337 715.5 337.5 711.5Q338.2 708 341.5 706L346.7 703.8L353.3 703.9L358.6 706.3Q360.2 708 358.4 714L356.8 723.3L357.9 730.1Q351.1 732.9 340.9 731.1L341.1 720L336 721Z',
    linen,seam,.94);
  fill('M335.5 719L338.1 714Q339.9 716 340 711L341.7 719.5L338.6 720L338.4 718.3ZM356.5 713.8L358.4 709L357.5 716L356.4 723.4L355.5 718Z', '#ae8768');
  fill('M346.2 705.1L351 704.5L355 705.4L348 706.6L340.8 709.2', '#fff9df');
  fill('M353.9 709.2L350.2 724.4L355.5 724.9L352.9 725.3L355.5 727.6L354.5 729.3L347.5 729.5Z', '#eec298');
  line('M340.2 710.5L341.3 719.1L341.7 721', '#725349',.82);
  line('M341.2 706.7L346.8 704.9L352.3 704.9M354.2 723.2L356.7 726.7', '#fffadf',.94);
  rightArm(b, shot);
  leftArm(b, shot);

  // Sun-faded canvas satchel and the leather strap crossing the back.
  fill('M354.7 704.9L357.4 705.8L350.5 731.5L347.6 731.1Z', '#875125','#66371f',.61);
  line('M356.8 706L350 729.2', '#e9ac54',.9);
  ctx.save();
  ctx.translate(349,730);
  ctx.rotate(-.13*throwArm - .27*wind + .057*Math.sin(3.47*t));
  ctx.translate(-349,-730);
  fill('M348.2 729.6L355.6 729.6L359.5 731.1L359.8 741.7L358.9 743.5L348 743.7L346.7 742.6L346.8 736Z',
    wash(347,734,360,738,'#9f5a20','#e59424','#ffc34c'), '#44291e',1.02);
  fill([347.2,738.9,350.1,740.4,352,741.1,357.8,740.1,359.8,739.1,358.9,742.8,348,743.1], '#88501f8c');
  fill('M349.7 730L356.6 730Q360.4 730.6 360 732.8L359.8 736.1L357.6 738.4L352.6 738.5L350.2 737.5Z', '#f1a72b','#6c391e',.86);
  line('M351.3 731.5L356.8 731.2L359.5 732.5M348 739.7L348.2 740.8M357.1 740.4L358.1 740.3', '#ffd563',.61);
  line('M353.7 737.9L353.8 742.2M349.8 732L349.5 737.5M358.6 737L358.6 742.4', '#6a3b1e',.95);
  dab(353.1,738.5,1.6,1.2,'#ffcd76');

  ctx.restore();

  // Short, windblown hair in three planes. Only a trace of the turned
  // cheek breaks the silhouette against the clouds.
  ctx.save();
  ctx.translate(350.1,701.4);
  ctx.rotate(head);
  ctx.translate(-350.1,-701.4);
  if(link>.05) {
    ctx.save();
    ctx.globalAlpha=link;
    fill('M344 692.3L349.2 692L349.5 699.9L345.4 700.4L343.2 698.9L343.1 697.5L341.9 696.7L343.3 695Z','#fcbb7a',seam,.49);
    ctx.restore();
  }
  fill('M353.9 694L355.9 694.1L355.4 697.3L353.3 699.2L352.6 695.9Z', '#c68a59', '#643a2a',.57);
  fill('M346.6 700.4L345.9 698.7L344.6 698.7L345 697.1L342.9 696.1L343.8 694.9L342.4 693.2L344.1 692.6L343.5 690.4L345.3 690.9L345.9 688.8L347.7 689L348.4 687.3L349.2 688.1L350.1 686.7L351.4 688L353.8 687.6L354 689.2L355.5 688.8L355.3 690.4L356.9 691.5L355.9 692.9L357 694.5L355.2 694.5L355.3 696.8L354.1 697.5L353.2 699.6L352.5 699.3L352.3 701L348.7 701.5L347.5 700.4L346.8 701.2Z',
    '#100f16','#130e14',.46);
  fill('M344.7 691L346.4 691.5L346.8 689.9L349 689.9L350.4 688L351.6 689.4L353.9 689L353.1 690.6L355.5 691.8L352.4 691.3L351.8 693.6L350.8 691.8L347 694L347.4 692L344.8 693.2Z', '#2c2528');
  line('M354.3 690.1L355.2 692.1M355.3 694.9L355.4 695.7', '#7b5845',.38);
  const locks = .96*Math.sin(t*6.71) + wind*1.81;
  fill([346,690,342-locks,689.1,344.6,691.5,341.6-locks,692.6,344.4,693.7,
    341-locks*.68,694.4,344.3,696.3,346.6,695], '#14111b');
  line([345.7,691,343.7-locks,690.1], '#53434a',.47);
  ctx.restore();
  ctx.save();
  ctx.translate(350.8,710.8);
  ctx.rotate(.11*throwArm+.32*wind-.087*read+.49*link);
  ctx.scale(1-.25*link,1-.12*link);
  ctx.translate(-350.8,-710.8);
  coat(b,t,wind);
  ctx.restore();
  ctx.restore();
}

function leftArm(b: Brushes, shot: SeaShot) {
  const {ctx, fill, line} = b;
  const {ex,ey,lx,ly,leftAngle,link} = shot;
  const arm = [339,710,ex,ey,lx,ly];
  line(arm,seam,5.12);
  line(arm,'#d99c72',3.79);
  line([ex-.84,ey-.65,lx-.97,ly-.48],'#ffe6ab',1.02);
  ctx.save();
  ctx.translate(339,710);
  ctx.rotate(leftAngle);
  fill('M-3.23 1.03Q-3.51 -2 1.3 -3.85L4 .13L3.34 11.11L-4.23 11.47L-3.45 7.82Z',linen,seam,.83);
  fill([-3.27,1.31,-2.34,8.51,-3.76,10.47,1.4,10.37,.91,7,-1.29,7.56],'#dba47e');
  line([-3.88,9.47,2.91,9.32],'#936859',.57);
  line([-3.44,8.91,-2.83,2.91],rim,.79);
  ctx.restore();
  ctx.save();
  ctx.translate(lx,ly);
  ctx.rotate(.8*link);
  fill([-1.81,-2.09,-2.35,1.8,-.65,3.24,1.62,2.41,2.08,-.66,.29,-2.6],'#efba84',seam,.7);
  line([-.46,.16,-.8,2.21],'#bd7d61',.63);
  line([-1.43,-3.27,1.57,-3.27],'#232034',2.1);
  line([-1.43,-3.43,-.44,-3.43],rim,.56);
  if (link>.47) {
    ctx.globalAlpha=(link-.47)/.53;
    line([-2,1.99,-.4,2.87,1.14,2.43],'#fff8cc',1.13);
  }
  ctx.restore();
}

function rightArm(b: Brushes, shot: SeaShot) {
  const {ctx, fill, line} = b;
  const {elbowX: ex, elbowY: ey, handX:hx, handY:hy, upper, lower, wave} = shot;
  const shape = [357.7,708.6,ex,ey,hx,hy];
  line(shape,seam,5.51);
  line(shape,'#eca967',3.94);
  const nx = Math.sin(lower), ny = -Math.cos(lower);
  line([ex+.74*nx,ey+.74*ny,hx+.86*nx,hy+.86*ny],'#ffdfa4',1.33);
  line([ex-nx*1.47,ey-ny*1.47,hx-nx*1.28,hy-ny*1.28],'#ae5d44',.77);
  ctx.save();
  ctx.translate(357.65,708.55);
  ctx.rotate(upper);
  fill('M-1.5 -3.02Q1 -4.3 6.1 -3.79L12.95 -4.45Q15.2 -1.7 14.18 3.64L6.2 3.37L2 4.61L-2.34 2.41',linen,seam,.84);
  fill([.14,-2.46,11.85,-3.6,12.91,-1.57,7.37,-1.26,9.73,.01,6.3,-.28], '#fffde7');
  fill([.42,2.06,6.17,1.02,10.54,2.18,13.66,1.44,13.71,3.13,5.61,2.87,2.32,3.93], '#c28d67');
  line([11.74,-4.05,12.39,.32,12.1,3.11], '#866555',.56);
  ctx.restore();
  ctx.save();
  ctx.translate(hx,hy);
  ctx.rotate(lower+.26);
  fill('M-1.8 -1.6L1.2 -2.15L2.84 -1.63L3.37 .84L1.15 2.39L-1.9 1.29','#f9c98a',seam,.73);
  if(wave>.1) {
    for(let j=-1;j<=1;j++) {
      line([1.97,j,2.81+wave*(j===0?3.16:2.25),j*(1+wave*.89)],seam,1.66);
      line([1.97,j,2.58+wave*(j===0?3.16:2.25),j*(1+wave*.89)],'#ffe1aa',.93);
    }
  }
  line([.16,-1.58,1.67,-1.89,2.47,-1.16], '#fff2c8',.92);
  ctx.restore();
}

// The button line stays pinned. A wave travels along the hem, turning the
// underside of the cuff towards us a fraction later than the leading fold.
function coat(b: Brushes, t: number, wind: number): void {
  const {fill, line} = b;
  const wave = Math.sin(t * 2.85), curl = Math.sin(t * 3.96 - .67);
  const rise = (2.65 + 2.69*wind) * wave + 1.12 * curl + 1.44 * Math.sin(t * 1.35);
  const mid = .94 * Math.sin(t * 2.85 + 1.02) + .65 * Math.sin(t * 1.35 + .43);
  const roll = .91 * curl + 1.85 * Math.sin(t * 2.85 - .55);
  const x = 310 + .89 * Math.sin(t * 2.61) + .32 * curl;
  const tail = new Path2D();
  tail.moveTo(350.8,710.8);
  tail.bezierCurveTo(344.8,716.7,340.2,721.4,332.9,720.7+mid);
  tail.bezierCurveTo(325,720+rise,316.1,716.9+rise,x,726.1+rise);
  tail.quadraticCurveTo(x+3.9,731.4+rise,317,733.4+roll);
  tail.quadraticCurveTo(322,734.4+roll,327.1,732.5+mid);
  tail.bezierCurveTo(332.6,734+mid,336.1,736.7+mid,341.1,733.5);
  tail.quadraticCurveTo(347.8,729.4,349.6,718.5);
  fill(tail,linen);
  line(tail,'#66473b',.81);
  const lining = new Path2D();
  lining.moveTo(x+1.4,727.1+rise);
  lining.bezierCurveTo(x+3.8,721.7+rise,320.9,728.3+roll,323.8,733+roll*.65);
  lining.lineTo(317.2,733.5+roll);
  lining.closePath();
  fill(lining,'#a2826b','#725449',.53);
  const fold = new Path2D();
  fold.moveTo(348.8,717.7);
  fold.quadraticCurveTo(337.3,724.9+mid,327.7,728.9+roll*.64);
  fold.lineTo(334,727.3+mid);
  fold.lineTo(331,732.3+mid);
  fold.closePath();
  fill(fold,'#cfa37d');
  line([348.2,718,336.8,725+mid,329,728.3+roll*.64], '#92705c',.77);
  line([343.5,717.6,336.5,721.8+mid,325.2,722.2+rise*.77], '#e7c49a',.78);
  line([346.7,723.3,343.8,728.3,339.5,732.6,335.7,733.5+mid], '#fff9e3',1.12);
  line([x+1.1,725.9+rise,x+3.7,723.4+rise,x+7.6,721.4+rise], '#fff7d5',.85);
}
