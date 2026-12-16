import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { edit, sampleTimes, chapters, isFlat } from '../scripts/miseru.mjs';
import { selectEvents, highlights } from '../scripts/routes.mjs';
import { diffLines } from '../scripts/diff.mjs';
import { observations } from '../scripts/routes.mjs';
import { prepareProject, inProject } from '../scripts/dependencies.mjs';
import { fileAt, serve } from '../scripts/utsushi.mjs';

const script = name => fileURLToPath(new URL('../scripts/'+name+'.mjs',import.meta.url));
function run(name,...args) { execFileSync(process.execPath,[script(name), ...args], {stdio:'pipe'}); }
function setup(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dk-replay-test-'));
  t.after(()=>fs.promises.rm(dir,{recursive:true,force:true}));
  const [moto,logs,out]=['source','logs','out'].map(n=>path.join(dir,n));
  for (const f of [moto,logs,out]) fs.mkdirSync(f);
  const input = [];
  const write = (f,obj) => input.push(JSON.stringify({timestamp:new Date(10000+1000*input.length),sessionId:'s',
    type:'user',message:{content:[{type:'tool_result'}]},toolUseResult:{filePath:path.join(moto,f),...obj}}));
  const replay = (entry='index.html')=>{
    fs.writeFileSync(path.join(logs,'test.jsonl'),input.join('\n'));
    run('saigen','--moto',moto,'--entry',entry,'--kiroku',logs,'--out',out);
    run('uchi','--out',out);
    return JSON.parse(fs.readFileSync(path.join(out,'uchi.json')));
  };
  return {write,moto,out,replay};
}

test('existing file: one replacement in 100 lines, initial state and masking retained', t=>{
  const {write,moto,replay}=setup(t);
  const initial=Array.from({length:100},(_,i)=>i===5?'old@example.org':'<p>'+i+'</p>').join('\n');
  const final=initial.replace('<p>19</p>','<p>new</p>');
  fs.writeFileSync(path.join(moto,'index.html'),final);
  write('index.html',{originalFile:initial,oldString:'<p>19</p>',newString:'<p>new</p>'});
  const u=replay();
  assert.equal(fileAt(u,u.events[0],u.entry),initial);
  assert.equal(fileAt(u,u.events.at(-1),u.entry),final);
  assert.deepEqual(u.events.map(e=>[e.kind,e.n]),[['add',0],['del',1],['add',1]]);
  assert.ok(!u.LD.join('').includes('old@example.org'));
});

test('only changed files on disk until the final snapshot, no future CSS in earlier shots',t=>{
  const {write,replay,out}=setup(t);
  const body='<p>Hello</p>\n'.repeat(120);
  write('index.html',{type:'create',content:body});
  write('style.css',{type:'create',content:'p{color:red}'});
  write('style.css',{oldString:'red',newString:'blue'});
  const u=replay(), steps=JSON.parse(fs.readFileSync(path.join(out,'saigen.json'))).steps;
  assert.equal(steps.length,3);
  assert.deepEqual(fs.readdirSync(steps[1].dir),['style.css']);
  assert.equal(fileAt(u,u.events[0],'style.css'),null);
  assert.equal(fileAt(u,u.events.at(-1),'style.css'),'p{color:blue}');
  assert.equal(fileAt(u,u.events.at(-1),'index.html'),body);
});

test('timing rewards visible changes, including phone-only updates, within the budget',()=>{
  const ev=[0,1,2,3].map(rec=>({chars:90,rec}));
  const rows=[0,0.001,0.6,1].map((frac,i)=>({pc:{frac:i===2?0:frac,flat:i===3},sp:{frac:i===2?frac:0,flat:i===3}}));
  const {D}=edit(ev,rows,3,30);
  assert.ok(D[2]>D[1] && D[1]>D[3]);
  assert.ok(Math.abs(D.reduce((a,b)=>a+b)-3)<1e-6);
  assert.ok(isFlat({rgb:Buffer.alloc(300),w:10,h:10}));
});

test('40 prompts: include final action, warning and last frame within 32 unique samples',()=>{
  const events=Array.from({length:40},(_,k)=>({prompt:k,pc:{vis:true},warn:k===35}));
  const seg=events.map((_,k)=>({type:'add',t0:k,t1:k+1,k}));
  seg.push({type:'kansei',t0:40,t1:44},{type:'kazu',t0:44,t1:46});
  const times=sampleTimes({events,seg,fps:24,end:46});
  assert.equal(new Set(times).size,32);
  assert.ok(times.some(t=>t>=35&&t<36));
  assert.ok(times.includes(42));
  assert.equal(times.at(-1),46-1/24);
});

