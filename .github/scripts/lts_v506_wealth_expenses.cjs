'use strict';
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const fixture = require('./lts_v379_fixtures.cjs');
const {setup} = require('./lts_v382_browser.cjs');
const rsu = require('./lts_v411_rsu_fixtures.cjs');
const expenses = require('../../releases/v506/lts-expense-presentation-model.js');
const cell = (category,group,person,net) => ({category,group_name:group,person,macrogroup:'Saúde',
  property:'__missing__',center_cost:'__missing__',payment:'account',gross:net,compensations:0,net,rows:1});
const report = {version:'expense-presentation-v353',cells:[cell('Saúde','Benjamin','Benjamin',22.05),
  cell('Saúde','Atendimento e medicamentos','__missing__',11.15),cell('Farmácia','Atendimento e medicamentos','__missing__',9.90)],
  summary:{gross:43.10,compensations:0,net:43.10,rows:3}};
const tree = expenses.build(report);
const health = tree.nodes.find(row=>row.name==='Saúde');
assert.equal(health.net,43.10);
const child = health.children.find(row=>row.name==='Benjamin');
assert.equal(child.net,22.05);
assert.equal(child.scope.group,'Benjamin');
assert.equal(health.children.find(row=>row.name==='Atendimento e medicamentos').children.length,2);

async function verify(browser,width,complete) {
  const {ctx,page} = await setup(browser,width,850,'2026-11-04T15:00:00Z');
  try {
    const data=fixture.contracts(structuredClone(fixture.response('lts_browser_wealth_detail_v242')));
    Object.assign(data,{as_of:'2026-11-04',wealth_v167:{assets_central_including_pensions:3300},
      fgts_position:{status:'dated_documentary_position',balance_brl:20,balance_as_of:'2026-10-01'},
      pensions:{positions:[],total_gross_brl:500},rsu_summary:{available_total_brl:10},
      wealth:{assets:{cipo_396:{market_central:2000},volvo_xc40:{market_central:500}},liquidity:{bank_cash:170,d0:100},summary:{known_debt_total:660}},
      asset_valuation_sources:{cipo_396:{date:'2026-06-20',basis:'Avaliação de teste por comparáveis.'}},
      financing:{summary:{as_of:'2026-11-04',commitments:['cipo_396','volvo','coopharma','pai_mae'].map((id,i)=>({id,
        current_documentary_debt_balance:i===1&&!complete?null:[350,200,70,40][i],current_debt_as_of:'2026-10-21'}))}}});
    await ctx.route('**/rpc/lts_browser_wealth_detail_v242',r=>r.fulfill({json:data}));
    await ctx.route('**/rpc/lts_browser_rsu_policy_v411',r=>r.fulfill({json:rsu.policy()}));
    await page.goto((process.env.LTS_BROWSER_BASE||'http://127.0.0.1:8788')+'/releases/v506/app.html');
    const ui=page.frameLocator('#shell');
    await ui.locator('#nav [data-v="Patrimônio"]:visible,#dx1MobileNav [data-mobile-route="Patrimônio"]:visible').first().click();
    await ui.locator('.wealth-summary [data-wealth-detail=net]').filter({hasText:complete?'2.640,00':'A confirmar'}).waitFor();
    await ui.locator('.v365-columns [data-wealth-detail=cipo_396]').click();
    const modal=ui.locator('dialog[open]');assert.match(await modal.innerText(),/20\/06\/2026/);
    assert.match(await modal.innerText(),/Revisão da avaliação indicada/);
    await modal.getByRole('button',{name:'Fechar'}).click();
    await ui.locator('.wealth-summary [data-wealth-detail=potential]').click();
    assert.match(await modal.innerText(),/RSUs futuras líquidas/);
  } finally {await ctx.close();}
}
(async()=>{
 for(const engine of process.env.LTS_TEST_CHROMIUM_ONLY?[chromium]:[chromium,webkit]) {
  const browser=await engine.launch({executablePath:engine===chromium?process.env.LTS_TEST_CHROMIUM:undefined});
  try{await verify(browser,393,true);await verify(browser,1366,false);}
  finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
