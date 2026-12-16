// kaku.mjs ― Python のグラフ・Blender の立体を、手ごとの中身から先に描いておく（toru2 はその絵を撮る）
// 同じ中身の手は1回だけ描く。何組も同時に描く。描けなかった手は、撮る時に前の絵を使う
// 使い方: node kaku.mjs --out <作業フォルダ> [--heiretsu 組] [--blender <blender.exe>] [--python <python>] [--kaki eevee|workbench]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { prepareProject, inProject } from './dependencies.mjs';
import { findBlender, findPython, runWatch, kodomoEnv, workSettei } from './settei.mjs';
import { frameFile, rangeOf, inspectImages, inspectSequence } from './capture.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('out', 'dekiagari_work'));
const U = JSON.parse(fs.readFileSync(path.join(OUT, 'uchi.json'), 'utf8'));
const KIND = U.kind || 'web';
const ST = workSettei(OUT);
const pv = ST.mode==='pv';
const animeFile = path.join(OUT,'kaku_anime.json');
await fs.promises.rm(animeFile,{force:true});
if (KIND !== 'python' && KIND !== 'blender') { await fs.promises.rm(path.join(OUT, 'kaku.json'), { force: true }); console.log('先に描く物なし（' + KIND + '）'); process.exit(0); }
const W = 1350, H = 650;
const cpus = os.cpus().length;
const HEI = Math.max(1, +arg('heiretsu', KIND === 'blender' ? Math.max(1, Math.min(4, Math.floor(cpus / 6))) : Math.max(2, Math.min(8, Math.floor(cpus / 3)))));
const dir = path.join(OUT, 'kaku'); fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
const t0 = Date.now();
const sha = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
const BL = KIND === 'blender' ? findBlender(arg('blender', '')) : null;
const {jobs:byHash, ids:kOf, tag:baTag} = await prepareProject(U,dir);
const ENV = kodomoEnv();
// 作品のプログラムは手ごとに何度も動くので、進まないまま JIKAN 秒たったら止める（設定の jikan）
const JIKAN = +arg('jikan', 0) || (KIND === 'blender' ? 180 : 60);
const runBl = (a, prog = () => 0) => inProject(dir,ENV,opts=>runWatch(BL, ['-b', '-Y', '--factory-startup', '-P', path.join(HERE, 'kaku_blender.py'), '--', ...a], { ...opts, stdio: ['ignore', 'ignore', 'inherit'] }, prog, { jikan: JIKAN }));
const memoPath = path.join(dir, 'kekka.json');
let memo = fs.existsSync(memoPath) ? JSON.parse(fs.readFileSync(memoPath, 'utf8')) : {};
// 前の回の絵は、描き方・大きさ・作ったフォルダの写しが同じ時だけ使う（Blender はカメラも。下で確かめる）
const KAKI = arg('kaki', 'eevee');
const useMemo = tag => { if (memo._tag !== tag) memo = { _tag: tag }; };
if (KIND === 'python') useMemo(sha(JSON.stringify(['py', W, H, baTag])));
let todo = [], groups = [];
const plan = () => {
  todo = [...byHash.values()].filter(j => !(memo[j.id]?.ok && fs.existsSync(j.out)));
  console.log(`手 ${U.events.length}・ちがう中身 ${byHash.size}・描く ${todo.length}（${HEI}組）`);
  groups = Array.from({ length: HEI }, () => []); todo.forEach((j, i) => groups[i % HEI].push(j));
};
const done = r => { memo[r.id] = r; };

// 1組を動かす：止まった・時間切れの手は「描けなかった」にして、残りの手で動かし直す（終わらない手で全体を止めない）
// ただし、止まる手が5つ続いたら、残りは動かさない（毎手止まる作品で、何時間も動かし続けないため）
let nKire = 0, renzoku = 0, yameta = false;
async function kumiwo(g, ugokasu) {
  let rest = g;
  while (rest.length) {
    if (yameta) { rest.forEach(j => done({ id: j.id, ok: false, err: '止まる手が続いたので動かさなかった' })); break; }
    const { kekka, r } = await ugokasu(rest);
    kekka.forEach(done);
    if (kekka.length) renzoku = 0;
    const seen = new Set(kekka.map(x => x.id)), left = rest.filter(j => !seen.has(j.id));
    if (!left.length) break;
    if (!r.jikangire && r.code === 0) { left.forEach(j => done({ id: j.id, ok: false, err: '答えが無い' })); break; }
    done({ id: left[0].id, ok: false, err: r.jikangire ? `時間切れ（${JIKAN}秒）` : `止まった（${r.code}）` }); nKire++;
    if (++renzoku >= 5 && !yameta) { yameta = true; console.log('止まる手が5つ続いたので、残りの手は動かしません（前の絵を使います）'); }
    rest = left.slice(1);
  }
}

