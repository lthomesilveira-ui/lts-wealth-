'use strict';
// Browser contract tests use only fictitious events. SQL checks cover the calculation.
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const {setup} = require('./lts_v382_browser.cjs');
const fs = require('node:fs');
const path = require('node:path');
const fixture = require('./lts_v379_fixtures.cjs');
const release = process.env.LTS_FLOW_RELEASE || require('../../mobile/current.json').release;
const base = 'http://127.0.0.1:8790';
const dates = ['2026-12-15','2026-12-16','2026-12-17','2026-12-18'];
const question = 'Esse crédito ainda vai entrar, mudou de data ou precisa ser reclassificado?';
const forecast = {
  source:'legacy_fix86', source_ref:'demo-credit', account:'Itaú', description:'Adiantamento de teste',
  event_date:dates[0], original_date:dates[0], confidence:'legacy_projection_adjusted',
  signed_amount:50.05, bank_confirmed:false, unposted_current_projection:true
};
const debit = {...forecast,source_ref:'demo-debit',description:'Débito de teste',signed_amount:-12.25};
const posted = e => ({...e,source:'open_finance',source_ref:'bank-'+e.source_ref,projection_ref:e.source_ref,
  description:e.description+' registrado',bank_confirmed:true,unposted_current_projection:false});
