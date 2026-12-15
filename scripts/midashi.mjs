// midashi.mjs ― 動画の上の帯に出す文（作業フォルダの midashi.txt）を書く・読む
// 何も書かなければ、上の帯は「制作中」（作っている間）と「完成形」（できあがり）の2つだけで、頼みの文は出さない。
// 頼みの文を出したい時だけ、その頼みの番号の右に、出したい文を書く（言いかえてもよい）。
// 言葉は設定の lang（ja / en）。左の名前は、日本語（完成形・制作中）でも英語（done・building）でも読める
import fs from 'node:fs';
import path from 'node:path';
import { workSettei } from './settei.mjs';
import { makeFuseru } from './fuseru.mjs';
import { kotoba, KOTOBA } from './kotoba.mjs';

export const midashiPath = out => path.join(out, 'midashi.txt');
const one = s => s.replace(/\s+/g, ' ').trim();
const TX = {
  ja: { done: '完成形', building: '制作中', k: ['完成形', '制作中'],
    head: ['# 動画の上の帯に出す文。タブの右を書きかえる（左の言葉と番号は変えない）。',
      '# 何も書かなければ、上の帯は「制作中」と「完成形」の2つだけ（頼みの文は出さない）。'],
    mid: ['# 頼みの文を出したい時は、番号の右に出したい文を書く（空のままなら「制作中」）。',
      '# 「# 頼み」の行は元の頼み（参考。動画には出ない）。書きかえたら --kara kumitate で作り直す。'], p: '頼み' },
  en: { done: 'Finished', building: 'Building', k: ['done', 'building'],
    head: ['# Text for the band at the top of the video. Edit the right side of each tab (keep the left word and numbers).',
      '# Left as is, the band shows only "Building" and "Finished" (prompt text is not shown).'],
    mid: ['# To show a prompt, write the text to show to the right of its number (empty = "Building").',
      '# "# Prompt" lines are the original prompts (for reference, not shown). After editing, rebuild with --kara kumitate.'], p: 'Prompt' },
};

export function writeDefault(out, prompts, { jissai = false } = {}) {
  const S = workSettei(out), T = TX[S.lang] || TX.ja, fuseru = makeFuseru(S.fuseru || {});
  const L = [`#! tanomi=${prompts.length}`, ...T.head, `${T.k[0]}\t${kotoba(S).kansei}`, `${T.k[1]}\t${kotoba(S).seisaku}`, ...T.mid];
  // 1行ずつ伏せてから1行にまとめる（まとめてから伏せると、行の頭と終わりで決める「名前 = 値」や鍵のかたまりが見つからない）
  prompts.forEach((p, j) => { const tx = fuseru(one(String(p.text || '').split(/\r?\n/).map(l => fuseru(l)).join('\n'))); L.push(`# ${T.p}${j + 1}: ${tx.slice(0, 80)}`); L.push(`${j + 1}\t${jissai ? tx.slice(0, 40) : ''}`); });
  fs.writeFileSync(midashiPath(out), L.join('\n') + '\n');
}

export function readMidashi(out, prompts) {
  const S = workSettei(out), T = TX[S.lang] || TX.ja, fuseru = makeFuseru(S.fuseru || {});
  const p = midashiPath(out), m = {};
  let kazu = null;
  if (fs.existsSync(p)) for (const l of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const km = l.match(/^#!\s*tanomi=(\d+)/); if (km) { kazu = +km[1]; continue; }
    if (l.startsWith('#')) continue;
    // 左の名前と文のあいだは、タブでも空白（半角・全角）でもよい
    const x = l.match(/^\s*(\d+|完成形|制作中|done|building)(?:\t|[ 　]+)(.*)$/) || l.match(/^\s*(\d+|完成形|制作中|done|building)\s*$/);
    if (x) m[x[1]] = (x[2] || '').trim();
  }
  // 初めの言葉のまま（どの言葉の物でも）なら、今の設定の言葉に置きかえる（言葉を ja ⇔ en に変えた時）
  const dflt = (v, k) => v !== undefined && Object.values(KOTOBA).some(t => t[k] === v) ? '' : v;
  const done = dflt(m['完成形'] ?? m.done, 'kansei'), building = dflt(m['制作中'] ?? m.building, 'seisaku');
  return {
    ok: (m['完成形'] ?? m.done) !== undefined,   // 今の形の midashi.txt か
    zure: kazu !== null && kazu !== prompts.length,   // 作った時と頼みの数がちがう（続きを作って撮り直した時など）。番号がずれているかもしれない
    // 作り手が書いた文も伏せる（頼みを貼りつけた時に、鍵やホームフォルダが入っていても出さない）
    labels: { kansei: fuseru(done || kotoba(S).kansei), seisaku: fuseru(building || kotoba(S).seisaku) },
    texts: prompts.map((_, j) => fuseru(m[String(j + 1)] || '')),
  };
}
