// utsushi.mjs ― 手ごとのページを、ディスクに書かずにその場で組み立てて渡す小さな置き場（127.0.0.1 だけ）
// /<手の番号>/<ファイル> を頼まれたら：その手で打っている途中のファイル → 組み立てた中身（打ちかけは閉じる字を足す）／
// ほかの記録にあるファイル → その記録の時点の中身（その時点でまだ無ければ「無い」）／どの記録にも無いファイル（作り手が置いた画像など）→ 作ったフォルダの今の物
// web でない種類（svg・mermaid・dot・python・blender）は、入口のファイルの代わりに「その図を描いて見せるページ」を渡す
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const TYPE = { html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', txt: 'text/plain', md: 'text/plain', glb: 'model/gltf-binary', gltf: 'model/gltf+json',
  hdr: 'application/octet-stream', wasm: 'application/wasm' };
const typeOf = p => { const t = TYPE[path.extname(p).slice(1).toLowerCase()] || 'application/octet-stream'; return /^(text|application\/json)/.test(t) ? t + '; charset=utf-8' : t; };

// 止め絵を撮る時に、ページを開く前に入れる「時計を止める仕掛け」：requestAnimationFrame・performance.now・Date.now を止め、
// __dkAdvance(ミリ秒, 1秒のコマ数) で決まった分だけ進める。canvas・Three.js などの動き続ける絵も、毎回同じ瞬間を撮れる
// 動いている所を撮る時は、URL に ?dkreal を付けて、仕掛けを外す
export const SHIM = `(() => {
  const broken = e => { if (e) window.__dkBroken = String(e.message || e).slice(0, 120); };
  addEventListener('error', ev => broken(ev.error || ev.message), true);
  addEventListener('unhandledrejection', ev => broken(ev.reason || 'Promise error'));
  if (/[?&]dkreal\\b/.test(location.search)) return;
  const realRAF = window.requestAnimationFrame.bind(window);
  let now = 0, id = 0; const base = Date.now(), q = new Map();
  window.__dkRealRAF = realRAF;
  performance.now = () => now;
  Date.now = () => base + now;
  window.requestAnimationFrame = cb => { q.set(++id, cb); return id; };
  window.cancelAnimationFrame = i => { q.delete(i); };
  // 打ちかけのコードで動かない時の印（作った人は、この途中の形を開いていない）。撮る側は前の絵を使う
  window.__dkAdvance = (ms, fps = 12) => {
    const dt = 1000 / fps;
    for (let t = 0; t < ms; t += dt) { now += dt; const cbs = [...q.values()]; q.clear(); for (const cb of cbs) { try { cb(now); } catch (e) { broken(e); console.error(e); } } }
    return now;
  };
})();`;

// --mawaru（web）：three.js の場面のカメラを、外から縦の線のまわりに回す。ページが読んだのと同じ 'three'（import map の CDN）をもう一度読み、
// 同じ部品を書きかえる：renderer.render は「場面を整える → カメラを整える」の順に呼ぶので、場面の直後に整えられたカメラだけを回す（光の影のカメラは回さない）。
// ページのコードは変えない。npm で組み立てたページ（three が1つのファイルに入っている）には効かない（false を返す）
export const ORBIT = `(async () => {
  if (window.__dkOrbitSet) return true;
  let T; try { T = await import('three'); } catch (e) { return false; }
  if (!T.Camera || !T.Object3D) return false;
  const O = T.Object3D.prototype, C = T.Camera.prototype, oO = O.updateMatrixWorld, oC = C.updateMatrixWorld;
  let next = false, yaw = 0, pv = null;
  const R = new T.Matrix4(), M1 = new T.Matrix4(), M2 = new T.Matrix4();
  O.updateMatrixWorld = function (f) { oO.call(this, f); if (this.isScene) { window.__dkScene = this; next = true; } };
  C.updateMatrixWorld = function (f) {
    oC.call(this, f);
    if (!next || this.parent) return;
    next = false; window.__dkCam = this;
    if (!yaw || !pv) return;
    R.makeRotationY(yaw * Math.PI / 180); M1.makeTranslation(pv[0], pv[1], pv[2]); M2.makeTranslation(-pv[0], -pv[1], -pv[2]);
    this.matrixWorld.premultiply(M2).premultiply(R).premultiply(M1);
    this.matrixWorldInverse.copy(this.matrixWorld).invert();
  };
  window.__dkOrbitSet = (y, p) => { yaw = y; pv = p; };
  // 回す中心：カメラの向きの線の上で、物（床のような大きな物は除く）の真ん中の遠さの所（Blender と同じ決め方）
  window.__dkPivot = () => {
    const s = window.__dkScene, c = window.__dkCam; if (!s || !c) return null;
    const cp = new T.Vector3().setFromMatrixPosition(c.matrixWorld), fw = new T.Vector3(); c.getWorldDirection(fw);
    const b = new T.Box3(), v = new T.Vector3(), sz = new T.Vector3(), ds = [];
    s.traverse(o => { if (!o.isMesh || !o.visible) return; b.setFromObject(o); if (b.isEmpty()) return; b.getSize(sz); if (Math.max(sz.x, sz.y, sz.z) > 100) return; b.getCenter(v); ds.push(v.sub(cp).dot(fw)); });
    ds.sort((a, z) => a - z);
    return cp.addScaledVector(fw, ds.length ? Math.max(0.5, ds[ds.length >> 1]) : 10).toArray();
  };
  return true;
})()`;

