import {route,pageMeta,History,toggleNote,removeNote,formatTime,combinations,remember,run,clueBlock,peerCells,fillNotes,unfinished} from './model.js';
import {hintPages,GOALS} from './hints.js';
import {brokenRules,finishedClues,remaining,choconaStep} from './rules.js';
const $ = (selector,root=document) => root.querySelector(selector);
const main = $('#main');
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const element = (tag,text,className) => {const e=document.createElement(tag); if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;};
const link = (text,href,current) => {const a=element('a',text);a.href=href;if(current)a.setAttribute('aria-current','page');return a;};
const readSaved = key => {try{return JSON.parse(localStorage.getItem(key));}catch{return null;}};
const save = (key,value) => {try{localStorage.setItem(key,JSON.stringify(value));}catch{/* Playing remains available without browser storage. */}};
const forget = key => {try{localStorage.removeItem(key);}catch{/* Nothing to remove without browser storage. */}};
/** What the page being shown must undo when another page replaces it: its listeners on the window and document, and its timers. */
const cleanups = [];
const onLeave = run => {cleanups.push(run);};
const listen = (target,type,listener,options) => {target.addEventListener(type,listener,options);onLeave(()=>target.removeEventListener(type,listener,options));};
const every = (run,ms) => {const id=setInterval(run,ms);onLeave(()=>clearInterval(id));};
/** Sets the tab title and the description from the page's entry in `pageMeta`. */
function setMeta(game,page){const meta=pageMeta(game,page);document.title=meta.title;$('meta[name="description"]')?.setAttribute('content',meta.description);}
/** Makes `old` the same as `next`, keeping the elements both have, so that focus stays. */
function morph(old,next){
  if(old.nodeName!==next.nodeName){old.replaceWith(next);return;}
  if(old.nodeType!==1){if(old.data!==next.data)old.data=next.data;return;}
  for(const {name} of [...old.attributes])if(!next.hasAttribute(name))old.removeAttribute(name);
  for(const {name,value} of next.attributes)if(old.getAttribute(name)!==value)old.setAttribute(name,value);
  const from=[...old.childNodes],to=[...next.childNodes];
  to.forEach((node,i)=>{if(from[i])morph(from[i],node);else old.append(node);});
  for(const node of from.slice(to.length))node.remove();
}
const icons = {
  help:'<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><path d="M6.3 6.3a1.75 1.75 0 1 1 2.5 1.6c-.5.25-.8.6-.8 1.2"/><path d="M8 11.3v.01"/></svg>',
  pause:'<svg class="filled" viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="3" width="2.8" height="10" rx=".8"/><rect x="9.2" y="3" width="2.8" height="10" rx=".8"/></svg>',
  resume:'<svg class="filled" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6L12.8 8z"/></svg>',
  undo:'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 7h6a3 3 0 0 1 0 6H8M6.5 4.5 4 7l2.5 2.5"/></svg>',
  redo:'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12 7H6a3 3 0 0 0 0 6h2M9.5 4.5 12 7l-2.5 2.5"/></svg>',
};

// Theme follows the system until the visitor picks one; picking the system's own theme returns to following it.
const themeButton=$('#theme'),systemDark=matchMedia('(prefers-color-scheme: dark)');
const storedTheme=()=>{try{return localStorage.getItem('pencil-theme');}catch{return null;}};
function themeLabel(){const label=document.documentElement.dataset.theme==='dark'?'Switch to light mode':'Switch to dark mode';themeButton.setAttribute('aria-label',label);$('#theme-text').textContent=document.documentElement.dataset.theme==='dark'?'Light mode':'Dark mode';}
themeLabel();
themeButton.onclick=()=>{const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme;try{if(theme===(systemDark.matches?'dark':'light'))localStorage.removeItem('pencil-theme');else localStorage.setItem('pencil-theme',theme);}catch{}themeLabel();};
systemDark.addEventListener('change',()=>{if(!storedTheme()){document.documentElement.dataset.theme=systemDark.matches?'dark':'light';themeLabel();}});

class Engine {
  constructor(){this.worker=null;this.pending=new Map();this.next=0;}
  call(request){
    if(!this.worker){this.worker=new Worker(new URL('worker.js',document.baseURI),{type:'module'});this.worker.onmessage=({data})=>{const p=this.pending.get(data.id);if(!p)return;clearTimeout(p.timer);this.pending.delete(data.id);data.ok?p.resolve(data.value):p.reject(new Error(data.error));};this.worker.onerror=()=>this.stop('The puzzle engine could not start. Reload the page and try again.');}
    return new Promise((resolve,reject)=>{const id=++this.next;const timer=setTimeout(()=>this.stop('This puzzle took too long. Try a smaller size or another puzzle.'),15000);this.pending.set(id,{resolve,reject,timer});this.worker.postMessage({id,request});});
  }
  stop(message){this.worker?.terminate();this.worker=null;for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error(message));}this.pending.clear();}
  /** Abandons the calls a page that is being left is still waiting for. Their promises never settle. */
  drop(){if(!this.pending.size)return;this.worker?.terminate();this.worker=null;for(const p of this.pending.values())clearTimeout(p.timer);this.pending.clear();}
}
const engine=new Engine();
function errorMessage(error){return /budget/i.test(error.message)?'This puzzle needs more work than the site allows. Try a smaller size, a lower difficulty or another puzzle.':error.message;}

