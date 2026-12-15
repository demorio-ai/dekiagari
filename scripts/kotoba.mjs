// kotoba.mjs ― 動画の画面に出る言葉。設定の lang で日本語と英語を切りかえ、設定の kotoba で1つずつ上書きする
// {n} などの { } は、動画を作る時に数が入る所（消さない）
export const KOTOBA = {
  ja: {
    hajime: 'まっさらからこれが出来るまで',           // 最初の画面の文
    kansei: '完成形', seisaku: '制作中',                 // 上の帯（midashi.txt で変えた物が優先）
    tanomi_bango: '頼み {i}/{n}',                        // 上の帯の左（頼みの文を出す時）
    ima: 'いま：', gyo: '行', sokudo: '約{n}倍速', jikoku: '実際の作業 {ima} / {zentai}',
    utteiru: '打っている', keshiteiru: '消している', kesu: '消す：', tanomi: '頼み',
    ugoki: '動き', ugoki_setsumei: '開いた時と下へ流した時', ugokasu: '動かしてみる', dekiagari: 'できあがり',
    owari_1: '頼み {tanomi}回・書きこみ {kaki}回', owari_2: '実際は {fun}分', owari_3: '約{n}倍の早回し', owari_4: '作業の記録から再現した画面',
    view_web: 'PC', view_sp: 'スマホ', view_svg: '図', view_mermaid: '図', view_dot: '図', view_python: 'グラフ', view_blender: 'Blender',
    cat_hone: '骨組み', cat_mitame: '見た目', cat_ugoki: '動き', cat_shikumi: 'しくみ', cat_code: 'コード', cat_data: 'データ', cat_zu: '図',
    cat_katachi: '形', cat_iro: '色', cat_hikari: '光とカメラ',
  },
  en: {
    hajime: 'From a blank page to this',
    kansei: 'Finished', seisaku: 'Building',
    tanomi_bango: 'Prompt {i}/{n}',
    ima: 'Now: ', gyo: 'lines', sokudo: '~{n}× speed', jikoku: 'Real time {ima} / {zentai}',
    utteiru: 'Typing', keshiteiru: 'Deleting', kesu: 'Delete: ', tanomi: 'Prompt',
    ugoki: 'Motion', ugoki_setsumei: 'On load, and scrolling down', ugokasu: 'Trying it out', dekiagari: 'Finished',
    owari_1: '{tanomi} prompts · {kaki} edits', owari_2: 'Real time: {fun} min', owari_3: '~{n}× faster', owari_4: 'Rebuilt from the session log',
    view_web: 'PC', view_sp: 'Phone', view_svg: 'Diagram', view_mermaid: 'Diagram', view_dot: 'Diagram', view_python: 'Chart', view_blender: 'Blender',
    cat_hone: 'Structure', cat_mitame: 'Style', cat_ugoki: 'Motion', cat_shikumi: 'Logic', cat_code: 'Code', cat_data: 'Data', cat_zu: 'Diagram',
    cat_katachi: 'Shape', cat_iro: 'Color', cat_hikari: 'Light & camera',
  },
};
// uchi.mjs が付ける種類（日本語の名前）→ 言葉の名前
export const CAT_ID = { '骨組み': 'cat_hone', '見た目': 'cat_mitame', '動き': 'cat_ugoki', 'しくみ': 'cat_shikumi', 'コード': 'cat_code', 'データ': 'cat_data', '図': 'cat_zu',
  '形': 'cat_katachi', '色': 'cat_iro', '光とカメラ': 'cat_hikari', 'グラフ': 'cat_zu' };

export function kotoba(settei = {}) {
  const base = KOTOBA[settei.lang] || KOTOBA.ja;
  const over = settei.kotoba || {};
  const bad = Object.keys(over).filter(k => !(k in base));
  if (bad.length) console.log(`設定の kotoba に知らない名前があります（使いません）：${bad.join('・')}。使える名前は README の表`);
  return { ...base, ...Object.fromEntries(Object.entries(over).filter(([k]) => k in base)) };
}
