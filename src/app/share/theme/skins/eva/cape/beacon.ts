import {Reel} from '../tram/art';
import {sunset} from '../tram/water';
import {capeCel} from '../tram/flight';
import {mapCel} from '../post/crayon';
import {highlands} from '../tram/summit';
import {trainCel} from '../tram/train';
import {approach,dash,empty,hear} from './wait';
import {garden} from './coast';
import {letterboxCel} from './enamel';
import {putDown,catchLetter,breath,offer} from './delivery';
import {unfold,smile} from './read';

/** 411–461 s. Keep the moment when the fingers change owners in
 * real time. The close-up is a second lens on the same performance. */
export const beacon:Reel={
  layers:[sunset,capeCel,garden,mapCel,highlands,trainCel,letterboxCel],
  draw(c,f) {
    const s=f.time;
    if(s<5.96)approach(c,f,s);
    else if(s<10.99)empty(c,f,s-5.96);
    else if(s<15.48)hear(c,f,s-10.99);
    else if(s<21.52)dash(c,f,s-15.48);
    else if(s<23.46)putDown(c,f,s-21.52);
    else if(s<27.27)catchLetter(c,f,s-23.46);
    else if(s<31.96)breath(c,f,s-27.27);
    else if(s<38.76)offer(c,f,s-31.96);
    else if(s<44.86)unfold(c,f,s-38.76);
    else smile(c,f,s-44.86);
  }
};
