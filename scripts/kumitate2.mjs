// kumitate2.mjs ― uchi.json と toru2.json から、動画の時間割（plan2.json）を作る
// 打つ字の量で時間を配り（画面が変わらない手は短く）、頼みが替わる所で間を取り、動きを足した所では動いている画面を流す
// 使い方: node kumitate2.mjs --out <作業フォルダ> [--nagasa 本編の秒（何も書かなければ字の量から決める）] [--midashi jissai（初めの midashi.txt に元の頼みの文を書きこむ）]
// 上の帯の文は作業フォルダの midashi.txt（無ければ作る）。書きかえたら kumitate2 から作り直す
import fs from 'node:fs';
import path from 'node:path';
import { readMidashi, writeDefault, midashiPath } from './midashi.mjs';
import { ugokiErabi, STRONG } from './erabi.mjs';
import { workSettei } from './settei.mjs';
import { kotoba } from './kotoba.mjs';
import { makeFuseru } from './fuseru.mjs';
import { scopeOf, highlights } from './routes.mjs';
import { buildPv } from './pv.mjs';
import { sizes } from './portrait.mjs';
import { edit, chapters } from './miseru.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('out', 'dekiagari_work'));
const U = JSON.parse(fs.readFileSync(path.join(OUT, 'uchi.json'), 'utf8'));
const T = JSON.parse(fs.readFileSync(path.join(OUT, 'toru2.json'), 'utf8'));
// 画面に出す字は、伏せた形（LD・fileD）だけを使う。無いのは前の版の uchi.json（伏せていない字を出さないよう止める）
if (!Array.isArray(U.LD) || U.LD.length !== U.L.length || U.events.some(e => typeof e.fileD !== 'string')) {
  console.error('uchi.json に伏せた字がありません（前の版で作った物）。--kara uchi から作り直してください'); process.exit(1);
}
const ST = workSettei(OUT);
const W = 1920, H = 1080, FPS = +ST.fps || 30;
// 画面の枠：web は PC とスマホ、図・グラフ・立体は1つの大きな枠
const BOX = T.dev.sp ? { pc: { w: 1040, h: 650 }, sp: { w: 290, h: 650 } } : { pc: { w: 1350, h: 650 } };
for (const k of Object.keys(BOX)) { BOX[k].s = BOX[k].w / T.dev[k].width; BOX[k].vh = BOX[k].h / BOX[k].s; }
const pv = ST.mode === 'pv';
const show = pv || ST.mode === 'miseru';
if ((T.scope || 'all') !== scopeOf(U,ST) || !T.rows.length ||
    T.rows.some((r,i)=>U.events[r.k]?.k !== r.k || (i && r.k<=T.rows[i-1].k)))
  throw new Error('撮影対象が合いません。--kara toru から作り直してください');
const rows = show && U.kind === 'web' && !+ST.mawaru ? highlights(T.rows, ST.chapters) : T.rows;
const ev = rows.map((r,k)=>({...U.events[r.k],k,sourceK:r.k,page:r.page}));
const indices = new Map(ev.map(e=>[e.sourceK,e.k]));
const headings = {};
if (show) for (const [k,title] of Object.entries(ST.chapters || {})) {
  if (!indices.has(+k)) throw new Error('見出しの手 '+k+' は撮影対象外です。chapters.json の k か --scope all を使ってください');
  headings[indices.get(+k)] = title;
}
if (rows.length<T.rows.length) console.log('同じ画面が続く '+(T.rows.length-rows.length)+'手を短縮');
const VIS = 0.0006, vis = r => r.pc.frac > VIS || (r.sp ? r.sp.frac > VIS : false);

