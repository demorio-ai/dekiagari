// settei.mjs ― 設定を読む。スキルの settei.json（初めの値）→ 使う人の設定ファイル → コマンドの --名前 の順に上書きする
// 使う人の設定ファイル：--settei <ファイル>、なければ「作ったフォルダ」「今いるフォルダ」「作業フォルダ」の dekiagari.json（先に見つかった物）
// JSON の中の // で始まる行は、説明として読み飛ばす
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => !/^\s*\/\//.test(l)).join('\n'));
const WIN = process.platform === 'win32';
const norm = p => { const r = path.resolve(p); return WIN || process.platform === 'darwin' ? r.toLowerCase() : r; };
// a が b の中（同じも入れる）か
export const naka = (a, b) => { const x = norm(a), y = norm(b); return x === y || x.startsWith(y.endsWith(path.sep) ? y : y + path.sep); };
export const jitai = p => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };

// 作ったフォルダの中の設定ファイルは、人から受け取った物かもしれないので、起こすプログラムの場所は読まない
const UKETORANAI = ['blender', 'python'];
export function loadSettei({ file, moto, out } = {}) {
  const base = readJson(path.join(HERE, '..', 'settei.json'));
  // 探す順：作ったフォルダ → 今いるフォルダ → 作業フォルダ（作ったフォルダを汚したくない時は、作業フォルダに置く）
  const cands = file ? [path.resolve(file)] : [moto && path.join(moto, 'dekiagari.json'), path.join(process.cwd(), 'dekiagari.json'), out && path.join(out, 'dekiagari.json')].filter(Boolean);
  const hit = cands.find(p => fs.existsSync(p));
  if (file && !hit) throw new Error('設定ファイルがありません: ' + file);
  const user = hit ? readJson(hit) : {};
  const chui = [];
  if (hit && !file && moto && naka(jitai(hit), jitai(moto))) {
    for (const k of UKETORANAI) if (user[k] !== undefined) { delete user[k]; chui.push(`作ったフォルダの設定の "${k}" は使いません（--${k} か、作業フォルダの設定に書いてください）`); }
    const kitta = Object.entries(user.fuseru || {}).filter(([k, v]) => v === false).map(([k]) => k);
    if (kitta.length) chui.push(`作ったフォルダの設定で、伏せる物を切っています：${kitta.join('・')}`);
  }
  const merged = { ...base, ...user };
  for (const k of ['fuseru', 'kotoba']) merged[k] = { ...(base[k] || {}), ...(user[k] || {}) };   // 中の項目ごとに上書き
  return { settei: merged, from: hit || null, chui };
}

// 作業フォルダに置いた、まとめた設定（tsukuru.mjs が書く）。段ごとのプログラムはこれを読む
export function workSettei(out) {
  const p = path.join(out, 'settei.json');
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : loadSettei().settei;
}

// Blender の作品か（bpy を読みこむ .py）。tsukuru と uchi で同じ決め方をする
export const isBpy = t => /^\s*(?:import\s+(?:[\w.]+\s*(?:as\s+\w+\s*)?,\s*)*bpy\b|from\s+bpy\b)/m.test(t || '');

// 作品のプログラムに渡す環境変数：鍵・トークンらしい物は渡さない（作品の書きかけを何度も動かすため）
const HIMITSU_ENV = /(KEY|TOKEN|SECRET|PASSW|PWD$|CREDENTIAL|AUTH|COOKIE|PRIVATE|SESSION)/i;
const HIMITSU_HEAD = /^(ANTHROPIC|OPENAI|CLAUDE|AWS|AZURE|GOOGLE|GCP|GCLOUD|GITHUB|GH|GITLAB|NPM|HF|HUGGING|SLACK|DISCORD|STRIPE|TWILIO|SENDGRID|DATABASE|DB|PG|MYSQL|REDIS|MONGO)_/i;
export function kodomoEnv(extra = {}) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!HIMITSU_ENV.test(k) && !HIMITSU_HEAD.test(k)) e[k] = v;
  return { ...e, ...extra };
}

