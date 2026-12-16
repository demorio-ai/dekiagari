// henshu2.mjs ― 時間割（plan2.json）から、1コマずつ Chrome で組んで撮り、ffmpeg で mp4 にする
// 使い方: node henshu2.mjs --out <作業フォルダ> [--mp4 出力.mp4] [--fps 30] [--heiretsu 4（同時に書き出す組）] [--crf 24（小さいほどきれいで重い）] [--mihon 秒,秒,…（その時刻の絵だけ書き出す）]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const require_os = () => os;
import { spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { openChrome } from './cdp.mjs';
import { readMidashi } from './midashi.mjs';
import { sagasu } from './settei.mjs';
import { sampleTimes } from './miseru.mjs';
import { sizes, focusPath } from './portrait.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('out', 'dekiagari_work'));
const plan = JSON.parse(fs.readFileSync(path.join(OUT, 'plan2.json'), 'utf8'));
const FPS = +arg('fps', plan.fps);
const format=arg('format','landscape');
const portrait=format==='portrait';
if (!Object.hasOwn(sizes,format) || (portrait && !plan.pv))
  throw Error('書き出しは landscape または portrait を選んでください。両方は tsukuru.mjs --mode pv --format both で指定できます');
const suffix=portrait?'-portrait':'';
[plan.W,plan.H]=(plan.sizes || sizes)[format];
plan.format=format;
// ffmpeg は PATH の中の絶対の場所から（作業フォルダに置かれた同じ名前の物を動かさない）
const FF = sagasu('ffmpeg');
if (!FF) { console.error('ffmpeg が見つかりません（PATH に入れてください）'); process.exit(1); }
if (typeof plan.speed !== 'number' || plan.events.some(e => typeof e.fileD !== 'string')) { console.error('plan2.json が前の版の物です。--kara kumitate から作り直してください'); process.exit(1); }
// 上の帯の文：midashi.txt から（何も書いていない頼みは「制作中」）。書いた頼みが時間割と合わなければ、kumitate2 からやり直す
const MID = readMidashi(OUT, plan.prompts);
const tanomiP = new Set(plan.seg.filter(s => s.type === 'tanomi').map(s => s.prompt));
const bad = plan.prompts.filter((p, j) => !!MID.texts[j] !== tanomiP.has(p.i));
if (plan.pv && FPS !== plan.fps) throw new Error('fps を変更するときは --kara kumitate から作り直してください');
if (!plan.pv && bad.length) { console.error('midashi.txt が時間割と合いません。先に node kumitate2.mjs --out ' + OUT + ' を動かしてください'); process.exit(1); }
plan.labels = MID.labels;
if (plan.recorded) plan.labels.kansei = plan.lang === 'en' ? 'Last recorded state' : '記録に残る最後の姿';
plan.prompts.forEach((p, j) => { p.midashi = plan.pv ? '' : MID.texts[j]; delete p.text; });
// 中身のコードに </script> や $ があっても壊れないよう、閉じタグを逃がし、置きかえは関数で渡す
if (portrait) plan.focus=focusPath(plan,FF);
const planJs = JSON.stringify(plan).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--');
const html = fs.readFileSync(path.join(HERE, 'stage2.html'), 'utf8').replace('<script>', () => `<script>window.PLAN=${planJs};</script>\n<script>`);
const stagePath = path.join(OUT, '_stage2'+suffix+'.html'); fs.writeFileSync(stagePath, html);

// 舞台のページは手もとの絵しか読まないので、ネットにつながない Chrome で開く
const openStage = async () => { const c = await openChrome({ width: plan.W, height: plan.H, offline: true }); await c.goto(pathToFileURL(stagePath).href, 200); await c.eval('window.ready'); return c; };
// --mihon 秒,秒,… ：その時刻の絵だけ書き出す。--mihon auto ：見落としやすい所（頼みの始まり・右の画面が大きく変わった手・動き・できあがり）を
// 選んで書き出し、時刻つきの一覧（mihon/ichiran.jpg）にする。右の画面は伏せられないので、出す前にこの一覧で、名前・実データ・写真・通知・鍵を見る
const mihon = arg('mihon');
if (mihon) {
  let times;
  if (mihon === 'auto') {
    times = sampleTimes(plan);
  } else times = mihon.split(',').map(Number).filter(Number.isFinite);
  const ch = await openStage();
  const dir = path.join(OUT, 'mihon'+suffix); await fs.promises.rm(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const names = [];
  for (const t of times) {
    await ch.eval(`render(${t})`);
    const n = `t${t.toFixed(3).padStart(7, '0')}.jpg`; names.push([n, t]);
    fs.writeFileSync(path.join(dir, n), await ch.shot('jpeg', 88));
  }
  ch.close();
  // 一覧の1枚：4列。時刻は 分:秒
  const COL = 4, CW = portrait?270:480, CH = (portrait?480:270)+34, rows = Math.ceil(names.length / COL);
  const mmss = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  const html = `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file:; style-src 'unsafe-inline'">
<style>body{margin:0;background:#111;color:#ddd;font:20px sans-serif;display:grid;grid-template-columns:repeat(${COL},${CW}px)}div{height:${CH}px}img{width:${CW}px;height:${CH-34}px;display:block}span{padding:4px 8px;display:block}</style>
${names.map(([n, t]) => `<div><img src="${n}"><span>${mmss(t)}</span></div>`).join('')}`;
  const hp = path.join(dir, '_ichiran.html'); fs.writeFileSync(hp, html);
  const c2 = await openChrome({ width: COL * CW, height: rows * CH, offline: true });
  await c2.goto(pathToFileURL(hp).href, 300);
  fs.writeFileSync(path.join(dir, 'ichiran.jpg'), await c2.shot('jpeg', 85)); c2.close(); await fs.promises.rm(hp, { force: true });
  console.log(`見本の絵 ${names.length}枚と一覧：${path.join(dir, 'ichiran.jpg')}`);
  console.log('右の画面（作品そのもの）は伏せていません。名前・実データ・写真・通知・グラフの軸・鍵が映っていないか、一覧で見てください');
  process.exit(0);
}
// 動画：コマを HEI 組に分けて、組ごとに Chrome と ffmpeg を同時に動かし、最後につなぐ（つなぐ時は作り直さない）
// crf の初めの値 24 は、スマホのアプリで送れる大きさ（30MB）に収まるように選んだ
const mp4 = path.resolve(arg('mp4', path.join(OUT, plan.pv?'dekiagari-pv'+suffix+'.mp4':'dekiagari.mp4')));
const HEI = Math.max(1, +arg('heiretsu', Math.max(2, Math.min(8, Math.floor(require_os().cpus().length / 3))))), CRF = String(arg('crf', 24));
const N = Math.round(plan.end * FPS), t0 = Date.now();
const segDir = fs.mkdtempSync(path.join(OUT, '_seg'+suffix+'-'));
const per = Math.ceil(N / HEI); let done = 0;
const parts = Array.from({ length: HEI }, (_, i) => ({ a: i * per, b: Math.min(N, (i + 1) * per), file: path.join(segDir, `s${i}.mp4`) })).filter(p => p.a < p.b);
await Promise.all(parts.map(async p => {
  const ch = await openStage();
  const ff = spawn(FF, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', CRF, '-pix_fmt', 'yuv420p', '-map_metadata', '-1', p.file], { stdio: ['pipe', 'inherit', 'inherit'] });
  let ffErr = null; ff.stdin.on('error', e => { ffErr = e; });   // ffmpeg が先に止まった時（書きこみ先が無い）
  const owari = new Promise(r => ff.on('close', c => r(c)));
  for (let f = p.a; f < p.b; f++) {
    if (ffErr) break;
    await ch.eval(`render(${f / FPS})`);
    const jpg = await ch.shot('jpeg', 90);
    if (!ff.stdin.write(jpg)) await new Promise(r => ff.stdin.once('drain', r));
    if (++done % 60 === 0) process.stdout.write('\rコマ ' + done + '/' + N);
  }
  ff.stdin.end();
  const code = await owari;
  ch.close();
  if (code !== 0 || ffErr) throw new Error(`組 ${p.file} の書き出しで ffmpeg が止まりました（終わりの番号 ${code}）`);
}));
const list = path.join(segDir, 'list.txt');
// 一覧には、一覧と同じフォルダの短い名前だけを書く（-safe 0 を使わない＝一覧に書かれた外の場所を読まない）
fs.writeFileSync(list, parts.map(p => `file '${path.basename(p.file)}'`).join('\n') + '\n');
// 作品の名前やパソコンの情報が動画に残らないよう、つなぐ時に付いている情報を消す
const staged=path.join(path.dirname(mp4),'.dekiagari-'+crypto.randomUUID()+'.mp4');
try {
await new Promise((res, rej) => spawn(FF, ['-n', '-loglevel', 'error', '-f', 'concat', '-i', list, '-map', '0', '-c', 'copy', '-map_metadata', '-1', '-map_chapters', '-1', '-movflags', '+faststart', staged], { stdio: 'inherit' })
  .on('close', c => c === 0 ? res() : rej(new Error('つなぐ所で止まった'))));
fs.renameSync(staged,mp4);
} finally {
  await fs.promises.rm(staged,{force:true});
  await fs.promises.rm(segDir, { recursive: true, force: true });
}
const mb = (fs.statSync(mp4).size / 1048576).toFixed(1);
console.log(`\n${mp4}（${plan.end.toFixed(1)}秒・${N}コマを ${((Date.now() - t0) / 1000).toFixed(0)}秒で・${HEI}組で同時に・${mb}MB）`);
