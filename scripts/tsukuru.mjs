// tsukuru.mjs ― 「出来上がっていく動画」を1回で作る入口。記録を読む → 打つ手に分ける → 画面を撮る → 時間割 → 書き出し、を順に動かし、段ごとの時間を出す
// 使い方: node tsukuru.mjs --moto <作ったフォルダ> [--entry index.html] [--out <作業フォルダ>] [--mp4 <出力.mp4>] [--settei <設定.json>] [--kara <段>]
//   設定は settei.json（初めの値）→ dekiagari.json（作ったフォルダ・今いるフォルダ・作業フォルダの順に探す）→ --名前 の順に上書き。項目は README の表
//   --entry：見せるファイル。.html（ブラウザ）・.svg・.mmd（Mermaid）・.dot（Graphviz）・.py（matplotlib か Blender の bpy）
//   --kiroku：Claude Code の記録のフォルダ（なければ ~/.claude/projects の全部から、このフォルダに触れた記録だけ探す）
//   --out：なければ ~/dekiagari/<作ったフォルダの名前>（同じ名前の別のフォルダの物があれば、名前のあとに -<6字>）
//   --mp4：なければ <out>/dekiagari.mp4。このスキルが書いたのでないファイルは上書きしない（--uwagaki で上書き）
//   --kara：その段から作り直す（saigen・uchi・kaku・toru・kumitate・mawasu・henshu）。上の帯の文（<out>/midashi.txt）を書きかえたら --kara kumitate
//   .py の作品：書きかけの版ごとに作品の Python を動かす。危ない形の行（ほかのプログラムを動かす・ネット・ファイルを消す など）があれば、
//     一覧を出して止まる。中身を読んでよければ --ugokasu を付けて動かす。--shitami は一覧を出すだけ（何も動かさない）
//     --ugokasu はコマンドでだけ受け取る（設定ファイルに書いても効かない）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadSettei, findBlender, findPython, checkFfmpeg, isBpy, naka, jitai } from './settei.mjs';
import { findChrome } from './cdp.mjs';
import { makeFuseru } from './fuseru.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const get = k => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : undefined; };
const has = k => argv.includes('--' + k);
const dame = m => { console.error(m); process.exit(1); };
if (!get('moto')) dame('--moto <作ったフォルダ> が要ります');
const MOTO = path.resolve(get('moto'));
if (!fs.existsSync(MOTO) || !fs.statSync(MOTO).isDirectory()) dame('作ったフォルダがありません: ' + MOTO);
const MOTO_R = jitai(MOTO);
const name = path.basename(MOTO);
// まだ無い場所も、あるところまでの本当の場所（リンクをたどった先）で比べる
const jitaiMada = p => { let a = path.resolve(p), rest = []; while (!fs.existsSync(a) && path.dirname(a) !== a) { rest.unshift(path.basename(a)); a = path.dirname(a); } return path.join(jitai(a), ...rest); };

// 作業フォルダ：このスキルの印（.dekiagari-work.json）があるか、空のフォルダだけを使う（段ごとに中のフォルダを消して作り直すため）
const SHIRUSHI = '.dekiagari-work.json';
const shirushi = d => { try { return JSON.parse(fs.readFileSync(path.join(d, SHIRUSHI), 'utf8')); } catch { return null; } };
const kara0 = d => !fs.existsSync(d) || (fs.statSync(d).isDirectory() && fs.readdirSync(d).length === 0);
const tsukaeru = d => { const s = shirushi(d); return s ? s.moto === MOTO_R : kara0(d); };
let OUT;
if (get('out')) {
  OUT = path.resolve(get('out'));
  if (!tsukaeru(OUT)) {
    const s = shirushi(OUT);
    dame(s ? `作業フォルダ ${OUT} は、別のフォルダ（${s.moto}）の作業に使っています。別の --out にしてください`
      : `作業フォルダ ${OUT} に、このスキルの物でないファイルがあります。空のフォルダか、まだ無い場所を --out にしてください`);
  }
} else {
  const base = path.join(os.homedir(), 'dekiagari', name);
  const alt = base + '-' + crypto.createHash('sha256').update(MOTO_R).digest('hex').slice(0, 6);
  OUT = tsukaeru(base) ? base : tsukaeru(alt) ? alt : dame(`作業フォルダ ${base}・${alt} がどちらも使えません。--out で場所を教えてください`);
  if (OUT === alt) console.log(`作業フォルダ ${base} はほかの物が使っているので、${alt} にします`);
}
const OUT_R = jitaiMada(OUT);
if (naka(OUT_R, MOTO_R) || naka(MOTO_R, OUT_R)) dame(`作業フォルダ（${OUT}）と作ったフォルダ（${MOTO}）は、片方がもう片方の中にあってはいけません`);

