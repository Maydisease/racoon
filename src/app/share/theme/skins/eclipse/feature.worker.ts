import {paintInWorker} from '../../scenery/paint';
import {library} from './library';

paintInWorker(key => library[key as keyof typeof library].layers);
