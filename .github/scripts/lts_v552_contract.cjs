'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),vm=require('node:vm');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),root='releases/v552/';
for(const version of ['v549','v550','v551']){const p='releases/'+version+'/',m=JSON.parse(fs.readFileSync(p+'manifest.json'));for(const [name,digest]of Object.entries(m.files))assert.equal(sha(p+name),digest,'immutable '+p+name);}
const canonical=process.env.LTS_MOBILE_RELEASE||'v552';
const m=JSON.parse(fs.readFileSync(root+'manifest.json'));assert.equal(m.release,'v552');
for(const [name,digest]of Object.entries(m.files)){assert.equal(sha(root+name),digest,name);if(name.endsWith('.js'))new vm.Script(fs.readFileSync(root+name,'utf8'),{filename:name});}
for(const path of ['index.html',root+'index.html'])for(const [i,match]of [...fs.readFileSync(path,'utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].entries())new vm.Script(match[1],{filename:path+'-'+i});
assert.equal(sha(root+'root.html'),'16d924a2948628b0fbf7675834262204c2e8799050006e847772a4b95bb044bc');
if(canonical==='v552')assert.equal(sha('index.html'),sha(root+'root.html'));
assert.deepEqual(JSON.parse(fs.readFileSync('mobile/current.json')),{release:canonical,entry:'../releases/'+canonical+'/app.html'});
assert.match(fs.readFileSync(root+'app.html','utf8'),/<title>LTS Wealth · V552<\/title>/);
assert(!fs.readFileSync(root+'index.html','utf8').includes('data-lts-public-version'),'keep the existing single visible release marker');
const previous=JSON.parse(fs.readFileSync('releases/v549/manifest.json'));
const changed=Object.keys(previous.files).filter(n=>m.files[n]!==previous.files[n]);
assert.deepEqual(changed.sort(),['app.html','index.html','provenance.json','wealth-chat.js','presentation-guard.js','app-sections.js'].sort(),'financial engines and the existing receipt validators stay byte-identical');
const bundle=fs.readFileSync(root+'app-sections.js','utf8'),guard=fs.readFileSync(root+'presentation-guard.js','utf8').trim();assert.equal(bundle.split(guard).length,2,'the tested guard is the bundled guard');
for(const name of (canonical==='v552'?['index.html','releases/v552/root.html']:['releases/v552/root.html']))assert.match(fs.readFileSync(name,'utf8'),/<title>LTS Wealth · V552<\/title>/);
const rm=JSON.parse(fs.readFileSync('manifest.json'));assert.equal(rm.release,canonical);for(const [name,digest]of Object.entries(rm.files))assert.equal(sha(name),digest,name);
console.log(JSON.stringify({release:'V552',pass:true,root_sha256:sha(root+'root.html'),canonical_root_release:canonical,immutable_history:true,financial_engines_unchanged:true,assets:Object.keys(m.files).length}));