const js = s => JSON.stringify(s).replace(/</g, '\\u003c');
const FIT = `<script>window.__dkFit = () => { const v = document.querySelector('#g svg'); if (!v) return; const b = v.viewBox && v.viewBox.baseVal && v.viewBox.baseVal.width ? v.viewBox.baseVal : v.getBBox(); const k = Math.min(innerWidth * 0.92 / b.width, innerHeight * 0.88 / b.height, 2.0); v.style.maxWidth = 'none'; v.style.maxHeight = 'none'; v.style.width = (b.width * k) + 'px'; v.style.height = (b.height * k) + 'px'; };</script>`;
// 図を画面に合わせて大きくする（書き始めの小さい図が巨大にならないよう、2倍まで）
const BASE = bg => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:${bg}}body{display:grid;place-items:center;overflow:hidden}#g{display:grid;place-items:center;width:100vw;height:100vh}#g svg,#g img{max-width:94vw;max-height:92vh;width:auto;height:auto}</style></head><body>${FIT}<div id="g">`;
// 図を描いて見せるページ。描けなかった時は __dkError を立てる（撮る側は前の絵を使う）
function wrapPage(kind, body) {
  if (kind === 'svg') return BASE('#fff') + body + '</div><script>window.__dkFit(); window.__dkReady = true; if (!document.querySelector("#g svg")) window.__dkError = "svg なし";</script></body></html>';
  if (kind === 'mermaid') return BASE('#fff') + `</div><script>window.__dkWait = true;</script><script type="module">
import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.esm.min.mjs';
mermaid.initialize({ startOnLoad: false, theme: 'neutral', fontFamily: '"Noto Sans JP","Yu Gothic UI",sans-serif' });
try { if (!${js(body)}.trim()) throw new Error('空'); const r = await mermaid.render('dkg', ${js(body)}); document.getElementById('g').innerHTML = r.svg; window.__dkFit(); }
catch (e) { window.__dkError = String(e); document.querySelectorAll('[id^="ddkg"],#dkg').forEach(n => n.remove()); }
window.__dkReady = true;
</script></body></html>`;
  if (kind === 'dot') return BASE('#fff') + `</div><script>window.__dkWait = true;</script><script type="module">
import * as Viz from 'https://cdn.jsdelivr.net/npm/@viz-js/viz@3.32.0/+esm';
try { const viz = await Viz.instance(); document.getElementById('g').appendChild(viz.renderSVGElement(${js(body)})); window.__dkFit(); }
catch (e) { window.__dkError = String(e); }
window.__dkReady = true;
</script></body></html>`;
  // python・blender：先に描いておいた絵（kaku.mjs）を見せる
  const bg = kind === 'blender' ? '#1b1e23' : '#fff';
  return BASE(bg) + `<img id="im" src="__dk.png"></div><script>window.__dkWait = true; const im = document.getElementById('im');
if (im.complete && im.naturalWidth) window.__dkReady = true; else { im.onload = () => window.__dkReady = true; im.onerror = () => { im.remove(); window.__dkError = 'まだ絵なし'; window.__dkReady = true; }; }</script></body></html>`;
}

// ファイル別に直前の復元位置を覚える。並列撮影で過去に戻るときは初期値から辿る。
const histories = new WeakMap();
function idsAt(U,e,g) {
  let files = histories.get(U);
  if (!files) {
    files = new Map();
    for (const step of U.events) {
      if (step.base) continue;
      if (!files.has(step.file)) files.set(step.file,{steps:[],pos:0});
      files.get(step.file).steps.push(step);
    }
    histories.set(U,files);
  }
  const h = files.get(g);
  const base = Object.hasOwn(U.baseFiles || {},g) ? U.baseFiles[g] : null;
  if (!h || e.k < h.steps[0].k) return base;
  if (!h.pos || h.steps[h.pos-1].k > e.k) {
    h.ids = base ? base.slice() : [];
    h.pos = 0;
  }
  while (h.pos < h.steps.length && h.steps[h.pos].k <= e.k) {
    const s = h.steps[h.pos++], i = s.at-s.offset;
    if (s.kind === 'del') h.ids.splice(s.at,s.n);
    else if (s.n < 8192) h.ids.splice(s.at,0,...s.lines.slice(i,i+s.n));
    else h.ids = h.ids.slice(0,s.at).concat(s.lines.slice(i,i+s.n),h.ids.slice(s.at));
  }
  return h.ids;
}

