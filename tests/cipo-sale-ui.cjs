'use strict';
// Real launcher and app, invented financial records. Never contact a remote service.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {chromium, webkit} = require('playwright');
const base = process.env.LTS_BROWSER_BASE = 'http://127.0.0.1:8788';
const {setup} = require('../.github/scripts/lts_v382_browser.cjs');
const fixture = require('../.github/scripts/lts_v379_fixtures.cjs');
const {wealth} = require('../.github/scripts/lts_v463_fixture.cjs');
const awards = require('../.github/scripts/lts_v411_rsu_fixtures.cjs');
const {release} = require('../mobile/current.json');
const out = process.env.LTS_SCREENSHOTS;
if (out) fs.mkdirSync(out, {recursive:true});
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const leak = /\b(?:RPC|backend|payload|sqlstate|source_ref|source_fingerprint|cache|stack trace|undefined|NaN|Infinity|lts_\w+|\w+_v535)\b/i;
const today = '2026-12-18', rpc = 'lts_browser_cipo_sale_v535';
const sale = {
  asOf:today, cut:today,
  market:{date:'2026-07-02',value:2500000,low:2300000,high:2700000,basis:'Comparáveis'},
  debt:{date:'2026-11-10',value:500000,source:'Extrato'},
  rows:[
    {id:'a',group:'compra',date:'2026-10-10',cents:200000,label:'Entrada',source:'Planilha',kind:'paid'},
    {id:'b',group:'obra',cents:100000,label:'Piso',source:'Fatura',kind:'paid',from:'2026-10-09',to:'2026-10-11'}
  ],
  rates:{'2026-10-09':0.4,'2026-11-09':0.5,'2026-10-10':0.5,'2026-11-10':0.5,'2026-10-11':0.6,'2026-11-11':0.5}
};

function positions() {
  const j = wealth();
  j.as_of = j.financing.summary.as_of = today;
  j.wealth.assets.cipo_396 = {market_central:25000};
  j.asset_valuation_sources = {cipo_396:{date:sale.market.date,basis:sale.market.basis}};
  j.wealth.liquidity = {bank_cash:1000,d0:200};
  j.rsu_summary = {available_total_brl:300};
  j.pensions = {positions:[],total_gross_brl:500};
  j.fgts_position = {status:'dated_documentary_position',balance_brl:500,balance_as_of:today};
  j.wealth_v167.assets_central_including_pensions = 47500;
  for (const loan of j.financing.summary.commitments) {
    if (loan.id === 'cipo_396') Object.assign(loan,{current_documentary_debt_balance:5000,current_debt_as_of:sale.debt.date});
    if (loan.id === 'volvo') Object.assign(loan,{current_documentary_debt_balance:9000,current_debt_as_of:today});
  }
  Object.assign(j.wealth.summary,{known_debt_total:14500,debt_total_complete:true});
  return j;
}

async function mock(h, state) {
  const cash = fixture.response('lts_browser_cash_today_v242',{});
  cash.as_of = cash.day.date = today;
  cash.day.position_only = true;
  cash.bank_positions = [['Itaú','341',900],['Bradesco','237',90],['C6','336',10]]
    .map(([institution,institution_code,balance])=>({institution,institution_code,balance,as_of:today+'T13:55:00Z'}));
  for (const p of cash.bank_positions) cash.day[p.institution].balance=p.balance;
  const flags = {complete:true,source_complete:true,source_revision:'synthetic',source_epoch:1};
  await h.ctx.route('**/*', async route=>{
    const req = route.request(), url = new URL(req.url()), name = path.basename(url.pathname);
    if (url.origin===base) {
      if(req.method()!=='GET') { h.writes.push(url.pathname); return route.abort(); }
      // Keep preconnect disabled. Use only the launcher and this release's assets.
      const file = url.pathname==='/mobile/' ? '/mobile/index.html' : url.pathname;
      if (!['/mobile','/releases/'+release].includes(path.posix.dirname(file)) ||
          !/^[\w.-]+\.(js|css|html|json|svg|webmanifest|png)$/.test(path.basename(file))) return route.fulfill({status:404});
      const asset = path.join(__dirname,'..',file);
      if (!fs.existsSync(asset)) return route.fulfill({status:404});
      if (!file.endsWith('.html')) return route.fulfill({path:asset});
      const body = fs.readFileSync(asset,'utf8').replace(/<link rel="preconnect"[^>]*>/g,'');
      return route.fulfill({body,contentType:'text/html;charset=utf-8'});
    }
    if (!url.pathname.startsWith('/rest/v1/rpc/')) return route.abort();
    const send = json=>route.fulfill({json});
    if (name===rpc) {
      state.calls.push(req.postDataJSON());
      await state.gate;
      if (state.mode==='failed') return route.fulfill({status:400,json:{message:'RPC backend error SQLSTATE 99999'}});
      if (state.mode==='empty') return send({...sale,rows:[]});
      return send(sale);
    }
    if (name==='lts_browser_wealth_detail_v242') return send(positions());
    if (name==='lts_browser_rsu_policy_v411') return send(awards.policy());
    if (name==='lts_browser_product_v1') return send({...flags,ok:true,mvp:{...fixture.product(),flow:{days:[cash.day],events:[]}}});
    if (name==='lts_browser_cash_today_v242') return send(cash);
    if (name==='lts_browser_flow_v242') return send({...fixture.response(name,req.postDataJSON()),...flags});
    return route.fallback();
  });
}

