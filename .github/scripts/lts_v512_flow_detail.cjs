'use strict';
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const {setup} = require('./lts_v382_browser.cjs');
const fixture = require('./lts_v379_fixtures.cjs');
const due = '2026-10-30', today = '2026-10-31';

async function verify(browser, width) {
  const {page, ctx, errors} = await setup(browser, width, 852, today+'T13:00:00Z');
  try {
    await ctx.route('**/rpc/lts_browser_flow_v242', route => {
      const data = fixture.response('lts_browser_flow_v242',route.request().postDataJSON());
      const bank = {balance:125, opening_balance:150, net:-25};
      const day = {date:due, historical:true, Bradesco:bank, Consolidado:bank,
        summary:{events:1,entries:0,exits:25,net:-25},fix86_columns:{
          saldo_anterior:150,saldo_anterior_operacional:150,entradas:0,saidas:25,saldo_final:125,saldo_final_operacional:125}};
      const pending = {original_date:due,event_date:due,source:'loan_installment',account:'Bradesco',
        signed_amount:-25,description:'Parcela de teste com descrição longa para a largura da coluna de data',
        source_ref:'test-overdue',unposted_current_projection:true,payment_label:'Previsto, aguardando débito'};
      data.flow.historical = {...data.flow.historical,days:[day],events:[]};
      data.flow.current_future = {...data.flow.current_future,days:[{...day,date:today,historical:false,is_today:true}],events:[]};
      data.flow.observed_bank_movements = {pending_projections:[pending,{...pending,source_ref:'already-paid',description:'Pagamento já conciliado',bank_confirmed:true},{...pending,source_ref:'suppressed',description:'Previsão retirada',is_suppressed:true}]};
      return route.fulfill({json:data});
    });
    await page.goto('http://127.0.0.1:8788/releases/v512/app.html');
    const ui = page.frameLocator('#shell');
    await ui.locator('#nav [data-v="Fluxo Diário"]:visible,#dx1MobileNav [data-mobile-route="Fluxo Diário"]:visible').first().click();
    const frame = page.frames().find(f=>f.url().includes('/v512/index.html'));
    await frame.waitForFunction(()=>V==='Fluxo Diário'&&!!FLOWQ&&!FLOWLOADING);
    await frame.evaluate(([a,b])=>loadFlowRange(a,b),[due,today]);
    await frame.waitForFunction(()=>!FLOWLOADING);
    const row = ui.locator('#d-'+due);
    const details = ui.locator('#d-'+due+' + .fx89-details');
    for(const bank of ['Consolidado','Bradesco']){
      if(bank!=='Consolidado') await ui.getByRole('button',{name:bank,exact:true}).click();
      await row.locator('.exp[aria-label*="pagamentos a confirmar"]').waitFor();
      const values = () => row.locator(':scope > .fx87-cell:not(.fx87-date)').allTextContents();
      const original = await values();
      const initialHeight = (await row.boundingBox()).height;
      assert.doesNotMatch(await row.innerText(),/Parcela de teste|aguardando débito|[Pp]agamento.*a confirmar/);
      assert.equal(await details.count(),0);
      await row.locator('.exp').click();
      const panel=details.locator('.v365-obligations');
      await panel.getByText(/Parcela de teste/).waitFor();
      assert.equal(await panel.locator('.v365-pair').count(),1);
      assert.match(await panel.innerText(),/25,00/);
      assert.match(await panel.innerText(),/30\/10\/2026/);
      assert.doesNotMatch(await panel.innerText(),/Abrir fatura|já conciliado|Previsão retirada/);
      assert.deepEqual(await values(),original);
      await row.locator('.exp').click();
      await details.waitFor({state:'detached'});
      assert.deepEqual(await values(),original);
      assert.doesNotMatch(await row.innerText(),/Parcela de teste|aguardando débito|[Pp]agamento.*a confirmar/);
      assert.ok(Math.abs((await row.boundingBox()).height-initialHeight)<2);
      assert.equal(await frame.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
    }
    assert.deepEqual(errors,[]);
  } finally { await ctx.close(); }
}
(async()=>{
  for (const engine of [chromium,webkit]) {
    const browser = await engine.launch();
    try { for (const width of [393,1024,1366]) await verify(browser,width); }
    finally { await browser.close(); }
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
