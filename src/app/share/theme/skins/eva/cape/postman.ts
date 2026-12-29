import {Reel} from '../tram/art';
import {planes} from '../planes';
import {closedBox,dawn} from './morning';
import {sunset,day} from '../tram/water';
import {trainCel} from '../tram/train';
import {crossing} from '../tram/bridge';
import {capeCel} from '../tram/flight';
import {highlands} from '../tram/summit';
import {garden} from './coast';
import {lacquer,woodwork} from './saloon';
import {putItOn,salute,departureWindow} from './brim';
import {backToTrain,passing,takeCap} from './panes';

export const postman:Reel={
  layers:[sunset,trainCel,crossing,capeCel,garden,highlands,woodwork,lacquer,day,planes[1],planes[4],closedBox],
  draw(c,f){
    const s=f.time;
    if(s<3.94)backToTrain(c,f,s);
    else if(s<17.65)passing(c,f,s-3.94);
    else if(s<21.35)takeCap(c,f,s-17.65);
    else if(s<27.02)putItOn(c,f,s-21.35);
    else if(s<30.45)salute(c,f,s-27.02);
    else if(s<34.82)departureWindow(c,f,s-30.45);
    else dawn(c,f,s);
  }
};
