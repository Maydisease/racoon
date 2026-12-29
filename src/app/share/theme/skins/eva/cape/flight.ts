import {Reel} from '../tram/art';
import {capeCel} from '../tram/flight';
import {opticLayers,lensRoom} from './optic';
import {garden} from './coast';
import {afterRing,hull,portCel} from './port';
import {arrival,slalom,updraft} from './currents';

import {terraces,tiles,overTown} from './hillside';
import {attic} from './sill';
import {windowLight} from './grandmother';
import {homeWind} from './headwind';
import {collect} from './collect';
import {skiff} from './cutter';
import {leviathan} from './keel';
import {emergence} from './bell';

export const flight:Reel={
  layers:[...opticLayers,capeCel,garden,afterRing,hull,portCel,leviathan,skiff,terraces,tiles,attic],
  draw(c,f) {
    const s=f.time;
    if(s<5.5)updraft(c,f);
    else if(s<10.5)lensRoom(c,f,s-5.5,0);
    else if(s<15.86)slalom(c,f);
    else if(s<28.56)arrival(c,f);
    else if(s<34)emergence(c,f,8);
    else if(s<37.72)overTown(c,f,s-34,10);
    else if(s<43.36)windowLight(c,f,s-37.72,12);
    else if(s<48.09)homeWind(c,f,s-43.36);
    else collect(c,f,s-48.09);
  }
};
