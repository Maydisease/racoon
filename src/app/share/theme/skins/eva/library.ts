import type {Reel} from '../../scenery/reel';
import type {score} from './score';
import {letter} from './post';
import {departure,washout,skyrail} from './tram';
import {carriage} from './carriage';
import {plunge,soundings,sorting} from './depths';
import {beacon,folds,flight,postman} from './cape';

export const library:Record<Exclude<typeof score[number]['key'],'opening'>,Reel>={
  letter,departure,carriage,washout,plunge,soundings,sorting,skyrail,beacon,folds,flight,postman,
};