const { settei: S0, from, chui } = loadSettei({ file: get('settei'), moto: MOTO, out: OUT });
for (const c of chui) console.log('！ ' + c);
// コマンドの --名前 は、設定ファイルより優先
const S = { ...S0 };
for (const k of Object.keys(S0)) {
  const v = get(k); if (v === undefined) continue;
  if (S0[k] && typeof S0[k] === 'object') {   // fuseru・kotoba：コマンドでは JSON で書く（--kotoba '{"kansei":"できた"}'）。中の項目ごとに上書き
    let o; try { o = JSON.parse(v); } catch { dame(`--${k} は JSON で書いてください（例 --${k} '{"…": …}'）。設定ファイルに書くのが楽です`); }
    if (!o || typeof o !== 'object' || Array.isArray(o)) dame(`--${k} は { } でくくった JSON にしてください`);
    S[k] = { ...S0[k], ...o }; continue;
  }
  S[k] = typeof S0[k] === 'number' ? +v : typeof S0[k] === 'boolean' ? !/^(0|false|no|off)$/i.test(v) : v;
}
// 数の設定は、使える範囲かを先に確かめる（おかしな値で途中の段が止まったり、何時間も動いたりしないように）
const HANI = { fps: [1, 120], crf: [0, 51], nagasa: [0, 3600], zentai: [0, 3600], ugoki_byo: [0, 120], kansei: [0, 120], mawaru: [0, 1080],
  gyou: [1, 10000], maxte: [1, 100000], tesuu: [1, 100000], tomete: [0, 120], matsu: [0, 30000], jikan: [0, 3600] };
for (const [k, [lo, hi]] of Object.entries(HANI)) {
  if (S[k] === undefined || S[k] === null || S[k] === '') continue;
  const n = +S[k];
  if (!Number.isFinite(n) || n < lo || n > hi) dame(`設定 ${k} の値 ${S[k]} は使えません（${lo}〜${hi}）`);
}
if (S.lang && !['ja', 'en'].includes(S.lang)) dame(`設定 lang は ja か en にしてください（いまは ${S.lang}）`);
if (!['linked','all'].includes(S.scope)) dame('scope は linked か all にしてください');
if (!['kiroku', 'miseru'].includes(S.mode)) dame('設定 mode は kiroku か miseru にしてください');
if (!S.chapters || Array.isArray(S.chapters) || typeof S.chapters !== 'object' ||
    Object.entries(S.chapters).some(([k,v]) => !/^(0|[1-9]\d*)$/.test(k) || typeof v !== 'string' || !v.trim()))
  dame('chapters は {"0":"見出し"} のように手の番号と文で書いてください');
