// mawasu.mjs ― --mawaru のとき：動画の1コマずつ、なめらかに回るカメラで描き直す（Blender と、three.js のページ）
// 作っている間は、そのコマで見えている場面（前の手・今の手）を、そのコマの角度で描く。形が変わる所は、同じ角度で描いた前と今の2枚を stage2 が重ねて溶かす（--toke 秒）。
// できあがりの動きも、同じ角度の続きで描く。回るのは、打ち始めから動画の終わりまで（--made kansei なら、できあがりの頭まで）。最後は角度 0＝作品のカメラで止まる。
// 何周もするときは --mawaru 1080（3周）のように、度で書く。
// three.js は、ページが import map で読んでいる 'three' のカメラだけを外から回す（ページのコードは変えない。utsushi.mjs の ORBIT）
// 使い方: node mawasu.mjs --out <作業フォルダ> --mawaru 1080 [--made owari|kansei] [--heiretsu 組] [--blender <blender.exe>] [--kaki eevee|workbench] [--toke 0.28]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inProject } from './dependencies.mjs';
import crypto from 'node:crypto';
import { findBlender, runWatch, kodomoEnv } from './settei.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('out', 'dekiagari_work'));
const planP = path.join(OUT, 'plan2.json'), P = JSON.parse(fs.readFileSync(planP, 'utf8'));
const M = +arg('mawaru', 0), WEB = P.kind === 'web';
if (!M || !(WEB || P.kind === 'blender')) { delete P.mawasu; fs.writeFileSync(planP, JSON.stringify(P)); console.log('カメラは回さない'); process.exit(0); }
const U = JSON.parse(fs.readFileSync(path.join(OUT, 'uchi.json'), 'utf8'));
const dir = path.join(OUT, WEB ? 'toru2' : 'kaku'), md = path.join(dir, 'mawasu'); fs.mkdirSync(md, { recursive: true });
const FPS = P.fps, TOKE = +arg('toke', 0.28), KAKI = arg('kaki', 'eevee');
// 前の回に描いた絵は、手の中身・カメラ・描き方・撮った大きさが同じ時だけ使う（ちがえば消して描き直す）
{
  const yomu = f => { try { return fs.readFileSync(path.join(OUT, f)); } catch { return ''; } };
  const tag = crypto.createHash('sha1').update(yomu('uchi.json')).update(yomu(WEB ? 'toru2.json' : 'kaku/cam.json')).update(WEB ? '' : yomu('kaku/deps.json')).update(KAKI).update(String(P.show)).digest('hex');
  const tp = path.join(md, '_tag.txt');
  if ((fs.existsSync(tp) ? fs.readFileSync(tp, 'utf8') : '') !== tag) { await fs.promises.rm(md, { recursive: true, force: true }); fs.mkdirSync(md, { recursive: true }); fs.writeFileSync(tp, tag); }
}
const HEI = Math.max(1, +arg('heiretsu', Math.max(1, Math.min(4, Math.floor(os.cpus().length / 6)))));
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const t0 = Date.now();

// 手ごとの場面：絵が変わった手（vis）は新しい場面、変わらない手は前の手と同じ場面（同じ絵になる）
// Blender は描いた中身の名前（kaku.json）、web は撮った手の番号（描けなかった手は、前の手の絵＝その手のページ）
const K = WEB ? null : JSON.parse(fs.readFileSync(path.join(OUT, 'kaku.json'), 'utf8'));
// Blender の止まった場面（キーが無い）は、できあがりも止め絵として回す（動きのコマは無い）
const ANIME = !WEB && fs.existsSync(path.join(OUT, 'kaku_anime.json'));
const JIKAN = +arg('jikan', 0) || 180;
const keyOf = i => WEB ? (P.events[i].pc && P.events[i].pc.jpg ? String(+path.basename(P.events[i].pc.jpg).match(/(\d+)\.jpg$/)[1]) : null)
  : (K[U.events[i].k] ? path.basename(K[U.events[i].k], '.png') : null);
const st = []; let cur = null;
P.events.forEach((e, i) => { const s = keyOf(i); if (s && (e.pc.vis || cur === null)) cur = s; st.push(cur); });