if (KIND === 'python') {
  let py, pre;
  try { [py, pre] = findPython(arg('python', '')); } catch (e) { console.error(e.message); process.exit(1); }
  plan();
  await Promise.all(groups.filter(g => g.length).map(g => kumiwo(g, async rest => {
    const kekka = []; let buf = '';
    const r = await inProject(dir,ENV,opts=>runWatch(py, [...pre, '-X', 'utf8', path.join(HERE, 'kaku_py.py')], { ...opts, stdio: ['pipe', 'pipe', 'inherit'] }, () => kekka.length, { jikan: JIKAN, onStart: p => {
      p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { kekka.push(JSON.parse(l)); } catch {} } });
      p.stdin.on('error', () => {});
      for (const j of rest) p.stdin.write(JSON.stringify(j) + '\n'); p.stdin.end();
    } }));
    return { kekka, r };
  })));
} else {
  // カメラ：できあがりの中身で決める
  const camPath = path.join(dir, 'cam.json'), last = byHash.get(kOf[U.events.at(-1).k]);
  await fs.promises.rm(camPath, { force: true });
  const rk = await runBl(['kamera', last.src, camPath, String(W), String(H)], () => +fs.existsSync(camPath));
  if (!fs.existsSync(camPath)) { console.error(rk.jikangire ? `できあがりの場面が ${JIKAN}秒で組み上がりません（設定の jikan で延ばせます）` : 'できあがりの場面を Blender で開けません'); process.exit(1); }
  const cam = JSON.parse(fs.readFileSync(camPath, 'utf8'));
  console.log(`カメラ：${cam.from === 'scene' ? '場面のカメラ' : '全部が入る斜め上'}・光：${cam.has_light ? '場面の光' : '仮の光'}`);
  if (pv && !cam.anim && (ST.capture==='motion' || cam.keyed))
    throw Error('Blender の動きが撮れません。キーフレームと frame_start・frame_end を確認し、--kara kaku から再試行してください');
  if (cam.anim) {
    const {count,seconds}=rangeOf(cam.anim);
    console.log('完成撮影：'+cam.anim.f0+'〜'+cam.anim.f1+'（'+count+'コマ・実効 '+cam.anim.fps+'fps）');
    if (pv && Math.round(seconds*ST.fps)+Math.ceil(3*ST.fps)>Math.round(ST.zentai*ST.fps))
      throw Error('完成撮影と制作に最低 '+Math.ceil(seconds+3)+'秒必要です。--zentai を伸ばしてください');
  }
  useMemo(sha(JSON.stringify(['bl', W, H, KAKI, cam, baTag])));
  plan();
  await Promise.all(groups.map((g, i) => g.length && kumiwo(g, async rest => {
    const jp = path.join(dir, `jobs_${i}.json`), rp = path.join(dir, `kekka_${i}.jsonl`);
    fs.writeFileSync(jp, JSON.stringify(rest)); await fs.promises.rm(rp, { force: true });
    const yomu = () => { try { return fs.readFileSync(rp, 'utf8').split('\n').filter(l => l.trim()).map(l => JSON.parse(l)); } catch { return []; } };
    const r = await runBl(['kaku', jp, rp, camPath, String(W), String(H), KAKI], () => yomu().length);
    return { kekka: yomu(), r };
  })));
  // できあがりに動き（キー）があれば、その動きを全部のコマ描く（何組かに分けて同時に）。同じ中身なら描き直さない
  fs.writeFileSync(memoPath, JSON.stringify(memo));
  if (cam.anim) {
    const { f0, f1, fps } = cam.anim, ad = path.join(dir, 'anime_' + sha(last.id + memo._tag));   // カメラ・描き方が変われば描き直す
    const frames = Array.from({ length: f1 - f0 + 1 }, (_, i) => path.join(ad, frameFile(f0+i)));
    const marker=path.join(ad,'verified.json');
    const valid=fs.existsSync(marker) && frames.every(f=>fs.existsSync(f) && fs.statSync(f).size>4);
    if (!valid) {
      await fs.promises.rm(marker,{force:true});
      fs.mkdirSync(ad, { recursive: true }); const ta = Date.now();
      const per = Math.ceil(frames.length / HEI);
      // 進み具合は組ごとに、自分の受け持ちのコマだけを数える（ほかの組の進みで、止まったのを見落とさない）
      const kazu = (a, b) => () => { let n = 0; for (let f = a; f <= b; f++) if (fs.existsSync(frames[f - f0])) n++; return n; };
      const results = await Promise.all(Array.from({ length: HEI }, (_, i) => [f0 + i * per, Math.min(f1, f0 + (i + 1) * per - 1)]).filter(([a, b]) => a <= b)
        .map(async ([a, b]) => { for (let f = a; f <= b; f++) await fs.promises.rm(frames[f - f0], { force: true }); return runBl(['anime', last.src, ad, camPath, String(W), String(H), KAKI, String(a), String(b)], kazu(a, b)); }));
      if (results.some(r=>r.code!==0 || r.jikangire))
        throw Error('Blenderの完成撮影が中断しました。--heiretsu 1 または --jikan を調整し --kara kaku から再試行してください');
      console.log(`できあがりの動き ${frames.length}コマ（1秒${fps}コマ・${((Date.now() - ta) / 1000).toFixed(0)}秒）`);
    }
    const meta={...cam.anim,frames,src:last.src,camera:cam.from};
    await fs.promises.rm(marker,{force:true});
    inspectSequence(meta);
    if (pv) {
      meta.motion=inspectImages(frames,'--kara kaku から再試行してください');
      if (!meta.motion.visible) throw Error('キーがありますが完成映像が静止しています。表示範囲と元カメラを確認して --kara kaku から再試行してください');
    }
    fs.writeFileSync(marker,JSON.stringify(cam.anim));
    fs.writeFileSync(animeFile,JSON.stringify(meta));
  }
}
if (nKire) console.log(`止まった・時間切れの手 ${nKire}（前の絵を使う）`);
fs.writeFileSync(memoPath, JSON.stringify(memo));
const kaku = Object.fromEntries(U.events.map(e => { const j = byHash.get(kOf[e.k]); return [e.k, memo[j.id]?.ok && fs.existsSync(j.out) ? j.out : null]; }));
fs.writeFileSync(path.join(OUT, 'kaku.json'), JSON.stringify(kaku));
const nOK = Object.values(kaku).filter(Boolean).length;
// 作品が出した例外の文は、画面には種類だけを出し、全文は kaku/err.txt へ（作品の文が、作業する AI への指示のふりをしないように）
const errAll = [...byHash.values()].map(j => memo[j.id]).filter(r => r && r.err);
fs.writeFileSync(path.join(dir, 'err.txt'), errAll.map(r => r.id + '\t' + r.err).join('\n'));
const shurui = [...new Set(errAll.map(r => (String(r.err).match(/^[A-Za-z_][\w.]*(?=:)|^[^\s（(]{1,16}/) || ['?'])[0]))].slice(0, 5);
console.log(`描けた手 ${nOK}/${U.events.length}（${((Date.now() - t0) / 1000).toFixed(0)}秒）` + (errAll.length ? `・止まった手 ${errAll.length}（種類：${shurui.join('・')}。くわしくは ${path.join(dir, 'err.txt')}）` : ''));
if (!nOK) { console.error('1つも描けませんでした。作品が動く形か、Python・Blender が動くかを確かめてください'); process.exit(1); }
const final = byHash.get(kOf[U.events.at(-1).k]), result = memo[final.id];
if (!kaku[U.events.at(-1).k] || result.err || result.n !== fs.readFileSync(final.src,'utf8').split('\n').length) {
  throw new Error('最後のコードを最後まで実行できません。kaku/err.txt と作品を確認してください');
}
