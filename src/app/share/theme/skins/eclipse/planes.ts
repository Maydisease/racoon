import {crop, Painter} from '../../scenery/paint';
import {paintStorm} from './storm';
import {paintCorona} from './corona';
import {paintCitadel, paintRamparts} from './citadel';
import {paintValley} from './valley';
import {paintBridge} from './bridge';

export const planes = [
  paintStorm,
  crop(paintCorona,[32,0,672,528],1.3),
  crop(paintValley,[0,496,1586,496]),
  crop(paintRamparts,[736,0,850,704],1.17),
  crop(paintCitadel,[624,320,962,672],1.15),
  crop(paintBridge,[0,576,736,416],2.25),
] as const satisfies readonly Painter[];
