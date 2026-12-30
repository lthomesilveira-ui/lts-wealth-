'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),vm=require('node:vm');
const root='releases/v549/',base='releases/v548/',hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const old=JSON.parse(fs.readFileSync(base+'manifest.json')),current=JSON.parse(fs.readFileSync(root+'manifest.json'));
assert.equal(hash(base+'manifest.json'),'c15e327400b3f615ff082157fd1ed9e39670a84f26f1edf419e0135967d1e702');
for(const [name,digest]of Object.entries(old.files))assert.equal(hash(base+name),digest,'immutable V548 '+name);
for(const [name,digest]of Object.entries(current.files)){assert.equal(hash(root+name),digest,name);if(name.endsWith('.js'))new vm.Script(fs.readFileSync(root+name,'utf8'),{filename:name});}
const allowed=['app-base.js','app-sections.js','app.html','index.html','lts-v183-v168-feedback-safe.js','presentation-guard.js','presentation-model.js','provenance.json'];
const changed=Object.keys(current.files).filter(n=>current.files[n]!==old.files[n]);assert.deepEqual(changed.sort(),allowed.sort());
for(const n of ['lts-v463-debt-model.js','lts-v463-debt-ui.js','lts-v407-wealth-summary.js','lts-v421-scenario-model.js','lts-v441-budget-model.js','lts-v412-projection-policy.js','applications.js'])assert.equal(hash(root+n),hash(base+n),'no engine or suspended wealth change: '+n);
const bundle=fs.readFileSync(root+'app-sections.js','utf8');
for(const n of ['presentation-model.js','presentation-guard.js'])assert.equal(bundle.split(fs.readFileSync(root+n,'utf8').trim()).length,2,'exact bundled presentation source');
const currentRelease=process.env.LTS_MOBILE_RELEASE||'v549';assert.deepEqual(JSON.parse(fs.readFileSync('mobile/current.json')),{release:currentRelease,entry:'../releases/'+currentRelease+'/app.html'});
assert.match(fs.readFileSync(root+'app.html','utf8'),/<title>LTS Wealth · V549<\/title>/);
console.log(JSON.stringify({pass:true,assets:Object.keys(current.files).length,immutable_previous:true,engine_assets_unchanged:true,wealth_item_suspended:true}));
