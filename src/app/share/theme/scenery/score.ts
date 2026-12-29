/** Times are measured from the first frame, including the original short.
 * A cut occurs on that exact frame. Dissolves borrow the first second of
 * the incoming sequence. No overlap changes the length of either story. */
export type Join = 'cut' | 'dissolve' | 'mist' | 'light';
export interface Cue {
  key: string;
  title: string;
  at: number;
  join: Join;
  /** Extra lead time for especially detailed static artwork. */
  preload?: number;
}

export const duration = 600;

export function cueAt(score: readonly Cue[], time: number): number {
  let i=score.length-1;
  while(i>0 && time<score[i].at) --i;
  return i;
}

export function lengthOf(score: readonly Cue[], index: number): number {
  return (score[index+1]?.at ?? duration)-score[index].at;
}

export function joining(cue: Cue): number {
  if(cue.join==='cut') return 0;
  return cue.join==='mist' ? 1.58 : cue.join==='light' ? .76 : 1.14;
}