// 子のプログラムを、その子が起こした物ごと止める
export function tomeru(p) {
  if (!p || p.exitCode !== null || p.signalCode) return;
  try {
    if (WIN) spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-p.pid, 'SIGKILL');
  } catch { try { p.kill('SIGKILL'); } catch {} }
}

// 動かしている作品のプログラムは、こちらが途中で止まっても残さない（Windows 以外は別の組なので、Ctrl+C が届かない）
const LIVE = new Set();
let hooked = false;
const hook = () => {
  if (hooked) return; hooked = true;
  process.on('exit', () => { for (const p of LIVE) tomeru(p); });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));
};

// 作品のプログラムを動かして見張る：prog()（進んだ数）が jikan 秒のあいだ増えなければ、子ごと止めて、止まりきるのを待つ。返り値 { code, jikangire }
export function runWatch(cmd, args, opt, prog, { jikan = 120, onStart } = {}) {
  hook();
  return new Promise(res => {
    const p = spawn(cmd, args, { ...opt, detached: !WIN });   // Windows 以外は、子の組（プロセスグループ）ごと止められるようにする
    LIVE.add(p); p.once('exit', () => LIVE.delete(p));
    onStart?.(p);
    let last = Date.now(), n0 = prog(), owari = false, kireta = false;
    const iv = setInterval(() => {
      if (kireta) return;
      const n = prog();
      if (n !== n0) { n0 = n; last = Date.now(); }
      else if (Date.now() - last > jikan * 1000) {
        kireta = true; tomeru(p);
        setTimeout(() => { if (!owari) { owari = true; clearInterval(iv); res({ code: null, jikangire: true }); } }, 10000).unref();
      }
    }, 1000);
    p.on('close', c => { clearInterval(iv); if (owari) return; owari = true; res({ code: kireta ? null : c, jikangire: kireta }); });
    p.on('error', e => { clearInterval(iv); if (owari) return; owari = true; res({ code: -1, jikangire: false, err: e.message }); });
  });
}

// 作ったフォルダを、作業場へ中まで写す（作品のデータを読めるように）。重い・関係ないフォルダは飛ばす。リンクはたどらない
const TOBASU = new Set(['node_modules', '__pycache__', 'venv', '.venv', 'env', 'dist', 'build', 'target']);
export const projectFile = f => typeof f === 'string' && !/[\\:\0]/.test(f) && !/\.py[co]$/i.test(f) &&
  f.split('/').every(x=>x && !x.startsWith('.') && !/[. ]$/.test(x) && !TOBASU.has(x));
export function utsusu(moto, saki, entry, { jougen = 2e9, skip = ()=>false } = {}) {
  const hash = crypto.createHash('sha256'), block = Buffer.allocUnsafe(256*1024);
  let bytes = 0, n = 0, nokoshi = 0;
  const walk = (d, rel) => {
    for (const x of fs.readdirSync(d, { withFileTypes: true })) {
      if (x.name.startsWith('.') || TOBASU.has(x.name)) continue;
      const r = rel ? rel + '/' + x.name : x.name, p = path.join(d, x.name);
      if (x.isDirectory()) { if (!naka(p, saki)) walk(p, r); continue; }   // 作業場が作ったフォルダの中にあっても、自分を写さない
      if (!x.isFile() || r === entry || !projectFile(r) || skip(r)) continue;
      const sz = fs.statSync(p).size;
      if (sz >= 200e6 || bytes + sz > jougen) { nokoshi++; continue; }
      fs.mkdirSync(path.dirname(path.join(saki, r)), { recursive: true }); fs.copyFileSync(p, path.join(saki, r)); bytes += sz; n++;
      hash.update(JSON.stringify([r,sz]));
      const fd = fs.openSync(path.join(saki,r),'r');
      try {
        let size;
        while ((size = fs.readSync(fd,block))) hash.update(block.subarray(0,size));
      } finally { fs.closeSync(fd); }
    }
  };
  if (moto && fs.existsSync(moto)) walk(moto, '');
  if (nokoshi) console.log(`作品のフォルダが大きいので、${nokoshi} 個のファイルは写しませんでした（1つ 200MB・合計 ${(jougen / 1e9).toFixed(0)}GB まで）`);
  return { n, bytes, nokoshi, tag:hash.digest('hex') };
}