async function activate(h, control) {
  if (h.page.viewportSize().width<600) await control.tap();
  else await control.click();
}
async function navigate(f, view) {
  await f.locator('#nav [data-v="'+view+'"]:visible,#dx1MobileNav [data-mobile-route="'+view+'"]:visible').click();
  await f.waitForFunction(v=>V===v,view);
}
async function capture(h, tag, focus) {
  const f = h.frame;
  if (focus) await focus.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  assert.doesNotMatch(await f.locator('body').innerText(),leak);
  const overflow = await f.evaluate(()=>{
    const nodes = document.querySelectorAll('html,dialog[open],#sale-cipo,#sale-cipo *');
    return Array.from(nodes).filter(n=>{
      const r=n.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      return r.left < -2 || r.right > innerWidth+2 ||
        (n.clientWidth && n.scrollWidth>n.clientWidth+2 && !n.matches('input,select'));
    }).map(n=>[n.tagName,n.id,n.className,n.clientWidth,n.scrollWidth]);
  });
  assert.deepEqual(overflow,[],tag+' must fit viewport');
  if (out) await h.page.screenshot({path:path.join(out,h.tag+'-'+tag+'.png')});
}
async function financialSnapshot(h, tag) {
  const f = h.frame;
  const svg = f.locator('.v168-chart svg[data-v244-rows]');
  await svg.waitFor();
  await h.page.waitForLoadState('networkidle');
  const bank = f.locator('.v337-banks');
  assert.match((await bank.innerText()).replace(/\s/g,''),/R\$1\.000,00/);
  assert.equal(await bank.locator('details[open]').count(),0);
  assert((await bank.locator('details').boundingBox()).height<65);
  await capture(h,'dashboard-'+tag);
  const chart = digest(await svg.getAttribute('data-v244-rows'));
  const balances = await bank.innerText();
  await navigate(f,'Fluxo Diário');
  await f.waitForFunction(()=>!FLOWLOADING&&FLOWQ?.from);
  await h.page.waitForLoadState('networkidle');
  const flow = digest(await f.evaluate(()=>FLOWQ));
  const rendered = await f.locator('#flow-scroll-days').innerText();
  assert.match(rendered,/18\/12\/2026/);
  assert.match(rendered,/1\.000,00/);
  const displayedFlow=digest(rendered);
  assert((await f.locator('.flow-sticky-controls').boundingBox()).height<240);
  assert.equal(await f.locator('.v382-tools[open]').count(),0);
  await capture(h,'flow-'+tag);
  await navigate(f,'Patrimônio');
  const report = f.locator('.v168-wealth');
  await report.locator('[data-wealth-detail="net"]').filter({hasText:'33.000,00'}).waitFor();
  await report.locator('[data-wealth-detail="potential"]').filter({hasText:/R\$/}).waitFor();
  await capture(h,'wealth-'+tag);
  const totals = await report.locator('[data-wealth-detail]').allInnerTexts();
  return {chart,balances,flow,displayedFlow,totals};
}

