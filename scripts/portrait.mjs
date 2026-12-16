// 縦横は同じ時間割を参照する。拡大窓だけを縦版の書き出し時に求める。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const sizes = { landscape:[1920,1080], portrait:[1080,1920] };
export function outputs(out, pv, format='landscape', file) {
  if (!['landscape','portrait','both'].includes(format) || (!pv && format!=='landscape'))
    throw Error('format は landscape / portrait / both を指定してください。縦と両方は --mode pv 用です');
  const formats=format==='both' ? ['landscape','portrait'] : [format];
  const base=path.resolve(file || path.join(out,pv?'dekiagari-pv.mp4':'dekiagari.mp4'));
  if (!/\.mp4$/i.test(base)) throw Error('--mp4 には .mp4 の名前を指定してください');
  return formats.map(name=>({name, file:name==='portrait' && (!file || format==='both') ?
    base.replace(/\.mp4$/i,'-portrait.mp4') : base}));
}

const W=270,H=130,bytes=W*H*3;
const clip=(x,min,max)=>Math.min(max,Math.max(min,x));

// 小さな移動を拾う。中央付近に限らず画像の両端も同じ条件で走査する。
// 周囲のカメラ移動による薄い差分より、密に連続する色の変化を優先する。
export function locate(a,b) {
  const grid=new Float64Array(W*H);
  for(let j=0,p=0;j<grid.length;j++,p+=3) {
    const r=b[p]-a[p],g=b[p+1]-a[p+1],bl=b[p+2]-a[p+2];
    const chroma=Math.max(r,g,bl)-Math.min(r,g,bl);
    const v=Math.max(0,Math.max(Math.abs(r),Math.abs(g),Math.abs(bl))-42)+1.8*chroma;
    if (v>32) grid[j]=v*v;
  }
  let best=0,point;
  for(let y=0;y<H;y+=4) for(let x=0;x<W;x+=4) {
    let sum=0,sx=0,sy=0;
    for(let j=Math.max(0,y-10);j<=Math.min(H-1,y+10);j++)
      for(let i=Math.max(0,x-12);i<=Math.min(W-1,x+12);i++) {
        const m=grid[j*W+i]; sum+=m; sx+=m*i; sy+=m*j;
      }
    if (sum>best) { best=sum; point={x:sx/sum/W,y:sy/sum/H,power:sum}; }
  }
  return best>20000 ? point : null;
}

export function follow(samples) {
  const best=Math.max(...samples.map(s=>s.point?.power || 0));
  const active=samples.filter(s=>s.point && s.point.power>=best*0.018);
  if(!active.length) return [];
  // 先読みと前後対称の平滑化。止まっている前後は最初と最後の注目位置を保持。
  return samples.map(({t})=>{
    const time=clip(t,active[0].t,active.at(-1).t);
    let x=0,y=0,w=0;
    for (const s of active) {
      const d=(s.t-time)/0.24;
      const v=Math.exp(-0.5*d*d)*Math.sqrt(s.point.power);
      x+=s.point.x*v; y+=s.point.y*v; w+=v;
    }
    const p=w>1e-8 ? {x:x/w,y:y/w} : active.findLast(s=>s.t<=time).point;
    return {t,x:+p.x.toFixed(5),y:+p.y.toFixed(5)};
  });
}

export function focusPath(plan,ffmpeg) {
  if (plan.pv.capture?.type==='still') return [];
  const track=plan.bursts.find(b=>b.final).pc;
  if (track.length<4) return [];
  const frames=[];
  for (const f of track)
    if(!frames.length || f.t-frames.at(-1).t>=Math.max(0.075,track.at(-1).t/360)) frames.push(f);
  if (frames.length<3) return [];
  const samples=[];
  let prev;
  for(let i=0;i<frames.length;){
    const start=i, buf=[];
    let length=0;
    while(i<frames.length && i-start<60 && length<24*1024*1024){
      const file=fs.readFileSync(frames[i++].jpg);
      length+=file.length;buf.push(file);
    }
    const r=spawnSync(ffmpeg,['-v','error','-xerror','-f','image2pipe','-c:v','mjpeg','-i','pipe:0',
      '-vf','scale='+W+':'+H,'-pix_fmt','rgb24','-f','rawvideo','pipe:1'],
      {input:Buffer.concat(buf),timeout:60000,maxBuffer:8*1024*1024});
    if(r.status!==0 || r.stdout.length!==bytes*buf.length) throw Error('縦版の拡大位置を解析できません。完成画像を確認してください');
    for(let k=0;k<buf.length;k++){
      const img=r.stdout.subarray(k*bytes,(k+1)*bytes);
      samples.push({t:frames[start+k].t,point:prev?locate(prev,img):null});
      prev=img;
    }
  }
  return follow(samples);
}
