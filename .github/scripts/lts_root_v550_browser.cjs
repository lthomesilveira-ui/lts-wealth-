'use strict';
const {chromium,webkit}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fixture=require('./lts_root_v550_fixture.cjs');
const target=process.env.ROOT_TARGET||'http://127.0.0.1:8788/',out='qa/root-v550';fs.mkdirSync(out,{recursive:true});
const hash=x=>crypto.createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
async function setup(browser,width){
 const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[],writes=[],calls=[],mode={hold:false,release:null,fail:false,stale:false,staleRelease:null};
 page.on('pageerror',e=>errors.push(String(e)));
 await context.addInitScript(()=>{const Native=Date,fixed=Native.parse('2026-12-28T15:06:00Z');window.Date=class extends Native{constructor(...a){super(...(a.length?a:[fixed]));}static now(){return fixed;}};localStorage.setItem('lts_supabase_session_v1',JSON.stringify({access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_at:4102444800,user:{id:'00000000-0000-4000-8000-000000000550',email:'fixture@example.invalid'}}));});
 await context.route('**/*.supabase.co/**',async route=>{
  const request=route.request(),url=new URL(request.url()),name=url.pathname.split('/').pop(),args=JSON.parse(request.postData()||'{}');
  if(!url.pathname.includes('/rest/v1/rpc/')||!['lts_browser_product_v1','lts_browser_flow_v3','lts_browser_expense_executive_v3'].includes(name)){writes.push({path:url.pathname,method:request.method()});return route.abort();}
  calls.push({name,args});
  if(name==='lts_browser_flow_v3'){
   if(mode.hold&&args.p_from==='2032-01-02')await new Promise(r=>{mode.release=r;});
   if(mode.stale&&args.p_from==='2032-03-02'){await new Promise(r=>{mode.staleRelease=r;});return route.fulfill({status:503,json:{message:'Synthetic obsolete response'}});}
   if(mode.fail&&args.p_from==='2032-02-02')return route.fulfill({status:503,json:{message:'Synthetic read failure'}});
  }
  return route.fulfill({status:200,json:fixture.response(name,args)});
 });return{context,page,errors,writes,calls,mode};
}
async function nav(page,view){await page.locator('#nav').getByRole('button',{name:view,exact:true}).click();await page.waitForFunction(v=>V===v,view);}
async function open(h,url,enhanced){await h.page.goto(url,{waitUntil:'domcontentloaded'});await h.page.waitForFunction(()=>D&&!FLOWLOADING&&!!FLOWQ);if(enhanced)await h.page.waitForFunction(()=>document.documentElement.dataset.rootFlowState==='ready');}
async function range(page,from,to){await page.evaluate(([a,b])=>{void loadFlowRange(a,b);},[from,to]);}
async function run(browser,engine,width){
 const h=await setup(browser,width),old=await setup(browser,width);let phase='open';
 try{
  const baseline=new URL('releases/v550/base.html',target).href;await open(old,baseline,false);await range(old.page,'2032-01-02','2032-01-05');await old.page.waitForFunction(()=>!FLOWLOADING&&FLOWQ?.from==='2032-01-02');const before=await old.page.evaluate(()=>FLOWQ);
  await nav(old.page,'Despesas');await old.page.waitForFunction(()=>window.EX135?.data?.summary?.selected_total===12000);const expenseBefore=await old.page.evaluate(()=>EX135.data);
  await open(h,target,true);assert.equal(h.page.url(),target,'the requested root URL stays the actual entry');assert.equal(await h.page.title(),'LTS Wealth · V550');assert.match(await h.page.locator('.brand').innerText(),/V550/);
  phase='loading';h.mode.hold=true;await range(h.page,'2032-01-02','2032-01-05');await h.page.waitForFunction(()=>document.documentElement.dataset.rootFlowState==='loading');
  assert.match(await h.page.locator('[data-root-flow-status]').innerText(),/Carregando/);const loading=await h.page.locator('.fx87-mesa').evaluate(e=>({opacity:Number(getComputedStyle(e).opacity),inert:e.inert,busy:e.getAttribute('aria-busy')}));assert(loading.opacity<.5&&loading.inert&&loading.busy==='true');
  await h.page.screenshot({path:out+'/'+engine+'-'+width+'-loading.png'});for(let i=0;i<50&&!h.mode.release;i++)await h.page.waitForTimeout(50);assert(h.mode.release);h.mode.hold=false;h.mode.release();
  await h.page.waitForFunction(()=>document.documentElement.dataset.rootFlowState==='ready');assert.match(await h.page.locator('[data-root-flow-status]').innerText(),/Atualizado às \d\d:\d\d/);assert.equal(hash(await h.page.evaluate(()=>FLOWQ)),hash(before));
  await h.page.screenshot({path:out+'/'+engine+'-'+width+'-ready.png'});
  phase='partial';await h.page.evaluate(()=>{FLOWQ.current_future.complete=false;render();});await h.page.waitForFunction(()=>document.documentElement.dataset.rootFlowState==='partial');assert.doesNotMatch(await h.page.locator('[data-root-flow-status]').innerText(),/Atualizado às/);assert.equal(await h.page.locator('.fx87-mesa').evaluate(e=>e.inert),false);await h.page.evaluate(()=>{FLOWQ.current_future.complete=true;render();});await h.page.waitForFunction(()=>document.documentElement.dataset.rootFlowState==='ready');
  phase='obsolete';h.mode.stale=true;await range(h.page,'2032-03-02','2032-03-05');for(let i=0;i<50&&!h.mode.staleRelease;i++)await h.page.waitForTimeout(50);assert(h.mode.staleRelease);await range(h.page,'2032-04-02','2032-04-05');await h.page.waitForFunction(()=>!FLOWLOADING&&FLOWQ?.from==='2032-04-02');h.mode.stale=false;h.mode.staleRelease();await h.page.waitForFunction(()=>document.documentElement.dataset.rootFlowState==='error');assert.doesNotMatch(await h.page.locator('[data-root-flow-status]').innerText(),/Atualizado às/);
  // The old controller can accept an obsolete response. The presentation must
  // refuse to certify it; it must not repair the financial controller here.
  phase='failure';h.mode.fail=true;await range(h.page,'2032-02-02','2032-02-05');await h.page.waitForFunction(()=>!FLOWLOADING&&!!FLOWQ?.error);assert.doesNotMatch(await h.page.locator('[data-root-flow-status]').innerText(),/Atualizado às/);
  phase='expense';await nav(h.page,'Despesas');await h.page.waitForFunction(()=>window.EX135?.data?.summary?.selected_total===12000);assert.equal(hash(await h.page.evaluate(()=>EX135.data)),hash(expenseBefore));
  assert.match(await h.page.locator('[data-root-expense-until]').innerText(),/02\/10\/2026/);assert.match(await h.page.locator('[data-root-expense-gap]').innerText(),/nov de 2026, dez de 2026/);
  assert.match(await h.page.locator('.ex135-main').innerText(),/1\.000,00\/mês.*12 meses/s);assert.match(await h.page.locator('.ex135-yearrow').first().innerText(),/1\.000,00 · 12 meses/);assert.equal(await h.page.locator('[data-root-missing-month]').count(),2);assert.doesNotMatch(await h.page.locator('[data-root-missing-month]').first().innerText(),/R\$/);
  const received=await h.page.evaluate(()=>({flow:FLOWQ,product:D,expense:EX135.data}));const countCalls=h.calls.length;await h.page.evaluate(()=>{window.__LTS_ROOT_550.paint();window.__LTS_ROOT_550.paint();});assert.equal(h.calls.length,countCalls);assert.equal(hash(await h.page.evaluate(()=>({flow:FLOWQ,product:D,expense:EX135.data}))),hash(received));
  await h.page.screenshot({path:out+'/'+engine+'-'+width+'-expense.png',fullPage:true});
  phase='updates';await nav(h.page,'Atualizações');assert.equal(await h.page.locator('.u130-counter>b').innerText(),'17');const composition=await h.page.locator('[data-root-count-composition]').innerText();assert.match(composition,/16 verificações.*1 confirmação.*= 17 pendências/s);assert.match(composition,/6 faturas a atualizar/);assert.match(composition,/9 verificações sem ação pendente e 2 informações/);assert((await h.page.locator('[data-root-count-composition]').evaluate(e=>e.getBoundingClientRect().height))<230);
  assert.match(await h.page.locator('[data-root-bank-evidence]').innerText(),/Bradesco · 21\/09\/2026/);await h.page.screenshot({path:out+'/'+engine+'-'+width+'-updates.png'});
  phase='wealth';await nav(h.page,'Patrimônio');assert.equal(await h.page.locator('.v136-main>strong').innerText(),'Indisponível');assert.match(await h.page.locator('.v136-main>small').innerText(),/saldo devedor sem confirmação/);const vehicle=h.page.locator('.v136-panel').filter({has:h.page.locator('h3').filter({hasText:/^Volvo/})});assert.match(await vehicle.innerText(),/Equity central\s+Indisponível\s+Falta confirmar/is);assert.equal(await h.page.evaluate(()=>D.wealth_executive.summary.net_worth_central),null);assert.equal(await h.page.evaluate(()=>D.wealth_executive.summary.assets_central),5000);assert.equal(await h.page.evaluate(()=>D.wealth_executive.summary.known_debt_total),2000);await h.page.screenshot({path:out+'/'+engine+'-'+width+'-wealth.png'});
  phase='other-views';for(const view of['Cartões','Planejamento']){await nav(h.page,view);assert.match(await h.page.locator('[data-root-freshness]').innerText(),/Dados até/);assert.match(await h.page.locator('.footer').innerText(),/V550/);}
  const geometry=await h.page.evaluate(()=>({viewport:innerWidth,content:document.documentElement.scrollWidth}));assert(geometry.content<=geometry.viewport+2,JSON.stringify(geometry));assert.deepEqual(h.errors,[]);assert.deepEqual(h.writes,[]);assert.deepEqual(old.errors,[]);
  return{engine,width,pass:true,entry:h.page.url(),live_public_entry:target.startsWith('https:'),synthetic_data:true,private_session:false,visible_version:'V550',loading,final_timestamp:true,flow_response_unchanged:true,expense_response_unchanged:true,cutoff_and_missing_months:true,calendar_average:true,explicit_existing_count:true,missing_wealth_labeled:true,new_write_requests:h.writes.length};
 }catch(e){fs.writeFileSync(out+'/'+engine+'-'+width+'-failure.json',JSON.stringify({phase,error:String(e),errors:h.errors,writes:h.writes,text:(await h.page.locator('body').innerText()).slice(0,14000)},null,2));await h.page.screenshot({path:out+'/'+engine+'-'+width+'-failure.png'});throw e;}
 finally{await h.context.close();await old.context.close();}
}
(async()=>{const results=[];for(const[name,engine]of[['chromium',chromium],['webkit',webkit]]){const b=await engine.launch();try{for(const width of[393,1366])results.push(await run(b,name,width));}finally{await b.close();}}fs.writeFileSync(out+'/result.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));})().catch(e=>{console.error(e);process.exitCode=1;});
