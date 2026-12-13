const path=require('node:path');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const rcedit=require('rcedit');
const {gunzipSync}=require('node:zlib');
const root=path.resolve(__dirname,'..');
const out=path.join(root,'dist');
const manifest=JSON.parse(fs.readFileSync(path.join(out,'palma-update.json'),'utf8'));
const {version}=manifest;
const sha=b=>createHash('sha256').update(b).digest('hex');

async function bundle(){
  if(process.platform!=='win32'||process.arch!=='x64')throw Error('Build the portable version on Windows x64');
  const electron=path.dirname(require('electron'));
  const portable=path.join(out,'portable','movieverse');
  fs.mkdirSync(portable,{recursive:true});
  fs.cpSync(electron,portable,{recursive:true,filter:src=>!['default_app.asar','version'].includes(path.basename(src))});
  const exe=path.join(portable,'movieverse.exe');
  fs.renameSync(path.join(portable,'electron.exe'),exe);
  await rcedit(exe,{
    icon:path.join(root,'app','movieverse.ico'),
    'version-string':{ProductName:'movieverse',FileDescription:'movieverse',InternalName:'movieverse',OriginalFilename:'movieverse.exe',CompanyName:'movieverse'},
    'file-version':version,'product-version':version
  });
  const ffmpeg=path.dirname(require('ffmpeg-static'));
  const resources=path.join(portable,'resources');
  const ffdir=path.join(resources,'ffmpeg');
  fs.mkdirSync(ffdir,{recursive:true});
  for(const file of ['ffmpeg.exe','ffmpeg.exe.LICENSE','ffmpeg.exe.README','LICENSE','README.md','package.json']){
    const src=path.join(ffmpeg,file);
    if(fs.existsSync(src))fs.copyFileSync(src,path.join(ffdir,file));
  }
  if(sha(fs.readFileSync(path.join(ffdir,'ffmpeg.exe')))!=='04e1307997530f9cf2fe35cba2ca7e8875ca91da02f89d6c7243df819c94ad00')throw Error('Original Windows FFmpeg digest mismatch');
  const archive=gunzipSync(fs.readFileSync(path.join(out,'PALMA-VISION-'+version+'.asar.gz')));
  if(sha(archive)!==manifest.unpackedSha256)throw Error('Application digest mismatch');
  fs.writeFileSync(path.join(resources,'app.asar'),archive);
  if(fs.existsSync(path.join(portable,'LICENSE')))fs.renameSync(path.join(portable,'LICENSE'),path.join(portable,'LICENSE.electron.txt'));
  fs.writeFileSync(path.join(portable,'README-AR.txt'),'\uFEFFmovieverse '+version+'\r\n\r\nفك ضغط المجلد بالكامل ثم افتح movieverse.exe. أغلق أي نسخة سابقة قبل التشغيل.\r\nالتحديثات من الإعدادات، ثم تحديث movieverse. تُحفظ المفضلة والسجل في حساب ويندوز نفسه.\r\n');
  console.log('Portable Windows package prepared',version);
}
bundle().catch(e=>{console.error(e);process.exitCode=1});
