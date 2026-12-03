'use strict';
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');
const { setup } = require('./lts_v382_browser.cjs');
const fixture = require('./lts_v379_fixtures.cjs');

async function verify(browser, state) {
  const due = '2026-10-30', next = '2026-10-31';
  const now = state === 'due' ? due : next;
  const { page, ctx, errors } = await setup(browser, 393, 852, now+'T13:00:00Z');
  const cash = fixture.response('lts_browser_cash_today_v242', {});
  cash.as_of = now;
  cash.day.date = now;
  cash.bank_positions = [
    ['237', 'Bradesco', 450], ['341', 'Itaú', 400], ['336', 'C6', 150]
  ].map(([institution_code,institution,balance]) => ({institution_code,institution,balance,as_of:'2026-10-30T01:35:00Z'}));
  const pending = {event_date:due,original_date:due,source:'card_invoice',source_ref:'test-bill|2026-10',
    account:'Bradesco',description:'Fatura de teste',signed_amount:-125,unposted_current_projection:true,payment_label:'Previsto, aguardando débito'};
  try {
    await ctx.route('**/rpc/lts_browser_product_v1', async route => {
      await new Promise(resolve => setTimeout(resolve,1100));
      await route.fulfill({json:{ok:true,mvp:fixture.product()}});
    });
    await ctx.route('**/rpc/lts_browser_cash_today_v242', route => route.fulfill({json:cash}));
    await ctx.route('**/rpc/lts_browser_flow_v242', route => {
      const args=route.request().postDataJSON(), payload=fixture.response('lts_browser_flow_v242',args);
      const flow=payload.flow, day={...cash.day,date:now,is_today:true,historical:false};
      flow.current_future.days=[day];
      flow.historical.days=state==='due'?[]:[{...day,date:due,is_today:false,historical:true}];
      flow.historical.events=[];
      flow.current_future.events=state==='due'?[pending]:state==='posted'?[{...pending,event_date:next,source:'open_finance',
        source_ref:'posted-test',description:'Débito de teste',bank_confirmed:true,unposted_current_projection:false,payment_label:null}]:[];
      flow.observed_bank_movements={pending_projections:state==='overdue'?[pending]:[]};
      return route.fulfill({json:payload});
    });
    await page.goto('http://127.0.0.1:8788/releases/v505/app.html',{waitUntil:'commit'});
    const ui=page.frameLocator('#shell'), dateLabel='Saldo de 29/10 às 22h35';
    await ui.locator('.opening-position').getByText(dateLabel,{exact:true}).first().waitFor();
    await ui.locator('.v337-bank').filter({hasText:'Bradesco'}).getByText(dateLabel,{exact:true}).waitFor();
    await ui.locator('[data-mobile-route="Fluxo Diário"]:visible').click();
    const frame=page.frames().find(f=>f.url().includes('/v505/index.html'));
    await frame.evaluate(async() => { await loadFlowRange('2026-10-30','2026-10-31'); });
    await ui.getByText('Fluxo do período pronto para análise',{exact:true}).waitFor();
    if(state==='overdue'){
      await ui.locator('#d-'+due).getByText(/Em atraso, aguardando débito/).waitFor();
    } else {
      await ui.locator('#d-'+now+' .exp').click();
      await ui.getByText(state==='due'?/Previsto, aguardando débito/:/Débito de teste/).first().waitFor();
      if(state==='posted')assert.equal(await ui.getByText(/aguardando débito/i).count(),0);
    }
    assert.deepEqual(errors,[]);
  } finally { await ctx.close(); }
}
(async()=>{
  for(const engine of [webkit, chromium]){
    const browser=await engine.launch();
    try { for(const s of ['due','overdue','posted']) await verify(browser,s); }
    finally { await browser.close(); }
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
