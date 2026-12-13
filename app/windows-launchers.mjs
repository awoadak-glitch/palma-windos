import path from 'node:path';
import {access,writeFile,rename} from 'node:fs/promises';

async function exists(filename) {
  try { await access(filename); return true; } catch { return false; }
}

export async function refreshLaunchers({app,shell,exe,profile,icon}) {
  const folder=path.dirname(exe);
  const oldExe=path.basename(exe).toLowerCase()==='palma vision.exe';
  if(!oldExe)return;
  const iconFile=path.join(profile,'movieverse-gold.ico');
  try { await writeFile(iconFile,icon,{flag:'wx'}); } catch(e) { if(e.code!=='EEXIST')throw e; }
  const details={icon:iconFile,iconIndex:0,description:'movieverse',appUserModelId:'com.palma.vision.desktop'};
  const pointsHere=link=>{
    try { return path.resolve(shell.readShortcutLink(link).target).toLowerCase()===path.resolve(exe).toLowerCase(); }
    catch { return false; }
  };
  // Only migrate links for this installation. Never replace an unrelated shortcut.
  for(const directory of new Set([folder,app.getPath('desktop')])) {
    const before=path.join(directory,'PALMA VISION.lnk');
    const after=path.join(directory,'movieverse.lnk');
    try {
      if(await exists(after))continue;
      if(await exists(before)&&pointsHere(before)){
        if(shell.writeShortcutLink(before,'update',details))await rename(before,after);
      }else if(directory===folder){
        shell.writeShortcutLink(after,'create',{...details,target:exe,cwd:folder});
      }
    } catch { /* A read-only installation still has a working window icon. */ }
  }
}
