import {Brush,crop} from '../../../../scenery/paint';
import {Plate} from '../../citadel/plate';
import {buttress,cliff} from '../../airway/basalt';
import {ellipse,fleur,gild,metal} from '../../airway/brass';
import {block,cutStone,drum,ink,recess,ring,sienna,sunlit,umber} from './stone';
import {creeper,grass,thicket} from './flora';
import {vault} from './arch';
import {chain} from './footing';

const stone={ink:'#160f19',side:'#32212c',wall:'#543036',lit:'#9f5b3b',edge:'#eaa954'};

function stump(p:Plate,x:number,y:number,w:number,h:number,level:number):void{
  const a=x-w*.5,b=x+w*.5;
  const outline=[a,y+3,a+w*.12,y-4,x-4,y+2,x+w*.23,y-9,b,y+4,b,y+h,a,y+h];
  cutStone(p,outline,metal(p,a,b,sienna,umber,recess,ink),1.48,.97);
  for(let v=y+17;v<y+h;){
    const d=p.rnd(16,32);
    drum(p,x,v,w,d,level);
    v+=d;
  }
  cutStone(p,[a,y+3,x-3,y-.73,x+w*.26,y-9,b,y+4,x+w*.18,y+8,x-9,y+6,a,y+3],sunlit,.76);
  ring(p,x,y+h*.47,w*1.18,11,level);
  if(h>160)ring(p,x,y+h*.84,w*1.16,14,level);
  grass(p,x-4,y+3,w*.023,17);
}

function gate(p:Plate):void{
  const c=p.c;
  // The second arch has lost its east spring and most of its crown.
  c.save();
  c.translate(1081,-148);
  for(let i=0;i<8;i++){
    block(p,-177,23*i,41,23,1);
    block(p,107,23*i,59,23,1);
  }
  vault(p,0,0,119,46,19,1,0,5);
  vault(p,0,0,119,46,19,1,14,19);
  vault(p,0,0,164,19,19,0,0,4);
  vault(p,0,0,164,19,19,0,15,19);
  c.restore();
  // A clear opening through both orders looks out upon the sky.
  const x=1008,y=-201;
  vault(p,x,y,119,38,23,1);
  vault(p,x,y,159,17,23,1,0,10);
  vault(p,x,y,159,17,23,1,11,23);
  for(const d of [-1,1]){
    const a=x+d*147;
    for(let j=0;j<8;j++)block(p,a-39,y+j*29,78,29,1,1.27);
    for(let i=-1;i<=1;i++){
      const u=a+i*26;
      for(let j=0;j<7;j++)drum(p,u,y+j*33,24,33,i<1?2:1);
      ring(p,u,y+33,31,17,1);
      ring(p,u,y+167,32,17,2);
    }
    ring(p,a,y-7,94,28,2);
    ring(p,a,y+39,91,17,1);
    ring(p,a,y+194,93,17,1);
    stump(p,a+d*49,y-149,39,364,1);
    stump(p,a+d*76,y-103,23,339,2);
    const u=a+d*42;
    for(const v of [y-46,y+144]){
      p.fill(ellipse(u,v,13),recess,ink,2.49);
      gild(p,ellipse(u,v,11.71),.83,sienna,umber);
      fleur(p,u,v,8.61);
    }
  }
  chain(p,818,-177,1213,-192,93,52);
  for(const [u,v,dx,h] of [[811,-340,16,229],[839,-270,-7,131],[899,-330,22,86],
    [1121,-311,9,126],[1184,-289,-18,191],[1223,-283,25,174]]){
    creeper(p,u,v,dx,h,1.54);
    thicket(p,u,v,78,31,1.31);
  }
}

