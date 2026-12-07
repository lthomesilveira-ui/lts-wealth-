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
      const pending = {original_date:due,event_date:due,source:'card_invoice',account:'Bradesco',
        signed_amount:-25,description:'Parcela de teste com descrição longa para a largura da coluna de data',
        source_ref:'test-overdue',unposted_current_projection:true,payment_label:'Previsto, aguardando débito'};
      data.flow.historical = {...data.flow.historical,days:[day],events:[]};
      data.flow.current_future = {...data.flow.current_future,days:[{...day,date:today,historical:false,is_today:true}],events:[]};
      data.flow.observed_bank_movements = {pending_projections:[pending]};
      return route.fulfill({json:data});
    });
    await page.goto('http://127.0.0.1:8788/releases/v511/app.html');
    const ui = page.frameLocator('#shell');
    await ui.locator('#nav [data-v="Fluxo Diário"]:visible,#dx1MobileNav [data-mobile-route="Fluxo Diário"]:visible').first().click();
    const frame = page.frames().find(f=>f.url().includes('/v511/index.html'));
    await frame.evaluate(([a,b])=>loadFlowRange(a,b),[due,today]);
    const row = ui.locator('#d-'+due);
    const note = row.getByText(/Em atraso, aguardando débito/);
    const details = ui.locator('#d-'+due+' + .fx89-details');
    await note.waitFor();
    const values = () => row.locator(':scope > .fx87-cell:not(.fx87-date)').allTextContents();
    const original = await values();
    assert.match(original[3], /125,00/);
    const initialHeight = (await row.boundingBox()).height;
    for (const expanded of [false,true,false]) {
      if (expanded || await details.isVisible()) await row.locator('.exp').click();
      if (expanded) await details.waitFor(); else await details.waitFor({state:'hidden'});
      const geometry = await row.evaluate(el=>{
        const note = el.querySelector('.flow-overdue-notes small');
        const range = document.createRange();
        range.selectNodeContents(note);
        const text = range.getBoundingClientRect();
        const cells = [...el.querySelectorAll(':scope > .fx87-cell')].map(c=>c.getBoundingClientRect()).filter(r=>r.height);
        return {textTop:text.top,textWidth:text.width,textRight:text.right,
          lastBottom:Math.max(...cells.map(r=>r.bottom)), rowRight:el.getBoundingClientRect().right,
          overflow:document.documentElement.scrollWidth-innerWidth};
      });
      assert.ok(geometry.textWidth>0 && geometry.textTop>=geometry.lastBottom-1,JSON.stringify(geometry));
      assert.ok(geometry.textRight<=geometry.rowRight+1 && geometry.overflow<3,JSON.stringify(geometry));
      assert.deepEqual(await values(),original);
    }
    assert.ok(Math.abs((await row.boundingBox()).height-initialHeight)<2);
    assert.doesNotMatch(await row.innerText(),/pending_projections|signed_amount|source_ref/);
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
