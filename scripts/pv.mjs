// 撮影済みの素材を再編集する。時刻は区間の境界だけで秒に変換する。
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { sagasu } from './settei.mjs';
import { edit } from './miseru.mjs';

const width = 338, height = 163, size = width * height;

// 大きな切り替わりや単発の差分を除き、連続して動き出す最初の時刻を探す。
export function motionStart(gray, times, pixels = size) {
  let run = 0;
  for (let i = 1; i < times.length; i++) {
    let n = 0;
    for (let j = i * pixels; j < (i + 1) * pixels; j++)
      if (Math.abs(gray[j] - gray[j-pixels]) >= 16) n++;
    run = n >= pixels * 0.0003 && n < pixels * 0.35 ? run + 1 : 0;
    if (run >= 3 && times[i] - times[i-run] >= 0.09) return times[i-run+1];
  }
  return null;
}

function detect(frames, seconds) {
  // 長い連番を丸ごとメモリに載せない。調べるのは前半だけ。
  const sample = [];
  let bytes = 0;
  for (const f of frames) {
    if (f.t > Math.min(6, seconds / 2) || sample.length >= 200) break;
    if (sample.length && f.t - sample.at(-1).t < 1/32) continue;
    bytes += fs.statSync(f.jpg).size;
    if (bytes > 48 * 1024 ** 2) break;
    sample.push(f);
  }
  if (sample.length < 4) return null;
  const ffmpeg = sagasu('ffmpeg');
  if (!ffmpeg) throw new Error('冒頭の動きの解析には ffmpeg が必要です');
  const result = spawnSync(ffmpeg, ['-v','error','-f','image2pipe','-c:v','mjpeg','-i','pipe:0',
    '-vf','scale='+width+':'+height,'-pix_fmt','gray','-f','rawvideo','pipe:1'], {
    input: Buffer.concat(sample.map(f=>fs.readFileSync(f.jpg))), maxBuffer: 16*1024**2, timeout: 30000
  });
  if (result.status !== 0 || result.stdout.length !== sample.length * size)
    throw new Error('冒頭の画像を解析できません。ffmpeg と完成連番を確認してください');
  return motionStart(result.stdout, sample.map(f=>f.t));
}

// 伏せ字処理済みの節の印から、本文にも現れる短い部品名だけを取り出す。
function partName(name, description) {
  // 説明文自体は映さない。形や配置を表す決まった語だけを使う。
  if (/吊るす/.test(description)) return name+'を吊るす';
  if (/置く/.test(description)) return name+'を置く';
  const count = description.match(/(?:を|に)([1-9][0-9]?[枚個本台])/);
  if (count && /倒れ|並べ/.test(description)) return name+'を'+count[1]+'並べる';
  if (/ひもを張る|取り付け/.test(description)) return name+'を取り付ける';
  const color = description.match(/^(朱|赤|青|緑|黄|金|銀|白|黒)[。、]/);
  if (color) return color[1]+'色の'+name+'をつくる';
  return name+'をつくる';
}

export function sectionNames(events, lines, kind, lang) {
  if (lang === 'en' || kind !== 'blender') return {};
  const names = {};
  for (const e of events) {
    if (e.kind !== 'add' || e.base) continue;
    const i = e.at - (e.offset || 0);
    for (const id of e.lines.slice(i, i + e.n)) {
      const m = /^\s*#\s*[─═━=-]{2,}\s*([一-龯ァ-ヿー々]{1,9}|動き)\s*[：:]/u.exec(lines[id]);
      if (!m || /秘密|機密|氏名|住所|鍵|パスワード|トークン/.test(m[1])) continue;
      if (m[1] === '動き') names[e.k] = '動きをつける';
      else if (lines.some((s,j)=>j!==id && s.includes(m[1])))
        names[e.k] = partName(m[1], lines[id].slice(m[0].length).trim());
    }
  }
  if (Object.keys(names).length && !names[0] && !events[0].base)
    names[0] = events.slice(0, +Object.keys(names)[0]).some(e=>e.cat==='光とカメラ') ? '光と構図を整える' : 'シーンを準備する';
  return names;
}

