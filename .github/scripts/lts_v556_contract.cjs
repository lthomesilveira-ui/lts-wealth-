'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),vm=require('node:vm');
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
for(const release of ['v549','v550','v551','v552','v553','v554','v556']){
 const m=JSON.parse(fs.readFileSync('releases/'+release+'/manifest.json'));
 for(const [name,digest]of Object.entries(m.files))assert.equal(hash('releases/'+release+'/'+name),digest,'immutable '+release+'/'+name);
}
const base='releases/v557/',m=JSON.parse(fs.readFileSync(base+'manifest.json'));
assert.equal(m.release,'v557');assert.equal(m.base_release,'v556');
assert.deepEqual(Object.keys(m.files).sort(),fs.readdirSync(base).filter(x=>x!=='manifest.json').sort());
for(const [name,digest]of Object.entries(m.files)){
 assert.equal(hash(base+name),digest,name);
 if(name.endsWith('.js'))new vm.Script(fs.readFileSync(base+name,'utf8'),{filename:name});
 if(name.endsWith('.html'))for(const [i,x]of [...fs.readFileSync(base+name,'utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].entries())new vm.Script(x[1],{filename:name+'-'+i});
}
const old=JSON.parse(fs.readFileSync('releases/v556/manifest.json'));
const allowed=new Set(['access.js','root.html','app.html','index.html','app-sections.js','presentation-guard.js','wealth-chat.js','wealth-chat.css','provenance.json','recovery-v556.js','lts-v412-projection-policy.js','lts-review-read.js','app-base.js']);
for(const [name,digest]of Object.entries(old.files))if(!allowed.has(name))assert.equal(m.files[name],digest,'financial reader preserved '+name);
assert.equal(hash('index.html'),hash(base+'root.html'));
for(const entry of ['root.html','index.html'])assert(fs.readFileSync(base+entry,'utf8').includes(fs.readFileSync(base+'access.js','utf8').trim()),'entry embeds the shared access transport '+entry);
assert.deepEqual(JSON.parse(fs.readFileSync('mobile/current.json')),{release:'v557',entry:'../releases/v557/app.html'});
for(const entry of ['index.html',base+'app.html'])assert.match(fs.readFileSync(entry,'utf8'),/<title>LTS Wealth · V557<\/title>/);
for(const [name,digest]of Object.entries(JSON.parse(fs.readFileSync('manifest.json')).files))assert.equal(hash(name),digest,name);
assert(fs.readFileSync(base+'app-sections.js','utf8').includes(fs.readFileSync(base+'presentation-guard.js','utf8').trim()),'rendered bundle contains the tested guard');
assert.match(fs.readFileSync(base+'wealth-chat.js','utf8'),/lts_browser_card_receipt_v556/);
assert(!fs.readFileSync(base+'wealth-chat.js','utf8').includes('Não identifiquei a categoria'));
console.log(JSON.stringify({pass:true,release:'V557',same_root_mobile:true,assets:Object.keys(m.files).length,immutable_predecessors:true}));
