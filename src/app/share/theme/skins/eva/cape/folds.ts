import {Reel} from '../tram/art';
import {sunset} from '../tram/water';
import {capeCel} from '../tram/flight';
import {mapCel,memoryCel,replyCel,draftCel} from '../post/crayon';
import {desk} from '../carriage/studio';
import {garden} from './coast';
import {trace} from './read';
import {firstWings,instruction,pages,teacher} from './lesson';
import {bench,drawWing} from './bench';

import {lift,count,toss,crossing} from './launch';

/** 461–507 s. Past and present meet across a held gesture. */
export const folds:Reel={
  layers:[sunset,capeCel,garden,mapCel,memoryCel,replyCel,draftCel,bench,desk],
  draw(c,f){
    const s=f.time;
    if(s<3.81)trace(c,f,s);
    else if(s<7.32)teacher(c,f,s-3.81,true);
    else if(s<10.48)teacher(c,f,s-7.32,false);
    else if(s<13.54)pages(c,f,s-10.48);
    else if(s<20.89)drawWing(c,f,s-13.54);
    else if(s<26.8)instruction(c,f,s-20.89);
    else if(s<33.54)firstWings(c,f,s-26.8);
    else if(s<37.51)lift(c,f,s-33.54);
    else if(s<41.11)count(c,f,s-37.51);
    else if(s<43.71)toss(c,f,s-41.11);
    else crossing(c,f,s-43.71);
  }
};
