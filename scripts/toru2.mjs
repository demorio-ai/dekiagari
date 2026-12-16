// toru2.mjs ― uchi.json の手を1つずつ、PC とスマホの幅で開いてページ全体を撮り、前の手とどこが変わったかを測る。
// 動きを足した記録の終わりと、できあがりは、動いている所も撮る（開いた所から下まで流す）
// 使い方: node toru2.mjs --out <作業フォルダ> [--offline] [--matsu 80] [--heiretsu 4（同時に動かす Chrome の組）] [--ugoki 2（動きを撮る記録の数）]
//         [--tomete 24（動きを、時計を止めて1秒24コマで撮る。requestAnimationFrame で動く作品向け）]
//         [--kansei 秒（できあがりの動きを、開いてから何秒撮るか。ふだんは 1.8 秒＋下へ流す 2.6 秒。流さなくても全部見えるページは流さない）]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const require_os = () => os;
import { pathToFileURL } from 'node:url';
import { openChrome } from './cdp.mjs';
import { decodePng } from './png.mjs';
import { ugokiErabi } from './erabi.mjs';
import { serve, SHIM } from './utsushi.mjs';
import { workSettei } from './settei.mjs';
import { makeFuseru } from './fuseru.mjs';
import { scopeOf, selectEvents, observations } from './routes.mjs';
import { isFlat } from './miseru.mjs';
import { rangeOf, inspectSequence, inspectImages } from './capture.mjs';
import { filmWeb, classifyWeb } from './web_capture.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('out', 'dekiagari_work'));
const KANSEI = +arg('kansei', 0), TOMETE = +arg('tomete', 0);
const MATSU = +arg('matsu', 80), HEI = Math.max(1, +arg('heiretsu', Math.max(2, Math.min(8, Math.floor(require_os().cpus().length / 3)))));
const U = JSON.parse(fs.readFileSync(path.join(OUT, 'uchi.json'), 'utf8'));
// 画面：web は PC とスマホ。図・グラフ・立体は1画面（動画の枠と同じ形）
const KIND = U.kind || 'web';
// 設定の sumaho が false なら、web でも PC だけ（大きな1つの枠）
const ST = workSettei(OUT);
const pv=ST.mode==='pv';
const button=arg('start-button','');
let capture;
const DEV = KIND === 'web' && ST.sumaho !== false ? { pc: { width: 1280, height: 800, mobile: false }, sp: { width: 390, height: 844, mobile: true } }
  : KIND === 'web' ? { pc: { width: 1280, height: 616, mobile: false } } : { pc: { width: 1350, height: 650, mobile: false } };