const later = [
  {event_date:dates[1],description:'Compromisso A',signed_amount:-37.80},
  {event_date:dates[2],description:'Compromisso B',signed_amount:-15.25},
  {event_date:dates[3],description:'13º fictício',signed_amount:13.25}
].map((e,i)=>({...e,account:'Itaú',source:'current_event',source_ref:'demo-'+i,bank_confirmed:false}));
const cases = [
  {name:'due',today:0}, {name:'posted',today:0,confirmed:true},
  {name:'unconfirmed',today:1}, {name:'delayed',today:1,delayed:true}
];
function response(args,scenario) {
  const data = fixture.response('lts_browser_flow_v242',args);
  const {today,confirmed,delayed} = scenario;
  const credit = confirmed ? posted(forecast) : forecast;
  const events = [credit,confirmed || today ? posted(debit) : debit,...later];
  let balance = 30000;
  const rows = dates.map((date,i)=>{
    const cash = events.filter(e=>e.event_date===date).map(e=>Math.round(e.signed_amount*100));
    const entries = cash.reduce((sum,n)=>sum+Math.max(n,0),0)/100;
    const exits = cash.reduce((sum,n)=>sum-Math.min(n,0),0)/100;
    const opening = balance/100;
    balance += cash.reduce((sum,n)=>sum+n,0);
    const closing = balance/100, net=entries-exits;
    const projected = extra => ({entries,exits,opening:opening+extra,closing:closing+extra,position_delta:0});
    const bank = {balance:closing,opening_balance:opening,net};
    const combined = {bank_balance:closing+105,net};
    if(i===0) {
      bank.observed_balance = confirmed ? closing : today ? 287.75 : 300;
      bank.projected_cash = projected(0);
      combined.projected_cash = projected(105);
    }
    const historical = i<today;
    const day = {date,historical,is_today:i===today,Itaú:bank,Consolidado:combined,
      Bradesco:{balance:100,net:0},C6:{balance:5,net:0},summary:{entries,exits,net,events:cash.length},
      fix86_columns:{saldo_anterior:opening+105,entradas:entries,saidas:exits,saldo_final:closing+105}};
    if(i===0 && delayed) {
      day.movements_complete = bank.movements_complete = false;
      day.fix86_columns.entradas = day.fix86_columns.saidas = null;
      bank.balance = bank.observed_balance;
      combined.bank_balance = day.fix86_columns.saldo_final = bank.observed_balance+105;
    }
    return day;
  });
  for (const [key,past] of [['historical',true],['current_future',false]]) {
    data.flow[key] = {...data.flow[key],days:rows.filter(d=>d.historical===past),
      events:events.filter(e=>(e.event_date<dates[today])===past)};
  }
  data.flow.observed_bank_movements = {pending_projections:confirmed ? [] : [forecast]};
  return data;
}
function review(scenario,args) {
  const delayed = scenario.delayed===true;
  const decision = {...forecast,occurrence_key:'demo-one',bank_sync_delayed:delayed,question,
    detail:(delayed?'A atualização do banco está pendente. Ainda falta confirmação. ':'Ainda falta confirmação do banco. ')+question};
  return {ok:true,from:args.p_from,to:args.p_to,offset:0,row_count:0,matched_count:0,rows:[],pending_projections:[forecast],
    projection_decisions:scenario.today ? [decision,decision] : []};
}
async function checkBank(ui,frame,bank,scenario) {
  await ui.locator('[data-a="'+bank+'"]:visible').first().click();
  await frame.waitForFunction(name=>ACC===name && !FLOWLOADING && FLOWQ,bank);
  const extra = bank==='Consolidado' ? 10500 : 0;
  const expected = [
    [30000,5005,1225,33780], [33780,0,3780,30000], [30000,0,1525,28475], [28475,1325,0,29800]
  ];
  for (const [i,date] of dates.entries()) {
    const row = ui.locator('#d-'+date);
    await row.waitFor();
    const values = (await row.locator(':scope > .fx87-cell').allInnerTexts()).map(t=>t.replace(/\s/g,''));
    assert.match(values[0],new RegExp('^\\+'+date.slice(-2)+'/12(?:/2026)?$'));
    for (const value of values.slice(1)) assert.match(value,/^(?:[−+-]?R\$[\d.]+,\d{2}|—)$/);
    const [opening,entries,exits,closing] = expected[i];
    const cents = values.slice(1,5).map(x=>Number(x.replace(/[R$.,]/g,'')));
    assert.deepEqual(cents,[opening+extra,entries,exits,closing+extra],scenario.name+' '+bank+' '+date);
    assert.doesNotMatch(await row.innerText(),/confirm|pendente|previst|registrad|diferença|estimad/i);
    if(i!==0 && i!==3) continue;
    const height = (await row.boundingBox()).height;
    await row.locator('.exp').click();
    const detail = ui.locator('#d-'+date+' + .fx89-details');
    await detail.waitFor();
    if(i===0) {
      const movement = detail.locator('.fx89-detail-row').filter({hasText:forecast.description});
      assert.equal(await movement.count(),1);
      assert.equal((await detail.innerText()).split(forecast.description).length-1,1);
      assert.match(await movement.innerText(),scenario.confirmed?/Registrado pelo banco/:/Ainda previsto/);
      assert.match(await movement.innerText(),/50,05/);
      const outgoing = detail.locator('.fx89-detail-row').filter({hasText:debit.description});
      assert.equal(await outgoing.count(),1);
      assert.match(await outgoing.innerText(),scenario.confirmed||scenario.today?/Registrado pelo banco/:/Ainda previsto/);
      assert.match(await outgoing.innerText(),/12,25/);
    } else {
      assert.match(await detail.innerText(),/13º fictício[\s\S]*13,25/);
      assert.doesNotMatch(await detail.innerText(),/Adiantamento/);
    }
    assert.doesNotMatch(await detail.innerText(),/source_ref|projected_cash|cache|rpc|SQLSTATE/i);
    assert.ok(Math.abs((await row.boundingBox()).height-height)<2);
    await row.locator('.exp').click();
    assert.deepEqual((await row.locator(':scope > .fx87-cell').allInnerTexts()).map(t=>t.replace(/\s/g,'')),values);
  }
}
// No external origins, credentials, HTTP server or live data. Serve release assets
// directly from disk, remove speculative connections and answer every read locally.
async function offline(ctx,scenario) {
  assert.match(release,/^v\d+$/);
  // WebKit cannot navigate to a fulfilled page with the offline flag. Every
  // request is intercepted below and any non-local URL is rejected.
  if(ctx.browser().browserType()===chromium) await ctx.setOffline(true);
  await ctx.route('**/*',async r=>{
    const req = r.request(), url = new URL(req.url());
    if (url.origin !== base) return r.abort();
    const file = path.basename(url.pathname);
    if (req.method()==='GET' && url.pathname==='/releases/'+release+'/'+file && /^[\w.-]+\.(?:js|css|html)$/.test(file)) {
      const body=fs.readFileSync(path.join(__dirname,'../../releases',release,file),'utf8')
        .replace(/<link rel="preconnect"[^>]*>/g,'')
        .replace(/https:\/\/[a-z0-9]+\.supabase\.co/g,base)
        .replace(/sb_publishable_[\w-]+/g,'fixture-only');
      return r.fulfill({body,contentType:({js:'application/javascript',html:'text/html',css:'text/css'})[file.split('.').pop()]+';charset=utf-8'});
    }
    if(!url.pathname.startsWith('/rest/v1/rpc/') || /_save_|_apply_|_delete_|_refresh_|_confirm_|_upload_|_mutate_|_classify_|_classification_|_create_|_update_/.test(file)) return r.abort();
    const args = req.postDataJSON(), send = json=>r.fulfill({json});
    if (file==='lts_browser_flow_v242') return send(response(args,scenario));
    if (file==='lts_browser_expense_review_queue_v229') return send(review(scenario,args));
    if (file==='lts_browser_product_v1'||file==='lts_browser_open_v556') return send({ok:true,complete:true,source_complete:true,mvp:fixture.product()});
    if (file==='lts_browser_month_overview_v393') return send(require('./lts_v393_fixtures.cjs').empty(args,dates[scenario.today]));
    if (/^lts_browser_monthly_/.test(file)) return send(fixture.monthly(args.p_from,args.p_to));
    if (/^lts_browser_card_cycles_/.test(file)) return send(fixture.cards());
    if (/recurring_future_gap/.test(file)) return send(fixture.recurring());
    if (/^lts_browser_(?:income|card)_review_queue_/.test(file)) return send({ok:true,row_count:0,matched_count:0,additional_count:0,offset:0,next_offset:null,rows:[],category_options:[]});
    return send(fixture.response(file,args));
  });
}
async function run(browser,width,scenario) {
  const h = await setup(browser,width,844,dates[scenario.today]+'T14:00:00Z');
  try {
    await offline(h.ctx,scenario);
    await h.page.goto(base+'/releases/'+release+'/app.html');
    const ui = h.page.frameLocator('#shell');
    const navigate = name=>ui.locator('#nav [data-v="'+name+'"]:visible,#dx1MobileNav [data-mobile-route="'+name+'"]:visible').first().click();
    const frame = h.page.frames().find(f=>f.url().includes('/'+release+'/index.html'));
    await frame.waitForFunction(()=>window.__LTS_V365?.installed && window.__LTS_V183_FLOW_PERIOD_STATE?.installed
      && !window.__LTS_DASHBOARD_EXECUTIVE_STATUS?.loading && !N.classList.contains("hidden") && V==='Dashboard' && D);
    await navigate('Fluxo Diário');
    await frame.waitForFunction(()=>V==='Fluxo Diário'&&!!FLOWQ&&!FLOWLOADING);
    for(const bank of ['Itaú','Consolidado']) await checkBank(ui,frame,bank,scenario);
    await navigate('Atualizações');
    await frame.waitForFunction(()=>window.__LTS_V181_STATE?.review?.status==='ready');
    const panel = ui.locator('.v181-pending-projections');
    if (scenario.today) {
      await panel.waitFor();
      assert.equal(await ui.getByText(forecast.description,{exact:true}).count(),1);
      const text = await panel.innerText();
      assert.equal(text.split(question).length-1,1);
      assert.match(text,/15\/12[\s\S]*Itaú[\s\S]*50,05/);
      assert.doesNotMatch(text,/não entrou|não foi recebido/i);
      if(scenario.delayed) assert.match(text,/atualização do banco está pendente[\s\S]*falta confirmação/i);
      await panel.getByRole('button',{name:'Ver detalhe no fluxo'}).click();
      await frame.waitForFunction(d=>V==='Fluxo Diário'&&ACC==='Itaú'&&EXP.has(d),dates[0]);
      await ui.locator('#d-'+dates[0]+' + .fx89-details').getByText(forecast.description,{exact:true}).waitFor();
    } else assert.equal(await panel.count(),0);
    assert.deepEqual(h.errors,[]);
    console.log(browser.browserType().name(),width,scenario.name,'passed');
  } catch(error) {
    console.error(browser.browserType().name(),width,scenario.name,h.errors);
    throw error;
  } finally { await h.ctx.close(); }
}
(async()=>{
  for(const engine of (process.env.LTS_ENGINE ? [{chromium,webkit}[process.env.LTS_ENGINE]] : [chromium,webkit])) {
    const browser=await engine.launch({
      proxy:{server:'http://127.0.0.1:1',bypass:'127.0.0.1'},
      ...(engine===chromium && process.env.LTS_TEST_CHROMIUM ? {executablePath:process.env.LTS_TEST_CHROMIUM} : {})
    });
    try { for(const width of [393,1366]) for(const scenario of cases) await run(browser,width,scenario); }
    finally { await browser.close(); }
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
