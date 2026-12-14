/* Racoon's public demo is self-contained. Only constant sample data enters HTML templates.
   Queries and edits live in this page's DOM and never leave it. */
(() => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const icon = name => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const action = (name, label, image) => `<button type="button" data-action="${name}" aria-label="${label}" title="${label}">${icon(image)}</button>`;
  const modules = {note: '笔记', board: '白板', bookmark: '书签', tools: '编解码工具', vault: '密码库'};
  const notes = [
    ['发布清单', '每次发版前过一遍。能自动化的，交给流水线；不能自动化的，写在这里。', '发布前',
      ['更新版本号与更新日志', '跑完 Rust 与前端测试', '构建并签名安装包', '在干净的系统上安装验证', '发布公告'], 3],
    ['周会纪要 · 第 49 周', '所见即所得编辑器合入主干，笔记切换延迟降到一帧以内。白板大画布压测通过。', '下周安排',
      ['验证图片加载', '走查快捷键', '更新协同演示'], 1],
    ['Rust 所有权速记', '每个值有且只有一个所有者。值超出作用域时，Rust 会自动释放它。', '借用规则',
      ['用引用传递参数', '区分不可变借用与可变借用', '写一个生命周期示例'], 2],
    ['读书笔记 · 设计中的设计', '设计是一种技能，也是捕捉事物本质的感受能力和洞察能力。', '再读一遍',
      ['重新认识日常用品', '从触觉开始设计', '留白与信息密度'], 0],
    ['京都旅行计划', '留半天沿鸭川散步。行程不排满，给路边的小店留一点时间。', '行前准备',
      ['确认住宿', '整理地图书签', '带上相机和充电器'], 1],
    ['灵感收集', '做一套随手就能用的桌面工具，把找资料、记想法和执行连起来。', '原型',
      ['全局搜索', '白板上的语音便签', '本地 Markdown 阅读器'], 2],
    ['SQL 常用片段', '给频繁查询的时间列建索引，先看执行计划，再决定怎么改。', '检查项',
      ['对比扫描行数', '记录冷启动时间', '复查排序字段'], 0],
  ];

  const {icons: art, boards, sticky} = window.RacoonUI;
  const vi = (name, size=15, cls='') => `<vault-icon class="${cls}"><svg style="width:calc(${size} * var(--du));height:calc(${size} * var(--du))" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${art['v-'+name]}</svg></vault-icon>`;
  const glass = 'rg rg-interactive rg-spotlight';
  const orb = glass+' rg-orb';
  const toolsButton = (attributes,label,tone='default') => `<button ${attributes} class="${glass} rg-button rg-tone-${tone} rg-size-md"><span class="rg-btn-label">${label}</span></button>`;
  function rail(mod) {
    const order = {note:'note',vault:'vault',board:'whiteboard',bookmark:'bookmark',tools:'transform'};
    return `<div class="module-bar app-rail">
      <span class="traffic" aria-hidden="true"><i></i><i></i><i></i></span>
      <div class="module-nav-group"><div class="module-nav-items">
        ${Object.entries(order).map(([id,name])=>`<button class="item tone-${name} ${mod===id?'active':''}" data-go="${id}" data-label="${modules[id]}" aria-label="${modules[id]}" aria-pressed="${id===mod}">${art[name]}</button>`).join('')}
      </div></div>
      <div class="spacer"></div>
      <button class="item" data-action="search" aria-label="全局搜索" data-label="全局搜索 (⌘K)">${art.search}</button>
      <a class="item tone-cloud is-online" href="#cloud" aria-label="了解云同步" data-label="云同步">${art.cloud}<span class="cloud-status-dot"></span></a>
      <button class="item tone-lock" data-action="lock" aria-label="演示锁定" data-label="锁定应用 (⇧⌘L)">${art.lock}</button>
      <a class="item tone-setting" href="#faq" aria-label="设置相关问题" data-label="设置">${art.setting}</a>
    </div>`;
  }

  function article(index, step = -1, mobile = false) {
    const [title, desc, section, tasks, done] = notes[index];
    const progress = done + Math.max(0, step);
    return `<div class="paper wysiwyg-page">
      <header class="doc-header"><h3 class="content-title">${title}</h3>
        <div class="doc-meta-row">
          <div class="doc-meta-items">
            <span class="meta-item"><i>Updated</i>about 1 hour ago</span><span class="meta-dot"></span>
            <span class="meta-item"><i>Created</i>2026/12/14 13:42:42</span><span class="meta-dot"></span>
            <span class="meta-item">约 1 分钟</span>
          </div>
          <div class="doc-actions">
            <button class="doc-action-btn copy-all-btn" data-action="copy">${art.noteCopy}复制全文</button>
            <button class="doc-action-btn" data-action="images">${art.noteImage}图片库</button>
            <button class="doc-action-btn doc-diff-btn" data-action="diff">Differences</button>
          </div>
        </div>
      </header>
      <p class="block">${desc}${step === 0 ? `<span class="peer">${mobile?'Mac':'iPhone Web'}</span>` : ''}</p>
      <h4 class="block">${section}</h4>
      ${tasks.map((task,i) => `<label class="block task ${step > 0 && i === progress-1?'synced':''}">
        <input type="checkbox" ${i<progress?'checked':''}><span>${task}</span>
      </label>`).join('')}
      ${step > 0 ? `<p class="synced">${step === 1?'安装验证通过。':'公告已发布，归档本次记录。'}<span class="peer">${mobile?'Mac':'iPhone Web'}</span></p>` : ''}
      ${index === 0 ? `<h4 class="block">校验安装包</h4>
        <div class="code-block block"><b>Shell　<small>2 lines</small></b><pre>shasum -a 256 racoon_2.42.0_aarch64.dmg
codesign --verify --strict racoon.app</pre></div>
        <h4 class="block">版本节奏</h4>
        <table class="block"><thead><tr><th>版本</th><th>重点</th><th>状态</th></tr></thead>
          <tbody><tr><td>2.36</td><td>关于页与签名安装包</td><td>已发布</td></tr>
          <tr><td>2.37</td><td>所见即所得编辑器</td><td>已发布</td></tr>
          <tr><td>2.38</td><td>白板实时协同</td><td>已发布</td></tr></tbody>
        </table>` : ''}
    </div>`;
  }

  function editor(step) {
    return `<div class="rc-notes">
      <aside class="list-bar-shell app-list"><div class="list-bar-clip"><div class="list-bar">
        <div class="tabs list-tabs">
          ${action('list','返回笔记','close')}
          <div class="tabs-segmented rg rg-capsule">
            <span class="tab-glass-slider"></span>
            <button class="tab tab-item active" data-tab="list" aria-pressed="true"><span class="tab-label">Note</span></button>
            <button class="tab tab-item" data-tab="trash" aria-pressed="false"><span class="tab-label">Trash</span></button>
          </div>
          <button data-action="add" class="tab-add-btn ${orb}" aria-label="新建临时笔记">${icon('plus')}</button>
        </div>
        <div class="rc-week"><div class="last-week"><button data-action="week" class="category" aria-expanded="false"><span>Visits Week</span><span class="count">(1)</span><span class="spacer"></span><span class="action">${icon('chevron')}</span></button>
          <div class="rc-wrap"><div class="list"><button class="item" data-index="0"><span class="title">发布清单</span></button></div></div>
        </div></div>
        <div class="note-list note-items">
          <div class="category"><span>All Logs</span><span class="count">(${notes.length})</span></div>
          <div class="rc-wrap">
            ${notes.map(([name,excerpt],i)=>`<button class="item note-entry ${i?'':'active'}" data-index="${i}" aria-pressed="${!i}"><span class="active-indicator"></span>
              <span class="title">${name}</span><span class="desc-wrap">${i===3?`<span class="thumb"><svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#f7f7f5"/><path d="M5 6h16M5 11h24M5 15h29M5 19h20" stroke="#41454b"/><rect x="24" y="26" width="12" height="10" fill="#6583a8"/></svg></span>`:''}<span class="desc-content">${excerpt}</span></span></button>`).join('')}
          </div>
        </div>
        <div class="note-list-empty trash-empty" hidden>No deletion note found...</div>
        <div class="audit-dock"><div class="ad-toolbar"><div class="ad-toolbar-item">
          <button class="ad-mini-tile ${orb}" data-action="audit" aria-label="AI 清理" title="AI 清理">${art.audit}</button>
        </div></div></div>
      </div></div></aside>
    </div>
    <div class="editor-body">
      <div class="app-toolbar floating-dock rg rg-capsule">
        <span class="dock-drag-handle" aria-hidden="true"><span class="grip-dots">${'<i class="dot"></i>'.repeat(6)}</span></span>
        <span class="dock-divider drag-divider"></span>
        <button class="dock-icon-btn" data-action="list" aria-label="笔记列表">${icon('layers')}</button>
        <button class="dock-icon-btn" data-action="search" aria-label="搜索示例">${art.noteSearch}</button>
        <span class="dock-divider"></span>
        <div class="immersive-group">
          <button class="dock-icon-btn" data-action="wide" aria-label="切换专注模式">${art.noteWide}</button>
          <button class="dock-icon-btn" data-action="expand" aria-label="全屏演示">${art.noteExpand}</button>
        </div>
      </div>
      <div class="doc-scroll">${article(0,step)}</div>
    </div>`;
  }

  // Both the gallery thumbnail and the opened board use the app's preset coordinates.
  const boardNames = {brainstorm:0, kanban:1, arch:2, meeting:3, swot:4};
  const boardIds = Object.keys(boardNames);
  function drawing(board, peer = '', focus = null) {
    const {nodes,edges} = board;
    const left=Math.min(...nodes.map(n=>n.x))-28, top=Math.min(...nodes.map(n=>n.y))-40;
    const width=Math.max(...nodes.map(n=>n.x+n.width))-left+28;
    const height=Math.max(...nodes.map(n=>n.y+n.height))-top+28;
    function anchor(id,side) {
      const n=nodes.find(n=>n.id===id);
      return [n.x+n.width*({left:0,right:1}[side]??.5),n.y+n.height*({top:0,bottom:1}[side]??.5)];
    }
    const links=edges.map(e=>{
      const [x,y]=anchor(e.fromNodeId,e.fromAnchor), [a,b]=anchor(e.toNodeId,e.toAnchor);
      const mid=(x+a)/2, cy=(y+b)/2;
      const curve=['top','bottom'].includes(e.fromAnchor)?`C${x} ${cy} ${a} ${cy}`:`C${mid} ${y} ${mid} ${b}`;
      const path=`${e.style==='curve'?curve:'L'} ${a} ${b}`;
      return `<path d="M${x} ${y} ${path}" fill="none" stroke="${e.color}" stroke-width="${e.strokeWidth}" ${e.dashed?'stroke-dasharray="7 5"':''}/>
        <path d="M0 0l-9 -4v8Z" transform="translate(${a} ${b}) rotate(${{left:0,right:180,top:90,bottom:-90}[e.toAnchor]})" fill="${e.color}"/>
        ${e.label?`<text x="${mid}" y="${cy-7}" text-anchor="middle" stroke="#202229" stroke-width="5" paint-order="stroke" fill="#d3dcec" font-size="12">${e.label}</text>`:''}`;
    }).join('');
    const shapes=nodes.map(({type,x,y,width:w,height:h,data:d,shared})=>{
      const palette=sticky[d.color];
      const frame=type==='frame', shape=type==='shape';
      const lines=d.items?.map(i=>(i.done?'☑ ':'☐ ')+i.text) || (d.markdown || d.text || '').replace(/[#*]/g,'').split('\n');
      const size=d.fontSize||14;
      const fill=frame?d.tint:shape?d.fill:palette?.flatFill||'#292c34';
      let body=`<rect width="${w}" height="${h}" rx="${d.shape==='pill'?h/2:12}" stroke="${d.stroke||d.border||palette?.border||'#ffffff28'}" stroke-width="${d.strokeWidth||1.5}" fill="${fill}"/>`;
      if(frame) body+=`<text x="14" y="24" font-weight="600" font-size="14" fill="${d.accent}">${d.title}</text>`;
      else if(shape) body+=`<text x="${w/2}" y="${h/2+5}" fill="${d.textColor}" font-size="${size}" text-anchor="middle">${d.text}</text>`;
      else {
        if(d.title) body+=`<text x="16" y="27" fill="${d.accent}" font-size="16" font-weight="600">${d.title}</text>`;
        body+=lines.map((line,i)=>`<text x="15" y="${(d.title?54:32)+i*size*1.55}" fill="${palette?.text||'#dce1e8'}" font-size="${size}">${line}</text>`).join('');
      }
      if(shared) body+=`<g class="peer-cursor" transform="translate(${w-101} ${h-64})">
        <path fill="#c84d63" stroke="#fff" stroke-width="2" d="M0 0 24 17 13 19 7 30Z"/>
        <rect x="16" y="23" width="105" height="28" rx="5" fill="#b54157"/>
        <text x="24" y="42" fill="white" font-size="15" font-weight="600">${peer}</text></g>`;
      return `<g transform="translate(${x} ${y})">${body}</g>`;
    });
    const bounds=focus?[focus.x-18,focus.y-18,focus.width+36,focus.height+36]:[left,top,width,height];
    return `<svg viewBox="${bounds.join(' ')}" aria-label="${board.name}" class="board-art ${board.id}">${shapes.join('')}${links}</svg>`;
  }
  const previews=boards.map(board=>drawing(board));
  const favorites=new Set([0,2]);
  const galleryState=new WeakMap();
  function gallery() {
    return `<div class="wb-gallery-layout">
      <aside class="wb-gallery-sidebar"><div class="wb-gal-side-inner">
        <div class="wb-gal-side-top"><span class="wb-gal-side-label">看板</span><button class="wb-gal-icon-btn ${orb}" data-action="collapse" title="收起侧栏">${art.collapse}</button></div>
        <nav class="wb-cat-nav" aria-label="看板分类">
          ${[['all','blue','所有看板',5],['sticky','gold','便签白板',2],['recent','amber','最近使用',5],['favorite','rose','个人收藏',favorites.size]].map(([key,color,text,n])=>`<button class="wb-cat-item ${key==='recent'?'active':''}" data-section="${key}"><span class="wb-cat-badge ${color}">${art[key]}</span><span class="wb-cat-name">${text}</span><span class="wb-cat-count">${n}</span></button>`).join('')}
        </nav>
        <div class="wb-gal-side-spacer"></div>
        <div class="wb-gal-side-footer"><button class="wb-gc-btn ${glass} rg-button rg-size-xs rg-tone-subtle" data-action="clean"><span class="rg-btn-label">清理闲置图片</span></button></div>
      </div></aside>
      <section class="wb-gallery-main">
        <header class="wb-gallery-toolbar"><div class="wb-gal-tb-left"><button class="wb-gal-icon-btn restore-side ${orb}" data-action="collapse" title="展开侧栏">${art.collapse}</button></div>
          <div class="wb-gal-tb-right">
            ${[['template','从场景模板新建看板'],['import','导入看板'],['new','新建看板']].map(([id,text])=>`<button class="wb-gal-tb-pill-btn ${orb}" title="${text}" aria-label="${text}" data-action="${id}">${art[id]}</button>`).join('')}
            <div class="wb-view-switch rg rg-capsule rg-segmented"><span class="rg-seg-slider"></span>
              ${['grid','list'].map((id,i)=>`<button class="wb-vs-btn ${glass} rg-button rg-tone-ghost rg-size-xs ${!i?'rg-active':''}" data-layout="${id}" title="${i?'列表视图':'网格预览视图'}" aria-pressed="${!i}"><span class="rg-btn-label">${art[id]}</span></button>`).join('')}
            </div>
            <div class="wb-gal-search">${art.find}<input type="search" class="wb-gal-search-input" aria-label="搜索看板" placeholder="搜看板、卡片或图中文字…" autocomplete="off"><kbd class="wb-gal-search-kbd">⌘F</kbd></div>
          </div>
        </header>
        <div class="wb-gallery-scroll"></div>
      </section></div>`;
  }
  function showBoards(root) {
    const section=$('.wb-cat-item.active',root).dataset.section;
    const list=$('[data-layout="list"]',root).getAttribute('aria-pressed')==='true';
    const query=$('.wb-gal-search-input',root).value.trim().toLowerCase();
    const group=section==='recent'?[['过去 7 天',[2,0,1]],['过去 30 天',[3,4]]]:[['',section==='favorite'?[...favorites]:[0,1,2,3,4]]];
    const sections=group.map(([period,ids])=>{
      const cards=ids.filter(i=>(boards[i].name+JSON.stringify(boards[i].nodes.map(n=>n.data))).toLowerCase().includes(query)).map(i=>{
        const {name,nodes}=boards[i];
        const date=['12/13/26 下午3:43','12/11/26 下午6:12','12/14/26 上午9:26','12/2/26 下午2:57','12/1/26 上午11:06'][i];
        const attrs=`data-board="${boardIds[i]}" aria-label="${name}"`;
        const fav=`<button class="${list?'wb-list-fav':'wb-card-fav'} ${favorites.has(i)?'is-fav':''}" data-fav="${i}" aria-label="收藏${name}" aria-pressed="${favorites.has(i)}">${art.star}</button>`;
        return list?`<div class="wb-list-row"><button ${attrs} class="board-open"><span class="wb-list-thumb-wrap">${previews[i]}</span><span class="wb-list-info"><span class="wb-list-title">${name}</span></span><span class="wb-list-count">${nodes.length} 项</span><span class="wb-list-date">${date}</span></button>${fav}</div>`:
          `<div class="wb-card"><button ${attrs} class="board-open"><span class="wb-card-preview">${previews[i]}</span><span class="wb-card-footer"><span class="wb-card-title">${name}</span><span class="wb-card-sub"><span class="wb-card-date">${date}</span><span class="wb-card-count">${nodes.length} 项</span></span></span></button>${fav}</div>`;
      }).join('');
      return cards?`<section class="wb-time-section">${period?`<div class="wb-time-label">${period}</div>`:''}<div class="${list?'wb-list-rows':'wb-card-grid'}">${cards}</div></section>`:'';
    }).join('');
    $('.wb-gallery-scroll',root).innerHTML=`<h3 class="wb-gallery-heading" style="color:${{all:'#409cff',recent:'#ffa000',favorite:'#ff4668'}[section]}">${$('.wb-cat-item.active .wb-cat-name',root).textContent}</h3>${sections||'<div class="wb-gallery-empty">暂无匹配的看板</div>'}`;
    $('[data-section="favorite"] .wb-cat-count',root).textContent=favorites.size;
  }
  function whiteboard(type,step) {
    if(type==='board') return `<div class="rc-board"><div class="wb-shell">${gallery()}</div></div>`;
    const i=boardNames[type];
    const title=boards[i]?.name || (type==='sticky'?'随手便签':'无标题看板');
    const content=step>=0?sharedBoard(step):previews[i]||(type==='sticky'?'<div class="sample-sticky">发布前<br>✓ 核对更新日志<br>✓ 生成安装包</div><div class="sample-sticky">周会准备<br>整理项目进度</div>':'');
    return `<div class="rc-board"><div class="wb-shell"><div class="wb-main">
      <div class="board-surface"><div class="board-drawing">${content}</div></div>
      <div class="wb-top-pill"><button class="wb-back-btn" data-board="board" title="返回看板列表">${art.back}<span>看板</span></button><div class="wb-pill-sep"></div><span class="wb-header-title-btn">${title}</span>
        ${i!==undefined?`<button class="wb-pill-fav" data-fav="${i}" aria-pressed="${favorites.has(i)}" title="收藏">${art.star}</button>`:''}<span class="wb-save-dot"></span></div>
      <div class="wb-zoom-pill"><button class="wb-dock-btn compact" data-scale="-1">−</button><button class="wb-zoom-readout" data-scale="0">100%</button><button class="wb-dock-btn compact" data-scale="1">+</button></div>
      <div class="wb-dock">${['选择','抓手平移','','新建便签','新建文本','手绘批注','演示激光笔','','撤销','重做'].map((name,i)=>name?`<button class="wb-dock-btn ${!i?'active':''}" data-draw="${name}" title="${name}">${art['draw-'+name]}</button>`:'<div class="wb-dock-sep"></div>').join('')}</div>
    </div></div></div>`;
  }

  function sharedBoard(step,phone=false) {
    const template=boards[boardNames.kanban];
    const frames=template.nodes.filter(n=>n.type==='frame');
    const target=frames[step];
    const nodes=template.nodes.filter(n=>n.type==='frame'||(n.type==='sticky'&&n.y<frames[0].y+150));
    const list=template.nodes.find(n=>n.type==='checklist');
    nodes.push({...list,shared:true,x:target.x+32,y:target.y+220,
      data:{...list.data,title:'发布检查',items:['构建安装包','验证签名','更新发布公告'].map((text,i)=>({text,done:i<=step}))}});
    return drawing({...template,nodes},phone?'Mac':'iPhone Web',phone?target:null);
  }
  const shelves = [
    ['开发文档','sky','json',['MDN Web Docs','developer.mozilla.org'],['Angular','angular.dev'],['Tauri','tauri.app'],['TypeScript','typescriptlang.org'],['Rust','rust-lang.org']],
    ['AI 工具','violet','sm3',['Claude','claude.ai'],['DeepSeek','deepseek.com'],['Hugging Face','huggingface.co'],['OpenAI','openai.com']],
    ['设计','emerald','image',['Human Interface Guidelines','developer.apple.com'],['Figma','figma.com'],['Excalidraw','excalidraw.com'],['Unsplash','unsplash.com']],
    ['运维','amber','sm4',['Cloudflare 控制台','dash.cloudflare.com'],['GitHub','github.com'],['GitHub Status','githubstatus.com'],['Grafana','grafana.com']],
    ['效率工具','cyan','url',['regex101','regex101.com'],['Can I use','caniuse.com'],['LocalSend','localsend.org'],['Raycast','raycast.com']],
    ['阅读','rose','icon',['Hacker News','news.ycombinator.com'],['少数派','sspai.com'],['V2EX','v2ex.com']],
  ];
  // Local vector favicons keep the preview independent of third-party sites.
  const marks={
    'figma.com':'<rect width="24" height="24" fill="#191919"/><path fill="#f24e1e" d="M12 3H9a3 3 0 0 0 0 6h3z"/><path fill="#ff7262" d="M12 3h3a3 3 0 0 1 0 6h-3z"/><path fill="#a259ff" d="M12 9H9a3 3 0 0 0 0 6h3z"/><path fill="#0acf83" d="M12 15H9a3 3 0 1 0 3 3z"/><circle fill="#1abcfe" cx="15" cy="12" r="3"/>',
    'angular.dev':'<path fill="#ee064e" d="M12 1 23 5l-2 13-9 5-9-5L1 5z"/><path fill="#b20966" d="m12 1 11 4-2 13-9 5z"/><path stroke="white" stroke-width="2" fill="none" d="m7 17 5-11 5 11m-8-3h6"/>',
    'tauri.app':'<g stroke-width="2" fill="none"><circle cx="14" cy="9" r="7" stroke="#ffc131"/><circle cx="10" cy="15" r="7" stroke="#24c8db"/></g><circle fill="#ffc131" cx="14" cy="9" r="2"/><circle fill="#24c8db" cx="10" cy="15" r="2"/>',
    'unsplash.com':'<rect width="24" height="24" fill="white"/><path d="M9 3h6v5H9zM3 11h6v5h6v-5h6v10H3z"/>',
    'claude.ai':'<rect width="24" height="24" fill="#cf785c"/><path stroke="#fff8ef" stroke-width="1.8" d="M12 2v20M2 12h20M7 3l10 18M3 7l18 10M3 17 21 7M7 21 17 3"/>',
    'dash.cloudflare.com':'<path fill="#f99d36" d="M2 18a4 4 0 0 1 3-6 7 7 0 0 1 14-1 5 5 0 0 1 4 7Z"/><path stroke="white" d="M3 15h18"/>',
    'excalidraw.com':'<rect width="24" height="24" rx="5" fill="#7771df"/><path fill="#fff" d="m4 20 1-6L16 3l5 5L10 19Z"/><path stroke="#6661cf" d="m5 14 5 5m4-14 5 5"/>',
    'raycast.com':'<path fill="#ff5757" d="m2 13 9 9H6l-4-4zm1-4 2-2 12 12-2 2zm4-4 2-2 12 12-2 2zm6-3h5l4 4v5zM8 16h8v6h-4l-4-4z"/>',
  };
  const monograms={
    'developer.mozilla.org':['#101010','M_'], 'typescriptlang.org':['#3178c6','TS'],
    'news.ycombinator.com':['#ff6600','Y'], 'sspai.com':['#d71a1b','π'],
    'rust-lang.org':['#111111','R'], 'caniuse.com':['#be6932','?'],
    'regex101.com':['#4365ad','.*'], 'v2ex.com':['#414141','V2'],
  };
  function favicon(url,name) {
    const badge=monograms[url];
    const body=marks[url] || (badge && `<rect width="24" height="24" fill="${badge[0]}"/><text x="12" y="18" fill="#fff" font-size="14" font-weight="700" text-anchor="middle">${badge[1]}</text>`);
    return body?`<svg aria-hidden="true" viewBox="0 0 24 24">${body}</svg>`:`<span class="bm-monogram">${name[0]}</span>`;
  }
  function bookmarks() {
    return `<div class="rc-books library"><div class="bm-shell">
      <div class="bm-toolbar-dock"><div class="bm-toolbar">
        <div class="bm-search-box">${art.bmSearch}<input class="bm-search-input" type="search" autocomplete="off" placeholder="搜索分类、标题或网址" aria-label="搜索书签"><kbd class="bm-kbd">⌘F</kbd></div>
        <div class="bm-dd-anchor"><button class="bm-tool bm-view-trigger" data-action="space"><span class="bm-view-label">全部</span><span class="bm-space-count">6</span>${icon('chevron')}</button></div>
        <button class="bm-tool bm-tool-icon" title="排序与筛选" data-action="sort">${art.sort}</button>
        <button class="bm-tool bm-tool-icon" title="Chrome 同步与导入导出" data-action="import">${art.sync}</button>
        <button class="bm-tool bm-tool-primary" data-action="create-book">${art.create}新建${icon('chevron')}</button>
      </div></div>
      <main class="bm-board-wrap">
        <div class="bm-masonry collection">
        ${shelves.map(([title,tone,symbol,...links],i)=>`<section class="bm-card shelf tone-${tone}">
          <header class="bm-card-head"><button class="bm-card-title-wrap" data-action="fold" aria-expanded="true"><span class="bm-cat-ico">${art['tf-'+symbol]}</span><span class="bm-cat-name">${title}</span><span class="bm-cat-count">${links.length}</span>${i===0?'<span class="bm-cat-pin-badge">★</span>':''}</button><div class="bm-card-head-actions">${icon('chevron')}</div></header>
          <div class="bm-card-body">${links.map(([name,url])=>`<button class="bm-row" data-url="${url}" title="复制 ${url}">
            <span class="bm-row-favicon">${favicon(url,name)}</span>
            <span class="bm-row-content"><span class="bm-row-title-line"><span class="bm-row-title">${name}</span></span><span class="bm-row-sub"><span class="bm-row-domain">${url}</span></span></span>
            <span class="bm-row-actions">${vi('copy',13)}</span></button>`).join('')}</div></section>`).join('')}
        </div><p class="no-results" hidden>没有匹配的书签</p>
      </main>
    </div></div>`;
  }

  const accounts = ['发布服务器','云控制台','工作邮箱','代码仓库','设计协作','开发社区','监控平台','文档中心','团队日历','笔记同步','测试环境','工单系统'];
  const categories = [['全部条目','grid',12],['收藏','star',3],['两步验证','smartphone',6],['回收站','trash',0],['工作','tag',5],['工具','tag',4],['个人','tag',3]];
  const accountGroup=i=>i<5?4:i<9?5:6;
  function accountCard(title,i,detail=false) {
    const rows=[['网址',`demo${i+1}.example.com`],['用户名',`demo${i+1}@example.com`],['密码',`<em>${detail?'Racoon-Demo':'••••••••'}</em>`]];
    if(!(i%2))rows.push(['验证码',detail?'123 456':'••• •••']);
    if(i%3===1)rows.push(['环境',i<4?'开发':'演示']);
    const color=window.RacoonUI.colors[i%8];
    return `<button class="lift account ${detail?'sample-account':''}" data-account="${i}" aria-pressed="false" style="--card:${color}">
      <span class="head"><span class="avatar">${title[0]}</span><span class="title">${title}</span>${i<3?`<span class="fav">${vi('star',10,'filled')}</span>`:''}<span class="act eye">${vi('eye',10)}</span></span>
      ${rows.map(([label,value])=>`<span class="row"><span class="label">${label}</span><span class="value"><span class="line">${value}</span></span><span class="lift-actions"><span class="act">${vi('copy',10)}</span></span></span>`).join('')}</button>`;
  }
  function vault(zoom) {
    const items=(start,end)=>categories.slice(start,end).map(([name,key,n],i)=>`<button class="nav-item ${!start&&!i?'active':''}" data-category="${i+start}" aria-pressed="${!start&&!i}">${vi(key)}<span class="label">${name}</span><span class="count">${n}</span></button>`).join('');
    return `<div class="rc-vault"><div class="vault-app">
      <vault-sidebar><aside class="vault-sidebar-shell app-list"><div class="vault-sidebar-clip"><div class="vault-sidebar">
        <div class="rc-brand"><span class="mark">${vi('shield')}</span><span class="name">密码库</span><span class="state">已解锁</span></div>
        <div class="scroll"><div class="rc-nav">${items(0,4)}</div><div class="section-title">标签</div><div class="rc-nav">${items(4)}</div></div>
        <div class="footer"><button class="foot-icon" data-action="check" title="安全审计">${vi('shield-check',16)}</button><button class="foot-icon" data-action="lock" title="Touch ID 演示">${vi('fingerprint',16)}</button></div>
      </div></div></aside></vault-sidebar>
      <vault-canvas><div class="vault-canvas library">
        <div class="surface"><div class="collection accounts">${accounts.map((title,i)=>accountCard(title,i)).join('')}</div><p class="no-results" hidden>暂无条目</p>
          ${zoom?accountCard(accounts[0],0,true):''}</div>
        <div class="toolbar">
          <label class="search">${vi('search',14,'search-icon')}<input type="search" placeholder="搜索标题、用户名、网址或字段" aria-label="搜索密码库" autocomplete="off"><kbd class="kbd">⌘F</kbd></label>
          <span class="scope"><span>全部条目</span><b>12</b></span>
          <button class="tool" data-action="arrange">${vi('grid',13)}整理</button><button class="tool primary" data-action="demo-new">${vi('plus',14)}新建</button>
          <button class="import-dock docked" title="文本导入" data-action="import">${vi('text-import',17)}</button>
        </div>
        <div class="controls"><button data-scale="-1" aria-label="缩小">${vi('minus',14)}</button><button data-scale="0" class="zoom">100%</button><button data-scale="1" aria-label="放大">${vi('plus',14)}</button><i></i><button data-scale="0" aria-label="适应画布">${vi('maximize',14)}</button></div>
      </div></vault-canvas>
    </div></div>`;
  }

  const sample = JSON.stringify({name:'Racoon', platform:'macOS', modules:Object.values(modules),sync:{provider:'Cloudflare',endToEnd:true}},null,2);
  const groups=[
    ['图像与格式',['icon','PNG To Icon'],['image','Image To Base64'],['json','Format JSON'],['diff','Text Diff']],
    ['文本编解码',['base64','Text To Base64'],['url','URL Encode'],['hash','Text To MD5']],
    ['加解密与安全',['aes','Text To AES'],['sm2','Text To SM2 (RSA)'],['sm3','Text To SM3 (Hash)'],['sm4','Text To SM4 (AES)'],['totp','2FA (TOTP)']]
  ];
  const escapeText=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  function jsonLines(value) {
    return value.split('\n').map(line=>`<span>${escapeText(line).replace(/"(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|\b(?:true|false|null|\d+)\b/g,(match,at,str)=>{
      const kind=str.slice(at+match.length).trimStart().startsWith(':')?'key':match[0]==='"'?'str':'val';
      return `<i class="tok-${kind}">${match}</i>`;
    })}</span>`).join('');
  }
  function tools(diff) {
    const key=diff?'diff':'json';
    const cells=[['发布前检查','发布前检查'],['1. 更新版本号','1. 更新版本号'],['2. 手动打包','2. 流水线构建'],['3. 安装验证','3. 安装验证'],['','4. 核对数字签名'],['发布完成','发布完成']];
    return `<div class="rc-tools"><div class="module-transform-page-container">
      <div class="sidebar-shell app-list"><div class="sidebar-clip"><aside class="sidebar">
        <div class="rc-brand"><span class="mark">${art.arrows}</span><span class="name">编解码工具</span><span class="count">12</span></div>
        <nav class="list tool-menu">
          ${groups.map(([name,...items])=>`<div class="group-title">${name}</div>${items.map(([id,label])=>`<button class="nav-item ${glass} rg-ghost ${id===key?'rg-active':''}" data-action="${id}" aria-pressed="${id===key}">
            <span class="rg-indicator"></span><span class="nav-ico">${art['tf-'+id]}</span><span class="nav-label">${label}</span></button>`).join('')}`).join('')}
        </nav>
      </aside></div></div>
      <div class="rc-main"><div class="rc-editor"><div class="tf-page is-fill">
        <header class="tf-header"><div class="tf-head-copy"><h3 class="tf-title">${diff?'Text Diff':'Format JSON'}</h3><p class="tf-desc">${diff?'左右双栏实时对比两段文本，高亮展示新增、删除与变更行。':'快速校验、美化缩进或一键压缩 JSON 文本。'}</p></div>
          ${diff?'':`<div class="tf-head-actions">${toolsButton('data-json="2"','格式化 JSON','primary')}${toolsButton('data-json="0"','压缩 JSON')}</div>`}</header>
        <div class="tf-pane is-flex"><div class="tf-editor-shell"><div class="easy-component-editor auto-height">
          ${diff?`<div class="text-diff">${[0,1].map(side=>`<pre>${cells.map(pair=>`<span class="${pair[0]===pair[1]?'':side?'diff-in':'diff-out'}">${pair[side]}</span>`).join('')}</pre>`).join('')}</div>`:
          `<div class="json-editor"><pre aria-hidden="true">${jsonLines(sample)}</pre><textarea wrap="off" spellcheck="false" aria-label="示例 JSON">${sample}</textarea></div><output class="tips"></output>`}
        </div></div></div>
      </div></div></div>
    </div></div>`;
  }

  let lockId=0;
  function lock(phone) {
    const id='sample-lock-'+(++lockId);
    const emblem=art.lockBadge?`<span class="lock-app-icon"></span><span class="lock-badge">${art.lockBadge}</span>`:art.padlock.replaceAll('padlock-',id+'-');
    return `<vault-lock><div class="lock-screen"><div class="lock-opaque"></div><div class="lock-bloom"></div><div class="lock-content"><div class="panel">
      <div class="lock-emblem" aria-hidden="true">${emblem}</div>
      <h3 class="lock-title">${phone?'Racoon Cloud':'解锁 Racoon'}</h3>
      ${phone?'<p class="rc-lead">输入云同步主密码</p>':`<button class="glass-slider" data-action="unlock" aria-label="返回演示"><span class="slider-fill"></span><span class="slider-track-label"><span class="label-idle">使用 Touch ID 解锁</span></span><span class="slider-chevron">${vi('chevron-right',14)}</span><span class="slider-thumb"><span class="thumb-shine"></span><span class="thumb-icon fingerprint">${vi('fingerprint',20)}</span></span></button>`}
      <button class="link" data-action="unlock">${phone?'解锁':'使用主密码解锁'}</button></div></div></div></vault-lock>`;
  }

  function spotlight() {
    const results=[
      ['note','发布清单','每次发版前过一遍。能自动化的，交给流水线。'],
      ['board','发布计划','任务看板（Kanban）'],
      ['bookmark','Racoon 发布记录','开发文档 · github.com'],
      ['vault','发布服务器','demo1.example.com'],
    ];
    const tone=type=>'tone-'+(type==='board'?'whiteboard':type);
    return `<div class="spot-dim sp-backdrop"><section class="app-search sp-modal" role="search" aria-label="全局快速检索">
      <div class="sp-input-row"><span class="sp-search-ico">${art.spFind}</span>
        <input class="sp-input" type="search" value="发布" placeholder="搜索笔记、白板、书签、密码库…" aria-label="搜索演示内容" autocomplete="off">
        <button class="sp-clear-btn" data-action="close" aria-label="关闭搜索">${art.spClear}</button><kbd class="sp-kbd-badge">⌘K</kbd></div>
      <div class="sp-pills">${['all',...results.map(r=>r[0])].map(type=>`<button data-scope="${type}" class="sp-pill ${tone(type)} ${type==='all'?'active':''}" aria-pressed="${type==='all'}">
        ${type==='all'?'':'<span class="sp-pill-dot"></span>'}${modules[type]||'全部'}<span class="sp-pill-cnt"></span></button>`).join('')}</div>
      <div class="sp-body">
        ${results.map(([type,title,sub])=>`<button class="sp-row" data-go="${type}">
          <span class="sp-row-ico ${tone(type)}">${art['sp-'+type]}</span>
          <span class="sp-row-main"><span class="sp-row-title-line"><span class="sp-row-title">${title}</span></span><span class="sp-row-sub">${sub}</span></span>
          <span class="sp-row-right"><span class="sp-mod-chip ${tone(type)}">${modules[type]}</span></span></button>`).join('')}
        <div class="sp-empty" hidden>没有匹配的结果</div>
      </div>
      <footer class="sp-foot"><div class="sp-hints"><kbd>↑</kbd><kbd>↓</kbd>选择<span class="sp-sep">·</span><kbd>↵</kbd>打开<span class="sp-sep">·</span><kbd>Esc</kbd>关闭</div></footer>
    </section></div>`;
  }

  const isBoard=type=>type in boardNames || ['sticky','blank'].includes(type);
  function render(root, type, step = -1) {
    const gallery=$('.wb-gallery-scroll',root);
    if (gallery && isBoard(type)) galleryState.set(root,{
      section:$('.wb-cat-item.active',root).dataset.section,
      layout:$('[data-layout][aria-pressed="true"]',root).dataset.layout,
      query:$('.wb-gal-search-input',root).value,
      collapsed:$('.wb-gallery-sidebar',root).classList.contains('collapsed'),
      top:gallery.scrollTop,
    });
    root.dataset.demo = type;
    const mod = isBoard(type)?'board':({reader:'note', spot:'note', kanban:'board', arch:'board', diff:'tools', 'vault-zoom':'vault'})[type] || type;
    let content;
    switch (mod) {
      case 'note': content = editor(step); break;
      case 'board': content = whiteboard(type,step); break;
      case 'tools': content = tools(type === 'diff'); break;
      case 'bookmark': case 'vault': content = mod==='vault'?vault(type==='vault-zoom'):bookmarks(); break;
      case 'phone': case 'lock': root.innerHTML = lock(type === 'phone'); return;
    }
    root.innerHTML = `<div class="app-window window">${rail(mod)}${content}
      ${mod!=='note'?action('expand','全屏演示','expand'):''}
      ${type==='spot'?spotlight():''}</div>`;
    if(type==='board'){
      const state=galleryState.get(root);
      if(state){
        choose(root,'[data-section]',$(`[data-section="${state.section}"]`,root));
        choose(root,'[data-layout]',$(`[data-layout="${state.layout}"]`,root));
        $('.wb-gal-search-input',root).value=state.query;
      }
      $('.wb-gallery-sidebar',root).classList.toggle('collapsed',root.clientWidth<=680||!!state?.collapsed);
      showBoards(root);
      $('.wb-gallery-scroll',root).scrollTop=state?.top||0;
    }
    if(!isBoard(type))galleryState.delete(root);
    const jsonInput=$('.json-editor textarea',root);
    if(jsonInput)jsonInput.addEventListener('scroll',()=>{ $('.json-editor pre',root).scrollTo(jsonInput.scrollLeft,jsonInput.scrollTop); });
  }

  function collab(mode, step) {
    const mac = $('.c-desk .demo');
    const phone = $('.c-phone-screen');
    render(mac, mode === 'note' ? 'note':'kanban', step);
    phone.innerHTML = `<div class="mobile-header">Racoon <small>2 台在线</small></div>` +
      (mode==='note'? article(0,step,true) : sharedBoard(step,true));
  }


  const viewer = $('#viewer');
  const viewport = $('#viewport');
  const hero = $('#hero-win');
  const tabs = $$('.dock [data-mod]');
  const scenes = tabs.map(b => b.dataset.mod);
  const tips = ['选择一篇笔记，勾选待办', '打开看板，切换网格与列表', '在书签里搜索', '点按卡片查看示例密码', '试试压缩或格式化 JSON'];
  let current = 0;
  let interval;
  function placeThumb() {
    const button = $('.dock [aria-pressed="true"]');
    $('.dock-thumb').style.transform = `translateX(${button.offsetLeft-tabs[0].offsetLeft}px)`;
  }
  function select(root, name) {
    const mod = name === 'diff' ? 'tools' : (isBoard(name) ? 'board' : name);
    if (root === hero) {
      tabs.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mod === mod)));
      placeThumb();
    } else if (root === viewport) {
      current = scenes.indexOf(mod);
      $('#view-title').textContent = 'Racoon　/　' + modules[mod];
      $('#count').textContent = `${current+1} / ${scenes.length}`;
      $('#view-tip').textContent = tips[current];
    }
    render(root,name);
  }
  function next(direction) {
    select(viewport,scenes[(current+direction+scenes.length)%scenes.length]);
  }
  function play(on) {
    clearInterval(interval);
    interval = on ? setInterval(() => next(1), 5000) : null;
    $('#toggle').innerHTML = icon(on?'pause':'play');
    $('#toggle').setAttribute('aria-label',on?'暂停':'播放');
  }
  function present(mod,auto=false) {
    viewer.showModal();
    select(viewport,mod);
    play(auto);
  }
  tabs.forEach(b => b.addEventListener('click', () => select(hero,b.dataset.mod)));
  new ResizeObserver(placeThumb).observe($('.dock'));
  $('#play').addEventListener('click', () => present('note',true));
  $('#open-boards').addEventListener('click', () => present('board'));
  $('#prev').addEventListener('click', () => { play(false); next(-1); });
  $('#next').addEventListener('click', () => { play(false); next(1); });
  $('#toggle').addEventListener('click', () => play(!interval));
  $('#close').addEventListener('click', () => viewer.close());
  viewer.addEventListener('close', () => { play(false); viewport.replaceChildren(); });
  viewer.addEventListener('keydown', e => {
    if (e.target.matches('input, textarea') || !['ArrowRight','ArrowLeft'].includes(e.key)) return;
    e.preventDefault();
    play(false);
    next(e.key==='ArrowLeft'?-1:1);
  });
  viewer.addEventListener('click', e => { if (e.target === viewer) viewer.close(); });
  viewport.addEventListener('focusin', () => play(false));
  viewport.addEventListener('pointerdown', () => play(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden) play(false); });

  function highlightResult(panel,active) {
    for(const row of $$('.sp-row',panel))row.classList.toggle('is-active',row===active);
  }
  function filterSearch(panel,q) {
    const scope=$('.sp-pill.active',panel).dataset.scope;
    const counts={all:0};
    for(const row of $$('.sp-row',panel)){
      const id=row.dataset.go;
      const match=row.textContent.toLowerCase().includes(q);
      counts[id]=Number(match);
      if(match)counts.all++;
      row.hidden=!match||(scope!=='all'&&id!==scope);
      for(const line of $$('.sp-row-title,.sp-row-sub',row)){
        const str=line.textContent, pos=str.toLowerCase().indexOf(q);
        line.textContent=str;
        if(pos<0||!q)continue;
        const mark=document.createElement('mark');
        mark.className='sp-mark';
        mark.textContent=str.slice(pos,pos+q.length);
        line.replaceChildren(str.slice(0,pos),mark,str.slice(pos+q.length));
      }
    }
    for(const pill of $$('.sp-pill',panel))$('.sp-pill-cnt',pill).textContent=counts[pill.dataset.scope];
    $('.sp-empty',panel).hidden=counts[scope]>0;
    highlightResult(panel,$('.sp-row:not([hidden])',panel));
  }
  function filter(root) {
    const modal = $('.app-search',root);
    const panel = modal || $('.library',root);
    const q = $('input',panel).value.trim().toLowerCase();
    if(modal)return filterSearch(modal,q);
    const category = $('[data-category][aria-pressed="true"]',root)?.dataset.category;
    const items = $$('.collection > *',panel);
    items.forEach(item => {
      const idx=Number(item.dataset.account);
      const inCategory = category==='1'?idx<3:category==='2'?idx%2===0:+category>=4?accountGroup(idx)===+category:category!=='3';
      item.hidden = !inCategory || !item.textContent.toLowerCase().includes(q);
    });
    if(category){
      $('.scope span',root).textContent=categories[Number(category)][0];
      $('.scope b',root).textContent=items.filter(it=>!it.hidden).length;
    }
    if($('.bm-masonry',root)){
      const work=$('.bm-view-label',root).textContent==='工作';
      items.forEach(card=>{
        if(work&&$('.bm-cat-name',card).textContent==='阅读')card.hidden=true;
        const match=$('.bm-cat-name',card).textContent.toLowerCase().includes(q);
        $$('.bm-row',card).forEach(row=>row.hidden=!match&&!row.textContent.toLowerCase().includes(q));
      });
      $('.bm-space-count',root).textContent=items.filter(c=>!c.hidden).length;
    }
    $('.no-results',panel).hidden=items.some(e=>!e.hidden);
  }
  function toggleSearch(root) {
    const dialog = $('.spot-dim',root);
    if (dialog) { dialog.remove(); return; }
    $('.app-window',root).insertAdjacentHTML('beforeend',spotlight());
    filter(root);
    $('.app-search input',root).select();
  }
  function notice(root,text) {
    $('.app-notice',root)?.remove();
    const el = document.createElement('span');
    el.className = 'app-notice';
    el.role = 'status';
    el.textContent = text;
    root.append(el);
    setTimeout(()=>el.remove(),2200);
  }
  function choose(root,selector,active) {
    $$(selector,root).forEach(b => {
      b.setAttribute('aria-pressed',String(b===active));
      b.classList.toggle(b.classList.contains('rg')?'rg-active':'active',b===active);
    });
  }
  function hideSample(card) {
    if (!card) return;
    card.setAttribute('aria-pressed','false');
    $('em',card).textContent='••••••••';
  }

  function interactive(root) {
    let previous = 'note';
    const lit = new Set();
    function clear(item) {
      item.removeAttribute('data-lit');
      item.removeAttribute('data-text-lit');
      item.style.removeProperty('--mx');
      item.style.removeProperty('--my');
      item.style.removeProperty('--rx');
      item.style.removeProperty('--ry');
      lit.delete(item);
    }
    // The same local light coordinates drive the edge mask, text and textured surface.
    const cards='.note-entry, .rg, .bm-card, .wb-card, .rc-week .item, .app-toolbar .dock-icon-btn';
    let pending;
    root.addEventListener('pointermove', e => {
      if (e.pointerType==='touch') return;
      cancelAnimationFrame(pending);
      pending=requestAnimationFrame(()=>{
        const active=e.target.closest(cards);
        const nearby=new Map();
        const row=e.target.closest('.bm-row');
        if(active)for(const item of $$(row?cards+', .bm-row:hover':cards,root)){
          const rect=item.getBoundingClientRect();
          const x=e.clientX-rect.left,y=e.clientY-rect.top;
          const distance=Math.hypot(Math.max(0,-x,x-rect.width),Math.max(0,-y,y-rect.height));
          if(rect.width&&distance<176)nearby.set(item,{x,y,distance});
        }
        for(const el of lit)if(!nearby.has(el))clear(el);
        for(const [item,{x,y,distance}] of nearby){
          lit.add(item);
          item.dataset.lit=distance?'near':'hover';
          item.dataset.textLit=distance<124?'1':'0';
          item.style.setProperty(item===row?'--rx':'--mx', Math.round(x)+'px');
          item.style.setProperty(item===row?'--ry':'--my', Math.round(y)+'px');
        }
      });
    });
    root.addEventListener('pointerleave',()=>{cancelAnimationFrame(pending);lit.forEach(clear);});
    root.addEventListener('pointerover',e=>{
      const row=e.target.closest('.sp-row');
      if(row)highlightResult(row.closest('.app-search'),row);
    });

    root.addEventListener('input', e => {
      if(e.target.matches('.wb-gal-search-input'))return showBoards(root);
      if(e.target.matches('.json-editor textarea')){
        $('.json-editor pre',root).innerHTML=jsonLines(e.target.value);
        $('output',root).className='tips';
        $('.easy-component-editor',root).className='easy-component-editor auto-height';
      }
      if (e.target.type==='search') filter(root);
    });
    root.addEventListener('keydown', e => {
      if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==='k') { e.preventDefault(); toggleSearch(root); return; }
      if (e.key==='Escape' && $('.spot-dim',root)) { e.preventDefault(); toggleSearch(root); return; }
      if (!e.target.matches('.sp-input'))return;
      const panel=e.target.closest('.app-search');
      const active=$('.sp-row.is-active',panel);
      if(e.key==='Enter')active?.click();
      if(active&&['ArrowDown','ArrowUp'].includes(e.key)){
        e.preventDefault();
        const rows=$$('.sp-row:not([hidden])',panel);
        const row=rows[(rows.indexOf(active)+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length];
        highlightResult(panel,row);
        row.scrollIntoView({block:'nearest',behavior:'instant'});
      }
    });
    root.addEventListener('click', async e => {
      if (e.target.matches('.spot-dim')) return toggleSearch(root);
      if (root === viewport && e.target.closest('a')) viewer.close();
      const button = e.target.closest('button');
      if (!button) return;
      const {action,go,index,board,category,account,json,tab} = button.dataset;
      const mod = root.dataset.demo;
      if(button.dataset.scope){
        choose(root,'.sp-pill',button);
        filter(root);
        return $('.sp-input',root).focus();
      }
      if (go) {
        if (go==='board' && button.closest('.app-search')) return select(root,'kanban');
        return select(root,go);
      }
      const {section,layout,fav,scale,url,draw}=button.dataset;
      if(section!==undefined){
        if(section==='sticky')return select(root,'sticky');
        $$('.wb-cat-item',root).forEach(b=>b.classList.toggle('active',b===button));
        showBoards(root);
        if(root.clientWidth<=680) $('.wb-gallery-sidebar',root).classList.add('collapsed');
      }
      if(layout){
        choose(root,'[data-layout]',button);
        showBoards(root);
      }
      if(fav!==undefined){
        if(favorites.has(+fav))favorites.delete(+fav);else favorites.add(+fav);
        button.setAttribute('aria-pressed',String(favorites.has(+fav)));
        if(mod==='board')showBoards(root);
      }
      if(url) {
        try {await navigator.clipboard.writeText('https://'+url); notice(root,'已复制示例网址');}
        catch {notice(root,url);}
      }
      if(scale!==undefined){
        const target=$('.board-drawing, .accounts',root);
        const factor=Number(target.dataset.zoom||1);
        const z=+scale? Math.max(.6,Math.min(1.6, factor+Number(scale)*.2)):1;
        target.dataset.zoom=z;
        $('.wb-zoom-readout,.controls .zoom',root).textContent=Math.round(z*100)+'%';
        if(target.classList.contains('accounts'))target.style.setProperty('--zoom',z);
        else target.style.transform='scale('+z+')';
      }
      if(draw){
        $$('.wb-dock-btn[data-draw]',root).forEach(b=>b.classList.toggle('active',b===button));
        if(draw==='新建便签'||draw==='新建文本'){
          const item=document.createElement('div');
          item.className='sample-sticky';
          item.contentEditable=true;
          item.textContent=draw==='新建便签'?'双击编辑便签':'输入文本';
          $('.board-drawing',root).append(item);
          item.focus();
        } else if(draw==='撤销') $('.sample-sticky:last-child',root)?.remove();
        else notice(root,draw+' · 演示模式');
      }
      if(action==='collapse')$('.wb-gallery-sidebar',root).classList.toggle('collapsed');
      if(action==='week'){
        $('.rc-week .action',root).classList.toggle('open');
        button.setAttribute('aria-expanded',String($('.rc-week .rc-wrap',root).classList.toggle('open')));
      }
      if(action==='fold'){
        const body=$('.bm-card-body',button.closest('.bm-card'));
        body.hidden=!body.hidden;
        button.setAttribute('aria-expanded',String(!body.hidden));
      }
      if(action==='template'){
        $('[data-section="all"]',root).click();
        $('.wb-gallery-heading',root).textContent='从场景模板新建看板';
      }
      if(action==='new')return select(root,'blank');
      if(action==='sort'||action==='arrange'){
        const panel=$('.collection',root);
        [...panel.children].sort((a,b)=>a.textContent.trim().localeCompare(b.textContent.trim(),'zh-Hans')).forEach(el=>panel.append(el));
        notice(root,'已按名称整理');
      }
      if(action==='space'){
        const label=$('.bm-view-label',button);
        label.textContent=label.textContent==='全部'?'工作':'全部';
        filter(root);
      }
      const demoActions={audit:'AI 清理',clean:'清理闲置图片',import:'导入',check:'安全审计','demo-new':'新建条目','create-book':'新建书签'};
      if(demoActions[action])notice(root,demoActions[action]+' · 请在 Mac 版中使用');
      if(button.closest('.tool-menu')&&!['json','diff'].includes(action))notice(root,'演示支持 Format JSON 和 Text Diff');

      if (board) return select(root,board);
      if (index !== undefined) {
        choose(root,'.note-entry',$(`.note-entry[data-index="${index}"]`,root));
        const scroller = $('.doc-scroll',root);
        scroller.innerHTML=article(Number(index));
        scroller.scrollTop=0;
        $('.app-window',root).classList.remove('show-list');
      }
      if (category !== undefined) {
        choose(root,'[data-category]',button);
        filter(root);
      }
      if (account !== undefined) {
        const shown = $('.account[aria-pressed="true"]',root);
        hideSample(shown);
        if (shown!==button) {
          button.setAttribute('aria-pressed','true');
          $('em',button).textContent='Racoon-Demo';
          button.addEventListener('pointerleave', event => {
            if(event.pointerType!=='touch')hideSample(button);
          },{once:true});
          button.addEventListener('blur', () => hideSample(button),{once:true});
        }
      }
      if (tab) {
        choose(root,'[data-tab]',button);
        $('.note-items',root).hidden = $('.rc-week',root).hidden = tab==='trash';
        $('.tab-glass-slider',root).classList.toggle('is-trash',tab==='trash');
        $('.trash-empty',root).hidden = tab!=='trash';
      }
      if (json !== undefined) {
        const text = $('textarea',root);
        const output=$('output',root);
        try {
          text.value = JSON.stringify(JSON.parse(text.value),null,Number(json));
          $('.json-editor pre',root).innerHTML=jsonLines(text.value);
          output.textContent= json==='0'?'已压缩':'已格式化';
          output.className='tips success';
        } catch { output.textContent='请检查 JSON 语法'; output.className='tips fail'; }
        output.parentElement.className='easy-component-editor auto-height '+output.classList[1];
      }
      switch (action) {
        case 'search': case 'close': toggleSearch(root); break;
        case 'wide': $('.app-window',root).classList.toggle('focused'); break;
        case 'list': $('.app-window',root).classList.toggle('show-list'); break;
        case 'add':
          $('.doc-scroll',root).innerHTML = '<div class="paper"><h3>新笔记</h3><textarea class="draft" aria-label="临时笔记" placeholder="在这里试写，切换后清空"></textarea></div>';
          $('.app-window',root).classList.remove('show-list');
          choose(root,'.note-entry',null);
          $('.draft',root).focus();
          break;
        case 'copy':
          try {
            await navigator.clipboard.writeText($('.paper h3',root).innerText+'\n'+$$('.paper .block',root).map(b=>b.innerText).join('\n'));
            notice(root,'已复制全文');
          } catch { notice(root,'请选中文字后复制'); }
          break;
        case 'images': notice(root,'这篇示例笔记没有图片'); break;
        case 'json': select(root,'tools'); break;
        case 'diff': select(root,'diff'); break;
        case 'expand': present(mod); break;
        case 'lock': previous = mod; render(root,'lock'); break;
        case 'unlock': select(root,previous); break;
      }
    });
  }
  $$('.demo[data-demo]').forEach(root => {
    if (root===viewport || root.dataset.demo.startsWith('collab-')) return;
    render(root,root.dataset.demo);
    if (root.inert && $('.app-search',root)) filter(root);
  });
  interactive(hero);
  interactive(viewport);
  window.RacoonDemo = {collab};
})();
