import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import init,{request} from '../dist/wasm/pencil_puzzles_web.js';
import {brokenRules,finishedClues,remaining,choconaStep} from '../src/rules.js';
import {fillNotes,clueHeights} from '../src/model.js';
await init({module_or_path:await readFile(new URL('../dist/wasm/pencil_puzzles_web_bg.wasm',import.meta.url))});
const call=data=>{const r=JSON.parse(request(JSON.stringify(data)));if(!r.ok)throw new Error(r.error);return r.value;};
const genres=call({operation:'list'}).map(g=>g.metadata.id);
const sizes={aquarium:'6x6',binairo:'6x6',chocona:'6x6',fillomino:'5x5',hashi:'7x7',hitori:'6x6',kakurasu:'5x5',kakuro:'6x6',nurikabe:'6x6',skyscrapers:'5x5',sudoku:'9x9'};
const make=(genre,seed)=>{const {id,view}=call({operation:'generate',genre,params:sizes[genre],difficulty:'easy',seed});const s=call({operation:'solve',genre,puzzle:id}).views[0];return {id,view,start:[...view.cells,...view.links].map(c=>c.value),solution:[...s.cells,...s.links].map(c=>c.value)};};
const check=(genre,p,marks)=>brokenRules(genre,p.view,marks,call({operation:'check',genre,puzzle:p.id,marks,finished:false}).violations);
/** Repeatable random numbers below `n`. */
const random=seed=>{let s=seed;return n=>{s=(s*1103515245+12345)%2147483648;return Math.floor(s/65536)%n;};};
test('every broken rule gets a sentence and marks something',()=>{
  for(const genre of genres){
    const texts=new Set();
    for(let seed=0;seed<4;seed++){
      const p=make(genre,String(seed)),n=p.view.cells.length,pick=random(seed+1);
      for(let round=0;round<40;round++){
        const marks=p.start.map((v,i)=>{const item=i<n?p.view.cells[i]:p.view.links[i-n],options=i<n?p.view.marks:p.view.link_marks;return item.editable&&pick(3)?options[pick(options.length)].value:v;});
        for(const b of check(genre,p,marks)){
          texts.add(b.text.replace(/\d+/g,'#'));
          assert.ok(b.text.endsWith('.')&&!/undefined|NaN|Infinity|The marked cells/.test(b.text),`${genre}: ${b.text}`);
          const cells=b.cells.filter(i=>!p.view.cells[i].editable||marks[i]!==p.view.marks[0].value);
          assert.ok(cells.length||b.links.length||b.clue||b.block!==undefined,`${genre} marks nothing: ${b.text}`);
        }
      }
    }
    assert.ok(texts.size>=2||genre==='chocona',`${genre}: ${[...texts]}`);
  }
});
test('Check marks the cells of the broken rule only',()=>{
  const p=make('sudoku','3'),marks=[...p.start],i=marks.findIndex((v,k)=>v==='.'&&p.start.slice(k-k%9,k-k%9+9).some(x=>x!=='.')),row=i-i%9,twin=[...Array(9).keys()].map(c=>row+c).find(k=>marks[k]!=='.');
  marks[i]=marks[twin];
  const found=check('sudoku',p,marks).find(b=>b.text.startsWith('Row'));
  assert.deepEqual([...found.cells].sort((a,b)=>a-b),[i,twin].sort((a,b)=>a-b));
});
test('a solution has every clue finished and nothing left',()=>{
  for(const genre of ['aquarium','chocona','kakurasu','kakuro','nurikabe']){
    const p=make(genre,'2'),done=finishedClues(genre,p.view,p.solution),before=finishedClues(genre,p.view,p.start);
    if(genre==='aquarium'||genre==='kakurasu'){assert.equal(done.rows.size,p.view.rows);assert.equal(done.cols.size,p.view.cols);}
    if(genre==='chocona')assert.equal(done.cells.size,p.view.cells.filter(c=>c.label).length);
    if(genre==='nurikabe'){assert.equal(done.cells.size,p.view.cells.filter(c=>!c.editable).length);assert.equal(before.cells.size,p.view.cells.filter(c=>c.value==='1').length);}
    if(genre==='kakuro'){assert.equal(done.parts.size,p.view.cells.flatMap(c=>c.block?[c.block.upper,c.block.lower].filter(Boolean):[]).length);assert.equal(before.parts.size,0);}
    if(genre==='kakurasu')assert.ok(remaining(genre,p.view,p.solution,0).every(t=>t.endsWith('reached')));
  }
  const p=make('fillomino','2');p.view.cells.forEach((_,i)=>{const [,have,want]=/: (\d+) of (\d+)/.exec(remaining('fillomino',p.view,p.solution,i)[0]);assert.equal(have,want);});
});
test('one step of Chocona bookkeeping settles cells as the solution has them',()=>{
  let steps=0;
  for(let seed=0;seed<6;seed++){
    const p=make('chocona',String(seed)),marks=[...p.start];
    for(;;){
      const places=marks.flatMap((v,i)=>v==='.'?[i]:[]),step=choconaStep(p.view,marks,places);
      if(!step){if(!places.length)break;marks[places[0]]=p.solution[places[0]]==='#'?'#':'-';continue;}
      const values=new Set(step.places.map(i=>p.solution[i]==='#'?'#':'-'));assert.equal(values.size,1);steps++;
      for(const i of step.places)marks[i]=[...values][0];
    }
  }
  assert.ok(steps>20);
});
test('a Nurikabe board without sea says so and marks the islands',()=>{
  const {id,view}=call({operation:'load',genre:'nurikabe',puzzle:'nurikabe:1x2:2,.'});
  const broken=check('nurikabe',{id,view},[view.cells[0].value,'-']);
  assert.deepEqual(broken.filter(b=>/sea/.test(b.text)).map(b=>[b.text,b.cells]),[['The board has no sea.',[0,1]]]);
});
test('Skyscrapers notes keep the solution and use the clues',()=>{
  assert.deepEqual(clueHeights(Array(4).fill([1,2,3,4]),4,0).map(s=>[...s]),[[1],[2],[3],[4]]);
  assert.deepEqual([...clueHeights(Array(4).fill([1,2,3,4]),1,0)[0]],[4]);
  for(let seed=0;seed<6;seed++){
    const p=make('skyscrapers',String(seed)),empty=p.start.map(()=>''),bare={...p.view,top_left_clues:false};
    const count=notes=>notes.join('').replace(/,/g,'').length,notes=fillNotes(p.view,p.start,empty,'regions');
    p.solution.forEach((v,i)=>{if(p.start[i]==='.')assert.ok(notes[i].split(',').includes(v));});
    assert.ok(count(notes)<count(fillNotes(bare,p.start,empty,'regions')));
  }
});
