'use strict';
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const {setup} = require('./lts_v382_browser.cjs');
const base = process.env.LTS_BROWSER_BASE || 'http://127.0.0.1:8788';
const grouped=Number(require('../../mobile/current.json').release.slice(1))>=526;
async function verify(engine, width) {
  const browser = await engine.launch();
  const {ctx, page, errors, writes} = await setup(browser, width, 844);
  if(grouped)await require('./lts_decisions.cjs').quietPlanning(ctx);
  let rows = [{source_ref:'example-purchase',event_date:'2026-10-28',account_source:'Cartão de teste',description:'Compra demonstrativa',currency:'BRL',amount:5}];
  const bank_positions=[['341','Itaú',10],['237','Bradesco',20],['336','C6',30]].map(([institution_code,institution,balance])=>({institution_code,institution,balance,as_of:'2026-10-30T08:00:00-03:00'}));
  await ctx.route('**/rpc/lts_browser_cash_today_v242',route=>route.fulfill({json:{status:'complete',as_of:'2026-10-30',version:'cash-today-v179-current-canonical',cash:60,d0:0,brokerage_available:0,available_total:60,bank_positions}}));
  let bankCount=4;
  await ctx.route('**/rpc/lts_browser_open_finance_pending_v225',route=>route.fulfill({json:{version:'pending-expense-v225',transaction_count:bankCount,net_expense:20,unclassified_count:rows.length,transactions:[]}}));
  let fail = false;
  const read = {card:0,income:0,expense:0};
  for (const [queue, version] of [['card',312],['expense',229],['income',296]]) {
    await ctx.route('**/rpc/lts_browser_'+queue+'_review_queue_v'+version, async route => {
      read[queue]++;
      if (fail && queue==='income') return route.fulfill({status:400,json:{message:'Unavailable'}});
      const args=route.request().postDataJSON(), items=queue==='card'?rows:[];
      await route.fulfill({json:{ok:true,from:args.p_from,to:args.p_to,offset:0,projection_decisions:[],pending_projections:[],row_count:items.length,matched_count:items.length,additional_count:items.length,rows:items,next_offset:null,category_options:[]}});
    });
  }
  try {
    await page.goto(base+'/mobile/?source=home-screen',{waitUntil:'domcontentloaded'});
    const ui=page.frameLocator('#wealth').frameLocator('#shell');
    const nav=name=>ui.locator('#nav [data-v="'+name+'"]:visible,#dx1MobileNav [data-mobile-route="'+name+'"]:visible').first();
    await ui.locator('#v337Overview .v337-bank.total').first().waitFor();
    await nav('Atualizações').click();
    const sync=ui.getByRole('button',{name:'Atualizar classificações'});
    const checked=ui.getByRole('status').filter({hasText:/Conferido às/});
    await ui.getByText('Compra demonstrativa',{exact:true}).waitFor();
    await checked.waitFor();
    if(grouped)await require('./lts_decisions.cjs').checkCount(page.frames().find(f=>f.url().includes('/releases/')&&f.url().includes('/index.html')),1);
    else assert.match(await nav('Atualizações').getAttribute('aria-label'),/1 classificação pendente/);
    const bank=ui.locator('.v225-provisional');
    const openTracking=async()=>{
      if(grouped) {
        const tracking=ui.locator('.v526-box[data-section=tracking]');
        if(!await tracking.evaluate(el=>el.open))await tracking.locator(':scope>summary').click();
      }
    };
    await openTracking();
    await bank.getByText(/4 compras/).waitFor();
    assert.doesNotMatch(await bank.innerText(),/precisa.*categoria/);
    const before={...read};
    bankCount=3;
    rows=[];
    await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
    // A page restored immediately after a completed read is already considered fresh.
    // A manual check must always re-read, even inside that freshness window.
    await sync.click();
    await ui.getByText(grouped?(Number(require('../../mobile/current.json').release.slice(1))>=559?'Sem classificações ou pagamentos a confirmar':'Nada para você resolver'):'Nenhum lançamento de cartão a classificar.').waitFor();
    await checked.waitFor();
    assert.equal(await nav('Atualizações').getAttribute('aria-label'),Number(require('../../mobile/current.json').release.slice(1))>=559?'Atualizações · 0 classificações e pagamentos a confirmar':'Ações');
    await openTracking();
    await bank.getByText(/3 compras/).waitFor();
    for (const queue of Object.keys(before)) assert(read[queue]>before[queue],queue+' re-read');
    rows=[{source_ref:'example-new',event_date:'2026-10-29',account_source:'Cartão de teste',description:'Segunda compra demonstrativa',currency:'BRL',amount:7}];
    await nav('Dashboard').click();
    await nav('Atualizações').click();
    await ui.getByText('Segunda compra demonstrativa',{exact:true}).waitFor();
    await checked.waitFor();
    rows=[];
    // An open app must pick up an external decision without any button click.
    await page.waitForTimeout(1600);
    await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
    await ui.getByText(grouped?(Number(require('../../mobile/current.json').release.slice(1))>=559?'Sem classificações ou pagamentos a confirmar':'Nada para você resolver'):'Nenhum lançamento de cartão a classificar.').waitFor();
    await checked.waitFor();
    fail=true;
    await sync.click();
    await ui.getByText('Não foi possível conferir todas as listas.').waitFor();
    assert.equal(await ui.getByText('Nenhuma receita sem classificação.').count(),0);
    assert.notEqual(await nav('Atualizações').getAttribute('aria-label'),Number(require('../../mobile/current.json').release.slice(1))>=559?'Atualizações · 0 classificações e pagamentos a confirmar':'Ações');
    fail=false;
    await sync.click();
    await ui.getByText(grouped?(Number(require('../../mobile/current.json').release.slice(1))>=559?'Sem classificações ou pagamentos a confirmar':'Nada para você resolver'):'Nenhuma receita sem classificação.').waitFor();
    await checked.waitFor();
    const details=ui.locator(grouped?'.v526-box[data-section=banks]':'#v312CardReview details');
    await details.locator(':scope>summary').click();
    assert(await details.getAttribute('open')!==null);
    const layout=await sync.evaluate(el=>({width:el.ownerDocument.documentElement.clientWidth,right:el.getBoundingClientRect().right}));
    assert(layout.right<=layout.width+1);
    assert.deepEqual(errors,[]);
    assert.equal(writes.filter(x=>/save|confirm|classif|apply/.test(x)).length,0);
    console.log(engine.name(),width,'external decision, re-entry, foreground, manual refresh, error and recovery passed');
  } catch (error) {
    const frame=page.frames().find(f=>f.url().includes('/releases/')&&f.url().includes('/index.html'));
    console.error(engine.name(),width,'boot',await frame?.evaluate(()=>({state:document.body.dataset.ltsBootState,nav:document.querySelector('#nav')?.getClientRects().length,mobile:document.querySelector('#dx1MobileNav')?.getClientRects().length,view:typeof V==='string'?V:null,summary:document.body.innerText.slice(0,800)})),errors);
    throw error;
  } finally { await browser.close(); }
}
(async()=>{
  for(const [engine,width] of [[chromium,1280],[webkit,393]]) await verify(engine,width);
})().catch(error=>{console.error(error);process.exitCode=1;});
