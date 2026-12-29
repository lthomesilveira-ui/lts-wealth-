'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),vm=require('node:vm');
const dir='releases/v551/',read=n=>fs.readFileSync(dir+n,'utf8'),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const base=read('base.html');
assert.equal(sha(Buffer.from(base)),'8109e6cbd4dd9a566f8ee5a33f60f64ce4b0a4d1f172e326444e14024a2f8e17');
const expected=base.replace('<title>LTS Wealth · V550</title>','<title>LTS Wealth · V551</title>').replaceAll('V550 · Relatórios executivos','V551 · Relatórios executivos').replaceAll('Versão V550','Versão V551').replace('</head>','<style id="lts-root-551">\n'+read('presentation.css')+'</style></head>')+'\n<script id="lts-root-model-551">\n'+read('model.js')+'</script>\n<script id="lts-root-view-551">\n'+read('presentation.js')+'</script>\n';
for(const name of ['index.html','app.html'])assert.equal(read(name),expected);
assert.equal(fs.readFileSync('index.html','utf8'),expected,'the actual public root is the new release');
for(const [i,m]of [...expected.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].entries())new vm.Script(m[1],{filename:'root-'+i});
for(const [name,digest]of Object.entries(JSON.parse(read('manifest.json')).files))assert.equal(sha(fs.readFileSync(dir+name)),digest,name);
const root=JSON.parse(fs.readFileSync('manifest.json'));assert.equal(root.release,'v551');for(const [name,digest]of Object.entries(root.files))assert.equal(sha(fs.readFileSync(name)),digest,name);
assert.deepEqual(JSON.parse(fs.readFileSync('mobile/current.json')),{release:'v549',entry:'../releases/v549/app.html'});
for(const version of ['v550']){const m=JSON.parse(fs.readFileSync('releases/'+version+'/manifest.json'));for(const [name,digest]of Object.entries(m.files))assert.equal(sha(fs.readFileSync('releases/'+version+'/'+name)),digest,'immutable '+version+'/'+name);}
const own=read('presentation.js');
assert.doesNotMatch(own,/localStorage\.setItem|sessionStorage\.setItem|indexedDB|\.insert\(|\.update\(|fetch\(/,'new presentation never writes or adds another transport');
console.log(JSON.stringify({pass:true,release:'V551',original_root_code_preserved:true,existing_endpoints_preserved:true,no_premise_persistence:true,mobile_unchanged:true,root_sha256:sha(Buffer.from(expected))}));