/** How selecting a cell highlights others, read from the view: boards with blocks (Kakuro) use runs, digit boards with regions (Sudoku) use rows, columns and regions, boards whose editable cells have labels (Hitori) use rows and columns, other number boards (Fillomino) use the connected group of equal numbers. */
function highlightMode(view){
  if(view.cells.some(c=>c.block))return 'runs';
  if(view.marks.length>3&&view.cells.some(c=>c.region!==null&&c.region!==undefined))return 'regions';
  if(view.cells.some(c=>c.label&&c.editable))return 'lines';
  // Digits with clues on every side (Skyscrapers) hold each digit once per row and column, as Sudoku does.
  if(view.top_left_clues&&view.marks.length>3)return 'regions';
  return view.marks.length>3?'group':'none';
}
/** Whether the board has walls between regions, as Aquarium has. Such a board shows its selected cell only while it is played with the keyboard. */
const hasWalls=view=>{const region=i=>view.cells[i].region??null;return highlightMode(view)!=='regions'&&view.cells.some((c,i)=>(i%view.cols>0&&region(i)!==region(i-1))||(i>=view.cols&&region(i)!==region(i-view.cols)));};
/** The cells joined to `index` by sides through cells with the same value. */
function groupCells(view,index){
  const value=view.cells[index].value,group=new Set([index]),todo=[index];
  while(todo.length){const j=todo.pop(),r=Math.floor(j/view.cols),c=j%view.cols;for(const [dr,dc] of [[0,1],[0,-1],[1,0],[-1,0]]){const rr=r+dr,cc=c+dc,k=rr*view.cols+cc;if(rr>=0&&rr<view.rows&&cc>=0&&cc<view.cols&&!group.has(k)&&view.cells[k].value===value){group.add(k);todo.push(k);}}}
  return group;
}
/** A mark's symbol as an element: dots and crosses are drawn shapes, other symbols are text. On boards with labels a dot mark is a ring around the label. */
function swatch(mark,ringed=false){
  const shape=mark.symbol==='·'?(ringed?' ring':' dot'):mark.symbol==='×'?' cross':'';
  const s=element('span',shape||mark.shaded?'':mark.symbol,'swatch'+(mark.shaded?' shaded':'')+(mark.tone?' tone-'+mark.tone:'')+shape);s.setAttribute('aria-hidden','true');return s;
}
function board(view,{interactive=false,notes,selected=-1,selection,wrong,hint,pinned,done,hideSelected=false}={}){
  const table=element('table',undefined,'board');table.setAttribute('aria-label',interactive?'Puzzle board':'Puzzle solution');
  const left=view.left.length>0, right=view.right.length>0, blank=view.marks[0]?.value, ends=linkEnds(view), mode=highlightMode(view);
  const first=view.cells.findIndex(cell=>cell.editable), focus=selected>=0?selected:first>=0||!ends.size?first:Math.min(...ends.keys());
  table.style.setProperty('--cols',String(view.cols+(left?1:0)+(right?1:0)));
  const chosen=hideSelected?new Set():selection??new Set(selected>=0?[selected]:[]);
  const from=!hint&&!hideSelected&&chosen.size<=1&&selected>=0&&!view.cells[selected].block?view.cells[selected]:null;
  const sr=from?Math.floor(selected/view.cols):-1, sc=from?selected%view.cols:-1;
  let peers=new Set(),same=new Set(),across=-1,down=-1;
  // The digit whose notes stand out: the selected cell's, or the one chosen in digit first entry.
  const noteDigit=hint?null:pinned??(from&&from.value!==blank?from.value:null);
  // Lines between cells: regions have walls, and where the player writes numbers in groups (Fillomino) different numbers and finished groups do.
  const region=j=>view.cells[j].region??null,sizes=new Map();
  if(mode==='group')view.cells.forEach((cell,i)=>{if(cell.value===blank||sizes.has(i))return;const group=groupCells(view,i),full=group.size===Number(cell.value);for(const j of group)sizes.set(j,full);});
  const split=(i,j)=>region(i)!==region(j)||(mode==='group'&&view.cells[i].value!==view.cells[j].value&&((view.cells[i].value!==blank&&view.cells[j].value!==blank)||!!sizes.get(i)||!!sizes.get(j)));
  if(from&&interactive&&!hint){
    peers=peerCells(view,selected,mode);
    const value=from.label||(from.value!==blank?from.value:null);
    if(value!==null&&mode==='group')same=groupCells(view,selected);
    else if(value!==null&&mode!=='none')view.cells.forEach((cell,i)=>{
      if(cell.block||(mode==='lines'?cell.label:cell.value)!==value)return;
      if(mode==='regions'||i===selected||(mode==='runs'&&peers.has(i))||(mode==='lines'&&(Math.floor(i/view.cols)===sr||i%view.cols===sc)))same.add(i);
    });
    if(mode==='runs'){across=clueBlock(view,selected,0,1);down=clueBlock(view,selected,1,0);}
  }
  // In digit first entry the chosen digit shows everywhere.
  if(pinned&&!hint)view.cells.forEach((cell,i)=>{if(!cell.block&&cell.value===pinned)same.add(i);});
  // Bridges at each island, so islands can show when they have their number.
  const bridges=new Map();
  if(interactive)(view.links||[]).forEach(l=>{const lines=view.link_marks?.find(m=>m.value===l.value)?.lines??0,p=l.place.link;if(lines)for(const j of [p.row*view.cols+p.col,p.row2*view.cols+p.col2])bridges.set(j,(bridges.get(j)||0)+lines);});
  const header=(text,on,className='',finished=false)=>element('th',text,(className+(on&&text?' hl':'')+(finished?' done':'')).trim()||undefined);
  // With clues on every side, each clue is named by its side and line, so Check and the editor can find it.
  const sides=!!view.top_left_clues,named=(th,side,k)=>{if(sides)th.dataset.clue=`${side}-${k}`;if(hint?.lines?.has(`${side}-${k}`)&&th.textContent)th.classList.add('hint-clue');return th;};
  if(view.top.length){const row=document.createElement('tr');if(left)row.append(element('th',''));for(let c=0;c<view.cols;c++){const th=named(header(view.top[c]||'',c===sc,sides?'clue':''),'top',c);th.scope='col';row.append(th);}if(right)row.append(element('th',''));table.append(row);}
  for(let r=0;r<view.rows;r++){
    const row=document.createElement('tr');if(left){const th=named(header(view.left[r]||'',r===sr,sides?'clue':''),'left',r);th.scope='row';row.append(th);}
    for(let c=0;c<view.cols;c++){
      const i=r*view.cols+c,cell=view.cells[i],choice=view.marks.find(m=>m.value===cell.value),noted=!!notes?.[i]&&cell.value===blank;
      const td=document.createElement('td');td.dataset.cellRow=String(r);td.dataset.cellCol=String(c);if(cell.region!==null&&cell.region!==undefined)td.dataset.region=String(cell.region);
      if(view.row_separators?.includes(r))td.classList.add('box-top');if(view.col_separators?.includes(c))td.classList.add('box-left');
      // Neighbouring cells of different regions, such as Aquarium tanks, get a wall between them, unless a separator is already there.
      if(r>0&&split(i,i-view.cols)&&!td.classList.contains('box-top'))td.classList.add('wall-top');if(c>0&&split(i,i-1)&&!td.classList.contains('box-left'))td.classList.add('wall-left');
      // Each cell draws the wall joint at its top-left corner. Its own walls cover it, except where the walls above and to the left meet in a corner.
      const wallAbove=r>0&&c>0&&split(i-view.cols,i-view.cols-1)&&!view.col_separators?.includes(c),wallLeft=r>0&&c>0&&split(i-1,i-1-view.cols)&&!view.row_separators?.includes(r);
      if(wallAbove&&wallLeft&&!td.classList.contains('wall-top')&&!td.classList.contains('wall-left'))td.classList.add('wall-corner');
      if(r===0)td.classList.add('edge-top');if(r===view.rows-1)td.classList.add('edge-bottom');if(c===0)td.classList.add('edge-left');if(c===view.cols-1)td.classList.add('edge-right');
      if(cell.block){
        // A block: shaded, and split by a diagonal when it holds labels.
        const block=element('span','','cell block'+(chosen.has(i)?' selected':''));block.dataset.index=String(i);block.setAttribute('aria-label',`Row ${r+1}, column ${c+1}: ${cell.block.name}`);
        if(cell.block.upper||cell.block.lower){block.classList.add('split');block.append(element('span',cell.block.upper,'upper'+(i===across?' hl':'')+(done?.parts.has(i+'-upper')?' done':'')),element('span',cell.block.lower,'lower'+(i===down?' hl':'')+(done?.parts.has(i+'-lower')?' done':'')));}
        td.append(block);row.append(td);continue;
      }
      const label=cell.label||'',symbol=choice?.symbol??cell.value,dot=!!choice&&symbol==='·',cross=!!choice&&symbol==='×';
      let className='cell'+(choice?.shaded?' shaded':'')+(choice?.tone?' tone-'+choice.tone:'')+(dot?(label?' circled':' dot'):'')+(cross?' cross':'')+(label?' labelled':'')+(!cell.editable?' given':'')+(chosen.has(i)?' selected':'')+(same.has(i)?' same':'')+(peers.has(i)?' peer':'')+(ends.has(i)?' end':'')+(wrong?.has(i)?' wrong':'')+(done?.cells.has(i)?' done':'')+(hint?.area.has(i)?' hint-area':'')+(hint?.target.has(i)?' hint-target':'');
      if(cell.circled&&interactive&&/^\d+$/.test(cell.value)&&ends.size){const n=bridges.get(i)||0,want=Number(cell.value);className+=n===want?' complete':n>want?' over':'';}
      // Text sits in a glyph box, which CSS trims to the digits' height so they are centred in the cell and in rings.
      const text=cell.circled?'':label||(dot||cross?'':symbol),glyph=t=>element('span',t,'glyph');
      const button=element(interactive?'button':'span',undefined,className);button.dataset.index=String(i);if(text)button.append(glyph(text));
      if(cell.circled){const circle=element('span',undefined,'circle');circle.append(glyph(cell.value));button.append(circle);}
      if(noted){const set=new Set(notes[i].split(',')),grid=element('span',undefined,'notes');grid.style.setProperty('--note-cols',String(Math.ceil(Math.sqrt(view.marks.length-1))));for(const m of view.marks.slice(1))grid.append(element('span',set.has(m.value)?m.symbol:'',set.has(m.value)&&m.value===noteDigit?'on':undefined));button.replaceChildren(grid);}
      const state=noted?'notes '+notes[i]:choice?.name??cell.value;
      button.setAttribute('aria-label',`Row ${r+1}, column ${c+1}: ${label?`${label}, ${state.toLowerCase()}`:state}`);
      if(interactive){button.type='button';button.tabIndex=i===focus?0:-1;}
      td.append(button);row.append(td);
    }
    if(right){const clue=named(header(view.right[r]||'',r===sr,'clue',done?.rows.has(r)),'right',r);clue.dataset.row=String(r);row.append(clue);}table.append(row);
  }
  if(view.bottom.length){const row=document.createElement('tr');if(left)row.append(element('th',''));for(let c=0;c<view.cols;c++){const clue=named(header(view.bottom[c]||'',c===sc,'clue',done?.cols.has(c)),'bottom',c);clue.dataset.col=String(c);row.append(clue);}if(right)row.append(element('th',''));table.append(row);}
  if(table.querySelector('.wall-top,.wall-left'))table.classList.add(mode==='group'?'grouped':'walled');
  return view.links?.length?linked(table,view,interactive,wrong,hint):table;
}
// Links between cell centres (I4), drawn as lines over the table once it has a size.
const svgNS='http://www.w3.org/2000/svg';
const svg=(tag,attrs={})=>{const e=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
const linkKey=p=>`${p.row},${p.col},${p.row2},${p.col2}`;
/** Each cell at the end of a link, with the links leaving it: link index and the cell at the other end. */
function linkEnds(view){
  const ends=new Map(),add=(i,k,other)=>{if(!ends.has(i))ends.set(i,[]);ends.get(i).push({k,other});};
  (view.links||[]).forEach((link,k)=>{const p=link.place.link,a=p.row*view.cols+p.col,b=p.row2*view.cols+p.col2;add(a,k,b);add(b,k,a);});
  return ends;
}
// Players reach links with the mouse, or from the cells at their ends with the keyboard.
function linked(table,view,interactive,wrong,hint){
  table.classList.add('linked');
  const wrap=element('div',undefined,'board-wrap'),layer=svg('svg',{class:'links','aria-hidden':'true'});
  let groups=[];
  const fill=(view,wrong,hint)=>{
    groups=view.links.map((link,k)=>{
      const p=link.place.link,mark=view.link_marks.find(m=>m.value===link.value),lines=mark?.lines??0,at=view.cells.length+k;
      const g=svg('g',{class:'link'+(link.editable&&interactive?' editable':'')+(lines?'':' empty')+(wrong?.has(at)?' wrong':'')+(hint?.area.has(at)?' hint-area':'')+(hint?.target.has(at)?' hint-target':'')});
      g.dataset.link=String(k);g.dataset.linkPlace=linkKey(p);return {g,p,lines};
    });
    layer.replaceChildren(...groups.map(({g})=>g));
  };
  fill(view,wrong,hint);wrap.append(table,layer);
  const draw=()=>{
    if(!wrap.isConnected){observer.disconnect();return;}
    const box=wrap.getBoundingClientRect();if(!box.width)return;layer.setAttribute('width',String(box.width));layer.setAttribute('height',String(box.height));
    const centre=(r,c)=>{const td=table.querySelector(`td[data-cell-row="${r}"][data-cell-col="${c}"]`).getBoundingClientRect();return {x:td.left+td.width/2-box.left,y:td.top+td.height/2-box.top,size:td.width,circled:view.cells[r*view.cols+c].circled};};
    for(const {g,p,lines} of groups){
      const a=centre(p.row,p.col),b=centre(p.row2,p.col2),length=Math.hypot(b.x-a.x,b.y-a.y),dx=(b.x-a.x)/length,dy=(b.y-a.y)/length;
      const cut=end=>end.circled?end.size*.4:0,x1=a.x+dx*cut(a),y1=a.y+dy*cut(a),x2=b.x-dx*cut(b),y2=b.y-dy*cut(b),gap=a.size*.1;
      const children=[svg('line',{class:'hit',x1,y1,x2,y2,'stroke-width':a.size*.36}),svg('line',{class:'guide',x1,y1,x2,y2})];
      for(let i=0;i<lines;i++){const o=(i-(lines-1)/2)*gap*2;children.push(svg('line',{class:'bridge',x1:x1-dy*o,y1:y1+dx*o,x2:x2-dy*o,y2:y2+dx*o}));}
      g.replaceChildren(...children);
    }
  };
  const observer=new ResizeObserver(draw);observer.observe(table);
  /** Shows other values of the same puzzle, taking the cells from `next`, a newly built board. */
  wrap.update=(next,view,wrong,hint)=>{next.stop();morph(table,next.firstElementChild);fill(view,wrong,hint);draw();};
  wrap.stop=()=>observer.disconnect();
  return wrap;
}
function directory(catalogue,current) {
  const nav=$('#directory');
  nav.replaceChildren(link('Overview','./',current.page==='home'),element('p','Games','label'));
  for(const game of catalogue){
    const id=game.metadata.id,open=current.game===game,wrap=element('div',undefined,'game'+(open?' open':''));
    wrap.append(link(game.metadata.name,`${id}/player/`,open));
    nav.append(wrap);
  }
  if(current.game){const sep=()=>element('span','/','sep'),here=element('span',current.page==='solver'?'Solver':'Player');here.setAttribute('aria-current','page');$('#trail').append(sep(),link(current.game.metadata.name,`${current.game.metadata.id}/player/`,false),sep(),here);}
}
/** The list of games on phones: a drawer that slides in from the left over the page. Returns a function that closes it. */
function drawer(){
  const side=$('#sidebar'),toggle=$('#show-games'),phone=matchMedia('(max-width: 700px)'),rest=[$('header'),main,$('footer')];
  const isOpen=()=>document.body.classList.contains('directory-open');
  const set=(open,focus=true)=>{
    if(open===isOpen())return;
    document.body.classList.toggle('directory-open',open);toggle.setAttribute('aria-expanded',String(open));
    for(const node of rest)node.inert=open;
    if(focus)$(open?'#hide-games':'#show-games').focus({preventScroll:true});
  };
  toggle.onclick=()=>set(true);
  $('#hide-games').onclick=$('#scrim').onclick=()=>set(false);
  side.addEventListener('click',e=>{if(e.target.closest('a'))set(false,false);});
  document.addEventListener('keydown',e=>{if(!isOpen())return;if(e.key==='Escape')set(false);e.stopImmediatePropagation();},true);
  // A swipe to the left closes it.
  let from=null;
  side.addEventListener('touchstart',e=>{from=e.touches.length===1?e.touches[0]:null;},{passive:true});
  side.addEventListener('touchend',e=>{const to=e.changedTouches[0];if(from&&from.clientX-to.clientX>50&&Math.abs(from.clientY-to.clientY)<40)set(false);from=null;});
  phone.addEventListener('change',()=>set(false,false));
  return ()=>set(false,false);
}
function home(catalogue){
  setMeta();
  main.innerHTML=`<div class="welcome"><h1>Pick a puzzle</h1>
<p class="lede">Logic puzzles you solve by reasoning, one step at a time. Start on easy, and ask for a hint when you are stuck.</p></div>
<section id="continue" aria-labelledby="continue-title" hidden><h2 id="continue-title">Continue</h2><ul class="continue"></ul></section>
<div id="games"><section aria-labelledby="first-title"><h2 id="first-title">Good first games</h2><div id="first" class="tiles first"></div></section>
<section aria-labelledby="more-title"><h2 id="more-title">More games</h2><div id="more" class="tiles"></div></section></div>
<p class="about">Every puzzle has exactly one solution, and its level is the level of the hardest step it takes. The puzzles come from an open-source engine, which is also a Python package and a command-line tool. <a href="docs/" target="_blank" rel="noopener">Read the documentation</a></p>`;
  const saves=catalogue.flatMap(game=>(readSaved('pencil-saves:'+game.metadata.id)||[]).map(id=>({game,id,save:readSaved(`pencil-save:${game.metadata.id}:${id}`)})));
  const open=unfinished(saves,3);$('#continue').hidden=!open.length;
  $('#continue ul').append(...open.map(({game,id,save})=>{
    const a=element('a');a.href=`${game.metadata.id}/player/?puzzle=${encodeURIComponent(id)}`;
    a.append(element('span',game.metadata.name,'game-name'),element('span',[id.split(':')[1],save.rating&&capitalize(save.rating)].filter(Boolean).join(' · '),'small'),element('span',`${save.progress} · ${formatTime(save.elapsed||0)}`,'small'));
    const li=element('li');li.append(a);return li;
  }));
  // Each game is a tile: a small solved board, which the build stores in the catalogue, its name and what the player does.
  const tile=game=>{
    const m=game.metadata,a=element('a',undefined,'game-tile'),picture=element('div',undefined,'game-picture'),text=element('span',undefined,'game-text');
    a.href=`${m.id}/player/`;picture.setAttribute('aria-hidden','true');picture.inert=true;if(game.picture)picture.append(board(game.picture));
    text.append(element('span',m.name,'game-name'),element('span',goal(game),'game-goal'));a.append(picture,text);return a;
  };
  const first=FIRST_GAMES.map(id=>catalogue.find(g=>g.metadata.id===id)).filter(Boolean);
  $('#first').append(...first.map(tile));$('#more').append(...catalogue.filter(g=>!first.includes(g)).map(tile));
}
/** The games with the shortest rules, which the overview lists first. */
const FIRST_GAMES=['sudoku','binairo','kakurasu'];
const goal=game=>GOALS[game.metadata.id]??game.metadata.summary;
function heading(game,page){const id=game.metadata.id;main.innerHTML=`<div class="title-row"><h1>${escape(game.metadata.name)}</h1><nav class="mode-links" aria-label="Game mode"><a id="tab-player" href="${id}/player/" ${page==='player'?'aria-current="page"':''}>Player</a><a id="tab-solver" href="${id}/solver/" ${page==='solver'?'aria-current="page"':''}>Solver</a></nav></div>`;setMeta(game,page);}
function status(message,kind=''){const box=$('#status');box.className='status'+(kind?' '+kind:'');box.textContent=message;}
function keyList(rows){return rows.flatMap(([keys,action])=>{const dt=element('dt');keys.split(' / ').forEach((k,i)=>{if(i)dt.append(' ');dt.append(element('kbd',k));});return [dt,element('dd',action)];});}
const capitalize=s=>s.charAt(0).toUpperCase()+s.slice(1);
function player(game){
  heading(game,'player');
  const id=game.metadata.id,sizes=game.sizes?.length?game.sizes:[game.params];
  const sizeOptions=sizes.map(s=>`<option value="${escape(s)}"${s===game.params?' data-standard':''}>${escape(s)}</option>`).join('')+(game.custom===false?'':'<option value="">Custom…</option>');
  // On phones the size, level and New puzzle are behind this button.
  $('.title-row').insertAdjacentHTML('afterbegin','<button id="setup" type="button" aria-expanded="false" aria-controls="toolbar"></button>');
  $('.title-row h1').insertAdjacentHTML('afterend','<button id="show-help" type="button" aria-label="How to play">'+icons.help+'<span class="wide">How to play</span><span class="narrow">Rules</span></button>');
  main.insertAdjacentHTML('beforeend',`<section aria-label="Puzzle player"><fieldset id="controls" class="player-layout">
<div id="toolbar" class="toolbar"><div class="field"><label for="size">Size</label><select id="size">${sizeOptions}</select><input id="params" value="${escape(game.params)}" spellcheck="false" autocomplete="off" aria-label="Custom size" hidden></div><div class="field"><label for="difficulty">Difficulty</label><select id="difficulty"><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option><option value="expert">Expert</option></select></div><button id="new-game" type="button">New puzzle</button></div>
<div class="board-block"><div class="board-area"><div id="board"></div><button id="resume" type="button" aria-label="Resume" title="Resume"><span>${icons.resume}</span></button></div>
</div>
<div class="stats"><span id="timer">0:00</span><span id="rating"></span><button id="pause" type="button" aria-label="Pause" title="Pause">${icons.pause}</button></div>
<div class="dock">
<div id="legend" class="legend"></div>
<div class="board-tools"><span class="group"><button id="undo" class="square" type="button" aria-label="Undo" title="Undo (Ctrl+Z)">${icons.undo}</button><button id="redo" class="square" type="button" aria-label="Redo" title="Redo (Ctrl+Y)">${icons.redo}</button></span><button id="ask" type="button" title="Show the next step (H)">Hint</button><button id="check" type="button" title="Look for broken rules">Check</button><span id="entry-tools" class="entry-tools"></span><details id="more" class="more"><summary>More</summary><div class="more-list"><label class="check"><input id="mistakes" type="checkbox">Show mistakes</label><div id="extra-tools"></div><button id="clear" type="button" title="Undo restores the marks">Clear board</button><button id="reveal" type="button" title="Undo returns to your marks">Show solution</button><button id="share" type="button">Copy link</button><button id="open-load" type="button">Load a puzzle…</button></div></details></div>
<p id="status" class="status" role="status" aria-live="polite">Loading…</p>
<p id="combos" class="combos" aria-live="polite" hidden></p>
<div id="hint" class="card" role="group" aria-labelledby="hint-title" hidden><div class="card-head"><strong id="hint-title">Hint</strong><span id="hint-count" class="small"></span><button id="hint-close" class="link-button" type="button">Close</button></div><p id="hint-text" aria-live="polite" aria-atomic="true"></p><button id="hint-next" type="button"></button></div>
<div id="finish" class="card" role="group" aria-labelledby="finish-title" hidden><strong id="finish-title"></strong><p id="finish-text"></p><div class="card-actions"><button id="again" class="primary" type="button"></button><button id="harder" type="button"></button></div></div>
</div>
<p class="goal">${escape(goal(game))}</p>
</fieldset>
<dialog id="help" class="dialog" aria-labelledby="help-title"><h2 id="help-title">How to play ${escape(game.metadata.name)}</h2><div class="help-columns"><ul id="rules" class="rules"></ul><figure id="example" class="example" hidden><figcaption>A solved puzzle</figcaption></figure></div><details class="keys-box"><summary>Mouse and keyboard</summary><dl id="keys" class="keys"></dl></details><button id="help-close" class="primary" type="button">Play</button></dialog>
<dialog id="load-box" class="dialog" aria-labelledby="load-title"><h2 id="load-title">Load a puzzle</h2><label for="load-input">Paste an ID, text or JSON</label><textarea id="load-input" maxlength="1000000" spellcheck="false" placeholder="${escape(game.example)}"></textarea><div class="dialog-actions"><button id="load-cancel" type="button">Cancel</button><button id="load" class="primary" type="button">Load</button></div></dialog></section>`);
  const redrawSizes=customMenu($('#size')),redrawLevels=customMenu($('#difficulty'));
  // Levels the generator cannot make at the chosen size are grayed out, and so are the sizes it cannot make at the chosen level. A custom size is checked when generating.
  function availability(){
    const size=$('#params').value,difficulty=$('#difficulty'),levels=game.levels?.[size];
    if(levels?.length&&!levels.includes(difficulty.value))difficulty.value=levels.at(-1);
    for(const o of difficulty.options){o.disabled=!!levels&&!levels.includes(o.value);o.title=`Not available at ${size}`;}
    for(const o of $('#size').options){const ok=game.levels?.[o.value];o.disabled=!!ok&&!ok.includes(difficulty.value);o.title=`Not available at ${capitalize(difficulty.value)}`;}
    redrawSizes();redrawLevels();showSetup();
  }
  /** On phones the button names the puzzle being played, whatever is chosen for the next one. */
  function showSetup(){$('#setup').textContent=current?[current.params||'Custom',rating&&capitalize(rating)].filter(Boolean).join(' · '):`${$('#params').value||'Custom'} · ${capitalize($('#difficulty').value)}`;}
  const key='pencil-game:'+id,saveKey=puzzle=>`pencil-save:${id}:${puzzle}`,listKey='pencil-saves:'+id,bestKey='pencil-best:'+id,stepsKey='pencil-history:'+id;
  let current=null,history=null,busy=false,entry=false,mode='none',selected=-1,selection=new Set(),notesMode=false,drag=null,linkDrag=null,solvedTime=null,checkTimer=0,checkSeq=0,ends=new Map();
  let tool=null,paused=false,revealed=false,rating=null,solution=null,showMistakes=readSaved('pencil-mistakes')===true;
  // `hints` and `seen` tell whether the player had help: the hints asked for, and whether the solution was shown.
  let hints=0,seen=false,tip=null,digitFirst=readSaved('pencil-digit-first')===true,pen=null,drawn=null;
  /** The rules Check found broken, kept on the board until no rule is broken; null when Check is not showing any. */
  let broken=null;
  /** Whether the board was last used with the keyboard. */
  let keyed=false;
  const clock={elapsed:0,since:null};const boardBox=$('#board');boardBox.dataset.genre=id;
  const blank=()=>current.view.marks[0].value;
  // Values are the cells in row-major order, then the links (I4).
  const cellCount=()=>current.view.cells.length,linkMarks=()=>current.view.link_marks||[];
  const linkEditable=k=>!!current.view.links?.[k]?.editable;
  function cycleLink(k,step){if(!linkEditable(k))return;const marks=linkMarks(),i=cellCount()+k,at=marks.findIndex(m=>m.value===history.values[i]);apply(i,marks[(at+step+marks.length)%marks.length].value);}
  const ahead=(i,j,[dr,dc])=>{const cols=current.view.cols;return Math.sign(Math.floor(j/cols)-Math.floor(i/cols))===dr&&Math.sign(j%cols-i%cols)===dc;};
  function linkToward(i,move,step){const out=ends.get(i)?.find(({other})=>ahead(i,other,move));if(out)cycleLink(out.k,step);}
  // On boards with links, only cells at the ends of links can be selected.
  const selectable=i=>!ends.size||ends.has(i);
  function select(i,add=false){if(!add){selected=i;selection=new Set([i]);return;}if(selection.has(i)&&selection.size>1){selection.delete(i);if(selected===i)selected=[...selection].at(-1);}else{selection.add(i);selected=i;}}
  // Shading genres have one shaded mark and one dot mark; marking a cell with the mark it already has clears it.
  const shadeMark=()=>current.view.marks.find(m=>m.shaded)?.value,dotMark=()=>current.view.marks.find((m,i)=>i>0&&!m.shaded)?.value;
  // A click places the chosen mark (shaded until another is picked in the legend); a right-click places the other one.
  const primary=()=>tool??shadeMark(),secondary=()=>primary()===dotMark()?shadeMark():dotMark();
  const toggled=(i,value)=>history.values[i]===value?blank():value;const editable=i=>i>=0&&(i<cellCount()?current.view.cells[i].editable:linkEditable(i-cellCount()));
  const elapsed=()=>clock.elapsed+(clock.since===null?0:performance.now()-clock.since);
  function startClock(){if(current&&clock.since===null&&solvedTime===null&&!paused&&!document.hidden&&!$('#help').open)clock.since=performance.now();}
  function pauseClock(){if(clock.since!==null){clock.elapsed+=performance.now()-clock.since;clock.since=null;}}
  const tick=()=>{const t=$('#timer');t.textContent=(solvedTime===null?'':revealed?'Shown · ':'Solved · ')+formatTime(solvedTime??elapsed());t.classList.toggle('solved',solvedTime!==null);};every(tick,1000);
  listen(document,'visibilitychange',()=>{if(document.hidden){pauseClock();persist();}else{refresh();startClock();}});listen(window,'storage',e=>{if(current&&e.key===saveKey(current.id))refresh();});listen(window,'pagehide',()=>persist());onLeave(()=>{clearTimeout(checkTimer);persist();});
  function sync(){
    const ready=!!current&&!busy&&!paused;
    $('#undo').disabled=!ready||!history?.past.length;$('#redo').disabled=!ready||!history?.future.length;
    for(const b of ['check','clear','reveal','ask'])$('#'+b).disabled=!ready||((b==='check'||b==='ask')&&!$('#finish').hidden);
    for(const b of document.querySelectorAll('#legend button,#entry-tools button,#extra-tools button,#extra-tools input'))b.disabled=paused;
    // A dot on More tells that something in it is switched on.
    const on=[showMistakes&&'Show mistakes',entry&&digitFirst&&'Digit first'].filter(Boolean);$('#more').classList.toggle('on',on.length>0);$('#more > summary').title=on.length?`${on.join(' and ')} ${on.length>1?'are':'is'} on`:'';
    $('#share').disabled=!current||busy;$('#mistakes').disabled=!current||busy;
    $('#pause').disabled=!current||busy||solvedTime!==null;if($('#pause').title!==(paused?'Resume':'Pause')){$('#pause').innerHTML=paused?icons.resume:icons.pause;$('#pause').title=paused?'Resume':'Pause';$('#pause').setAttribute('aria-label',$('#pause').title);}
    $('#load').disabled=busy;$('#load-input').disabled=busy;
  }
  // When the puzzle last changed. Always later than before, even if the system clock was set back.
  let touched=Date.now();const touch=()=>{touched=Math.max(Date.now(),touched+1);};
  const started=()=>!!history&&history.values.some((v,i)=>v!==[...current.view.cells,...(current.view.links||[])][i].value)||!!history?.notes.some(Boolean);
  function progressText(values){
    const view=current.view,n=cellCount(),none=linkMarks()[0]?.value;
    return view.links?.length?`${view.links.filter((l,k)=>l.editable&&values[n+k]!==none).length} drawn`:`${values.filter((v,i)=>i<n&&view.cells[i].editable&&v!==view.cells[i].value).length} / ${view.cells.filter(c=>c.editable).length} cells`;
  }
  // Each puzzle keeps its own save; the undo history is kept for the latest puzzle of each game.
  function persist(){
    // A later save comes from the same puzzle in another tab.
    if(!current||readSaved(saveKey(current.id))?.at>touched)return;
    save(key,{id:current.id,params:$('#params').value,difficulty:$('#difficulty').value});
    save(saveKey(current.id),{marks:history.values,notes:history.notes,elapsed:elapsed(),solved:solvedTime,revealed,rating,hints,seen,at:touched,progress:started()?progressText(history.values):null});
    save(stepsKey,{id:current.id,...history.steps(100)});
    const {list,dropped}=remember(readSaved(listKey),current.id,30);save(listKey,list);for(const d of dropped)forget(saveKey(d));
  }
  /** Shows the marks from another tab when they are newer. */
  function refresh(){if(current&&!busy&&readSaved(saveKey(current.id))?.at>touched)accept(current);}
  function showSize(value){const preset=[...$('#size').options].some(o=>o.value&&o.value===value);$('#params').value=value;$('#size').value=preset?value:'';$('#params').hidden=preset;availability();}
  /** Cells whose marks contradict the solution; blanks are never mistakes. */
  function wrongMarks(values){
    const wrong=new Set();if(!solution?.unique||solution.id!==current.id)return wrong;
    const n=cellCount(),b=blank(),dot=dotMark(),lines=v=>linkMarks().find(m=>m.value===v)?.lines??0;
    values.forEach((v,i)=>{if(!editable(i))return;const s=solution.values[i];if(i<n){if(v!==b&&v!==(!entry&&s===b&&dot!==undefined?dot:s))wrong.add(i);}else if(lines(v)>lines(s))wrong.add(i);});
    return wrong;
  }
  /** The mark the solution has at `i`. In shading games an unshaded cell gets a dot. */
  const solvedValue=i=>{const v=solution.values[i],dot=dotMark();return i<cellCount()&&!entry&&v===blank()&&dot!==undefined?dot:v;};
  function showCombos(values){
    const box=$('#combos'),view=current.view;
    if(entry?mode==='group':true){const lines=paused||selection.size!==1||hidesSelected()?[]:remaining(id,view,values,selected);box.hidden=!lines.length;box.replaceChildren(...lines.flatMap((l,i)=>i?[element('br'),l]:[l]));return;}
    if(paused||mode!=='runs'||selection.size!==1||selected<0||view.cells[selected].block){box.hidden=true;return;}
    const max=Number(view.marks.at(-1).value),lines=[];
    for(const [name,dr,dc,part] of [['Across',0,1,'upper'],['Down',1,0,'lower']]){
      const b=clueBlock(view,selected,dr,dc),sum=b>=0?Number(view.cells[b].block[part]):0;if(!sum)continue;
      const cells=run(view,selected,dr,dc),placed=cells.map(i=>Number(values[i])).filter(Boolean),sets=combinations(sum,cells.length,max,placed);
      lines.push(`${name} ${sum} in ${cells.length}: ${sets.length?sets.map(s=>s.join('')).join(' '):'none'}`);
    }
    box.hidden=!lines.length;box.replaceChildren(...lines.flatMap((l,i)=>i?[element('br'),l]:[l]));
  }
  const hidesSelected=()=>!keyed&&hasWalls(current.view);
  /** The clues beside the lines a hint page is about, as `side-index`. */
  function hintClues(page){
    if(!page.clues)return null;
    const cells=[...page.area],cols=current.view.cols,rows=new Set(cells.map(i=>Math.floor(i/cols))),columns=new Set(cells.map(i=>i%cols));
    return new Set([...(rows.size===1?[`left-${[...rows][0]}`,`right-${[...rows][0]}`]:[]),...(columns.size===1?[`top-${[...columns][0]}`,`bottom-${[...columns][0]}`]:[])]);
  }
  function draw(values=history.values,focus=boardBox.contains(document.activeElement)){
    const n=cellCount(),view={...current.view,cells:current.view.cells.map((cell,i)=>({...cell,value:values[i]})),links:(current.view.links||[]).map((link,k)=>({...link,value:values[n+k]}))};
    const page=tip?.pages[tip.at],hint=page&&{area:page.area,target:page.target,lines:hintClues(page)},wrong=page?.wrong??(showMistakes?wrongMarks(values):new Set());
    const next=board(view,{interactive:true,notes:history.notes,selected,selection,wrong,hint,pinned:digitFirst&&pen!==blank()?pen:null,done:finishedClues(id,view,values),hideSelected:hidesSelected()}),old=boardBox.firstElementChild;next.classList.add(entry?'entry':'paint');
    // The same puzzle keeps its elements, so focus stays.
    if(old&&drawn===current.id){if(old.update)old.update(next,view,wrong,hint);else morph(old,next);}
    else boardBox.replaceChildren(next);
    drawn=current.id;
    if(focus&&selected>=0)boardBox.querySelector(`[data-index="${selected}"]`)?.focus({preventScroll:true});
    // With regions (Sudoku), a digit placed once in every row is complete.
    if(mode==='regions'){const counts=new Map();for(let i=0;i<n;i++)counts.set(values[i],(counts.get(values[i])||0)+1);for(const b of $('#legend').querySelectorAll('[data-value]'))b.classList.toggle('done',(counts.get(b.dataset.value)||0)>=view.rows);}
    for(const b of $('#legend').querySelectorAll('[data-tool]'))b.setAttribute('aria-pressed',String(b.dataset.tool===primary()));
    for(const b of $('#legend').querySelectorAll('[data-value]')){const on=digitFirst&&pen===(b.dataset.value??blank());if(digitFirst)b.setAttribute('aria-pressed',String(on));else b.removeAttribute('aria-pressed');}
    $('#erase')?.setAttribute('aria-pressed',String(digitFirst&&pen===blank()));
    markBroken(values);showCombos(values);showHint();sync();
  }
  function changed(){
    // Changing a solved puzzle or leaving a shown solution goes on with the puzzle and its clock.
    if(revealed||solvedTime!==null){revealed=false;solvedTime=null;startClock();tick();}
    $('#finish').hidden=true;tip=null;touch();draw();persist();if(!broken)status('');scheduleCheck();
  }
  const partialCheck=()=>engine.call({operation:'check',genre:id,puzzle:current.id,marks:history.values,finished:false});
  /** The rules Check found broken in these marks, with the cells and clues in each. */
  const explain=violations=>violations.length?brokenRules(id,current.view,history.values,violations):null;
  /** Names the first broken rule, and counts the others. */
  function brokenText(){const texts=[...new Set(broken.map(b=>b.text))];return texts[0]+(texts.length>1?` ${texts.length-1} more ${texts.length===2?'rule is':'rules are'} broken.`:'');}
  /** Marks the cells, clues and links in the rules Check found broken, leaving out cells that lost their mark since. */
  function markBroken(values){
    if(!broken)return;
    const mark=selector=>boardBox.querySelectorAll(selector).forEach(e=>e.classList.add('invalid'));
    for(const {cells,links,clue,block,part} of broken){
      for(const i of cells)if(!editable(i)||values[i]!==blank())mark(`[data-index="${i}"]`);
      for(const i of links)mark(`[data-link="${i-cellCount()}"]`);
      if(clue)mark(current.view.top_left_clues?`[data-clue="${clue.side}-${clue.index}"]`:clue.side==='right'?`th[data-row="${clue.index}"]`:`th[data-col="${clue.index}"]`);
      if(block!==undefined)mark(`[data-index="${block}"] .${part}`);
    }
  }
  function commit(values,notes=history.notes){if(!paused&&history.set(values,notes))changed();}
  function apply(i,value){if(!editable(i))return;const values=[...history.values];values[i]=value;commit(values);}
  /** A keypad button: enters its digit, or in digit first entry picks it for the next cells. */
  function press(value){if(digitFirst){pen=pen===value?null:value;draw();}else enter(value,notesMode&&value!==blank());}
  // Number entry goes to every selected cell. A digit every selected cell already has erases it, and placing a digit removes it from the notes of cells that can't hold it.
  function enter(value,asNote){
    const targets=[...selection].filter(editable);if(!targets.length)return;
    const values=[...history.values],notes=[...history.notes],b=blank(),has=i=>notes[i].split(',').includes(value);
    if(value===b){if(targets.some(i=>values[i]!==b))for(const i of targets)values[i]=b;else for(const i of targets)notes[i]='';}
    else if(asNote){const open=targets.filter(i=>values[i]===b);if(!open.length)return;const all=open.every(has);for(const i of open)if(has(i)===all)notes[i]=toggleNote(notes[i],value,current.view.marks);}
    else{const erase=targets.every(i=>values[i]===value);for(const i of targets){values[i]=erase?b:value;if(!erase)for(const j of peerCells(current.view,i,mode))notes[j]=removeNote(notes[j],value);}}
    commit(values,notes);
  }
  function undo(){if(!paused&&history.undo())changed();}
  function redo(){if(!paused&&history.redo())changed();}
  function solved(){
    const fresh=solvedTime===null;let before=null;
    if(fresh){
      pauseClock();solvedTime=elapsed();tick();
      // Best times count puzzles solved without help.
      const bests=readSaved(bestKey)||{},kind=bestKind();before=bests[kind]??null;
      if(kind&&!seen&&!hints&&!(before<=solvedTime&&before!==null)){bests[kind]=solvedTime;save(bestKey,bests);}
      touch();persist();
    }
    showFinish(before);status($('#finish-title').textContent,'quiet');sync();
  }
  /** Shows a saved puzzle as solved. Older versions kept the solved time after marks were cleared, so the marks are checked first. */
  async function restoreSolved(){
    const puzzle=current.id,seq=checkSeq,marks=history.values;let still=true;
    try{still=(await engine.call({operation:'check',genre:id,puzzle,marks,finished:true})).solved;}catch{/* The Check button reports errors. */}
    if(seq!==checkSeq||marks!==history.values)return;
    if(still)solved();else{revealed=false;solvedTime=null;startClock();tick();status('');sync();persist();}
  }
  const bestKind=()=>current.params&&rating?`${current.params} ${rating}`:null;
  /** The panel for a finished puzzle. `before` is the best time before this one, for a puzzle solved just now. */
  function showFinish(before){
    const kind=bestKind(),best=kind&&readSaved(bestKey)?.[kind],name=kind&&`${current.params} ${capitalize(rating)}`;
    $('#finish-title').textContent=revealed?'Solution shown':`Solved in ${formatTime(solvedTime)}`;
    $('#finish-text').textContent=revealed?'Undo returns to your marks.':seen?'You saw the solution earlier.':hints?`With ${hints} hint${hints===1?'':'s'}.`:!best?'':best<solvedTime?`Your best ${name} is ${formatTime(best)}.`:before!==null?`Your best ${name} so far. It was ${formatTime(before)}.`:`Your best ${name}.`;
    const order=[...$('#difficulty').options].map(o=>o.value),levels=game.levels?.[$('#params').value]??order,at=order.indexOf(rating),again=levels.includes(rating)?rating:null,harder=again&&order[at+1]&&levels.includes(order[at+1])?order[at+1]:null;
    $('#again').textContent=again?`Another ${capitalize(again)}`:'New puzzle';$('#again').onclick=()=>another(again);
    $('#harder').hidden=!harder;$('#harder').textContent=harder?`Try ${capitalize(harder)}`:'';$('#harder').onclick=()=>another(harder);
    $('#finish').hidden=false;
  }
  function another(level){if(level){$('#difficulty').value=level;availability();}newGame();}
  function showHint(){
    const page=tip?.pages[tip.at];$('#hint').hidden=!page;if(!page)return;
    const count=tip.pages.length;$('#hint-count').textContent=count>1?`${tip.at+1} of ${count}`:'';
    $('#hint-text').textContent=[page.text,page.result].filter(Boolean).join(' ');
    const last=tip.at===count-1;$('#hint-next').hidden=last&&!tip.places;$('#hint-next').textContent=!last?page.next??(tip.at?'Next step':'Show why'):tip.places?.length>1?'Fill them in':'Fill it in';
  }
  function closeHint(){if(!tip)return;const focus=$('#hint').contains(document.activeElement);tip=null;draw(undefined,focus);}
  function nextHint(){
    if(!tip||paused||busy)return;
    if(tip.at<tip.pages.length-1){tip.at++;draw(undefined,false);if($('#hint-next').hidden)$('#hint-close').focus({preventScroll:true});return;}
    if(!tip.places)return;
    const values=[...history.values],notes=[...history.notes],{places}=tip;
    for(const i of places){values[i]=solvedValue(i);notes[i]='';if(entry)for(const j of peerCells(current.view,i,mode))notes[j]=removeNote(notes[j],values[i]);}
    if(places[0]<cellCount())select(places[0]);commit(values,notes);
  }
  /** What a hint calls the places it points at, such as "row 3". */
  function where(area){
    const view=current.view,n=cellCount(),links=[...area].filter(i=>i>=n),cells=[...area].filter(i=>i<n),all=f=>new Set(cells.map(f)).size===1;
    if(links.length){
      const at=k=>{const p=view.links[k-n].place.link;return [p.row*view.cols+p.col,p.row2*view.cols+p.col2];},common=links.map(at).reduce((a,b)=>a.filter(i=>b.includes(i)));
      if(common.length){for(const i of common)area.add(i);return common.length===1?`the highlighted ${view.cells[common[0]].value}`:'the highlighted islands';}
      return 'the highlighted places';
    }
    if(ends.size)return cells.length===1?`the highlighted ${view.cells[cells[0]].value}`:'the highlighted islands';
    if(cells.length===1)return 'the highlighted cell';
    if(all(i=>Math.floor(i/view.cols)))return `row ${Math.floor(cells[0]/view.cols)+1}`;
    if(all(i=>i%view.cols))return `column ${cells[0]%view.cols+1}`;
    return view.row_separators?.length&&all(i=>view.cells[i].region)?'the highlighted box':'the highlighted cells';
  }
  async function askHint(){
    if(!current||busy||paused)return;
    if(tip){nextHint();return;}
    await action('Finding a hint…',async()=>{
      const s=await ensureSolution();if(!s.unique){status('Hints need a puzzle with exactly one solution.','error');return;}
      const wrong=wrongMarks(history.values),none=new Set();broken=null;
      if(wrong.size){const one=wrong.size===1;tip={at:0,pages:[{text:one?'One mark differs from the solution.':`${wrong.size} marks differ from the solution.`,area:none,target:none,wrong:none,next:'Show where'},{text:one?'Change or erase the red mark.':'Change or erase the red marks.',area:none,target:none,wrong}].slice(showMistakes?1:0)};}
      else{
        // A single bridge where the solution has two is still being drawn, so the engine is not told about it.
        const marks=history.values.map((v,i)=>i>=cellCount()&&v!==s.values[i]?linkMarks()[0].value:v);
        let steps;try{steps=await engine.call({operation:'hint',genre:id,puzzle:current.id,marks});}catch(e){if(/budget|too long|could not start/i.test(e.message))throw e;status('No hint for this position. It needs a technique the hints do not cover.');return;}
        const index=place=>place.cell?place.cell.row*current.view.cols+place.cell.col:cellCount()+current.view.links.findIndex(l=>linkKey(l.place.link)===linkKey(place.link));
        let places=[...new Set((steps.at(-1)?.settles??[]).map(l=>index(l.place)))].filter(i=>editable(i)&&history.values[i]!==solvedValue(i));
        if(!places.length){status('Everything the rules settle here is marked.');return;}
        const single=id==='chocona'&&steps.length===1&&steps[0].technique==='routine'?choconaStep(current.view,history.values,places):null;if(single)places=single.places;
        const cells=places[0]<cellCount(),options=cells?current.view.marks:linkMarks(),name=v=>(options.find(m=>m.value===v)?.name??(v==='0'&&!cells?options[0].name:v)).toLowerCase();
        const values=[...new Set(places.map(solvedValue))],one=places.length===1,what=cells?(one?'The outlined cell':'The outlined cells'):(one?'The outlined place':'The outlined places'),verb=cells?(one?' is ':' are '):(one?' gets ':' get ');
        const placeText=values.length===1?what+verb+name(values[0])+'.':`${what} can be filled in.`;
        const pages=hintPages(id,steps,{index,valueName:name,places,placeText,where,limit:Math.max(current.view.rows,current.view.cols)*2});
        if(single){for(const page of pages)page.area=new Set(single.area);pages[0].text=`Look at ${where(pages[0].area)}.`;pages.at(-1).text=single.text;}
        for(const page of pages)page.text=page.text.replaceAll('{value}',name(values[0]));
        tip={at:0,pages,places};
      }
      hints++;status('');
    });
    if(tip){draw(undefined,false);touch();persist();$($('#hint-next').hidden?'#hint-close':'#hint-next').focus({preventScroll:true});}
  }
  function scheduleCheck(){clearTimeout(checkTimer);checkTimer=setTimeout(async()=>{const seq=++checkSeq,marks=history.values;
    // While Check's marks are shown, each change checks again, so fixed cells lose their marks and the rest keep them.
    if(broken){try{const result=await partialCheck();if(seq!==checkSeq)return;broken=explain(result.violations);if(!drag)draw();if($('#status').classList.contains('error'))status(broken?brokenText():'',broken?'error':'');}catch{/* The Check button reports errors. */}}
    if(entry&&marks.some((v,i)=>editable(i)&&v===blank()))return;try{const result=await engine.call({operation:'check',genre:id,puzzle:current.id,marks,finished:true});if(seq===checkSeq&&result.solved)solved();}catch{/* The Check button reports errors. */}},200);}
  function setNotes(on){notesMode=on;$('#notes')?.setAttribute('aria-pressed',String(on));}
  function setPaused(on){
    if(on===paused||!current||(on&&solvedTime!==null))return;
    paused=on;if(on)pauseClock();else startClock();
    const area=boardBox.parentElement;area.classList.toggle('open',on&&area.scrollWidth<=area.clientWidth);boardBox.classList.toggle('paused',on);boardBox.inert=on;tick();sync();
    if(on){tip=null;$('#hint').hidden=true;draw(undefined,false);$('#resume').focus();}else{showCombos(history.values);boardBox.querySelector(`[data-index="${selected}"]`)?.focus({preventScroll:true});}
  }
  async function ensureSolution(){
    if(solution?.id===current.id)return solution;
    const puzzle=current.id,result=await engine.call({operation:'solve',genre:id,puzzle}),v=result.views[0];
    const found={id:puzzle,unique:result.status==='unique',values:v?[...v.cells,...(v.links||[])].map(c=>c.value):null};
    if(current?.id===puzzle)solution=found;return found;
  }
  async function loadSolution(){try{const s=await ensureSolution();if(!s.unique)status('This puzzle does not have exactly one solution, so mistakes cannot be shown.','error');else if(current?.id===s.id)draw();}catch(e){status(errorMessage(e),'error');}}
  boardBox.addEventListener('contextmenu',e=>{if(e.target.closest('.cell,.link'))e.preventDefault();});
  boardBox.addEventListener('pointerdown',e=>{
    if(busy||!current||paused||(e.button!==0&&e.button!==2))return;
    const link=e.target.closest('.link.editable');
    if(link){e.preventDefault();cycleLink(Number(link.dataset.link),e.button===2?-1:1);return;}
    const cell=e.target.closest('.cell');if(!cell)return;const i=Number(cell.dataset.index);if(!selectable(i))return;
    e.preventDefault();if(cell.classList.contains('block'))return;keyed=false;
    // Islands: dragging from one toward another changes the link between them.
    if(ends.size){select(i);linkDrag={from:i,x:e.clientX,y:e.clientY,step:e.button===2?-1:1,size:cell.getBoundingClientRect().width};draw(undefined,true);return;}
    if(entry){if(e.shiftKey||e.ctrlKey||e.metaKey)select(i,true);else if(digitFirst&&pen!==null){select(i);if(editable(i)){enter(pen,notesMode&&pen!==blank());boardBox.querySelector(`[data-index="${i}"]`)?.focus({preventScroll:true});}}else{select(i);drag={select:true};}draw(undefined,true);return;}
    select(i);
    const target=e.button===2?secondary():primary();if(!editable(i)||target===undefined){draw(undefined,true);return;}
    // A drag marks the cells that were like the first one, so other marks on the way stay. With Unmarked it clears them all.
    drag={value:target===blank()?target:toggled(i,target),from:target===blank()?null:history.values[i],values:[...history.values]};drag.values[i]=drag.value;draw(drag.values,true);
  });
  /** The link a drag from an island points along, once it is long enough. */
  const dragged=(d,e)=>{const dx=e.clientX-d.x,dy=e.clientY-d.y,move=Math.abs(dx)>Math.abs(dy)?[0,Math.sign(dx)]:[Math.sign(dy),0];return Math.hypot(dx,dy)>d.size*.5?{move,link:ends.get(d.from)?.find(({other,k})=>linkEditable(k)&&ahead(d.from,other,move))?.k}:null;};
  const preview=k=>boardBox.querySelectorAll('.link').forEach(l=>l.classList.toggle('preview',k!==undefined&&l.dataset.link===String(k)));
  listen(window,'pointermove',e=>{
    if(linkDrag){preview(dragged(linkDrag,e)?.link);return;}
    if(!drag)return;const cell=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('#board .cell');if(!cell)return;const i=Number(cell.dataset.index);
    if(drag.select){if(!selection.has(i)&&!current.view.cells[i].block){selection.add(i);selected=i;draw();}return;}
    if(editable(i)&&drag.values[i]!==drag.value&&(drag.from===null||history.values[i]===drag.from)){drag.values[i]=drag.value;draw(drag.values);}
  });
  const endDrag=e=>{
    if(linkDrag){const d=linkDrag,to=dragged(d,e);linkDrag=null;preview();if(e.type==='pointerup'&&to)linkToward(d.from,to.move,d.step);}
    if(!drag)return;const done=drag;drag=null;if(!done.select)commit(done.values);
  };
  listen(window,'pointerup',endDrag);listen(window,'pointercancel',endDrag);
  listen(document,'keydown',e=>{
    if(!current||busy||e.target.closest?.('input,textarea,select,dialog'))return;
    const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase(),view=current.view,inBoard=boardBox.contains(e.target);
    if(mod&&(k==='z'||k==='y')){e.preventDefault();k==='y'||e.shiftKey?redo():undo();return;}
    if(mod||e.altKey||paused)return;
    if(e.key==='Tab'){if(!keyed&&hasWalls(view)){keyed=true;setTimeout(()=>{if(current)draw();});}return;}
    if(entry&&k==='n'){setNotes(!notesMode);return;}
    if(k==='h'){askHint();return;}
    if(e.key==='Escape'&&tip){closeHint();return;}
    if(!inBoard&&!(selected>=0&&(e.target===document.body||e.target.closest?.('.dock,.stats,#theme,#new-game,#setup,#show-help')&&!e.target.closest('.more'))))return;
    if(inBoard&&e.target.dataset.index&&Number(e.target.dataset.index)!==selected)select(Number(e.target.dataset.index));
    if(e.key==='Escape'&&selection.size>1){select(selected);draw(undefined,true);return;}
    const moves={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0],a:[0,-1],d:[0,1],w:[-1,0],s:[1,0]};
    const move=moves[e.key.length===1?k:e.key];
    if(move)keyed=true;
    if(move&&ends.size){
      // Boards with links: Shift changes the link leaving the selected cell that way; otherwise move to the next cell at a link's end.
      e.preventDefault();if(selected<0){select(Math.min(...ends.keys()));draw(undefined,true);return;}
      if(e.shiftKey){linkToward(selected,move,1);return;}
      const r0=Math.floor(selected/view.cols),c0=selected%view.cols;
      for(let r=r0+move[0],c=c0+move[1];r>=0&&r<view.rows&&c>=0&&c<view.cols;r+=move[0],c+=move[1])if(ends.has(r*view.cols+c)){select(r*view.cols+c);break;}
      draw(undefined,true);return;
    }
    if(move){
      e.preventDefault();let r=Math.floor(selected/view.cols)+move[0],c=selected%view.cols+move[1];
      // Arrows pass over blocks to the next open cell, and stay put when there is none.
      while(r>=0&&r<view.rows&&c>=0&&c<view.cols&&view.cells[r*view.cols+c].block){r+=move[0];c+=move[1];}
      // Shift extends the selection on number boards.
      if(r>=0&&r<view.rows&&c>=0&&c<view.cols){const i=r*view.cols+c;if(entry&&e.shiftKey){selection.add(i);selected=i;}else select(i);}
      draw(undefined,true);return;
    }
    const digit=/^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
    if(digit!==undefined||e.key==='Backspace'||e.key==='Delete'){const mark=digit!==undefined&&view.marks.some(m=>m.value==='0')?view.marks.find(m=>m.value===digit):view.marks[digit===undefined?0:Number(digit)];if(!mark)return;e.preventDefault();keyed=true;entry?enter(mark.value,notesMode||e.shiftKey):apply(selected,mark.value);return;}
    const keyMark=entry?undefined:{q:shadeMark(),e:dotMark(),r:blank()}[k];
    if(keyMark!==undefined&&selected>=0){e.preventDefault();keyed=true;apply(selected,k==='r'?keyMark:toggled(selected,keyMark));}
  });
  async function action(message,task){if(busy)return;busy=true;$('#controls').disabled=true;sync();status(message);try{await task();}catch(e){status(errorMessage(e),'error');}finally{busy=false;$('#controls').disabled=false;sync();}}
  function showPuzzle(value,push){const url=location.pathname+`?puzzle=${encodeURIComponent(value.id)}`;if(push&&new URLSearchParams(location.search).get('puzzle')!==value.id)window.history.pushState(null,'',url);else window.history.replaceState(null,'',url);}
  function accept(value,{push=false}={}){
    const active=document.activeElement,focus=!active||active===document.body||active.matches('#new-game,#load,#board *');
    pauseClock();if(current)persist();
    checkSeq++;broken=null;tip=null;pen=null;hints=0;seen=false;drawn=null;$('#finish').hidden=true;current=value;entry=value.view.marks.length>3;mode=highlightMode(value.view);drag=null;linkDrag=null;ends=linkEnds(value.view);solution=null;tool=null;paused=false;
    boardBox.classList.remove('paused');boardBox.parentElement.classList.remove('open');boardBox.inert=false;
    const items=[...value.view.cells,...(value.view.links||[])],cells=value.view.cells.length;
    const initial=items.map(c=>c.value);const allowed=new Set(value.view.marks.map(m=>m.value)),allowedLinks=new Set((value.view.link_marks||[]).map(m=>m.value));
    const validMarks=m=>Array.isArray(m)&&m.length===initial.length&&m.every((v,i)=>items[i].editable?(i<cells?allowed:allowedLinks).has(v):v===initial[i]);
    const validNotes=n=>Array.isArray(n)&&n.length===initial.length&&n.every(x=>typeof x==='string');
    // Saves from before per-puzzle saves held the marks next to the puzzle ID.
    const legacy=readSaved(key),saved=readSaved(saveKey(value.id))??(legacy?.id===value.id&&legacy.marks?legacy:null);
    const valid=validMarks(saved?.marks);
    history=new History(valid?saved.marks:initial,valid&&validNotes(saved.notes)?saved.notes:initial.map(()=>''));
    const steps=readSaved(stepsKey);if(valid&&steps?.id===value.id)history.restore(steps,([m,n])=>validMarks(m)&&validNotes(n));
    clock.elapsed=valid&&Number.isFinite(saved.elapsed)?saved.elapsed:0;clock.since=null;solvedTime=valid&&Number.isFinite(saved.solved)?saved.solved:null;revealed=valid&&saved.revealed===true;hints=valid&&Number.isFinite(saved.hints)?saved.hints:0;seen=valid&&(saved.seen===true||revealed);touched=valid&&saved.at||Date.now();
    // Older versions kept the clock stopped after the shown solution was undone.
    if(revealed&&history.values.every((v,i)=>v===initial[i])){revealed=false;solvedTime=null;}
    rating=value.rating?.level??(valid&&typeof saved.rating==='string'?saved.rating:null);
    if(value.params)showSize(value.params);
    $('#rules').replaceChildren(...[...value.view.instructions.split('\n'),value.view.finish_note].filter(Boolean).map(t=>element('li',t)));
    const marks=value.view.marks,links=value.view.link_marks||[],linking=(value.view.links||[]).some(l=>l.editable);
    const shadeName=marks.find(m=>m.shaded)?.name.toLowerCase(),dotName=marks.find((m,i)=>i>0&&!m.shaded)?.name.toLowerCase();
    $('#keys').replaceChildren(...keyList(linking
      ?[['Click','next mark'],['Right-click','previous mark'],['Drag','from an island toward another'],['Arrows / WASD','move'],['Shift+Arrows / WASD','next mark that way'],['H','hint'],['Ctrl+Z / Ctrl+Y','undo / redo']]
      :entry
      ?[[`${marks[1].symbol}–${marks.at(-1).symbol}`,'enter or erase'],['Shift+digit','note'],['N','notes mode'],['Del','erase'],['Arrows / WASD','move'],['Drag / Shift+click','select several'],['Esc','select one'],['H','hint'],['Ctrl+Z / Ctrl+Y','undo / redo']]
      :[['Click','chosen mark'],['Right-click','other mark'],...(marks.some(m=>m.value==='0')?[['0 / 1','enter']]:[['Q',shadeName],['E',dotName]]),['R / Del','clear'],['Drag','mark several'],['Arrows / WASD','move'],['H','hint'],['Ctrl+Z / Ctrl+Y','undo / redo']]));
    const legendButton=(text,label,click)=>{const button=element('button',text);button.type='button';button.setAttribute('aria-label',label);button.onclick=click;button.onmousedown=e=>e.preventDefault();return button;};
    $('#legend').className='legend'+(entry?' digits':linking?' bridges':' tools');
    const extra=[];$('#entry-tools').replaceChildren();
    if(linking)$('#legend').replaceChildren(element('p','Click between two islands','legend-note'),...[...links.slice(1),links[0]].map((m,i)=>{const label=element('span'),line=element('span',undefined,'swatch line lines-'+m.lines);line.setAttribute('aria-hidden','true');label.append(line,element('span',m.name),element('span',`${i+1} click${i?'s':''}`,'clicks'));return label;}));
    else if(entry){
      const notesButton=legendButton('Notes','Notes mode',()=>setNotes(!notesMode));notesButton.id='notes';
      const pad=element('div',undefined,'keypad');pad.style.setProperty('--pad-cols',String(Math.ceil((marks.length-1)/3)));pad.style.setProperty('--dock-cols',String(marks.length>10?Math.ceil((marks.length-1)/Math.ceil((marks.length-1)/9)):marks.length-1));pad.append(...marks.slice(1).map(m=>{const b=legendButton(m.symbol,`Enter ${m.name}`,()=>press(m.value));b.dataset.value=m.value;return b;}));
      const eraseButton=legendButton('Erase','Erase cell',()=>press(blank()));eraseButton.id='erase';notesButton.title='Write small digits (N)';eraseButton.title='Erase (Del)';
      const firstButton=element('label',undefined,'check'),firstBox=element('input');firstBox.type='checkbox';firstBox.id='digit-first';firstBox.checked=digitFirst;firstBox.onchange=()=>{digitFirst=firstBox.checked;pen=null;save('pencil-digit-first',digitFirst);draw();};firstButton.title='Choose a digit, then click the cells that get it';firstButton.append(firstBox,'Digit first');
      $('#entry-tools').replaceChildren(notesButton,eraseButton);extra.push(firstButton);
      // Fillomino's cells have no lines or runs that limit them, so its notes cannot be filled in.
      if(mode==='regions'||mode==='runs'){const fillButton=legendButton('Fill notes','Fill notes with the digits each empty cell can still have',()=>{commit(history.values,fillNotes(current.view,history.values,history.notes,mode));});fillButton.title='Note the digits each empty cell can still have';extra.push(fillButton);}
      $('#legend').replaceChildren(pad);
    }
    else{
      const group=element('div',undefined,'mark-tools');group.setAttribute('role','group');group.setAttribute('aria-label','Mark placed by a click');
      const ringed=value.view.cells.every(c=>c.label);
      group.append(...[...marks.slice(1),marks[0]].map(m=>{const b=legendButton('',m.name,()=>{tool=m.value;draw();});b.dataset.tool=m.value;b.append(swatch(m,ringed),document.createTextNode(m.name));const key=m.shaded?'Q':m===marks[0]?'R':m===marks.find((x,i)=>i>0&&!x.shaded)?'E':'';if(key)b.title=`${m.name} (${key})`;return b;}));
      $('#legend').replaceChildren(group);
    }
    $('#extra-tools').replaceChildren(...extra);
    setNotes(false);
    const first=value.view.cells.findIndex(c=>c.editable);select(ends.size?Math.min(...ends.keys()):first>=0?first:0);
    $('#tab-solver').href=`${id}/solver/?puzzle=${encodeURIComponent(value.id)}`;showPuzzle(value,push);
    showRating();
    draw(undefined,focus);startClock();tick();persist();status('');if(solvedTime!==null)restoreSolved();
    if(!rating){const puzzle=value.id;engine.call({operation:'rate',genre:id,puzzle}).then(r=>{if(current?.id===puzzle&&r?.level){rating=r.level;showRating();persist();}}).catch(()=>{/* Puzzles without one solution have no rating. */});}
    if(showMistakes)loadSolution();
  }
  const load=(puzzle,push)=>action('Loading…',async()=>accept(await engine.call({operation:'load',genre:id,puzzle}),{push}));
  /** A loaded puzzle can have another level than the menu shows. */
  function showRating(){showSetup();$('#rating').textContent=rating&&rating!==$('#difficulty').value?capitalize(rating):'';}
  async function newGame(){
    const previous=current&&solvedTime===null&&started()?current.id:null;setSetup(false);
    await action('Loading…',async()=>{
      const bytes=new Uint32Array(2);crypto.getRandomValues(bytes);const seed=(BigInt(bytes[0])<<32n)|BigInt(bytes[1]);
      // Some large puzzles run out of work from one seed and are quick from another.
      let made=null;for(let k=0n;!made;k++)try{made=await engine.call({operation:'generate',genre:id,params:$('#params').value,difficulty:$('#difficulty').value,seed:BigInt.asUintN(64,seed+k).toString()});}catch(e){if(k===4n||!/budget/i.test(e.message))throw e;}
      accept(made,{push:true});
      if(previous){status('Your last puzzle is saved. ');const back=element('button','Go back','link-button');back.type='button';back.onclick=()=>load(previous,true);$('#status').append(back);}
    });
  }
  $('#new-game').onclick=newGame;
  function setSetup(open){$('#toolbar').classList.toggle('open',open);$('#setup').setAttribute('aria-expanded',String(open));}
  $('#setup').onclick=()=>setSetup(!$('#toolbar').classList.contains('open'));
  // On phones the controls stay at the bottom of the screen, and the page leaves room for them.
  const dockSize=new ResizeObserver(([entry])=>document.documentElement.style.setProperty('--dock',`${Math.ceil(entry.target.offsetHeight)}px`));dockSize.observe($('.dock'));onLeave(()=>dockSize.disconnect());
  $('#size').onchange=()=>{const size=$('#size').value;$('#params').hidden=!!size;if(size)$('#params').value=size;else{$('#params').focus();$('#params').select();}availability();};
  $('#difficulty').onchange=availability;
  $('#params').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();newGame();}});
  $('#params').addEventListener('input',availability);
  $('#undo').onclick=undo;$('#redo').onclick=redo;
  $('#pause').onclick=()=>setPaused(!paused);$('#resume').onclick=()=>setPaused(false);
  $('#clear').onclick=()=>{const items=[...current.view.cells,...(current.view.links||[])];commit(items.map(c=>c.value),items.map(()=>''));status('Cleared. Undo restores it.');};
  // Check marks only rules the player's marks already break, and within a broken row, column or region only the cells that have a mark. The finished check decides whether the puzzle is solved.
  $('#check').onclick=()=>action('Checking…',async()=>{
    const result=await partialCheck();broken=explain(result.violations);draw();
    if(broken)status(brokenText(),'error');
    else if(result.solved||(await engine.call({operation:'check',genre:id,puzzle:current.id,marks:history.values,finished:true})).solved)solved();
    else if(showMistakes&&wrongMarks(history.values).size)status('No rule is broken yet, but the red marks differ from the solution.');
    else status('No broken rules so far. The puzzle is not solved yet.');
  });
  $('#ask').onclick=askHint;$('#hint-next').onclick=nextHint;$('#hint-close').onclick=closeHint;
  $('#mistakes').checked=showMistakes;
  $('#mistakes').onchange=()=>{showMistakes=$('#mistakes').checked;save('pencil-mistakes',showMistakes);draw();if(showMistakes)loadSolution();};
  $('#reveal').onclick=()=>action('Solving…',async()=>{
    const s=await ensureSolution();if(!s.values){status('This puzzle has no solution.','error');return;}
    seen=true;commit(history.values.map((v,i)=>editable(i)?solvedValue(i):v),history.notes.map(()=>''));revealed=true;
    status(s.unique?'Solution shown. Undo returns to your marks.':'One of several solutions shown. Undo returns to your marks.');
  });
  const loadBox=$('#load-box');$('#open-load').onclick=()=>loadBox.showModal();$('#load-cancel').onclick=()=>loadBox.close();
  $('#load').onclick=()=>{loadBox.close();load($('#load-input').value,true);};
  // The More menu closes after a choice, a click outside it and Escape.
  const more=$('#more');more.addEventListener('click',e=>{if(e.target.closest('button'))more.open=false;});
  listen(document,'pointerdown',e=>{if(!more.contains(e.target))more.open=false;});
  more.addEventListener('keydown',e=>{if(e.key==='Escape'&&more.open){e.stopPropagation();more.open=false;$('summary',more).focus();}});
  listen(window,'popstate',()=>{const puzzle=new URLSearchParams(location.search).get('puzzle');if(puzzle&&puzzle!==current?.id)load(puzzle,false);});
  $('#share').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);status('Link copied.');}catch{status('Copy the URL from the address bar.');}};
  // The rules open by themselves the first time a game is played. The clock waits while they are open.
  const help=$('#help'),rulesKey='pencil-rules:'+id,openHelp=()=>{pauseClock();help.showModal();};
  $('#show-help').onclick=openHelp;$('#help-close').onclick=()=>help.close();help.addEventListener('close',()=>startClock());
  // A press and release outside a dialog closes it. Its padding is part of the dialog.
  for(const box of [help,loadBox]){
    const outside=e=>{const r=box.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;};let pressed=false;
    box.addEventListener('pointerdown',e=>{pressed=outside(e);});box.addEventListener('click',e=>{if(e.target===box&&pressed&&outside(e))box.close();});
  }
  if(game.picture){const picture=element('div',undefined,'game-picture');picture.setAttribute('aria-hidden','true');picture.inert=true;picture.append(board(game.picture));$('#example').prepend(picture);$('#example').hidden=false;}
  const saved=readSaved(key);showSize(saved?.params||game.params);if(saved?.difficulty&&[...$('#difficulty').options].some(o=>o.value===saved.difficulty))$('#difficulty').value=saved.difficulty;availability();
  const supplied=new URLSearchParams(location.search).get('puzzle')||saved?.id;
  if(supplied)load(supplied,false);else newGame();
  sync();
  if(readSaved(rulesKey)===null){save(rulesKey,false);openHelp();}
}
function solver(game){
  heading(game,'solver');
  const id=game.metadata.id,sizes=game.sizes?.length?game.sizes:[game.params];
  const sizeOptions=sizes.map(s=>`<option value="${escape(s)}"${s===game.params?' data-standard':''}>${escape(s)}</option>`).join('')+(game.custom===false?'':'<option value="">Custom…</option>');
  main.insertAdjacentHTML('beforeend',`<section aria-label="Puzzle solver"><fieldset id="solver-controls" class="solver-layout">
<div id="editor-grid" class="board-area"></div>
<div class="solver-side">
<div class="toolbar"><div class="field"><label for="editor-size">Size</label><select id="editor-size">${sizeOptions}</select><input id="editor-shape" value="${escape(game.params)}" spellcheck="false" autocomplete="off" aria-label="Custom size" hidden></div><button id="example" type="button">Example</button></div>
<div class="actions"><button id="clear-clues" type="button">Clear</button><button id="solve" type="button">Solve</button></div>
<p id="status" class="status" role="status" aria-live="polite"></p>
<div class="result-head result-part"><h2 id="result-title"></h2><a id="play-link" href="${id}/player/">Play this puzzle</a></div>
<div id="solutions" class="result-boards result-part" aria-label="Solver result"></div>
<p id="result-id" class="puzzle-id result-part"></p>
<div class="side-more solver-more"><details><summary>Import ID or text</summary><label for="puzzle-input">ID, text, or JSON</label><textarea id="puzzle-input" maxlength="1000000" spellcheck="false" placeholder="${escape(game.example)}"></textarea><button id="import" type="button">Import</button></details></div>
</div></fieldset></section>`);
  let editor=null;let busy=false;let fields=[];
  const showResult=on=>{$('#solver-controls').classList.toggle('has-result',on);if(!on)$('#tab-player').href=`${id}/player/`;};
  function invalidate(){showResult(false);status('');}
  function label(place){if('row'in place)return `Row ${place.row+1} clue`;if('col'in place)return `Column ${place.col+1} clue`;if('clue'in place){const {side,index}=place.clue,line=side==='left'||side==='right'?'Row':'Column';return `${line} ${index+1} clue, ${side}`;}return `Row ${place.cell.row+1}, column ${place.cell.col+1}`;}
  // Arrow keys move to the nearest clue input that way; in text inputs, Left and Right first move through the text.
  function moveBetweenFields(e){
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key],input=e.target.closest?.('.clue-input');
    if(!dir||!input||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    if(input.type==='text'&&dir[0]!==0){const at=dir[0]<0?0:input.value.length;if(input.selectionStart!==at||input.selectionEnd!==at)return;}
    const box=input.getBoundingClientRect(),x=box.left+box.width/2,y=box.top+box.height/2;let best=null,score=Infinity;
    for(const other of fields){if(other===input)continue;const r=other.getBoundingClientRect(),dx=r.left+r.width/2-x,dy=r.top+r.height/2-y,along=dx*dir[0]+dy*dir[1],across=Math.abs(dx*dir[1]+dy*dir[0]);if(along<=1||across>along)continue;const s=along+across*3;if(s<score){score=s;best=other;}}
    e.preventDefault();if(best){best.focus();try{best.select();}catch{/* Not every input type supports select(). */}}
  }
  function drawEditor(value){
    editor=value;$('#editor-shape').value=value.shape;syncSize();
    const table=board(value.view);table.setAttribute('aria-label','Puzzle clues');table.addEventListener('keydown',moveBetweenFields);
    fields=value.fields.map((field,i)=>{
      const input=document.createElement('input');if(field.pattern){input.type='text';input.pattern=field.pattern;input.maxLength=5;input.spellcheck=false;input.autocomplete='off';}else{input.type='number';input.inputMode='numeric';input.min=String(field.min);input.max=String(field.max);input.step='1';}input.required=!field.optional;input.value=field.value;input.className='clue-input';input.setAttribute('aria-label',label(field.place));input.dataset.field=String(i);input.oninput=invalidate;
      let target;
      if('row'in field.place)target=table.querySelector(`[data-row="${field.place.row}"]`);
      else if('col'in field.place)target=table.querySelector(`[data-col="${field.place.col}"]`);
      else if('clue'in field.place)target=table.querySelector(`[data-clue="${field.place.clue.side}-${field.place.clue.index}"]`);
      else {const cell=table.querySelector(`[data-index="${field.place.cell.row*value.view.cols+field.place.cell.col}"]`);target=cell?.parentElement;}
      if(!target)throw new Error('This puzzle editor has an unsupported clue location.');target.replaceChildren(input);return input;
    });
    $('#editor-grid').replaceChildren(table);invalidate();
  }
  async function action(message,run){if(busy)return;busy=true;$('#solver-controls').disabled=true;$('#import').disabled=true;status(message);try{await run();}catch(e){status(errorMessage(e),'error');}finally{busy=false;$('#solver-controls').disabled=false;$('#import').disabled=false;}}
  // A puzzle has its own size, so the size in the text box is used only for an empty grid.
  async function open(puzzle){await action('Loading…',async()=>{drawEditor(await engine.call({operation:'editor',genre:id,shape:puzzle?game.params:$('#editor-shape').value,puzzle:puzzle||null}));status('');});}
  // The size menu opens an empty grid of the chosen size. Custom shows the text box, which Enter applies.
  customMenu($('#editor-size'));
  const syncSize=()=>{const shape=$('#editor-shape').value,preset=[...$('#editor-size').options].some(o=>o.value&&o.value===shape);$('#editor-size').value=preset?shape:'';$('#editor-shape').hidden=preset;};
  $('#editor-size').onchange=()=>{const size=$('#editor-size').value;$('#editor-shape').hidden=!!size;if(size){$('#editor-shape').value=size;open(null);}else{$('#editor-shape').focus();$('#editor-shape').select();}};
  $('#example').onclick=()=>open(game.example);
  $('#editor-shape').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();open(null);}});
  $('#clear-clues').onclick=()=>{for(const input of fields)input.value='';invalidate();fields[0]?.focus();};
  $('#import').onclick=()=>open($('#puzzle-input').value);
  $('#solve').onclick=async()=>{
    if(!editor||busy)return;
    for(const input of fields)if(!input.reportValidity())return;
    await action('Solving…',async()=>{
      showResult(false);
      const puzzle=await engine.call({operation:'compose',genre:id,shape:editor.shape,values:fields.map(input=>input.value)});
      const result=await engine.call({operation:'solve',genre:id,puzzle:puzzle.id});
      status({unique:'Unique solution.',multiple:'Multiple solutions. Two are shown.',none:'No solution. Check the clues.'}[result.status],result.status==='none'?'error':'success');
      if(result.views.length){$('#result-title').textContent=result.status==='unique'?'Solution':'Two solutions';$('#solutions').replaceChildren(...result.views.map((v,i)=>{const wrap=element('div',undefined,'result-board');if(result.views.length>1)wrap.append(element('p',`Answer ${i+1}`,'small'));wrap.append(board(v));return wrap;}));$('#result-id').textContent=result.puzzle.id;const play=`${id}/player/?puzzle=${encodeURIComponent(result.puzzle.id)}`;$('#play-link').href=play;$('#tab-player').href=play;showResult(true);}
    });
  };
  open(new URLSearchParams(location.search).get('puzzle'));
}

