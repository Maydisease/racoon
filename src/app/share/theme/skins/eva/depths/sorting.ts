import {Reel} from '../tram/art';
import {register,print} from './register';
import {pinion} from './escapement';
import {rotunda} from './rotunda';
import {dispatch} from './dispatch';
import {fins} from './shoal';
import {departure} from './return';
import {water} from './light';
import {airmail} from './fountain';
import {edifice} from './station';
import {column,faded,aqueduct} from './piers';

export const sorting:Reel={
  layers:[rotunda,register,pinion,fins,column,print,airmail,water,faded,aqueduct,edifice],
  draw(c,f) {
    if(f.time<27.63)dispatch(c,f);
    else departure(c,f);
  }
};
