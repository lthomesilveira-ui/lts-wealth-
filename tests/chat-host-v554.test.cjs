'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('releases/v554/chat-root.js','utf8');
for(const mobile of [false,true])test('independent chat catalog preserves native category installation '+(mobile?'mobile':'root'),()=>{
 const window={LTSAccess552:{owner:()=> 'owner-a'}},document={body:{dataset:{}}};window.parent=window;
 const context={window,document,LO:{classList:{contains:()=>false}},S:{rpc:async()=>({data:{categories:['Presentes'],aliases:{}}})}};
 if(mobile)context.BOOT={phase:'ready'};
 vm.runInNewContext(source,context);
 assert(window.LTSChatHost553.catalog);
 assert.equal(window.LTSCategoryRegistry,undefined,'chat must not prevent the native registry with its attach API from installing');
 const native={attach(){},get:async()=>({categories:['Presentes']})};window.LTSCategoryRegistry=native;
 vm.runInNewContext(source,context);
 assert.equal(window.LTSCategoryRegistry,native);
 assert.equal(typeof window.LTSCategoryRegistry.attach,'function');
});
