import type {LockSurface, LockSurfaceMotion, PanelBounds} from '../lock-motion';
import {boundsOf, Brush, Cel, HEIGHT, Painter, paintLayers, randomStream, releaseLayers, WIDTH} from './paint';
import {ease} from './direction';
import {Reel, ReelFrame, ReelSurfaces} from './reel';
import {Cue, cueAt, duration, joining, lengthOf} from './score';

interface Library {readonly [key: string]: Reel}
interface ReadyReel {
  reel: Reel;
  layers: Cel[];
  surfaces: ReelSurfaces;
}

interface Slot {
  controller: AbortController;
  reel?: Reel;
  ready?: ReadyReel;
  promise: Promise<void>;
}

/** The standalone player starts with the short scene. Load later chapters
 * and their worker only as playback approaches them. */
class LibraryCache {
  private library?: Promise<Library>;
  private readonly slots=new Map<number,Slot>();
  /** One copy per static drawing, including drawings shared with a reel
   * whose worker hasn't finished yet. The order may differ between reels. */
  private readonly plates=new Map<Painter,Cel>();
  private readonly failed=new Set<number>();
  private closed=false;

  constructor(private cues: readonly Cue[], private load: () => Promise<Library>,
              private worker: () => Worker, private scale: number, private software: boolean) {}

  private async paint(index: number, signal: AbortSignal, background: boolean) {
    const key=this.cues[index].key;
    const library=await (this.library??=this.load().catch(error => {
      this.library=undefined;
      throw error;
    }));
    signal.throwIfAborted();
    const slot=this.slots.get(index);
    if(!slot || slot.controller.signal!==signal) return;
    const reel=slot.reel=library[key];
    const indices:number[]=[];
    reel.layers.forEach((p,i) => { if(!this.plates.has(p)) indices.push(i); });
    const layers=await paintLayers(reel.layers,this.worker,this.scale,signal,key,indices,background);
    if(signal.aborted) {
      releaseLayers(layers);
      return;
    }
    layers.forEach((cel,i) => {
      const painter=reel.layers[indices[i]];
      // Seeking directly into a dissolve may start both workers at once.
      if(this.plates.has(painter)) releaseLayers([cel]);
      else this.plates.set(painter,cel);
    });
    slot.ready={reel,layers:reel.layers.map(p => this.plates.get(p)!),surfaces:new ReelSurfaces(this.software)};
  }

  private prune() {
    const retained=new Set<Painter>();
    for(const slot of this.slots.values()) slot.reel?.layers.forEach(p => retained.add(p));
    for(const [p,layer] of this.plates) {
      if(retained.has(p)) continue;
      releaseLayers([layer]);
      this.plates.delete(p);
    }
  }

  /** Retain one visible set and, only at a cut, its neighbour. A scrub can
   * invalidate an in-flight worker while a previous cue is still on screen. */
  select(index: number, next: number): void {
    if(this.closed) return;
    let changed=false;
    for(const [id,slot] of this.slots) {
      if(id===index || id===next) continue;
      slot.controller.abort();
      slot.ready?.surfaces.destroy();
      this.slots.delete(id);
      this.failed.delete(id);
      changed=true;
    }
    if(changed) this.prune();
    for(const id of [index,next]) {
      if(id<=0 || this.slots.has(id) || this.failed.has(id)) continue;
      const controller=new AbortController();
      const promise=this.paint(id,controller.signal,id>index).catch(() => {
        if(!controller.signal.aborted) this.failed.add(id);
      });
      this.slots.set(id,{controller,promise});
    }
  }

  get(index: number) { return this.slots.get(index)?.ready; }
  unavailable(index: number) { return this.failed.has(index); }
  async wait(index: number) {
    if(index<=0) return;
    const slot=this.slots.get(index);
    await slot?.promise;
    if(slot?.controller.signal.aborted || this.closed) return;
    if(!slot?.ready) throw new Error('Cannot draw cue '+this.cues[index].key);
  }
  destroy() {
    this.select(-1,-1);
    this.closed=true;
  }
}