// 1. 本編の長さと、打つ速さ
const totalChars = ev.reduce((a, e) => a + (e.kind === 'add' ? e.chars : 0), 0);
const MAIN = +arg("nagasa", 0) || Math.max(28, Math.min(60, totalChars / 500));   // 0 なら字の量から決める
const dur = cps => ev.map((e, i) => {
  if (e.base) return 1;
  const v = vis(rows[i]);
  if (e.kind === 'del') return 0.22 + (v ? 0.15 : 0);
  const typ = Math.max(0.08, Math.min(2.2, e.chars / cps)) * (v ? 1 : 0.3);
  return typ + (v ? 0.28 : 0.04);
});
let lo = 20, hi = 20000;
for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; const s = dur(m).reduce((a, b) => a + b, 0); if (s > MAIN) lo = m; else hi = m; }
const CPS = (lo + hi) / 2, cut = show && !pv ? edit(ev, rows, MAIN, FPS, headings) : null;
const D = cut?.D || dur(CPS);

// 2. 本当の時刻：記録ごとに、前の記録（か頼み）から、その記録の時刻まで、字の量で割りふる
const ms = s => new Date(s).getTime();
const pTime = i => { const p = U.prompts.find(q => q.i === i); return p ? ms(p.time) : null; };
const byRecord = new Map();
ev.forEach((e,i)=>{
  if (!byRecord.has(e.rec)) byRecord.set(e.rec,[]);
  byRecord.get(e.rec).push([e,i]);
});
// 頼みと頼みのあいだ（前の頼みの最後の書きこみ → 次の頼み）は、人が待っていた時間なので数えない
const real = []; let prevEnd = pTime(ev[0].prompt) ?? ms(U.start), machi = 0;
for (let r = 0; r < U.recs; r++) {
  const es = byRecord.get(r); if (!es) continue;
  const p = pTime(es[0][0].prompt); const a = Math.max(prevEnd, p ?? prevEnd), b = Math.max(a, ms(es[0][0].time));
  machi += a - prevEnd;
  const tot = es.reduce((s, [e]) => s + (e.chars || 1), 0); let acc = 0;
  for (const [e, i] of es) { acc += e.chars || 1; real[i] = a + (b - a) * acc / tot - machi; }
  prevEnd = b;
}
const real0 = pTime(ev[0].prompt) ?? ms(U.start);
if (ev[0].base) real[0] = real0;
const realEnd = real.at(-1);