function ascent(p:Plate):void{
  for(let j=0;j<29;j++){
    const f=j/29;
    const x=877-251*f,y=269+526*f;
    const w=118+46*f;
    const t=21+2*f;
    block(p,x,y,w,t,1,1.29,.48);
    cutStone(p,[x,y,x+17,y-8,x+w+12,y-7,x+w,y,x,y],j%5===3?'#9d6042':sienna,1.21,.66);
    if(j%2===0)grass(p,x+w*.86,y,.61,8);
  }
  for(let j=0;j<14;j++){
    const x=847-17.62*j,y=198+37.8*j;
    block(p,x,y,29,88,1,1.35,.72);
    block(p,x-3,y-2,34,15,2,1.21,.8);
    p.line([x-1,y-.74,x+28,y-1.14],sunlit,1.62);
  }
}

function ruin(c:Brush):void{
  c.lineCap='round';
  c.lineJoin='round';
  const p=new Plate(c,68279);
  cliff(p,[633,339,743,178,781,114,820,18,927,-29,1073,-37,1180,-121,
    1313,-179,1436,-239,1511,-281,1642,-260,1776,-211],1014,stone,.057,1.38);
  gate(p);
  for(let j=0;j<19;j++){
    const x=927+j*32,y=-19-j*13;
    block(p,x,y,45,364,1,1.57,.43);
    block(p,x-4,y,45,21,2,1.12,.73);
  }
  stump(p,1421,-472,72,515,1);
  stump(p,1478,-415,42,452,2);
  stump(p,1333,-321,44,361,1);
  for(const [x,y,w,h] of [[1132,-66,52,731],[1269,-174,41,852],[1388,-214,62,811]]){
    buttress(p,x,y,h,w,stone);
  }
  cliff(p,[522,214,559,144,587,96,637,45,738,29,804,1,854,-27,937,-28,
    1041,-61,1129,-80,1354,-71,1440,-136,1505,-129,1675,-85,1768,-35],
    1097,stone,.081,1.47);
  for(const [x,y,w,h] of [[712,-106,42,191],[766,-158,29,216],[645,-48,24,162],
    [743,-73,19,113],[533,-16,23,113],[569,-44,37,129]]){
    stump(p,x,y,w,h,1);
  }
  for(const [x,y,w,h] of [[903,45,41,572],[1036,-12,49,712],[1290,-53,42,722]]){
    buttress(p,x,y,h,w,stone);
  }
  for(let y=7;y<914;y+=33){
    for(let x=493;x<769;){
      const w=p.rnd(31,82);
      block(p,x,y,w,33,p.rnd(.5,2.32),1.43,.57);
      x+=w;
    }
  }
  for(let j=0;j<7;j++){
    const x=544+j*17;
    drum(p,x,24,16,464,j<2?1:0);
    ring(p,x,146,17,12,0);
    ring(p,x,427,21,17,0);
  }
  for(let j=0;j<18;j++){
    const x=786+j*11;
    block(p,x,52,19,222-j*5,j%3?1:0,1.14,.46);
    ring(p,x+9,102,21,14,1);
  }
  ascent(p);
  for(const [x,y,s] of [[742,-105,1],[725,-39,1.53],[811,-58,1.64],[542,-18,.93],[938,217,1.21]]){
    thicket(p,x,y,123*s,52*s,s);
    creeper(p,x-17,y-1,-31,p.rnd(99,238),s);
    creeper(p,x+13,y,24,p.rnd(78,158),s);
  }
  c.globalCompositeOperation='source-atop';
  c.fillStyle=p.wash(-388,428,'#ffbb771c','#2c112813','#160d1b7c');
  c.fillRect(422,-583,1410,1601);
  // A raw split on the lee side. A very distant camera sees the back
  // edge of the peak as well as its front, and mist lower down.
  c.globalCompositeOperation='destination-in';
  const edge=p.chip([424,-567,1476,-567,1556,-281,1642,-208,1654,-126,1691,-107,
    1681,-41,1732,36,1716,188,1741,229,1709,308,1712,416,1658,403,1634,504,
    1655,595,1586,673,1532,883,1524,979,424,979,424,-567],9.52,4.2);
  p.fill(edge,p.wash(669,900,'#fff','#fffe','#fff9','#fff0'));
}

export const ruins=crop(ruin,[424,-554,1364,1460],1.12);
