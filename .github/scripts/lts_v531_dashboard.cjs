'use strict';
// Read-only browser fixtures. Serve local assets and synthetic financial data only.
const {chromium,webkit}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const scripts=process.env.LTS_TEST_SCRIPTS||__dirname;
const {setup}=require(path.join(scripts,'lts_v382_browser.cjs'));
const fixture=require(path.join(scripts,'lts_v379_fixtures.cjs'));
const release=process.env.LTS_DASHBOARD_RELEASE||require('../../mobile/current.json').release;
const assets=process.env.LTS_RELEASE_ASSETS||path.resolve(__dirname,'../../releases',release);
const today='2026-12-15',base='http://127.0.0.1:8790';
const flags={complete:true,source_complete:true,source_revision:'synthetic',source_epoch:1};
const cash=fixture.response('lts_browser_cash_today_v242',{});
cash.as_of=cash.day.date=today;cash.day.position_only=true;
cash.bank_positions=[['Itaú','341',900],['Bradesco','237',90],['C6','336',10]]
 .map(([institution,institution_code,balance])=>({institution,institution_code,balance,as_of:today+'T13:55:00Z'}));
for(const p of cash.bank_positions)cash.day[p.institution].balance=p.balance;
function projection(credit=150.75,debit=0){
 const row=structuredClone(cash.day),n=credit-debit;
 row.position_only=false;row.projected_cash_applied=true;
 for(const p of cash.bank_positions)row[p.institution].observed_balance=p.balance;
 const project=opening=>({opening,closing:opening+n,entries:credit,exits:debit,position_delta:0});
 row.Itaú.projected_cash=project(900);row.Itaú.balance=900+n;
 row.Consolidado.projected_cash=project(1000);row.Consolidado.bank_balance=1000+n;
 Object.assign(row.fix86_columns,{saldo_final:1000+n,saldo_apos_d0_1:1200+n,saldo_apos_rsu:1500+n,saldo_apos_fgts:2000+n});
 return row;
}
async function run(browser,width){
 const {ctx,page,errors,writes}=await setup(browser,width,844,today+'T14:00:00Z');
 let allowForecast,failForecast=false;
 const gate=new Promise(resolve=>{allowForecast=resolve});
 const factory=(row)=>({...flags,ok:true,mvp:{...fixture.product(),flow:{days:[row],events:[]}}});
 try{
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),name=path.basename(url.pathname);
   if(url.origin===base&&req.method()==='GET'&&url.pathname==='/releases/'+release+'/'+name&&/^[\w.-]+\.(js|css|html)$/.test(name)){
    const dir=process.env.LTS_OVERLAY&&['app-base.js','app-sections.js'].includes(name)?process.env.LTS_OVERLAY:assets;
    const body=fs.readFileSync(path.join(dir,name),'utf8').replace(/<link rel="preconnect"[^>]*>/g,'');
    return route.fulfill({body,contentType:({js:'application/javascript',html:'text/html',css:'text/css'})[name.split('.').pop()]+';charset=utf-8'});
   }
   if(!url.pathname.startsWith('/rest/v1/rpc/'))return route.abort();
   if(name==='lts_browser_product_v1')return route.fulfill({json:factory(projection())});
   if(name==='lts_browser_cash_today_v242')return route.fulfill({json:cash});
   if(name==='lts_browser_flow_v242'){
    await gate;
    if(failForecast)return route.fulfill({status:400,json:{message:'Unavailable'}});
    const data=fixture.response(name,req.postDataJSON());
    data.flow.current_future.days=data.flow.current_future.days.map(d=>d.date===today?projection(150.75,12.50):d);
    return route.fulfill({json:{...data,...flags}});
   }
   return route.fallback();
  });
  await page.goto(base+'/releases/'+release+'/app.html');
  const frame=page.frames().find(f=>f.url().includes('/'+release+'/index.html'));
  page.setDefaultTimeout(10000);
  const bank=frame.locator('.v337-banks'),itau=bank.locator('.v337-bank').filter({hasText:'Itaú'});
  const kpi=frame.locator('.v168-kpi').filter({hasText:/^Contas correntes/});
  const total=frame.locator('.v168-kpi').filter({hasText:'Total disponível hoje'});
  const compact=async loc=>(await loc.innerText()).replace(/\s/g,'');
  await itau.locator('.bank-closing').waitFor();
  assert.match(await compact(itau),/Projetadohoje·R\$1\.050,75/);
  assert.equal(await compact(total.locator('strong')),'R$1.500,00');
  allowForecast();
  await frame.waitForFunction(()=>window.__LTS_V178_STATE?.forecast.status==='ready');
  await frame.locator('.v168-chart svg[data-v244-rows]').waitFor();
  await page.waitForLoadState('networkidle');
  assert.match(await compact(itau),/R\$900,00.*Projetadohoje·R\$1\.038,25/);
  assert.match(await compact(kpi),/R\$1\.000,00.*Projetadohoje·R\$1\.138,25/);
  assert.match(await compact(bank.locator('.total')), /R\$1\.000,00.*Projetadohoje·R\$1\.138,25/);
  assert.equal(await compact(total.locator('strong')),'R$1.500,00');
  const chart=await frame.locator('svg[data-v244-rows]').evaluate(el=>JSON.parse(el.dataset.v244Rows)[0]);
  assert.equal(chart.date,today);assert.equal(chart.base,1338.25);
  const check=async state=>{
   assert.equal(await frame.locator('details.v337-source[open]').count(),state==='open'?1:0);
   assert.equal(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
   assert.doesNotMatch(await bank.innerText(),/projected_cash|source_ref|payload|backend|rpc|sqlstate|cache/i);
   assert.ok((await bank.locator('details').boundingBox()).height<(state==='open'?270:65));
   if(process.env.LTS_SCREENSHOTS)await bank.screenshot({path:path.join(process.env.LTS_SCREENSHOTS,'banks-'+width+'-'+state+'.png')});
  };
  await check('closed');
  await bank.locator('details.v337-source summary').click();
  await check('open');
  await bank.locator('details.v337-source summary').click();
  const renderCase=async row=>frame.evaluate(row=>{
    const h=window.__LTS_V178_STATE.forecast,ds=h.data.flow.current_future.days;
    ds[ds.findIndex(x=>x.date===row.date)]=row;render();
   },row);
  const posted=projection();posted.Itaú.observed_balance=1050.75;
  await frame.evaluate(()=>{
   const c=window.__LTS_V178_STATE.cash.data;
   c.cash=1150.75;c.available_total=1650.75;c.day.Itaú.balance=c.bank_positions[0].balance=1050.75;
  });
  await renderCase(posted);
  assert.equal(await bank.locator('.bank-closing').count(),0);
  assert.equal(await compact(kpi.locator('strong')),'R$1.150,75');
  assert.equal(await compact(total.locator('strong')),'R$1.650,75');
  await renderCase(projection());
  assert.equal(await bank.locator('.bank-closing').count(),0);
  assert.match(await compact(bank),/Atualizeascontas/);
  await frame.evaluate(c=>{window.__LTS_V178_STATE.cash.data=c},cash);
  const broken=projection();broken.Consolidado.projected_cash.closing=null;
  await renderCase(broken);
  assert.equal(await bank.locator('.bank-closing').count(),0);
  assert.match(await compact(bank),/Atualizeascontas/);
  await renderCase(projection(0,12.50));
  assert.match(await compact(itau),/Projetadohoje·R\$887,50/);
  assert.match(await compact(kpi),/Projetadohoje·R\$987,50/);
  await frame.evaluate(()=>{
   const f=window.__LTS_V178_STATE.forecast;f.status='incomplete';f.data.complete=false;f.data.coverage.complete=false;render();
  });
  assert.equal(await bank.locator('.bank-closing').count(),0);
  assert.match(await compact(frame.locator('.v227-liquidity')),/Projeçãoincompleta/);
  await frame.evaluate(()=>{
   const f=window.__LTS_V178_STATE.forecast;f.status='error';f.data=null;render();
  });
  assert.match(await compact(itau),/Projetadohoje·R\$1\.050,75/);
  assert.equal(await compact(total.locator('strong')),'R$1.500,00');
  failForecast=true;
  const refreshed=()=>frame.waitForFunction(()=>window.__LTS_V178_STATE?.cash.status==='ready'&&window.__LTS_V178_STATE.forecast.status==='error');
  await frame.evaluate(()=>window.__LTS_V227_TRANSPORT.invalidate());
  await refreshed();
  assert.equal(await bank.locator('.bank-closing').count(),0);
  await frame.evaluate(j=>{window.__LTS_V227_TRANSPORT.invalidate(false);return bootInstallProductV415(j,{fresh:true});},factory(projection(200.50)));
  await refreshed();
  assert.match(await compact(itau),/Projetadohoje·R\$1\.100,50/);
  assert.match(await compact(kpi),/Projetadohoje·R\$1\.200,50/);
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  console.log(browser.browserType().name(),width,'opening, chart, credit/debit, posted, stale, missing, partial series, long forecast error, invalidation and replacement passed');
 }catch(e){
  const f=page.frames().find(x=>x.url().endsWith('v423-expense-clarity'));
  console.error({errors,state:await f?.evaluate(()=>({cash:window.__LTS_V178_STATE?.cash.status,forecast:window.__LTS_V178_STATE?.forecast.status,projection:window.__LTS_V178_REVIEW?.dashboardClosing?.(),text:document.body.innerText.slice(0,950)}))});
  throw e;
 }finally{allowForecast();await ctx.close();}
}
(async()=>{for(const engine of (process.env.LTS_TEST_CHROMIUM?[chromium]:[chromium,webkit])){
 const browser=await engine.launch({executablePath:process.env.LTS_TEST_CHROMIUM,proxy:{server:'http://127.0.0.1:1',bypass:'127.0.0.1'}});
 try{for(const width of [390,1366])await run(browser,width);}finally{await browser.close();}
}})().catch(e=>{console.error(e);process.exitCode=1;});