test('headings use approved labels or masked overrides, never the raw prompt',()=>{
  const e=[{cat:'形',prompt:1}], seg=[{k:0,type:'add',t0:0}];
  assert.equal(chapters(e,seg,{lang:'en'},String)[0].text,'Building the shapes');
  assert.equal(chapters(e,seg,{chapters:{0:'private'}},()=> '***')[0].text,'***');
  assert.throws(()=>chapters(e,seg,{chapters:{2:'outside'}},String));
});

const show = {mode:'miseru'};
test('10k lines: sparse whole-file update and compact intermediate replacements, out of order',t=>{
  const {write,replay,out}=setup(t);
  const lines=Array.from({length:10000},(_,i)=>'<b>'+i+'</b>');
  const a=lines.join('\n');
  lines[0]='first'; lines[9999]='last';
  const b=lines.join('\n');
  write('index.html',{type:'create',content:a});
  write('index.html',{type:'update',content:b});
  write('index.html',{oldString:'first',newString:'first++'});
  write('module.js',{type:'create',content:'const n=1;'});
  const u=replay(), at=r=>u.events.filter(e=>e.rec===r).at(-1);
  assert.deepEqual(u.events.filter(e=>e.rec===1).map(e=>[e.at,e.n]),[[0,1],[0,1],[9999,1],[9999,1]]);
  assert.ok(JSON.parse(fs.readFileSync(path.join(out,'saigen.json'))).steps[2].patch);
  for (const i of [3,1,2,0,1,3]) assert.equal(fileAt(u,at(i),u.entry),[a,b,b.replace('first','first++'),b.replace('first','first++')][i]);
  assert.equal(fileAt(u,at(0),'module.js'),null);
  assert.ok(at(1).lines.length<=37);
  assert.ok(at(1).offset>9900);
});

test('diff reconstructs shifted, repeated, empty and disjoint ranges',()=>{
  let seed=34;
  const next=n=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)%n;
  for (let i=0; i<150; i++) {
    const a=Array.from({length:i<5?3000:next(60)},()=>String(next(17)));
    const b=a.slice();
    for (let k=0;k<20;k++) b.splice(next(b.length+1),next(5),...Array.from({length:next(5)},()=>String(next(17))));
    let at=0;
    for (const [type,value] of diffLines(a,b)) {
      if (type==='=') at+=value;
      else if (type==='d') a.splice(at,value);
      else { a.splice(at,0,...value); at+=value.length; }
    }
    assert.deepEqual(a,b);
  }
});

test('linked pages follow CSS imports, JS modules and shared edits. Full replay keeps everything',t=>{
  const {write,replay}=setup(t);
  const add=(f,content)=>write(f,{type:'create',content});
  add('index.html','<a href="sub/night.html?p=1">Night</a><script src="common.js"></script>');
  add('unlinked.html','Unused');
  add('sub/night.html','<link href="style.css"><script src="/common.js"></script>');
  add('sub/style.css','@import "../colors.css";');
  add('colors.css','a{color:red}');
  add('notes.md','Private');
  add('common.js','import "./lib.js";');
  add('lib.js','export const x=1;');
  write('colors.css',{oldString:'red',newString:'blue'});
  const u=replay(), events=selectEvents(u,show);
  assert.deepEqual(events.map(e=>e.k),[0,2,3,4,6,7,8,9]);
  assert.ok(events.slice(1).every(e=>e.page==='sub/night.html'));
  assert.equal(events.at(-2).hold,true);
  assert.equal(fileAt(u,events.at(-1),'colors.css'),'a{color:blue}');
  assert.equal(selectEvents(u,{mode:'kiroku'}).length,10);
  assert.equal(selectEvents(u,{...show,scope:'all'}).length,10);
});

test('long JS arrays type progressively without executing partial expressions',t=>{
  const {write,replay}=setup(t);
  const content='<script>\nconst values=[\n'+('1,\n'.repeat(2000))+'];\n</script>';
  write('index.html',{type:'create',content});
  const u=replay();
  assert.ok(u.events.length>10);
  assert.ok(u.events.slice(0,-1).every(e=>e.hold));
  assert.ok(!u.events.at(-1).hold);
  assert.equal(fileAt(u,u.events.at(-1),u.entry),content);
});

test('fast repetitive edits retain first and last pairs, manual titles, warnings and mobile changes',()=>{
  const events=Array.from({length:901},(_,k)=>({k,file:'index.html',rec:Math.ceil(k/2),kind:k%2?'del':'add',at:0,n:1,lines:[0]}));
  const kept=selectEvents({events,entry:'index.html',L:['a']},{...show,maxte:10,chapters:{400:'Keep'}});
  assert.deepEqual(kept.slice(0,3).map(e=>e.k),[0,1,2]);
  assert.deepEqual(kept.slice(-2).map(e=>e.k),[899,900]);
  assert.ok(kept.length<=23 && kept.some(e=>e.k===399) && kept.some(e=>e.k===400));
  const rows=events.map(({k})=>({k,pc:{frac:0},sp:{frac:k===555?0.7:0},warn:k===222}));
  const keys=highlights(rows,{444:'Title'}).map(r=>r.k);
  assert.ok(keys.length<=35 && [0,222,444,555,900].every(k=>keys.includes(k)));
});

