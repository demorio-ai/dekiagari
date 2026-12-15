// 画面の変化量と書き込みの量を別々に扱う。文字の多い手だけに時間を使わない。
const amount = row => Math.max(row.pc.frac, row.sp?.frac || 0);
const flat = row => [row.pc, row.sp].filter(Boolean).every(d => d.flat === true);

export function edit(events, rows, seconds, fps, headings = {}) {
  const first = rows.findIndex(r => !flat(r));
  const lead = first < 0 ? 0 : first;
  const cuts = events.map((e,i) => {
    const change = !flat(rows[i]) ? (i ? amount(rows[i]) : 0.04) : 0;
    const visible = change > 0.0006;
    const score = visible ? Math.log1p(change * 1100) / Math.log(1101) : 0;
    const writing = Math.min(1, Math.sqrt(e.chars / 240));
    // 続けて絵が変わる所では区切りの最後に長めの間を置く。
    const next = rows[i + 1];
    const settle = visible && (!next || amount(next) <= 0.0006 || events[i+1].rec !== e.rec);
    const low = e.base ? 0.8 : Math.max(1 / fps, visible ? 0.13 : 0.034);
    const weight = e.base ? 1 : (0.009 + writing * 0.035 + score * (settle ? 1.65 : 0.78));
    const cap = e.base ? 1.4 : visible ? (settle ? 2.2 : 1.3) : 0.16;
    return { low, weight, cap: Math.max(low,cap), score };
  });
  // 短い章では最大の変化が落ち着いてから次の章へ。合計尺の探索は単調なまま。
  const starts = Object.keys(headings).map(Number).filter(k=>k<cuts.length);
  starts.forEach((start,i) => {
    const group = cuts.slice(start,starts[i+1]);
    const best = group.reduce((a,b)=>a.score>b.score ? a : b);
    if (best.score) best.weight += 1.6 / Math.sqrt(group.length);
  });
  const durations = scale => cuts.map(c => Math.min(c.cap, c.low + scale * c.weight));
  let a = 0, b = 100;
  for (let n = 0; n < 40; n++) {
    const m = (a+b)/2;
    if (durations(m).reduce((s,x) => s+x,0) < seconds) a=m; else b=m;
  }
  const D = durations(b);
  const typing = D.map((d,i) => events[i].base ? 0 : d * (cuts[i].score > 0 ? 0.47 : 0.68));
  return { D, typing, lead };
}

const actions = {
  '骨組み': ['ページを組み立てる','Building the page'],
  '見た目': ['レイアウトを整える','Refining the layout'],
  '動き': ['動きをつける','Adding motion'],
  'しくみ': ['動作を組み込む','Wiring up interactions'],
  '形': ['形をつくる','Building the shapes'],
  '色': ['色をつける','Adding color'],
  '光とカメラ': ['光と構図を整える','Setting the lighting and camera'],
  'データ': ['データを更新する','Updating the data'],
  '図': ['図を描く','Drawing the diagram'],
  'グラフ': ['グラフを描く','Plotting the chart'],
  'コード': ['処理を書く','Writing the code'],
};

// 依頼文やソースを見出しに自動転記しない。短時間に分類が交互に出るのを防ぐ。
export function chapters(events, seg, settings, mask) {
  const manual = Object.entries(settings.chapters || {});
  if (manual.some(([k]) => !events[k])) throw new Error('chapters の手の番号が範囲外です。uchi.json を確認してください');
  const en = settings.lang === 'en' ? 1 : 0;
  const titles = new Map(manual.map(([k,v]) => [+k,mask(v.trim())]));
  const result = [];
  let last = -Infinity;
  for (const s of seg) {
    if (!['add','del'].includes(s.type)) continue;
    const e = events[s.k];
    const switchPage = s.k > 0 && e.page && e.page !== events[s.k-1].page;
    const pageTitle = e.page === settings.entry ? ['最初のページに戻る','Returning to the first page'] : ['別のページを作る','Building another page'];
    const text = titles.get(s.k) || (e.base ? ['変更前','Before editing'][en] :
      switchPage ? pageTitle[en] : (actions[settings.kind === 'python' && e.cat !== 'データ' ? 'グラフ' : e.cat] || actions['コード'])[en]);
    if (manual.length && !titles.has(s.k) && result.length) continue;
    if (!switchPage && !titles.has(s.k) && result.length && !events[result.at(-1).k].base && s.t0 - last < 1.8) continue;
    if (result.at(-1)?.text === text) continue;
    result.push({ k:s.k, t:s.t0, text }); last = s.t0;
  }
  return result;
}

// 上限に達しても終盤を落とさない。警告は一覧と別に全件の時刻を残す。
export function sampleTimes(plan, limit = 32) {
  const {seg, events, fps} = plan;
  const must = new Set(), pool = new Set(), alerts = new Set();
  const frame = t => Math.max(0, Math.min(Math.round(plan.end * fps) - 1, Math.round(t * fps)));
  const last = s => frame((Math.ceil(s.t1*fps)-1) / fps);
  let prompt = null;
  for (const s of seg) {
    if (['atama','kansei','ugoki','kazu'].includes(s.type)) {
      must.add(frame((s.t0+s.t1)/2)); must.add(last(s));
    } else if (s.type === 'add' || s.type === 'del') {
      const e = events[s.k];
      if (e.warn) alerts.add(last(s));
      if (prompt !== e.prompt || e.pc.vis || e.sp?.vis || e.base) pool.add(last(s));
      prompt = e.prompt;
    }
  }
  const even = (xs,n) => xs.length <= n ? xs : Array.from({length:n},(_,i) => xs[Math.round(i*(xs.length-1)/Math.max(1,n-1))]);
  const sort = xs => [...xs].sort((a,b)=>a-b);
  for (const c of plan.chapters || []) {
    const next = plan.chapters.find(x=>x.k>c.k);
    const end = next?.t ?? plan.mainEnd;
    alerts.add(frame(end-1/fps));
  }
  const fixed = even(sort(must),limit);
  fixed.push(...even(sort(alerts).filter(x=>!must.has(x)),limit-fixed.length));
  return sort([...fixed, ...even(sort(pool).filter(x=>!fixed.includes(x)),limit-fixed.length)]).map(f=>f/fps);
}

export function isFlat({rgb,w,h}, inset = 0) {
  // 低い勾配の背景や照明だけの変化を区別する。縮小画像上の輪郭を数える。
  let edges = 0;
  const dx = Math.ceil(w*inset), dy = Math.ceil(h*inset);
  for (let y=1+dy; y<h-dy; y++) for (let x=1+dx; x<w-dx; x++) {
    const i=(y*w+x)*3;
    for (let j=i; j<i+3; j++) if (Math.max(Math.abs(rgb[j]-rgb[j-3]), Math.abs(rgb[j]-rgb[j-w*3]))>15) {
      if (++edges >= 12) return false;
      break;
    }
  }
  return true;
}
