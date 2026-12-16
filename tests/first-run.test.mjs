import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

const cli=fileURLToPath(new URL('../scripts/tsukuru.mjs', import.meta.url));
function demo(t,entry='index.html',content='<h1>Demo</h1>') {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dk 初回 '));
  t.after(()=>fs.promises.rm(dir,{recursive:true,force:true}));
  const [src,out,logs]=['my app','out','logs'].map(x=>path.join(dir,x));
  fs.mkdirSync(src);
  const filePath=path.join(src,entry);
  fs.writeFileSync(filePath,content);
  function writeLog() {
    fs.mkdirSync(logs);
    const row={type:'user',sessionId:'demo',timestamp:new Date(0),
      toolUseResult:{type:'create',filePath,content}};
    fs.writeFileSync(path.join(logs,'demo.jsonl'),JSON.stringify(row));
  }
  function run(...args) {
    const result=spawnSync(process.execPath,[cli,'--moto',src,'--entry',entry,'--out',out,'--kiroku',logs,...args],
      {cwd:dir,encoding:'utf8',env:{...process.env,PATH:'',HOME:dir,USERPROFILE:dir}});
    return {code:result.status,text:result.stdout+result.stderr};
  }
  return {run,out,src,writeLog};
}

test('初回診断は足りない物をまとめて示し、作品も作業フォルダも変更しない',t=>{
  const {run,out,src}=demo(t);
  const {code,text}=run('--doctor');
  assert.equal(code,1);
  assert.match(text,/FFmpeg/);
  assert.match(text,/Write \/ Edit/);
  assert.equal(fs.existsSync(out),false);
  assert.deepEqual(fs.readdirSync(src),['index.html']);
});

test('記録がなければ履歴の要件を伝えて止まり、完成品から工程を作らない',t=>{
  const {run,out}=demo(t);
  const {code,text}=run('--shitami');
  assert.equal(code,1);
  assert.match(text,/Write \/ Edit.*--kiroku/);
  assert.doesNotMatch(text,/ENOENT/);
  assert.equal(fs.existsSync(path.join(out,'saigen.json')),false);
});

test('日本語と空白を含む長い保存先で下見を繰り返せる',t=>{
  const {src,out,writeLog}=demo(t);
  writeLog();
  const home=path.join(path.dirname(out),'新規 home','制作履歴と書き出しの確認用');
  const project=path.join(home,'変更テスト Web');
  fs.mkdirSync(home,{recursive:true});
  fs.mkdirSync(project);
  fs.copyFileSync(path.join(src,'index.html'),path.join(project,'index.html'));
  const logs=path.join(home,'.claude','projects','test');
  fs.mkdirSync(logs,{recursive:true});
  const record=JSON.parse(fs.readFileSync(path.join(path.dirname(out),'logs','demo.jsonl'),'utf8'));
  record.toolUseResult.filePath=path.join(project,'index.html');
  fs.writeFileSync(path.join(logs,'a.jsonl'),JSON.stringify(record));
  for (let i=0;i<2;i++) {
    const r=spawnSync(process.execPath,[cli,'--moto',project,'--shitami'],
      {cwd:project,encoding:'utf8',env:{...process.env,HOME:home,USERPROFILE:home}});
    assert.equal(r.status,0,r.stderr);
    assert.ok(fs.existsSync(path.join(home,'dekiagari','変更テスト Web','uchi.json')));
  }
});

test('Blenderなしでも下見でき、旧版の危険な行を伏せて報告する',t=>{
  const {run,out,writeLog,src}=demo(t,'scene.py','import bpy\nimport subprocess\nsubprocess.run(["dummy", "test@example.org"])');
  writeLog();
  fs.writeFileSync(path.join(src,'scene.py'),'import bpy');
  const {code,text}=run('--shitami','--mode','pv','--format','both','--zentai','30');
  assert.equal(code,0,text);
  assert.match(text,/subprocess.run/);
  assert.match(text,/伏せた所 [1-9]/);
  assert.doesNotMatch(text,/test@example.org/);
  assert.equal(fs.readFileSync(path.join(out,'.dekiagari-pending'),'utf8'),'kaku');
  assert.match(run('--kara','henshu','--mode','pv').text,/--kara kaku/);
});

test('下見や見本だけの依頼が書き出しに進まない',t=>{
  const {run,out}=demo(t);
  for(const args of [['--shitami','--kara','toru'],['--shitami','--kara','henshu'],['--preview','--plan'],['--preview','--shitami'],['--format'],['--kiroku','--preview']]){
    const r=run(...args);
    assert.equal(r.code,1,r.text);
    assert.doesNotMatch(r.text,/FFmpeg/);
    assert.equal(fs.existsSync(out),false);
  }
});

test('別作品や既存ファイルとの衝突では縦横どちらの出力も始めない',t=>{
  const {run,out,src}=demo(t);
  fs.mkdirSync(out);
  const file=path.join(out,'dekiagari-pv-portrait.mp4');
  fs.writeFileSync(file,'keep');
  const args=['--mode','pv','--format','both'];
  assert.match(run(...args).text,/作業フォルダ/);
  fs.writeFileSync(path.join(out,'.dekiagari-work.json'),JSON.stringify({moto:fs.realpathSync.native(src),mp4:[]}));
  assert.match(run(...args).text,/--uwagaki/);
  assert.equal(fs.readFileSync(file,'utf8'),'keep');
  assert.equal(fs.existsSync(path.join(out,'dekiagari-pv.mp4')),false);
});

test('初期設定は通常の横動画。PVの指定と診断を日英で案内する',()=>{
  const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
  const settings=JSON.parse(read('settei.json').replace(/^\s*\/\/.*$/gm,''));
  assert.deepEqual([settings.mode,settings.format,settings.capture,settings.fps],['kiroku','landscape','auto',30]);
  for (const name of ['README.md','README.en.md','SKILL.md','settei.json']) {
    const text=read(name);
    for(const term of ['--doctor','--preview','--mode pv --format both --zentai 30']) assert.ok(text.includes(term),name+' '+term);
  }
});
