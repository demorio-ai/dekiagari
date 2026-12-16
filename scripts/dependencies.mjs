// Python / Blender の復元用。記録されたファイルは現在の写しから除き、各版を一度だけ保存する。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileAt } from './utsushi.mjs';
import { projectFile, utsusu } from './settei.mjs';

const digest = data => crypto.createHash('sha256').update(data).digest('hex');
const key = s => ['win32','darwin'].includes(process.platform) ? s.toLowerCase() : s;

export async function prepareProject(u,dir) {
  const base = path.join(dir,'ba'), blobs = path.join(dir,'data'), src = path.join(dir,'src');
  const initial = u.baseFiles || {};
  const known = new Set([...Object.keys(initial),...u.events.map(e=>e.file)].map(key));
  if (!projectFile(u.entry)) throw new Error('入口の場所を確認してください');
  await fs.promises.rm(base,{recursive:true,force:true});
  for (const d of [base,blobs,src]) fs.mkdirSync(d,{recursive:true});
  const {tag} = utsusu(u.moto,base,u.entry,{skip:f=>known.has(key(f))});
  const files = new Map(), history = new Map(), frames = {}, jobs = new Map(), ids = {};
  const aliases = new Map();
  function update(g,body,k) {
    if (!projectFile(g) || body == null) return;
    if (aliases.has(key(g)) && aliases.get(key(g))!==g) throw new Error('同じ場所を指すファイル名があります');
    aliases.set(key(g),g);
    const hash = digest(body);
    if (files.get(g)===hash) return;
    files.set(g,hash);
    if (g===u.entry) return;
    if (!history.has(g)) history.set(g,[]);
    history.get(g).push([k,hash]);
    const dest = path.join(blobs,hash);
    if (!fs.existsSync(dest)) fs.writeFileSync(dest,body);
  }
  for (const [g,index] of Object.entries(initial)) update(g,index.map(i=>u.L[i]).join('\n'),-1);
  let entry = initial[u.entry]?.map(i=>u.L[i]).join('\n') ?? '';
  for (const [i,e] of u.events.entries()) {
    const next = u.events[i+1];
    if (i && e.kind==='del' && next?.kind==='add' && e.rec===next.rec && next.at===e.at) {
      ids[e.k]=ids[u.events[i-1].k];
      continue;
    }
    if (!e.base) {
      const body = fileAt(u,e,e.file);
      update(e.file,body,e.k);
      if (e.file===u.entry) entry=body;
    }
    const id = digest(JSON.stringify([u.kind,tag,u.entry,[...files]])).slice(0,32);
    ids[e.k]=id;
    if (jobs.has(id)) continue;
    const script = path.join(src,id+'.py');
    fs.writeFileSync(script,entry);
    jobs.set(id,{id,src:script,out:path.join(dir,id+'.png')});
    frames[id]=e.k;
  }
  fs.writeFileSync(path.join(dir,'deps.json'),JSON.stringify({entry:u.entry,frames,history:[...history]}));
  return {base,tag,jobs,ids};
}

// 1プロセスに1つの作業場。元のフォルダや別の並列処理へ書き戻さない。
export async function inProject(dir,env,run) {
  const cwd = fs.mkdtempSync(path.join(dir,'worker-'));
  try {
    await fs.promises.cp(path.join(dir,'ba'),cwd,{recursive:true,mode:fs.constants.COPYFILE_FICLONE});
    return await run({cwd,env:{...env,DK_ROOT:cwd,DK_MANIFEST:path.join(dir,'deps.json'),PYTHONDONTWRITEBYTECODE:'1'}});
  } finally {
    await fs.promises.rm(cwd,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  }
}