// 3. 時間割
const lastK = {}; ev.forEach(e => lastK[e.rec] = e.k);
const finalB = T.bursts.find(b => b.final);
if (!finalB || Object.keys(BOX).some(k=>!finalB[k]?.length)) throw new Error('完成画面がありません。--kara toru から作り直してください');
// 手入力の見出しだけを引き継ぐ。旧版で依頼文から自動転記された行は除く。
if (pv && !Object.keys(headings).length) {
  const mid = readMidashi(OUT, U.prompts);
  const mask = makeFuseru(ST.fuseru || {});
  if (!mid.zure) U.prompts.forEach((p,j)=>{
    const title = mid.texts[j]?.trim();
    const original = String(p.text || '').split(/\r?\n/).map(l=>mask(l)).join(' ').replace(/\s+/g,' ').trim();
    if (!title || original.includes(title) || title === original.slice(0,40)) return;
    const k = ev.findIndex(e=>e.prompt===p.i);
    if (k>=0) headings[k] = title;
  });
}
const movie = pv ? buildPv({events:ev, rows, source:T, settings:ST, lines:U.LD, headings, fps:FPS, kind:U.kind}) : null;
let seg, t, mainEnd;
if (movie) {
  ({seg,end:t,mainEnd} = movie);
} else {
  const blen = (b, cap = (U.kind || 'web') === 'web' ? 4.4 : 2.2) => Math.min(cap, Math.max(b.pc.at(-1)?.t || 0, b.sp?.at(-1)?.t || 0));
  // 動いている画面：選び方は erabi.mjs（toru2 と同じ）。撮れていない物は外す
  const { ugokiRec } = ugokiErabi(ev, U.L, +arg('ugoki', 2));
  for (const p of Object.keys(ugokiRec)) if (!T.bursts.find(b => b.rec === ugokiRec[p] && !b.final)) delete ugokiRec[p];
  // 上の帯の文：書いてある頼みだけ、頼みが替わる所で間を取って打って見せる（何も書いていなければ間は取らない）
  const midaOpt = arg('midashi', '');   // jissai：初めて作る時、元の頼みの文を書きこんでおく
  let MID = readMidashi(OUT, U.prompts);
  // midashi.txt が無い時だけ作る（書いた物は上書きしない）
  if (!fs.existsSync(midashiPath(OUT))) { writeDefault(OUT, U.prompts, { jissai: midaOpt === 'jissai' }); MID = readMidashi(OUT, U.prompts); }
  if (MID.zure) console.log('！ midashi.txt を作った時と頼みの数がちがいます。番号がずれているかもしれません（消すと作り直します）');
  const hasText = i => !!MID.texts[U.prompts.findIndex(p => p.i === i)];
  seg = []; t = 0;
  const add = (type, d, o = {}) => { seg.push({ type, t0: +t.toFixed(3), t1: +(t + d).toFixed(3), ...o }); t += d; };
  add('atama', 2.0, { burst: T.bursts.indexOf(finalB) });
  add('masshiro', 0.5);
  let curPrompt = null;
  ev.forEach((e, i) => {
    if (e.prompt !== curPrompt) { if (hasText(e.prompt)) add('tanomi', 1.15, { prompt: e.prompt, k: i }); curPrompt = e.prompt; }
    const v = vis(rows[i]);
    const typeTime = cut ? cut.typing[i] : e.kind === 'del' ? D[i] * 0.65 : D[i] - (v ? 0.28 : 0.04);
    add(e.kind, D[i], { k: i, typEnd: +typeTime.toFixed(3) });
    const b = T.bursts.find(b => b.rec === e.rec && !b.final);
    if (lastK[e.rec] === e.k && b && ugokiRec[e.prompt] === e.rec) add('ugoki', blen(b, 3.4), { burst: T.bursts.indexOf(b), k: i });
  });
  mainEnd = t;
  add('kansei', blen(finalB, T.kansei ? T.kansei + 2.6 : undefined) + 0.3, { burst: T.bursts.indexOf(finalB), k: ev.length - 1 });
  add('kazu', show ? 1.8 : 3.2, { k: ev.length - 1 });
}

// 4. カメラ（PC とスマホで別々）：変わった所が見えていなければ、上から4分の1の所に来るよう動かす
const cam = { pc: [], sp: [] };
for (const d of Object.keys(BOX)) {
  let c = 0;
  rows.forEach((r, i) => {
    const x = r[d], vh = BOX[d].vh, maxC = Math.max(0, x.h - vh);
    if (x.frac > VIS && x.y1 > x.y0) {
      const inView = x.y0 >= c + 30 && x.y1 <= c + vh - 30;
      if (!inView) c = x.y1 - x.y0 > vh * 0.7 ? x.y0 - vh * 0.08 : x.y0 - vh * 0.25;
    }
    c = Math.max(0, Math.min(maxC, c)); cam[d][i] = Math.round(c);
  });
}


