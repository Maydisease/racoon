import * as T from 'three'
// Three arrays of tapered cuts in fabric space. The channels separate long
// sweeping strokes, broken fine hatching and a sparse counter-grain.
let print
export function plate(){
 if(print)return print
 let seed=11317
 const rnd=()=>(seed=seed*16807%2147483647)/2147483647
 const cv=document.createElement('canvas')
 const c=cv.getContext('2d')
 cv.width=cv.height=768
 c.fillStyle='black';c.fillRect(0,0,768,768)
 c.globalCompositeOperation='lighter'
 function comb(color,a,count,w,l){
   for(let k=0;k<count;k++){
    const x=rnd()*768,y=rnd()*768,t=a+.36*(rnd()-.5)+.089*Math.sin(x*.04+y*.026)
    const length=l*(.28+.92*rnd()),h=w*(.27+rnd()),dy=.069*(rnd()-.5)*length
    c.fillStyle=color;c.globalAlpha=.51+.49*rnd()
    for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){
     const u=x+i*768,v=y+j*768
     if(u<-length||v<-length||u>768+length||v>768+length)continue
     c.setTransform(Math.cos(t),Math.sin(t),-Math.sin(t),Math.cos(t),u,v)
     c.beginPath();c.moveTo(0,0)
     c.quadraticCurveTo(length*.41,-h+dy,length,0)
     c.quadraticCurveTo(length*.65,h+dy,0,0);c.fill()
    }
   }
 }
 comb('#f00',.46,1640,5.1,109)
 comb('#0f0',.46,2400,3.15,66)
 comb('#00f',-1.014,1750,4.1,78)
 print=new T.CanvasTexture(cv)
 print.wrapS=print.wrapT=T.RepeatWrapping;print.anisotropy=6
 return print
}