test('runtime reads include missing dynamic modules, chained root URLs and phone data only for their page',async t=>{
  const {write,replay,moto}=setup(t);
  function add(file,content) {write(file,{type:'create',content});}
  add('index.html','<a href="sub/night.html">Night</a>');
  add('sub/night.html','<script>import(parts.join(""))</script>');
  add('sub/load.js','fetch(dataPath)');
  add('data/phone.json','{"n":1}');
  add('notes.md','not related');
  const u=replay(), watch=observations(u);
  const server=await serve(u,moto,{onRequest:watch.request});
  t.after(()=>server.close());
  const before=selectEvents(u,show);
  assert.deepEqual(before.map(e=>e.k),[0,1]);
  watch.start(before[1]);
  const page=server.url(1,before[1].page);
  const missing=await fetch(new URL('load.js?v=2',page));
  assert.equal(missing.status,404);
  const after=selectEvents(u,show,watch.edges);
  assert.deepEqual(after.map(e=>e.k),[0,1,2]);
  const e=after.at(-1);
  assert.equal(e.page,'sub/night.html');
  watch.start(e);
  const ref=server.url(e.k,e.page);
  await fetch(new URL('/data/phone.json?x=3',ref),{headers:{referer:ref}});
  const final=selectEvents(u,show,watch.edges);
  assert.deepEqual(final.map(e=>e.k),[0,1,2,3]);
  assert.equal(final.at(-1).page,e.page);
  assert.equal(watch.revision,2);
  const mod=await fetch(new URL('/sub/load.js?v=2',ref),{headers:{referer:ref}});
  assert.equal(new URL(mod.url).pathname,'/2/sub/load.js');
  assert.equal(await mod.text(),'fetch(dataPath)');
  assert.equal(await (await fetch(server.url(3,'data/phone.json'))).text(),'{"n":1}');
});

test('dependency-only edits preserve the entry, hide future files and use distinct render keys',async t=>{
  const {write,replay,moto,out}=setup(t);
  fs.mkdirSync(path.join(moto,'lib'));
  fs.writeFileSync(path.join(moto,'lib/main.py'),'import bpy\nfrom options import N');
  fs.writeFileSync(path.join(moto,'lib/options.py'),'N=2');
  fs.writeFileSync(path.join(moto,'later.csv'),'2');
  fs.writeFileSync(path.join(moto,'static.csv'),'x');
  write('lib/options.py',{type:'create',content:'N=1'});
  write('lib/options.py',{oldString:'1',newString:'2'});
  write('later.csv',{type:'create',content:'2'});
  const u=replay('lib/main.py');
  assert.equal(u.kind,'blender');
  assert.equal(fileAt(u,u.events[0],u.entry),'import bpy\nfrom options import N');
  const dir=path.join(out,'kaku'), p=await prepareProject(u,dir);
  assert.deepEqual(fs.readdirSync(p.base),['static.csv']);
  assert.equal(p.jobs.size,3);
  assert.equal(p.ids[0],p.ids[1]);
  assert.notEqual(p.ids[0],p.ids[2]);
  assert.notEqual(p.ids[2],p.ids[3]);
  const manifest=JSON.parse(fs.readFileSync(path.join(dir,'deps.json')));
  const versions=new Map(manifest.history);
  assert.deepEqual(versions.get('later.csv').map(([k])=>k),[3]);
  assert.deepEqual(versions.get('lib/options.py').map(([,hash])=>fs.readFileSync(path.join(dir,'data',hash),'utf8')),['N=1','N=2']);
  await inProject(dir,{},async a=>{
    fs.writeFileSync(path.join(a.cwd,'static.csv'),'changed');
    await inProject(dir,{},async b=>{
      assert.notEqual(a.cwd,b.cwd);
      assert.equal(fs.readFileSync(path.join(b.cwd,'static.csv'),'utf8'),'x');
    });
  });
  fs.writeFileSync(path.join(moto,'static.csv'),'y');
  assert.notEqual(p.ids[0],(await prepareProject(u,dir)).ids[0]);
  assert.equal(fs.readFileSync(path.join(moto,'lib/options.py'),'utf8'),'N=2');
});

test('nested Python entry image resolves in its own folder',async t=>{
  const {moto}=setup(t);
  const image=path.join(moto,'a.png');
  fs.writeFileSync(image,'test');
  const u={kind:'python',entry:'lib/main.py',events:[{k:0,file:'lib/main.py',lines:[]}],L:[]};
  const server=await serve(u,moto,{kaku:{0:image}});
  t.after(()=>server.close());
  const res=await fetch(new URL('__dk.png',server.url(0)));
  assert.equal(await res.text(),'test');
});