// 画面の言葉（kotoba で上書きした文もふくむ）も伏せる。{tanomi} などの差しこみの印は、伏せる形に当たらないので残る
const fzK = makeFuseru(ST.fuseru || {});
const fzKotoba = Object.fromEntries(Object.entries(kotoba(ST)).map(([k, v]) => [k, typeof v === 'string' ? fzK(v) : v]));
const sourcePath = path.join(OUT, 'saigen.json');
const source = fs.existsSync(sourcePath) ? JSON.parse(fs.readFileSync(sourcePath,'utf8')) : {};
const recorded = !!(source.mismatch || source.differs?.length);
if (recorded) console.log('現在のファイルと記録に違いがあります。最後は記録上の状態として表示します');
if (ev[0].base && !ST.kotoba?.hajime) fzKotoba.hajime = ST.lang === 'en' ? 'How it changed' : 'ここまで変わる';
if (pv && !ST.kotoba?.hajime && !ev[0].base) fzKotoba.hajime = ST.lang === 'en' ? 'How it was built' : U.kind === 'blender' ? '3D作品ができるまで' : '作品ができるまで';
if (movie?.info.title) {
  movie.info.title = fzK(movie.info.title);
  if (!ST.kotoba?.hajime && !ev[0].base) fzKotoba.hajime = movie.info.title+'ができるまで';
}
if (pv && !ST.kotoba?.owari_4) fzKotoba.owari_4 = fzK(ST.lang==='en' ? 'Replayed from Claude Code history' : 'Claude Code の作業履歴から再現');
if (pv && !ST.kotoba?.owari_1 && !ST.kotoba?.owari_2) {
  fzKotoba.owari_1 = ST.lang==='en' ? 'About {fun} min of work' : '制作時間　約{fun}分';
  fzKotoba.owari_2 = ' /　'+ev.length+(ST.lang==='en' ? ' steps' : '工程');
}
const plan = {
  ...(pv ? {sizes} : {}),
  show, recorded, pv: movie?.info, lead: movie?.lead ?? cut?.lead ?? 0,
  chapters: show ? chapters(ev, seg, {...ST, chapters:movie?.labels ?? headings, kind:U.kind, entry:U.entry}, fzK) : [],
  W, H, fps: FPS, box: BOX, end: +t.toFixed(3), mainEnd: +mainEnd.toFixed(3), cps: Math.round(CPS),
  L: U.LD, file: ev[0].fileD, kind: U.kind || 'web', lang: ST.lang, T: fzKotoba, viewName: fzKotoba['view_' + (U.kind || 'web')],
  events: ev.map((e, i) => ({ k: i, sourceK:e.sourceK, pageD:e.page && fzK(e.page), rec: e.rec, prompt: e.prompt, file: e.file, fileD: e.fileD, kind: e.kind, at:e.at-(e.offset||0), offset:e.offset, size:e.size, n:e.n, chars: e.chars, cat: e.cat, label: e.label, lines: e.lines, del: e.del,
    ...Object.fromEntries(Object.keys(BOX).map(d => [d, { jpg: rows[i][d].jpg, h: rows[i][d].h, cam: cam[d][i], vis: rows[i][d].frac > VIS }])),
    base: e.base, warn: rows[i].warn, real: real[i] - real0 })),
  bursts: T.bursts.map(b => ({ rec: b.rec, final: b.final, pc: b.pc, sp: b.sp })),
  prompts: U.prompts.map(p => ({ i: p.i })),   // 頼みの文は入れない（上の帯の文は henshu2 が midashi.txt から入れる）
  recs: U.recs, realTotal: realEnd - real0, seg,
};
// 早回しの倍率は、ここで1回だけ決める（画面の数字とこの表示を同じにする）
plan.speed = Math.max(1, Math.round(plan.realTotal / 1000 / Math.max(0.1, plan.mainEnd - (movie?.info.buildStart ?? 2.5))));
fs.writeFileSync(path.join(OUT, 'plan2.json'), JSON.stringify(plan));
if (movie) {
  const {intro,build,play,hold,total} = movie.info;
  console.log('PV '+total+'コマ（冒頭 '+intro+'・制作 '+build+'・完成 '+play+'・余韻 '+hold+'）');
} else console.log(`動画 ${t.toFixed(1)}秒（本編 ${(mainEnd - 2.5).toFixed(1)}秒・${show ? '魅せる' : '記録'}）・場面 ${seg.length}・動いている画面 ${seg.filter(s => s.type === 'ugoki').length}`);
for (const s of seg) if ((s.type === 'add' || s.type === 'del') && rows[s.k].warn) console.log(`要確認 ${s.t0}〜${s.t1}秒（手 ${s.k}）`);
console.log(`実際の作業 ${(plan.realTotal / 60000).toFixed(1)}分 → 約${plan.speed}倍の早回し`);
