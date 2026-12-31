'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),vm=require('node:vm');
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),root='releases/v554/';
const prior=JSON.parse(fs.readFileSync('releases/v553/manifest.json')),manifest=JSON.parse(fs.readFileSync(root+'manifest.json'));
for(const [name,digest]of Object.entries(prior.files))assert.equal(hash('releases/v553/'+name),digest,'immutable V553 '+name);
assert.equal(manifest.release,'v554');assert.equal(manifest.base_release,'v553');
assert.deepEqual(Object.keys(manifest.files).sort(),fs.readdirSync(root).filter(n=>n!=='manifest.json').sort());
for(const [name,digest]of Object.entries(manifest.files)){
  assert.equal(hash(root+name),digest,name);
  if(name.endsWith('.js'))new vm.Script(fs.readFileSync(root+name,'utf8'),{filename:name});
}
const changed=Object.keys(prior.files).filter(name=>prior.files[name]!==manifest.files[name]);
assert.deepEqual(changed.sort(),['app.html','index.html','provenance.json','wealth-chat.js','wealth-chat.css','root.html','chat-root.js','chat-language.js'].sort(),'only chat, its root layout and version change');
assert.equal(hash('releases/v553/root.html'),'3276fe4acc01d3a8e7b613025492d5115b20f4a999a09b37ee687fd674c2b748');
const mobileExpected=fs.readFileSync('releases/v553/index.html','utf8').replace("const closeSelector=canManageAccount?'dialog[open]:not(#accountPasswordDialog)':'dialog[open]';document.querySelectorAll(closeSelector).forEach(dialog=>dialog.close());","const keepChat=canManageAccount&&!BOOT.logout&&['preparing','preparing-error'].includes(phase)&&window.LTSWealthChat?.keepDuringPreparation;const closeSelector=(canManageAccount?'dialog[open]:not(#accountPasswordDialog)':'dialog[open]')+(keepChat?':not(#wealthChat)':'');document.querySelectorAll(closeSelector).forEach(dialog=>dialog.close());").replace("<script defer src=\"chat-language.js\"></script><script defer src=\"wealth-chat.js\">","<script defer src=\"chat-language.js\"></script><script defer src=\"chat-root.js\"></script><script defer src=\"wealth-chat.js\">").replace("window.__LTS_V178_REVIEW?.closeDetail?.();const keepChat=canManageAccount&&!BOOT.logout&&['preparing','preparing-error'].includes(phase)&&window.LTSWealthChat?.keepDuringPreparation;","const keepChat=canManageAccount&&!BOOT.logout&&['preparing','preparing-error'].includes(phase)&&window.LTSWealthChat?.keepDuringPreparation;if(!keepChat)window.__LTS_V178_REVIEW?.closeDetail?.();").replace(":not(.hdr):not(#ltsBootRecovery):not(#accountPasswordDialog){display:none!important}",":not(.hdr):not(#ltsBootRecovery):not(#accountPasswordDialog):not(#wealthChat){display:none!important}").replaceAll("forEach(x=>{if(x.close)x.close();else x.remove()});","forEach(x=>{if(x.id==='wealthChat'&&root.LTSWealthChat?.keepDuringPreparation)return;if(x.close)x.close();else x.remove()});");
assert.equal(fs.readFileSync(root+'index.html','utf8'),mobileExpected,'only an authenticated chat is retained during preparation; mobile financial readers are unchanged');
const expected=fs.readFileSync('releases/v553/root.html','utf8').replaceAll('V553','V554').replaceAll('releases/v553/','releases/v554/');
assert.equal(fs.readFileSync('index.html','utf8'),expected,'root financial app unchanged');
assert.equal(hash('index.html'),hash(root+'root.html'));
assert.deepEqual(JSON.parse(fs.readFileSync('mobile/current.json')),{release:'v554',entry:'../releases/v554/app.html'});
assert.match(fs.readFileSync(root+'app.html','utf8'),/<title>LTS Wealth · V554<\/title>/);
assert(!fs.readFileSync(root+'wealth-chat.js','utf8').includes('Não identifiquei a categoria'));
const m=JSON.parse(fs.readFileSync('manifest.json'));assert.equal(m.release,'v554');
for(const [name,digest]of Object.entries(m.files))assert.equal(hash(name),digest,name);
console.log(JSON.stringify({pass:true,release:'V554',same_root_and_mobile:true,financial_assets_unchanged:true,immutable_v553:true,assets:Object.keys(manifest.files).length,root_sha256:hash('index.html')}));
