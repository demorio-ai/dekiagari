// 撮影後と再開時の両方で、途中の欠落や古い連番を検出する。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { sagasu } from './settei.mjs';

export function frameFile(n) {
  return 'f' + (n < 0 ? '-' : '') + String(Math.abs(n)).padStart(n < 0 ? 3 : 4,'0') + '.jpg';
}

export function rangeOf({f0,f1,fps,rate,base}) {
  if (!Number.isSafeInteger(f0) || !Number.isSafeInteger(f1) || f1<=f0 ||
      !Number.isFinite(fps) || fps<=0 || fps>1000 ||
      (rate!=null && (!(base>0) || rate/base!==fps)))
    throw Error('Blender の開始・終了コマと実効fpsを確認し、--kara kaku から再試行してください');
  return {count:f1-f0+1, seconds:(f1-f0+1)/fps};
}

export function inspectSequence(meta) {
  const {count}=rangeOf(meta);
  const {frames,f0}=meta;
  if (frames?.length!==count) throw Error('完成連番の枚数が合いません。--kara kaku から再試行してください');
  for (const [i,file] of frames.entries()) {
    if (path.basename(file)!==frameFile(f0+i) || !fs.existsSync(file) || fs.statSync(file).size<4)
      throw Error('完成連番の '+(f0+i)+' コマ目がありません。--kara kaku から再試行してください');
  }
}

// 先頭と途中の絵を縮小して比較。1コマだけ壊れた場合も静止画として通さない。
export function inspectImages(files, retry) {
  const ffmpeg=sagasu('ffmpeg');
  if (!ffmpeg) throw Error('撮影結果を確認するために ffmpeg が必要です');
  const pixels=240*120;
  let first,previous, changed=0, peak=0, transitions=0;
  for (let i=0;i<files.length;) {
    const buf=[];
    let bytes=0;
    while (i<files.length && bytes<32*1024*1024 && buf.length<120) {
      const jpg=fs.readFileSync(files[i++]);
      if (jpg.length<4 || jpg.readUInt16BE(0)!==0xffd8 || jpg.readUInt16BE(jpg.length-2)!==0xffd9)
        throw Error('完成画像 '+i+' 枚目が破損しています。'+retry);
      bytes+=jpg.length; buf.push(jpg);
    }
    const r=spawnSync(ffmpeg,['-v','error','-xerror','-f','image2pipe','-c:v','mjpeg','-i','pipe:0',
      '-vf','scale=240:120','-pix_fmt','gray','-f','rawvideo','pipe:1'],
      {input:Buffer.concat(buf), maxBuffer:8*1024*1024, timeout:60000});
    if (r.status!==0 || r.stdout.length!==pixels*buf.length)
      throw Error('完成画像を復号できません。'+retry);
    first ??= r.stdout.subarray(0,pixels);
    for (let j=0;j<buf.length;j++) {
      let n=0,delta=0;
      const current=r.stdout.subarray(j*pixels,(j+1)*pixels);
      for (let k=0;k<pixels;k++) {
        if (Math.abs(first[k]-current[k])>=14) n++;
        if (previous && Math.abs(previous[k]-current[k])>=14) delta++;
      }
      previous=current;
      if (delta>=6) transitions++;
      if (n>=6) changed++;
      peak=Math.max(n,peak);
    }
  }
  return {changed,peak,transitions,visible:changed>0};
}
