// saigen.mjs ― Claude Code の作業の記録（会話の記録 .jsonl）だけから、あるフォルダのファイルの作られ方を1手ずつ再現する
// 使い方: node saigen.mjs --moto <作ったフォルダ> --out <作業フォルダ> [--kiroku <記録のフォルダ>] [--entry index.html]
// 読むだけ。元のフォルダにも記録にもさわらない。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const MOTO = path.resolve(arg('moto', '.'));
const OUT = path.resolve(arg('out', 'dekiagari_work'));
const ENTRY = arg('entry', 'index.html');

// 記録のフォルダ：~/.claude/projects/<作業フォルダの名前を - でつないだ物>
function kirokuDirs() {
  const given = arg('kiroku');
  if (given) return fs.statSync(given, {throwIfNoEntry:false})?.isDirectory() ? [path.resolve(given)] : [];
  const root = path.join(os.homedir(), '.claude', 'projects');
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).map(d => path.join(root, d)).filter(d => fs.statSync(d).isDirectory());
}
function jsonlFiles(dir) {
  const out = [];
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (e.name.endsWith('.jsonl')) out.push(p);
  } };
  walk(dir); return out;
}
// 大文字と小文字を同じに見るのは Windows と Mac（ふつうは区別しない）。Linux では別のフォルダになりうる
const WIN = process.platform === 'win32', NOCASE = WIN || process.platform === 'darwin';
const norm = p => { const r = WIN ? path.resolve(p).replace(/\//g, '\\') : path.resolve(p); return NOCASE ? r.toLowerCase() : r; };
const under = p => { const n = norm(p), m = norm(MOTO); return n.startsWith(m + (WIN ? '\\' : '/')); };

// 1. 記録を集める
const recs = [], prompts = [];
const KEY = path.basename(MOTO);
for (const dir of kirokuDirs()) for (const f of jsonlFiles(dir)) {
  // 大きな記録（数百MB）もあるので1行ずつ読む。このフォルダに触れていない会話の頼みは、あとで捨てる
  const local = [], localRecs = [];
  const rl = readline.createInterface({ input: fs.createReadStream(f, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    const isUser = line.startsWith('{') && line.includes('"type":"user"');
    if (!isUser && !line.includes(KEY)) continue;
    let r; try { r = JSON.parse(line); } catch { continue; }
    const c = r.message?.content;
    // 頼み：作り手が打った文だけ（道具の答え・中断の印・会話をまとめ直した文は数えない）
    if (r.type === 'user' && !r.isMeta && !r.isSidechain && !r.isCompactSummary) {
      const t = typeof c === 'string' ? c : Array.isArray(c) && !c.some(b => b.type === 'tool_result') ? c.filter(b => b.type === 'text').map(b => b.text).join('\n') : null;
      if (t && !t.startsWith('<') && !/^\[Request interrupted/.test(t) && t.trim()) local.push({ time: r.timestamp, text: t.trim(), session: r.sessionId });
    }
    const tr = r.toolUseResult;
    if (tr && typeof tr === 'object' && typeof tr.filePath === 'string' && under(tr.filePath)) localRecs.push({ time: r.timestamp, session: r.sessionId, tr });
  }
  if (localRecs.length) { recs.push(...localRecs); prompts.push(...local); }
}
// 2. 分かれた会話（フォーク）に写った同じ記録を外し、時刻の順に
const seen = new Set();
const uniq = recs.sort((a, b) => a.time < b.time ? -1 : a.time > b.time ? 1 : 0).filter(({ time, tr }) => {
  const k = [time, tr.filePath, tr.oldString, tr.newString, (tr.content || '').length].join('\u0001');
  if (seen.has(k)) return false; seen.add(k); return true;
});
const pseen = new Set();
const uprompts = prompts.sort((a, b) => a.time < b.time ? -1 : 1).filter(p => { const k = p.time + p.text; if (pseen.has(k)) return false; pseen.add(k); return true; });
if (!uniq.length) {
  console.error('このフォルダを直した記録が見つかりません:', MOTO);
  console.error('Claude Code の Write / Edit 履歴（.jsonl）が必要です。元のフォルダの場所と名前を確認し、自分の保存済み記録があれば --kiroku でそのフォルダを指定してください。完成品だけから制作順は復元できません。');
  process.exit(1);
}

// 3. 1手ずつ当てる
const files = Object.create(null); // 相対パス → 中身
const steps = []; let mismatch = 0;
// 相対の名前（区切りは /）。\ を区切りに読むのは Windows だけ（Mac・Linux では \ もふつうの文字なので、置きかえると別の場所になる）
const rel = p => { const r = path.relative(MOTO, path.resolve(p)); return WIN ? r.replace(/\\/g, '/') : r; };
const okRel = f => f && !path.isAbsolute(f) && !f.split(/[\\/]/).some(x => x === '..' || x === '');
// その書きこみの頼み：同じ会話の中で、書きこみより前の、いちばん近い頼み（ほかの会話の頼みと取りちがえない）
const promptAt = (t, ses) => { let k = -1; for (let i = 0; i < uprompts.length; i++) if (uprompts[i].time <= t && uprompts[i].session === ses) k = i; return k; };
// 分割は uchi のみ。各手は変更ファイルだけを保存し、最後だけ全体を残す。
const initial = Object.create(null);
let ses = null;
let lineCount = 0;
const counts = new Map();
const push = (kind, file, time) => {
  const n = files[file].split('\n').length;
  lineCount += n - (counts.get(file) || 0); counts.set(file, n);
  steps.push({ n: steps.length, kind, file, time, prompt: promptAt(time, ses), lines: lineCount, snapshot: { [file]: files[file] } });
};

for (const { time, session, tr } of uniq) {
  const f = rel(tr.filePath); ses = session;
  if (!okRel(f)) { mismatch++; continue; }
  if ((tr.type === 'create' || tr.type === 'update') && typeof tr.content === 'string') {
    if (files[f] === undefined && tr.type === 'update' && typeof tr.originalFile === 'string') initial[f] = tr.originalFile;
    files[f] = tr.content; push('kaki', f, time);
  } else if (typeof tr.oldString === 'string') {
    let cur = files[f];
    if (cur === undefined && typeof tr.originalFile === 'string') cur = tr.originalFile;
    if (cur === undefined || !cur.includes(tr.oldString)) {
      if (typeof tr.originalFile === 'string' && tr.originalFile.includes(tr.oldString)) cur = tr.originalFile;  // 記録に元の中身があれば合わせ直す
      else { mismatch++; continue; }
    }
    if (files[f] === undefined) initial[f] = cur;
    const compact = !tr.replaceAll && cur.length > 32768 && cur === (files[f] ?? initial[f]) && typeof tr.newString === 'string';
    files[f] = tr.replaceAll ? cur.split(tr.oldString).join(tr.newString) : cur.replace(tr.oldString, () => tr.newString);
    push('naoshi', f, time);
    if (compact) {
      const step = steps.at(-1);
      step.patch = { start:cur.indexOf(tr.oldString), remove:tr.oldString.length, text:tr.newString };
      step.snapshot = {};
    }
  }
}

if (!steps.length) { console.error('このフォルダの記録は見つかりましたが、再現できた書きこみが0件でした（記録と中身が合いません）:', MOTO); process.exit(1); }
// 4. 変更分を保存。最後だけは全ファイルの照合と入口の判定に使う。
steps.at(-1).snapshot = files;
delete steps.at(-1).patch;
const sou = steps.reduce((a, s) => a + Buffer.byteLength(s.patch?.text || '') + Object.values(s.snapshot).reduce((x, b) => x + Buffer.byteLength(b), 0), 0);
if (sou > 3e9) { console.error(`手ごとの写しが ${(sou / 1e9).toFixed(1)}GB になるので止めました。見せるファイルのあるフォルダだけを --moto にしてください`); process.exit(1); }
await fs.promises.rm(path.join(OUT, 'steps'), { recursive: true, force: true });
for (const s of steps) {
  const d = path.join(OUT, 'steps', String(s.n).padStart(4, '0'));
  for (const [f, body] of Object.entries(s.snapshot)) {
    const w = path.resolve(d, f);
    if (!w.startsWith(d + path.sep)) continue;   // 手のフォルダの外には書かない
    fs.mkdirSync(path.dirname(w), { recursive: true }); fs.writeFileSync(w, body);
  }
  s.dir = d;
  delete s.snapshot;
}
// 今のファイルと最後の手を比べる（コマンドで書きかえた所は記録に残らない）
const differs = [];
for (const f of Object.keys(files)) {
  const real = path.join(MOTO, f);
  if (!fs.existsSync(real)) { differs.push(f + '（今は無い）'); continue; }
  if (fs.readFileSync(real, 'utf8').replace(/\r/g, '') !== files[f].replace(/\r/g, '')) differs.push(f);
}
const used = [...new Set(steps.map(s => s.prompt))].filter(i => i >= 0);
const info = {
  moto: MOTO, entry: ENTRY, steps, mismatch, differs, initial, delta: true,
  prompts: used.map(i => ({ i, time: uprompts[i].time, text: uprompts[i].text })),
  start: uniq[0].time, end: uniq.at(-1).time,
};
fs.writeFileSync(path.join(OUT, 'saigen.json'), JSON.stringify(info, null, 1));
console.log(`記録 ${uniq.length} 手（重なりを外した後）・コマ ${steps.length}・合わない ${mismatch}・頼み ${used.length}`);
console.log(`時間 ${info.start} → ${info.end}`);
if (differs.length) console.log('記録に残っていない変更あり（コマンドで書きかえた所など）:', differs.join('、'));
