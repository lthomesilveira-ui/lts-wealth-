'use strict';
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const {setup} = require('./lts_v382_browser.cjs');
const {empty} = require('./lts_v393_fixtures.cjs');
const {product} = require('./lts_v379_fixtures.cjs');
const base = process.env.LTS_BROWSER_BASE || 'http://127.0.0.1:8788';
const range = {p_from:'2026-10-01', p_to:'2026-10-31'};
const fixture = empty(range, '2026-10-30');

async function check(browser, width, scenario) {
 const {ctx, page, reads, errors} = await setup(browser,width,850);
 let openProduct, openMonth;
 const productGate = new Promise(resolve => {openProduct = resolve;});
 const monthGate = new Promise(resolve => {openMonth = resolve;});
 try {
  await ctx.route('**/rpc/lts_browser_product_v1', async route => {
   await productGate;
   await route.fulfill({json:{ok:true,mvp:product()}});
  });
  await ctx.route('**/rpc/lts_browser_cash_today_v242', route => route.fulfill({json:{
   status:'complete',as_of:'2026-10-30',cash:120,
   bank_positions:[{institution:'Banco A',balance:120,as_of:'2026-10-29'}]
  }}));
  await ctx.route('**/rpc/lts_browser_prepared_month_v509', async route => {
   await monthGate;
   const result = scenario==='invalid' ? {...fixture,cash_complete:false} : fixture;
   await route.fulfill({json:result});
  });
  await page.goto(base+'/releases/v509/app.html',{waitUntil:'domcontentloaded'});
  const ui=page.frameLocator('#shell');
  const preview=ui.locator('#ltsPreparedOpeningMonth');
  await ui.locator('.opening-position').getByText('Saldo de 29/10').waitFor();
  const frame=page.frames().find(f=>f.url().endsWith('/releases/v509/index.html'));
  const response=page.waitForResponse(r=>r.url().endsWith('/rpc/lts_browser_prepared_month_v509'));
  if(scenario==='late')await frame.evaluate(()=>window.dispatchEvent(new Event('lts:data-invalidated')));
  openMonth();await response;
  if(scenario==='hit'||scenario==='invalidated'){
   await preview.getByText('Resultado de caixa projetado em outubro').waitFor();
   assert.match(await preview.innerText(),/0,00/);
   await ui.locator('.opening-position summary').click();
   assert(await preview.isVisible());
   assert.equal(await frame.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
   if(scenario==='invalidated'){
    await frame.evaluate(()=>window.dispatchEvent(new Event('lts:data-invalidated')));
    await preview.waitFor({state:'detached'});
   }
  }
  openProduct();
  await ui.locator('body[data-lts-boot-state="ready"]').waitFor();
  await frame.waitForFunction(()=>window.__LTS_V337_MONTH?.state.status==='ready');
  const currentReads=()=>reads.filter(r=>r.name==='lts_browser_month_overview_v393'&&r.args.p_from===range.p_from).length;
  assert.equal(currentReads(),scenario==='hit'?0:1,'normal reader follows cache validity');
  assert.equal(await preview.isVisible(),false);
  await ui.getByLabel('Mês do resumo').fill('2026-09');
  await frame.waitForFunction(()=>window.__LTS_V337_MONTH?.state.data?.from==='2026-09-01');
  assert(reads.some(r=>r.name==='lts_browser_month_overview_v393'&&r.args.p_from==='2026-09-01'));
  assert.deepEqual(errors,[]);
 } finally {openMonth();openProduct();await ctx.close();}
}
(async()=>{
 const engines=process.env.LTS_TEST_CHROMIUM?[chromium]:[chromium,webkit];
 for(const engine of engines){
  const b=await engine.launch(engine===chromium&&process.env.LTS_TEST_CHROMIUM?{executablePath:process.env.LTS_TEST_CHROMIUM}:{});
  try{for(const [width,scenario] of [[393,'hit'],[1366,'hit'],[393,'invalid'],[1366,'invalidated'],[393,'late']]){
   await check(b,width,scenario);console.log(engine.name(),width,scenario,'passed');
  }}finally{await b.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
