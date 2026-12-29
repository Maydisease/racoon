import {cirrus,towers,fog} from './clouds';
import {spokes} from './sunrise';
import {ranges} from './hills';
import {city} from './city';
import {ruins} from './ruins';
import {arcade} from './arch';
import {walk,threshold} from './footing';

export type {DawnView} from './frame';
export {valley} from './background';
export {landing} from './landing';
export {drift} from './flora';

/** Keep these first when appending location-specific artwork to a reel. */
export const landLayers=[cirrus,towers,fog,spokes,ranges,city,ruins,arcade,walk,threshold] as const;
