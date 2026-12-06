'use strict';
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const {setup} = require('./lts_v382_browser.cjs');
const fixture = require('./lts_v379_fixtures.cjs');
const date = '2026-10-30';
const release = process.env.LTS_FLOW_RELEASE || 'v510';

async function verify(browser, width) {
  const {page, ctx, errors} = await setup(browser, width, 850);
  try {
    await ctx.route('**/rpc/lts_browser_flow_v242', route => {
      const data = fixture.response('lts_browser_flow_v242', route.request().postDataJSON());
      const events = [
        [2, 'bank_position_change', true, 'Variação da aplicação A'],
        [-1, 'bank_position_change', true, 'Variação da aplicação B'],
        [8, 'bank_transaction', false, 'Crédito de teste'],
        [-5, 'bank_transaction', false, 'Compra de teste'],
      ].map(([signed_amount, source, non_cash_marker, description], i) => ({
        event_date:date, account:'Bradesco', source_ref:'test-'+i, signed_amount, source,
        non_cash_marker, description, category:non_cash_marker?'Variação de posição':''
      }));
      const bank = {balance:104, opening_balance:100, net:4};
      const day = {date, is_today:true, historical:false, Bradesco:bank, Consolidado:bank,
        summary:{events:4, entries:10, exits:6, net:4}, fix86_columns:{
          saldo_anterior:100, saldo_anterior_operacional:100, entradas:10, saidas:6,
          saldo_final:104, saldo_final_operacional:104
        }};
      data.flow.current_future = {...data.flow.current_future, days:[day], events};
      data.flow.historical = {...data.flow.historical, days:[], events:[]};
      return route.fulfill({json:data});
    });
    await page.goto((process.env.LTS_BROWSER_BASE || 'http://127.0.0.1:8788')+'/releases/'+release+'/app.html');
    const ui = page.frameLocator('#shell');
    await ui.locator('#nav [data-v="Fluxo Diário"]:visible,#dx1MobileNav [data-mobile-route="Fluxo Diário"]:visible').first().click();
    const frame = page.frames().find(f=>f.url().includes('/'+release+'/index.html'));
    await frame.evaluate(day=>loadFlowRange(day,day), date);
    const row = ui.locator('#d-'+date);
    await row.waitFor();
    const details = ui.locator('#d-'+date+' + .fx89-details .fx89-detail-row');
    assert.equal(await details.count(), 0);
    const closing = row.locator(':scope > *').nth(4);
    assert.match(await closing.innerText(), /104,00/);
    const collapsedHeight = (await row.boundingBox()).height;
    assert.ok(collapsedHeight>0);
    await row.locator('.exp').click();
    await details.first().waitFor();
    const labels = await details.locator('.fx89-detail-desc > span:first-child').allTextContents();
    assert.deepEqual(labels.sort(), ['Bradesco · Posição bancária','Bradesco · Posição bancária','Bradesco · Receita','Bradesco · Despesa'].sort());
    for (const name of ['Variação da aplicação A','Variação da aplicação B'])
      assert.equal(await details.locator('b').filter({hasText:name}).count(), 1);
    assert.match(await closing.innerText(), /104,00/);
    assert.doesNotMatch(await frame.locator('body').innerText(), /bank_position_change|non_cash_marker/);
    assert.equal(await frame.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2), false);
    await row.locator('.exp').click();
    await details.first().waitFor({state:'detached'});
    assert.ok(Math.abs((await row.boundingBox()).height-collapsedHeight)<2);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
}

(async()=>{
  for (const engine of [chromium,webkit]) {
    const browser = await engine.launch();
    try { for (const width of [393,1366]) await verify(browser,width); }
    finally { await browser.close(); }
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
