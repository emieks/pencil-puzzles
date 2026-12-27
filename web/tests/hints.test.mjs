import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import init,{request} from '../dist/wasm/pencil_puzzles_web.js';
import {HINTS,GOALS,hintPages} from '../src/hints.js';
await init({module_or_path:await readFile(new URL('../dist/wasm/pencil_puzzles_web_bg.wasm',import.meta.url))});
const call=data=>JSON.parse(request(JSON.stringify(data)));
const genres=call({operation:'list'}).value.map(g=>g.metadata.id);
const sizes={aquarium:'6x6',binairo:'6x6',chocona:'6x6',fillomino:'5x5',hashi:'7x7',hitori:'6x6',kakurasu:'5x5',kakuro:'6x6',nurikabe:'6x6',skyscrapers:'4x4',sudoku:'9x9'};
test('every technique on a genre page has a hint text',async()=>{
  for(const genre of genres){
    const page=await readFile(new URL(`../../docs/genres/${genre}.md`,import.meta.url),'utf8'),section=page.split('## Techniques')[1].split('\n## ')[0];
    const names=new Set([...section.matchAll(/^\| `([a-z_]+)` \|/gm)].map(m=>m[1]));
    if(genre==='sudoku')for(const m of section.split('Examples:')[0].matchAll(/`([a-z_]+)`/g))names.add(m[1]);
    assert.ok(names.size>=5,genre);assert.ok(GOALS[genre],genre);
    for(const name of names)assert.ok(HINTS[genre]?.[name],`${genre}: ${name}`);
  }
});
test('following the hints solves a puzzle of every genre',()=>{
  for(const genre of genres)for(const difficulty of ['easy','medium']){
    const {id:puzzle,view}=call({operation:'generate',genre,params:sizes[genre],difficulty,seed:'3'}).value;
    const answer=call({operation:'solve',genre,puzzle}).value.views[0],solution=[...answer.cells,...answer.links].map(c=>c.value),marks=[...view.cells,...view.links].map(c=>c.value);
    const index=place=>place.cell?place.cell.row*view.cols+place.cell.col:view.cells.length+view.links.findIndex(l=>JSON.stringify(l.place)===JSON.stringify(place));
    for(;;){
      const hint=call({operation:'hint',genre,puzzle,marks});assert.equal(hint.ok,true,`${genre} ${difficulty}: ${hint.error}`);
      if(!hint.value.length)break;
      assert.ok(hint.value.slice(0,-1).every(s=>!s.settles.length));
      for(const step of hint.value)assert.ok(HINTS[genre][step.technique],`${genre}: ${step.technique}`);
      const open=hint.value.at(-1).settles.map(l=>index(l.place)).filter(i=>marks[i]!==solution[i]);
      assert.ok(open.length,`${genre} ${difficulty}: the hint settles nothing new`);
      for(const i of open)marks[i]=solution[i];
    }
    assert.equal(call({operation:'check',genre,puzzle,marks,finished:true}).value.solved,true);
  }
});
test('hints do not continue from wrong marks',()=>{
  const {id:puzzle,view}=call({operation:'generate',genre:'sudoku',params:'4x4',difficulty:'easy',seed:'1'}).value;
  const solution=call({operation:'solve',genre:'sudoku',puzzle}).value.views[0].cells.map(c=>c.value),marks=view.cells.map(c=>c.value),i=marks.indexOf('.');
  marks[i]=solution[i]==='1'?'2':'1';
  assert.equal(call({operation:'hint',genre:'sudoku',puzzle,marks}).ok,false);
});
test('hint pages first say where to look, and join steps of one technique',()=>{
  const cell=col=>({cell:{row:0,col}}),step=(technique,cols,removed)=>({technique,places:cols.map(cell),removed:removed.map(col=>({place:cell(col),value:'5'})),settles:[]});
  const pages=hintPages('sudoku',[step('pointing',[0,1],[2]),step('pointing',[3],[4]),step('hidden_single',[5,6],[6])],{index:p=>p.cell.col,valueName:v=>v,places:[6],placeText:'The outlined cell is 2.',where:()=>'row 1',limit:9});
  assert.deepEqual(pages.map(p=>[...p.target]),[[],[2,4],[6]]);
  assert.equal(pages[0].text,'Look at row 1.');assert.equal(pages[1].result,'This rules out 5 in the outlined places.');
  assert.equal(pages[2].text,'{value} fits in only one cell of row 1.');
});