// 角度：打ち始めで −M、終わりで 0。はじめの1.5秒で速くなり、途中はずっと同じ速さ、最後の1.5秒でゆっくり止まる
const first = P.seg.find(s => s.type === 'add' || s.type === 'del' || s.type === 'tanomi'), ks = P.seg.find(s => s.type === 'kansei');
const tA = first.t0, tE = arg('made', 'owari') === 'kansei' && ks ? ks.t0 : P.end;
const RAMP = Math.min(0.3, 1.5 / Math.max(1e-6, tE - tA));
const ease = u => { const v = 1 / (1 - RAMP); return u < RAMP ? v * u * u / (2 * RAMP) : u > 1 - RAMP ? 1 - v * (1 - u) ** 2 / (2 * RAMP) : v * (u - RAMP / 2); };
const yawAt = t => +(-M * (1 - ease(clamp((t - tA) / (tE - tA))))).toFixed(3);

// コマごとに、見える2枚（下＝前の手・上＝今の手）を決める。stage2.html の screens / burst と同じ決め方
const need = new Map(), A = [], B = [], ugoki = [];   // ugoki：できあがりの動きのコマ（中身の時刻・角度・出す所）
const want = (s, t) => {
  if (!s) return null; const yaw = yawAt(t), out = path.join(md, `${s}_${yaw.toFixed(3)}.jpg`);
  if (!need.has(s)) need.set(s, new Map()); need.get(s).set(out, yaw); return out;
};
const burstOf = S => P.bursts[S.burst ?? (ks && ks.burst)];
const f0 = Math.ceil(tA * FPS), f1 = Math.ceil(tE * FPS);
for (let f = f0; f < f1; f++) {
  const t = f / FPS, S = P.seg.find(s => t >= s.t0 && t < s.t1) || P.seg.at(-1);
  let a = null, b = null;
  if (S.type === 'tanomi') b = S.k - 1 >= 0 ? st[S.k - 1] : null;
  else if (S.type === 'add' || S.type === 'del') {
    const lt = t - S.t0, D = S.t1 - S.t0, e = P.events[S.k];
    const typEnd = S.typEnd ?? (S.type === 'del' ? D * 0.65 : Math.max(D * 0.5, D - ((e.pc.vis || (e.sp && e.sp.vis)) ? 0.28 : 0.04)));
    const sw = clamp((lt - typEnd) / Math.max(0.04, Math.min(TOKE, D - typEnd)));
    if (sw < 1) a = S.k > 0 ? st[S.k - 1] : null;
    if (sw > 0 || e.base) b = st[S.k];
  } else if ((S.type === 'kansei' || S.type === 'kazu') && burstOf(S) && burstOf(S).pc && (WEB || ANIME)) {
    // できあがりの動き：stage2 と同じく、その時刻までに撮った（描いた）コマの中身を、このコマの角度で描き直す
    const fr = burstOf(S).pc, lt = S.type === 'kazu' ? 99 : t - S.t0; let j = 0; while (j + 1 < fr.length && fr[j + 1].t <= lt) j++;
    const out = path.join(md, `ugoki_${String(f).padStart(5, '0')}.jpg`);
    ugoki.push({ out, yaw: yawAt(t), tau: fr[j].t, frame: +path.basename(fr[j].jpg).match(/(\d+)\.jpg$/)[1] });
    A.push(null); B.push(out); continue;
  } else b = S.type === 'ugoki' ? st[S.k] : st.at(-1);
  A.push(want(a, t)); B.push(want(b, t));
}

// 前に描いた絵のうち、もう使わない物を消す（できあがりのコマは毎回描き直す）
const keep = new Set([...need.values()].flatMap(m => [...m.keys()]));
for (const f of fs.readdirSync(md)) if (f !== '_tag.txt' && !keep.has(path.join(md, f))) await fs.promises.rm(path.join(md, f), { force: true });
let nDraw = 0, nMawaranai = 0;

