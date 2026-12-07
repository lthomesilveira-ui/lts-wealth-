'use strict';
const assert = require('node:assert/strict');
const {chromium,webkit} = require('playwright');
const {setup} = require('./lts_v382_browser.cjs');
const fixture = require('./lts_v463_fixture.cjs');
const awards = require('./lts_v411_rsu_fixtures.cjs');
const {estimate} = require('../../releases/v512/lts-v463-debt-model.js');

const data = fixture.wealth(), asOf = '2026-12-07';
const asset = data.wealth.assets.volvo_xc40;
const loan = data.financing.summary.commitments.find(c=>c.id==='volvo');
const lastConfirmed = estimate(asset,loan,'2026-12-04');
assert.ok(lastConfirmed);
assert.equal(estimate(asset,loan,'2026-12-05').balance,lastConfirmed.balance);
loan.schedule_rows[0].status='payment_unconfirmed';
loan.unconfirmed_past_events=1;
loan.remaining_events--;
const pending = estimate(asset,loan,asOf);
assert.equal(pending.balance,lastConfirmed.balance);
assert.equal(pending.asOf,lastConfirmed.asOf);
assert.equal(pending.overdueCount,1);
assert.equal(pending.remainingCount,57);
assert.equal(pending.nextDue,'2027-01-05');
for (const change of [
  l=>{l.schedule_rows.shift();},l=>{l.schedule_rows[0].status='paid';},
  l=>{l.schedule_rows[0].amount+=10;},l=>{l.unconfirmed_past_events=0;},
  l=>{l.realized_rows[1].source_ref=l.realized_rows[0].source_ref;}
]) {
  const incomplete = structuredClone(loan);change(incomplete);
  assert.equal(estimate(asset,incomplete,asOf),null);
}
const settled = structuredClone(loan);
const fourth = settled.schedule_rows.shift();
settled.realized_rows.push({...fourth,paid_date:asOf,status:'paid',source_ref:'confirmed-fourth',
  payment_basis:'validated_existing_bank_identity',scheduled_amount:fourth.amount,paid_amount:fourth.amount});
settled.unconfirmed_past_events=0;settled.confirmed_paid_installments++;
assert.ok(estimate(asset,settled,asOf).balance<lastConfirmed.balance);
const fmt=n=>Number(n).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
async function verify(browser,width) {
  const {ctx,page,errors}=await setup(browser,width,850,asOf+'T15:00:00Z');
  try {
    const j=structuredClone(data);
    j.as_of=asOf;j.financing.summary.as_of=asOf;
    j.wealth.assets.cipo_396={market_central:25000};
    j.wealth.liquidity={bank_cash:170,d0:100};
    j.rsu_summary={available_total_brl:10};
    j.pensions={positions:[],total_gross_brl:500};
    j.fgts_position={status:'dated_documentary_position',balance_brl:20,balance_as_of:asOf};
    const gross=45800, debt=1500+pending.balance, net=gross-debt;
    j.wealth_v167.assets_central_including_pensions=gross;
    const policy=awards.policy();
    await ctx.route('**/rpc/lts_browser_wealth_detail_v242',r=>r.fulfill({json:j}));
    await ctx.route('**/rpc/lts_browser_rsu_policy_v411',r=>r.fulfill({json:policy}));
    await page.goto('http://127.0.0.1:8788/releases/v512/app.html');
    const ui=page.frameLocator('#shell');
    await ui.locator('#nav [data-v="Patrimônio"]:visible,#dx1MobileNav [data-mobile-route="Patrimônio"]:visible').first().click();
    const report=ui.locator('.v168-wealth');
    const value=id=>report.locator('[data-wealth-detail="'+id+'"]');
    await value('net').filter({hasText:fmt(net)}).waitFor();
    await value('potential').filter({hasText:fmt(net+policy.summary.schedule_net_brl)}).waitFor();
    assert.ok((await value('debts').innerText()).includes(fmt(debt)));
    assert.ok((await value('assets').innerText()).includes(fmt(gross)));
    await value('debt-volvo').filter({hasText:'baixa pendente'}).click();
    const dialog=ui.locator('dialog[open]');
    assert.match(await dialog.innerText(),/05\/12\/2026/);
    assert.match(await dialog.innerText(),/3 parcelas pagas confirmadas/);
    assert.match(await dialog.innerText(),/56 parcelas previstas a vencer/);
    await dialog.getByRole('button',{name:'Fechar'}).click();
    await value('net').click();
    assert.match(await dialog.innerText(),/O saldo do XC40 é estimado/);
    assert.deepEqual(errors,[]);
  } finally {await ctx.close();}
}
if(require.main===module)(async()=>{
 for(const engine of [chromium,webkit]){
   const browser=await engine.launch();
   try {for(const w of [393,1366])await verify(browser,w);} finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
