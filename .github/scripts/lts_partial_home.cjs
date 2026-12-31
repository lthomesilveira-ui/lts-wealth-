'use strict';
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const {setup} = require('./lts_v382_browser.cjs');
const {product} = require('./lts_v379_fixtures.cjs');
const release = process.env.LTS_TEST_RELEASE || require('../../mobile/current.json').release;
const base = process.env.LTS_BROWSER_BASE || 'http://127.0.0.1:8788';
const day = '2026-10-30';
const banks = [['341','Itaú',100],['237','Bradesco',25],['336','C6',5]].map(
 ([institution_code,institution,balance])=>({institution_code,institution,balance,as_of:day+'T10:00:00-03:00'}));
async function test(browser,width){
 const {page,ctx,errors}=await setup(browser,width,844);
 let complete=false, healthyCash=false;
 if(Number(release.slice(1))>=526)await require('./lts_decisions.cjs').pendingExamples(ctx);
 await ctx.route(/\/rpc\/lts_browser_(?:product_v1|open_v556)$/,r=>r.fulfill({json:{
  ok:true,mvp:product(),complete,source_complete:complete,source_revision:complete?'complete':'partial',source_epoch:complete?2:1
 }}));
 await ctx.route('**/rpc/lts_browser_flow_v242',r=>r.fulfill({status:503,json:{message:'unavailable'}}));
 await ctx.route('**/rpc/lts_browser_cash_today_v242',r=>r.fulfill({json:{
  status:'complete',as_of:day,version:'cash-today-v179-current-canonical',cash:130,d0:0,brokerage_available:0,
  available_total:130,bank_positions:healthyCash?banks:banks.slice(1)
 }}));
 try{
  await page.goto(base+'/releases/'+release+'/app.html',{waitUntil:'domcontentloaded'});
  const ui=page.frameLocator('#shell'),home=ui.locator('#ltsPartialHome');
  await home.getByRole('heading',{name:'Contas correntes'}).waitFor();
  await home.getByText('Aguardando a posição dos bancos.').waitFor();
  assert.equal(await home.locator('dd').count(),0);
  const frame=await (await page.locator('#shell').elementHandle()).contentFrame();
  await frame.waitForFunction(()=>window.__LTS_V178_REVIEW?.installed);
  await frame.waitForFunction(()=>window.__LTS_V178_STATE?.cash?.status==='ready');
  healthyCash=true;await home.getByRole('button',{name:'Atualizar saldos'}).click();
  await home.getByRole('term').filter({hasText:/^Bradesco$/}).waitFor();
  assert.equal(await home.locator('dd').count(),3);
  assert.match(await home.locator('.cash-total').innerText(),/130,00/);
  assert.match(await home.locator('dd').first().innerText(),/30\/10.*10h00/);
  assert.doesNotMatch(await home.innerText(),/source_ref|SQLSTATE|back.?end|RPC|epoch|Consulte o caixa observado/i);
  if(process.env.LTS_SCREENSHOTS)await page.screenshot({path:process.env.LTS_SCREENSHOTS+'/'+browser.browserType().name()+'-'+width+'.png'});
  assert.equal(await ui.locator('#v269-incomplete-panel').isVisible(),false);
  assert.equal(await ui.locator('#app').isVisible(),false);
  assert(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await home.getByRole('button',{name:'Ver faturas'}).click();
  await frame.waitForFunction(()=>V==='Despesas');
  assert.equal(await home.isVisible(),false);
  const dash=frame.locator('#nav [data-v="Dashboard"]:visible,#dx1MobileNav [data-mobile-route="Dashboard"]:visible');
  await dash.first().click();await home.getByRole('term').filter({hasText:/^Bradesco$/}).waitFor();
  const actions=frame.locator('#nav [data-v="Atualizações"]:visible,#dx1MobileNav [data-mobile-route="Atualizações"]:visible');
  await actions.first().click();
  if(Number(release.slice(1))>=526){
   await ui.locator('.v526-box[data-section=decisions][open]').waitFor();
   await ui.locator('[data-v526-count]').waitFor();
   for(const text of ['Receita independente','Compra independente','Despesa independente']){
    await ui.locator('.v526-box[data-section=decisions]').getByText(text,{exact:true}).waitFor();
   }
   assert.equal(await ui.locator('[data-income-retry],[data-v312-retry],[data-v181-review-retry]').count(),0);
  }else for(const selector of ['#v181ReviewQueue','#v312CardReview','#v296IncomeQueue']){
   await ui.locator(selector).waitFor({state:'visible'});
  }
  assert.equal(await ui.locator('#v269-incomplete-panel').isVisible(),false);
  assert.equal(await home.isVisible(),false);
  await dash.first().click();await home.getByRole('term').filter({hasText:/^Bradesco$/}).waitFor();
  complete=true;
  await frame.evaluate(async()=>{await S.rpc('lts_browser_product_v1');});
  await home.waitFor({state:'hidden'});await ui.locator('#app').waitFor({state:'visible'});
  assert.equal(await home.locator('dd').count(),0);
  assert.deepEqual(errors,[]);
 }finally{await ctx.close();}
}
(async()=>{
 for(const engine of process.env.LTS_TEST_CHROMIUM?[chromium]:[chromium,webkit]){
  const browser=await engine.launch(process.env.LTS_TEST_CHROMIUM?{executablePath:process.env.LTS_TEST_CHROMIUM}:{});
  try{for(const width of [393,1366]){await test(browser,width);console.log(engine.name(),width,'passed');}}
  finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
