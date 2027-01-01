'use strict';
// Public fixtures are fictional. Every account read/write is intercepted.
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium,webkit}=require('playwright'),{setup}=require('./lts_v382_browser.cjs');
const base=(process.env.LTS_BROWSER_BASE||'http://127.0.0.1:8788').replace(/\/$/,''),out=process.env.LTS_CHAT_EVIDENCE_DIR||'qa/v559';
fs.mkdirSync(out,{recursive:true});
const dashboardUnavailable=process.env.LTS_CHAT_DASHBOARD_FAIL==='1';
const sample=process.env.LTS_CHAT_SAMPLE_FILE?JSON.parse(fs.readFileSync(process.env.LTS_CHAT_SAMPLE_FILE)):null;
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
async function run(browser,engine,width,entry){
 const h=await setup(browser,width,852,'2026-12-30T21:41:00Z'),writes=[],trace=[],original=Array.from({length:11},(_,i)=>({
  source_table:'lts_open_finance_staging',source_ref:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),
  source_refs:['00000000-0000-4000-8000-'+String(i+1).padStart(12,'0')],decision_key:'suggestion-test-'+i,raw_hash:'b'.repeat(64),
  description:i===0?(sample?.description||'Compra fictícia com sugestão'):'Compra fictícia '+(i+1),
  amount:i===0?(sample?.amount||17.25):i+12.32,purchase_date:'2026-12-27',account_source:'Cartão fictício',last4:'0000',series_size:1,
  suggestion:i<6?{category:'Presentes',beneficiary:null,basis:'confirmed_source_history'}:i===6?{category:'Saúde',basis:'confirmed_source_history'}:null}));
 const beforeHash=digest(original);let remaining=original.slice(),f,stage='opening';
 const rpc=(name,fn)=>h.ctx.route('**/rpc/'+name,r=>fn(r,r.request().postDataJSON()));
 await rpc('lts_browser_card_category_options_v226',r=>r.fulfill({json:{ok:true,categories:['Presentes','Saúde','Restaurantes'],aliases:{}}}));
 await rpc('lts_*_review_queue_v*',(r,a)=>{
  const kind=r.request().url().split('_review_queue_')[0].split('_').at(-1);
  if(!['card','income','expense'].includes(kind))return r.fallback();
  const rows=kind==='card'?remaining:[];
  return r.fulfill({json:{ok:true,from:a.p_from,to:a.p_to,offset:0,next_offset:null,row_count:rows.length,matched_count:rows.length,rows,
   category_options:['Presentes','Saúde','Restaurantes'],beneficiary_options:['Lucas','Larissa','Benjamin','Rafiki'],
   decision_rows:rows,decision_keys:rows.map(x=>x.decision_key),review_source_refs:rows.flatMap(x=>x.source_refs),projection_decisions:[],pending_projections:[]}});
 });
 await rpc('lts_chat_history_v529',r=>r.fulfill({json:[]}));
 await rpc('lts_browser_card_review_save_v312',(r,a)=>{
  const row=remaining.find(x=>x.source_ref===a.p_source_id);assert(row,'one existing source per acceptance');assert.equal(a.p_expected_raw_hash,row.raw_hash);
  assert(['Presentes','Saúde'].includes(a.p_category));writes.push({...a});remaining=remaining.filter(x=>x!==row);
  return r.fulfill({json:{ok:true,source_id:a.p_source_id,category:a.p_category,beneficiary:a.p_beneficiary||null}});
 });

 await rpc('lts_browser_open_v556',(r)=>r.fulfill({json:{...require('./lts_root_v551_fixture.cjs').response('lts_browser_product_v1',{}),complete:true,source_complete:true}}));
 await rpc('lts_browser_review_snapshot_v556',r=>{
  const empty=()=>({ok:true,complete:true,from:'2013-10-10',to:'2026-12-30',offset:0,next_offset:null,row_count:0,matched_count:0,rows:[],decision_rows:[],category_options:['Presentes','Saúde','Restaurantes'],beneficiary_options:['Lucas','Larissa','Benjamin','Rafiki'],projection_decisions:[],pending_projections:[]});
  const card={...empty(),row_count:remaining.length,matched_count:remaining.length,rows:remaining,decision_keys:remaining.map(x=>x.decision_key),review_source_refs:remaining.flatMap(x=>x.source_refs)};
  return r.fulfill({json:{ok:true,complete:true,sources:{card,income:empty(),expense:empty()},counts:{card:remaining.length,income:0,expense:0,due:0,total:remaining.length}}});
 });
 await rpc('lts_browser_card_receipt_v556',(r,a)=>{
  const w=writes.findLast(x=>x.p_source_id===a.p_source_id);
  return r.fulfill({json:{ok:!!w,source_ref:a.p_source_id,receipt:w?{category:w.p_category,beneficiary:w.p_beneficiary||null,property_code:null}:null}});
 });
 if(entry==='root'){
  const fixture=require('./lts_root_v551_fixture.cjs');
  for(const name of ['lts_browser_product_v1','lts_browser_flow_v3','lts_browser_flow_v242','lts_browser_expense_executive_v3'])await rpc(name,(r,a)=>name==='lts_browser_product_v1'&&dashboardUnavailable?r.fulfill({status:500,json:{message:'Synthetic panel failure'}}):r.fulfill({json:fixture.response(name==='lts_browser_flow_v242'?'lts_browser_flow_v3':name,a)}));
 }
 const prefix='suggestion-'+entry+'-'+engine+'-'+width+(dashboardUnavailable?'-dashboard-unavailable':''),chat=()=>f.locator('#wealthChat'),current=()=>chat().locator('.wc-question strong');
 const label=()=>chat().locator('.wc-bar .wc-data>span');
 async function record(event){
  const tested_at=new Date().toISOString();
  const screenshot=process.env.LTS_CHAT_STEP_EVIDENCE==='1'?out+'/'+prefix+'-step-'+String(trace.length+1).padStart(2,'0')+'.png':null;
  if(screenshot)await h.page.screenshot({path:screenshot});
  trace.push({...event,tested_at,...(screenshot?{screenshot}:{})});
 }
 async function send(text){await f.waitForFunction(()=>!document.querySelector('#wealthChat .wc-form button').disabled);await chat().locator('.wc-search').fill(text);await chat().locator('.wc-form button').click();}
 async function receipt(input,action){
  const prior=remaining.length,target=await current().innerText(),n=writes.length;await action();
  await chat().getByText(new RegExp('Classifiquei '+target.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+' ·')).waitFor();
  await f.waitForFunction(n=>document.querySelector('#wealthChat .wc-bar .wc-data>span')?.textContent.startsWith(n+' '),prior-1);
  assert.equal(writes.length,n+1);assert.notEqual(await current().innerText(),target);
  const confirmation=(await chat().locator('.wc-log>p.wc-them').allTextContents()).at(-1);
  await record({input,understood:writes.at(-1).p_category,beneficiary:writes.at(-1).p_beneficiary||null,confirmation,before:prior,after:remaining.length,next:await current().innerText(),writes:1});
 }
 try{
  await h.page.goto(base+'/'+(entry==='root'?'':'mobile/'));
  if(entry==='root')f=h.page;
  else{
   await h.page.waitForFunction(()=>document.getElementById('wealth')?.contentDocument?.getElementById('shell')?.contentDocument?.body?.dataset.ltsBootState==='ready');
   f=h.page.frames().find(x=>x.url().includes('/releases/v559/index.html'));
  }
  assert(f);await f.waitForFunction(partial=>window.LTSWealthChat&&(!partial?D&&!N.classList.contains('hidden'):!LO.classList.contains('hidden')&&document.getElementById('wealthChatOpen')?.isConnected),dashboardUnavailable);
  assert.equal(await h.page.title(),'LTS Wealth · V559');
  if(entry==='mobile')await f.evaluate(()=>{
   const events=window.__suggestionOpeningEvents=[];
   const snapshot=tag=>{if(events.length<30)events.push({tag,phase:BOOT.phase,generation:BOOT.generation,host:window.LTSChatHost553?.boot(),lo:LO.className,nav:N.className,dialog:!!document.getElementById('wealthChat'),open:document.getElementById('wealthChat')?.open,requested:window.LTSWealthChat?.requested,kept:window.LTSWealthChat?.keepDuringPreparation});};
   const launch=document.getElementById('wealthChatOpen'),click=launch.onclick;
   launch.onclick=function(...args){snapshot('before click');try{return click.apply(this,args);}finally{snapshot('after click');queueMicrotask(()=>snapshot('click microtask'));setTimeout(()=>snapshot('click timer'),50);}};
   new MutationObserver(()=>snapshot('DOM change')).observe(document.body,{childList:true});
   snapshot('before preparing');bootPhase('preparing',true);snapshot('after preparing');
  });
  await f.locator('#wealthChatOpen').click();await current().waitFor();await label().filter({hasText:'11 pendências'}).waitFor();
  const primary=()=>chat().getByRole('button',{name:'Aceitar sugestão: Presentes',exact:true});
  await primary().waitFor();await f.waitForFunction(()=>!document.querySelector('.wc-accept-suggestion').disabled);
  if(entry==='mobile'){await h.page.waitForFunction(()=>getComputedStyle(document.getElementById('openingStatus')).visibility==='hidden'||getComputedStyle(document.getElementById('openingStatus')).display==='none');assert.equal(await h.page.locator('#openingStatus').isVisible(),false,'outer opening notice must not cover chat controls');}
  const buttonGeometry=await primary().boundingBox();assert(buttonGeometry.height>=52&&buttonGeometry.width>=250,JSON.stringify(buttonGeometry));
  await h.page.screenshot({path:out+'/'+prefix+'-button.png'});
  if(entry==='mobile'){
   await f.evaluate(()=>bootPhase('preparing',true));
   await primary().waitFor({state:'visible'});
   assert.equal(await chat().isVisible(),true,'preparing the financial panel keeps the authenticated chat open');
   await h.page.screenshot({path:out+'/'+prefix+'-chat-during-preparation.png'});
  }
  stage='one tap';const oldControl=await primary().elementHandle();
  await receipt('1 toque em Aceitar sugestão: Presentes',()=>primary().click());
  if(entry==='mobile')await f.evaluate(()=>bootPhase('ready'));
  await h.page.screenshot({path:out+'/'+prefix+'-one-tap.png'});
  await oldControl.evaluate(e=>{e.click();e.click();});assert.equal(writes.length,1,'stale control never accepts next source');
  stage='touchable suggestion';
  await receipt('1 toque em Sugestão · Presentes',()=>chat().getByRole('button',{name:'Sugestão · Presentes',exact:true}).click());
  for(const text of ['sim','aceito','ok','sim, pode aceitar']){stage=text;await receipt(text,()=>send(text));}
  stage='missing person';await send('aceito');assert.equal(remaining.length,5);assert.equal(writes.length,6);
  await chat().getByText('Saúde de quem?',{exact:true}).waitFor();
  await chat().getByRole('button',{name:'Larissa',exact:true}).click();await chat().getByText(/Classifiquei Compra fictícia 7.*Saúde.*Larissa/).waitFor();
  await label().filter({hasText:'4 pendências'}).waitFor();assert.equal(remaining.length,4);assert.equal(writes.at(-1).p_beneficiary,'Larissa');
  stage='no suggestion';const prior=writes.length;await send('ok');await chat().getByText('Não há uma sugestão pronta para este item. Qual opção você confirma?',{exact:true}).waitFor();
  assert.equal(writes.length,prior);assert.equal(remaining.length,4);
  await record({input:'ok sem sugestão',writes:0,before:4,after:4});
  stage='clear and empty feedback';
  await chat().locator('.wc-manual-picker>summary').click();
  await chat().locator('select[name="category"]').selectOption('Presentes');
  assert.equal(await chat().getByRole('button',{name:'Confirmar',exact:true}).isEnabled(),true);
  await chat().getByRole('button',{name:'Limpar',exact:true}).click();
  assert.equal(await chat().locator('.wc-manual-picker').evaluate(e=>e.open),false);
  await chat().locator('.wc-manual-picker>summary').click();
  assert.equal(await chat().locator('select[name="category"]').evaluate(e=>e.value),'');
  assert.equal(await chat().getByRole('button',{name:'Confirmar',exact:true}).isEnabled(),false);
  await chat().locator('.wc-manual-picker>summary').click();
  await chat().locator('.wc-form button').click();
  await chat().getByText('Escreva uma resposta ou toque em uma sugestão.',{exact:true}).waitFor();
  assert.equal(writes.length,prior);
  await chat().getByRole('button',{name:/Ver fila/}).click();
  const queueGeometry=await chat().locator('.wc-list').boundingBox();assert(queueGeometry.height<=240,JSON.stringify(queueGeometry));
  await record({input:'Limpar / enviar vazio / abrir fila',writes:0,after:remaining.length,queueGeometry});
  await h.page.screenshot({path:out+'/'+prefix+'-final.png'});
  const text=await chat().innerText();assert.doesNotMatch(text,/Não identifiquei a categoria|Digite parte do nome|SQLSTATE|source_ref|payload|lts_browser_/i);
  const geometry=await chat().evaluate(e=>({width:innerWidth,content:document.documentElement.scrollWidth,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,height:e.getBoundingClientRect().height,viewport:innerHeight}));
  assert(geometry.left>=-1&&geometry.right<=geometry.width+1&&geometry.height<=geometry.viewport+2,JSON.stringify(geometry));
  await chat().getByRole('button',{name:'Fechar conversa',exact:true}).click();
  const closedGeometry=await f.evaluate(()=>({width:innerWidth,content:document.documentElement.scrollWidth}));assert(closedGeometry.content<=closedGeometry.width+2,JSON.stringify(closedGeometry));
  assert.equal(digest(original),beforeHash);assert.deepEqual(h.errors,[]);
  return {pass:true,tested_at:new Date().toISOString(),dashboard_unavailable_fixture:dashboardUnavailable,release:'V559',engine,width,entry,live_public_entry:base.startsWith('https:'),synthetic_data:true,private_session:false,production_writes:0,source_records_preserved:true,original_queue:11,final_queue:4,buttonGeometry,geometry,closedGeometry,trace};
 }catch(error){
  const failure={prefix,stage,error:error.stack,errors:h.errors,writes,body:f?(await f.locator('body').innerText()).slice(0,14000):'',chatState:f?await f.evaluate(()=>{const e=document.getElementById('wealthChat');return {open:e?.open,display:e&&getComputedStyle(e).display,boot:typeof BOOT==='undefined'?null:BOOT.phase,host:window.LTSChatHost553?.boot(),kept:window.LTSWealthChat?.keepDuringPreparation,events:window.__suggestionOpeningEvents};}):null};
  console.error('V559_SUGGESTION_FAILURE '+JSON.stringify(failure));
  fs.writeFileSync(out+'/'+prefix+'-failure.json',JSON.stringify(failure,null,2));
  await h.page.screenshot({path:out+'/'+prefix+'-failure.png'}).catch(()=>{});throw error;
 }finally{await h.ctx.close();}
}
(async()=>{
 const results=[];for(const [engine,type]of [['chromium',chromium],['webkit',webkit]].filter(([name])=>!process.env.LTS_CHAT_ENGINES||process.env.LTS_CHAT_ENGINES.split(',').includes(name))){
  const browser=await type.launch(engine==='chromium'&&process.env.LTS_CHROMIUM_PATH?{executablePath:process.env.LTS_CHROMIUM_PATH}:{});try{for(const width of (dashboardUnavailable?[390]:[390,1366]))for(const entry of (dashboardUnavailable?['root']:['root','mobile'])){results.push(await run(browser,engine,width,entry));fs.writeFileSync(out+(dashboardUnavailable?'/suggestion-root-recovery-result.json':'/suggestion-browser-result.json'),JSON.stringify(results,null,2));}}finally{await browser.close();}
 }
 console.log(JSON.stringify(results));
})().catch(error=>{console.error(error);process.exitCode=1;});
