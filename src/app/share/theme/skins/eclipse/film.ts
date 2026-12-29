import {feature} from '../../scenery/feature';
import {motion} from './motion';
import {score} from './score';

// Only the standalone theater extends the looping login scene into a film.
export const film = feature(motion, score,
  () => import('./library').then(m => m.library),
  () => new Worker(new URL('./feature.worker', import.meta.url), {type: 'module'}),
);