type View = ReelFrame['view'];

/** Brake only the outgoing camera through a soft transition. Integrating
 * a linear drop in speed from 1 to 0 over two overlap lengths lands on
 * its last pose just as it disappears. Seeking into a blend uses the
 * very same time as playing through it. Hard cuts stay frame-accurate. */
function cameraTime(score: readonly Cue[], index: number, lap: number): number {
  const next=score[index+1];
  const span=next && joining(next);
  if(!span || lap<=next.at-span) return lap;
  const remaining=next.at+span-lap;
  return next.at-Math.max(1e-8,remaining*remaining/(4*span));
}

/** The film plates use a single lens, unlike the elastic prologue. Keep
 * an undistorted negative and take the same crop on the two sides. */
export function filmView(width: number, height: number): View {
  const zoom=Math.max(width/WIDTH,height/HEIGHT);
  const w=width/zoom, h=height/zoom;
  return [(WIDTH-w)*.5,(HEIGHT-h)*.49,w,h];
}

function expose(ctx: Brush, current: ReadyReel, seconds: number, time: number,
                duration: number, panel?: PanelBounds) {
  const {reel,layers}=current;
  const {width,height}=ctx.canvas;
  const view=filmView(width,height);
  const [x,y,w,h]=view;
  const z=width/w;
  const frame: ReelFrame={
    seconds,time,duration,layers,view,surfaces:current.surfaces,
    panel: panel ? {
      left:x+panel.left*w,right:x+(1-panel.left)*w,
      top:y+panel.top*h,bottom:y+panel.bottom*h,
    } : undefined,
    blit(i,px,py,pw,ph) {
      const [bx,by,bw,bh]=boundsOf(reel.layers[i]);
      ctx.drawImage(layers[i],px??bx,py??by,pw??bw,ph??bh);
    },
  };
  ctx.save();
  ctx.setTransform(z,0,0,z,-x*z,-y*z);
  ctx.lineCap='round';
  ctx.lineJoin='round';
  reel.draw(ctx,frame);
  ctx.restore();
}

/** A stationary, very low-opacity paper tooth. Only the film drawings get
 * it. The actual login controls never enter this compositing context. */
function paper(ctx: Brush): CanvasPattern | null {
  const c=document.createElement('canvas');
  c.width=c.height=512;
  const b=c.getContext('2d');
  if(!b) return null;
  const image=b.createImageData(c.width,c.height);
  const rng=randomStream(81245);
  for(let i=0;i<image.data.length;i+=4) {
    const value=rng()<.5 ? 5 : 255;
    image.data[i]=image.data[i+1]=image.data[i+2]=value;
    image.data[i+3]=rng()*11;
  }
  b.putImageData(image,0,0);
  return ctx.createPattern(c,'repeat');
}

/** The theater drives both canvases from one clock. prepareAt allows
 * exact frame seeking, including while playback is paused. */
interface FilmSurface extends LockSurface {
  prepareAt(seconds: number): Promise<void>;
}
export interface FeatureMotion extends LockSurfaceMotion {
  duration: number;
  chapters: readonly Cue[];
  createSurface(canvas: HTMLCanvasElement, images: readonly HTMLImageElement[], signal: AbortSignal,
                software?: boolean): Promise<FilmSurface>;
}

