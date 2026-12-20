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
const leak = /\b(?:RPC|backend|payload|sqlstate|source_ref|source_fingerprint|cache|stack trace|undefined|NaN|Infinity|lts_\w+|\w+_v536)\b/i;
const today = '2026-12-18';
const cdb = {
  name:'CDB DI Bradesco', amount_brl:321.45, application_date:'2026-12-16',
  bank_status:'PENDING', source_date:today, liquidity_confirmed:false
};
function positions(cash) {
  const j = wealth();
  j.as_of = j.financing.summary.as_of = today;
  j.wealth.assets.cipo_396 = {market_central:25000};
  j.wealth.liquidity = {bank_cash:cash.cash,d0:cash.d0};
  j.current_liquidity = {...cash};
  delete j.current_liquidity.day;
  j.rsu_summary = {available_total_brl:300};
  j.pensions = {positions:[],total_gross_brl:500};
  j.fgts_position = {status:'dated_documentary_position',balance_brl:500,balance_as_of:today};
  const gross = 47500 + (cash.reported_cdb?.amount_brl ?? 0);
  j.wealth_v167.assets_central_including_pensions = gross;
  j.wealth_v167.net_worth_central_including_pensions = gross - 14500;
  for (const loan of j.financing.summary.commitments) {
    if (loan.id === 'cipo_396') Object.assign(loan,{current_documentary_debt_balance:5000,current_debt_as_of:today});
    if (loan.id === 'volvo') Object.assign(loan,{current_documentary_debt_balance:9000,current_debt_as_of:today});
  }
  Object.assign(j.wealth.summary,{known_debt_total:14500,debt_total_complete:true,
    assets_central:gross-500,net_worth_central:gross-15000});
  return j;
}

