import * as T from 'three'
import {raster} from './atelier.js'
import {woodcut} from './smallpress.js'
import {edition} from './edition.js'

const ink='#261f18',serif='"Songti SC","STSong","Noto Serif SC",serif'
const punct='，。！？」、：“'
function linesOf(text,n){
 const lines=[]
 while(text.length){
   let k=n
   if(text.length===k+1)k-=2
   if(text[k]&&punct.includes(text[k]))k++
   lines.push(text.slice(0,k))
   text=text.slice(k)
 }
 return lines
}
export const editionSize=edition.length
export function news(n){
 const [name,english,art,...stories]=edition[n]
 const tex=raster(768,720,(c,w,h)=>{
  c.fillStyle='#fffdf5';c.fillRect(0,0,w,h)
  c.fillStyle=c.strokeStyle=ink
  const set=(str,x,y,size,align='left',width=w)=>{
    c.font='900 '+size+'px '+serif;c.textAlign=align;c.fillText(str,x,y,width)
  }
  c.lineWidth=1.9;c.strokeRect(25,20,w-50,h-40)
  c.lineWidth=.72;c.strokeRect(29,24,w-58,h-48)
  c.font='bold 19px Georgia,serif';c.fillText(english,44,66,172)
  set(name,w/2,78,59,'center',315)
  set('第 '+(11+n)+' 版',w-47,65,24,'right')
  c.fillRect(37,92,694,5);c.fillRect(37,102,694,2)
  const article=(x,top,bottom,[title,body])=>{
   const span=211
   c.fillStyle=ink
   set(title,x,top+26,32,'left',span)
   c.fillRect(x,top+34,span,2.6)
   const space=bottom-top-44
   let count=Math.min(13,Math.max(9,Math.round(Math.sqrt(1.22*body.length*span/space))))
   const lines=linesOf(body,count)
   const dy=space/lines.length,em=Math.min(20,dy*.87,span/count)
   c.fillStyle='#3c332a'
   c.font='600 '+em+'px '+serif
   for(let k=0;k<lines.length;k++){
     const text=lines[k],width=span/Math.max(count,text.length)
     for(let j=0;j<text.length;j++)c.fillText(text[j],x+j*width,top+42+(k+.81)*dy,width)
   }
  }
  let index=0
  for(let i=0;i<3;i++){
   const x=44+i*232
   c.fillStyle=ink
   if(i>0)c.fillRect(x-11,116,1.7,548)
   if(i===art){
     woodcut(c,n,x,118,211,201)
     article(x,336,663,stories[index++])
   }else{
     article(x,117,380,stories[index++])
     article(x,400,663,stories[index++])
   }
  }
  let state=37+n
  const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
  for(let i=0;i<13000;i++){
   c.fillStyle=rand()<.53?'#ffffff4b':'#563f2419'
   c.fillRect(rand()*w,rand()*h,1+3*rand(),1)
  }
 })
 tex.name='folio-'+(11+n)
 tex.colorSpace=T.NoColorSpace
 return tex
}
