import fs from 'node:fs';
import path from 'node:path';
import { inspectImages } from './capture.mjs';

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const retry='--matsu を増やして --kara toru から再試行してください';

export async function ready(c,url,button) {
  const deadline=Date.now()+10000;
  while (Date.now()<deadline) {
    const status=await c.eval('('+function(expected,selector){
      if (location.origin+location.pathname!==expected || window.__dkError || window.__dkBroken) return 'broken';
      if (document.readyState!=='complete' || document.fonts?.status==='loading' ||
          (window.__dkWait && !window.__dkReady) || document.querySelector('body[aria-busy=true],main[aria-busy=true]'))
        return 'waiting';
      for (const img of document.images) {
        if (!img.currentSrc || img.loading==='lazy' || !img.getClientRects().length) continue;
        if (!img.complete) return 'waiting';
        if (!img.naturalWidth) return 'broken';
      }
      if (selector && !document.getElementById(selector.slice(1))) return 'missing';
      return 'ready';
    }.toString()+')('+JSON.stringify(url)+','+JSON.stringify(button)+')');
    if (status==='broken') throw Error('完成画面の読み込みに失敗しました。画像・スクリプト・画面遷移を確認してください');
    if (status==='ready') return;
    if (status==='missing' && Date.now()>deadline-8000) throw Error('指定の開始ボタンが見つかりません。IDを確認し、'+retry);
    await sleep(50);
  }
  throw Error('完成画面が読み込み中のままです。'+retry);
}

// 撮影側が明示したIDだけを対象にする。クリック後の再試行や他のボタンの探索はしない。
export async function pressOnce(c,selector) {
  if (!/^#[A-Za-z][A-Za-z0-9_-]{0,95}$/.test(selector)) throw Error('開始ボタンにはIDを1つ指定してください');
  const ok=await c.eval('('+function(id){
    const matches=document.querySelectorAll(id);
    const el=matches[0];
    if (matches.length!==1 || !(el instanceof HTMLButtonElement) || el.form || el.hasAttribute('form') ||
        el.hasAttribute('formaction') || el.closest('a,form,[inert],[aria-disabled=true]') ||
        el.matches(':disabled') || (el.hasAttribute('type') && el.type!=='button')) return false;
    const box=el.getBoundingClientRect();
    const hit=document.elementFromPoint(box.left+box.width/2,box.top+box.height/2);
    if (!el.contains(hit) || !el.checkVisibility({opacityProperty:true,visibilityProperty:true})) return false;
    el.click();
    return true;
  }.toString()+')('+JSON.stringify(selector)+')');
  if (!ok) throw Error('指定された開始ボタンが非表示・無効・複数・フォーム内などのため操作できません。通常の再生ボタンのIDを確認してください');
}

export async function filmWeb(c,{url,dir,name,seconds,wait,clock,button}) {
  await c.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  try {
    await c.goto(url+(clock?'':'?dkreal'),wait>80 ? wait : 0);
    await ready(c,url,button);
    if (clock && !await c.eval('typeof window.__dkAdvance==="function"')) throw Error('時刻制御が使えません。--tomete 0 で再試行してください');
    if (button) await pressOnce(c,button);
    const frames=[], start=performance.now(), n=Math.max(1,Math.round(seconds*clock));
    for (let i=0;;i++) {
      const t=clock ? i/clock : (performance.now()-start)/1000;
      if (i && (clock ? i>=n : t>=seconds)) break;
      const shot=await c.send('Page.captureScreenshot',{format:'jpeg',quality:90,optimizeForSpeed:true});
      const jpg=path.join(dir,name+'_'+String(i).padStart(4,'0')+'.jpg');
      fs.writeFileSync(jpg,Buffer.from(shot.data,'base64'));
      frames.push({t:+t.toFixed(3),jpg});
      if (clock) await c.eval('window.__dkAdvance('+1000/clock+','+clock+')');
      else await sleep(Math.max(0,1000/30-(performance.now()-start-t*1000)));
    }
    await ready(c,url,'');
    const stats=inspectImages(frames.map(f=>f.jpg),retry);
    return {frames,stats};
  } finally {
    await c.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]}).catch(()=>{});
  }
}

export function classifyWeb(tracks,{button,expect,seconds}) {
  const all=Object.values(tracks);
  if (!all.length || all.some(t=>!t.frames.length)) throw Error('完成撮影が空です。'+retry);
  const moving=all.some(t=>t.stats.transitions>=2);
  if (!moving && (button || expect)) throw Error('完成画面で連続する動きを確認できません。--ugoki_byo を伸ばすか、開始操作が必要なら --start-button "#play" に実際のIDを指定して --kara toru から再試行してください');
  const capture={type:moving ? (button?'button':'autoplay') : 'still',
    seconds:moving ? seconds : 2, frames:Object.fromEntries(Object.entries(tracks).map(([k,t])=>[k,t.frames.length]))};
  const views={};
  for (const [k,t] of Object.entries(tracks)) views[k]=moving ? t.frames : [{t:0,jpg:t.frames.at(-1).jpg}];
  return {capture,views};
}