if (S.made && !['owari', 'kansei'].includes(S.made)) dame(`設定 made は owari か kansei にしてください（いまは ${S.made}）`);
if (S.kaki && !['eevee', 'workbench'].includes(String(S.kaki).toLowerCase())) dame(`設定 kaki は eevee か workbench にしてください（いまは ${S.kaki}）`);
delete S.ugokasu; delete S.uwagaki;   // 動かしてよい・上書きしてよい、はコマンドでだけ受け取る
if (has('nosumaho')) S.sumaho = false;
if (has('offline')) S.offline = true;
const OFF = S.offline ? ['--offline'] : [];
// 前の名前も読む（kansei → ugoki_byo）
if (S.kansei !== undefined && S0.ugoki_byo === S.ugoki_byo) S.ugoki_byo = +S.kansei;
if (get('kansei') !== undefined) S.ugoki_byo = +get('kansei');

// 見せるファイル：作ったフォルダの中の、/ でつないだ名前にそろえる（記録の名前と同じ形）
const entryIn = get('entry') || 'index.html';
const ePath = path.resolve(MOTO, entryIn);
const entry = path.relative(MOTO, ePath).split(path.sep).join('/');
if (!entry || entry.startsWith('..') || path.isAbsolute(entry)) dame('--entry は、作ったフォルダの中のファイルにしてください: ' + entryIn);
if (entry.split('/').some(x => x.startsWith('.'))) dame('点で始まる名前のファイル・フォルダは見せられません: ' + entry);
if (!fs.existsSync(ePath)) {
  const kouho = fs.readdirSync(MOTO).filter(f => /\.(html?|svg|mmd|dot|py)$/i.test(f));
  dame(`見せるファイルがありません：${ePath}` + (kouho.length ? `\n--entry に次のどれかを書いてください：${kouho.join('・')}` : ''));
}
const eText = fs.readFileSync(ePath, 'utf8');
const KIND = /\.py$/i.test(entry) ? (isBpy(eText) ? 'blender' : 'python') : 'web';

// 書き出す動画：このスキルが前に書いた物（印に残した大きさと時刻が同じ）でなければ、上書きしない
const MP4 = path.resolve(get('mp4') || path.join(OUT, 'dekiagari.mp4'));
if (!/\.mp4$/i.test(MP4)) dame('--mp4 は .mp4 の名前にしてください: ' + MP4);
const kakiMp4 = () => (shirushi(OUT)?.mp4 || []);
if (fs.existsSync(MP4) && !has('uwagaki')) {
  const st = fs.statSync(MP4), mae = kakiMp4().find(m => m.p === jitai(MP4));
  if (!mae || mae.size !== st.size || Math.abs(mae.mtime - st.mtimeMs) > 2) dame(`${MP4} はもうあります（このスキルが書いた物ではありません）。上書きしてよければ --uwagaki を付けてください`);
}
if (naka(jitaiMada(MP4), MOTO_R)) console.log('！ 動画を作ったフォルダの中に書き出します（次に作る時、記録に無いファイルとして扱われます）');

const kara = get('kara');
const DAN0 = ['saigen', 'uchi', 'kaku', 'toru2', 'kumitate2', 'mawasu', 'henshu2'];
const start = kara ? DAN0.findIndex(d => d.startsWith(kara)) : 0;
if (kara && start < 0) dame('--kara の段の名前が違います：' + DAN0.map(d => d.replace(/2$/, '')).join('・'));
if (start > DAN0.indexOf('toru2') && /\.html?$/i.test(entry)) {
  const prev = path.join(OUT,'toru2.json');
  const scope = S.mode === 'miseru' && !+S.mawaru ? S.scope : 'all';
  if (fs.existsSync(prev) && (JSON.parse(fs.readFileSync(prev,'utf8')).scope || 'all') !== scope) {
    dame('撮影対象が変わりました。前回と同じ --mode と --scope で再開するか、変更する場合は --kara toru から撮影してください');
  }
}
const yaru = d => DAN0.indexOf(d) >= start;
if (has('plan') && !yaru('kumitate2')) dame('--plan は kumitate 以前から使ってください');
if (start > 0) {
  const p = path.join(OUT, 'saigen.json');
  if (!fs.existsSync(p)) dame('再開する記録がありません。--kara を外してください');
  const source = JSON.parse(fs.readFileSync(p,'utf8'));
  if (source.entry !== entry || jitai(source.moto) !== MOTO_R) dame('再開する記録の対象が違います。--kara を外してください');
  const last = path.join(source.steps.at(-1).dir, entry);
  if (start > DAN0.indexOf('uchi') && /\.py$/i.test(entry) && !fs.existsSync(last)) {
    const history = JSON.parse(fs.readFileSync(path.join(OUT,'uchi.json'),'utf8'));
    const base = history.baseFiles?.[entry]?.map(i=>history.L[i]).join('\n');
    if (base !== eText.replace(/\r/g,'')) dame('記録外の入口が変わりました。--kara uchi から作り直してください');
  }
  if (fs.existsSync(last) && fs.readFileSync(last,'utf8').replace(/\r/g,'') !== eText.replace(/\r/g,'') &&
      !source.differs?.includes(entry)) dame('記録を読んだ後で作品が変わりました。--kara を外して記録を読み直してください');
}

