'use strict';
// Public regression data only. These intercepted sessions never contact a bank.
const assert = require('node:assert/strict');
const { chromium, webkit, devices } = require('playwright');
const { setup } = require('./lts_v382_browser.cjs');
const fixtures = require('./lts_v379_fixtures.cjs');
const base = process.env.LTS_BROWSER_BASE || 'http://127.0.0.1:8788';
const release = process.env.LTS_TEST_RELEASE || require('../../mobile/current.json').release;
const previous = process.env.LTS_CONTROL_RELEASE || 'v525';
const sections = ['decisions','tracking','banks','history'];
const current559=Number(release.slice(1))>=559;
const emptyLabel=current559?'Sem classificações ou pagamentos a confirmar':'Nada para você resolver';
const labels = ['Precisa de você',current559?'Verificações e acompanhamento':'Em acompanhamento','Status dos bancos','Histórico e ferramentas'];

async function quietPlanning(ctx,top_actions=[]) {
  const mvp = fixtures.product();
  mvp.dashboard_cockpit.work = {actionable_count:top_actions.length,top_actions};
  await ctx.route(/\/rpc\/lts_browser_(?:product_v1|open_v556)$/, r=>r.fulfill({json:{ok:true,mvp}}));
  await ctx.route('**/rpc/lts_browser_dashboard_cockpit_v1', r=>r.fulfill({json:mvp.dashboard_cockpit}));
  await ctx.route('**/rpc/lts_browser_recurring_future_gap_audit_v*', r=>r.fulfill({json:{horizon_checks:[],items:[]}}));
}

// Make each source observable even when a partial dashboard cannot load the forecast.
async function pendingExamples(ctx) {
  const samples={
    expense_review_queue_v229:{key:'source-1',source_ref:'expense-1',source_table:'example',date:'2026-10-28',
      amount:24,account_source:'Banco de teste',description:'Despesa independente',question_kind:'classification'},
    card_review_queue_v312:{source_ref:'card-2',event_date:'2026-10-28',account_source:'Cartão de teste',
      description:'Compra independente',amount:30,currency:'BRL'},
    income_review_queue_v296:{source_ref:'income-3',event_date:'2026-10-28',account:'Banco de teste',
      description:'Receita independente',signed_amount:43,editable:true}
  };
  for(const [name,row] of Object.entries(samples)){
    await ctx.route('**/rpc/lts_browser_'+name,r=>{
      const args=r.request().postDataJSON();
      return r.fulfill({json:{ok:true,from:args.p_from,to:args.p_to,offset:0,projection_decisions:[],pending_projections:[],rows:[row],row_count:1,
        matched_count:1,additional_count:1,next_offset:null,category_options:[]}});
    });
  }
}

function nav(frame,name) {
  return frame.locator('#nav [data-v="'+name+'"]:visible,#dx1MobileNav [data-mobile-route="'+name+'"]:visible').first();
}
async function checkCount(frame,n,partial=false) {
  await frame.waitForFunction(({n,partial})=>{
    const summary=document.querySelector('[data-v526-count]');
    const incomplete=!!document.querySelector('[data-v526-partial="true"]');
    const button=[...document.querySelectorAll('#nav [data-v="Atualizações"],#dx1MobileNav [data-mobile-route="Atualizações"]')].find(b=>b.getClientRects().length);
    const badge=button?.querySelector('.lts-classification-badge')?.textContent;
    // A partial total must stay explicitly unknown in V556. The available
    // source rows remain visible; they must never look like an exact total.
    if(partial&&window.LTSReviewSnapshot556)return summary&&incomplete&&button&&
      summary.textContent==='…'&&badge==='…';
    return summary && incomplete===partial && button && (n ?
       Number(summary.textContent.match(/\d+/)?.[0])===n && Number(badge?.match(/\d+/)?.[0])===n :
       partial ? !/\b0\b/.test(summary.textContent) && badge!=='0' : (window.LTSReviewSnapshot556?.current?badge==='0':!badge));
  },{n,partial});
  const label=await nav(frame,'Atualizações').getAttribute('aria-label');
  if(partial) assert.match(label,current559?/Conferindo|parcial/i:/parcial/i);
  else if(n) assert.match(label,new RegExp('\\b'+n+(current559?' classifica':' decis')));
  else assert.equal(label,current559?'Atualizações · 0 classificações e pagamentos a confirmar':'Ações');
  assert.equal(await frame.getByText(emptyLabel,{exact:true}).isVisible(),!n&&!partial);
}