export function feature(opening: LockSurfaceMotion, score: readonly Cue[], load: () => Promise<Library>,
                        worker: () => Worker): FeatureMotion {
  const start=score[1].at;
  return {
    ...opening, duration, chapters:score,
    async createSurface(canvas,images,signal,software) {
      const original=await opening.createSurface(canvas,images,signal,software);
      const scale=Math.min(1.5,Math.max(1,Math.ceil(canvas.width/WIDTH*4)/4));
      const cache=new LibraryCache(score,load,worker,scale,!!software);
      let texture: CanvasPattern|null|undefined;
      let mix: Brush|null=null;
      let t=0, index=0, pos=0, blend=0, loop=0;
      let framePanel: PanelBounds|undefined;
      let mode: 'intro'|'film'|'hold'='intro';
      let openingTime=0;
      const select=(seconds: number) => {
        const lap=seconds%duration;
        const location=cueAt(score,lap);
        const entry=score[location];
        const local=lap-entry.at;
        const overlap=local<joining(entry);
        const following=score[location+1];
        const preload=following && lap>following.at-(following.preload ?? 12);
        const other=overlap ? location-1 : preload ? location+1 : -1;
        cache.select(location,other);
        return {lap,location,entry,local,overlap};
      };
      const dispose=()=>{
        cache.destroy();
        if(mix) mix.canvas.width=mix.canvas.height=0;
        mix=null;
        texture=null;
      };
      signal.addEventListener('abort',dispose,{once:true});
      return {
        async prepareAt(seconds) {
          const {location,overlap}=select(seconds);
          await Promise.all([cache.wait(location),overlap ? cache.wait(location-1) : undefined]);
        },
        draw(seconds,width,height,panel) {
          framePanel=panel;
          const {lap,location,entry,local,overlap}=select(seconds);
          const unavailable=cache.unavailable(location);
          if(!location || unavailable) {
            mode='intro';
            openingTime=unavailable ? lap%start : lap;
            original.draw(openingTime,width,height,panel);
            return;
          }
          if(!cache.get(location)) {
            // Keep the last complete frame until the worker has transferred
            // all layers. Never clear a scene between two asynchronous loads.
            mode='hold';
            return;
          }
          mode='film';
          t=cameraTime(score,location,lap);
          index=location;
          pos=t-entry.at;
          loop=ease(duration-1.64,duration,t);
          blend=overlap ? ease(0,joining(entry),local) : 1;
          if((index===1 && overlap) || loop>0) {
            openingTime=loop>0 ? 0 : start-1/60;
            original.draw(openingTime,width,height,panel);
          }
        },
        drawOverlay(ctx) {
          if(mode==='hold') return;
          const current=cache.get(index);
          if(mode==='intro' || !current) {
            original.drawOverlay?.(ctx,openingTime);
            return;
          }
          const {width,height}=ctx.canvas;
          const before=cache.get(index-1);
          const transition=blend<1 && (before || index===1);
          ctx.save();
          ctx.resetTransform();
          if(loop>0 || (index===1 && transition)) original.drawOverlay?.(ctx,openingTime);
          else ctx.clearRect(0,0,width,height);
          if(transition && before) {
            const time=cameraTime(score,index-1,t);
            expose(ctx,before,time,time-score[index-1].at,lengthOf(score,index-1),framePanel);
          }
          if(transition || loop>0) {
            if(!mix) mix=document.createElement('canvas').getContext('2d',{alpha:false});
            if(mix) {
              if(mix.canvas.width!==width) mix.canvas.width=width;
              if(mix.canvas.height!==height) mix.canvas.height=height;
              expose(mix,current,t,pos,lengthOf(score,index),framePanel);
              ctx.globalAlpha=blend*(1-loop);
              ctx.drawImage(mix.canvas,0,0);
              ctx.globalAlpha=1;
              const join=score[index].join;
              if(join==='light' || join==='mist') {
                const k=Math.sin(Math.PI*blend);
                ctx.globalAlpha=k*k*(join==='light'?.41:.21);
                ctx.fillStyle=join==='light'?'#fff2cd':'#96889d';
                ctx.fillRect(0,0,width,height);
                ctx.globalAlpha=1;
              }
            }
          } else {
            if(mix) { mix.canvas.width=mix.canvas.height=0;mix=null; }
            expose(ctx,current,t,pos,lengthOf(score,index),framePanel);
          }
          if(texture===undefined) texture=paper(ctx);
          if(texture) {
            ctx.globalAlpha=blend*(1-loop);
            ctx.fillStyle=texture;
            ctx.fillRect(0,0,width,height);
          }
          ctx.restore();
        },
        destroy() {
          signal.removeEventListener('abort',dispose);
          dispose();
          original.destroy();
        },
      };
    },
  };
}
