import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { timing, motionStart, buildPv, sectionNames } from '../scripts/pv.mjs';
import { chapters } from '../scripts/miseru.mjs';
import { scopeOf } from '../scripts/routes.mjs';

test('24fps版は完成連番を優先し、冒頭と余韻を除けば12秒に収まる',()=>{
  assert.deepEqual(timing(24,30,9,0.50,72),{total:720,intro:48,build:408,play:216,hold:48,offset:6});
  const short = timing(24,12,9,0.50,72);
  assert.equal(short.intro+short.hold,0);
  assert.equal(short.play,216);
  assert.throws(()=>timing(24,10,9,0.50,72),/最低 12秒/);
  assert.equal(timing(30,30,9,null,90).intro,0);
  assert.equal(timing(30,30,9,4.7,90).intro,0);
});

test('先頭の点滅を無視し、小さな連続変化だけを採用する',()=>{
  const times = Array.from({length:32},(_,i)=>i/24);
  const frames = Buffer.alloc(32*1000);
  frames[1000] = 250;
  assert.equal(motionStart(frames,times,1000),null);
  for(let i=12;i<32;i++) frames[i*1000+i] = 180;
  assert.equal(motionStart(frames,times,1000),0.5);
});

test('伏せた行の範囲と節名のみを使い、依頼文や説明文を見出しにしない',()=>{
  const events = [{k:0,kind:'add',at:120,offset:120,lines:[0,1,2],n:3,prompt:'無関係な命令'}];
  const lines = ['# ── 風車：置く位置を確認する ──','# 風車の羽根','# ── 秘密：風車 ──'];
  assert.deepEqual(sectionNames(events,lines,'blender','ja'),{0:'風車を置く'});
  assert.deepEqual(sectionNames(events,lines,'blender','en'),{});
  assert.deepEqual(sectionNames(events,lines,'web','ja'),{});
});

function fixture(n,fps=24) {
  // 静止画2点はファイルの存在のみを確認し、画像デコードを省く。
  const jpg = fileURLToPath(import.meta.url);
  const events = Array.from({length:n},(_,k)=>({k,kind:'add',lines:[],at:0,n:0,chars:32,rec:k}));
  const rows = events.map(({k})=>({k,pc:{frac:0.01}}));
  const source = {bursts:[{final:true,pc:[{jpg,t:0},{jpg,t:2}]}]};
  return {events,rows,source,fps,lines:[],kind:'svg',headings:{},settings:{zentai:30}};
}
test('静止画は予告なしで始める。全区間が連続し同じ入力の結果は同じ',()=>{
  for (const fps of [24,30]) {
    const args = fixture(153,fps);
    const p = buildPv(args);
    assert.deepEqual(p,buildPv(args));
    assert.equal(p.seg[0].type,'add');
    assert.equal(p.end*fps,30*fps);
    let pos=0;
    for(const s of p.seg){
      assert.equal(s.t0,pos);
      assert.ok(s.t1>s.t0);
      assert.ok(Math.abs(s.t1*fps-Math.round(s.t1*fps))<1e-8);
      pos=s.t1;
    }
    assert.equal(pos,p.end);
  }
});
test('1万手でも前後の工程と手動見出し・警告を残し、末尾の章に時間を配る',()=>{
  const args=fixture(10000);
  args.rows[7000].warn = '確認';
  args.headings = {0:'開始',6000:'仕上げ'};
  const p=buildPv(args), ks=p.seg.filter(s=>s.type==='add').map(s=>s.k);
  assert.equal(ks[0],0);
  assert.equal(ks.at(-1),9999);
  assert.ok(ks.includes(7000));
  assert.ok(ks.every((k,i)=>!i || k>ks[i-1]));
  const titles=chapters(args.events,p.seg,{chapters:args.headings},s=>s);
  assert.deepEqual(titles.map(c=>c.text),['開始','仕上げ']);
  assert.ok(titles[1].t>8 && p.mainEnd-titles[1].t>5);
});

test('途中の画像や時刻を失った連番を成功扱いにしない',()=>{
  const args=fixture(12);
  args.kind='blender';
  args.source.kansei=2;
  assert.throws(()=>buildPv(args),/抜け/);
  args.source.bursts[0].pc[1].jpg+='-missing';
  assert.throws(()=>buildPv(args),/欠落/);
});
test('Webの対象範囲は明示した場合だけ広げ、従来の記録モードは維持',()=>{
  assert.equal(scopeOf({kind:'web'},{mode:'pv'}),'linked');
  assert.equal(scopeOf({kind:'web'},{mode:'pv',scope:'all'}),'all');
  assert.equal(scopeOf({kind:'web'},{mode:'kiroku'}),'all');
});