/** Replaces a select with a button and a list drawn by the page. The select stays in the document, hidden, and still holds the value and fires `change`. Disabled options are grayed out, show their title on hover and cannot be chosen. Returns a function that redraws the list after options change. */
function customMenu(select){
  const wrap=element('div',undefined,'menu'),button=element('button',undefined,'menu-button'),list=element('div',undefined,'menu-list');
  const name=document.querySelector(`label[for="${select.id}"]`)?.textContent||'',native=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value');
  button.type='button';button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');
  list.setAttribute('role','listbox');list.setAttribute('aria-label',name);list.hidden=true;
  for(const option of select.options){
    const item=element('div',option.textContent,'menu-item');item.setAttribute('role','option');item.dataset.value=option.value;item.tabIndex=-1;
    if(option.hasAttribute('data-standard'))item.append(element('span','standard','menu-tag'));
    list.append(item);
  }
  const items=[...list.children];
  const sync=()=>{const value=native.get.call(select),text=select.selectedOptions[0]?.textContent||'';button.textContent=text;button.setAttribute('aria-label',name?`${name}: ${text}`:text);items.forEach((item,i)=>{const option=select.options[i];item.setAttribute('aria-selected',String(item.dataset.value===value));item.setAttribute('aria-disabled',String(option.disabled));item.title=option.disabled?option.title:'';});};
  // The page sets the select's value in code, which fires no event, so the setter updates the button.
  Object.defineProperty(select,'value',{configurable:true,get(){return native.get.call(select);},set(value){native.set.call(select,value);sync();}});
  const open=on=>{list.hidden=!on;button.setAttribute('aria-expanded',String(on));if(on)(list.querySelector('[aria-selected="true"]')||items[0]).focus();};
  const choose=item=>{if(item.getAttribute('aria-disabled')==='true')return;select.value=item.dataset.value;open(false);button.focus();select.dispatchEvent(new Event('change',{bubbles:true}));};
  button.onclick=()=>open(list.hidden);
  list.onclick=e=>{const item=e.target.closest('.menu-item');if(item)choose(item);};
  wrap.addEventListener('keydown',e=>{
    e.stopPropagation();
    const at=items.indexOf(document.activeElement);
    if(list.hidden){if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();open(true);}return;}
    if(e.key==='Escape'){e.preventDefault();open(false);button.focus();}
    else if(e.key==='Enter'||e.key===' '){e.preventDefault();if(at>=0)choose(items[at]);}
    else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();items[Math.max(0,Math.min(items.length-1,at+(e.key==='ArrowDown'?1:-1)))].focus();}
    else if(e.key==='Home'||e.key==='End'){e.preventDefault();items.at(e.key==='Home'?0:-1).focus();}
  });
  wrap.addEventListener('focusout',e=>{if(!wrap.contains(e.relatedTarget))open(false);});
  select.hidden=true;wrap.append(button,list);select.after(wrap);sync();
  return sync;
}

