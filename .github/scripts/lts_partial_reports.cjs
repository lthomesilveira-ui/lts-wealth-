'use strict';
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const {setup} = require('./lts_v382_browser.cjs');
const fixture = require('./lts_v379_fixtures.cjs');
const {empty} = require('./lts_v393_fixtures.cjs');
const base = process.env.LTS_BROWSER_BASE || 'http://127.0.0.1:8788';
const day = '2026-10-30';
const grouped=Number(require('../../mobile/current.json').release.slice(1))>=526;

async function check(browser, width, complete) {
  const {page, ctx, errors} = await setup(browser, width, 850);
  const state = {source_complete:complete, source_revision:'synthetic-'+complete, source_epoch:1};
  const banks = [['341','Itaú',10],['237','Bradesco',20],['336','C6',30]].map(
    ([institution_code,institution,balance])=>({institution_code,institution,balance,as_of:'2026-10-29T10:00:00-03:00'}));
  let failedIncome = false;
  if(grouped)await require('./lts_decisions.cjs').pendingExamples(ctx);
  const responses = new Set();
  for (const name of ['product_v1','flow_v242','expenses_v229','wealth_detail_v242','month_overview_v393','income_review_queue_v296','cash_today_v242']) {
    const rpc = 'lts_browser_'+name;
    await ctx.route('**/rpc/'+rpc, async route=>{
      const request = route.request(), args = request.postDataJSON() || {};
      let body;
      if (name === 'product_v1') body={ok:true,mvp:fixture.product(),complete};
      else if (name === 'cash_today_v242') body={status:'complete',as_of:day,version:'cash-today-v179-current-canonical',cash:60,d0:0,brokerage_available:0,available_total:60,bank_positions:banks};
      else if (name === 'flow_v242') {
        body=fixture.response(rpc,args);
        body.complete=complete;
        if (body.flow.current_future) body.flow.current_future.complete=complete;
      } else {
        if (request.headers()['x-client-info'] !== 'lts-wealth-v516-partial-reports') {
          return route.fulfill({status:400,json:{message:'Unsupported presentation'}});
        }
        if (name==='income_review_queue_v296') {
          if (failedIncome) return route.fulfill({status:400,json:{message:'Unavailable'}});
          body={ok:true,rows:[],row_count:0,matched_count:0,offset:0};
        } else if (name==='month_overview_v393') body={...empty(args,day),cash_complete:complete,complete};
        else body=fixture.response(rpc,args);
      }
      responses.add(name);
      await route.fulfill({json:{...body,...state}});
    });
  }
  try {
    await page.goto(base+'/mobile/?source=home-screen',{waitUntil:'domcontentloaded'});
    const ui=page.frameLocator('#wealth').frameLocator('#shell');
    const nav = name=>ui.locator('#nav [data-v="'+name+'"]:visible,#dx1MobileNav [data-mobile-route="'+name+'"]:visible').first();
    const overview=ui.locator('#v337Overview');
    await overview.locator('.v337-bank.total').waitFor();
    assert.match(await overview.locator('.v337-bank.total').innerText(),/60,00/);
    await overview.locator('.v393-stages').waitFor();
    if (!complete) await overview.getByText('Total parcial · há cobranças com vencimento a confirmar.').waitFor();
    await nav('Despesas').click();
    await ui.locator('.v168-expenses .v168-tabs').waitFor();
    if (!complete) await ui.locator('.v516-report-note').getByText(/Despesas parciais/).or(ui.getByText(/^Despesas parciais/)).first().waitFor();
    await nav('Patrimônio').click();
    await ui.locator('.v168-wealth').waitFor();
    if (!complete) await ui.getByText(/^Patrimônio parcial ·/).waitFor();
    await nav('Fluxo Diário').click();
    await ui.locator('[data-a="Consolidado"]:visible').first().waitFor();
    await nav('Atualizações').click();
    const income=ui.locator('#v296IncomeQueue');
    const frame=page.frames().find(f=>f.url().includes('/releases/')&&f.url().includes('/index.html'));
    if(grouped){
      await ui.locator('.v526-box[data-section=decisions][open]').waitFor();
      await ui.getByText('Despesa independente',{exact:true}).waitFor();
      await ui.getByText('Compra independente',{exact:true}).waitFor();
      await frame.waitForFunction(()=>window.__LTS_V296_CLASSIFICATIONS?.state?.data?.row_count===0);
      assert(responses.has('income_review_queue_v296'));
      assert.equal(await ui.locator('[data-income-retry]').count(),0);
    }else{
      await income.getByText('Nenhuma receita sem classificação.').waitFor();
      await ui.locator('#v181ReviewQueue').waitFor();
    }
    failedIncome=true;
    await frame.evaluate(()=>{window.__LTS_V227_TRANSPORT.invalidate(false);window.dispatchEvent(new Event('lts:income-classified'));});
    if(grouped){
      await ui.locator('[data-income-retry]').waitFor();
      await ui.locator('[data-v526-partial="true"]').first().waitFor();
      assert.equal(await ui.getByText((Number(require('../../mobile/current.json').release.slice(1))>=559?'Sem classificações ou pagamentos a confirmar':'Nada para você resolver')).isVisible(),false);
      assert(await ui.getByText('Despesa independente',{exact:true}).isVisible());
      assert(await ui.getByText('Compra independente',{exact:true}).isVisible());
    }else await income.getByText('A lista ainda não está disponível.').waitFor();
    assert.equal(await income.getByText('Nenhuma receita sem classificação.').count(),0);
    assert.deepEqual(errors,[]);
    assert(responses.has('flow_v242')&&responses.has('expenses_v229')&&responses.has('wealth_detail_v242'));
    console.log(browser.browserType().name(),width,complete?'closed':'pending','passed');
  } finally { await ctx.close(); }
}
async function checkOpeningFailure(browser, cashFirst) {
  const {page,ctx,errors}=await setup(browser,393,850);
  let release;
  const waitForOther=new Promise(resolve=>{release=resolve;});
  const cash={status:'complete',as_of:day,cash:60,bank_positions:[
    {institution:'Banco de teste',balance:60,as_of:'2026-10-29T10:00:00-03:00'}]};
  await ctx.route(/\/rpc\/lts_browser_(?:product_v1|open_v556)$/,async route=>{
    if(cashFirst)await waitForOther;
    await route.fulfill({status:500,json:{message:'Temporary failure'}});
  });
  await ctx.route('**/rpc/lts_browser_cash_today_v242',async route=>{
    if(!cashFirst)await waitForOther;
    await route.fulfill({json:cash});
  });
  try{
    await page.goto(base+'/mobile/?source=home-screen',{waitUntil:'domcontentloaded'});
    const ui=page.frameLocator('#wealth').frameLocator('#shell');
    if(cashFirst)await ui.getByText('Banco de teste').waitFor();
    else await ui.locator('body[data-lts-boot-state="data-error"]').waitFor();
    release();
    const card=ui.locator('body[data-lts-boot-state="data-error"] .opening-position');
    await card.getByRole('button',{name:'Tentar novamente'}).waitFor();
    assert.match(await card.innerText(),/60,00/);
    assert.match(await card.innerText(),/Saldo de 29\/10/);
    assert.deepEqual(errors,[]);
    console.log('Verified bank positions survive product failure',cashFirst?'cash first':'product first');
  }finally{release();await ctx.close();}
}
(async()=>{
  for(const engine of process.env.LTS_TEST_CHROMIUM?[chromium]:[chromium,webkit]){
    const browser=await engine.launch(process.env.LTS_TEST_CHROMIUM?{executablePath:process.env.LTS_TEST_CHROMIUM}:{});
    try {
      for(const w of [393,1366])for(const complete of [false,true])await check(browser,w,complete);
      for(const cashFirst of [true,false])await checkOpeningFailure(browser,cashFirst);
    }
    finally {await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
