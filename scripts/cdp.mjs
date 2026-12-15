// cdp.mjs ― 入っている Chrome を窓なしで起こし、node だけ（追加の部品なし）で動かす
// つなぎ方はパイプ（--remote-debugging-pipe）。番号で待ち受けないので、同じパソコンのほかのプログラムからは使えない
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function findChrome() {
  const home = os.homedir();
  const c = [process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    path.join(home, 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    path.join(home, 'Applications/Chromium.app/Contents/MacOS/Chromium'),
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
    '/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable', '/opt/microsoft/msedge/msedge', '/opt/google/chrome/chrome'];
  const hit = c.find(p => p && fs.existsSync(p));
  if (!hit) throw new Error('Chrome（または Edge）が見つかりません。環境変数 CHROME に、Chrome の実行ファイルの場所を入れてください（Mac は .app の中の Contents/MacOS/Google Chrome）');
  return hit;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 起こした Chrome は、途中で止まっても残さない
const LIVE = new Set();
process.on('exit', () => { for (const p of LIVE) try { p.kill('SIGKILL'); } catch {} });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

// 仮のプロフィールは、専用の置き場（一時フォルダの dekiagari-chrome）の中にだけ作り、そこだけを片づける
const OKIBA = path.join(os.tmpdir(), 'dekiagari-chrome');
try {
  const old = d => Date.now() - fs.statSync(d).mtimeMs > 6 * 3600e3;
  if (fs.existsSync(OKIBA)) for (const x of fs.readdirSync(OKIBA, { withFileTypes: true }))
    if (x.isDirectory() && /^p-[A-Za-z0-9]{6}$/.test(x.name) && old(path.join(OKIBA, x.name))) fs.rm(path.join(OKIBA, x.name), { recursive: true, force: true }, () => {});
  // 前の版が一時フォルダの直下に残した物（名前の形と、中が Chrome のプロフィールであることを確かめてから）
  for (const x of fs.readdirSync(os.tmpdir(), { withFileTypes: true })) {
    if (!x.isDirectory() || !/^dekiagari-[A-Za-z0-9]{6}$/.test(x.name)) continue;
    const d = path.join(os.tmpdir(), x.name);
    if (['Local State', 'Default', 'DevToolsActivePort'].some(n => fs.existsSync(path.join(d, n))) && old(d)) fs.rm(d, { recursive: true, force: true }, () => {});
  }
} catch {}

export async function openChrome({ width = 1280, height = 800, offline = false, mobile = false, dsf = 1 } = {}) {
  fs.mkdirSync(OKIBA, { recursive: true });
  const prof = fs.mkdtempSync(path.join(OKIBA, 'p-'));
  const args = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-sync', '--disable-extensions', '--disable-component-update',
    '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--remote-debugging-pipe', `--user-data-dir=${prof}`, `--window-size=${width},${height}`];
  // 囲い（sandbox）を外すのは、使う人が DK_NO_SANDBOX=1 を付けた時だけ（Docker・root など、外さないと起きない所のため）
  if (process.env.DK_NO_SANDBOX === '1') args.push('--no-sandbox');
  else if (process.platform === 'linux' && process.getuid?.() === 0)
    throw new Error('root では Chrome の囲い（sandbox）が使えません。ふつうのユーザーで動かすか、分かったうえで DK_NO_SANDBOX=1 を付けてください');
  // 外と通信しない：名前引きを止め、数字のアドレスあても、つながらない中継（127.0.0.1:9）へ送る。127.0.0.1 そのものは中継を通らない
  if (offline) args.push('--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--proxy-server=http://127.0.0.1:9', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp');
  args.push('about:blank');
  const proc = spawn(findChrome(), args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  LIVE.add(proc); proc.once('exit', () => LIVE.delete(proc));
  const wr = proc.stdio[3], rd = proc.stdio[4];

  let id = 0, buf = '', dead = null; const wait = new Map(); const listeners = [];
  const MATE = +(process.env.DK_CHROME_MS || 60000);
  const owaru = why => { if (dead) return; dead = why; for (const w of wait.values()) w.reject(new Error(why)); wait.clear(); };
  proc.once('error', e => owaru('Chrome を起こせません：' + e.message));
  proc.once('exit', () => owaru('Chrome が止まった'));
  rd.on('error', () => owaru('Chrome とのつながりが切れた'));
  wr.on('error', () => owaru('Chrome とのつながりが切れた'));
  rd.setEncoding('utf8');
  rd.on('data', d => {
    buf += d; let k;
    while ((k = buf.indexOf('\0')) >= 0) {
      const s = buf.slice(0, k); buf = buf.slice(k + 1);
      let m; try { m = JSON.parse(s); } catch { continue; }
      if (m.id && wait.has(m.id)) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); }
      else if (m.method) listeners.forEach(f => f(m));
    }
  });
  // 返事が来ない時は、待ち続けずに止める（打ちかけのページで Chrome が黙ることがある）
  let sid = null;
  const raw = (method, params = {}, toPage = true, ms = MATE) => new Promise((resolve, reject) => {
    if (dead) return reject(new Error(dead));
    const i = ++id;
    const tm = setTimeout(() => { if (wait.delete(i)) reject(new Error(`Chrome の返事がない（${method}・${ms / 1000}秒）`)); }, ms);
    wait.set(i, { resolve: v => { clearTimeout(tm); resolve(v); }, reject: e => { clearTimeout(tm); reject(e); } });
    wr.write(JSON.stringify({ id: i, method, params, ...(toPage && sid ? { sessionId: sid } : {}) }) + '\0');
  });
  const send = (method, params) => raw(method, params, true);
  const kill = () => { try { proc.kill('SIGKILL'); } catch {} };
  try {
    // 最初のページにつなぐ（起きるまで、30秒まで待つ）
    let page;
    for (let i = 0; i < 60 && !page; i++) {
      const r = await raw('Target.getTargets', {}, false, 30000);
      page = r.targetInfos.find(t => t.type === 'page');
      if (!page) await sleep(100);
    }
    if (!page) page = { targetId: (await raw('Target.createTarget', { url: 'about:blank' }, false)).targetId };
    sid = (await raw('Target.attachToTarget', { targetId: page.targetId, flatten: true }, false)).sessionId;
    await raw('Browser.setDownloadBehavior', { behavior: 'deny' }, false).catch(() => {});   // ページからのダウンロードはさせない
  } catch (e) { kill(); throw new Error('Chrome につながりません（' + e.message + '）'); }

  await send('Page.enable');
  await send('Runtime.enable');
  // ダイアログはすぐ閉じる（待つと、その手で止まる）。confirm・prompt は「いいえ」にする（作品の「消しますか」に「はい」と答えない）
  listeners.push(m => {
    if (m.method === 'Page.javascriptDialogOpening' && m.sessionId === sid)
      send('Page.handleJavaScriptDialog', { accept: m.params.type === 'alert' || m.params.type === 'beforeunload' }).catch(() => {});
  });
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dsf, mobile });
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const api = {
    send,
    on(f) { listeners.push(m => { if (m.sessionId === sid) f(m); }); },
    async goto(url, settle = 400) {
      let loaded = false; const f = m => { if (m.method === 'Page.loadEventFired' && m.sessionId === sid) loaded = true; };
      listeners.push(f);
      const nav = await send('Page.navigate', { url });
      if (nav.errorText) {
        listeners.splice(listeners.indexOf(f), 1);
        throw new Error('ページを開けません ' + nav.errorText);
      }
      for (let i = 0; i < 100 && !loaded; i++) await sleep(50);
      listeners.splice(listeners.indexOf(f), 1);
      await sleep(settle);
    },
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async fullShot(maxH = 4000, format = 'png', quality = 85) {   // ページ全体を縦長に1枚で
      const m = await send('Page.getLayoutMetrics');
      const cs = m.cssContentSize || m.contentSize;
      const h = Math.max(height, Math.min(Math.ceil(cs.height), maxH));
      // 画面に収まるページは、大きさを変えずに撮る（変えると canvas が消され、時計を止めたページでは描き直されない）
      const r = await send('Page.captureScreenshot', { format, ...(format === 'jpeg' ? { quality } : {}), captureBeyondViewport: h > height, clip: { x: 0, y: 0, width, height: h, scale: 1 } });
      return { png: Buffer.from(r.data, 'base64'), height: h };
    },
    async shot(format = 'jpeg', quality = 92) {
      const r = await send('Page.captureScreenshot', { format, quality, optimizeForSpeed: true });
      return Buffer.from(r.data, 'base64');
    },
    close() {
      // Windows は Chrome が止まりきるまでプロフィールを消せないので、止まってから消す
      const rm = () => fs.rm(prof, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }, () => {});
      if (proc.exitCode !== null || proc.signalCode) return rm();
      proc.once('exit', rm);
      raw('Browser.close', {}, false, 3000).catch(() => {});
      setTimeout(kill, 3000).unref();
    },
  };
  return api;
}
