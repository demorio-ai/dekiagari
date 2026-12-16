import path from 'node:path';
import fs from 'node:fs';

export const scopeOf = (u,st) => (u.kind || 'web') === 'web' && ['miseru','pv'].includes(st.mode) &&
  st.scope !== 'all' && !+st.mawaru ? 'linked' : 'all';

// 記録に現れた参照だけを辿る。別のページを開く対象は記録のあるHTMLに限る。
function references(file,text,known,out) {
  const refs = /(?:\b(?:href|src|poster)\s*=\s*|\b(?:fetch|import|url)\s*\(\s*|(?:@import|\bfrom|\bimport)\s+(?=["']))["']?([^\s"'()<>?#]+)/gi;
  for (const [,raw] of text.matchAll(refs)) {
    if (/^(?:[a-z]+:|\/\/)/i.test(raw)) continue;
    let ref;
    try { ref = decodeURIComponent(raw); } catch { continue; }
    if (/[\\:\0]/.test(ref)) continue;
    const f = path.posix.resolve('/',path.posix.dirname(file),ref).slice(1);
    if (known.has(f)) out.add(f);
  }
}

// 実際にページが参照したファイルを追加する。通信先のURLやクエリは保存しない。
export function observations(u) {
  const known = new Set(u.events.map(e=>e.file));
  const pages = new Map(), edges = new Map();
  let revision=0;
  return {
    edges,
    get revision() { return revision; },
    start(e) { pages.set(e.k,e.page || u.entry); },
    request(k,g) {
      const page = pages.get(k);
      if (!page || g===page || !known.has(g)) return;
      if (!edges.has(page)) edges.set(page,new Set());
      const set=edges.get(page);
      if (!set.has(g)) { set.add(g); revision++; }
    },
  };
}

export function selectEvents(u,st,observed=new Map()) {
  if (scopeOf(u,st) === 'all') return u.events;
  const first = new Map(Object.keys(u.baseFiles || {}).map(f=>[f,-1]));
  for (const e of u.events) if (!first.has(e.file)) first.set(e.file,e.k);
  const graph = new Map();
  function scan(file,text) {
    if (!graph.has(file)) graph.set(file,new Set());
    references(file,text,first,graph.get(file));
  }
  if (!first.has(u.entry) && u.moto) {
    const root = fs.realpathSync(u.moto), p = fs.realpathSync(path.join(root,u.entry));
    const rel = path.relative(root,p);
    if (!path.isAbsolute(rel) && !rel.split(path.sep).some(x=>x.startsWith('.'))) {
      first.set(u.entry,-1);
      scan(u.entry,fs.readFileSync(p,'utf8'));
    }
  }
  for (const [file,ids] of Object.entries(u.baseFiles || {})) scan(file,ids.map(i=>u.L[i]).join('\n'));
  for (const e of u.events) if (!e.base && e.kind === 'add') scan(e.file,e.lines.map(i=>u.L[i]).join('\n'));

  const pages = new Set([u.entry]), owners = new Map();
  for (const page of pages) {
    // fetch された HTML 断片も呼び出し元の画面で見せる。
    const assets = new Set([page,...(observed.get(page) || [])]);
    for (const f of assets) {
      if (!owners.has(f)) owners.set(f,new Set());
      owners.get(f).add(page);
      for (const g of graph.get(f) || []) {
        if (/\.html?$/i.test(g)) pages.add(g);
        else assets.add(g);
      }
    }
  }
  let page = u.entry;
  const result = [];
  for (const e of u.events) {
    const choices = owners.get(e.file);
    if (!choices) continue;
    const ready = p => first.get(p) <= e.k;
    if (!choices.has(page) || !ready(page)) page = [...choices].find(ready) || u.entry;
    result.push({...e,page,hold:e.hold || !ready(page)});
  }
  // 動的な読み込みだけで関連を判定できなかったときは、元の履歴を残す。
  const selected = result.some(e=>!e.base && !e.hold) ? result : u.events;
  return condenseEdits(selected, st);
}

// 同じ箇所の連続した一行置換を、履歴を変えずに撮影だけ間引く。
// 各区間の始め、終わり、手動の見出しとその置換の対は必ず残す。
function condenseEdits(events,st) {
  const limit = Math.max(2, Math.floor(+st.maxte || 60));
  if (events.length <= 2*limit) return events;
  const out = [];
  const pair = i => {
    const a=events[i], b=events[i+1];
    return a?.kind==='del' && b?.kind==='add' && a.rec===b.rec && a.n===1 && b.n===1 && a.at===b.at &&
      events[i-1]?.rec!==a.rec && events[i+2]?.rec!==a.rec;
  };
  for (let i=0; i<events.length;) {
    if (!pair(i)) { out.push(events[i++]); continue; }
    const a=events[i];
    let end=i+2;
    while (pair(end) && events[end].file===a.file && events[end].at===a.at && events[end].prompt===a.prompt) end+=2;
    const n=(end-i)/2;
    const keep = new Set();
    for (let j=0; j<Math.min(limit,n); j++) keep.add(i+2*Math.round(j*(n-1)/Math.max(1,Math.min(limit,n)-1)));
    for (; i<end; i+=2) {
      const [d,b] = [events[i],events[i+1]];
      if (keep.has(i) || Object.hasOwn(st.chapters || {},d.k) || Object.hasOwn(st.chapters || {},b.k)) out.push(d,b);
    }
  }
  return out;
}

// 長く続く同じ画面は先頭と末尾を含む代表点を残す。警告、指定した見出しは常に残す。
export function highlights(rows,headings) {
  const keep = [], still = [];
  function flush() {
    const n = Math.min(8,still.length);
    for (let i=0; i<n; i++) keep.push(still[Math.round(i*(still.length-1)/Math.max(1,n-1))]);
    still.length = 0;
  }
  for (const row of rows) {
    if (row.warn || Object.hasOwn(headings || {},row.k) ||
        [row.pc,row.sp].some(d=>d && !d.flat && d.frac>0.0006)) {
      flush(); keep.push(row);
    } else still.push(row);
  }
  flush();
  return keep;
}