async function scan(frame,page,width,name) {
  const box=frame.locator('.v526-box');
  const info=await box.evaluateAll(nodes=>nodes.map(el=>({id:el.dataset.section,open:el.open,
    title:el.querySelector(':scope > summary').innerText,height:el.getBoundingClientRect().height})));
  assert.deepEqual(info.map(i=>i.id),sections);
  info.forEach((x,i)=>{
    assert(x.title.includes(labels[i]),x.title);
    assert.equal(x.open,name==='expanded'||(name==='default'&&i===0),x.title);
    if(!x.open) assert(x.height<=150,'closed section too tall '+x.title+' '+x.height);
  });
  const geometry=await frame.evaluate(async()=>{
    const root=document.scrollingElement;
    const tick=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    for(let y=0;y<root.scrollHeight;y+=Math.floor(innerHeight*.8)) {
      window.scrollTo({top:y,behavior:'instant'});await tick();
    }
    window.scrollTo({top:root.scrollHeight,behavior:'instant'});await tick();
    return {width:root.scrollWidth,viewport:innerWidth,height:root.scrollHeight,
      gap:root.scrollHeight-root.clientHeight-root.scrollTop,
      alerts:[...document.querySelectorAll('.v526-box [role="alert"]')].map(el=>el.getBoundingClientRect().height)};
  });
  assert(geometry.width<=geometry.viewport+2,JSON.stringify(geometry));
  assert(geometry.gap<3,'end of page reachable '+JSON.stringify(geometry));
  assert(geometry.alerts.every(h=>h<220),'warning should fit phone');
  assert.doesNotMatch(await frame.locator('body').innerText(),/SQLSTATE|source_ref|source_fingerprint|RPC|lts_browser_|\bepoch\b|\bpayload\b|\bundefined\b|\bNaN\b/i);
  if (process.env.LTS_SCREENSHOTS) await page.screenshot({scale:'css',path:process.env.LTS_SCREENSHOTS+'/'+width+'-'+name+'-bottom.png'});
  await frame.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  if (process.env.LTS_SCREENSHOTS) await page.screenshot({scale:'css',path:process.env.LTS_SCREENSHOTS+'/'+width+'-'+name+'-top.png'});
  console.log(width,name,geometry.height+'px, reached footer');
}

async function money(frame) {
  await frame.locator('#v337Overview .v337-bank.total').first().waitFor();
  const dashboard=await frame.locator('#v337Overview .v337-bank.total').first().innerText();
  assert.match(dashboard,/1\.000,00/);
  await nav(frame,'Fluxo Diário').click();
  await frame.waitForFunction(()=>V==='Fluxo Diário'&&!!FLOWQ&&!FLOWLOADING);
  const cash={};
  for(const account of ['Consolidado','Itaú','Bradesco','C6']){
    await frame.locator('[data-a="'+account+'"]:visible').first().click();
    await frame.waitForFunction(a=>ACC===a&&!FLOWLOADING,account);
    const rows=frame.locator('#flow-scroll-days [id^="d-"]');
    await rows.first().waitFor();
    cash[account]=await rows.evaluateAll(els=>els.map(e=>[e.id,...[...e.querySelectorAll(':scope>.fx87-cell')].slice(1).map(el=>el.innerText.trim())]));
    assert(cash[account].length>=1 && cash[account][0].length>=5);
  }
  assert.match(cash.Consolidado[0][1],/1\.000,00/);
  return {dashboard,cash};
}

