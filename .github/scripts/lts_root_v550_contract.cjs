'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),vm=require('node:vm');
const dir='releases/v550/',sha=b=>crypto.createHash('sha256').update(b).digest('hex'),read=n=>fs.readFileSync(dir+n,'utf8');
const base=read('base.html');assert.equal(sha(Buffer.from(base)),'cca36731258680cc15a73fbad61c90ddf803358b741fd3ef58fefe5419eb688b');
const css=read('presentation.css'),model=read('presentation-model.js'),guard=read('presentation.js');
const expected=base.replace('<title>LTS Wealth · FIX86+ · WIP35</title>','<title>LTS Wealth · V550</title>').replaceAll('WIP35-v136','V550').replace('</head>','<style id="lts-root-presentation-550">\n'+css+'</style></head>')+'\n<script id="lts-root-model-550">\n'+model+'</script>\n<script id="lts-root-presentation-550-script">\n'+guard+'</script>\n';
assert.equal(read('app.html'),expected,'all pre-existing financial code must be preserved exactly apart from version labels');
assert.equal(read('index.html'),expected);assert.equal(fs.readFileSync('index.html','utf8'),expected,'the actual root entry must serve the release itself');
const scripts=[...expected.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]);scripts.forEach((s,i)=>new vm.Script(s,{filename:'root-script-'+i}));
const manifest=JSON.parse(read('manifest.json'));for(const [n,d]of Object.entries(manifest.files))assert.equal(sha(fs.readFileSync(dir+n)),d,n);
const root=JSON.parse(fs.readFileSync('manifest.json'));assert.equal(root.release,'v550');assert.equal(root.entry,'index.html');for(const[n,d]of Object.entries(root.files))assert.equal(sha(fs.readFileSync(n)),d,n);
assert.deepEqual(JSON.parse(fs.readFileSync('mobile/current.json')),{release:'v549',entry:'../releases/v549/app.html'},'do not switch the mobile engine or source');
for(const version of['v548','v549']){const m=JSON.parse(fs.readFileSync('releases/'+version+'/manifest.json'));for(const[n,d]of Object.entries(m.files))assert.equal(sha(fs.readFileSync('releases/'+version+'/'+n)),d,'immutable '+version+'/'+n);}
console.log(JSON.stringify({pass:true,root_release:'v550',old_financial_scripts_preserved:11,source_endpoints_preserved:true,mobile_entry_preserved:true,root_sha256:sha(Buffer.from(expected))}));