// python・blender は、先に描いておいた絵（kaku.mjs の kaku.json）を見せる
const KAKU = fs.existsSync(path.join(OUT, 'kaku.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'kaku.json'), 'utf8')) : null;
if ((KIND === 'python' || KIND === 'blender') && !KAKU) { console.error('先に node kaku.mjs --out ' + OUT + ' で絵を描いてください'); process.exit(1); }
const S = 4;   // 比べるときは 1/4 に縮める
if (['python','blender'].includes(KIND) && !fs.existsSync(KAKU[U.events.at(-1).k] || '')) throw new Error('最後の絵がありません。--kara kaku から作り直してください');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dir = path.join(OUT, 'toru2'); await fs.promises.rm(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });

const offline = process.argv.includes('--offline');
if (button && (!pv || KIND!=='web' || !offline || DEV.sp))
  throw Error('開始ボタンの撮影には tsukuru.mjs --mode pv --start-button "#ID" を使ってください');
// 右の画面（作品のページ）は絵なので伏せられない。ページの字に、伏せる形の物（鍵・メールアドレスなど）が出た手を知らせる
const fzPage = makeFuseru(ST.fuseru || {});
const pageMieru = new Map();   // 手の番号 → 見つかった物の数
// 作品のページが外につないだ先（--offline でない時）。動画に映る物が、外の物を読んでいるかを知らせる
const sotoHost = new Map();
const kiroku = c => { c.on(m => { if (m.method === 'Network.requestWillBeSent') { try { const u = new URL(m.params.request.url);
  if (/^(https?|wss?):$/.test(u.protocol) && u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') sotoHost.set(u.hostname, (sotoHost.get(u.hostname) || 0) + 1); } catch {} } });
  return c.send('Network.enable', {}).catch(() => {}); };
const motion = async (c, on) => c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: on ? 'no-preference' : 'reduce' }] });
async function openPair() { const ch = {}; for (const k of Object.keys(DEV)) { ch[k] = await openChrome({ ...DEV[k], offline }); await kiroku(ch[k]); await motion(ch[k], false); if (KIND === 'web') await ch[k].send('Page.addScriptToEvaluateOnNewDocument', { source: SHIM }); } return ch; }

function diff(a, b) {
  if (!a) return { frac: 1, y0: 0, y1: b.h * S };
  const w = Math.min(a.w, b.w), h = Math.max(a.h, b.h); let n = 0, y0 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y < a.h ? (y * a.w + x) * 3 : -1, q = y < b.h ? (y * b.w + x) * 3 : -1;
    const d = p < 0 || q < 0 ? 255 : Math.abs(a.rgb[p] - b.rgb[q]) + Math.abs(a.rgb[p + 1] - b.rgb[q + 1]) + Math.abs(a.rgb[p + 2] - b.rgb[q + 2]);
    if (d > 24) { n++; if (y0 < 0) y0 = y; y1 = y; }
  }
  return { frac: +(n / (w * h)).toFixed(4), y0: y0 < 0 ? 0 : y0 * S, y1: y1 < 0 ? 0 : (y1 + 1) * S };
}
// 開いて、下まで一度流して（見えたら出てくる作りの物を出す）、上に戻して撮る
async function shoot(c, dev, url, name) {
  await c.goto(url, MATSU);
  if (await c.eval("document.documentURI.startsWith('chrome-error:')")) throw new Error('Chrome のエラー画面です');
  const err = await c.eval(`(async () => {
    for (let i = 0; i < 400 && window.__dkWait && !window.__dkReady; i++) await new Promise(r => setTimeout(r, 25));
    if (window.__dkAdvance) window.__dkAdvance(1000, 12);
    const er = window.__dkError || window.__dkBroken || (window.__dkWait && !window.__dkReady && '描画の時間切れ');
    return er ? String(er).slice(0, 120) : '';
  })()`).catch(e => 'ページが止まった: ' + e.message);
  await c.eval('document.fonts ? document.fonts.ready.then(() => 1) : 1').catch(() => 0);
  if (KIND === 'web') {
    const tx = await c.eval('(document.body ? document.body.innerText : "").slice(0, 50000)').catch(() => '');
    const k = +name.split('_').at(-1); let n = 0;
    for (const l of String(tx || '').split('\n')) if (fzPage(l) !== l) n++;
    if (n) pageMieru.set(k, Math.max(pageMieru.get(k) || 0, n));
  }
  await c.eval(`(async () => { const raf = window.__dkRealRAF || requestAnimationFrame; const H = document.documentElement.scrollHeight; for (let y = 0; y < H; y += ${dev.height * 0.8}) { scrollTo(0, y); await new Promise(r => raf(() => raf(r))); } scrollTo(0, 0); await new Promise(r => setTimeout(r, 60)); return 1; })()`).catch(() => 0);
  const full = await c.fullShot(9000, 'jpeg', 86);
  fs.writeFileSync(path.join(dir, name + '.jpg'), full.png);
  const sm = await c.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full.height > dev.height, clip: { x: 0, y: 0, width: dev.width, height: full.height, scale: 1 / S } });
  return { jpg: path.join(dir, name + '.jpg'), h: full.height, small: Buffer.from(sm.data, 'base64'), err };
}
// 動いている所：開いてから LOAD 秒そのまま、そのあと SCROLL 秒で下まで流す（実際の時間で撮る）
async function burst(c, dev, url, name, LOAD = 1.8, SCROLL = 2.6, kansei = false) {
  await motion(c, true);
  await c.send('Page.navigate', { url: 'about:blank' }); await sleep(50);
  const frames = [];
  // --tomete：時計を止めたまま 1/fps 秒ずつ進めて撮る（requestAnimationFrame で動く作品は、なめらかで毎回同じ。CSS の動きには効かない）
  if (TOMETE && KIND === 'web') {
    await c.goto(url, Math.max(900,MATSU)); await c.eval('document.fonts ? document.fonts.ready.then(() => 1) : 1').catch(() => {});
    if (await c.eval('typeof window.__dkAdvance === "function"').catch(() => false)) {
      const scr = await c.eval('document.documentElement.scrollHeight > innerHeight + 4').catch(() => false);
      const n = Math.round((LOAD + (scr || !kansei ? SCROLL : 0)) * TOMETE);
      for (let i = 0; i < n; i++) {
        const t = i / TOMETE;
        if (t > LOAD) { const f = Math.min(1, (t - LOAD) / SCROLL), e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
          await c.eval(`scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * ${e})`).catch(() => {}); }
        const r = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 82, optimizeForSpeed: true }).catch(() => null);
        if (r) { const p = path.join(dir, `${name}_${String(i).padStart(3, '0')}.jpg`); fs.writeFileSync(p, Buffer.from(r.data, 'base64')); frames.push({ t: +t.toFixed(3), jpg: p }); }
        await c.eval(`window.__dkAdvance(${1000 / TOMETE}, ${TOMETE})`).catch(() => {});
      }
      await motion(c, false);
      return frames;
    }
  }
  await c.goto(url + '?dkreal', MATSU > 80 ? MATSU : 0);
  const t0 = Date.now();
  let i = 0;
  while (true) {
    const t = (Date.now() - t0) / 1000; if (t > LOAD + SCROLL) break;
    if (t > LOAD && kansei && !(await c.eval('document.documentElement.scrollHeight > innerHeight + 4').catch(() => false))) break;
    if (t > LOAD) { const f = Math.min(1, (t - LOAD) / SCROLL), e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
      await c.eval(`scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * ${e})`).catch(() => {}); }
    const r = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 82, optimizeForSpeed: true }).catch(() => null);
    if (r) { const p = path.join(dir, `${name}_${String(i++).padStart(3, '0')}.jpg`); fs.writeFileSync(p, Buffer.from(r.data, 'base64')); frames.push({ t: +((Date.now() - t0) / 1000).toFixed(3), jpg: p }); }
  }
  await motion(c, false);
  return frames;
}

