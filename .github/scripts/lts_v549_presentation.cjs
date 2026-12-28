'use strict';
const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const {setup}=require('./lts_v382_browser.cjs'),fixture=require('./lts_v379_fixtures.cjs'),wealthFixture=require('./lts_v463_fixture.cjs');
const output='qa/v549';fs.mkdirSync(output,{recursive:true});
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const today='2026-12-28',date='2026-12-28T15:06:00Z';
const cardRows=Array.from({length:16},(_,i)=>({key:'purchase-'+i,decision_key:'purchase-'+i,source_ref:'card-'+i,source_refs:['card-'+i],description:'Compra fictícia '+i,amount:20,account_source:'Cartão de teste',last4:'0000',purchase_date:'2026-12-20',posting_date:'2026-12-21',category:'A classificar',installment_number:1,total_installments:1}));
function report(args){const months=(Number(args.p_to.slice(0,4))-Number(args.p_from.slice(0,4)))*12+Number(args.p_to.slice(5,7))-Number(args.p_from.slice(5,7))+1;return{version:'expense-executive-v229-consistent-comparisons',as_of:today,period:{from:args.p_from,to:args.p_to,label:'Período selecionado',last_available:'2026-10-02',months_in_selection:months},summary:{selected_total:12000,card_total:10000,account_total:2000,monthly_average:Math.round(1200000/months)/100,last_12m:12000,rows:10,pending_identification:0},monthly_detail:Array.from({length:10},(_,i)=>({month:'2026-'+String(i+1).padStart(2,'0')+'-01',total:1200,rows:1})),management_groups:[{name:'Teste',total:12000,rows:10,subgroups:[]}],coverage_disclosure:{total:0,rows:0}};}
async function context(browser,width){
 const h=await setup(browser,width,900,date),mode={held:false,failed:false,release:null,oldHeld:false,oldRelease:null};
 const positions=[{institution:'Itaú',balance:1000,as_of:today+'T09:00:00-03:00'},{institution:'Bradesco',balance:0,as_of:'2026-12-27T18:00:00-03:00'},{institution:'C6',balance:0,as_of:'2026-12-27T18:00:00-03:00'}];
 await h.ctx.route('**/rest/v1/rpc/**',async route=>{
  const req=route.request(),name=new URL(req.url()).pathname.split('/').pop(),args=JSON.parse(req.postData()||'{}');
  let data;
  if(/^lts_browser_flow_v/.test(name)){
   if(mode.oldHeld&&args.p_from==='2032-03-02'){await new Promise(resolve=>{mode.oldRelease=resolve;});return route.fulfill({status:503,json:{message:'obsolete synthetic failure'}});}
   if(mode.held&&args.p_from==='2032-01-02')await new Promise(resolve=>{mode.release=resolve;});
   if(mode.failed&&args.p_from==='2032-02-02')return route.fulfill({status:503,json:{message:'synthetic failure'}});
   data=fixture.response(name,args);data.flow.bank_evidence_as_of=Object.fromEntries(positions.map(p=>[p.institution,p.as_of]));
  }else if(/^lts_browser_cash_today_/.test(name)){data=fixture.response(name,args);data.as_of=today;data.day.date=today;data.bank_positions=positions;data.position_dates={d0:today,brokerage:today,fgts:today};}
  else if(name==='lts_browser_product_v1'){const product=fixture.product();product.as_of=today;product.dashboard_cockpit.as_of=today;product.dashboard_cockpit.work={actionable_count:6,top_actions:Array.from({length:6},(_,i)=>({action_key:'monitor-'+i,title:'Acompanhamento fictício '+i,requires_user_decision:false,type:'information'}))};product.updates.freshness.position_as_of=today;data={ok:true,mvp:product};}
  else if(name==='lts_browser_dashboard_cockpit_v1'){data=structuredClone(fixture.response(name,args));data.as_of=today;data.work={actionable_count:6,top_actions:Array.from({length:6},(_,i)=>({action_key:'monitor-'+i,title:'Acompanhamento fictício '+i,requires_user_decision:false,type:'information'}))};}
  else if(/^lts_browser_expenses_|^lts_browser_expense_executive_/.test(name))data=report(args);
  else if(/recurring_future_gap/.test(name))data={horizon_checks:[],items:[]};
  else if(name==='lts_browser_card_review_queue_v312')data={ok:true,as_of:today,row_count:16,matched_count:16,additional_count:0,offset:0,next_offset:null,rows:cardRows,decision_keys:cardRows.map(r=>r.key),review_source_refs:cardRows.map(r=>r.source_ref),category_options:['Mercado']};
  else if(name==='lts_browser_income_review_queue_v296')data={ok:true,as_of:today,row_count:1,matched_count:1,offset:0,next_offset:null,rows:[{key:'income-1',source_table:'financial_events',source_ref:'income-1',date:today,description:'Recebimento fictício',amount:10,account_source:'Itaú',category:'A classificar'}],category_options:[]};
  else if(name==='lts_browser_expense_review_queue_v229')data={version:'expense-review-queue-v229',from:args.p_from,to:args.p_to,row_count:0,matched_count:0,offset:0,next_offset:null,rows:[],decision_rows:[],pending_projections:[],projection_decisions:[],queue_breakdown:{classification_needed:0,historical_context:0},category_options:[],beneficiary_options:[],property_options:[]};
  else if(/^lts_browser_wealth_detail_/.test(name)){data=wealthFixture.wealth();data.as_of=today;data.current_liquidity={bank_positions:positions};data.wealth_v167.net_worth_central_including_pensions=null;data.wealth.assets.volvo_xc40.equity_central=null;}
  else return route.fallback();
  return route.fulfill({status:200,json:data});
 });return{...h,mode};
}
async function open(h,release){
 await h.page.goto('http://127.0.0.1:8788/releases/'+release+'/app.html',{waitUntil:'domcontentloaded'});
 await h.page.waitForFunction(()=>document.getElementById('shell')?.contentWindow?.__LTS_V463_DEBT?.installed);
 const f=h.page.frames().find(f=>f.url().includes('/releases/'+release+'/index.html'));assert(f);
 await f.waitForFunction(()=>D&&!N.classList.contains('hidden'));return f;
}
async function nav(f,name){await f.locator('#nav [data-v="'+name+'"]:visible,#dx1MobileNav [data-mobile-route="'+name+'"]:visible').first().click();await f.waitForFunction(name=>V===name,name);}
async function run(browser,engine,width){
 const h=await context(browser,width),old=await context(browser,width);let f;
 try{
  const before=await open(old,'v548');await nav(before,'Fluxo Diário');await before.evaluate(()=>loadFlowRange('2032-01-02','2032-01-05'));await before.waitForFunction(()=>!FLOWLOADING&&!!FLOWQ&&!FLOWQ.error);
  const financialBefore=await before.evaluate(()=>FLOWQ);
  await nav(before,'Despesas');await before.waitForFunction(()=>window.__LTS_V175_STATE?.expense?.data?.summary?.selected_total===12000);
  const expenseBefore=await before.evaluate(()=>window.__LTS_V175_STATE.expense.data);
  f=await open(h,'v549');await f.waitForFunction(()=>window.__LTS_PRESENTATION_549?.installed);
  await nav(f,'Fluxo Diário');h.mode.held=true;
  await f.evaluate(()=>{void loadFlowRange('2032-01-02','2032-01-05');});
  await f.waitForFunction(()=>FLOWLOADING&&document.documentElement.dataset.displayFlow==='loading');
  assert.match(await f.locator('[data-display-flow-state]').innerText(),/Carregando/);
  const blocked=await f.locator('.fx87-mesa').first().evaluate(e=>({opacity:Number(getComputedStyle(e).opacity),inert:e.inert,busy:e.getAttribute('aria-busy')}));assert(blocked.opacity<.5&&blocked.inert&&blocked.busy==='true');
  await h.page.screenshot({path:output+'/'+engine+'-'+width+'-loading.png'});
  for(let i=0;i<50&&!h.mode.release;i++)await h.page.waitForTimeout(100);assert(h.mode.release);h.mode.held=false;h.mode.release();
  await f.waitForFunction(()=>document.documentElement.dataset.displayFlow==='ready');
  assert.match(await f.locator('[data-display-flow-state]').innerText(),/Atualizado às \d\d:\d\d/);
  assert.equal(digest(await f.evaluate(()=>FLOWQ)),digest(financialBefore),'same complete flow response as the immutable predecessor');
  await h.page.screenshot({path:output+'/'+engine+'-'+width+'-flow-ready.png'});
  await f.evaluate(()=>{window.__testComplete=FLOWQ.current_future.complete;FLOWQ.current_future.complete=false;render();});await f.waitForFunction(()=>document.documentElement.dataset.displayFlow==='partial');
  assert.equal(await f.locator('.fx87-mesa').first().evaluate(e=>e.inert),false,'partial information remains open for consultation');assert.match(await f.locator('[data-display-flow-state]').innerText(),/Período incompleto/);
  await f.evaluate(()=>{if(window.__testComplete===undefined)delete FLOWQ.current_future.complete;else FLOWQ.current_future.complete=window.__testComplete;delete window.__testComplete;render();});await f.waitForFunction(()=>document.documentElement.dataset.displayFlow==='ready');
  h.mode.oldHeld=true;await f.evaluate(()=>{void loadFlowRange('2032-03-02','2032-03-05');});for(let i=0;i<50&&!h.mode.oldRelease;i++)await h.page.waitForTimeout(100);assert(h.mode.oldRelease);
  await f.evaluate(()=>{void loadFlowRange('2032-04-02','2032-04-05');});h.mode.oldHeld=false;h.mode.oldRelease();await f.waitForFunction(()=>!FLOWLOADING&&FLOWQ?.from==='2032-04-02');await f.waitForFunction(()=>document.documentElement.dataset.displayFlow==='ready');assert.equal(await f.evaluate(()=>FLOWQ.from),'2032-04-02','an obsolete error does not replace the current result');
  await f.evaluate(()=>{ACC='Itaú';render();});assert.match(await f.locator('[data-display-flow-state]').innerText(),/Itaú 28\/12/);
  h.mode.failed=true;await f.evaluate(()=>{void loadFlowRange('2032-02-02','2032-02-05');});await f.waitForFunction(()=>!FLOWLOADING&&!!FLOWQ?.error);
  await f.waitForFunction(()=>document.documentElement.dataset.displayFlow==='error');assert.match(await f.locator('[data-display-flow-state]').innerText(),/Não foi possível atualizar/);
  await nav(f,'Despesas');await f.waitForFunction(()=>window.__LTS_V175_STATE?.expense?.data?.summary?.selected_total===12000);
  assert.equal(digest(await f.evaluate(()=>window.__LTS_V175_STATE.expense.data)),digest(expenseBefore),'same complete expense response and transactions');
  await f.locator('[data-display-freshness]').filter({hasText:'02/10/2026'}).waitFor();assert.match(await f.locator('[data-display-coverage-gap]').innerText(),/nov de 2026, dez de 2026/);
  const average=f.locator('.v168-kpi').filter({has:f.locator(':scope>span').filter({hasText:/^Média mensal$/})});assert.match(await average.innerText(),/1\.000,00/);assert.match(await average.innerText(),/12 meses do período/);
  await h.page.screenshot({path:output+'/'+engine+'-'+width+'-expense.png'});
  await f.locator('[data-v168-exp-range="all"]').click();await f.waitForFunction(()=>window.__LTS_V175_STATE?.expense?.data?.period?.from==='2013-10-10');
  assert.match(await f.locator('.v168-bars').innerText(),/1\.000/,'annual bar uses calendar months, not only the ten received months');
  const gap=f.locator('[data-display-coverage-gap]');assert((await gap.evaluate(e=>e.getBoundingClientRect().height))<120,'long historical gaps remain compact');assert.equal(await gap.locator('details').getAttribute('open'),null);await gap.locator('summary').click();assert.match(await gap.innerText(),/nov de 2026, dez de 2026/);await gap.locator('summary').click();
  await nav(f,'Atualizações');await f.waitForFunction(()=>window.LTSDecisionList?.().complete);
  const count=await f.evaluate(()=>window.LTSDecisionList());assert.equal(count.counts.cards,16);assert.equal(count.counts.income,1);assert.equal(count.n,17);
  assert.equal(await f.locator('[data-v526-count]').innerText(),'17');
  const composition=f.locator('[data-display-count-composition]');assert.notEqual(await composition.getAttribute('open'),null,'the count composition is visible on entry');
  assert.match(await composition.innerText(),/16 compras de cartão.*1 receitas.*= 17 pendências/);
  assert((await composition.evaluate(e=>e.getBoundingClientRect().height))<180,'the visible count composition stays compact');
  await h.page.screenshot({path:output+'/'+engine+'-'+width+'-count-open.png'});await composition.locator('summary').click();
  assert((await composition.evaluate(e=>e.getBoundingClientRect().height))<65);
  await h.page.screenshot({path:output+'/'+engine+'-'+width+'-count-closed.png'});
  await nav(f,'Patrimônio');await f.waitForFunction(()=>window.__LTS_V168_STATE?.wealth?.data?.wealth_v167);
  assert.equal(await f.evaluate(()=>window.__LTS_V168_STATE.wealth.data.wealth_v167.net_worth_central_including_pensions),null,'suspended source remains unchanged');
  assert.equal(await f.evaluate(()=>window.__LTS_V168_STATE.wealth.data.wealth.assets.volvo_xc40.equity_central),null);
  await f.locator('[data-display-freshness]').filter({hasText:'28/12/2026'}).waitFor();
  const geometry=await f.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert(geometry.scroll<=geometry.width+2);
  assert.deepEqual(h.writes,[],'no write request introduced');assert.deepEqual(h.errors,[]);assert.deepEqual(old.errors,[]);
  return{engine,width,pass:true,flow_loading_blocked:true,flow_response_identical:true,error_not_final:true,source_dates:true,calendar_average:true,gaps_explicit:true,one_decision_total:true,composition:true,suspended_wealth_unchanged:true,writes:0};
 }catch(error){if(f)fs.writeFileSync(output+'/'+engine+'-'+width+'-failure.json',JSON.stringify({error:String(error),errors:h.errors,state:await f.evaluate(()=>({view:V,boot:document.body.dataset.ltsBootState,flow:typeof FLOWLOADING!=='undefined'?FLOWLOADING:null,display:document.documentElement.dataset.displayFlow,model:window.LTSDecisionList?.(),installed:window.__LTS_PRESENTATION_549?.installed})).catch(()=>null)},null,2));await h.page.screenshot({path:output+'/'+engine+'-'+width+'-failure.png'});throw error;}
 finally{await h.ctx.close();await old.ctx.close();}
}
(async()=>{const results=[];for(const [name,engine]of[['chromium',chromium],['webkit',webkit]]){const browser=await engine.launch();try{for(const width of[393,1366])results.push(await run(browser,name,width));}finally{await browser.close();}}fs.writeFileSync(output+'/result.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));})().catch(e=>{console.error(e);process.exitCode=1;});