try{
  const response=await fetch('catalogue.json');if(!response.ok)throw new Error('Could not load the list of games.');const catalogue=await response.json();
  const base=new URL(document.baseURI).pathname;let shown=null;const closeDrawer=drawer();
  /** Shows the page for the current address in place of the one on screen. */
  const show=()=>{
    for(const run of cleanups.splice(0))run();
    engine.drop();
    [...$('#trail').children].slice(1).forEach(node=>node.remove());
    closeDrawer();
    shown=location.pathname;
    const current=route(location.pathname.slice(base.length-1),catalogue);directory(catalogue,current);document.body.classList.toggle('home',current.page==='home');if(current.page==='home')home(catalogue);else if(current.page==='player')player(current.game);else if(current.page==='solver')solver(current.game);else{document.title='Page not found · pencil-puzzles';main.innerHTML='<h1>Page not found</h1><p>That game or page does not exist.</p><p><a href="./">Back to all games</a></p>';}
  };
  // Where each page was scrolled to, for going back to it.
  const scrolls=new Map();window.history.scrollRestoration='manual';
  // Links between pages of the app change the address and show the page without loading a new document.
  document.addEventListener('click',e=>{
    if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    const a=e.target.closest?.('a[href]');if(!a||a.target||a.hasAttribute('download'))return;
    const url=new URL(a.href),path=url.pathname.slice(base.length);
    if(url.origin!==location.origin||!url.pathname.startsWith(base)||path.startsWith('docs/')||/\.[a-z0-9]+$/i.test(path)||(url.pathname===location.pathname&&url.hash))return;
    e.preventDefault();if(url.href!==location.href){scrolls.set(shown,scrollY);history.pushState(null,'',url);show();scrollTo(0,0);}
  });
  addEventListener('popstate',()=>{if(location.pathname!==shown){scrolls.set(shown,scrollY);const top=scrolls.get(location.pathname)??0;show();scrollTo(0,top);}});
  show();
}catch(e){main.replaceChildren(element('h1','Could not load the list of games'),element('p',errorMessage(e)));}
