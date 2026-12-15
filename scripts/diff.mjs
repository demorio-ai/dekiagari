// 同じ行は連続数だけ記録する。大きな区間では各行の出現順を対応させ、
// 順序を保つ最長の列を残す。すべて異なっても表のサイズは行数に比例する。
export function diffLines(a,b) {
  const ops = [];
  let i = 0, j = 0, n = a.length, m = b.length;
  function same(count) {
    if (!count) return;
    if (ops.at(-1)?.[0] === '=') ops.at(-1)[1] += count;
    else ops.push(['=',count]);
    i += count; j += count;
  }
  function change(x,y) {
    if (x > i) ops.push(['d',x-i]);
    if (y > j) ops.push(['a',b.slice(j,y)]);
    i = x; j = y;
  }
  let p = 0;
  while (p < n && p < m && a[p] === b[p]) p++;
  same(p);
  while (n > i && m > j && a[n-1] === b[m-1]) { n--; m--; }
  if (n > i && m > j && (n-i)*(m-j) <= 1e6) {
    const w = m-j+1, table = new Uint32Array((n-i+1)*w);
    const at = (x,y) => (x-p)*w + y-p;
    for (let x=n-1; x>=p; x--) for (let y=m-1; y>=p; y--)
      table[at(x,y)] = a[x] === b[y] ? 1+table[at(x+1,y+1)] : Math.max(table[at(x+1,y)],table[at(x,y+1)]);
    let x=i, y=j;
    while (x<n && y<m) {
      if (a[x] === b[y]) { change(x,y); same(1); x++; y++; }
      else if (table[at(x,y+1)] >= table[at(x+1,y)]) y++;
      else x++;
    }
  } else if (n > i && m > j) {
    const positions = new Map(), tails = [];
    for (let y=m-1; y>=j; y--) {
      if (!positions.has(b[y])) positions.set(b[y],[]);
      positions.get(b[y]).push(y);
    }
    for (let x=i; x<n; x++) {
      const y = positions.get(a[x])?.pop();
      if (y === undefined) continue;
      let lo=0, hi=tails.length;
      while (lo<hi) {
        const mid = (lo+hi)>>>1;
        if (tails[mid].y < y) lo=mid+1; else hi=mid;
      }
      tails[lo] = {x,y,prev:tails[lo-1]};
    }
    const matches = [];
    for (let t=tails.at(-1); t; t=t.prev) matches.push(t);
    for (const {x,y} of matches.reverse()) { change(x,y); same(1); }
  }
  change(n,m);
  same(a.length-n);
  return ops;
}