// 先に確かめる：途中の段まで行ってから止まらないように
try {
  if (!has('shitami')) { findChrome(); checkFfmpeg(); }
  if (KIND === 'blender' && (yaru('kaku') || yaru('mawasu'))) S.blender = findBlender(get('blender') || S.blender);
  if (KIND === 'python' && yaru('kaku') && !has('shitami')) findPython(get('python'));
} catch (e) { dame(e.message); }

fs.mkdirSync(OUT, { recursive: true });
const kakuShirushi = (extra = {}) => fs.writeFileSync(path.join(OUT, SHIRUSHI), JSON.stringify({ moto: MOTO_R, mp4: kakiMp4(), ...extra }, null, 1));
kakuShirushi();
fs.writeFileSync(path.join(OUT, 'settei.json'), JSON.stringify(S, null, 1));   // 段ごとのプログラムは、これを読む
const nagasaTx = +S.zentai ? `全体 ${S.zentai}秒` : `本編 ${+S.nagasa ? S.nagasa + '秒' : '字の量から'}`;
console.log(`設定：${from ? from : '初めの値'}（言葉 ${S.lang}・${nagasaTx}${+S.mawaru ? `・カメラ ${S.mawaru}度` : ''}${S.sumaho ? '' : '・スマホなし'}）`);
console.log(`作業フォルダ：${OUT}`);

