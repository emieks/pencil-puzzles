import {test} from 'node:test';
import assert from 'node:assert/strict';
import {route,pageMeta,History,toggleNote,removeNote,formatTime,combinations,remember,fillNotes,unfinished} from '../src/model.js';
test('every registered genre has independent player and solver routes',()=>{const games=[{metadata:{id:'kakurasu'}},{metadata:{id:'future-game'}}];for(const game of games)for(const page of ['player','solver'])assert.equal(route(`/${game.metadata.id}/${page}/`,games).game,game);assert.equal(route('/',games).page,'home');assert.equal(route('/kakurasu/generator/',games).page,'missing');assert.equal(route('/missing/player/',games).page,'missing');});
test('undo, redo and clear preserve recoverable progress',()=>{const h=new History(['.','.']);h.set(['#','.']);h.set(['#','-']);h.undo();assert.deepEqual(h.values,['#','.']);h.redo();assert.deepEqual(h.values,['#','-']);h.set(['.','.']);h.undo();assert.deepEqual(h.values,['#','-']);h.undo();h.set(['-','.']);assert.equal(h.future.length,0);});
test('notes share undo history with marks and keep mark order',()=>{const marks=[{value:'.'},{value:'1'},{value:'2'},{value:'3'}];assert.equal(toggleNote('',"3",marks),'3');assert.equal(toggleNote('3','1',marks),'1,3');assert.equal(toggleNote('1,3','3',marks),'1');const h=new History(['.','.']);h.set(['.','.'],['1,3','']);h.set(['2','.']);assert.deepEqual(h.notes,['1,3','']);h.undo();h.undo();assert.deepEqual(h.notes,['','']);assert.equal(h.set(['.','.'],['','']),false);});
test('elapsed time is formatted compactly',()=>{assert.equal(formatTime(0),'0:00');assert.equal(formatTime(65_400),'1:05');assert.equal(formatTime(3_725_000),'1:02:05');});
test('Kakuro combinations respect the sum, length and placed digits',()=>{assert.deepEqual(combinations(3,2,9),[[1,2]]);assert.deepEqual(combinations(10,2,9).map(s=>s.join('')),['19','28','37','46']);assert.deepEqual(combinations(10,2,9,[3]),[[3,7]]);assert.deepEqual(combinations(10,2,9,[5]),[]);assert.equal(combinations(45,9,9).length,1);});
test('undo history is saved and restored, and invalid steps are dropped',()=>{const h=new History(['.','.']);h.set(['1','.']);h.set(['1','2']);h.undo();const steps=JSON.parse(JSON.stringify(h.steps()));const r=new History(['1','.']).restore(steps,([v])=>v.length===2);r.redo();assert.deepEqual(r.values,['1','2']);r.undo();r.undo();assert.deepEqual(r.values,['.','.']);const bad=new History(['.','.']).restore({past:[[['x'],['']]],future:[]},([v])=>v.length===2);assert.equal(bad.past.length,0);assert.equal(new History(['.']).steps(1).past.length,0);});
test('notes lose a placed digit and recent saves drop the oldest puzzle',()=>{assert.equal(removeNote('1,3,5','3'),'1,5');assert.equal(removeNote('',"3"),'');const a=remember(['b','c'],'a',2);assert.deepEqual(a.list,['a','b']);assert.deepEqual(a.dropped,['c']);assert.deepEqual(remember(['a','b'],'b',2).list,['b','a']);assert.deepEqual(remember(null,'a',2).list,['a']);});
test('every page has its own title and description',()=>{const game={metadata:{id:'sudoku',name:'Sudoku',summary:'Fill the grid.'}};const pages=[pageMeta(),pageMeta(game,'player'),pageMeta(game,'solver')];assert.equal(new Set(pages.map(p=>p.title)).size,3);assert.equal(new Set(pages.map(p=>p.description)).size,3);assert.equal(pages[1].title,'Sudoku: play online · pencil-puzzles');assert.equal(pages[1].description,'Play sudoku online from easy to expert. Fill the grid.');assert.equal(pages[2].title,'Sudoku solver · pencil-puzzles');});
test('filled notes keep what lines, regions and runs allow, and the notes a cell has',()=>{
  const marks=['.','1','2','3','4'].map(value=>({value})),cells=Array.from({length:16},(_,i)=>({editable:i!==0,region:Math.floor(i/8)*2+Math.floor(i%4/2)}));
  const view={rows:4,cols:4,marks,cells},values=['1',...Array(15).fill('.')],empty=Array(16).fill('');
  const notes=fillNotes(view,values,empty,'regions');
  assert.equal(notes[0],'');assert.equal(notes[1],'2,3,4');assert.equal(notes[5],'2,3,4');assert.equal(notes[10],'1,2,3,4');
  const had=[...empty];had[1]='1,2';had[10]='4';
  const kept=fillNotes(view,values,had,'regions');assert.equal(kept[1],'2');assert.equal(kept[10],'4');
  const digits=['.',...'123456789'].map(value=>({value})),block=(upper,lower)=>({block:{upper,lower}}),open=()=>({editable:true});
  const kakuro={rows:2,cols:3,marks:digits,cells:[block('',''),block('','1'),block('','2'),block('3',''),open(),open()]};
  assert.deepEqual(fillNotes(kakuro,Array(6).fill('.'),Array(6).fill(''),'runs').slice(4),['1','2']);
});
test('unfinished puzzles are listed latest first, without solved and untouched ones',()=>{
  const saves=[['a',{solved:null,progress:'1 / 9 cells',at:1}],['b',{solved:5,progress:'9 / 9 cells',at:4}],['c',{solved:null,progress:null,at:3}],['d',{solved:null,progress:'2 drawn',at:2}],['e',null]].map(([id,save])=>({id,save}));
  assert.deepEqual(unfinished(saves,5).map(s=>s.id),['d','a']);assert.deepEqual(unfinished(saves,1).map(s=>s.id),['d']);
});