export function timing(fps, seconds, playback, motion, minBuild) {
  const total = Math.round(seconds * fps), play = Math.max(1,Math.round(playback * fps));
  const spare = total - play - minBuild;
  if (spare < 0) throw new Error('完成の再生と制作に最低 '+Math.ceil((play+minBuild)/fps)+
    '秒必要です。--zentai を伸ばすか、撮影対象を絞ってください');
  const offset = motion == null ? 0 : Math.max(0, Math.round((motion-0.25)*fps));
  // 結末は先に見せない。短すぎる予告は省く。
  const limit = motion == null ? 0 : Math.min(Math.round(2*fps), Math.floor(play*0.55)-offset, spare);
  const intro = limit >= Math.max(1,0.75*fps) ? limit : 0;
  const hold = Math.min(Math.round(2*fps),spare-intro);
  return {total, intro, build: total-play-intro-hold, play, hold, offset: intro ? offset : 0};
}

// 各区間の最低コマを確保し、残りを累積値で丸める。丸め誤差を最後の手に集めない。
function distribute(weights, minimum, budget) {
  const free = budget - minimum.reduce((a,b)=>a+b,0);
  const sum = weights.reduce((a,b)=>a+b,0);
  let acc = 0, prev = 0;
  return weights.map((w,i)=>{
    acc += w;
    const next = Math.round(free * acc / sum);
    const n = minimum[i] + next - prev;
    prev = next;
    return n;
  });
}

