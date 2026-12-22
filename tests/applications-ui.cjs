'use strict';
// Real launcher and app, invented financial records. Never contact a remote service.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium, webkit} = require('playwright');
const base = process.env.LTS_BROWSER_BASE = 'http://127.0.0.1:8788';
const {setup} = require('../.github/scripts/lts_v382_browser.cjs');
const fixture = require('../.github/scripts/lts_v379_fixtures.cjs');
const {wealth} = require('../.github/scripts/lts_v463_fixture.cjs');
const awards = require('../.github/scripts/lts_v411_rsu_fixtures.cjs');
const {release} = require('../mobile/current.json');
const out = process.env.LTS_SCREENSHOTS;
if (out) fs.mkdirSync(out, {recursive:true});
const leak = /\b(?:RPC|backend|payload|sqlstate|source_ref|source_fingerprint|cache|stack trace|undefined|NaN|Infinity|lts_\w+|\w+_v536)\b/i;
const today = '2026-12-18';
const cdb = {
  name:'CDB DI Bradesco', amount_brl:321.45, application_date:'2026-12-16',
  bank_status:'PENDING', source_date:today, liquidity_confirmed:false
};
const locked = {
  key:'teste2', name:'Fundo Horizonte', amount_brl:180, application_date:'2026-12-11',
  source_date:today, due_date:'2028-09-22', basis:'net', bank_status:'ACTIVE',
  term:'locked', available_brl:0, short_brl:0, immediate_brl:0
};
function portfolio(position) {
  // The old response field deliberately coexists with the same holding here.
  // The fund belongs only in wealth, never in short-term resources.
  return {
    positions:[{
      key:'teste1', name:position.name, amount_brl:position.amount_brl,
      application_date:position.application_date, source_date:position.source_date,
      bank_status:position.bank_status, basis:'principal', term:'D0/D1',
      available_brl:null, short_brl:position.amount_brl, immediate_brl:0
    }, locked],
    total_brl:501.45, short_brl:321.45, immediate_brl:0, review_count:0
  };
}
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
  const gross = 47500 + (cash.investment_book?.total_brl ?? cash.reported_cdb?.amount_brl ?? 0);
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
  h.reportInvestment=()=>{cash.reported_cdb=h.page.viewportSize().width<600?{...cdb,bank_status:'POSTED'}:cdb;};
  if (withCdb) {
    h.reportInvestment();
    cash.investment_book=portfolio(cash.reported_cdb);
    // Only the portfolio changes on resume. A legacy response can lag behind.
    h.updatePortfolio=(net,available,term='D0')=>{
      const immediate=term==='D0'?available:0;
      const position={...cash.investment_book.positions[0], basis:'net', bank_status:'ACTIVE',
        term, amount_brl:net, available_brl:available, short_brl:available, immediate_brl:immediate};
      cash.investment_book={positions:[position,locked],total_brl:Math.round((net+locked.amount_brl)*100)/100,
        short_brl:available,immediate_brl:immediate,review_count:0};
    };
  }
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
    const nodes = document.querySelectorAll('html,dialog[open],[data-applications],#v402-d01-origin,[data-wealth-detail="d0"],[data-wealth-detail="otherInvestments"]');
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
// Same bank and savings, with and without a short-term holding and a locked fund.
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
    const summary=current.locator('.v168-kpi').filter({hasText:/Total disponível/});
    const available=summary.locator('strong');
    const cleanRows=async amount=>{
      const rows=await card.locator('.position-line').evaluateAll(nodes=>nodes.map(row=>
        Array.from(row.children,child=>child.innerText.replace(/\s+/g,' ').trim())));
      assert.deepEqual(rows,[['CDB DI Bradesco','R$ '+amount],['Cofrinho Itaú','R$ 200,00']]);
      assert.equal(await card.locator('.position-line .basis,.position-line i,[role="img"]').count(),0);
      assert.doesNotMatch(await card.innerText(),/valor aplicado|em processamento|saldo líquido|prazo de resgate/i);
    };
    const checkPrincipal=async()=>{
      const initial=await card.innerText();
      assert.match(initial,/CDB DI Bradesco[\s\S]*321,45/);
      assert.match(initial,/Cofrinho Itaú[\s\S]*200,00/);
      assert.doesNotMatch(initial,/valor aplicado/i);
      if(width<600)await cleanRows('321,45');
      else assert.match(initial,/em processamento/i);
      assert.doesNotMatch(initial,/confirmar|🕒|⏳|⏱|⌚|🕐/i);
      assert.equal(await card.locator('.position-line i,[aria-label="Liquidez a confirmar"],[title="Liquidez a confirmar"]').count(),0);
      assert.doesNotMatch(await current.innerText(),/Fundo Horizonte|(?<![.\d])180,00/);
    };
    async function verifyTotals(reported,total=reported?'1.821,45':'1.500,00'){
      const title=reported?'Total disponível':'Total disponível hoje';
      assert.equal(await summary.count(),1);
      assert.equal(await summary.locator('span').first().innerText(),title);
      assert.equal((await available.innerText()).replace(/\s+/g,' '),'R$ '+total);
      assert.equal((await summary.innerText()).replace(/\s+/g,' ').trim(),title+' R$ '+total);
      assert.doesNotMatch(await current.innerText(),/Total com aplicações/);
      assert.equal(await summary.evaluate(x=>[x,...x.children].some(n=>n.scrollWidth>n.clientWidth+2)),false);
      if(width<600)assert.ok(await summary.evaluate(x=>x.ownerDocument.documentElement.scrollWidth<=x.ownerDocument.defaultView.innerWidth+2));
    }
    async function verifyTotalDetail(amount,total,tag){
      await activate(h,summary.locator('button.position-open'));
      const more=f.locator('dialog.position-dialog');
      await more.waitFor();
      assert.equal(await more.locator('h2').innerText(),'Total disponível');
      const rows=await more.locator('dl > div').evaluateAll(nodes=>nodes.map(row=>
        Array.from(row.children,child=>child.innerText.replace(/\s+/g,' ').trim())));
      assert.deepEqual(rows.filter(([,value])=>value.startsWith('R$')).sort(),[
        ['Contas correntes','R$ 1.000,00'],['Cofrinho Itaú','R$ 200,00'],
        ['CDB DI Bradesco','R$ '+amount],['Morgan Stanley','R$ 300,00'],['Total disponível','R$ '+total]
      ].sort());
      assert.doesNotMatch(await more.innerText(),/Fundo Horizonte|(?<![.\d])180,00|Total com aplicações|disponível hoje/i);
      await capture(h,tag,more);
      await activate(h,more.locator('button'));
      await more.waitFor({state:'detached'});
    }
    assert.equal(await card.count(),1);
    await verifyTotals(withCdb);
    if (withCdb) {
      assert.match(await card.locator('strong').innerText(),/521,45/);
      await checkPrincipal();
      assert.doesNotMatch(await current.innerText(),/CDB a confirmar|Exclui o CDB|Ações disponíveis \+|Saldo atual a confirmar|Saldo informado pelos bancos/);
      const fgts=current.locator('.v168-kpi').filter({hasText:'FGTS'});
      assert.match(await fgts.innerText(),/0,00/);
      assert.match(await fgts.innerText(),/03\/12\/2026/);
      await activate(h,card.locator('button.position-open'));
      const more=f.locator('dialog.position-dialog');
      await more.waitFor();
      const appText=await more.innerText();
      assert.match(appText,width<600?/Efetivada/:/Efetivação a confirmar/);
      if (width<600) {
        assert.match(appText,/Saldo líquido[\s\S]*Não informado pelo banco/i);
        assert.match(appText,/D0\/D1 informado/i);
        assert.match(appText,/CDB DI Bradesco[\s\S]*18\/12\/2026/);
      }
      assert.doesNotMatch(appText,/Fundo Horizonte/);
      await capture(h,'applications-detail',more);
      await activate(h,more.locator('button'));
      await more.waitFor({state:'detached'});
      await capture(h,'total-card',summary);
      await verifyTotalDetail('321,45','1.821,45','total-detail');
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
    const toggles=f.locator('[data-cdb-projection]');
    const apps=f.locator('[data-applications]');
    assert.equal(await toggles.count(),0);
    assert.equal(await apps.count(),0,'investment detail is already available in the D0/D1 card');
    assert.equal(await f.locator('#v242ChartYear').count(),1);
    const chartRows=JSON.parse(await chart.getAttribute('data-v244-rows'));
    assert.ok(chartRows.some(r=>r.date>=today&&r.base!=null));
    await capture(h,'dashboard',chart);
    if(!withCdb)assert.doesNotMatch(await f.locator('body').innerText(),/321,45|521,45/);

    await navigate(f,'Fluxo Diário');
    await f.waitForFunction(()=>!FLOWLOADING&&FLOWQ?.from);
    await h.page.waitForLoadState('networkidle');
    const row=f.locator('#d-'+today);
    const amounts=await row.innerText();
    assert.match(amounts,/1\.000,00/);
    assert.match(amounts,withCdb?/(?<![.\d])521,45/ : /(?<![.\d])200,00/);
    assert.match(amounts,withCdb?/1\.521,45/ : /1\.200,00/);
    assert.doesNotMatch(amounts,/(?<![.\d])321,45/);
    assert.equal(await toggles.count(),0);
    const tools=f.locator('details.v382-tools');
    assert.equal(await tools.evaluate(el=>el.open),false);
    assert((await f.locator('.flow-sticky-controls').boundingBox()).height<240);
    await capture(h,'flow',row);
    await activate(h,tools.locator(':scope>summary'));
    const breakdown=tools.locator('#v402-d01-origin');
    await activate(h,breakdown.locator(':scope>summary'));
    await breakdown.locator('select').selectOption(today);
    const text=await breakdown.innerText();
    assert.match(text,/Cofrinho/i);
    assert.match(text,/(?<![.\d])200,00/);
    assert.match(text,withCdb?/1\.521,45/ : /1\.200,00/);
    assert.equal(await toggles.count(),0);
    if(withCdb) {
      assert.match(text,/CDB DI/i);
      assert.match(text,/321,45/);
      assert.match(text,/521,45/);
      assert.match(text,/16\/12\/2026/);
      assert.match(text,/Saldo líquido não informado pelo banco/i);
      assert.match(text,width<600?/Efetivada/:/Efetivação a confirmar/);
      assert.doesNotMatch(text,/Fundo Horizonte|(?<![.\d])180,00/);
    } else assert.doesNotMatch(text,/321,45|521,45/);
    await capture(h,'flow-composition',breakdown);
    await h.page.keyboard.press('Escape');
    await f.waitForFunction(()=>!document.querySelector('details.v382-tools').open);

    if (withCdb) {
      await activate(h,f.locator('[data-a="Bradesco"]:visible').first());
      await f.waitForFunction(()=>ACC==='Bradesco'&&!FLOWLOADING);
      const options=f.locator('details.v382-tools');
      await activate(h,options.locator(':scope>summary'));
      assert.equal(await toggles.count(),0);
      assert.equal(await f.locator('#v402-d01-origin').count(),0);
      assert.doesNotMatch(await f.locator('#d-'+today).innerText(),/321,45|521,45/);
      await capture(h,'flow-bradesco',options);
      await h.page.keyboard.press('Escape');
    }
    await navigate(f,'Patrimônio');
    const report=f.locator('.v168-wealth');
    const d0=report.locator('[data-wealth-detail="d0"]');
    await d0.waitFor();
    await h.page.waitForLoadState('networkidle');
    assert.match(await d0.innerText(),withCdb?/521,45/:/200,00/);
    assert.match(await report.locator('[data-wealth-detail="net"]').innerText(),withCdb?/33\.501,45/:/33\.000,00/);
    assert.match(await report.locator('[data-wealth-detail="assets"]').innerText(),withCdb?/48\.001,45/:/47\.500,00/);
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
      assert.match(values,/Saldo líquido não informado pelo banco/i);
      assert.match(values,width<600?/Efetivada/:/Efetivação a confirmar/);
      assert.match(values,/16\/12\/2026/);
      assert.doesNotMatch(values,/Fundo Horizonte|(?<![.\d])180,00/);
    } else assert.doesNotMatch(values,/321,45/);
    await capture(h,'wealth-composition',detail);
    await detail.getByRole('button',{name:'Fechar',exact:true}).click();
    await detail.waitFor({state:'detached'});
    const other=report.locator('[data-wealth-detail="otherInvestments"]');
    assert.equal(await other.count(),withCdb?1:0);
    if (withCdb) {
      assert.match(await other.innerText(),/180,00/);
      await activate(h,other);
      await detail.waitFor();
      const fundText=await detail.innerText();
      assert.match(fundText,/Fundo Horizonte/);
      assert.match(fundText,/180,00/);
      assert.match(fundText,/22\/09\/2028/);
      assert.doesNotMatch(fundText,/CDB DI Bradesco|321,45/);
      await capture(h,'wealth-locked',detail);
      await detail.getByRole('button',{name:'Fechar',exact:true}).click();
      await detail.waitFor({state:'detached'});
    }
    await navigate(f,'Dashboard');
    await chart.waitFor();
    await h.page.waitForLoadState('networkidle');
    assert.equal(await banks.locator('.v337-bank-list').innerText(),bankText);
    assert.equal(await apps.count(),0);
    await verifyTotals(withCdb);
    if (!withCdb) {
      // A pre-upgrade session can still supply only the older response field.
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
      await checkPrincipal();
      await verifyTotals(true);
      if(!resumeInWealth){
        await navigate(f,'Patrimônio');
        await d0.getByText(/CDB DI Bradesco/).waitFor();
      }
    } else {
      // A dated net position replaces the principal. Only the withdrawable
      // slice joins short-term resources, even if the rest belongs to the owner.
      h.updatePortfolio(218.60,204.15);
      await resumeSession(h.page);
      await card.locator('strong').filter({hasText:/404,15/}).waitFor();
      await h.page.waitForLoadState('networkidle');
      assert.match(await card.innerText(),/CDB DI Bradesco[\s\S]*204,15/);
      assert.doesNotMatch(await card.innerText(),/321,45|Em processamento|Valor aplicado/);
      await cleanRows('204,15');
      await verifyTotals(true,'1.704,15');
      assert.equal(await banks.locator('.v337-bank-list').innerText(),bankText);
      await capture(h,'portfolio-update',card);
      await activate(h,card.locator('button.position-open'));
      const updated=f.locator('dialog.position-dialog');
      await updated.waitFor();
      const partialText=await updated.innerText();
      assert.match(partialText,/CDB DI Bradesco[\s\S]*Saldo líquido(?: total)?\s*R\$\s*218,60/i);
      assert.match(partialText,/Resgate informado\s*R\$\s*204,15/i);
      assert.match(partialText,/Open Finance/i);
      assert.doesNotMatch(partialText,/Valor aplicado|321,45|Não informado pelo banco/i);
      await capture(h,'portfolio-partial-net',updated);
      await activate(h,updated.locator('button'));
      await updated.waitFor({state:'detached'});
      await navigate(f,'Patrimônio');
      await d0.filter({hasText:/404,15/}).waitFor();
      assert.match(await report.locator('[data-wealth-detail="net"]').innerText(),/33\.398,60/);
      assert.match(await report.locator('[data-wealth-detail="assets"]').innerText(),/47\.898,60/);
      assert.match(await other.innerText(),/194,45/);
      await activate(h,other);
      await detail.waitFor();
      const rest=await detail.innerText();
      assert.match(rest,/Fundo Horizonte/);
      assert.match(rest,/CDB DI Bradesco/);
      assert.match(rest,/Parcela fora de D0\/D1\s*R\$\s*14,45/);
      assert.match(rest,/Saldo líquido total\s*R\$\s*218,60/);
      await capture(h,'wealth-partial',detail);
      await detail.getByRole('button',{name:'Fechar',exact:true}).click();
      await detail.waitFor({state:'detached'});
      // The dated D0/D1 net balance counts once, even with zero immediate
      // availability. The legacy purchase and the locked fund have not changed.
      await navigate(f,'Dashboard');
      await chart.waitFor();
      await h.page.waitForLoadState('networkidle');
      h.updatePortfolio(219.75,219.75,'D0/D1');
      for(let wake=0;wake<2;wake++){
        await resumeSession(h.page);
        await card.locator('strong').filter({hasText:/419,75/}).waitFor();
        await h.page.waitForLoadState('networkidle');
        await cleanRows('219,75');
        await verifyTotals(true,'1.719,75');
        assert.equal(await banks.locator('.v337-bank-list').innerText(),bankText);
      }
      await capture(h,'portfolio-full-net',card);
      await capture(h,'total-full-net',summary);
      await verifyTotalDetail('219,75','1.719,75','total-full-net-detail');
      await navigate(f,'Patrimônio');
      await d0.filter({hasText:/419,75/}).waitFor();
      assert.match(await report.locator('[data-wealth-detail="net"]').innerText(),/33\.399,75/);
      assert.match(await report.locator('[data-wealth-detail="assets"]').innerText(),/47\.899,75/);
      assert.match(await other.innerText(),/180,00/);
    }
    assert.deepEqual(h.writes,[]);
    assert.deepEqual(h.errors,[]);
    console.log(h.tag,'verified',values.replace(/\s+/g,' '));
    return {bankText,chartRows};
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
        assert.equal(reported.bankText,absence.bankText);
        assert.equal(reported.chartRows.length,absence.chartRows.length);
        for(const [i,row] of reported.chartRows.entries()){
          const before=absence.chartRows[i];
          assert.equal(row.date,before.date);
          for(const key of ['base','vested','fgts']){
            if(before[key]==null)assert.equal(row[key],before[key]);
            else assert.equal(Math.round(row[key]*100)-Math.round(before[key]*100),row.date>=today?32145:0,key);
          }
        }
      }
    } finally {await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
