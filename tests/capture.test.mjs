import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { frameFile, rangeOf, inspectSequence, inspectImages } from '../scripts/capture.mjs';
import { classifyWeb, pressOnce, ready } from '../scripts/web_capture.mjs';
import { buildPv } from '../scripts/pv.mjs';

test('Blenderの開始番号、両端を含む長さ、fps_baseを保持する',()=>{
  assert.equal(frameFile(-3),'f-003.jpg');
  assert.equal(frameFile(0),'f0000.jpg');
  assert.equal(frameFile(12345),'f12345.jpg');
  const rate=30,base=1.001,fps=rate/base;
  const r=rangeOf({f0:12,f1:311,fps,rate,base});
  assert.equal(r.count,300);
  assert.ok(Math.abs(r.seconds-10.01)<1e-6);
  for(const values of [{fps:0},{f0:311},{fps:30},{base:0}])
    assert.throws(()=>rangeOf({f0:12,f1:311,fps,rate,base,...values}),/実効fps/);
});

test('完成連番の欠落、入れ替え、ゼロバイト、画像破損を検出する',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dk-capture-'));
  t.after(()=>fs.promises.rm(dir,{recursive:true,force:true}));
  const frames=[7,8,9].map(n=>path.join(dir,frameFile(n)));
  const meta={f0:7,f1:9,fps:24,frames};
  for(const f of frames) fs.writeFileSync(f,'broken');
  assert.doesNotThrow(()=>inspectSequence(meta));
  assert.throws(()=>inspectSequence({...meta,frames:frames.toReversed()}),/7 コマ/);
  assert.throws(()=>inspectSequence({...meta,frames:frames.slice(1)}),/枚数/);
  assert.throws(()=>inspectImages(frames,'再試行'),/破損|ffmpeg/);
  fs.writeFileSync(frames[1],'');
  assert.throws(()=>inspectSequence(meta),/8 コマ/);
  fs.unlinkSync(frames[1]);
  assert.throws(()=>inspectSequence(meta),/8 コマ/);
});

const track=transitions=>({stats:{transitions},frames:[{t:0,jpg:'first'},{t:1,jpg:'last'}]});
test('動きと単発の読み込みを分け、静止は最後の画像にする',()=>{
  const result=classifyWeb({pc:track(1)},{seconds:5});
  assert.equal(result.capture.type,'still');
  assert.deepEqual(result.views.pc,[{t:0,jpg:'last'}]);
  assert.equal(classifyWeb({pc:track(0),sp:track(5)},{seconds:4}).capture.type,'autoplay');
  assert.equal(classifyWeb({pc:track(3)},{seconds:4,button:'#start'}).capture.type,'button');
  assert.throws(()=>classifyWeb({pc:track(1)},{seconds:4,expect:true}),/連続/);
  assert.throws(()=>classifyWeb({pc:track(0)},{button:'#start'}),/連続/);
});

test('ボタンは単一IDだけを受け付け、拒否されたら再操作しない',async()=>{
  let calls=0;
  const c={eval:async()=>{calls++;return false;}};
  for (const selector of ['button','#a,#b','#a button','.play','a','#a;()'])
    await assert.rejects(pressOnce(c,selector),/ID/);
  assert.equal(calls,0);
  await assert.rejects(pressOnce(c,'#play'),/操作できません/);
  assert.equal(calls,1);
});

test('読み込みを待ち、壊れた完成画面では止める',async()=>{
  const states=['waiting','ready','broken'];
  const c={eval:async()=>states.shift()};
  await ready(c,'http://127.0.0.1/','');
  await assert.rejects(ready(c,'http://127.0.0.1/',''),/失敗/);
});

test('秒数指定したBlender静止作品を動画と誤認せず、撮影必須では停止',()=>{
  const jpg=fileURLToPath(import.meta.url);
  const args={events:Array.from({length:8},(_,k)=>({k,kind:'add',lines:[],at:0,n:0,chars:12,rec:k})),
    rows:Array.from({length:8},(_,k)=>({k,pc:{frac:.01}})),fps:24,kind:'blender',headings:{},lines:[],
    settings:{zentai:10},source:{capture:{type:'still'},kansei:4,bursts:[{final:true,pc:[{t:0,jpg},{t:4,jpg}]}]}};
  const p=buildPv(args);
  assert.equal(p.info.play,48);
  assert.equal(p.info.intro,0);
  assert.equal(p.info.hold,0);
  assert.equal(p.end,10);
  args.settings.capture='motion';
  assert.throws(()=>buildPv(args),/確認済み/);
  delete args.source.capture;
  assert.throws(()=>buildPv(args),/確認済み/);
});
