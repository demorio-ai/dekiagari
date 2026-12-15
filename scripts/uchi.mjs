// uchi.mjs ― 再現した手（saigen.json）を「上から打っていく」流れに細かく分ける
// 1つの書きこみ・直しを、前の中身とのちがい（行の単位）に直し、上から順に
//   消す → 数行ずつ打つ
// の手に分ける。打った所までで画面に出せるよう、切れ目は「タグの中・字の並びの中・{ } の中」を避けて選び、
// 打ちかけの <style>・<script>・タグは、表示用の写しの中だけで閉じる（コードの欄には本当の字だけを出す）。
// 使い方: node uchi.mjs --out <作業フォルダ> [--gyou 3（1手の最小の行数）] [--maxte 60（1つの記録を何手までに分けるか）] [--tesuu 400（手の数の上限）]
// 画面に出す字（コードの欄・「いま」の行）は、fuseru.mjs で鍵・ホームフォルダ・メールアドレスを伏せる（撮るページの中身は元のまま）
import fs from 'node:fs';
import path from 'node:path';
import { makeFuseru, pemLines } from './fuseru.mjs';
import { workSettei, isBpy, naka, jitai } from './settei.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('out', 'dekiagari_work'));
const GYOU = +arg('gyou', 3), MAXTE = +arg('maxte', 60), TESUU = +arg('tesuu', 400);
const info = JSON.parse(fs.readFileSync(path.join(OUT, 'saigen.json'), 'utf8'));

import { diffLines } from './diff.mjs';

// 一つ前の版と差分だけを持ち、全ファイル×全記録の複製を避ける。
const initial = Object.fromEntries(Object.entries(info.initial || {}).map(([g,t]) => [g,t.replace(/\r/g,'')]));
const recs = info.steps.filter(s => !s.parts || s.part === s.parts);
// 依存ファイルだけを編集した履歴でも、入口の現在版を下見と描画の両方に含める。
if (/\.py$/i.test(info.entry) && !recs.some(r=>r.file===info.entry) && !Object.hasOwn(initial,info.entry)) {
  const file = path.join(info.moto,info.entry);
  if (!naka(jitai(file),jitai(info.moto))) throw new Error('入口が作品フォルダの外にあります');
  initial[info.entry] = fs.readFileSync(file,'utf8').replace(/\r/g,'');
  console.log('入口の編集記録がないため、現在の入口を全工程に使います');
}
const pem = pemLines(Object.values(initial));
const opsList = [];
{
  const state = new Map(Object.entries(info.initial || {}));
  for (const s of recs) {
    const before = state.get(s.file), p = s.patch;
    const after = p ? before.slice(0,p.start) + p.text + before.slice(p.start+p.remove)
      : fs.readFileSync(path.join(s.dir,s.file),'utf8');
    state.set(s.file,after);
    const body = after.replace(/\r/g,'');
    for (const line of pemLines([body])) pem.add(line);
    opsList.push(diffLines(before === undefined ? [] : before.replace(/\r/g,'').split('\n'), body.split('\n')));
  }
}

// 3. 字を読んで、いまどこにいるか（html・style・script、タグの中、{ } の深さ、開いたままのタグ）を追う
// ファイルの種類で始まりの読み方を変える：html（HTML・SVG）／style（CSS だけのファイル）／script（JS だけのファイル）／py（Python）／brace（Graphviz など { } で組む物）／text（Mermaid など行で組む物）
const MODE_OF = { html: 'html', htm: 'html', svg: 'html', xml: 'html', vue: 'html', css: 'style', scss: 'style',
  js: 'script', mjs: 'script', cjs: 'script', ts: 'script', jsx: 'script', tsx: 'script', py: 'py', dot: 'brace', gv: 'brace' };
