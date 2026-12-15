// erabi.mjs ― 動画に「動いている画面」を入れる記録を選ぶ（toru2 は選んだ記録の動きだけ撮り、kumitate2 は同じ選び方で並べる）
// 決まり：頼み1つに1回まで（その頼みの中で、動きを足した最後の記録）・全体で maxN 回まで（動きの字がいちばん多い頼みから）。できあがりの記録は別に撮る
export const STRONG = /@keyframes|animation\s*:|requestAnimationFrame|IntersectionObserver|\.animate\(/;
const WORDS = /@keyframes|animation|transition|transform|IntersectionObserver|requestAnimationFrame/g;

export function ugokiErabi(events, L, maxN = 2) {
  const recAdd = {}, recPrompt = {};
  for (const e of events) {
    recPrompt[e.rec] = e.prompt;
    if (e.kind === 'add') (recAdd[e.rec] ||= []).push(e.lines.slice(e.at-(e.offset||0), e.at-(e.offset||0)+e.n).map(i => L[i]).join('\n'));
  }
  const final = events.at(-1).rec;
  const ugokiRec = {}, amt = {};
  for (const r of Object.keys(recAdd).map(Number).sort((a, b) => a - b)) {
    if (r === final) continue;
    const txt = recAdd[r].join('\n'); if (!STRONG.test(txt)) continue;
    const p = recPrompt[r]; ugokiRec[p] = r; amt[p] = (amt[p] || 0) + (txt.match(WORDS) || []).length;
  }
  Object.keys(ugokiRec).sort((a, b) => amt[b] - amt[a]).slice(maxN).forEach(p => delete ugokiRec[p]);
  return { ugokiRec, final, recAdd };
}
