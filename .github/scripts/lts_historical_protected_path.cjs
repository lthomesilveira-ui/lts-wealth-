'use strict';
// Historical manifests record the V225 foundation at the then-public root.
// Validate those exact bytes at their immutable release location. The current
// root is independently checked against the active release manifest.
module.exports=function historicalProtectedPath(file,expected){
 return file==='index.html'&&expected==='cca36731258680cc15a73fbad61c90ddf803358b741fd3ef58fefe5419eb688b'
  ?'releases/v225/index.html':file;
};
// Repeated historical releases contain identical scripts. Cache only successful
// Node syntax checks for identical bytes, Node version and package parse mode.
// No financial assertion or release-manifest check uses this cache.
module.exports.checkSyntax=function checkSyntax(file){
 const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
 const check=()=>cp.execFileSync(process.execPath,['--check',file],{stdio:'pipe'});
 const dir=process.env.LTS_HISTORY_SYNTAX_CACHE,absolute=path.resolve(file);
 if(!dir||!absolute.startsWith(path.resolve('releases')+path.sep))return check();
 let parent=path.dirname(absolute),parseMode='';
 for(;;){const manifest=path.join(parent,'package.json');if(fs.existsSync(manifest)){parseMode=fs.readFileSync(manifest,'utf8');break;}const next=path.dirname(parent);if(next===parent)break;parent=next;}
 const key=crypto.createHash('sha256').update(JSON.stringify([process.version,path.extname(file),parseMode,process.env.NODE_OPTIONS||''])).update(fs.readFileSync(file)).digest('hex');
 fs.mkdirSync(dir,{recursive:true,mode:0o700});const marker=path.join(dir,key);
 if(fs.existsSync(marker))return;
 check();
 try{fs.writeFileSync(marker,'passed',{flag:'wx',mode:0o600});}catch(error){if(error.code!=='EEXIST')throw error;}
};
