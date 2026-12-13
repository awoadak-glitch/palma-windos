import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

const entry = pathToFileURL(path.resolve(process.argv[3],'bootstrap.mjs')).href;
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'movieverse-test-'));
const profile=path.join(tmp,'profile');
fs.mkdirSync(profile);
fs.writeFileSync(path.join(tmp,'package.json'),JSON.stringify({name:'palma-vision',type:'module',main:'entry.mjs'}));
async function testPage(){
  const wait=async fn=>{
    const end=Date.now()+8500;
    while(Date.now()<end){if(fn())return;await new Promise(r=>setTimeout(r,75));}
    throw Error('Page assertion failed on '+location.hash);
  };
  const noOldName=()=>!/(palma|بالما)/i.test(document.title+' '+document.body.innerText);
  await wait(()=>document.querySelector('.mv-name img')?.naturalWidth>0);
  if(!noOldName()||document.querySelector('.mv-name').textContent.trim()!=='movieverse')throw Error('Incorrect home identity');
  const item={provider:'palma',kind:'movie',id:'brand-test',title:'Saved sample',poster:''};
  localStorage.setItem('palma.favorites',JSON.stringify([item]));
  localStorage.setItem('palma.progress',JSON.stringify({'palma:movie:brand-test:movie':{item,episode:'',duration:160,time:75,updated:Date.now()}}));
  for(const view of ['favorites','history','settings','updates']){
    location.hash='#/'+view;
    await wait(()=>document.body.dataset.view===view&&document.title.includes('movieverse'));
    if(view==='favorites'||view==='history')await wait(()=>document.querySelector('#main').innerText.includes('Saved sample'));
    if(view==='settings')await wait(()=>document.querySelector('.settings-list .mv-badge')?.naturalWidth>0&&document.querySelector('.settings-list').innerText.includes('تحديث movieverse'));
    if(view==='updates')await wait(()=>document.querySelector('#update-version')?.textContent.includes('2.4.')&&document.querySelector('#update-check')&&!document.querySelector('#update-check').disabled);
    if(!noOldName())throw Error('Old brand still visible on '+view);
  }
  return 'movieverse';
}
const source=[
 "import {app,session} from 'electron';import fs from 'node:fs';",
 "const dir="+JSON.stringify(profile)+";app.setPath('userData',dir);app.setPath('sessionData',dir);",
 "app.on('ready',()=>session.defaultSession.webRequest.onBeforeRequest((q,done)=>done({cancel:q.url.includes('/api/catalog')})));",
 "app.once('browser-window-created',(_,win)=>win.webContents.once('did-finish-load',async()=>{",
 "try{const name=await win.webContents.executeJavaScript("+JSON.stringify('('+testPage.toString()+')()')+");",
 "if(app.getName()!==name||app.getPath('userData')!==dir)throw Error('Unexpected desktop profile');",
 "fs.writeFileSync("+JSON.stringify(path.join(tmp,'ok'))+",name);app.exit(0)}catch(e){console.error(e);app.exit(2)}}));",
 "await import("+JSON.stringify(entry)+");"
].join('\n');
fs.writeFileSync(path.join(tmp,'entry.mjs'),source);
try{
  const args=[tmp,...(process.platform==='linux'?['--no-sandbox','--disable-gpu','--ozone-platform=headless']:[])];
  const result=spawnSync(path.resolve(process.argv[2]),args,{timeout:50000,encoding:'utf8'});
  if(result.status!==0)throw Error('Desktop test failed '+JSON.stringify(result.error||result.status)+' '+(result.stderr||'').slice(-1400));
  assert.equal(fs.readFileSync(path.join(tmp,'ok'),'utf8'),'movieverse');
  console.log('Packaged app shows movieverse in home, settings and updates. Existing favorites and history are readable.');
}finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4,retryDelay:150});}
