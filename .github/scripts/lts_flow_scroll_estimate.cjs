'use strict';
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {setup}=require('./lts_v382_browser.cjs');
const fixture=require('./lts_v379_fixtures.cjs');
const release=require('../../mobile/current.json').release;
const date='2026-10-31', due='2026-10-30';
const isoDay=offset=>new Date(Date.parse(date+'T12:00:00Z')+offset*86400000).toISOString().slice(0,10);

function report(args,posted){
 const data=fixture.response('lts_browser_flow_v242',args);
 const obligation={event_date:due,original_date:due,account:'Bradesco',source:'current_event',source_ref:'test-credit-4',description:'Parcela do contrato de teste',signed_amount:-25};
 const movement={...obligation,event_date:date,estimated_carried:!posted,contractual_due_date:due,bank_confirmed:posted,
  source:posted?'open_finance':obligation.source,unposted_current_projection:!posted,payment_label:posted?'Débito confirmado':'Saída estimada · aguardando débito'};
 const rows=Array.from({length:43},(_,i)=>{
  const first=i===0,exits=first?35:1,opening=first?150:116-i,closing=opening-exits,extra=first&&!posted?25:0;
  const bank={balance:closing,opening_balance:opening,net:-exits,cash_exits:exits,cash_entries:0};
  return {date:isoDay(i),historical:false,is_today:first,estimated_outflow_carried:extra,Consolidado:{bank_balance:closing,net:-exits},Bradesco:{...bank,estimated_outflow_carried:extra},
   'Itaú':{balance:0,opening_balance:0,net:0},C6:{balance:0,opening_balance:0,net:0},
   summary:{events:2,entries:0,exits,net:-exits},fix86_columns:{saldo_anterior:opening,saldo_anterior_operacional:opening,entradas:0,saidas:exits,entradas_operacionais:0,saidas_operacionais:exits,saldo_final:closing,saldo_final_operacional:closing}};
 });
 if(!posted){
  const d=rows[0],version='observed-position-not-reconciled-ledger-v1';
  Object.assign(d,{movements_complete:false,pending_position_coverage:25,
   cash_position_guard:{version,as_of:date,position_delta:-25,previous_columns:{entradas:0,saidas:10},known_day_summary:{events:1}}});
  Object.assign(d.Consolidado,{known_movements_net:-10});
  Object.assign(d.Bradesco,{movements_complete:false,known_movements_net:-10,pending_position_coverage:25,cash_position_guard:{version,position_delta:-25,unexplained_balance_difference:-25}});
  Object.assign(d.fix86_columns,{entradas:null,saidas:null,entradas_operacionais:null,saidas_operacionais:null});
 }
 data.flow.current_future={...data.flow.current_future,days:rows,events:[movement,...rows.map((d,i)=>({event_date:d.date,account:'Bradesco',source:'current_event',source_ref:'other-'+i,description:'Despesa de teste',signed_amount:i===0?-10:-1}))]};
 data.flow.historical={...data.flow.historical,days:[],events:[]};
 data.flow.observed_bank_movements={pending_projections:posted?[]:[obligation]};
 return data;
}
async function run(browser,width){
 const h=await setup(browser,width,768,date+'T13:00:00Z');let posted=false;
 try{
  await h.ctx.route('**/rpc/lts_browser_flow_v242',route=>route.fulfill({json:report(route.request().postDataJSON(),posted)}));
  await h.page.goto('http://127.0.0.1:8788/releases/'+release+'/app.html');
  const ui=h.page.frameLocator('#shell');
  await ui.locator('#nav [data-v="Fluxo Diário"]:visible,#dx1MobileNav [data-mobile-route="Fluxo Diário"]:visible').first().click();
  const frame=h.page.frames().find(f=>f.url().includes('/'+release+'/index.html'));
  await frame.waitForFunction(()=>V==='Fluxo Diário'&&!!FLOWQ&&!FLOWLOADING);
  const row=ui.locator('#d-'+date), scroller=ui.getByRole('region',{name:'Dias do fluxo de caixa'});
  const rail=ui.getByRole('slider',{name:'Rolar dias do fluxo'});
  await rail.waitFor();
  const rect=await rail.boundingBox();
  assert(rect.width>=10&&rect.height>65&&rect.y+rect.height<=769,'vertical rail visible within viewport '+JSON.stringify(rect));
  await rail.focus();await rail.press('End');await frame.waitForFunction(()=>{const s=document.querySelector('#flow-scroll-days');return s.scrollTop>0&&Math.abs(s.scrollHeight-s.clientHeight-s.scrollTop)<3;});
  await rail.press('Home');await frame.waitForFunction(()=>document.querySelector('#flow-scroll-days').scrollTop===0);
  const horizontal=ui.getByRole('slider',{name:'Rolar colunas do fluxo'});
  if(await scroller.evaluate(el=>el.scrollWidth>el.clientWidth+1)){
   await horizontal.waitFor();await horizontal.focus();await horizontal.press('End');
   await frame.waitForFunction(()=>document.querySelector('#flow-scroll-days').scrollLeft>0);
   await horizontal.press('Home');
  }
  for(const bank of ['Consolidado','Bradesco']){
   if(bank!=='Consolidado')await ui.locator('[data-a="Bradesco"]:visible').first().click();
   const cells=row.locator(':scope > .fx87-cell');
   assert.match(await cells.nth(1).innerText(),/150,00/);assert.match(await cells.nth(3).innerText(),/35,00/);
   assert.match(await cells.nth(3).innerText(),/25,00 estimados/);assert.match(await cells.nth(4).innerText(),/115,00/);
   assert.doesNotMatch(await row.innerText(),/Parcela do contrato|Diferença de posição/);
   await row.locator('.exp').click();const detail=ui.locator('#d-'+date+' + .fx89-details');
   assert.equal(await detail.getByText('Parcela do contrato de teste',{exact:true}).count(),1);assert.match(await detail.innerText(),/Estimada · vencimento 30\/10\/2026/);
   await row.locator('.exp').click();assert.equal(await detail.count(),0);
  }
  posted=true;await frame.evaluate(()=>loadFlowRange('2026-10-29','2026-12-28'));await frame.waitForFunction(()=>!FLOWLOADING&&FLOWQ?.from==='2026-10-29');
  assert.doesNotMatch(await row.innerText(),/estimados/);assert.match(await row.locator(':scope > .fx87-cell').nth(3).innerText(),/35,00/);
  assert.deepEqual(h.errors,[]);
 }finally{await h.ctx.close();}
}
(async()=>{for(const engine of [chromium,webkit]){const browser=await engine.launch();try{for(const w of [393,1024,1366])await run(browser,w);}finally{await browser.close();}}})().catch(e=>{console.error(e);process.exitCode=1;});
