'use strict';
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');
const { setup } = require('./lts_v382_browser.cjs');
const fixture = require('./lts_v379_fixtures.cjs');
const model = require('../../releases/v507/lts-v268-read-tools.js');
const date = '2026-10-30';
const bankRow = (opening, gap, outgoing) => ({
  balance_basis:'observed_bank_position_and_recent_movements',opening_balance:opening,
  observed_balance:opening+gap, balance:opening+gap-outgoing,operational_balance:opening+gap-outgoing,
  net:null,known_movements_net:-outgoing,unposted_projection_net:-outgoing,movements_complete:false,
  cash_position_guard:{version:'observed-position-not-reconciled-ledger-v1',position_delta:gap,unexplained_balance_difference:gap}
});
const day = {date,is_today:true,historical:false,movements_complete:false,Bradesco:bankRow(600,1,125),'Itaú':bankRow(450,2,40),
  C6:{balance:100,net:0,opening_balance:100},Consolidado:{bank_balance:988,known_movements_net:-165},
  summary:{events:2},fix86_columns:{saldo_anterior:1150,saldo_anterior_operacional:1150,saldo_final:988,saldo_final_operacional:988,saidas:null,entradas:null},
  cash_position_guard:{version:'observed-position-not-reconciled-ledger-v1',as_of:date,position_delta:3,
    previous_columns:{entradas:0,saidas:165},known_day_summary:{events:2}}};
const events=[['Bradesco',-125,'card_invoice','Fatura de teste'],['Itaú',-40,'planning_projection_v412','Mensalidade de teste']].map(([account,signed_amount,source,description])=>({
 event_date:date,account,signed_amount,source,source_ref:source+'-sample',description,unposted_current_projection:true,payment_label:'Previsto, aguardando débito'
}));
const expected=[['Consolidado',165,988],['Bradesco',125,476],['Itaú',40,412]];
const fmt=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n).replace(/\s/g,' ');

async function verify(browser,width){
 const {page,ctx,errors}=await setup(browser,width,850,date+'T15:00:00Z');
 try{
  await ctx.route('**/rpc/lts_browser_flow_v242',route=>{
   const data=fixture.response('lts_browser_flow_v242',route.request().postDataJSON());
   data.flow.current_future.days=[day];data.flow.current_future.events=events;
   data.flow.historical.days=[];data.flow.historical.events=[];
   return route.fulfill({json:data});
  });
  await page.goto((process.env.LTS_BROWSER_BASE||'http://127.0.0.1:8788')+'/releases/v507/app.html');
  const ui=page.frameLocator('#shell');
  await ui.locator('#nav [data-v="Fluxo Diário"]:visible,#dx1MobileNav [data-mobile-route="Fluxo Diário"]:visible').first().click();
  const frame=page.frames().find(f=>f.url().includes('/v507/index.html'));
  await frame.evaluate(day=>loadFlowRange(day,day),date);
  for(const [bank,outgoing,closing] of expected){
   await ui.getByRole('button',{name:bank,exact:true}).filter({visible:true}).first().click();
   const row=ui.locator('#d-'+date),cell=index=>row.locator(':scope > *').nth(index);
   await cell(3).filter({hasText:'Identificadas'}).waitFor();
   assert.ok((await cell(3).innerText()).replace(/\s/g,' ').includes(fmt(outgoing)),bank+' exits');
   assert.ok((await cell(4).innerText()).replace(/\s/g,' ').includes(fmt(closing)),bank+' closing');
   if(!(await row.locator('.exp').innerText()).includes('−')&&!await ui.locator('#d-'+date+' + .fx89-details .fx89-detail-row').count())await row.locator('.exp').click();
   const details=ui.locator('#d-'+date+' + .fx89-details .fx89-detail-row');
   assert.equal(await details.count(),bank==='Consolidado'?2:1);
   assert.equal(await frame.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  }
  assert.deepEqual(errors,[]);
 } finally { await ctx.close(); }
}
(async()=>{
 assert.equal(model.identifiedCash(day,'Bradesco',[]),null);
 assert.equal(model.identifiedCash(day,'Bradesco',[{...events[0],signed_amount:null}]),null);
 assert.equal(model.identifiedCash({...day,cash_position_guard:null},'Consolidado',events),null);
 const mixed={...day,Bradesco:{...day.Bradesco,known_movements_net:-95}};
 assert.deepEqual(model.identifiedCash(mixed,'Bradesco',[...events,{...events[0],signed_amount:30,internal_transfer:true}]),{entries:30,exits:125});
 const exported=model.consolidatedTsv({from:date,to:date,days:[day],events});
 assert.ok(exported.ok);assert.match(exported.text,/0,00\t165,00\t988,00/);
 assert.equal(model.consolidatedTsv({from:date,to:date,days:[{...day,fix86_columns:{...day.fix86_columns,saldo_final_operacional:1000}}],events}).ok,false);
 for(const engine of (process.env.LTS_TEST_CHROMIUM?[chromium]:[chromium,webkit])){
  const browser=await engine.launch(engine===chromium&&process.env.LTS_TEST_CHROMIUM?{executablePath:process.env.LTS_TEST_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']}:{});try{for(const width of [393,1366])await verify(browser,width);}finally{await browser.close();}
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
