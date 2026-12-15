// fuseru.mjs ― 動画に映る文字から、見せてはいけない物を伏せる（コードの行・「いま」の行・上の帯・ファイル名の札）
// 伏せる物：鍵やトークンの形をした文字列・秘密らしい名前の値（password = "…"・API_KEY=… など）・接続文字列や URL の中のパスワード・
//   秘密鍵のかたまり（何行あっても）／ホームフォルダとユーザー名／メールアドレス／電話番号／設定で足した言葉
// 形で見つける方式なので、抜けは残る（README の注意）。作品のファイルそのものは変えない（ページの画面に出る物は伏せられない）
import os from 'node:os';

export const MASK = '••••••';
const KAGI = [
  /sk-ant-[A-Za-z0-9_\-]{10,}/g, /\bsk-(?:proj-)?[A-Za-z0-9_\-]{16,}/g, /\bgh[pousr]_[A-Za-z0-9]{20,}/g, /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, /\bAIza[0-9A-Za-z_\-]{35}\b/g, /\bxox[abprse]-[A-Za-z0-9-]{10,}/g, /\bglpat-[A-Za-z0-9_\-]{20,}/g,
  /\b[srp]k_(?:live|test)_[A-Za-z0-9]{10,}/g, /\bwhsec_[A-Za-z0-9]{20,}/g, /\bhf_[A-Za-z0-9]{30,}/g, /\bnpm_[A-Za-z0-9]{30,}/g,
  /\bSG\.[\w-]{16,}\.[\w-]{16,}/g, /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/g,
  /https:\/\/hooks\.slack\.com\/services\/[\w\/]+/g, /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/[\w\/-]+/g,
  /\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{2,}\.[A-Za-z0-9_\-]{10,}/g, /\b(Bearer|Basic)\s+[A-Za-z0-9._\-+/=]{16,}/g,
];
// 秘密らしい名前：名前を小文字の _ 区切りにして（apiKey → api_key、db-password → db_password）、終わりの部分で決める
//   author・authDomain・max_tokens・tokenType・passwordLabel・BYPASS・MONKEY などは秘密の名前にしない
const HIMITSU = /(^|_)(password|passwd|passphrase|pwd|pass|secret|secrets|token|api_?key|apikey|access_?key|secret_?key|private_?key|client_?secret|auth_?token|access_?token|refresh_?token|id_?token|bearer_?token|signing_?key|encryption_?key|master_?key|session_?key|session_?secret|app_?key|app_?secret|license_?key|credential|credentials|webhook|webhook_?url|dsn|database_?url|db_?url|connection_?string|conn_?str|auth_?key|auth)$/;
const snake = n => n.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[.\-\s]+/g, '_').toLowerCase();
export const himitsuName = n => HIMITSU.test(snake(n.replace(/^_+/, '')));
// コードの式らしい値（伏せない）：名前・名前.名前・呼び出し・[ { ( で始まる物・null などのことば
const SHIKI = /^(?:[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\[[^\]]*\]|\([^)]*\))*\s*[;,]?|[\[{(].*|.*\)\s*[;,]?)$/;
// 引用符でくくった値：api_key = "…"・"password": "…"・os.environ["API_KEY"] = "…"
const DAINYU = /(["'`]?)([A-Za-z_$][\w$.\-]*)\1(\]?)(\s*(?:=(?![=>])|:(?![:=]))\s*)(["'`])((?:\\.|(?!\5)[^\\\n])*)\5/g;
// 行まるごとの「名前 = 値」（.env・YAML・INI・docker-compose・シェル）。行の頭の - ・export・set・ENV・ARG も許す
const GYO = /^(\s*(?:-\s+|export\s+|set\s+|ENV\s+|ARG\s+)?)(["']?)([A-Za-z_$][\w$.\-]*)\2(\s*(?:=|:(?!:))\s*)(?!["'`])(.+?)(\s+#.*)?$/;
// 文字列の中のヘッダー：X-API-Key: …・Authorization: …
const HEADER = /(\b(?:X-)?[A-Za-z-]*(?:api-?key|token|secret|auth(?:orization)?)[A-Za-z-]*\s*:\s*)(?!Bearer\b|Basic\b)([^\s"'`,;]{6,})/gi;
// URL・接続文字列の中のパスワード：scheme://user:pass@host・Password=…;
const URLPASS = /(\b[a-z][a-z0-9+.\-]*:\/\/[^\s:\/@"'`]*:)([^\s\/@"'`]+)@/gi;
const QUERY = /([?&](?:api[_-]?key|apikey|key|token|access_token|auth|secret|sig|signature|password|pwd|client_secret)=)([^&\s"'#`]+)/gi;
// 接続文字列（Server=db;Password=…;）：; で区切られた中の Password= だけ（コードの password = args.password は式なので、ここでは見ない）
const CONNSTR1 = /(;\s*(?:password|pwd)\s*=\s*)([^;"'\s]+)/gi;
const CONNSTR2 = /((?:^|["'])\s*(?:password|pwd)\s*=\s*)([^;"'\s]+)(?=\s*;)/gi;
const NPMRC = /(:_auth(?:Token)?\s*=\s*)(\S+)/g;
const MAIL = /[\p{L}\p{N}._%+-]+(?:@|%40)[A-Za-z0-9.-]+\.([A-Za-z]{2,})/gu;   // 山田@example.com のように、@ の前が日本語の物も
const NOT_MAIL_TLD = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'ico', 'bmp', 'css', 'js', 'mjs', 'ts', 'json', 'html', 'py', 'md', 'txt', 'map']);
const DENWA = /(?<![\d-])(?:(?:\+81[-\s]?|0)\d{1,4}[-\s]\d{1,4}[-\s]\d{3,4}|0[789]0\d{8})(?![\d-])/g;
const PEM0 = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----/, PEM1 = /-----END [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----/;
// ユーザー名がよくある言葉の時は、ホームフォルダの中だけで伏せる（<main>・Math.max・:root が伏せ字だらけにならないように）
const YOKUARU = new Set(['main', 'max', 'min', 'root', 'user', 'users', 'admin', 'test', 'dev', 'home', 'app', 'web', 'data', 'guest', 'owner', 'default', 'public', 'ubuntu', 'pi', 'me', 'pc']);
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 秘密鍵のかたまりの行（BEGIN から END まで）を、中身の文字列から集める。END の無い BEGIN は、その行だけ
export function pemLines(texts) {
  const set = new Set();
  for (const t of texts) {
    if (!t || !PEM0.test(t)) continue;
    // かたまりの中でも、鍵の字（英数字と + / =）の行と、BEGIN・END の行だけを集める（「}」のような行を入れると、ほかのファイルの同じ行まで伏せる）
    const kagiGyo = l => PEM0.test(l) || PEM1.test(l) || /^[A-Za-z0-9+\/=]{16,}$/.test(l.replace(/["'`,+;\s]|\\n/g, '')) || /^[\w-]+:\s*\S/.test(l.trim());
    let buf = null;
    for (const l of t.split('\n')) {
      if (PEM0.test(l)) { if (buf) set.add(buf[0]); buf = []; }
      if (buf) buf.push(l);
      if (buf && PEM1.test(l)) { buf.filter(kagiGyo).forEach(x => set.add(x)); buf = null; }
    }
    if (buf) set.add(buf[0]);
  }
  return set;
}

// conf：その行のファイルの種類。'all'＝.env・.npmrc など（値を全部伏せる）／'kv'＝YAML・INI など（秘密の名前の値は、式に見えても伏せる）／false＝コード
export function makeFuseru(opt = {}, pem = new Set()) {
  const o = { kagi: true, home: true, mail: true, denwa: true, kotoba: [], ...opt };
  const home = os.homedir(), user = (() => { try { return os.userInfo().username; } catch { return ''; } })();
  const homeRe = [
    new RegExp(esc(home).replace(/\\\\/g, '[\\\\/]+'), 'gi'),                   // このパソコンのホーム（\ と / のどちらでも）
    /\b[A-Za-z]:[\\/]+Users[\\/]+(?:[^\\/:*?"<>|\r\n]+(?=[\\/])|[^\\/\s"'`<>:|]+)/gi,   // ほかの人の Windows のホーム（名前に空白があっても）
    /\/mnt\/[a-z]\/users\/[^\/\s"'`<>]+/gi, /\/Users\/[^\/\s"'`<>]+(?=\/)/g, /\/home\/[^\/\s"'`<>]+(?=\/)/g,
  ];
  const userRe = user && user.length >= 3 && !YOKUARU.has(user.toLowerCase()) ? new RegExp(`(?<![A-Za-z0-9_])${esc(user)}(?![A-Za-z0-9_])`, 'gi') : null;
  const extra = (o.kotoba || []).filter(Boolean).sort((a, b) => b.length - a.length)
    .map(w => new RegExp(/^[\w]+$/.test(w) ? `(?<![A-Za-z0-9_])${esc(w)}(?![A-Za-z0-9_])` : esc(w), 'gi'));
  let n = 0;
  const kakusu = (m, pre) => { n++; return pre + MASK; };   // replace の受け取り方（全体, 前の部分, 値）に合わせる
  const fuseru = (s, conf = false) => {
    if (typeof s !== 'string' || !s) return s;
    let t = s;
    if (o.kagi) {
      if (pem.has(s)) { n++; return MASK; }
      if (PEM0.test(t)) { n++; return t.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----.*/, MASK); }
      for (const re of KAGI) t = t.replace(re, () => { n++; return MASK; });
      t = t.replace(URLPASS, (m, a) => { n++; return a + MASK + '@'; });
      t = t.replace(QUERY, kakusu);
      t = t.replace(NPMRC, kakusu);
      t = t.replace(CONNSTR1, kakusu).replace(CONNSTR2, kakusu);
      t = t.replace(HEADER, (m, a) => himitsuName(a.replace(/[\s:]+$/, '')) || /authorization/i.test(a) ? kakusu(m, a) : m);
      t = t.replace(DAINYU, (m, q0, name, br, eq, q, v) => v && v !== MASK && himitsuName(name) ? (n++, q0 + name + q0 + br + eq + q + MASK + q) : m);
      const g = t.match(GYO);
      if (g && !/^\s*(\/\/|#|;)/.test(t)) {
        const [, head, q0, name, eq, v, cmt = ''] = g;
        // 大文字の名前と = のあいだに空白が無い形（API_KEY=abc・export TOKEN=abc）は、シェルや .env の書き方なので、式に見えても伏せる
        const envStyle = /^[A-Z][A-Z0-9_]*$/.test(name) && !/\s/.test(eq) && eq.includes('=');
        const yes = v.trim() && v.trim() !== MASK && !v.includes(MASK) && (conf === 'all' || (himitsuName(name) && (conf || envStyle || !SHIKI.test(v.trim()))));
        if (yes) { n++; t = head + q0 + name + q0 + eq + MASK + cmt; }
      }
    }
    if (o.home) {
      for (const re of homeRe) t = t.replace(re, () => { n++; return '~'; });
      if (userRe) t = t.replace(userRe, () => { n++; return '***'; });
    }
    if (o.mail) t = t.replace(MAIL, (m, tld) => NOT_MAIL_TLD.has(tld.toLowerCase()) ? m : (n++, '***@***'));
    if (o.denwa) t = t.replace(DENWA, () => { n++; return '***-****-****'; });
    for (const re of extra) t = t.replace(re, () => { n++; return '***'; });
    return t;
  };
  fuseru.count = () => n;
  return fuseru;
}