const t0 = Date.now();
const observed = scopeOf(U,ST)==='linked' ? observations(U) : null;
let active = selectEvents(U,ST);
let targets = active.filter(e=>!e.hold);
if (!targets.length) throw new Error('撮影できる手がありません。入口と記録を確認してください');
const SV = await serve(U, U.moto, { kaku: KAKU, onRequest:observed?.request });   // 手ごとのページは、ディスクに書かずにその場で組み立てて渡す
// 手を HEI 組に分けて、組ごとに PC とスマホの Chrome で撮る
const pairs = [];
const shots = new Map();
let pendingBytes=0;
const scratch = fs.mkdtempSync(path.join(dir,'diff-'));
const prev = {}, rows = [], lastOK = {};
let done=0, next=0, nTsumari=0, nErr=0;
const reopen = async pi => { Object.values(pairs[pi]).forEach(c => c.close()); pairs[pi] = await openPair(); };
// 最初の撮影で見つかった動的な読み込み先も対象にする。追加分だけ撮影し、最後に時系列で比較する。
try {
let queue = targets;
while (queue.length) {
  const before = observed?.revision;
  const extra=Math.max(0,Math.min(HEI,queue.length)-pairs.length);
  if (extra) pairs.push(...await Promise.all(Array.from({length:extra},openPair)));
  next=0;
  await Promise.all(pairs.map(async (_, pi) => {
  while (next < queue.length) {
    const e = queue[next++];
    observed?.start(e);
    const url = SV.url(e.k,e.page);
    const r = {};
    for (let tries = 0; ; tries++) {
      try { await Promise.all(Object.keys(DEV).map(async k => { r[k] = await shoot(pairs[pi][k], DEV[k], url, `${k}_${String(e.k).padStart(4, '0')}`); })); break; }
      catch (err) {
        await reopen(pi);   // 詰まった Chrome は閉じて、新しく開く
        if (tries >= 1) { nTsumari++; for (const k of Object.keys(DEV)) if (!r[k]) r[k] = { err: String(err.message || err) }; break; }
      }
    }
    // 並べ直すまでの縮小画像には上限を設ける。超えた分だけ一時ファイルに退避。
    for (const s of Object.values(r)) if (s.small) {
      if (pendingBytes+s.small.length > 16*1024*1024) {
        s.temp=path.join(scratch,path.basename(s.jpg)+'.png');
        fs.writeFileSync(s.temp,s.small);
        delete s.small;
      } else pendingBytes+=s.small.length;
    }
    shots.set(e.k,{page:e.page,data:r}); done++;
    process.stdout.write('\r撮った ' + done + ' / 今回の対象 ' + targets.length);
  }
  }));
  if (!observed || observed.revision===before) break;
  active=selectEvents(U,ST,observed.edges);
  targets=active.filter(e=>!e.hold);
  queue=targets.filter(e=>!shots.has(e.k) || shots.get(e.k).page!==e.page);
  if (queue.length) console.log('\n読み込み先を反映して追加撮影 '+queue.length+'手');
}
console.log('\n全 '+U.events.length+'手のうち 撮影 '+targets.length+'手・直前の画面を維持 '+(active.length-targets.length)+'手・対象外 '+(U.events.length-active.length)+'手');
for (const step of active) {
  appendRow(step);
  shots.delete(step.k);
}
// 前の手とどこが変わったか（順に比べる）
function appendRow(e) {
  const row = { k:e.k, page:e.page };
  if (e.hold) {
    for (const [k,dev] of Object.entries(DEV)) {
      row[k] = { ...(rows.at(-1)?.[k] || {jpg:null,h:dev.height,flat:true}),frac:0,y0:0,y1:0 };
    }
    row.held = true;
    rows.push(row); return;
  }
  for (const k of Object.keys(DEV)) {
    let s = shots.get(e.k).data[k];
    if (s.temp) s.small=fs.readFileSync(s.temp);
    if (s.err && e === targets.at(-1)) throw new Error(`最後の画面を描けません（${k}・手 ${e.k}）。作品と読み込み先を確認してください`);
    if (s.err && !s.small && !lastOK[k]) throw new Error(`最初の画面を撮れません（${k}）`);
    if (s.err) { nErr++; if (lastOK[k]) s = lastOK[k]; else if (!s.small) throw new Error(`撮れなかった手 ${e.k}`); } else lastOK[k] = s;
    if (pageMieru.has(e.k)) row.warn = true;
    const sm = decodePng(s.small);
    row[k] = { jpg: s.jpg, h: s.h, flat:isFlat(sm, ['blender','python'].includes(KIND) ? 0.06 : 0), ...diff(prev[k], sm) };
    prev[k] = sm;
  }
  rows.push(row);
}
// 動いている所：動画で使う記録だけ（erabi.mjs と同じ選び方）と、できあがり。実際の時間で撮るので、1つずつ（同時に撮るとコマが減る）
const { ugokiRec, final } = ugokiErabi(active, U.L, +arg('ugoki', 2));
// 図・グラフ・立体は、途中の手は止まった絵なので、動きを撮るのはできあがりだけ。Blender の動きは kaku.mjs が描いたコマを使う
const ANIME = KIND === 'blender' && fs.existsSync(path.join(OUT, 'kaku_anime.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'kaku_anime.json'), 'utf8')) : null;
if (pv && KIND==='blender') {
  const cam=JSON.parse(fs.readFileSync(path.join(OUT,'kaku','cam.json'),'utf8'));
  if (cam.anim) {
    if (!ANIME || ANIME.fps!==cam.anim.fps || ANIME.frames?.length!==rangeOf(cam.anim).count)
      throw Error('Blenderの完成連番とカメラの記録が一致しません。--kara kaku で撮り直してください');
    inspectSequence({...ANIME,...cam.anim});
    const m=inspectImages(ANIME.frames,'--kara kaku で撮り直してください');
    if (!m.visible) throw Error('Blenderの完成画面に動きがありません。カメラとキーを確認し --kara kaku で撮り直してください');
    capture={type:'animation',camera:cam.from,...cam.anim,frames:ANIME.frames.length};
  } else if (ANIME || ST.capture==='motion')
    throw Error('完成時の動きがありません。キーとフレーム範囲を確認して --kara kaku で撮り直してください');
}
if (pv && KIND!=='web' && !ANIME) {
  if (ST.capture==='motion') throw Error('この図は静止画です。--capture auto を指定するか動きのある作品を選んでください');
  capture={type:'still'};
}
const want = KIND === 'web' && !pv ? [...new Set([...Object.values(ugokiRec), final])] : [final];
let kanseiT = KANSEI;
const lastOfRec = {}; active.forEach(e => lastOfRec[e.rec] = e);
const bursts = new Array(want.length);
await Promise.all([0].map(async pi => {
  for (let j = 0; j < want.length; j++) {
    const r = want[j], e = r === final ? U.events.at(-1) : lastOfRec[r]; const url = SV.url(e.k,e.page);
    const b = { rec: r, k: e.k, final: r === final };
    if (pv && KIND==='web' && b.final) {
      const seconds=KANSEI || 4;
      const tracks=Object.fromEntries(await Promise.all(Object.keys(DEV).map(async k=>[
        k,await filmWeb(pairs[pi][k],{url,dir,name:k+'_pv',seconds,wait:MATSU,clock:TOMETE,button})
      ])));
      const result=classifyWeb(tracks,{button,expect:ST.capture==='motion',seconds});
      capture=result.capture;
      kanseiT=capture.seconds;
      bursts[j]={...b,...result.views};
      continue;
    }
    if (r === final && ANIME) { b.pc = ANIME.frames.map((jpg, i) => ({ t: +(i / ANIME.fps).toFixed(3), jpg })); kanseiT = ANIME.frames.length / ANIME.fps; bursts[j] = b; continue; }
    if (KIND !== 'web') {
      // 読み込み中の白い画面を入れず、描画の完了を確かめた静止画を表示する。
      b.pc = [0, KANSEI || 2.2].map(t=>({t,jpg:rows[e.k].pc.jpg})); bursts[j] = b; continue;
    }
    for (let tries = 0; ; tries++) {
      try { await Promise.all(Object.keys(DEV).map(async k => { const ch = pairs[pi]; b[k] = await (r === final && KANSEI ? burst(ch[k], DEV[k], url, `${k}_ugoki_${r}`, KANSEI, 2.6, true) : burst(ch[k], DEV[k], url, `${k}_ugoki_${r}`)); })); break; }
      catch (err) { if (tries >= 1) throw err; nTsumari++; await reopen(pi); }
    }
    // 完成時の撮影に失敗した場合は止める。途中の動きだけは静止画に戻せる。
    if (r === final) for (const k of Object.keys(DEV)) {
      if (!b[k]?.length || await pairs[pi][k].eval("!!window.__dkBroken || document.documentURI.startsWith('chrome-error:')"))
        throw new Error(`完成時の動きを正常に撮れません（${k}）`);
    }
    for (const k of Object.keys(DEV)) if (!b[k] || !b[k].length) {
      const row = rows.find(x => x.k === e.k); if (row?.[k]?.jpg) b[k] = [{ t: 0, jpg: row[k].jpg }];
    }
    bursts[j] = b;
  }
}));
// 撮れなかった動き（できあがり以外）は外す
const bursts2 = bursts.filter(b => b && (b.final || Object.keys(DEV).every(k => (b[k] || []).length > 1)));
if (capture) console.log('完成撮影 '+JSON.stringify(capture));
fs.writeFileSync(path.join(OUT, 'toru2.json'), JSON.stringify({ scope:scopeOf(U,ST), dev: DEV, rows, bursts: bursts2, capture, kansei: kanseiT || undefined }, null, 1));
if (pageMieru.size) {
  const ks = [...pageMieru.keys()].sort((a, b) => a - b);
  console.log(`\n！ 作品のページの字に、伏せる形の物（鍵・メールアドレス・ホームフォルダなど）が出た手 ${ks.length}：${ks.slice(0, 12).join(', ')}${ks.length > 12 ? ' …' : ''}`);
  console.log('   ページの画面は絵なので伏せられません。動画を出す前に、その手の絵を目で見てください（toru2 のフォルダ）');
}
if (sotoHost.size) console.log(`\n作品のページがつないだ外の場所：${[...sotoHost.keys()].slice(0, 10).join(', ')}（つながない時は --offline）`);
const same = rows.filter(r => !r.held && Object.keys(DEV).every(k => r[k].frac < 0.0005)).length;
if (nErr) console.log(`\n描けなかった手 ${nErr}（前の絵を使った）`);
if (nTsumari) console.log(`\nChrome が詰まって開き直した ${nTsumari} 回`);
console.log(`\n${targets.length}手を ${((Date.now() - t0) / 1000).toFixed(0)}秒で撮った・画面の変わらない手 ${same}・動きを撮った記録 ${bursts2.length}（${bursts2.map(b => Object.keys(DEV).map(k => b[k].length).join('/') + '枚').join('、')}）`);
} finally {
  pairs.forEach(ch => Object.values(ch).forEach(c => c.close()));
  SV.close();
  await fs.promises.rm(scratch,{recursive:true,force:true});
}