export function bodyOf(U,e) {
  const lines = (U.compact ? idsAt(U,e,e.file) : e.lines).map(i=>U.L[i]);
  if (e.closed) lines.splice(e.at+(e.kind === 'add' ? e.n : 0),0,e.closed);
  return lines.join('\n');
}
export function fileAt(U,e,g) {
  if (g === e.file) return bodyOf(U,e);
  const other = U.compact ? idsAt(U,e,g) : (e.base ? U.baseFiles : U.snaps?.[e.rec])?.[g];
  return Array.isArray(other) ? other.map(i=>U.L[i]).join('\n') : null;
}

// kaku: { 手の番号: 描いた絵の場所 | null }（python・blender）。描けなかった手は、その前で描けた絵を使う
export async function serve(U, moto, { kaku, onRequest } = {}) {
  const byK = new Map(U.events.map(e => [e.k, e]));
  const kind = U.kind || 'web';
  const pngOf = k => { for (let j = k; j >= 0; j--) if (kaku?.[j]) return kaku[j]; return null; };
  const root = moto && path.resolve(moto);
  let realRoot = null; try { realRoot = root && fs.realpathSync.native(root); } catch {}
  // 記録に出てくるファイル（その手の時点でまだ無い物は、今のフォルダの物を渡さない＝後で作る物が前の手に出ない）
  const known = new Set([...Object.keys(U.baseFiles || {}),...U.events.map(e => e.file)]);
  for (const sn of Object.values(U.snaps || {})) for (const g of Object.keys(sn || {})) known.add(g);
  let port = 0;
  const server = http.createServer((req, res) => {
    // ほかのサイトの名前で呼ばれた物は断る（名前の向き先を 127.0.0.1 に変える手口のため）
    if (req.headers.host !== `127.0.0.1:${port}`) { res.writeHead(403); return res.end(); }
    let pth; try { pth = decodeURIComponent(req.url.split('?')[0].split('#')[0]); } catch { res.writeHead(400); return res.end(); }
    let m = pth.match(/^\/(\d+)\/(.*)$/);
    // 頭が / の読みこみ（/style.css など）は、読みこんだページの手（Referer）の中の物として渡す
    const fromRoot = !m;
    if (!m) { const r = (req.headers.referer || '').match(/^https?:\/\/[^/]+\/(\d+)\//); if (r) m = [null, r[1], pth.replace(/^\/+/, '')]; }
    const e = m && byK.get(+m[1]); const g = m ? (m[2] || U.entry) : '';
    // 点で始まる物（.env・.git など）は渡さない。\ ・: ・NUL の入った名前、点や空白で終わる名前も断る（Windows の別の書き方で、点の止めを抜けないように）
    if (/[\\:\0]/.test(g) || g.split('/').some(x => x.startsWith('.') || /[. ]$/.test(x))) { res.writeHead(404); return res.end(); }
    // 手ごとに中身が変わるので、覚えさせない（/style.css のように手の番号が付かない読みこみで、前の手の物が残らないように）
    const send = (body, p) => { res.writeHead(200, { 'Content-Type': typeOf(p), 'Cache-Control': 'no-store' }); res.end(body); };
    if (!e) { res.writeHead(404); return res.end(); }
    if (kind !== 'web' && g === U.entry) return send(wrapPage(kind, fileAt(U, e, U.entry) ?? ''), 'x.html');
    if (kind !== 'web' && g === path.posix.join(path.posix.dirname(U.entry),'__dk.png')) { const p = pngOf(e.k); if (p && fs.existsSync(p)) return send(fs.readFileSync(p), p); res.writeHead(404); return res.end(); }
    // まだ作られていない参照先（404）も記録し、後で作成される手を撮影する。
    if (kind === 'web' && known.has(g)) onRequest?.(e.k,g);
    // /js/main.js の中の相対 import や CSS の url() にも同じ時点を引き継ぐ。
    if (fromRoot && kind === 'web' && /\.(?:m?js|css)$/i.test(g) && req.method === 'GET') {
      res.writeHead(307, {Location:'/'+e.k+'/'+req.url.replace(/^\/+/,''), 'Cache-Control':'no-store'});
      return res.end();
    }
    const t = fileAt(U, e, g);
    if (t != null) return send(t, g);
    if (known.has(g)) { res.writeHead(404); return res.end(); }   // 記録にはあるが、この手の時点ではまだ無い
    // 作ったフォルダの今の物：リンクをたどった先の本当の場所で、作ったフォルダの中か・点で始まる物でないかを確かめる
    try {
      const rp = fs.realpathSync.native(path.resolve(root, g)), rel = path.relative(realRoot, rp);
      if (realRoot && rel && !rel.startsWith('..') && !path.isAbsolute(rel) && !rel.split(path.sep).some(x => x.startsWith('.')) && fs.statSync(rp).isFile())
        return send(fs.readFileSync(rp), g);
    } catch {}
    res.writeHead(404); res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  const enc = p => p.split('/').map(encodeURIComponent).join('/');   // # ? % の入った名前も開けるように
  return { url: (k,page=U.entry) => `http://127.0.0.1:${port}/${k}/${enc(page)}`, close: () => server.close() };
}