if (!WEB) {
  // Blender：場面ごとに、まだ無い角度だけ。1つの場面のコマが多い時は分けて、組ごとのコマ数をそろえる
  const camPath = path.join(dir, 'cam.json'), W = 1350, H = 650;
  const BL = findBlender(arg('blender', ''));
  if (P.show && !Object.hasOwn(JSON.parse(fs.readFileSync(camPath,'utf8')), 'orbit_back'))
    console.log('以前の撮影データです。回転時の画角補正を使うには --kara kaku から作り直してください');
  const jobs = [];
  for (const [s, m] of need) {
    const fr = [...m].filter(([out]) => !fs.existsSync(out)).map(([out, yaw]) => ({ out, yaw }));
    for (let i = 0; i < fr.length; i += 40) jobs.push({ src: path.join(dir, 'src', s + '.py'), fit: P.show, frames: fr.slice(i, i + 40) });
  }
  if (ugoki.length) {   // できあがりの動き：kaku.mjs が描いたのと同じ中身（anime_<名前>）を、場面のカメラの動きに角度を足して
    // 描いた中身は kaku_anime.json の src（フォルダの名前は、カメラ・描き方もふくめた印なので、中身の名前ではない）
    const ka = JSON.parse(fs.readFileSync(path.join(OUT, 'kaku_anime.json'), 'utf8'));
    if (!ka.src || !fs.existsSync(ka.src)) { console.error('できあがりの動きの中身が見つかりません。--kara kaku から作り直してください'); process.exit(1); }
    for (let i = 0; i < ugoki.length; i += 40) jobs.push({ src: ka.src, anime: true, fit: P.show, frames: ugoki.slice(i, i + 40).map(u => ({ out: u.out, yaw: u.yaw, frame: u.frame })) });
  }
  nDraw = jobs.reduce((a, j) => a + j.frames.length, 0);
  const groups = Array.from({ length: HEI }, () => ({ n: 0, jobs: [] }));
  for (const j of jobs.sort((x, y) => y.frames.length - x.frames.length)) { const g = groups.reduce((a, b) => b.n < a.n ? b : a); g.jobs.push(j); g.n += j.frames.length; }
  if (!fs.existsSync(path.join(dir,'deps.json'))) throw new Error('依存ファイルの記録がありません。--kara kaku から再開してください');
  const env = kodomoEnv();
  // 進み具合は組ごとに、自分の受け持ちの絵だけを数える（ほかの組の進みで、止まったのを見落とさない）
  const kazu = g => { const outs = g.jobs.flatMap(j => j.frames.map(f => f.out)); return () => outs.filter(f => fs.existsSync(f)).length; };
  const rs = await Promise.all(groups.filter(g => g.jobs.length).map((g, i) => {
    const jp = path.join(dir, `mawasu_${i}.json`); fs.writeFileSync(jp, JSON.stringify(g.jobs));
    return inProject(dir,env,opts=>runWatch(BL, ['-b', '-Y', '--factory-startup', '-P', path.join(HERE, 'kaku_blender.py'), '--', 'mawasu', jp, camPath, String(W), String(H), KAKI], { ...opts, stdio: ['ignore', 'ignore', 'inherit'] }, kazu(g), { jikan: JIKAN }));
  }));
  const nai = [...A, ...B].filter(f => f && !fs.existsSync(f));
  if (nai.length) { console.error(`カメラを回した絵が ${nai.length}枚描けませんでした${rs.some(r => r.jikangire) ? `（${JIKAN}秒進まず止めた）` : ''}。mawaru を 0 にすると回さずに作れます`); process.exit(1); }
} else {
  // three.js：撮った時と同じページを開き、外からカメラを回して撮る（PC の画面だけ。スマホの画面は作品のカメラのまま）
  const { openChrome } = await import('./cdp.mjs');
  const { serve, SHIM, ORBIT } = await import('./utsushi.mjs');
  const SV = await serve(U, U.moto, {});
  const T2 = JSON.parse(fs.readFileSync(path.join(OUT, 'toru2.json'), 'utf8'));
  const DEV = { ...T2.dev.pc, mobile: false };   // 撮った時と同じ大きさ
  const open = async moving => {
    const c = await openChrome({ ...DEV, offline: process.argv.includes('--offline') });
    await c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: moving ? 'no-preference' : 'reduce' }] });
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: SHIM });
    return c;
  };
  const load = async (c, k) => {
    await c.goto(SV.url(+k), 900);
    await c.eval('document.fonts ? document.fonts.ready.then(() => 1) : 1').catch(() => 0);
    const ok = (await c.eval(ORBIT).catch(() => false)) === true;   // まだ three を読んでいない手（ページの頭だけ など）は、回す物がないので、そのまま撮る
    await c.eval('window.__dkAdvance && __dkAdvance(0.001, 1e6)').catch(() => 0);   // 時計はほとんど進めずに、1回描かせる
    return ok;
  };
  const shot = async (c, out) => { const r = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); fs.writeFileSync(out, Buffer.from(r.data, 'base64')); };
  // 回す中心は、できあがりのページで決める（Blender の cam.json と同じ考え）。できあがりの動きは、時計を止めたまま中身の時刻へ進めて撮る
  const finalK = st.at(-1);
  const c0 = await open(true);
  if (!(await load(c0, finalK))) {   // three を import map で読むページでなければ、回さずに作る（止めない）
    c0.close(); SV.close(); delete P.mawasu; fs.writeFileSync(planP, JSON.stringify(P));
    console.log('このページはカメラを回せません（回せるのは、three を import map で読む three.js のページだけ）。回さずに作ります');
    process.exit(0);
  }
  const pivot = await c0.eval('__dkPivot()');
  let now = 0;
  for (const u of ugoki) {
    const d = u.tau - now;
    await c0.eval(`__dkOrbitSet(${u.yaw}, ${JSON.stringify(pivot)})`);
    if (d > 1e-6) { await c0.eval(`__dkAdvance(${d * 1000 * 0.999}, ${1 / d})`); now = u.tau; }   // ちょうど1歩で中身の時刻へ
    else await c0.eval('__dkAdvance(0.001, 1e6)');
    await shot(c0, u.out);
  }
  c0.close();
  // 作っている間の場面：組に分けて、場面ごとに1回開き、角度だけ変えて撮る
  const todo = [...need].map(([s, m]) => ({ s, fr: [...m].filter(([out]) => !fs.existsSync(out)) })).filter(x => x.fr.length);
  const groups = Array.from({ length: HEI }, () => ({ n: 0, list: [] }));
  for (const x of todo.sort((p, q) => q.fr.length - p.fr.length)) { const g = groups.reduce((a, b) => b.n < a.n ? b : a); g.list.push(x); g.n += x.fr.length; }
  await Promise.all(groups.filter(g => g.list.length).map(async g => {
    let c = await open(false);
    for (const x of g.list) {
      for (let tries = 0; ; tries++) {   // 詰まったら Chrome を開き直して1回だけやり直す
        try {
          const ok = await load(c, x.s); if (!ok) nMawaranai++;
          for (const [out, yaw] of x.fr) { if (ok) await c.eval(`__dkOrbitSet(${yaw}, ${JSON.stringify(pivot)}); __dkAdvance(0.001, 1e6)`); await shot(c, out); }
          break;
        } catch (err) { c.close(); c = await open(false); if (tries >= 1) throw err; }
      }
    }
    c.close();
  }));
  SV.close();
  nDraw = ugoki.length + todo.reduce((a, x) => a + x.fr.length, 0);
}
const miss = [...keep, ...ugoki.map(u => u.out)].filter(f => !fs.existsSync(f)).length;
if (miss) { console.error(`描けなかったコマ ${miss}`); process.exit(1); }
P.mawasu = { f0, fade: TOKE, A, B };
fs.writeFileSync(planP, JSON.stringify(P));
if (WEB && nMawaranai) console.log(`three を読む前の手 ${nMawaranai}（回さずに撮った）`);
console.log(`カメラ ${M}度（${+(M / 360).toFixed(2)}周）回る・${(tE - tA).toFixed(1)}秒で・コマ ${f1 - f0}（できあがりの動き ${ugoki.length}）・場面 ${need.size}・描いた ${nDraw}枚（${((Date.now() - t0) / 1000).toFixed(0)}秒）`);
