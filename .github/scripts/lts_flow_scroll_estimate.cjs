'use strict';
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium,webkit}=require('playwright');
const {setup}=require('./lts_v382_browser.cjs');
const fixture=require('./lts_v379_fixtures.cjs');
const release=process.env.LTS_FLOW_RELEASE||require('../../mobile/current.json').release;
const date='2026-12-15', due='2026-12-14';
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
   cash_position_guard:{version,as_of:date,position_delta:-25.07,previous_columns:{entradas:0,saidas:10},known_day_summary:{events:1}}});
  Object.assign(d.Consolidado,{known_movements_net:-10});
  Object.assign(d.Bradesco,{movements_complete:false,known_movements_net:-10,pending_position_coverage:25,cash_position_guard:{version,position_delta:-25.07,unexplained_balance_difference:-25.07}});
  Object.assign(d.fix86_columns,{entradas:null,saidas:null,entradas_operacionais:null,saidas_operacionais:null});
 }

 data.flow.current_future={...data.flow.current_future,days:rows,events:[movement,...rows.map((d,i)=>({event_date:d.date,account:'Bradesco',source:'open_finance',bank_confirmed:true,source_ref:'other-'+i,description:'Despesa de teste',signed_amount:i===0?-10:-1}))]};
 data.flow.historical={...data.flow.historical,days:[{...rows[0],date:due,is_today:false,historical:true}],events:[]};
 data.flow.observed_bank_movements={pending_projections:[{...obligation,account:'Itaú',description:'Parcela de exemplo',signed_amount:-42,source_ref:'review-one'},...(posted?[]:[obligation])]};
 return data;
}
async function run(browser,width){
 const h=await setup(browser,width,768,date+'T13:00:00Z');let posted=false;
 try{
  await h.ctx.route('**/rpc/lts_browser_flow_v242',route=>route.fulfill({json:report(route.request().postDataJSON(),posted)}));
  const decision={event_date:due,signed_amount:-42,account:'Itaú',source:'current_event',source_ref:'review-one',confidence:'documented_expected',match_status:'ambiguous',description:'Parcela de exemplo'};
  await h.ctx.route('**/rpc/lts_browser_expense_review_queue_v229',route=>{
   const args=route.request().postDataJSON();
   return route.fulfill({json:{ok:true,from:args.p_from,to:args.p_to,offset:0,row_count:0,matched_count:0,rows:[],pending_projections:[decision,decision,{...decision,description:'Estimativa automática',confidence:'legacy_projection_adjusted',match_status:null,source_ref:'sample-estimate'}]}});
  });
  await h.page.goto((process.env.LTS_BROWSER_BASE||'http://127.0.0.1:8788')+'/releases/'+release+'/app.html');
  const ui=h.page.frameLocator('#shell');
  const frame=h.page.frames().find(f=>f.url().includes('/'+release+'/index.html'));
  // This suite measures the installed Flow controls after opening completes.
  // A visible foundation menu can precede the final route handlers.
  try{await frame.waitForFunction(()=>window.__LTS_V365?.installed&&window.__LTS_V183_FLOW_PERIOD_STATE?.installed&&window.__LTS_V382_FLOW_LAYOUT?.installed&&!window.__LTS_DASHBOARD_EXECUTIVE_STATUS?.loading&&D&&BOOT.phase==='ready');}
  catch(error){console.error('FLOW OPEN',JSON.stringify(await frame.evaluate(()=>({view:V,boot:document.body.dataset.ltsBootState,product:!!D,v365:window.__LTS_V365?.installed,v183:window.__LTS_V183_FLOW_PERIOD_STATE?.installed,dashboard:window.__LTS_DASHBOARD_EXECUTIVE_STATUS,body:document.body.innerText.slice(0,1800)})))+' ERRORS '+JSON.stringify(h.errors)+' READS '+JSON.stringify(h.reads.map(r=>r.name)));throw error;}
  await ui.locator('#nav [data-v="Fluxo Diário"]:visible,#dx1MobileNav [data-mobile-route="Fluxo Diário"]:visible').first().click();
  try{await frame.waitForFunction(()=>V==='Fluxo Diário'&&!!FLOWQ&&!FLOWLOADING);}
  catch(error){console.error('FLOW NAV',JSON.stringify(await frame.evaluate(()=>({view:V,boot:document.body.dataset.ltsBootState,flow:!!FLOWQ,loading:FLOWLOADING,body:document.body.innerText.slice(0,1800)})))+' ERRORS '+JSON.stringify(h.errors)+' READS '+JSON.stringify(h.reads.map(r=>r.name)));throw error;}
  const row=ui.locator('#d-'+date), scroller=ui.getByRole('region',{name:'Dias do fluxo de caixa'});
  const rail=ui.getByRole('slider',{name:'Rolar dias do fluxo'});
  // The initial account refresh can replace the scroll rail between layout and measurement.
  const deadline=Date.now()+5000;
  let rect;
  do {
   await rail.waitFor({state:'visible',timeout:5000});
   rect=await rail.boundingBox();
   if(!rect)await delay(25);
  } while(!rect&&Date.now()<deadline);
  assert.ok(rect,'vertical rail must stay visible after refreshing the view');
  assert(rect.width>=10&&rect.height>65&&rect.y+rect.height<=769,'vertical rail visible within viewport '+JSON.stringify(rect));
  await rail.focus();await rail.press('End');await frame.waitForFunction(()=>{const s=document.querySelector('#flow-scroll-days');return s.scrollTop>0&&Math.abs(s.scrollHeight-s.clientHeight-s.scrollTop)<3;});
  await rail.press('Home');await frame.waitForFunction(()=>document.querySelector('#flow-scroll-days').scrollTop===0);
  const horizontal=ui.getByRole('slider',{name:'Rolar colunas do fluxo'});
  if(await scroller.evaluate(el=>el.scrollWidth>el.clientWidth+1)){
   await horizontal.waitFor();await horizontal.focus();await horizontal.press('End');
   await frame.waitForFunction(()=>document.querySelector('#flow-scroll-days').scrollLeft>0);
   await horizontal.press('Home');
  }
  for(const bank of ['Consolidado','Bradesco','Itaú','C6']){
   if(bank!=='Consolidado')await ui.locator('[data-a="'+bank+'"]:visible').first().click();
   await ui.locator('[data-a="'+bank+'"][aria-pressed="true"]:visible').first().waitFor();
   const cells=row.locator(':scope > .fx87-cell');
   const withMovement=bank==='Consolidado'||bank==='Bradesco';
   const values=(await cells.allInnerTexts()).map(s=>s.trim());
   const numberOnly=/^(?:[−+-]?\s*R\$\s*[\d.]+,\d\d|—)$/;
   for(const value of values.slice(1))assert.match(value.trim(),numberOnly,bank+' closed cell');
   assert.match(values[0].replace(/\s/g,''),/^\+15\/12(?:\/2026)?$/);
   assert.doesNotMatch(await row.innerText(),/Identificadas|estimad|Diferença|atras|posição|conferir/i);
   if(withMovement){
    assert.match(values[1],/150,00/);assert.match(values[3],/35,00/);assert.match(values[4],/115,00/);
   }
   assert.equal(await row.locator(':scope > [title],.fx87-cell [title]').count(),0,bank+' closed explanations');
   const height=(await row.boundingBox()).height;
   await row.locator('.exp').click();const detail=ui.locator('#d-'+date+' + .fx89-details');
   await detail.waitFor();
   if(withMovement){
    assert.equal(await detail.getByText('Parcela do contrato de teste',{exact:true}).count(),1);
    assert.match(await detail.innerText(),/Estimada · vencimento 14\/12\/2026/);
    assert.match(await detail.innerText(),/Registrado pelo banco/);
    assert.match(await detail.innerText(),/Saídas ainda previstas[\s\S]*25,00/);
    assert.match(await detail.innerText(),/diferença entre o saldo e os movimentos[\s\S]*0,07/i);
   }else assert.doesNotMatch(await detail.innerText(),/Parcela do contrato|0,07|25,00/);
   assert.deepEqual((await cells.allInnerTexts()).map(s=>s.trim()),[values[0].replace('+','−'),...values.slice(1)]);
   assert.ok(Math.abs((await row.boundingBox()).height-height)<2);
   await row.locator('.exp').click();assert.equal(await detail.count(),0);
  }
  await ui.locator('[data-a="Consolidado"]:visible').first().click();
  posted=true;await frame.evaluate(()=>loadFlowRange('2026-12-13','2026-12-28'));await frame.waitForFunction(()=>!FLOWLOADING&&FLOWQ?.from==='2026-12-13');
  assert.doesNotMatch(await row.innerText(),/estimados/);assert.match(await row.locator(':scope > .fx87-cell').nth(3).innerText(),/35,00/);
  await ui.locator('#nav [data-v="Atualizações"]:visible,#dx1MobileNav [data-mobile-route="Atualizações"]:visible').first().click();
  const review=ui.locator('.v181-pending-projections');
  await review.getByText('Parcela de exemplo',{exact:true}).waitFor();
  assert.equal(await ui.getByText('Parcela de exemplo',{exact:true}).count(),1);
  assert.doesNotMatch(await review.innerText(),/Estimativa automática/);
  assert.match(await review.innerText(),/14\/12[\s\S]*Itaú/);
  assert.match(await review.innerText(),/42,00/);assert.match(await review.innerText(),/Confirme se fez o pagamento/);
  await review.getByRole('button',{name:'Ver detalhe no fluxo'}).click();
  await frame.waitForFunction(day=>V==='Fluxo Diário'&&ACC==='Itaú'&&EXP.has(day),due);
  await ui.locator('#d-'+due+' + .fx89-details').getByText('Parcela de exemplo',{exact:false}).first().waitFor();
  assert.deepEqual(h.errors,[]);
 }finally{await h.ctx.close();}
}
(async()=>{for(const engine of (process.env.LTS_ENGINE?[{chromium,webkit}[process.env.LTS_ENGINE]]:[chromium,webkit])){const browser=await engine.launch(engine===chromium&&process.env.LTS_TEST_CHROMIUM?{executablePath:process.env.LTS_TEST_CHROMIUM}:{});try{for(const w of [393,1024,1366]){await run(browser,w);console.log(engine.name(),w,'passed');}}finally{await browser.close();}}})().catch(e=>{console.error(e);process.exitCode=1;});