async function mock(h, withCdb) {
  const cash = fixture.response('lts_browser_cash_today_v242',{});
  cash.as_of = cash.day.date = today;
  cash.day.position_only = true;
  cash.position_dates={d0:today,fgts:'2026-12-03',brokerage:today};
  cash.fgts=0;
  cash.bank_positions = [['Itaú','341',900],['Bradesco','237',90],['C6','336',10]]
    .map(([institution,institution_code,balance])=>({institution,institution_code,balance,as_of:today+'T13:55:00Z'}));
  for (const p of cash.bank_positions) cash.day[p.institution].balance=p.balance;
  h.reportInvestment=()=>{cash.reported_cdb=cdb;};
  if (withCdb) h.reportInvestment();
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
    if (name==='lts_browser_wealth_detail_v242') return send(positions(cash));
    if (name==='lts_browser_rsu_policy_v411') return send(awards.policy());
    if (name==='lts_browser_product_v1') return send({...flags,ok:true,mvp:{...fixture.product(),flow:{days:[cash.day],events:[]}}});
    if (name==='lts_browser_cash_today_v242') return send(cash);
    if (name==='lts_browser_flow_v242') {
      const res = structuredClone(fixture.response(name,req.postDataJSON()));
      for (const day of res.flow.current_future.days) {
        day.fix86_columns.d0_composition = {
          has_anchor:true, snapshot_date:today, snapshot_brl:200, available_brl:200,
          complete:true, daily_provider_position_available:true
        };
        for (const bank of cash.bank_positions) day[bank.institution].balance=bank.balance;
      }
      return send({...res,...flags});
    }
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
    const nodes = document.querySelectorAll('html,dialog[open],[data-applications],#v402-d01-origin,[data-wealth-detail="d0"]');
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
// Mock returning to a same-day active signed-in session after three hours.
async function resumeSession(page) {
  for(const frame of page.frames()) await frame.evaluate(()=>{
    Object.defineProperty(document,'visibilityState',{get:()=>'hidden',configurable:true});
    Object.defineProperty(document,'hidden',{get:()=>true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  for(const frame of page.frames()) await frame.evaluate(()=>{
    const prev=Date, elapsed=3*3600000, then=Date.now()+elapsed,initial=performance.now.bind(performance);
    window.Date=class extends prev{constructor(...a){super(...(a.length?a:[then]))}static now(){return then}};
    Object.defineProperty(performance,'now',{value:()=>initial()+elapsed,configurable:true});
    Object.defineProperty(document,'visibilityState',{get:()=>'visible',configurable:true});
    Object.defineProperty(document,'hidden',{get:()=>false,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
    window.dispatchEvent(new Event('focus'));
  });
}
// Compare identical bank and savings positions, varying only one reported investment.
async function verify(browser,width,height,withCdb) {
  const h = await setup(browser,width,height,today+'T14:00:00Z');
  h.tag=[browser.browserType().name(),width,withCdb?'reported':'absent'].join('-');
  h.page.setDefaultTimeout(10000);
  try {
    await mock(h,withCdb);
    await h.page.goto(base+'/mobile/');
    await h.page.frameLocator('#wealth').frameLocator('#shell').locator('.v168-dashboard').waitFor();
    await h.page.locator('#openingStatus').waitFor({state:'hidden'});
    const f=h.frame=h.page.frames().find(f=>f.url().includes('/releases/'+release+'/index.html'));
    const chart=f.locator('.v168-chart svg[data-v244-rows]');
    await chart.waitFor();
    await h.page.waitForLoadState('networkidle');
    const banks=f.locator('.v337-banks');
    const current=f.locator('.v168-kpi-section.current');
    const card=current.locator('.v168-kpi').filter({hasText:/Aplicações D0/});
    const summary=current.locator('.v168-kpi').filter({hasText:/Total disponível hoje|Total com aplicações/});
    const available=summary.locator('strong');
    async function verifyTotals(reported){
      assert.equal(await summary.count(),1);
      assert.equal(await summary.locator('span').first().innerText(),reported?'Total com aplicações':'Total disponível hoje');
      assert.match(await available.innerText(),reported?/1\.821,45/:/1\.500,00/);
      const immediate=summary.locator('small');
      if (reported) assert.match(await immediate.innerText(),/Disponível hoje\s*R\$\s*1\.500,00/);
      else assert.equal(await immediate.textContent(),'');
      assert.equal(await summary.evaluate(x=>[x,...x.children].some(n=>n.scrollWidth>n.clientWidth+2)),false);
      if(width<600)assert.ok(await summary.evaluate(x=>x.ownerDocument.documentElement.scrollWidth<=x.ownerDocument.defaultView.innerWidth+2));
    }
    assert.equal(await card.count(),1);
    await verifyTotals(withCdb);
    if (withCdb) {
      assert.match(await card.locator('strong').innerText(),/521,45/);
      const initial=await card.innerText();
      assert.match(initial,/CDB DI Bradesco[\s\S]*321,45/);
      assert.match(initial,/Cofrinho Itaú[\s\S]*200,00/);
      assert.doesNotMatch(initial,/confirmar/);
      assert.doesNotMatch(await current.innerText(),/CDB a confirmar|Exclui o CDB|Ações disponíveis \+|Saldo atual a confirmar|Saldo informado pelos bancos/);
      const fgts=current.locator('.v168-kpi').filter({hasText:'FGTS'});
      assert.match(await fgts.innerText(),/0,00/);
      assert.match(await fgts.innerText(),/03\/12\/2026/);
      await activate(h,card.locator('button.position-open'));
      const more=f.locator('dialog.position-dialog');
      await more.waitFor();
      assert.match(await more.innerText(),/A confirmar pelo banco/);
      await capture(h,'applications-detail',more);
      await activate(h,more.locator('button'));
      await more.waitFor({state:'detached'});
      await activate(h,available.locator('..').locator('button.position-open'));
      await more.waitFor();
      assert.match(await more.innerText(),/Total disponível hoje\s*R\$\s*1\.500,00/);
      assert.match(await more.innerText(),/CDB DI Bradesco\s*R\$\s*321,45/);
      assert.match(await more.innerText(),/Total com aplicações\s*R\$\s*1\.821,45/);
      assert.match(await more.innerText(),/Liquidez do CDB\s*A confirmar pelo banco/);
      await capture(h,'total-detail',more);
      await activate(h,more.locator('button'));
      await more.waitFor({state:'detached'});
      assert.ok(await card.isVisible());
      assert.ok((await card.boundingBox()).height<height/3);
      assert.equal(await card.evaluate(x=>[x,...x.children].some(n=>n.scrollWidth>n.clientWidth+2)),false);
    } else {
      assert.match(await card.locator('strong').innerText(),/200,00/);
      assert.doesNotMatch(await card.innerText(),/CDB DI/);
    }
    const bankText=await banks.locator('.v337-bank-list').innerText();
    assert.match(bankText,/1\.000,00/);
    assert.match(bankText,/90,00/);
    assert.equal(await banks.locator('details[open]').count(),0);
    await capture(h,'default-dashboard');
    const toggle=f.locator('.v168-chart input[data-cdb-projection]');
    if(withCdb){
      await toggle.waitFor();assert.equal(await toggle.isChecked(),true);
      const withInvestment=JSON.parse(await chart.getAttribute('data-v244-rows'));
      await activate(h,toggle);
      await f.waitForFunction(()=>!document.querySelector('.v168-chart input[data-cdb-projection]')?.checked);
      const withoutInvestment=JSON.parse(await chart.getAttribute('data-v244-rows'));
      await verifyTotals(true);
      for(const [i,row] of withInvestment.entries()){
        if(row.date>=today&&row.base!=null)assert.equal(Math.round((row.base-withoutInvestment[i].base)*100),32145);
      }
    }else assert.equal(await toggle.count(),0);
    const chartHash=digest(await chart.getAttribute('data-v244-rows'));
    await capture(h,'dashboard');
    const apps=f.locator('[data-applications]');
    if(withCdb) {
      await apps.waitFor();
      assert.equal(await apps.count(),1);
      assert((await apps.boundingBox()).height<height/3);
      const summary=apps.locator(':scope>summary');
      if(await summary.count()) {
        assert.equal(await apps.evaluate(e=>e.open),false);
        await activate(h,summary);
      }
      const composition=await apps.innerText();
      assert.match(composition,/Cofrinho/i);
      assert.match(composition,/\b200,00/);
      assert.match(composition,/321,45/);
      assert.match(composition,/521,45/);
      assert.match(composition,/16\/12\/2026/);
      assert.match(composition,/CDB DI/i);
      assert.match(composition,/pendente|confirmar|confirmação/i);
      await capture(h,'dashboard-applications',apps);
    } else assert.doesNotMatch(await f.locator('body').innerText(),/321,45|521,45/);

    await navigate(f,'Fluxo Diário');
    await f.waitForFunction(()=>!FLOWLOADING&&FLOWQ?.from);
    await h.page.waitForLoadState('networkidle');
    const row=f.locator('#d-'+today);
    const amounts=await row.innerText();
    assert.match(amounts,/1\.000,00/);
    assert.match(amounts,/(?<![.\d])200,00/);
    assert.match(amounts,/1\.200,00/);
    assert.doesNotMatch(amounts,/321,45|521,45/);
    const tools=f.locator('details.v382-tools');
    assert.equal(await tools.evaluate(el=>el.open),false);
    assert((await f.locator('.flow-sticky-controls').boundingBox()).height<240);
    await capture(h,'flow');
    await activate(h,tools.locator(':scope>summary'));
    const breakdown=tools.locator('#v402-d01-origin');
    await activate(h,breakdown.locator(':scope>summary'));
    await breakdown.locator('select').selectOption(today);
    const text=await breakdown.innerText();
    assert.match(text,/Cofrinho/i);
    assert.match(text,/(?<![.\d])200,00/);
    assert.match(text,/1\.200,00/);
    if(withCdb) {
      assert.match(text,/CDB DI/i);
      assert.match(text,/321,45/);
      assert.match(text,/521,45/);
      assert.match(text,/16\/12\/2026/);
      assert.match(text,/pendente|confirmar|confirmação/i);
    } else assert.doesNotMatch(text,/321,45|521,45/);
    await capture(h,'flow-composition',breakdown);
    await h.page.keyboard.press('Escape');
    await f.waitForFunction(()=>!document.querySelector('details.v382-tools').open);

    if (withCdb) {
      await activate(h,f.locator('[data-a="Bradesco"]:visible').first());
      await f.waitForFunction(()=>ACC==='Bradesco'&&!FLOWLOADING);
      const options=f.locator('details.v382-tools');
      await activate(h,options.locator(':scope>summary'));
      const bradesco=options.locator('#v402-d01-origin');
      await bradesco.waitFor();
      assert.match(await bradesco.locator('summary').innerText(),/CDB DI Bradesco.*321,45/);
      await activate(h,bradesco.locator('summary'));
      assert.match(await bradesco.innerText(),/Fora do saldo disponível/);
      await capture(h,'flow-bradesco',bradesco);
      await h.page.keyboard.press('Escape');
    }
    await navigate(f,'Patrimônio');
    const report=f.locator('.v168-wealth');
    const d0=report.locator('[data-wealth-detail="d0"]');
    await d0.waitFor();
    await h.page.waitForLoadState('networkidle');
    assert.match(await d0.innerText(),withCdb?/521,45/:/200,00/);
    assert.match(await report.locator('[data-wealth-detail="net"]').innerText(),withCdb?/33\.321,45/:/33\.000,00/);
    assert.match(await report.locator('[data-wealth-detail="assets"]').innerText(),withCdb?/47\.821,45/:/47\.500,00/);
    assert.match(await report.locator('[data-wealth-detail="cash"]').innerText(),/1\.000,00/);
    await capture(h,'wealth',d0);
    await activate(h,d0);
    const detail=f.locator('dialog#wealth-value-detail[open]');
    const values=await detail.innerText();
    assert.match(values,/200,00/);
    if(withCdb) {
      assert.match(values,/CDB DI/i);
      assert.match(values,/Cofrinho/i);
      assert.match(values,/321,45/);
      assert.match(values,/521,45/);
      assert.match(values,/pendente|confirmar|confirmação/i);
      assert.match(values,/16\/12\/2026/);
    } else assert.doesNotMatch(values,/321,45/);
    await capture(h,'wealth-composition',detail);
    await detail.getByRole('button',{name:'Fechar',exact:true}).click();
    await detail.waitFor({state:'detached'});
    await navigate(f,'Dashboard');
    await chart.waitFor();
    await h.page.waitForLoadState('networkidle');
    assert.equal(await banks.locator('.v337-bank-list').innerText(),bankText);
    assert.equal(await apps.count(),withCdb?1:0);
    await verifyTotals(withCdb);
    if (!withCdb) {
      const resumeInWealth=width<600;
      if(resumeInWealth)await navigate(f,'Patrimônio');
      h.reportInvestment();
      await resumeSession(h.page);
      if(resumeInWealth){
        await d0.getByText(/CDB DI Bradesco/).waitFor();
        await navigate(f,'Dashboard');
      }
      await card.getByText(/CDB DI Bradesco/).waitFor();
      assert.match(await card.locator('strong').innerText(),/521,45/);
      await verifyTotals(true);
      if(!resumeInWealth){
        await navigate(f,'Patrimônio');
        await d0.getByText(/CDB DI Bradesco/).waitFor();
      }
    }
    assert.deepEqual(h.writes,[]);
    assert.deepEqual(h.errors,[]);
    console.log(h.tag,'verified',values.replace(/\s+/g,' '));
    return {bankText,chartHash,amounts};
  } catch(error) {
    console.error(h.tag,h.errors,h.writes,(await h.frame?.locator('body').innerText({timeout:600}).catch(()=>''))?.slice(0,2200));
    throw error;
  } finally {await h.ctx.close();}
}

(async()=>{
  for (const type of [chromium,webkit]) {
    const browser=await type.launch({executablePath:type===chromium?process.env.LTS_TEST_CHROMIUM:webkit.executablePath(),
      proxy:{server:'http://127.0.0.1:1',bypass:'127.0.0.1'}});
    try {
      for(const [width,height] of [[393,852],[1366,900]]) {
        const absence=await verify(browser,width,height,false);
        const reported=await verify(browser,width,height,true);
        assert.deepEqual(reported,absence,'without the scenario the bank balances, forecasts and cash must match');
      }
    } finally {await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
