import {ashes} from './ashes';
import {shelf,transfer,cross} from './delivery';
import type {Reel} from '../../../scenery/reel';
import {archLayers} from '../hearth/arch';
import {costumes} from '../hearth/crowd';
import {Pen} from '../hearth/brush';
import {shaft,debris} from './shaft';
import {falling,catchRope,retrieve} from './fall';

export const rescue:Reel={
  layers:[...archLayers,costumes,...shaft,shelf],
  draw(c,f) {
    const t=f.time,p=new Pen(c);
    if(t<8.41)falling(p,f);
    else if(t<17.36)catchRope(p,f);
    else if(t<22.44)retrieve(p,f);
    else if(t<28.8)transfer(p,f);
    else if(t<35.84)cross(p,f);
    else ashes(p,f);
    debris(p,f);
  }
};