const modeOfFile = f => MODE_OF[path.extname(f).slice(1).toLowerCase()] || 'text';
let MODE0 = 'html';
// 動画の画面の種類：web（ブラウザで開く。PC とスマホ）／svg・mermaid・dot（図をその場で描く）／python（Python のグラフ）／blender（Blender の立体）
const entryText = initial[info.entry] !== undefined && !recs.some(r=>r.file===info.entry) ? initial[info.entry] : (() => { const last = info.steps.at(-1); try { return fs.readFileSync(path.join(last.dir, info.entry), 'utf8'); } catch { return ''; } })();
const KIND = (() => {
  const x = path.extname(info.entry).slice(1).toLowerCase();
  if (x === 'svg') return 'svg';
  if (x === 'mmd' || x === 'mermaid') return 'mermaid';
  if (x === 'dot' || x === 'gv') return 'dot';
  if (x === 'py') return isBpy(entryText) ? 'blender' : 'python';
  return 'web';
})();
const VOID = new Set('area base br col embed hr img input link meta source track wbr param keygen'.split(' '));
const PAIR = { '{': '}', '[': ']', '(': ')' };
function scanner(mode = MODE0) {
  const st = { mode, inTag: false, tagBuf: '', q: null, cmt: false, jsLine: false, depth: 0, bstack: [], stack: [], opened: null, minStack: 1e9, modeClosed: false };
  st.feed = text => {
    for (let i = 0; i < text.length; i++) {
      const c = text[i], c2 = text.slice(i, i + 2);
      if (st.mode === 'text') break;
      if (st.mode === 'html') {
        if (st.cmt) { if (text.startsWith('-->', i)) { st.cmt = false; i += 2; } continue; }
        if (st.inTag) {
          if (st.q) { if (c === st.q) st.q = null; st.tagBuf += c; continue; }
          if (c === '"' || c === "'") { st.q = c; st.tagBuf += c; continue; }
          if (c === '>') {
            st.inTag = false; const t = st.tagBuf; st.tagBuf = '';
            const m = t.match(/^(\/?)([a-zA-Z][\w:-]*)/); if (!m) continue;
            const name = m[2].toLowerCase(), close = !!m[1], self = /\/\s*$/.test(t);
            if (close) { const k = st.stack.lastIndexOf(name); if (k >= 0) { st.onClose?.(k); st.stack.length = k; st.minStack = Math.min(st.minStack, k); } }
            else if (!self && !VOID.has(name)) {
              if (name === 'style' || name === 'script') { st.mode = name; st.opened = name; st.depth = 0; st.bstack = []; }
              else st.stack.push(name);
            }
            continue;
          }
          st.tagBuf += c; continue;
        }
        if (text.startsWith('<!--', i)) { st.cmt = true; i += 3; continue; }
        if (c === '<' && /[a-zA-Z\/]/.test(text[i + 1] || '')) { st.inTag = true; st.tagBuf = ''; continue; }
        continue;
      }
      if (st.mode === 'py') {
        if (st.jsLine) continue;
        if (st.q) {
          if (c === '\\') { i++; continue; }
          if (st.q.length === 3) { if (text.startsWith(st.q, i)) { st.q = null; i += 2; } continue; }
          if (c === st.q) st.q = null; continue;
        }
        if (c === '#') { st.jsLine = true; continue; }
        if (text.startsWith('"""', i) || text.startsWith("'''", i)) { st.q = text.slice(i, i + 3); i += 2; continue; }
        if (c === '"' || c === "'") { st.q = c; continue; }
        if (PAIR[c]) { st.depth++; st.bstack.push(c); }
        else if (')]}'.includes(c)) { st.depth = Math.max(0, st.depth - 1); st.bstack.pop(); }
        continue;
      }
      // style・script（HTML の中か、そのファイルだけ）と brace
      const end = '</' + st.mode;
      if (st.opened && !st.q && !st.cmt && text.slice(i, i + end.length).toLowerCase() === end) {
        const j = text.indexOf('>', i); i = j < 0 ? text.length : j; st.mode = 'html'; st.opened = null; st.depth = 0; st.bstack = []; st.modeClosed = true; continue;
      }
      if (st.cmt) { if (c2 === '*/') { st.cmt = false; i++; } continue; }
      if (st.jsLine) continue;
      if (st.q) { if (c === '\\') { i++; continue; } if (c === st.q) st.q = null; continue; }
      if (c2 === '/*') { st.cmt = true; i++; continue; }
      if ((st.mode === 'script' || st.mode === 'brace') && c2 === '//') { st.jsLine = true; continue; }
      if (st.mode === 'brace' && c === '#') { st.jsLine = true; continue; }
      if (c === '"' || c === "'" || (st.mode === 'script' && c === '`')) { st.q = c; continue; }
      const br = st.mode === 'style' ? c === '{' : !!PAIR[c], cl = st.mode === 'style' ? c === '}' : ')]}'.includes(c);
      if (br) { st.depth++; st.bstack.push(c); }
      if (cl) { st.depth = Math.max(0, st.depth - 1); st.bstack.pop(); }
    }
    st.jsLine = false;
    if (st.q === '`' || (st.q && st.q.length === 3)) {} else if (st.mode !== 'html') st.q = null;   // 行をまたぐのは ` と """ だけ
  };
  st.clone = () => { const c = scanner(st.mode); Object.assign(c, { ...st, stack: [...st.stack], bstack: [...st.bstack], feed: c.feed, clone: c.clone }); return c; };
  return st;
}
const modeAt = (lines, upto) => { const sc = scanner(); for (let i = 0; i < upto; i++) sc.feed(lines[i] + '\n'); return sc; };
// ここで切ってよいか（行の終わりで、タグ・字の並び・コメントの中でなく、style/script/py なら括弧の外。brace は閉じる字を足せるのでどこでも）
const cutOK = sc => {
  if (sc.mode === 'text') return true;
  if (sc.mode === 'brace') return !sc.q && !sc.cmt;
  if (sc.mode === 'py') return !sc.q && sc.depth === 0;
  return !sc.inTag && !sc.q && !sc.cmt && (sc.mode === 'html' || sc.depth === 0);
};
// 打ちかけを表示できるよう閉じる字：切れ目までで開いていて、そのあとの行でも閉じられない物だけ
const AUTO = new Set(['html', 'head', 'body']);
function closer(lines, cut, base = Infinity, scanned) {   // base: この打ちこみを始めた時の、開いたタグの数（それより後に開いた物を閉じる）
  if (MODE0 === 'brace') { const S = scanned || modeAt(lines,cut); return [...S.bstack].reverse().map(c => PAIR[c]).join(''); }
  if (MODE0 !== 'html') return '';   // style・script・py・text は、括弧の外でしか切らないので閉じなくてよい
  const S = scanned || modeAt(lines,cut);
  if (S.mode === 'html' && S.stack.length <= base) return '';
  const R = S.clone(); R.minStack = R.stack.length; R.modeClosed = false;
  // あとの行で、自分の閉じタグで閉じられる物（開くタグだけ直した手など）は、ここで閉じない（閉じると中身が外に出る）
  // live：切れ目で開いていた物のうち、まだ閉じられていない物の数。いったん閉じた番号に、あとで別の物が入って閉じても数えない
  const n0 = S.stack.length, later = new Set(); let live = n0;
  R.onClose = k => { if (k < live) { later.add(k); live = k; } };
  for (let i = cut; i < lines.length; i++) {
    R.feed(lines[i] + '\n');
    if (live <= base && (S.mode === 'html' || R.modeClosed)) break;
  }
  let tojiru = S.mode !== 'html' && !R.modeClosed;
  // style・script の途中で切れた時、残りの行で同じ種類の別のかたまりが先に始まるなら、その閉じタグは別のかたまりの物なので、ここで閉じる
  if (S.mode === 'style' || S.mode === 'script') {
    const rest = lines.slice(cut).join('\n').toLowerCase();
    const iClose = rest.indexOf('</' + S.mode), iOpen = rest.search(new RegExp('<' + S.mode + '[\\s>]'));
    if (iOpen >= 0 && (iClose < 0 || iOpen < iClose)) tojiru = true;
  }
  let out = tojiru ? `</${S.mode}>` : '';
  for (let k = n0 - 1; k >= Math.min(base, n0); k--) { if (later.has(k)) break; if (!AUTO.has(S.stack[k])) out += `</${S.stack[k]}>`; }
  return out;
}
// 手の種類（動画の「いま：」）
const bpyCat = t => /keyframe_insert|frame_set|fcurve|\.frame_/.test(t) ? '動き' : /light|camera|world|sun\b|Sun|area_light|lamp/i.test(t) ? '光とカメラ' : /material|Principled|Base Color|base_color|diffuse_color|color/i.test(t) ? '色' : '形';
// 3D の作品（three.js など）の JS：時刻で動かす所は「動き」、ほかは光とカメラ・色・形（前は、位置や向きの言葉が入るだけで全部「動き」になった）
const IS3D = /from\s+['"]three['"]|\bTHREE\.|WebGLRenderer|BABYLON\./.test(entryText);
const jsCat3d = t => /requestAnimationFrame|setAnimationLoop|performance\.now|Date\.now|@keyframes|\.animate\(|tween|\(t\)\s*(=>|\{)|\bt\s*[<>]=?\s*[A-Z_]/.test(t) ? '動き'
  : /Light\b|shadow\.|Camera\b|camera\.|lookAt\(|\bfov\b/.test(t) ? '光とカメラ'
  : /Material\b|\.color\b|Color\(|roughness|metalness|fillStyle|Texture\b|colorSpace/.test(t) ? '色' : '形';
const catOf = (mode, text) => {
  if (/\.(?:jsonl?|csv|tsv|toml|ya?ml|ini|txt)$/i.test(curFile)) return 'データ';
  if (MODE0 === 'py') return KIND === 'blender' ? bpyCat(text) : 'コード';
  if (MODE0 === 'brace' || MODE0 === 'text') return KIND === 'web' ? 'コード' : '図';
  if (IS3D && (MODE0 === 'script' || mode === 'script')) return jsCat3d(text);
  if (MODE0 === 'script') return /requestAnimationFrame|setAnimationLoop|\.rotation|animate|clock|tween|@keyframes/i.test(text) ? '動き' : 'しくみ';
  return mode === 'script' ? '動き' : mode === 'style' ? (/@keyframes|animation|transition|transform|will-change/.test(text) ? '動き' : '見た目') : (/<script(?![^>]*\bsrc\s*=)/i.test(text) ? '動き' : /<style/.test(text) ? '見た目' : '骨組み');
};
// 画面に出す字は伏せる（fuseru.mjs）。「いま」の行は、伏せてから34字に切る（切ってから伏せると、途中で切れた鍵が出る）
const ST = workSettei(OUT);
const fuseru = makeFuseru(ST.fuseru || {}, pem);
// 値を全部伏せるファイル（.env・.npmrc・設定ファイル）。同じ字の行がほかのファイルにあっても、そこだけで伏せる
const confFile = f => /(^|\/)(\.env[^/]*|[^/]*\.env|\.npmrc|\.pypirc|\.netrc|credentials)$/i.test(f || '') ? 'all'
  : /\.(ini|cfg|conf|properties|toml|ya?ml)$/i.test(f || '') ? 'kv' : false;
let curFile = '';
const labelOf = (mode, lines0) => {
  const lines = lines0.map(l => fuseru(l, confFile(curFile)));
  const skip = l => !l || /^[}{\/\)\]]/.test(l) || /^<\/(\w+)>$/.test(l) || /^\/\*/.test(l) || (MODE0 === 'py' && /^#/.test(l));
  const t = lines.map(l => l.trim()).filter(l => !skip(l))[0] || lines.map(l => l.trim()).find(Boolean) || '';
  const kiru = x => x.length > 34 ? x.slice(0, 33) + '…' : x;   // 切った時は … を付ける
  if (mode === 'style') { const m = t.match(/^([^{;]+)\{/); return kiru(m ? m[1].trim() : t.replace(/;$/, '')); }
  return kiru(t);
};

// 4. 手に分ける
const L = [], Lid = new Map(); const id = s => { if (!Lid.has(s)) { Lid.set(s, L.length); L.push(s); } return Lid.get(s); };
const events = []; let prevFiles;
const added = ops => ops.reduce((n,[type,lines])=>n+(type === 'a' ? lines.length : 0),0);
const totalAdded = opsList.reduce((n,ops)=>n+added(ops),0);
const minAdds = opsList.reduce((n,ops)=>n+ops.filter(o=>o[0]==='a').length,0);
const GYOU_ALL = Math.max(GYOU, Math.ceil(totalAdded / Math.max(1, TESUU)));
// 手に分ける（大きな作業は、手の数が TESUU に収まるまで、1手の行数を増やしてやり直す）
const bunkatsu = GYOU_ALL => { events.length = 0; prevFiles = new Map(Object.entries(initial).map(([g,t])=>[g,t.split('\n')]));
if (Object.keys(info.initial || {}).length) {
  const file = Object.hasOwn(initial, info.entry) ? info.entry : Object.keys(initial)[0];
  const lines = initial[file].split('\n').map(id);
  events.push({ k: 0, rec: -1, prompt: recs[0].prompt, time: info.start, file, kind: 'add', base: true,
    at: lines.length, n: 0, size:lines.length, offset:Math.max(0,lines.length-36), lines:lines.slice(-36), chars: 0, cat: '', label: '', _close: '' });
}
recs.forEach((r, ri) => {
  const f = r.file;
  MODE0 = modeOfFile(f); curFile = f;
  const ops = opsList[ri], gyou = Math.max(GYOU_ALL, Math.ceil(added(ops) / MAXTE));
  let cur = prevFiles.get(f) || [], p = 0;
  const sc = scanner();
  const emit = (kind, n, extra, base, hold = false) => {
    const cut = p + (kind === 'add' ? n : 0), offset = Math.max(0,p-36);
    events.push({ k:events.length, rec:ri, prompt:r.prompt, time:r.time, file:f, kind, at:p, n,
      offset, size:cur.length, lines:cur.slice(offset,cut+36).map(id), ...extra,
      hold:hold || undefined, _close:hold ? '' : closer(cur,cut,base,sc) });
  };
  for (let k=0; k<ops.length; k++) {
    const [type,value] = ops[k];
    if (type === '=') {
      if (k+1 < ops.length) for (let i=0; i<value; i++) sc.feed(cur[p+i]+'\n');
      p += value; continue;
    }
    if (type === 'd') {
      const del = cur.splice(p,value), text = del.join('\n');
      emit('del',value,{del:del.map(id),chars:text.length,cat:catOf(sc.mode,text),label:labelOf(sc.mode,del)},
        undefined, KIND === 'web' && ops[k+1]?.[0] === 'a');
      continue;
    }
    const base = sc.stack.length;
    let start = 0, startMode = sc.mode;
    for (let i=0; i<value.length; i++) {
      sc.feed(value[i]+'\n');
      const last = i === value.length-1;
      // 長い関数・配列はコードだけ進め、未完成の式はブラウザで実行しない。
      const hold = !last && !cutOK(sc) && sc.mode === 'script' && KIND === 'web' && value.length >= 300;
      if (!last && (i+1-start < gyou || (!hold && !cutOK(sc)))) continue;
      const chunk = value.slice(start,i+1), text = chunk.join('\n');
      if (chunk.length < 8192) cur.splice(p,0,...chunk);
      else cur = cur.slice(0,p).concat(chunk,cur.slice(p));
      emit('add',chunk.length,{chars:text.length+1,cat:catOf(startMode,text),label:labelOf(startMode,chunk)},base,hold);
      p += chunk.length; start = i+1; startMode = sc.mode;
    }
  }
  if (events.at(-1)?.rec === ri) events.at(-1)._close = '';
  prevFiles.set(f,cur);
}); return events.filter(e => e.kind === 'add' && !e.base).length; };
let gyouNow = GYOU_ALL, nAdd = bunkatsu(gyouNow);
while (nAdd > Math.max(TESUU,minAdds) && gyouNow < 2000) { gyouNow = Math.max(gyouNow+1,Math.ceil(gyouNow * 1.4)); nAdd = bunkatsu(gyouNow); }
if (gyouNow > GYOU) console.log(`大きな作業なので間引いた：1手 ${gyouNow}行から（足す行 ${totalAdded}・手 ${nAdd}・上限 ${TESUU}）`);

// 5. 表示用の写しは、ディスクに書かない（撮る時に utsushi.mjs がその場で組み立てる）。初期値と各手の編集範囲・前後の表示行だけを残す
// 記録に無いファイル（作り手が置いた画像など）は、撮る時に作ったフォルダから渡す
if (!events.some(e => !e.base)) throw new Error('再現できる変更がありません');
const baseFiles = Object.fromEntries(Object.entries(initial).map(([g,t]) => [g,t.split('\n').map(id)]));
const logged = new Set([...Object.keys(initial),...recs.map(r=>r.file)]);
const gaibu = [];
const walkAll = (d, base) => { for (const x of fs.readdirSync(d, { withFileTypes: true })) {
  const p = path.join(d, x.name); if (x.name.startsWith('.') || x.name === 'node_modules') continue;
  if (x.isDirectory()) walkAll(p, base); else { const g = path.relative(base, p).replace(/\\/g, '/'); if (!logged.has(g)) gaibu.push(g); } } };
if (info.moto && fs.existsSync(info.moto)) walkAll(info.moto, info.moto);
if (gaibu.length) console.log('記録に無いファイル（作ったフォルダから渡す）:', gaibu.join(', '));
for (const e of events) { e.closed = e._close; delete e._close; delete e._base; delete e.others; }
// 画面に出す字だけ伏せる：LD（コードの欄）・label（「いま」の行）。L は撮るページを組み立てるのに使うので、元のまま
const confIdx = new Map();   // 行 → そのファイルの種類（'all' を優先）
function mark(g,ids) {
  const c = confFile(g);
  if (c) for (const i of ids) if (confIdx.get(i) !== 'all') confIdx.set(i,c);
}
for (const [g,ids] of Object.entries(baseFiles)) mark(g,ids);
for (const e of events) mark(e.file,e.lines);
const LD = L.map((t, i) => fuseru(t, confIdx.get(i) || false));
for (const e of events) e.fileD = fuseru(e.file);   // 画面のファイル名の札は、伏せた形を出す
{ const fs2 = [...new Set(events.map(e => e.fileD))]; console.log(`動画の左に出てくるファイル ${fs2.length}：${fs2.slice(0, 15).join('、')}${fs2.length > 15 ? ' …' : ''}`); }
if (fuseru.count()) console.log(`伏せた所 ${fuseru.count()}（鍵・ホームフォルダ・メールアドレスなど。画面に出す字だけ）`);
fs.writeFileSync(path.join(OUT, 'uchi.json'), JSON.stringify({ entry: info.entry, kind: KIND, moto: info.moto, prompts: info.prompts, start: info.start, end: info.end, recs: recs.length, L, LD, compact:true, baseFiles, events }));
const adds = events.filter(e => e.kind === 'add' && !e.base);
console.log(`記録 ${recs.length} 手 → 打つ手 ${adds.length}・消す手 ${events.filter(e=>e.kind==='del').length}（行 ${L.length} 種）`);
const byRec = {}; events.forEach(e => byRec[e.rec] = (byRec[e.rec] || 0) + 1);
console.log('記録ごとの手の数:', Object.values(byRec).join(' '));