async function exercise(h,state) {
  const f=h.frame, dialog=f.locator('dialog#wealth-value-detail[open]');
  const property=f.locator('.v168-wealth [data-wealth-detail="cipo_396"]');
  const host=dialog.locator('details#sale-cipo');
  const summary=host.locator(':scope > summary');
  const before=await financialSnapshot(h,'before');
  assert.equal(await f.locator('#sale-cipo').count(),0);
  await activate(h,property);
  await summary.waitFor();
  await f.waitForFunction(()=>!!document.getElementById('sale-style')?.sheet);
  assert.match(await dialog.innerText(),/02\/07\/2026/);
  assert.match(await summary.innerText(),/Preço de equilíbrio da venda/);
  assert(!await host.evaluate(e=>e.open));
  const closedHeight=(await host.boundingBox()).height;
  assert(closedHeight>=44&&closedHeight<100,'compact and touchable summary');
  assert.equal(state.calls.length,0,'collapsed detail must be lazy');
  await capture(h,'closed',summary);
  await h.page.waitForLoadState('networkidle');
  const posts=[];
  const watch=req=>{if(req.method()!=='GET')posts.push(path.basename(new URL(req.url()).pathname));};
  h.page.on('request',watch);
  await activate(h,summary);
  await host.getByText(/consultando|carregando|calculando|preparando|buscando/i).first().waitFor();
  assert.doesNotMatch(await host.innerText(),/R\$/);
  await capture(h,'loading',host);
  state.release();
  if (state.mode!=='healthy') {
    const retry=host.getByRole('button',{name:'Tentar novamente'});
    if (state.mode==='failed') await retry.waitFor();
    else await host.getByText(/Sem pagamentos conciliados/i).first().waitFor();
    assert.doesNotMatch(await host.innerText(),/R\$\s*0,00/);
    assert.equal(await host.locator('[data-sale="cash"]').count(),0);
    assert((await host.boundingBox()).height<h.height/3);
    await capture(h,state.mode,host);
    if (state.mode==='failed') {
      state.mode='healthy';
      await retry.click();
      await host.locator('[data-sale="cash"]').filter({hasText:'8.421,05'}).waitFor();
      await capture(h,'recovered',host);
    }
  } else await scenarios(h,host,state);

  h.page.off('request',watch);
  assert.deepEqual(posts.filter(x=>x!==rpc),[],'the open calculator uses only its read-only endpoint');
  await dialog.getByRole('button',{name:'Fechar',exact:true}).click();
  await dialog.waitFor({state:'detached'});
  await navigate(f,'Dashboard');
  assert.deepEqual(await financialSnapshot(h,'after'),before,'Dashboard, Flow and Wealth must be unchanged');
  await activate(h,property);
  await summary.waitFor();
  assert(!await host.evaluate(e=>e.open));
  assert(state.calls.length>0);
  for (const args of state.calls) assert.deepEqual(args,{},'scenario inputs must remain local');
}
async function scenarios(h,host,state) {
  const card=id=>host.locator('[data-sale="'+id+'"]');
  const panel=host.locator('.sale-panel');
  const assumptions=host.locator('details.sale-assumptions');
  const input=name=>host.locator('input[name="'+name+'"]');
  await card('cash').filter({hasText:'8.421,05'}).waitFor();
  assert.match(await card('market').innerText(),/25\.000,00/);
  assert.match(await card('net').innerText(),/18\.750,00/);
  assert.match(await card('savings').innerText(),/8\.451,65[\s\S]*8\.453,77/);
  assert.match(await host.innerText(),/\bIR\b|imposto/i);
  assert.match(await host.innerText(),/10\/11\/2026/);
  assert(!await assumptions.evaluate(e=>e.open));
  assert((await assumptions.boundingBox()).height<100);
  await capture(h,'expanded',card('market'));
  const panels=new Set();
  for (const id of ['market','cash','savings','net']) {
    const button=card(id);
    assert.equal(await button.count(),1);
    assert.equal(await button.evaluate(e=>e.tagName),'BUTTON');
    await activate(h,button);
    await panel.waitFor();
    const text=await panel.innerText();
    assert.match(text,/R\$/);
    if (id==='market') assert.match(text,/02\/07\/2026/);
    if (id==='savings') {
      assert.match(text,/%/);
      assert.match(text,/2\.000,00/);
      assert.match(text,/66,67%/);
    }
    panels.add(text);
    await capture(h,id,panel);
    const details=panel.locator(':scope > details > summary');
    for (const [i,disclosure] of (await details.all()).entries()) {
      await activate(h,disclosure);
      const label=await disclosure.innerText();
      if (/Origem e cálculo/i.test(label)) assert.match(await panel.innerText(),/Banco Central.*SGS 195/);
      if (/Dias a confirmar/i.test(label)) {
        await panel.getByText('Piso',{exact:true}).waitFor();
        assert.match(await panel.innerText(),/09\/10\/2026 a 11\/10\/2026.*Fatura/);
      }
      if (/Pagamentos, datas e fontes/i.test(label)) {
        await panel.getByText(/Compra e corretagem ·/i).click();
        await panel.getByText(/Ver datas/i).click();
        await panel.getByText(/10\/10\/2026 · Planilha/).waitFor();
      }
      await capture(h,id+'-details-'+i,disclosure);
      await activate(h,disclosure);
    }
  }
  assert.equal(panels.size,4);
  await assumptions.locator(':scope > summary').click();
  assert.equal(Number((await input('fee').inputValue()).replace(',','.')),5);
  for (const [name,value] of Object.entries({fee:'0',costs:'100',sale:'24000',payoff:'4500',payoffDate:today})) {
    assert(await input(name).evaluate(e=>!!(e.labels?.length||e.getAttribute('aria-label')||e.getAttribute('aria-labelledby'))));
    await input(name).fill(value);
  }
  await capture(h,'assumptions',input('payoff'));
  await activate(h,host.locator('[data-apply]'));
  await card('cash').filter({hasText:'7.600,00'}).waitFor();
  assert.match(await card('market').innerText(),/25\.000,00/);
  assert.match(await card('net').innerText(),/19\.400,00/);
  assert.match(await card('savings').innerText(),/7\.629,07[\s\S]*7\.631,08/);
  await capture(h,'updated',card('net'));
  assert.match(await host.innerText(),/Quitação informada em 18\/12\/2026/);
  const prices=await host.locator('[data-sale]').allInnerTexts();
  await activate(h,host.getByText(/Comprar ou alugar/));
  await input('avoided').fill('500');
  await input('extras').fill('100');
  await input('income').fill('50');
  await activate(h,host.getByRole('button',{name:'Comparar',exact:true}));
  await host.getByText(/7\.150,00/).waitFor();
  assert.deepEqual(await host.locator('[data-sale]').allInnerTexts(),prices);
  await capture(h,'rent',host.getByText(/7\.150,00/));
  assert.equal(state.calls.length,1,'no additional request to simulate');
}