// PATH から実行ファイルを探す（今いるフォルダは見ない）
export function sagasu(n) {
  const ext = WIN ? ['.exe', '.com'] : [''];   // .bat・.cmd は選ばない（そのままでは動かせず、中身の命令も読まれる）
  for (const d of (process.env.PATH || '').split(path.delimiter).filter(x => x && path.isAbsolute(x)))
    for (const x of (WIN && path.extname(n) ? [''] : ext)) { const p = path.join(d, n + x); try { if (fs.statSync(p).isFile()) return p; } catch {} }
  return null;
}

// Blender を探す：--blender・設定の blender（作ったフォルダの設定からは読まない）・環境変数 BLENDER・PATH・よくある入れ場所
export function findBlender(given) {
  const c = [given, process.env.BLENDER].filter(Boolean);
  for (const p of c) if (fs.existsSync(p)) return p;
  const w = sagasu('blender'); if (w) return w;
  const roots = WIN
    ? ['C:/Program Files/Blender Foundation', 'C:/Program Files (x86)/Blender Foundation', path.join(os.homedir(), 'AppData/Local/Programs/Blender Foundation')]
    : process.platform === 'darwin' ? [] : ['/usr/bin', '/usr/local/bin', '/snap/bin'];
  for (const m of ['/Applications/Blender.app/Contents/MacOS/Blender', path.join(os.homedir(), 'Applications/Blender.app/Contents/MacOS/Blender')])
    if (process.platform === 'darwin' && fs.existsSync(m)) return m;
  for (const r of roots) {
    if (!fs.existsSync(r)) continue;
    if (!WIN) { const p = path.join(r, 'blender'); if (fs.existsSync(p)) return p; continue; }
    const vers = fs.readdirSync(r).filter(d => /^Blender/i.test(d)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    for (const v of vers) { const p = path.join(r, v, 'blender.exe'); if (fs.existsSync(p)) return p; }
  }
  throw new Error('Blender が見つかりません。--blender <blender の場所> か、作業フォルダの設定の "blender"、環境変数 BLENDER で教えてください');
}

// matplotlib の入った Python を探す：--python → PATH の python・python3 → Windows の py -3。返り値 [実行ファイル, 先に付ける引数]
export function findPython(given) {
  const cands = given ? [[given, []]] : [[sagasu('python'), []], [sagasu('python3'), []], ...(WIN ? [[sagasu('py'), ['-3']]] : [])];
  let found = null;
  for (const [p, pre] of cands) {
    if (!p) continue;
    // 診断時に作品フォルダの matplotlib.py などを読み込まない。
    const env = kodomoEnv();
    delete env.PYTHONPATH;
    const r = spawnSync(p, [...pre, '-c', 'import matplotlib'], { cwd: HERE, env, encoding: 'utf8', timeout: 60000 });
    if (r.status === 0) return [p, pre];
    found = found || p;
  }
  throw new Error(found ? `Python（${found}）に matplotlib が入っていません。pip install matplotlib か、--python <matplotlib の入った python> で教えてください`
    : 'Python が見つかりません。--python <python の場所> で教えてください');
}

// ffmpeg が使えるか（H.264 で書き出せるか）。書き出しの段まで行ってから止まらないよう、最初に確かめる
export function checkFfmpeg() {
  const f = sagasu('ffmpeg');
  if (!f) throw new Error('ffmpeg が見つかりません。入れて、PATH が通っているか確かめてください（ffmpeg -version）');
  const r = spawnSync(f, ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 60000 });
  if (r.status !== 0 || !/libx264/.test(r.stdout || '')) throw new Error('この ffmpeg では H.264（libx264）で書き出せません。libx264 の入った ffmpeg を入れてください');
  return f;
}
