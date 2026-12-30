'use strict';
const {chromium,webkit}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fixture=require('./lts_root_v551_fixture.cjs');
const expectedRelease=process.env.LTS_EXPECTED_ROOT_RELEASE||'V552';
const target=process.env.ROOT_TARGET||'http://127.0.0.1:8788/',out='qa/root-v552';fs.mkdirSync(out,{recursive:true});
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function setup(browser,width){
 const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[],writes=[],calls=[],mode={hold:false,release:null,fail:false,partial:false,empty:false,missingCash:false};
 page.on('pageerror',e=>errors.push(String(e)));
 await context.addInitScript(()=>{const Native=Date,fixed=Native.parse('2026-12-28T15:06:00Z');window.Date=class extends Native{constructor(...a){super(...(a.length?a:[fixed]));}static now(){return fixed;}};localStorage.setItem('lts_supabase_session_v1',JSON.stringify({access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_at:4102444800,user:{id:'00000000-0000-4000-8000-000000000551',email:'fixture@example.invalid'}}));});
 await context.route('**/*.supabase.co/**',async route=>{
  const request=route.request(),url=new URL(request.url()),name=url.pathname.split('/').pop(),args=JSON.parse(request.postData()||'{}');
  if(!url.pathname.includes('/rest/v1/rpc/')||!['lts_browser_product_v1','lts_browser_flow_v3','lts_browser_expense_executive_v3'].includes(name)){writes.push({path:url.pathname,method:request.method()});return route.abort();}
  calls.push({name,args});
  if(name==='lts_browser_flow_v3'){
   if(mode.hold)await new Promise(r=>{mode.release=r;});
   if(mode.fail)return route.fulfill({status:503,json:{message:'Synthetic read failure'}});
  }
  const result=fixture.response(name,args);
  if(name==='lts_browser_flow_v3'&&mode.partial)result.flow.current_future.complete=false;
  if(name==='lts_browser_flow_v3'&&mode.empty)result.flow.current_future.days=[];
  if(name==='lts_browser_product_v1'&&mode.missingCash)delete result.mvp.dashboard.position;
  return route.fulfill({status:200,json:result});
 });return{context,page,errors,writes,calls,mode};
}
async function nav(page,name){await page.locator('#nav').getByRole('button',{name,exact:true}).click();await page.waitForFunction(v=>V===v,name);}
async function open(h,url){await h.page.goto(url,{waitUntil:'domcontentloaded'});await h.page.waitForFunction(()=>D&&!FLOWLOADING&&!!FLOWQ);}
async function range(page,from,to){await page.evaluate(([a,b])=>{void loadFlowRange(a,b);},[from,to]);}
async function shot(page,name,fullPage=false){await page.screenshot({path:out+'/'+name+'.png',fullPage});}
async function closed(page,selector){assert.equal(await page.locator(selector).evaluate(e=>e.open),false);}
async function noLeak(page){const text=await page.locator('#app').innerText();assert.doesNotMatch(text,/SQLSTATE|source_fingerprint|source_ref|payload|lts_browser_|stack trace|cache state/i);}
async function run(browser,engine,width){
 const h=await setup(browser,width),old=await setup(browser,width),prefix=engine+'-'+width;let phase='open';
 try{
  await open(old,new URL('releases/v551/base.html',target).href);const oldSource=await old.page.evaluate(()=>({product:D,flow:FLOWQ}));
  await open(h,target);await h.page.waitForFunction(()=>document.documentElement.dataset.rootFlowState==='ready');
  assert.equal(h.page.url(),target);assert.equal(await h.page.title(),'LTS Wealth · '+expectedRelease);assert.match(await h.page.locator('.brand').innerText(),new RegExp(expectedRelease));
  assert.equal(hash(await h.page.evaluate(()=>({product:D,flow:FLOWQ}))),hash(oldSource));
  const original=await h.page.evaluate(()=>({product:D,flow:FLOWQ})),originalHash=hash(original);
  phase='flow-options';await closed(h.page,'[data-root551-options]');await noLeak(h.page);await shot(h.page,prefix+'-flow');
  await h.page.locator('[data-root551-options]>summary').click();await h.page.locator('[data-root551-flow-cash] details>summary').click();
  assert.match(await h.page.locator('[data-root551-flow-cash]').innerText(),/1\.000,00.*200,00.*1\.200,00/s);
  assert.match(await h.page.locator('[data-root551-flow-basis]').innerText(),/-R\$\s*400,00/);await shot(h.page,prefix+'-flow-options',true);
  await h.page.keyboard.press('Escape');await closed(h.page,'[data-root551-options]');
  phase='loading';h.mode.hold=true;await range(h.page,'2032-01-02','2032-01-05');await h.page.waitForFunction(()=>document.documentElement.dataset.rootFlowState==='loading');
  const loading=await h.page.locator('.fx87-mesa').evaluate(e=>({visibility:getComputedStyle(e).visibility,opacity:Number(getComputedStyle(e).opacity),inert:e.inert,hidden:e.getAttribute('aria-hidden')}));
  assert.deepEqual(loading,{visibility:'hidden',opacity:0,inert:true,hidden:'true'});assert.match(await h.page.locator('[data-root-flow-status]').innerText(),/Carregando/);
  await shot(h.page,prefix+'-loading');for(let i=0;i<50&&!h.mode.release;i++)await h.page.waitForTimeout(50);assert(h.mode.release);h.mode.hold=false;h.mode.release();
  await h.page.waitForFunction(()=>document.documentElement.dataset.rootFlowState==='ready');
  assert.match(await h.page.locator('[data-root-flow-status]').innerText(),/Atualizado às \d\d:\d\d · 28\/12\/2026/);
  await shot(h.page,prefix+'-ready');
  phase='planning';await nav(h.page,'Planejamento');assert.match(await h.page.locator('[data-root551-plan-range]').innerText(),/02\/01\/2032.*05\/01\/2032/);
  assert.match(await h.page.locator('[data-root551-plan] .v136-hero').innerText(),/-R\$\s*700,00/);assert.match(await h.page.locator('[data-root551-plan] .v136-hero').innerText(),/4 dias negativos/);
  await closed(h.page,'[data-root551-annual]');await closed(h.page,'[data-root551-plan-comparison]');assert.equal(await h.page.locator('[data-root-bank-evidence]').isVisible(),false);await noLeak(h.page);await shot(h.page,prefix+'-planning',true);
  await h.page.locator('[data-root551-annual]>summary').click();await h.page.locator('[data-root551-plan-comparison]>summary').click();await shot(h.page,prefix+'-planning-open',true);
  assert.match(await h.page.locator('[data-root551-annual]').innerText(),/inclui vestings futuros/);assert.match(await h.page.locator('[data-root551-annual]').innerText(),/Déficit informado após vestings\s+R\$\s*0,00/);
  phase='wealth';await nav(h.page,'Patrimônio');await h.page.waitForSelector('[data-root551-wealth-cash]');const wealth=h.page.locator('[data-root551-wealth-cash]');
  assert.match(await wealth.innerText(),/1\.000,00.*200,00.*1\.200,00.*25,00.*1\.225,00/s);assert.equal(await h.page.locator('.v136-main>strong').innerText(),'Indisponível');
  await closed(h.page,'[data-root551-cash-origin]');assert.equal(await h.page.locator('[data-root-bank-evidence]').isVisible(),false);await noLeak(h.page);await shot(h.page,prefix+'-wealth',true);
  await wealth.locator('details>summary').click();assert.match(await wealth.innerText(),/700,00.*300,00/s);await shot(h.page,prefix+'-wealth-open',true);
  phase='retirement';const dataBeforeGoal=hash(await h.page.evaluate(()=>({product:D,flow:FLOWQ}))),callsBeforeGoal=h.calls.length;
  await nav(h.page,'Aposentadoria');await closed(h.page,'[data-root551-goal-premises]');assert.match(await h.page.locator('[data-root551-goal-results]').innerText(),/40\.000\.000,00.*30\.000\.000,00.*24\.000\.000,00/s);await noLeak(h.page);await shot(h.page,prefix+'-retirement',true);
  await h.page.locator('[data-root551-goal-premises]>summary').click();for(const key of ['age','capital','withdrawal','realReturn'])assert.equal(await h.page.locator('[data-root551-goal-field="'+key+'"]').inputValue(),'');
  await shot(h.page,prefix+'-retirement-premises',true);
  for(const [key,value]of Object.entries({monthlyIncome:'1000',targetAge:'55',age:'50',capital:'100000',withdrawal:'4',realReturn:'0'}))await h.page.locator('[data-root551-goal-field="'+key+'"]').fill(value);
  assert.match(await h.page.locator('[data-root551-goal-results]').innerText(),/300\.000,00.*200\.000,00.*33,33%.*3\.333,33/s);
  assert.equal(hash(await h.page.evaluate(()=>({product:D,flow:FLOWQ}))),dataBeforeGoal);assert.equal(h.calls.length,callsBeforeGoal);await shot(h.page,prefix+'-retirement-chosen',true);
  phase='preserved-v550';await nav(h.page,'Despesas');await h.page.waitForFunction(()=>window.EX135?.data);assert.match(await h.page.locator('.ex135-main').innerText(),/1\.000,00\/mês.*12 meses/s);assert.equal(await h.page.locator('[data-root-missing-month]').count(),2);
  await nav(h.page,'Atualizações');assert.equal(await h.page.locator('.u130-counter>b').innerText(),'17');assert.match(await h.page.locator('[data-root-count-composition]').innerText(),/6 faturas a atualizar/);
  phase='incomplete';h.mode.partial=true;await range(h.page,'2032-02-02','2032-02-05');await h.page.waitForFunction(()=>!FLOWLOADING);await nav(h.page,'Planejamento');assert.match(await h.page.locator('[data-root551-plan] .v136-hero').innerText(),/Indisponível/);assert.doesNotMatch(await h.page.locator('[data-root551-plan] .v136-hero').innerText(),/R\$\s*0,00|0 dias negativos/);
  h.mode.partial=false;h.mode.fail=true;await range(h.page,'2032-03-02','2032-03-05');await h.page.waitForFunction(()=>!FLOWLOADING);await nav(h.page,'Fluxo Diário');assert.doesNotMatch(await h.page.locator('[data-root-flow-status]').innerText(),/Atualizado às/);assert.equal(await h.page.locator('.fx87-mesa').evaluate(e=>getComputedStyle(e).visibility),'hidden');await shot(h.page,prefix+'-failed');
  h.mode.fail=false;h.mode.empty=true;await range(h.page,'2032-04-02','2032-04-05');await h.page.waitForFunction(()=>!FLOWLOADING);await nav(h.page,'Planejamento');assert.match(await h.page.locator('[data-root551-plan] .v136-hero').innerText(),/Indisponível/);await shot(h.page,prefix+'-incomplete',true);
  h.mode.empty=false;await range(h.page,'2026-12-28','2027-01-26');await h.page.waitForFunction(()=>!FLOWLOADING);await nav(h.page,'Fluxo Diário');await h.page.waitForFunction(()=>document.documentElement.dataset.rootFlowState==='ready');await closed(h.page,'[data-root551-options]');
  assert.equal(await h.page.locator('[data-root551-options]').count(),1);assert.equal(await h.page.locator('#nav [data-v="Aposentadoria"]').count(),1);
  assert.equal(hash(await h.page.evaluate(()=>({product:D,flow:FLOWQ}))),originalHash);assert.deepEqual(h.errors,[]);assert.deepEqual(h.writes,[]);
  const geometry=await h.page.evaluate(()=>({width:innerWidth,content:document.documentElement.scrollWidth,warning:document.querySelector('[data-root551-flow-warning]')?.getBoundingClientRect().height||0,options:document.querySelector('[data-root551-options]')?.getBoundingClientRect().height||0}));assert(geometry.content<=geometry.width+2,JSON.stringify(geometry));assert(geometry.warning<90&&geometry.options<60,JSON.stringify(geometry));
  return{engine,width,pass:true,entry:target,live_public_entry:target.startsWith('https:'),synthetic_data:true,private_session:false,visible_version:expectedRelease,loading,dated_stamp:true,shared_cash_once:true,planning_same_flow:true,conditional_scenario_labeled:true,retirement_requires_owner_inputs:true,retirement_changes_source:false,source_responses_unchanged:true,new_write_requests:h.writes.length,geometry};
 }catch(e){fs.writeFileSync(out+'/'+prefix+'-failure.json',JSON.stringify({phase,error:String(e),errors:h.errors,writes:h.writes,text:(await h.page.locator('body').innerText()).slice(0,16000)},null,2));await shot(h.page,prefix+'-failure',true);throw e;}
 finally{await h.context.close();await old.context.close();}
}
(async()=>{const results=[];for(const [engine,type]of [['chromium',chromium],['webkit',webkit]]){const browser=await type.launch();try{for(const width of [393,1366])results.push(await run(browser,engine,width));}finally{await browser.close();}}fs.writeFileSync(out+'/result.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));})().catch(e=>{console.error(e);process.exitCode=1;});