async function verify(browser,width,height,mode) {
  const h=await setup(browser,width,height,today+'T14:00:00Z');
  const state={mode,calls:[]};
  state.gate=new Promise(resolve=>{state.release=resolve;});
  h.tag=[browser.browserType().name(),width,mode].join('-');
  h.height=height;
  h.page.setDefaultTimeout(10000);
  try {
    await mock(h,state);
    await h.page.goto(base+'/mobile/');
    await h.page.frameLocator('#wealth').frameLocator('#shell').locator('.v168-dashboard').waitFor();
    await h.page.locator('#openingStatus').waitFor({state:'hidden'});
    h.frame=h.page.frames().find(f=>f.url().includes('/releases/'+release+'/index.html'));
    assert(h.frame,'launcher should load current release');
    await exercise(h,state);
    assert.deepEqual(h.writes,[]);
    assert.deepEqual(h.errors,[]);
    console.log(h.tag,'passed, synthetic records, no writes, unchanged balances and projection');
  } catch (error) {
    const body=h.frame?.locator('dialog[open],.v168-wealth,.v168-dashboard').last();
    console.error(h.tag,h.errors,h.writes,await body?.innerText({timeout:500}).catch(()=>''));
    throw error;
  } finally {state.release();await h.ctx.close();}
}

(async()=>{
  for (const type of [chromium,webkit]) {
    const browser=await type.launch({executablePath:type===chromium?process.env.LTS_TEST_CHROMIUM:undefined,
      proxy:{server:'http://127.0.0.1:1',bypass:'127.0.0.1'}});
    try {
      for (const [w,h] of [[393,852],[1366,900]]) {
        for (const mode of ['healthy','failed','empty']) await verify(browser,w,h,mode);
      }
    } finally {await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
