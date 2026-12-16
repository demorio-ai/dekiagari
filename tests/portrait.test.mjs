import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {outputs,sizes,locate,follow,focusPath} from '../scripts/portrait.mjs';

test('縦横の向きと既定名を分け、これまでの名前を維持する',()=>{
  const files=(pv,format,file)=>outputs('out',pv,format,file).map(o=>path.basename(o.file));
  assert.deepEqual(files(false),['dekiagari.mp4']);
  assert.deepEqual(files(true),['dekiagari-pv.mp4']);
  assert.deepEqual(files(true,'portrait'),['dekiagari-pv-portrait.mp4']);
  assert.deepEqual(files(true,'both'),['dekiagari-pv.mp4','dekiagari-pv-portrait.mp4']);
  assert.deepEqual(files(true,'both','作品.mp4'),['作品.mp4','作品-portrait.mp4']);
  assert.deepEqual(files(true,'portrait','自作.mp4'),['自作.mp4']);
  assert.deepEqual(sizes.portrait,[1080,1920]);
  assert.deepEqual(sizes.landscape,[1920,1080]);
});

test('非PV・未対応の向き・異なる拡張子は書き出す前に止める',()=>{
  assert.throws(()=>outputs('.',false,'both'),/format/);
  assert.throws(()=>outputs('.',true,'square'),/format/);
  assert.throws(()=>outputs('.',true,'portrait','demo.mov'),/mp4/);
});

test('無彩色の動きと端の動きを検出し、静止画に拡大窓を足さない',()=>{
  const a=Buffer.alloc(270*130*3,128);
  assert.equal(locate(a,a),null);
  for(const [x,y] of [[0,12],[120,40],[264,119]]){
    const b=Buffer.from(a);
    for(let j=y;j<y+6;j++) b.fill(240,(j*270+x)*3,(j*270+x+6)*3);
    const p=locate(a,b);
    assert.ok(Math.abs(p.x-(x+2.5)/270)<0.01 && Math.abs(p.y-(y+2.5)/130)<0.01);
  }
  assert.deepEqual(focusPath({pv:{capture:{type:'still'}}}),[]);
  assert.deepEqual(follow([{t:0,point:null}]),[]);
});

test('拡大位置の平滑化は時刻順を維持し、長い静止や前後の余白で飛ばない',()=>{
  const a={x:.1,y:.4,power:1e6},b={x:.86,y:.2,power:1e6};
  const samples=[{t:0},{t:1,point:a},{t:1.25,point:b},{t:5},{t:10,point:b},{t:11}];
  const track=follow(samples);
  assert.deepEqual(track,follow(samples));
  assert.deepEqual(track.map(p=>p.t),samples.map(p=>p.t));
  assert.ok(track[1].x>.1 && track[1].x<track[2].x);
  assert.equal(track.at(-1).x,track.at(-2).x);
  assert.equal(track[0].x,track[1].x);
  assert.ok(track.every(p=>Number.isFinite(p.x+p.y)));
});
