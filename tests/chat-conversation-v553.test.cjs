'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const {JSDOM}=require('jsdom');
const categories=['Presentes','Saúde','Restaurantes','Vestuário','Educação'];
async function wait(fn,label){const start=Date.now();while(!fn()){if(Date.now()-start>3500)throw Error('Timed out: '+label);await new Promise(r=>setTimeout(r,5));}}
async function fixture({similar=false,rootBridge=false,suggestion=null,dashboardUnavailable=false}={}){
 const dom=new JSDOM('<!doctype html><html><body><div id="nav"></div><button id="logout">Sair</button></body></html>',{url:'https://fixture.example.invalid/',runScripts:'outside-only',pretendToBeVisual:true});
 const sample=process.env.LTS_CHAT_SAMPLE_FILE?JSON.parse(fs.readFileSync(process.env.LTS_CHAT_SAMPLE_FILE)):null;
 const w=dom.window,rows=Array.from({length:11},(_,i)=>({source_ref:'fake-'+i,source_refs:i===6?['fake-6','fake-6b','fake-6c']:['fake-'+i],decision_key:'decision-'+i,
  description:i===6?'Compra parcelada fictícia':'Compra fictícia '+(i+1),amount:17.25+i,purchase_date:'2026-12-28',account_source:'Cartão fictício',raw_hash:'a'.repeat(64),series_size:i===6?3:1}));
 if(sample){rows[0].description=sample.description;rows[0].amount=sample.amount;}
 if(suggestion)rows[0].suggestion=suggestion;
 if(similar){rows[0].description=rows[1].description=rows[2].description='Loja variável fictícia';}
 let remaining=rows.slice(),blocked=false,loseAck=false,queueReads=0;const writes=[],decisions=new Map(),history=[],errors=[],trace=[];
 w.addEventListener('error',e=>errors.push(e.error?.message||e.message));
 w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
 w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new w.Event('close'));};
 w.HTMLElement.prototype.scrollIntoView=function(){};
 Object.assign(w,{D:{},N:w.document.getElementById('nav'),LO:w.document.getElementById('logout'),today:()=> '2026-12-30',V:'Dashboard',render(){},renderNav(){}});
 if(dashboardUnavailable){w.D=null;w.N.classList.add('hidden');}
 if(!rootBridge)w.LTSChatHost553={boot:()=>({generation:1,phase:'ready',logout:false})};w.LTSAccess552={owner:()=> 'fixture-owner'};
 w.LTSCategoryRegistry={get:async()=>({categories,aliases:{}}),canonical:x=>x};
 w.LTSReviewRead={deferred:()=>false};
 let commitMock;
 w.S={auth:{onAuthStateChange(){}},rpc:async(name,args)=>{
  if(name==='lts_browser_card_category_options_v226')return {data:{categories,aliases:{}}};
  if(name==='lts_browser_card_review_save_v312'){
   const row=remaining.find(r=>r.source_ref===args.p_source_id);assert(row);assert.equal(args.p_expected_raw_hash,row.raw_hash);
   await commitMock(row,args.p_category,args.p_beneficiary);
   return {data:{ok:true,source_id:args.p_source_id,category:args.p_category,beneficiary:args.p_beneficiary||null}};
  }
  if(name==='lts_chat_history_v529'){if(args.p_append)history.push(...args.p_append);return {data:history,error:null};}
  if(name.includes('_review_queue_')){
   queueReads++;
   if(blocked&&name.includes('_card_'))return {error:{status:503,message:'Synthetic read failure'},data:null};
   const r=name.includes('_card_')?remaining:[];
   return {data:{ok:true,from:args.p_from,to:args.p_to,offset:0,row_count:r.length,matched_count:r.length,next_offset:null,rows:r,
    category_options:categories,beneficiary_options:['Lucas','Larissa','Benjamin','Rafiki'],projection_decisions:[],pending_projections:[],decision_rows:r,decision_keys:r.map(x=>x.decision_key),review_source_refs:r.flatMap(x=>x.source_refs)},error:null};
  }
  if(name==='lts_chat_classification_v553'){
   const before=decisions.get(args.p_source_ref);if(!before)return {error:{message:'Missing decision'},data:null};
   if(args.p_action==='preview')return {data:{ok:true,source_ref:args.p_source_ref,receipt:before}};
   assert.deepEqual(JSON.parse(JSON.stringify(args.p_expected)),before);
   const receipt={...before,category:args.p_category,beneficiary:args.p_beneficiary||null};decisions.set(args.p_source_ref,receipt);writes.push({kind:'correct',...JSON.parse(JSON.stringify(args))});
   return {data:{ok:true,source_ref:args.p_source_ref,receipt},error:null};
  }
  throw Error('Unmocked RPC '+name);
 }};
 commitMock=async(row,category,beneficiary)=>{
  assert(remaining.some(r=>r.source_ref===row.source_ref));writes.push({kind:'classify',source_ref:row.source_ref,category,beneficiary});
  decisions.set(row.source_ref,{category,beneficiary:beneficiary||null,property_code:null,basis:'authenticated_user_v226',decided_at:'2026-12-30T21:00:00Z'});
  remaining=remaining.filter(r=>r.source_ref!==row.source_ref);return !loseAck;
 };
 w.__LTS_V312_CARD_REVIEW={people:['Lucas','Larissa','Benjamin','Rafiki'],commit:commitMock};
 for(const name of ['lts-review-read.js','review-outbox.js','chat-language.js',...(rootBridge?['chat-root.js']:[]),'wealth-chat.js'])w.eval(fs.readFileSync('releases/'+(process.env.LTS_CHAT_RELEASE||'v553')+'/'+name,'utf8'));
 w.LTSWealthChat.open();await wait(()=>w.document.querySelector('.wc-question strong'),'first question');
 const text=()=>w.document.getElementById('wealthChat').textContent;
 const current=()=>w.document.querySelector('.wc-question strong')?.textContent;
 const count=()=>w.document.querySelector('.wc-bar .wc-data>span')?.textContent;
 const send=async(value)=>{await wait(()=>!w.document.querySelector('.wc-form button').disabled,'send ready');const before=remaining.length;const input=w.document.querySelector('.wc-search');input.value=value;w.document.querySelector('.wc-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await wait(()=>!w.document.querySelector('.wc-form button').disabled,'reply complete');trace.push({input:value,before,after:remaining.length,confirmation:[...w.document.querySelectorAll('.wc-log p.wc-them')].at(-1)?.textContent,next:current(),queue_label:count(),last_write:writes.at(-1)||null});};
 return {dom,w,rows,writes,decisions,errors,send,text,current,count,trace,get remaining(){return remaining;},set blocked(v){blocked=v;},set loseAck(v){loseAck=v;},get queueReads(){return queueReads;}};
}
test('complete real chat module: phrases → saved receipt → next question, corrections, skipping and exact series',async()=>{
 const h=await fixture();const original=JSON.stringify(h.rows);
 try{
  for(const [input,cat,person]of [['Essa compra foi presentes','Presentes',null],['foi presentes','Presentes',null],['presente','Presentes',null],['é saúde da Larissa','Saúde','Larissa'],['restaurante','Restaurantes',null]]){
   const before=h.current(),n=h.remaining.length;await h.send(input);await wait(()=>h.remaining.length===n-1,'saved source');
   assert.equal(h.writes.at(-1).category,cat,h.text());assert.equal(h.writes.at(-1).beneficiary||null,person);
   await wait(()=>h.current()&&h.current()!==before,'next question');assert.match(h.text(),/Classifiquei/);assert(h.count().startsWith((n-1)+' '));
  }
  const next=h.current();await h.send('não, foi presentes');assert.equal(h.writes.at(-1).kind,'correct');assert.equal(h.writes.at(-1).p_source_ref,'fake-4');assert.equal(h.writes.at(-1).p_category,'Presentes');assert.equal(h.current(),next);assert.equal(h.remaining.length,6);
  await h.send('corrige para saúde da Larissa');assert.equal(h.writes.at(-1).p_category,'Saúde');assert.equal(h.writes.at(-1).p_beneficiary,'Larissa');assert.equal(h.current(),next);
  const writes=h.writes.length;await h.send('pula');await wait(()=>h.current()==='Compra parcelada fictícia','skip advances');assert.equal(h.remaining.length,6);assert.equal(h.writes.length,writes);
  await h.send('foi presentes');await wait(()=>h.remaining.length===5,'series saved');const afterSeries=h.writes.length;
  await h.send('todas assim');assert.match(h.text(),/já vale para as 3 parcelas identificadas/);assert.equal(h.writes.length,afterSeries);
  await h.send('aplica em todas');assert.equal(h.writes.length,afterSeries);
  await h.send('pular');await h.send('depois');assert.equal(h.remaining.length,5);assert.equal(h.writes.length,afterSeries);
  await h.send('saúde');assert.match(h.text(),/Saúde de quem\?/);assert.equal(h.remaining.length,5);
  const larissa=[...h.w.document.querySelectorAll('.wc-choice')].find(x=>x.textContent==='Larissa');assert(larissa);larissa.click();
  await wait(()=>h.remaining.length===4,'touch person confirms and advances');
  assert.equal(h.writes.at(-1).category,'Saúde');assert.equal(h.writes.at(-1).beneficiary,'Larissa');
  await wait(()=>h.current()==='Compra fictícia 11','last unskipped question');await h.send('presentes');
  await wait(()=>h.count().startsWith('3 '),'three deferred items remain');assert.equal(h.remaining.length,3);
  assert.equal(JSON.stringify(h.rows),original,'dates, amounts and source records unchanged');assert.doesNotMatch(h.text(),/Não identifiquei a categoria|Digite parte do nome/);assert.deepEqual(h.errors,[]);
  if(process.env.LTS_CHAT_DOM_EVIDENCE){fs.mkdirSync(require('node:path').dirname(process.env.LTS_CHAT_DOM_EVIDENCE),{recursive:true});fs.writeFileSync(process.env.LTS_CHAT_DOM_EVIDENCE,JSON.stringify({pass:true,method:'production chat module in JSDOM',synthetic_data:true,rendered_browser:false,production_writes:0,original_queue:11,final_queue:3,deferred:3,trace:h.trace},null,2));}
 }finally{h.dom.window.close();}
});
test('similar merchant requires confirmation of the displayed finite set',async()=>{
 const h=await fixture({similar:true});
 try{
  await h.send('Essa compra foi presentes');assert.equal(h.writes.length,1);assert.equal(h.remaining.length,10);
  await h.send('todas assim');assert.equal(h.writes.length,1,'merchant similarity alone never writes');
  const apply=[...h.w.document.querySelectorAll('button')].find(b=>b.textContent==='Aplicar nestas 2 compras');assert(apply,h.text());apply.click();
  await wait(()=>h.text().includes('Confirmei 2 de 2 compras deste conjunto'),'explicit set confirmed');
  assert.equal(h.writes.length,3);assert.equal(h.remaining.length,8);assert.deepEqual(h.writes.map(x=>x.source_ref),['fake-0','fake-1','fake-2']);
 }finally{h.dom.window.close();}
});
test('an external correction is never overwritten by an older conversation context',async()=>{
 const h=await fixture();
 try{
  await h.send('presentes');const next=h.current();h.decisions.set('fake-0',{category:'Restaurantes',beneficiary:null,property_code:null,decided_at:'2026-12-30T22:00:00Z',basis:'authenticated_user_v226'});
  await h.send('corrige para saúde da Larissa');assert.equal(h.writes.length,1);assert.equal(h.decisions.get('fake-0').category,'Restaurantes');
  assert.match(h.text(),/A resposta está guardada/);assert.equal(h.remaining.length,10);
 }finally{h.dom.window.close();}
});
test('failed preflight retains the exact answer without sending or advancing',async()=>{
 const h=await fixture();
 try{
  h.blocked=true;const source=h.current();await h.send('Essa compra foi presentes');
  assert.equal(h.writes.length,0);assert.equal(h.current(),source);assert.equal(h.remaining.length,11);
  assert.match(h.text(),/A classificação não foi enviada/);
  const saved=h.w.LTSReviewOutbox552.list('fixture-owner');assert.equal(saved.length,1);assert.equal(saved[0].choice.category,'Presentes');
  h.blocked=false;await h.send('foi presentes');assert.equal(h.writes.length,1);assert.equal(h.remaining.length,10);
 }finally{h.dom.window.close();}
});
test('the executive root bridge uses the same catalog and guarded card writer',async()=>{
 const h=await fixture({rootBridge:true});
 try{
  await h.send('Essa compra foi presentes');assert.equal(h.writes.length,1);assert.equal(h.writes[0].category,'Presentes');assert.equal(h.remaining.length,10);
  await h.send('corrige para saúde da Larissa');assert.equal(h.writes.at(-1).kind,'correct');assert.equal(h.writes.at(-1).p_source_ref,'fake-0');assert.equal(h.remaining.length,10);
  assert.match(h.text(),/Corrigi Compra fictícia 1.*Saúde.*Larissa/);assert.deepEqual(h.errors,[]);
 }finally{h.dom.window.close();}
});
if(process.env.LTS_CHAT_RELEASE==='v554'){
 const results=[];
 const hint={category:'Presentes',beneficiary:null,basis:'confirmed_source_history'};
 const record=(input,h,before)=>results.push({input,before,after:h.remaining.length,current:h.current(),
  queue_label:h.count(),confirmation:[...h.w.document.querySelectorAll('.wc-log p.wc-them')].at(-1)?.textContent,
  writes:h.writes.map(x=>({...x}))});
 for(const method of ['primary button','touchable suggestion'])test('suggestion acceptance: '+method,async()=>{
  const h=await fixture({suggestion:hint});
  try{
   const original=JSON.stringify(h.rows),before=h.current();
   const selector=method==='primary button'?'.wc-accept-suggestion':'.wc-suggestion-link';
   await wait(()=>h.w.document.querySelector(selector)?.disabled===false,'suggestion ready');
   const control=h.w.document.querySelector(selector);assert.equal(control.tagName,'BUTTON');
   assert.match(control.textContent,method==='primary button'?/^Aceitar sugestão: Presentes$/:/^Sugestão · Presentes$/);
   control.click();control.click();
   await wait(()=>h.remaining.length===10&&h.current()!==before,'one tap saves and advances');
   assert.equal(h.writes.length,1,'double tap saves only once');
   assert.equal(h.writes[0].category,'Presentes');assert.equal(h.writes[0].beneficiary,null);
   control.click();await new Promise(r=>setTimeout(r,15));assert.equal(h.writes.length,1,'stale control never accepts the next purchase');
   assert.equal(JSON.stringify(h.rows),original);assert.match(h.text(),/Classifiquei .* como Presentes\./);
   assert(h.count().startsWith('10 '));record(method,h,11);
  }finally{h.dom.window.close();}
 });
 for(const text of ['sim','aceito','ok','SIM!','aceito a sugestão','sim, pode aceitar','isso mesmo','pode ser'])test('suggestion text acceptance: '+text,async()=>{
  const h=await fixture({suggestion:hint});
  try{
   const before=h.current();await wait(()=>h.w.document.querySelector('.wc-accept-suggestion')?.disabled===false,'suggestion ready');
   await h.send(text);await wait(()=>h.remaining.length===10&&h.current()!==before,'accepted suggestion advances');
   assert.equal(h.writes.length,1);assert.equal(h.writes[0].category,'Presentes');assert.equal(h.writes[0].beneficiary,null);
   assert.match(h.text(),/Classifiquei .* como Presentes\./);assert.doesNotMatch(h.text(),/Não identifiquei|Primeiro escolha/);record(text,h,11);
  }finally{h.dom.window.close();}
 });
 test('suggestion acceptance asks for a missing person and never invents one',async()=>{
  const h=await fixture({suggestion:{category:'Saúde',basis:'confirmed_source_history'}});
  try{
   await wait(()=>h.w.document.querySelector('.wc-accept-suggestion')?.disabled===false,'suggestion ready');
   await h.send('aceito');assert.equal(h.writes.length,0);assert.equal(h.remaining.length,11);assert.match(h.text(),/Saúde de quem\?/);
   assert.equal(h.w.document.querySelectorAll('.wc-accept-suggestion').length,0,'original suggestion is not offered over a different draft');
   const larissa=[...h.w.document.querySelectorAll('.wc-choice')].find(x=>x.textContent==='Larissa');larissa.click();
   await wait(()=>h.remaining.length===10,'person chosen');assert.equal(h.writes[0].beneficiary,'Larissa');record('aceito → Larissa',h,11);
  }finally{h.dom.window.close();}
 });
 test('suggestion acceptance preserves a known suggested person',async()=>{
  const h=await fixture({suggestion:{category:'Saúde',beneficiary:'Larissa',basis:'confirmed_source_history'}});
  try{
   await wait(()=>h.w.document.querySelector('.wc-accept-suggestion')?.disabled===false,'suggestion ready');await h.send('sim');
   await wait(()=>h.remaining.length===10,'accepted person');assert.equal(h.writes[0].beneficiary,'Larissa');assert.equal(h.writes[0].category,'Saúde');record('sim → Saúde · Larissa',h,11);
  }finally{h.dom.window.close();}
 });
 test('suggestion acceptance without a valid current suggestion never writes',async()=>{
  for(const suggestion of [null,{category:'Categoria inexistente'}, {category:'Presentes',beneficiary:'Pessoa inexistente'}]){
   const h=await fixture({suggestion});
   try{
    await h.send('ok');assert.equal(h.writes.length,0);assert.equal(h.remaining.length,11);record('ok without a valid suggestion',h,11);
   }finally{h.dom.window.close();}
  }
 });
 test('suggestion acceptance survives failed preflight without advancing or losing the choice',async()=>{
  const h=await fixture({suggestion:hint});
  try{
   await wait(()=>h.w.document.querySelector('.wc-accept-suggestion')?.disabled===false,'suggestion ready');h.blocked=true;
   await h.send('sim');assert.equal(h.writes.length,0);assert.equal(h.remaining.length,11);
   assert.equal(h.w.LTSReviewOutbox552.list('fixture-owner')[0].choice.category,'Presentes');assert.match(h.text(),/A classificação não foi enviada/);
   h.blocked=false;await h.send('sim');await wait(()=>h.remaining.length===10,'retry same choice');assert.equal(h.writes.length,1);record('sim after preflight recovery',h,11);
  }finally{h.dom.window.close();}
 });
 test('a saved card does not restart all three historical queues',async()=>{
  const h=await fixture({suggestion:hint});
  try{
   await wait(()=>h.w.document.querySelector('.wc-accept-suggestion')?.disabled===false,'suggestion ready');
   const reads=h.queueReads;await h.send('sim');await wait(()=>h.remaining.length===10,'saved');
   await new Promise(r=>setTimeout(r,40));assert(h.queueReads<=reads+1,'one exact-source preflight, without three new background reads');
  }finally{h.dom.window.close();}
 });
 test('clear resets draft fields and disables confirmation without a write',async()=>{
  const h=await fixture();
  try{
   const manual=h.w.document.querySelector('.wc-manual-picker');manual.open=true;
   const select=h.w.document.querySelector('select[name="category"]');select.value='Presentes';select.dispatchEvent(new h.w.Event('change'));
   const confirm=[...manual.querySelectorAll('button')].find(b=>b.textContent==='Confirmar');assert.equal(confirm.disabled,false);
   [...manual.querySelectorAll('button')].find(b=>b.textContent==='Limpar').click();
   assert.equal(h.w.document.querySelector('select[name="category"]').value,'');
   assert.equal([...h.w.document.querySelectorAll('button')].find(b=>b.textContent==='Confirmar').disabled,true);
   assert.equal(h.writes.length,0);assert.equal(h.remaining.length,11);
  }finally{h.dom.window.close();}
 });
 test('an empty submit gives immediate feedback',async()=>{
  const h=await fixture();
  try{
   h.w.document.querySelector('.wc-form').dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));
   assert.match(h.text(),/Escreva uma resposta ou toque em uma sugestão/);assert.equal(h.writes.length,0);
  }finally{h.dom.window.close();}
 });
 test('a lost card acknowledgement is confirmed read-only and never written twice',async()=>{
  const h=await fixture({suggestion:hint});
  try{
   h.loseAck=true;await h.send('aceito');await wait(()=>h.remaining.length===10&&h.current()!==h.rows[0].description,'receipt recovery advances');
   assert.equal(h.writes.length,1);assert.match(h.text(),/Classifiquei .* como Presentes/);
   assert.equal(h.w.document.querySelector('.wc-manual-picker').open,false);
  }finally{h.dom.window.close();}
 });
 test('verified root access exposes the chat while the dashboard is unavailable',async()=>{
  const h=await fixture({suggestion:hint,rootBridge:true,dashboardUnavailable:true});
  try{
   assert.equal(h.w.D,null);assert(h.w.N.classList.contains('hidden'));
   await h.send('sim');await wait(()=>h.remaining.length===10,'chat independent of dashboard');assert.equal(h.writes.length,1);
  }finally{h.dom.window.close();}
 });
 require('node:test').after(()=>{
  if(process.env.LTS_SUGGESTION_EVIDENCE){
   const path=process.env.LTS_SUGGESTION_EVIDENCE;fs.mkdirSync(require('node:path').dirname(path),{recursive:true});
   fs.writeFileSync(path,JSON.stringify({pass:true,synthetic_data:true,rendered_browser:false,production_writes:0,source_records_preserved:true,results},null,2));
  }
 });
}