async function run(browser,width,height,target,baseline) {
  const engine=width<600?{newContext:settings=>browser.newContext({...devices['iPhone 14'],...settings})}:browser;
  const {ctx,page,errors,writes}=await setup(engine,width,height);
  let frame;
  const sale={event_date:'2026-10-28',purchase_date:'2026-10-28',description:'Loja de demonstração',
    currency:'BRL',amount:15,account_source:'Cartão de teste',last4:'1234',installment_number:1,total_installments:3,
    installment_numbers:[1,2,3],series_size:3,conflict:false};
  const orders=[{...sale,source_ref:'order-A',purchase_date:'2026-10-29T01:15:00Z',raw_hash:'a'.repeat(64)},
    {...sale,source_ref:'order-B',purchase_date:'2026-10-29T01:18:00Z',raw_hash:'b'.repeat(64)},
    {...sale,source_ref:'order-C',raw_hash:'c'.repeat(64),description:'Loja com decisões diferentes',
      conflict:true,installment_number:3,installment_numbers:[3],series_size:1,
      confirmed_exceptions:[{installment_number:1,category:'Alimentação',beneficiary:'Lucas'},
        {installment_number:2,category:'Despesas Organon',beneficiary:'Larissa'}]}];
  for(const item of orders){
    item.decision_key='choice-'+item.source_ref;
    item.source_refs=item.conflict?[item.source_ref]:[item.source_ref,item.source_ref+'-2',item.source_ref+'-3'];
  }
  const resolved=[{...sale,description:'Compra já classificada',category:'Alimentação',beneficiary:'Lucas'}];
  const income=[{source_ref:'income-test',event_date:'2026-10-29',account:'Itaú',description:'Crédito de teste',signed_amount:87,editable:true}];
  const observed={card:0,income:0,expense:0},saves=[];
  let failing='card';
  const banks=[['341','Itaú',1000],['237','Bradesco',0],['336','C6',0]].map(([institution_code,institution,balance])=>
    ({institution_code,institution,balance,source_id:'example-'+institution_code,as_of:'2026-10-29T08:00:00-03:00'}));
  // A historical statement reminder does not represent a decision, even if the
  // older dashboard counted it as an action. Keep it present through the empty state.
  await quietPlanning(ctx,[{action_key:'statement-example',type:'maintenance_request',
    title:'Extrato C6',detail:'Enviar o extrato para atualizar o histórico.'}]);
  const cycles=fixtures.cards();
  cycles.cards=['aeternum','bradesco_prime','c6','itau_mastercard'].map((family,i)=>({
    ...cycles.cards[0],family,cycles:[{...cycles.cards[0].cycles[0],amount:12345.67+i}]}));
  cycles.active_billing_accounts=cycles.cards.length;
  await ctx.route('**/rpc/lts_browser_card_cycles_*',r=>r.fulfill({json:cycles}));
  await ctx.route('**/rpc/lts_browser_cash_today_v242', r=>r.fulfill({json:{status:'complete',as_of:'2026-10-30',version:'cash-today-v179-current-canonical',cash:1000,d0:200,brokerage_available:300,available_total:1500,day:Object.fromEntries(banks.map(b=>[b.institution,{balance:b.balance}])),bank_positions:banks}}));
  for(const [queue,version] of [['card',312],['income',296],['expense',229]]) {
    await ctx.route('**/rpc/lts_browser_'+queue+'_review_queue_v'+version, async route=>{
      observed[queue]++;
      if(queue===failing)return route.fulfill({status:400,json:{message:'Unavailable'}});
      const args=route.request().postDataJSON();
      // One leg of the same series can also be returned by an older expense reader.
      const overlap=!failing && orders.some(row=>row.source_ref==='order-A')?[{
        key:'leg-A',source_ref:'order-A-2',source_table:'lts_open_finance_staging',
        question_kind:'classification',description:sale.description,date:sale.event_date,amount:sale.amount}]:[];
      const rows=queue==='card'?orders:queue==='income'?income:overlap;
      const index=queue==='card'?{decision_keys:rows.map(r=>r.decision_key),resolved,review_source_refs:rows.flatMap(r=>r.source_refs)}:
        queue==='expense'?{decision_rows:rows,projection_decisions:[],pending_projections:[]}:{};
      await route.fulfill({json:{ok:true,from:args.p_from,to:args.p_to,offset:0,row_count:rows.length,matched_count:rows.length,
        additional_count:rows.length,rows,next_offset:null,...index,category_options:['Alimentação','Despesas Organon']}});
    });
  }
  await ctx.route('**/rpc/lts_browser_card_review_save_v312',route=>{
    const body=route.request().postDataJSON();
    saves.push(body);
    const index=orders.findIndex(e=>e.source_ref===body.p_source_id);
    if(index<0)return route.fulfill({status:409,json:{message:'Repeated'}});
    resolved.unshift({...orders[index],category:body.p_category,beneficiary:body.p_beneficiary});
    orders.splice(index,1);
    return route.fulfill({json:{ok:true,source_id:body.p_source_id,category:body.p_category,beneficiary:body.p_beneficiary}});
  });
  async function waitForFailedCheck(){
    // Initial selection of Updates starts its own scheduled refresh after first paint.
    // Wait for the last read to settle before counting requests made by Retry.
    await frame.getByText('Não foi possível conferir todas as listas.').waitFor();
    const until=Date.now()+6000;
    do{
      const last=JSON.stringify(observed);
      await page.waitForTimeout(500);
      if(last===JSON.stringify(observed)&&await frame.locator('[data-check-classifications]').isEnabled())return;
    }while(Date.now()<until);
    throw Error('Classification requests did not settle');
  }
  async function sync(){
    const gotResponse=page.waitForResponse(r=>(r.url().endsWith('/rpc/lts_browser_card_review_queue_v312')||r.url().endsWith('/rpc/lts_browser_review_snapshot_v556'))&&r.ok());
    await frame.getByRole('button',{name:'Atualizar classificações'}).click();
    await gotResponse;
    await frame.getByRole('status').filter({hasText:/Conferido às/}).waitFor();
  }
  async function boot() {
    await page.goto(base+'/releases/'+target+'/app.html');
    frame=page.frames().find(f=>f.url().includes('/'+target+'/index.html'));
    assert(frame,'application frame');
  }
  try {
    await boot();
    const before=await money(frame);
    await nav(frame,'Atualizações').click();
    await frame.locator('.lts-income-row').filter({hasText:'Crédito de teste'}).waitFor();
    await frame.locator('[data-v312-retry]').waitFor();
    await page.waitForLoadState('networkidle');
    if(baseline){
      assert.match(await frame.locator('#v312CardReview').innerText(),/Não foi possível atualizar/);
      console.log(target,width,'baseline, independent income and failed card source');
      return before;
    }
    await checkCount(frame,1,true);
    await waitForFailedCheck();
    const prior={...observed};
    failing=null;
    await frame.locator('[data-v312-retry]').click();
    await checkCount(frame,4);
    if(current559){
      // Recovery confirms the entire canonical queue before publishing its total.
      assert.equal(observed.income,prior.income+1);
      assert.equal(observed.expense,prior.expense+1);
      assert(observed.card>prior.card,'card source rechecked with the complete queue');
    }else{
      assert.equal(observed.income,prior.income);
      assert.equal(observed.expense,prior.expense);
      assert.equal(observed.card,prior.card+1);
    }
    await sync();
    await checkCount(frame,4);
    assert.equal(await frame.locator('[data-section=decisions]').getByText(/Extrato C6/i).count(),0);
    assert.equal(await frame.locator('[data-v181-review-key="leg-A"]').count(),0,'the same installment in Expenses is not a second decision');
    const twins=frame.locator('.lts-card-review-row').filter({hasText:sale.description});
    assert.equal(await twins.count(),2,'same merchant, amount and date with distinct purchase keys');
    assert.match(await twins.first().innerText(),/28\/10[\s\S]*Cartão de teste[\s\S]*15,00/);
    assert.match(await twins.first().innerText(),/3 parcelas/);
    assert.match(await twins.first().innerText(),/22:15/);
    assert.match(await twins.last().innerText(),/22:18/);
    assert.equal(await frame.locator('[data-section=decisions]').getByText('Compra já classificada').count(),0);
    const conflict=frame.locator('.lts-card-review-row').filter({hasText:'Loja com decisões diferentes'});
    assert.match(await conflict.innerText(),/conflito|diverg|discord|classificações diferentes|revisar/i);
    assert.equal(await conflict.locator('[data-v312-confirm]').count(),0);
    await conflict.locator('summary').click();
    assert.match(await conflict.innerText(),/3 de 3[\s\S]*Alimentação.*Lucas[\s\S]*Despesas Organon.*Larissa/);
    await conflict.locator('summary').click();
    await scan(frame,page,width,'default');
    const toggle=id=>frame.locator('.v526-box[data-section="'+id+'"] > summary').click();
    await toggle('decisions');await scan(frame,page,width,'closed');
    for(const id of sections)await toggle(id);
    await scan(frame,page,width,'expanded');
    const tracking=frame.locator('.v526-box[data-section=tracking] .v526-action');
    await tracking.first().waitFor({timeout:6000});
    const sizes=await tracking.evaluateAll(rows=>rows.map(r=>({label:r.querySelector('div').clientWidth,height:r.clientHeight,button:r.querySelector('button').clientWidth})));
    assert.equal(sizes.length,4,JSON.stringify(sizes));
    assert(sizes.every(s=>s.label>130&&s.height<300&&(width>640||s.button>200)),JSON.stringify(sizes));
    console.log('Follow-up widths',width,JSON.stringify(sizes));
    const tools=await frame.locator('.v526-box[data-section=history]').innerText();
    assert.match(tools,/busca|pesquisar/i);
    assert.match(tools,/lançar em texto|lançamento em texto/i);
    assert.match(tools,/extrato/i);
    const upload=frame.locator('[data-section=history]').getByRole('button',{name:/^Enviar extrato(?: bancário)?$/i}).first();
    assert(await upload.isVisible() && await upload.isEnabled(),'the statement upload remains accessible in History');
    assert.match(tools,/resolvid/i);
    await frame.locator('#v526Resolved summary').click();
    await frame.locator('#v526Resolved').getByText('Compra já classificada').waitFor();
    assert.match(await frame.locator('#v526Resolved').innerText(),/Alimentação.*Lucas/);
    assert.match(await frame.locator('.v526-box[data-section=banks]').innerText(),/29\/10/);
    await twins.first().locator('[data-v312-review]').click();
    const dialog=frame.getByRole('dialog');
    await dialog.locator('select[name=category]').selectOption('Despesas Organon');
    await dialog.locator('select[name=beneficiary]').selectOption('Lucas');
    assert.equal(saves.length,0);
    await dialog.getByRole('button',{name:'Confirmar classificação'}).click();
    await dialog.waitFor({state:'detached'});
    await checkCount(frame,3);
    assert.equal(await twins.count(),1);
    await boot();
    await nav(frame,'Atualizações').click();
    await checkCount(frame,3);
    await sync();
    await checkCount(frame,3);
    assert.equal(await frame.locator('.lts-card-review-row').filter({hasText:sale.description}).count(),1);
    assert.deepEqual(saves,[{p_source_id:'order-A',p_expected_raw_hash:'a'.repeat(64),p_category:'Despesas Organon',p_beneficiary:'Lucas'}]);
    orders.length=0;income.length=0;failing='card';
    await boot();
    await nav(frame,'Atualizações').click();
    await frame.locator('[data-v312-retry]').waitFor();
    await waitForFailedCheck();
    await checkCount(frame,0,true);
    failing=null;
    await frame.locator('[data-v312-retry]').click();
    await frame.getByText(emptyLabel,{exact:true}).waitFor();
    await checkCount(frame,0);
    await nav(frame,'Dashboard').click();
    assert.deepEqual(await money(frame),before,'no financial changes after classification and sync');
    assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
    return before;
  } catch(e) {
    console.error(width,target,errors,observed,await frame?.locator('body').innerText().then(s=>s.slice(0,1900)).catch(()=>null));
    throw e;
  } finally { await ctx.close(); }
}

async function main(){
  for(const [engine,device] of [[chromium,{viewport:{width:1366,height:852}}],[webkit,devices['iPhone 14']]]){
    const browser=await engine.launch();
    try {
      const {width,height}=device.viewport;
      const before=await run(browser,width,height,previous,true);
      const after=await run(browser,width,height,release,false);
      assert.deepEqual(after,before,'same displayed dashboard and daily values across releases');
      console.log(engine.name(),width,'pass, single save, refresh, partial, retry, tools and four bank views');
    } finally {await browser.close();}
  }
}
module.exports={quietPlanning,pendingExamples,run,checkCount};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
