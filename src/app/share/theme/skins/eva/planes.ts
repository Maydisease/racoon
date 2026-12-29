import {crop, Painter} from '../../scenery/paint';
import {paintHeavens, paintCoast} from './coast';
import {paintClouds} from './clouds';
import {paintFarRing, paintNearRing} from './ring';
import {paintSeawall} from './seawall';

export const planes = [
  paintHeavens,
  crop(paintFarRing,[992,0,288,640],1.2),
  crop(paintClouds,[0,0,1586,768]),
  crop(paintCoast,[0,640,1586,352]),
  crop(paintNearRing,[1024,0,562,768],1.25),
  crop(paintSeawall,[0,0,912,992],1.92),
] as const satisfies readonly Painter[];