// .py の作品の下見：記録に出てくる版と、作ったフォルダの今の .py から、危ない形の行を集める
const KIKEN = [
  [/\b(subprocess|os\.system|os\.popen|os\.exec\w*|os\.spawn\w*|os\.fork|pty\.\w+|Popen)\b/, 'ほかのプログラムを動かす'],
  [/\b(socket|requests|urllib\d?|http\.client|httpx|aiohttp|ftplib|smtplib|paramiko|webbrowser|telnetlib|websocket\w*)\b/, 'ネットにつなぐ'],
  [/\b(shutil\.(rmtree|move|copy\w*)|os\.(remove|unlink|rmdir|removedirs|rename|replace|chmod|chown|truncate)|send2trash)\b|\.(unlink|rmdir|rename|replace|chmod)\(/, 'ファイルを消す・動かす'],
  [/\bopen\([^)]*,\s*(mode\s*=\s*)?['"][^'"]*[wax+][^'"]*['"]|\.write_(text|bytes)\(|\.to_(csv|json|excel|pickle|parquet)\(|\b(np|numpy)\.save\w*\(|\bos\.(makedirs|mkdir)\(|\.mkdir\(|\.save(_render|_as)?\s*\(|\.write\s*\(/, 'ファイルを書く・フォルダを作る'],
  [/\b(eval|exec|compile|__import__)\s*\(|\bimportlib\b|\bctypes\b|\bcffi\b|\bpickle\.loads?\b|\bmarshal\b|\bdill\b/, '中身の分からない命令を動かす'],
  [/\bos\.environ\b|\bgetenv\(|\bkeyring\b|\bgetpass\b/, '環境変数・パスワードを読む'],
  [/\bbpy\.ops\.wm\.(open_mainfile|append|link|read_\w+|addon_\w+|url_open\w*)|\baddon_utils\b|\bbpy\.ops\.preferences\b|\bbpy\.ops\.script\.|\bbpy\.utils\.(register_class|script_paths)\b|\bbpy\.app\.handlers\b/, 'Blender の設定・外のファイル'],
];
function shitami() {
  const U = JSON.parse(fs.readFileSync(path.join(OUT, 'uchi.json'), 'utf8'));
  const gyo = new Map();   // 行 → ファイルの名前
  const ireru = (f, l) => { if (!gyo.has(l)) gyo.set(l, f); };
  for (const e of U.events) if (/\.py$/i.test(e.file)) for (const i of e.lines) ireru(e.file, U.L[i]);
  for (const [g, idx] of Object.entries(U.baseFiles || {})) if (/\.py$/i.test(g)) for (const i of idx) ireru(g, U.L[i]);
  for (const sn of Object.values(U.snaps || {})) for (const [g, idx] of Object.entries(sn || {})) if (/\.py$/i.test(g)) for (const i of idx) ireru(g, U.L[i]);
  const walk = d => { for (const x of fs.readdirSync(d, { withFileTypes: true })) {
    if (x.name.startsWith('.') || x.name === 'node_modules' || x.name === '__pycache__') continue;
    const p = path.join(d, x.name);
    if (x.isDirectory()) { if (!['venv','env','dist','build','target'].includes(x.name)) walk(p); }
    else if (x.isFile() && /\.py$/i.test(x.name) && fs.statSync(p).size < 200e6) { const g = path.relative(MOTO, p).split(path.sep).join('/'); for (const l of fs.readFileSync(p, 'utf8').split('\n')) ireru(g, l); }
  } };
  walk(MOTO);
  const fz = makeFuseru(S.fuseru || {}), hit = [];
  for (const [l, f] of gyo) {
    const t = l.trim(); if (!t || t.startsWith('#')) continue;
    for (const [re, shu] of KIKEN) if (re.test(t)) { hit.push({ shu, f, t: fz(t).slice(0, 110) }); break; }
  }
  return hit;
}
const shitamiDan = () => {
  if (KIND !== 'python' && KIND !== 'blender') { if (has('shitami')) { console.log('\n下見：.py の作品ではないので、作品のプログラムは動かしません（ページは Chrome の中で開きます）'); process.exit(0); } return; }
  const hit = shitami();
  const ugokasu = has('ugokasu');
  console.log(`\n下見：作品の ${KIND === 'blender' ? 'Blender' : 'Python'} を、書きかけの版ごとに動かします（作業フォルダの写しの中で・鍵らしい環境変数は渡さない）`);
  if (!hit.length) console.log('  危ない形の行は見つかりませんでした（形で探すだけなので、見落としはありえます）');
  else {
    console.log(`  危ない形の行 ${hit.length}：`);
    for (const h of hit.slice(0, 40)) console.log(`  [${h.shu}] ${h.f}: ${h.t}`);
    if (hit.length > 40) console.log(`  … ほか ${hit.length - 40}`);
  }
  if (has('shitami')) { console.log('\n--shitami なので、ここで止めました（何も動かしていません）'); process.exit(0); }
  if (hit.length && !ugokasu) {
    console.log('\n上の行を読んで、動かしてよければ、同じコマンドに --ugokasu を付けて、もう一度動かしてください（--kara kaku で、ここから続けられます）');
    process.exit(2);
  }
};

const opt = (...ks) => ks.flatMap(k => S[k] !== undefined && S[k] !== '' && S[k] !== null ? ['--' + k, String(S[k])] : []);
const hei = get('heiretsu') ? ['--heiretsu', get('heiretsu')] : [];
const DAN = [
  ['saigen', '記録を読む', ['--moto', MOTO, '--out', OUT, '--entry', entry, ...(get('kiroku') ? ['--kiroku', get('kiroku')] : [])]],
  ['uchi', '打つ手に分ける', ['--out', OUT, ...opt('gyou', 'maxte', 'tesuu')]],
  ['kaku', '先に描く', ['--out', OUT, ...opt('blender', 'kaki', 'jikan'), ...hei, ...(get('python') ? ['--python', get('python')] : [])]],
  ['toru2', '画面を撮る', ['--out', OUT, ...(+S.ugoki_byo ? ['--kansei', String(S.ugoki_byo)] : []), ...opt('tomete','matsu'), ...hei, ...OFF]],
  ['kumitate2', '時間割', ['--out', OUT, ...opt('nagasa'), ...(get('midashi') ? ['--midashi', get('midashi')] : [])]],
  ['mawasu', 'カメラを回して描く', ['--out', OUT, ...opt('mawaru', 'made', 'blender', 'kaki', 'jikan'), ...hei, ...OFF]],
  ['henshu2', '書き出し', ['--out', OUT, '--mp4', MP4, ...opt('crf', 'fps'), ...hei]],
];
const readPlan = () => JSON.parse(fs.readFileSync(path.join(OUT, 'plan2.json'), 'utf8'));
const t0 = Date.now(); const jikan = []; let mita = false;
for (const [dan, label, args] of DAN.slice(Math.max(0, start))) {
  if ((dan === 'kaku' || dan === 'mawasu') && !mita) { mita = true; shitamiDan(); }
  if (has('shitami') && dan === 'kaku') break;
  const t = Date.now();
  const r = spawnSync(process.execPath, [path.join(HERE, dan + '.mjs'), ...args], { stdio: 'inherit' });
  if (r.status !== 0) { console.error(`\n${label}（${dan}）で止まりました`); process.exit(r.status || 1); }
  // 全体の秒（zentai）：本編の秒（--nagasa）を変えて時間割を作り直し、全体の長さを設定に合わせる。
  //   全体は本編の秒について増えるだけ（減らない）だが、1手のいちばん短い・長い時間に当たると平らになる。
  //   なので、設定より短い所と長い所ではさんで、そのあいだを割線と半分割りで縮めていく（10回まで）
  if (dan === 'kumitate2' && +S.zentai > 0) {
    const Z = +S.zentai, noNagasa = args.filter((a, j) => a !== '--nagasa' && args[j - 1] !== '--nagasa');
    const kumi = x => {
      const r2 = spawnSync(process.execPath, [path.join(HERE, 'kumitate2.mjs'), ...(x === null ? args : [...noNagasa, '--nagasa', String(x)])], { encoding: 'utf8' });
      if (r2.status !== 0) { process.stderr.write(r2.stderr || ''); dame('時間割（kumitate2）で止まりました'); }
      return readPlan();
    };
    const P0 = readPlan(); let best = { x: null, y: P0.end };
    let lo = null, hi = null;   // lo：全体が設定より短い所／hi：長い所（x は本編の秒の頼み）
    const ireru = (x, y) => { if (y < Z) { if (!lo || x > lo.x) lo = { x, y }; } else if (!hi || x < hi.x) hi = { x, y }; };
    // --nagasa が決めるのは「打つ・消す」所の合計だけ（頼みの帯・動いている画面は別）。初めの時間割のその合計から始める
    const utsu = P0.seg.filter(s => s.type === 'add' || s.type === 'del').reduce((a, s) => a + s.t1 - s.t0, 0);
    ireru(+utsu.toFixed(2), P0.end);
    for (let i = 0; i < 10 && Math.abs(best.y - Z) >= 0.25; i++) {
      let x;
      if (lo && hi) {
        if (hi.x - lo.x < 0.05) break;
        x = lo.x + (Z - lo.y) * (hi.x - lo.x) / Math.max(0.01, hi.y - lo.y);
        if (!(x > lo.x + 0.02 && x < hi.x - 0.02)) x = (lo.x + hi.x) / 2;
      } else if (hi) {   // まだ長い：縮める。変わらなければ半分にしていく（いちばん短い所に当たったら止める）
        if (hi.x <= 0.55) break;
        x = hi.flat ? hi.x / 2 : hi.x + (Z - hi.y);
        x = Math.max(0.5, Math.min(x, hi.x - 0.05));
      } else { if (lo.flat) break; x = lo.x + (Z - lo.y) * 1.2 + 0.5; }   // まだ短い：のばす（変わらなければ、いちばん長い所）
      x = +x.toFixed(2);
      const mae = { lo, hi };
      const y = kumi(x).end;
      console.log(`  長さ合わせ ${i + 1}：打つ所 ${x}秒 → 全体 ${y.toFixed(1)}秒`);
      if (Math.abs(y - Z) < Math.abs(best.y - Z)) best = { x, y };
      const m = y < Z ? mae.lo : mae.hi;
      ireru(x, y);
      if (!(lo && hi) && m && Math.abs(m.y - y) < 0.05) (y < Z ? lo : hi).flat = true;   // 頼んだ秒を変えても全体が変わらなかった
    }
    let P = readPlan();
    if (Math.abs(P.end - best.y) > 0.05) P = kumi(best.x);   // いちばん近かった版に戻す（初めの版なら、初めの頼みのまま）
    if (Math.abs(P.end - Z) <= 0.5) console.log(`全体 ${P.end.toFixed(1)}秒（設定 ${Z}秒）`);
    else if (P.end > Z) console.log(`全体を ${Z}秒にはできません。本編を ${(P.mainEnd - 2.5).toFixed(1)}秒まで縮めても ${P.end.toFixed(1)}秒です（最初と最後の画面・頼みの帯・動いている画面と、1手ごとのいちばん短い時間のぶん）`);
    else console.log(`作業が短いので、全体は ${P.end.toFixed(1)}秒までです（設定 ${Z}秒）`);
  }
  if (dan === 'kumitate2' && has('plan')) {
    const plan = readPlan();
    const guide = plan.seg.filter(s=>s.type==='add' || s.type==='del').map(s=>{
      const e = plan.events[s.k];
      return { k:e.sourceK ?? s.k, file:e.fileD, page:e.pageD, t:s.t0, visible:e.pc.vis || !!e.sp?.vis, category:e.cat, line:e.label,
        title:plan.chapters.find(c=>c.k===s.k)?.text, check:e.warn };
    });
    const dest = path.join(OUT,'chapters.json');
    fs.writeFileSync(dest, JSON.stringify(guide,null,1));
    console.log(`見出し用の一覧：${dest}（動画はまだ書き出していません。続きは --plan を外し --kara kumitate）`);
    process.exit(0);
  }
  if (dan === 'henshu2' && fs.existsSync(MP4)) {   // 書いた動画を印に残す（次から上書きしてよい物）
    const st = fs.statSync(MP4), p = jitai(MP4);
    kakuShirushi({ mp4: [...kakiMp4().filter(m => m.p !== p), { p, size: st.size, mtime: st.mtimeMs }] });
  }
  jikan.push(`${label} ${((Date.now() - t) / 1000).toFixed(0)}秒`);
}
if (has('shitami')) process.exit(0);
console.log(`\n全部で ${((Date.now() - t0) / 1000).toFixed(0)}秒（${jikan.join('・')}）`);
console.log(`動画：${MP4}`);
console.log(`作業フォルダ：${OUT}（上の帯の文は midashi.txt）`);
