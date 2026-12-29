(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const films = JSON.parse($('data').textContent);
  $('data').remove();
  const groups = [...document.querySelectorAll('nav button')];
  const views = [...document.querySelectorAll('.take')];
  const stage = $('stage'), list = $('stills'), mat = $('mat');
  const videos = [$('oldMovie'), $('newMovie')];
  const double = n => String(n).padStart(2,'0');
  const format = f => double(Math.floor(f/3600))+':'+double(Math.floor(f/60)%60);
  const clamp = (v, lo=0, hi=1) => Math.min(hi,Math.max(lo,v));
  const initial = new URLSearchParams(location.search);
  const last = {
    eclipse:films.eclipse.pictures.findIndex(p=>p.frame===162*60),
    eva:films.eva.pictures.findIndex(p=>p.frame===159*60),
  };
  let film, still, ratio=.5, scale=1, panX=0, panY=0, drag;
  let generation=0, ticker=0, timer=0, running=false, loading=false;
  const timecode = f => {
    $('counter').textContent = format(f)+'.'+String(Math.round((f%60)*1000/60)).padStart(3,'0');
  };

  function divide(value) {
    ratio=clamp(value);
    stage.style.setProperty('--ratio',ratio*100+'%');
    stage.setAttribute('aria-valuenow',Math.round(ratio*100));
    stage.setAttribute('aria-valuetext','初版占 '+Math.round(ratio*100)+'%');
    $('old').setAttribute('aria-pressed',ratio===1);
    $('fresh').setAttribute('aria-pressed',ratio===0);
    $('wipe').setAttribute('aria-pressed',ratio>0&&ratio<1);
    $('oldLabel').hidden=ratio<.13;
    $('newLabel').hidden=ratio>.86;
    $('grip').hidden=ratio===0||ratio===1;
    $('divider').style.opacity=ratio===0||ratio===1?0:1;
  }
  function magnify(factor, x=.5, y=.5) {
    panX=clamp(x-(x-panX)*factor/scale,1-factor,0);
    panY=clamp(y-(y-panY)*factor/scale,1-factor,0);
    scale=factor;
    for(const view of views)view.style.transform='translate('+panX*100+'%,'+panY*100+'%) scale('+scale+')';
    stage.classList.toggle('zoom',scale>1);
    $('zoom').lastElementChild.textContent=scale+'×';
    $('zoom').setAttribute('aria-pressed',scale>1);
    $('hint').textContent=scale>1?'拖动画面移动，拖动白线对照':'拖动分界线比较细节';
  }
  function point(event) {
    const {left,top,width,height}=stage.getBoundingClientRect();
    return [(event.clientX-left)/width,(event.clientY-top)/height];
  }
  stage.onpointerdown=event=>{
    if(!event.isPrimary||event.button!==0)return;
    const [x,y]=point(event);
    const pan=scale>1&&(!event.target.closest('#divider')||ratio===0||ratio===1);
    stage.setPointerCapture(event.pointerId);
    drag={id:event.pointerId,x,y,pan,panX,panY};
    if(pan)stage.classList.add('moving');
    else divide(x);
  };
  stage.onpointermove=event=>{
    if(drag?.id!==event.pointerId)return;
    const [x,y]=point(event);
    if(drag.pan){
      panX=drag.panX+x-drag.x;
      panY=drag.panY+y-drag.y;
      magnify(scale);
    }else divide(x);
  };
  stage.onlostpointercapture=()=>{drag=null;stage.classList.remove('moving');};
  stage.ondblclick=event=>magnify(scale===1?2:1,...point(event));
  $('old').onclick=()=>divide(1);
  $('fresh').onclick=()=>divide(0);
  $('wipe').onclick=()=>divide(.5);
  $('zoom').onclick=()=>{
    if(scale===1){
      // At 2×, centre the subject just inside the new take so the
      // divider doesn't cross a pupil, a fingertip or a lit wick.
      const [x,y]=still.focus;
      const target=Math.abs(ratio-.5)<.07?.60:.5;
      magnify(2,clamp(2*x-target),clamp(2*y-.5));
    }else magnify(scale===3?1:3);
  };
  $('full').hidden=!document.fullscreenEnabled;
  $('full').onclick=async()=>{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await mat.requestFullscreen();
  };
  function notice(message,ms=0) {
    clearTimeout(timer);
    $('notice').textContent=message;
    $('notice').hidden=!message;
    if(ms)timer=setTimeout(()=>notice(''),ms);
  }
  function stop() {
    generation++;
    cancelAnimationFrame(ticker);
    loading=running=false;
    for (const video of videos) {
      video.pause();
      video.playbackRate=1;
    }
    stage.classList.remove('running');
    $('movie').lastElementChild.textContent='看片段';
    $('movie').setAttribute('aria-pressed',false);
    $('playIcon').setAttribute('d','M6 4 20 12 6 20Z');
    $('progress').hidden=true;
    $('progress').firstElementChild.style.width='0';
    notice('');
    if(still)timecode(still.frame);
  }
  // Keep the actual comparison frames embedded. An unavailable movie
  // should never hide them or prevent navigation between shots.
  function cue(video,url,at,token) {
    return new Promise((resolve,reject)=>{
      let timeout;
      const finish=error=>{
        clearTimeout(timeout);
        video.removeEventListener('loadedmetadata',seek);
        video.removeEventListener('seeked',arrived);
        video.removeEventListener('error',fail);
        if(error)reject(error);
        else resolve();
      };
      const fail=()=>finish(new Error('Local movie unavailable'));
      const arrived=()=>{
        if(token!==generation || Math.abs(video.currentTime-at)<.1)finish();
      };
      const seek=()=>{
        if(token!==generation||(!video.seeking&&video.readyState>=2&&Math.abs(video.currentTime-at)<.01)){
          finish();
          return;
        }
        video.currentTime=at;
      };
      timeout=setTimeout(fail,12000);
      video.muted=true;
      video.addEventListener('seeked',arrived);
      video.addEventListener('error',fail);
      if(video.getAttribute('src')!==url||video.error){
        video.preload='auto';
        video.addEventListener('loadedmetadata',seek);
        video.src=url;
        video.load();
      }else if(video.readyState>=1)seek();
      else video.addEventListener('loadedmetadata',seek);
    });
  }
  async function clip(){
    if(!films[film].links.length)return;
    if(running||loading){stop();return;}
    const token=++generation;
    const centre=still.frame/60;
    const begin=Math.max(0,centre-3),end=Math.min(600,centre+3);
    const [previous,latest]=videos;
    loading=true;
    notice('正在对齐片段…');
    $('movie').lastElementChild.textContent='返回静帧';
    $('playIcon').setAttribute('d','M5 5H19V19H5Z');
    $('movie').setAttribute('aria-pressed',true);
    try {
      await Promise.all(videos.map((video,i)=>cue(video,films[film].links[i],begin,token)));
      if(token!==generation)return;
      stage.classList.add('running');
      await Promise.all(videos.map(video=>video.play()));
      if(token!==generation)return;
      loading=false;running=true;
      $('progress').hidden=false;
      notice('');
      const tick=()=>{
        if(token!==generation)return;
        if(latest.error||previous.error){stop();notice('片段读取中断，已回到同帧对照。',3500);return;}
        const t=latest.currentTime;
        if(t>=end||latest.ended){stop();return;}
        const delta=t-previous.currentTime;
        if(Math.abs(delta)>.12&&!previous.seeking)previous.currentTime=t;
        else previous.playbackRate=Math.abs(delta)<.017?1:1+clamp(delta,-.08,.08);
        $('progress').firstElementChild.style.width=100*clamp((t-begin)/(end-begin))+'%';
        timecode(Math.floor(60*t));
        ticker=requestAnimationFrame(tick);
      };
      tick();
    } catch {
      if(token!==generation)return;
      stop();
      notice('请把两版影片留在各自的原目录。仍可拖动查看静帧。',4600);
    }
  }
  $('movie').onclick=clip;
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});

  function ensureVisible() {
    const active=list.querySelector('[aria-current]');
    if(!active)return;
    const bounds=active.getBoundingClientRect(),box=list.getBoundingClientRect();
    if(bounds.top<box.top||bounds.bottom>box.bottom)list.scrollTop+=bounds.top-box.top-(list.clientHeight-bounds.height)/2;
    if(bounds.left<box.left||bounds.right>box.right)list.scrollLeft+=bounds.left-box.left-(list.clientWidth-bounds.width)/2;
  }
  window.addEventListener('resize',ensureVisible);
  document.addEventListener('fullscreenchange',ensureVisible);

  function choose(key,index) {
    stop();
    const {pictures}=films[key];
    if(film!==key) {
      film=key;
      document.body.dataset.film=key;
      $('movie').hidden=!films[key].links.length;
      for(const button of groups)button.setAttribute('aria-pressed',button.dataset.id===key);
      videos.forEach(video=>{video.removeAttribute('src');video.load();});
      list.replaceChildren(...pictures.map(({title,frame,thumb},i)=>{
        const button=document.createElement('button');
        const image=new Image();
        image.src=thumb;image.alt='';
        const span=document.createElement('span');
        const clock=document.createElement('time');
        span.textContent=title;
        clock.textContent=format(frame);
        span.append(clock);
        button.append(image,span);
        button.onclick=()=>choose(key,i);
        return button;
      }));
    }
    index=clamp(Math.round(Number(index)||0),0,pictures.length-1);
    last[key]=index;
    still=pictures[index];
    $('before').src=still.a;
    $('after').src=still.b;
    $('shot').textContent=still.title;
    $('description').textContent=still.note;
    $('position').textContent=double(index+1)+' / '+double(pictures.length);
    $('fullFilm').href='preview.html?film='+key+'&t='+Math.max(0,still.frame/60-3);
    $('prev').disabled=index===0;
    $('next').disabled=index===pictures.length-1;
    timecode(still.frame);
    for(const [i,item] of [...list.children].entries()){
      if(i===index)item.setAttribute('aria-current','true');
      else item.removeAttribute('aria-current');
    }
    ensureVisible();
    magnify(1);
    divide(ratio===0||ratio===1 ? .5 : ratio);
  }
  for(const button of groups)button.onclick=()=>choose(button.dataset.id,last[button.dataset.id]);
  $('prev').onclick=()=>choose(film,last[film]-1);
  $('next').onclick=()=>choose(film,last[film]+1);
  document.addEventListener('keydown',event=>{
    if(event.ctrlKey||event.altKey||event.metaKey)return;
    switch(event.key.toLowerCase()) {
      case 'arrowleft':divide(ratio-(event.shiftKey?.01:.05));break;
      case 'arrowright':divide(ratio+(event.shiftKey?.01:.05));break;
      case 'home':divide(0);break;
      case 'end':divide(1);break;
      case 'arrowup':$('prev').click();break;
      case 'arrowdown':$('next').click();break;
      case 'z':$('zoom').click();break;
      case 'f':$('full').click();break;
      case 'escape':stop();break;
      case ' ':
        if(event.target instanceof HTMLButtonElement)return;
        clip();break;
      default:return;
    }
    event.preventDefault();
  });
  const start=initial.get('film')==='eva'?'eva':'eclipse';
  choose(start,initial.get('shot')??last[start]);
})();
