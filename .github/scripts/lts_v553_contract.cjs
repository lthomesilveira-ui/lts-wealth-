'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),vm=require('node:vm');
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),root='releases/v553/';
const prior=JSON.parse(fs.readFileSync('releases/v552/manifest.json')),manifest=JSON.parse(fs.readFileSync(root+'manifest.json'));
for(const [name,digest]of Object.entries(prior.files))assert.equal(hash('releases/v552/'+name),digest,'immutable V552 '+name);
assert.equal(manifest.release,'v553');assert.equal(manifest.base_release,'v552');
assert.deepEqual(Object.keys(manifest.files).sort(),fs.readdirSync(root).filter(n=>n!=='manifest.json').sort());
for(const [name,digest]of Object.entries(manifest.files)){
  assert.equal(hash(root+name),digest,name);
  if(name.endsWith('.js'))new vm.Script(fs.readFileSync(root+name,'utf8'),{filename:name});
}
const changed=Object.keys(prior.files).filter(name=>prior.files[name]!==manifest.files[name]);
assert.deepEqual(changed.sort(),['app.html','index.html','provenance.json','wealth-chat.js','wealth-chat.css','root.html'].sort(),'only the entry and conversation change');
for(const file of ['index.html',root+'index.html'])for(const [i,m]of [...fs.readFileSync(file,'utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].entries())new vm.Script(m[1],{filename:file+'-'+i});
const canonical=JSON.parse(fs.readFileSync('mobile/current.json')).release;
if(canonical==='v553')assert.equal(hash('index.html'),hash(root+'root.html'));
assert(fs.readFileSync(root+'root.html','utf8').startsWith(fs.readFileSync('releases/v552/root.html','utf8').replaceAll('V552','V553')),'the existing root financial app is preserved before the added chat entry');
assert.equal(hash('releases/v552/root.html'),'16d924a2948628b0fbf7675834262204c2e8799050006e847772a4b95bb044bc');
if(canonical==='v553')assert.deepEqual(JSON.parse(fs.readFileSync('mobile/current.json')),{release:'v553',entry:'../releases/v553/app.html'});
assert.match(fs.readFileSync(root+'app.html','utf8'),/<title>LTS Wealth · V553<\/title>/);
assert(!fs.readFileSync(root+'wealth-chat.js','utf8').includes('Não identifiquei a categoria'));
const m=JSON.parse(fs.readFileSync('manifest.json'));assert.equal(m.release,canonical);for(const [name,digest]of Object.entries(m.files))assert.equal(hash(name),digest,name);
console.log(JSON.stringify({pass:true,release:'V553',canonical_root_release:canonical,same_root_and_mobile:canonical==='v553',financial_assets_unchanged:true,immutable_v552:true,assets:Object.keys(manifest.files).length,root_sha256:hash(root+'root.html')}));
