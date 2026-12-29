import type {Reel} from '../../../scenery/reel';
import {archLayers} from './arch';
import {kitchenLayers} from './bakery';
import {Pen} from './brush';
import {costumes} from './crowd';
import {inside} from './gift';
import {farewell,laneLayers} from './lane';
import {onward} from './relay';
import {meeting} from './reunion';

export const hearth:Reel={
  layers:[...kitchenLayers,...laneLayers],
  draw(ctx,f) {
    const p=new Pen(ctx);
    if(f.time<47.6) inside(p,f,f.time);
    else farewell(p,f,f.time);
  },
};

export const procession:Reel={
  layers:[...archLayers,costumes],
  draw(ctx,f) {
    const p=new Pen(ctx);
    if(f.time<36.4) meeting(p,f,f.time);
    else onward(p,f,f.time);
  },
};