export function buildPv({events, rows, source, settings, lines, headings, fps, kind}) {
  const burst = source.bursts.findIndex(b=>b.final);
  const final = source.bursts[burst];
  if (!final?.pc?.length) throw new Error('完成画面がありません。--kara toru から確認してください');
  const tracks = [final.pc, final.sp].filter(track=>track?.length);
  for (const track of tracks) {
    for (const [i,f] of track.entries()) {
      if (!Number.isFinite(f.t) || f.t < 0 || (i && f.t < track[i-1].t) || !fs.existsSync(f.jpg))
        throw new Error('完成連番の時刻または画像に欠落があります。--kara toru から確認してください');
    }
  }
  const last = Math.max(...tracks.map(a=>a.at(-1).t));
  if (settings.capture==='motion' && !['animation','button','autoplay'].includes(source.capture?.type))
    throw Error('動きの確認済み素材がありません。--kara toru から撮り直してください');
  const animated = kind === 'blender' && (source.capture ? source.capture.type==='animation' :
    source.kansei && final.pc.length > 1 && last > 0);
  if (animated && source.capture && (source.capture.frames!==final.pc.length ||
      source.capture.f1-source.capture.f0+1!==final.pc.length ||
      Math.abs(final.pc.length/source.capture.fps-source.kansei)>1e-6))
    throw Error('完成連番の時間設定が合いません。--kara kaku から撮り直してください');
  if (animated && final.pc.some((f,i)=>Math.abs(f.t - i*source.kansei/final.pc.length)>0.00051))
    throw new Error('完成連番に抜けがあります。--kara toru から確認してください');
  const still=source.capture?.type==='still';
  const playback = animated ? source.kansei : still ? 2 : source.capture?.seconds ?? Math.max(2, last + 1/fps);
  const motion = still ? null : (detect(final.pc, playback) ?? (final.sp ? detect(final.sp, playback) : null));
  const manual = Object.keys(headings).length > 0;
  const labels = manual ? headings : sectionNames(events, lines, kind, settings.lang);
  const must = new Set([0,events.length-1,...Object.keys(labels).map(Number)]);
  rows.forEach((r,i)=>{ if (r.warn) must.add(i); });
  const min = Math.max(Math.ceil(3*fps), must.size);
  const info = timing(fps, +settings.zentai || 30, playback, motion, min);
  if (source.capture) info.capture=source.capture;
  if (still) {
    info.build+=info.hold;
    info.hold=0;
  }
  if (info.build > Math.max(5,events.length*3)*fps)
    console.warn('制作履歴が短いため、同じ画面が長く続きます。--zentai '+Math.ceil((info.total-info.build+min)/fps)+' も試せます');
  // 最後の書き込み中にキーフレームを挿す場合、途中の計算結果で結末を先に見せない。
  if (animated) {
    const from = events.findIndex(e=>e.rec === events.at(-1).rec);
    if (from > 0 && events.slice(from).some(e=>{
      const i = e.at - (e.offset || 0);
      return e.kind === 'add' && e.lines.slice(i,i+e.n).some(id=>/\.keyframe_insert\s*\(/.test(lines[id]));
    })) info.previewFrom = from;
  }
  // 節名と照合できる作品名が冒頭の注記にある場合のみ使う。
  const title = kind==='blender' && settings.lang!=='en' &&
    /^#\s*([一-龯ぁ-ゖァ-ヿー々]{2,12})（/u.exec(lines[0] || '')?.[1];
  if (!manual && title && Object.values(labels).some(s=>{
    const noun = s.split('を')[0].split('の').at(-1);
    return noun && s.includes('を') && title.startsWith(noun);
  }))
    info.title = title;
  const cut = edit(events,rows,info.build/fps,fps,labels);
  const visible = rows.map(r=>[r.pc,r.sp].some(d=>d && !d.flat && d.frac>0.0006));
  // 大量の履歴では、章の先頭・最初・最後を確保してから大きな変化を優先する。
  const priority = i => (visible[i] ? 10 : 0) + cut.D[i];
  const optional = events.map((_,i)=>i).filter(i=>!must.has(i));
  // 残りを時系列に沿って分割し、同点でも序盤だけに偏らないようにする。
  const slots = Math.min(optional.length,Math.max(0,Math.round(info.build/2)-must.size));
  for (let j=0; j<slots; j++) {
    const block = optional.slice(Math.floor(j*optional.length/slots),Math.floor((j+1)*optional.length/slots));
    must.add(block.reduce((a,b)=>priority(a)>=priority(b) ? a : b));
  }
  const kept = [...must].sort((a,b)=>a-b);
  const starts = kept.filter(i=>i===0 || i in labels);
  const groups = starts.map(()=>[]);
  let g = 0;
  for (const i of kept) {
    if (i === starts[g+1]) g++;
    groups[g].push(i);
  }
  const minGroup = groups.map(a=>Math.max(a.length, Math.round(fps*1.35)));
  const budgets = distribute(groups.map(a=>a.reduce((n,i)=>n+cut.D[i],0)),
    minGroup.reduce((a,b)=>a+b,0)<=info.build ? minGroup : groups.map(a=>a.length),info.build);
  const seg = [];
  let pos = 0;
  const put = (type,n,props) => {
    if (n) seg.push({type,t0:pos/fps,t1:(pos+n)/fps,...props});
    pos += n;
  };
  put('atama',info.intro,{burst,offsetSec:info.offset/fps});
  info.buildStart = pos/fps;
  groups.forEach((a,j)=>{
    const lengths = distribute(a.map(i=>cut.D[i]),a.map(()=>1),budgets[j]);
    a.forEach((i,k)=>put(events[i].kind,lengths[k],{k:i,typEnd:lengths[k]/fps * cut.typing[i]/cut.D[i]}));
  });
  const mainEnd = pos/fps;
  put('kansei',info.play,{burst,k:events.length-1});
  put('kazu',info.hold,{k:events.length-1});
  return {seg, mainEnd, end:pos/fps, info, labels, lead:cut.lead};
}
