'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const {setup}=require('./lts_v382_browser.cjs');
const out='qa/v552';fs.mkdirSync(out,{recursive:true});
async function run(browser,engine,width){
 const h=await setup(browser,width,900),history=[],commits=[];let blocked=false,resolved=false;
 const row={source_table:'card',source_ref:'synthetic-purchase',source_refs:['synthetic-purchase'],decision_key:'synthetic-decision',raw_hash:'c'.repeat(64),description:'Loja fictícia',amount:17.25,purchase_date:'2026-10-28',account_source:'Cartão fictício',series_size:1};
 await h.ctx.route('**/rpc/lts_browser_card_category_options_v226',r=>r.fulfill({json:{ok:true,categories:['Presentes','Alimentação'],aliases:{}}}));
 await h.ctx.route('**/rpc/lts_*_review_queue_v*',async r=>{
  const request=r.request(),kind=request.url().split('_review_queue_')[0].split('_').at(-1),args=request.postDataJSON();
  if(!['card','expense','income'].includes(kind))return r.fallback();
  if(kind==='card'&&blocked)return r.fulfill({status:503,json:{message:'Temporary synthetic failure'}});
  const rows=kind==='card'&&!resolved?[row]:[];
  return r.fulfill({json:{ok:true,from:args.p_from,to:args.p_to,offset:args.p_offset||0,next_offset:null,row_count:rows.length,matched_count:rows.length,additional_count:rows.length,rows,decision_rows:rows,category_options:['Presentes','Alimentação'],beneficiary_options:['Pessoa fictícia'],property_options:[],projection_decisions:[],pending_projections:[],decision_keys:rows.map(x=>x.decision_key),review_source_refs:rows.map(x=>x.source_ref)}});
 });
 await h.ctx.route('**/rpc/lts_chat_history_v529',r=>{const a=r.request().postDataJSON();if(a.p_append)history.push(...a.p_append);return r.fulfill({json:history});});
 await h.ctx.route('**/rpc/lts_browser_card_review_save_v312',r=>{
  const a=r.request().postDataJSON();commits.push(a);resolved=true;return r.fulfill({json:{ok:true,source_id:a.p_source_id,category:a.p_category,beneficiary:a.p_beneficiary||null}});
 });
 let f;
 async function open(){
  await h.page.goto('http://127.0.0.1:8788/releases/v552/app.html');
  await h.page.waitForFunction(()=>document.getElementById('shell')?.contentWindow?.__LTS_V312_CARD_REVIEW?.installed);
  f=h.page.frames().find(x=>x.url().includes('/releases/v552/index.html'));
  await f.waitForFunction(()=>D&&BOOT.phase==='ready'&&!N.classList.contains('hidden'));
  await f.locator('#lts-release-header').waitFor();assert.equal(await f.locator('#lts-release-header').innerText(),'V552');
  assert.equal((await f.locator('.brand').innerText()).match(/V552/g)?.length,1,'one visible release marker');
  await f.locator('#wealthChatOpen').click();await f.locator('.wc-question').waitFor();
 }
 try{
  await open();const chat=()=>f.locator('#wealthChat');
  await chat().locator('input.wc-search').fill('1: Presentes');await chat().locator('.wc-form button').click();
  const confirm=()=>chat().locator('.wc-edit .wc-primary');await confirm().waitFor();assert(await confirm().isEnabled());
  blocked=true;await confirm().click();await chat().getByText(/A classificação não foi enviada/).waitFor();
  assert.equal(commits.length,0);assert.match(await chat().innerText(),/Loja fictícia.*17,25/s);
  const jobs=await f.evaluate(()=>window.LTSReviewOutbox552.list(window.LTSAccess552.owner()));assert.equal(jobs.length,1);assert.equal(jobs[0].choice.category,'Presentes');
  await h.page.screenshot({path:out+'/'+engine+'-'+width+'-read-failed.png'});
  blocked=false;await open();assert.equal(commits.length,0,'reloading never sends a financial decision');
  await chat().locator('.wc-local-answers>summary').click();assert.match(await chat().locator('.wc-local-answers').innerText(),/Loja fictícia.*Presentes/s);
  await h.page.screenshot({path:out+'/'+engine+'-'+width+'-restored.png'});
  await chat().getByRole('button',{name:'Retomar resposta',exact:true}).click();await confirm().waitFor();assert(await confirm().isEnabled());
  await confirm().click();await chat().getByText(/Classificação salva\. Loja fictícia/).waitFor();
  assert.equal(commits.length,1);assert.equal(commits[0].p_category,'Presentes');
  assert.equal(await f.evaluate(()=>window.LTSReviewOutbox552.list(window.LTSAccess552.owner()).length),0);
  await h.page.screenshot({path:out+'/'+engine+'-'+width+'-receipt.png'});
  await chat().getByRole('button',{name:'Fechar conversa'}).click();
  await f.evaluate(()=>{const state=window.__LTS_V178_STATE;if(state?.cash)state.cash.status='error';render();});
  if(await f.locator('.v168-dashboard').count()){
   await f.locator('[data-panel-missing552]').waitFor();assert.equal(await f.locator('.v168-dashboard').evaluate(e=>e.inert),true);
   assert.match(await f.locator('[data-panel-missing552]').innerText(),/posição das contas/);await h.page.screenshot({path:out+'/'+engine+'-'+width+'-partial.png'});
  }
  return {engine,width,pass:true,synthetic_data:true,private_session:false,draft_survives_reload:true,failed_preflight_writes:0,confirmed_writes:commits.length,receipt_removes_local_job:true};
 }catch(e){fs.writeFileSync(out+'/'+engine+'-'+width+'-failure.json',JSON.stringify({error:String(e),errors:h.errors,commits,history,body:f?(await f.locator('body').innerText()).slice(0,18000):''},null,2));await h.page.screenshot({path:out+'/'+engine+'-'+width+'-failure.png'});throw e;}
 finally{await h.ctx.close();}
}
(async()=>{const results=[];for(const[engine,type]of[['chromium',chromium],['webkit',webkit]]){const b=await type.launch();try{for(const width of[393,1366])results.push(await run(b,engine,width));}finally{await b.close();}}fs.writeFileSync(out+'/chat-result.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));})().catch(e=>{console.error(e);process.exitCode=1;});
