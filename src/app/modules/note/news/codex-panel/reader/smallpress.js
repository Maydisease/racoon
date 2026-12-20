// Original miniature relief cuts, drawn at type-setting time in page coordinates.
export function woodcut(c,which,x,y,w,h){
 const ink='#28241e',paper='#f6f0df',wash='#d7ceba',mid='#736956'
 let state=38337+81*which
 const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
 c.save();c.translate(x,y);c.scale(w/220,h/180)
 c.beginPath();c.rect(0,0,220,180);c.clip()
 function box(x,y,w,h,col=ink){c.fillStyle=col;c.fillRect(x,y,w,h)}
 function line(x,y,X,Y,r=1,col=ink){
   c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.lineWidth=r;c.strokeStyle=col;c.stroke()
 }
 function oval(x,y,a,b,col=ink){
    c.fillStyle=col;c.beginPath();c.ellipse(x,y,a,b,0,0,Math.PI*2);c.fill()
 }
 function shape(P,col=ink){
   c.beginPath();c.moveTo(P[0],P[1])
   for(let i=2;i<P.length;i+=2)c.lineTo(P[i],P[i+1])
   c.closePath();c.fillStyle=col;c.fill()
 }
 function trails(y0,y1,n,col=mid){
   for(let i=0;i<n;i++){
     const t=rand()*242-22,u=y0+rand()*(y1-y0)
     line(t,u,t+3+35*rand(),u+.7*rand(),.47+rand()*.87,col)
   }
 }
 function ridge(x,y,w,h,col){
   for(let i=0;i<w;i++){
     const k=i/w
     let top=y-h*(Math.pow(Math.sin(k*Math.PI),1.2)*(.72+.18*Math.cos(k*15)+.12*Math.sin(k*32))+.042*rand())
     line(x+i,top,x+i,y,1.3,col)
     if(i%3===0)line(x+i,top,x+i-8,top+6+rand()*17,.83,paper)
   }
 }
 function birds(x,y){
   for(let [a,b,k] of [[0,0,1],[-19,9,.71],[23,-5,.54]]){
     let u=x+a,v=y+b
     shape([u-11*k,v-5*k,u-3*k,v-4*k,u,v-1*k,u+6*k,v-5*k,u+12*k,v-5*k,u+5*k,v-2*k,u,v+3*k],ink)
   }
 }
 function boat(x,y,s=1){
   c.save();c.translate(x,y);c.scale(s,s)
   shape([-44,-6,-19,-2,21,-3,45,-8,29,5,-30,5])
   line(0,0,0,-63,2.6)
   shape([3,-59,26,-13,3,-8])
   shape([-3,-51,-4,-9,-28,-13,-20,-42],mid)
   for(let t=0;t<5;t++)line(-16-t*2,-41+7*t,-4,-45+7*t,1,paper)
   line(-35,8,42,8,1.5);line(-14,11,20,11,1)
   c.restore()
 }
 function tower(x,y,s=1){
   c.save();c.translate(x,y);c.scale(s,s)
   shape([-7,-99,7,-99,12,0,-12,0])
   for(let k=0;k<6;k++){
     const yy=-96+k*15,r=14+k*2.8
     shape([-r-7,yy-3,-r,yy,-4,yy-6,0,yy-9,5,yy-5,r,yy,r+7,yy-3,r-2,yy+5,-r+2,yy+5])
     line(-r+4,yy+3,r-4,yy+3,.9,paper)
     box(-4,yy+6,2.7,5,paper);box(2,yy+6,2,5,paper)
   }
   line(0,-118,0,-93,2.5)
   for(let k=0;k<4;k++)oval(0,-113+3*k,1.7+k*.46,1)
   c.restore()
 }
 box(0,0,220,180,paper)
 trails(0,168,194,'#b7aa91')
 if(which===0||which===3||which===7){
   const sunset=which===7
   if(sunset){box(0,0,220,118,mid);trails(0,92,158,ink)}
   const sun=which===3?48:160
   oval(sun,42,23,23,sunset?paper:ink)
   for(let j=0;j<6;j++)line(sun-26,44+4*j,sun+26,44+4*j,1+j*.21,sunset?mid:paper)
   ridge(-32,92,244,44,'#b6aa93');ridge(80,101,188,52,mid);ridge(-66,113,201,69,mid)
   box(0,113,220,72,wash);trails(114,184,118)
   for(let j=0;j<17;j++)line(sun-13+rand()*12,114+j*3.5,sun+6+rand()*17,114+j*3.5,2,paper)
   if(which!==3){
     tower(48,101,.83);ridge(-30,139,133,69,ink);boat(153,145,.72)
     if(!sunset)birds(99,31)
   }else{
     tower(176,114,.67);ridge(131,121,119,32,ink);boat(73,145,1.44);boat(182,127,.37);birds(115,27)
   }
 }else if(which===1){
   // A porcelain cup and a sprig of new tea.
   box(0,119,220,65,wash);trails(122,180,90)
   oval(99,146,87,17);oval(99,141,89,16,paper);oval(99,141,75,11,mid);oval(99,139,68,9,paper)
   oval(160,92,32,28);oval(160,91,24,21,paper)
   shape([34,70,47,119,73,140,121,140,146,120,162,70])
   shape([44,72,57,114,80,136,116,136,140,114,154,72],paper)
   for(let j=0;j<13;j++)line(48+j*3,86,73+j*1.12,130,.93)
   for(let k=0;k<10;k++)oval(55+10*k,93-5*((k-4.5)/5)**2,2.4,2)
   oval(98,70,65,12);oval(98,68,61,10,paper);oval(98,70,55,7)
   for(let k=0;k<3;k++){
     c.beginPath();c.moveTo(74+23*k,63);c.bezierCurveTo(108+25*k,46,47+23*k,39,84+22*k,12)
     c.lineWidth=2.5-k*.4;c.strokeStyle=mid;c.stroke()
   }
   for(let i=0;i<2;i++){
    c.save();c.translate(i*220,i?132:30);if(i)c.rotate(Math.PI)
    line(-10,22,48,0,2);shape([9,15,24,27,50,22,34,13]);shape([23,8,47,8,68,-8,48,-6]);shape([14,10,15,-7,37,-16,27,4])
    c.restore()
   }
 }else if(which===2){
   // Electric streetcar and rails.
   for(let i=0;i<15;i++){
     let x=i*17-12,top=38+rand()*55
     box(x,top,16,92,mid);box(x+2,top+3,12,86,wash)
     for(let j=top+11;j<124;j+=13){box(x+3,j,3,7);box(x+10,j,3,7)}
   }
   box(0,129,220,57,wash)
   line(55,127,24,180,4);line(136,127,198,180,4)
   line(0,42,222,11,1.7);line(9,19,218,34,1.3);line(97,51,81,34,3);line(81,34,118,22,3)
   shape([27,50,38,41,133,41,194,69,195,135,143,154,27,150])
   box(33,54,103,82,paper);box(38,96,93,35,mid)
   for(let j=0;j<3;j++){box(38+j*32,60,28,33);box(41+j*32,61,19,9,mid)}
   box(35,45,93,6,mid);box(66,43,38,9,paper)
   for(let j=0;j<5;j++)box(144+10*j,61+j*3,6,32-j*2,wash)
   for(let j=0;j<9;j++)line(144,101+j*5,189,101+j*3,.85,paper)
   oval(85,114,11,11);oval(85,114,7,7,paper)
   box(38,144,17,15);box(114,144,17,15);line(26,141,143,141,2,paper)
 }else if(which===4){
   // A reading lamp over a stack of sewn bindings.
   box(0,0,220,173,mid);trails(0,175,271,ink)
   shape([88,63,182,63,230,159,-31,159],paper)
   box(134,42,6,106);oval(137,146,34,7)
   shape([91,14,168,14,195,68,66,68]);oval(130,15,39,6)
   for(let i=0;i<11;i++)line(98+i*6,20,82+i*9,64,1.8,mid)
   oval(130,68,65,8);oval(130,68,56,4,paper)
   for(let k=0;k<3;k++){
     const x=7+10*(k%2),y=136-18*k
     box(x,y,104,20);box(x+17,y+3,82,12,wash)
     for(let t=1;t<=3;t++)line(x+14,y+3+3*t,x+97,y+3+3*t,.7,mid)
     line(x+8,y+1,x+8,y+16,2,paper)
   }
   trails(160,185,32,paper)
 }else if(which===5){
   // White herons over the reed bed.
   ridge(-30,122,262,52,mid);box(0,122,220,60,wash);trails(124,182,75)
   oval(154,40,30,30,mid)
   for(let j=0;j<2;j++){
    c.save();c.translate(85+70*j,57+31*j);c.scale(1-.33*j,1-.33*j)
    const wings=[-35,4,-58,-16,-53,-16,-79,-40,-32,-26,4,-3,26,-33,80,-48,53,-28,60,-27,33,1,8,10,-12,10]
    shape(wings);shape([-15,1,-42,-23,3,-5,38,-32,15,-3,3,6],paper)
    line(-4,4,28,7,6);oval(29,7,6,4);line(30,7,48,10,2.6)
    line(-18,6,-51,10,2.4)
    c.restore()
   }
   for(let j=0;j<35;j++){
     let x=220*rand(),a=42*(rand()-.5),y=162-58*rand()
     line(x,187,x+a,y,1.4);oval(x+a,y,2,9)
   }
 }else{
   // Old stone arch and tiled roofs.
   for(let i=0;i<6;i++){
    const x=-19+i*46,y=44+rand()*44
    box(x,y,46,91,wash);shape([x-9,y+2,x+26,y-22,x+52,y+2])
    for(let j=0;j<3;j++)box(x+4+j*14,y+8,7,15)
   }
   box(0,125,220,55,mid);trails(129,185,90,paper)
   c.beginPath();c.moveTo(0,128);c.quadraticCurveTo(113,41,220,128);c.lineTo(220,144);c.lineTo(0,144);c.closePath()
   c.fillStyle=ink;c.fill()
   oval(113,144,58,46,paper);box(44,144,131,52,mid);trails(146,185,60,paper)
   for(let i=0;i<18;i++){
     let x=13*i,y=129-42*Math.sin(x/220*Math.PI)
     line(x,y,x,y-16,3.6);line(x,y-13,x+13,116-42*Math.sin((x+13)/220*Math.PI),2)
   }
   boat(117,142,.56);birds(145,20)
 }
 for(let n=0;n<2800;n++)box(rand()*220,rand()*180,.5+rand()*2.3,.6,rand()<.45?'#34271b45':'#fff9ea60')
 c.lineWidth=3.2;c.strokeStyle=ink;c.strokeRect(0,0,220,180)
 c.restore()
}
