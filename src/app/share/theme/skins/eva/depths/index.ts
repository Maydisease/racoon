import {Reel} from '../tram/art';
import {storm} from '../tram/water';
import {rainCel} from '../tram/train';
import {downpour} from '../tram/bridge';
import {capeCel} from '../tram/flight';
import {water} from './light';
import {wine} from './tide';
import {faded,aqueduct,column} from './piers';
import {fins} from './shoal';
import {dive} from './break';
import {plunge as breach,miss,pivot,catchUp} from './dive';
import {drawing,passage} from './passage';

export const plunge:Reel={
  layers:[storm,rainCel,downpour,capeCel,water,wine,faded,aqueduct,column,fins],
  draw(c,f) {
    const t=f.time;
    if(t<15.19)dive(c,f);
    else if(t<20.77)breach(c,f);
    else if(t<25.56)miss(c,f);
    else if(t<31.61)pivot(c,f);
    else if(t<36.94)catchUp(c,f);
    else if(t<41.72)drawing(c,f);
    else passage(c,f,t-45,{sky:4,ruin:6,arch:7,fish:9});
  }
};

export {soundings} from './soundings';

export {sorting} from './sorting';
