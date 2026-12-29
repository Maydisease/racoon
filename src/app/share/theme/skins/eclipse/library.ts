import type {Reel} from '../../scenery/reel';
import type {score} from './score';
import {steps} from './descent';
import {hearth,procession} from './hearth';
import {ascent,squall,flotilla} from './airway';
import {belfry,peal} from './chimes';
import {rescue} from './abyss';
import {vigil,returning,morning} from './home';

export const library:Record<Exclude<typeof score[number]['key'],'opening'>,Reel>={
  steps,hearth,ascent,belfry,squall,rescue,procession,peal,flotilla,vigil,return:returning,morning,
};
