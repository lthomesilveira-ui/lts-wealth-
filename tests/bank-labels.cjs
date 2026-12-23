'use strict';
// Render the release in its real shell with invented balances and a January card payment.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium, webkit} = require('playwright');
const base = process.env.LTS_BROWSER_BASE = 'http://127.0.0.1:8788';
const {setup} = require('../.github/scripts/lts_v382_browser.cjs');
const fixture = require('../.github/scripts/lts_v379_fixtures.cjs');
const {release} = require('../mobile/current.json');
const today = '2026-12-22', due = '2027-01-03';
const labels = ['Saldo anterior','Entradas','Saídas','Saldo final'];
const flags = {complete:true,source_complete:true,source_revision:'synthetic',source_epoch:1};

async function mock(ctx) {
  const cash = fixture.response('lts_browser_cash_today_v242',{});
  cash.as_of = cash.day.date = today;
  cash.day.position_only = true;
  cash.position_dates = {d0:today,fgts:today,brokerage:today};
  cash.bank_positions = [['Itaú','341',750],['Bradesco','237',200],['C6','336',50]]
    .map(([institution,institution_code,balance])=>({institution,institution_code,balance,as_of:today+'T13:55:00Z'}));
  for (const p of cash.bank_positions) cash.day[p.institution].balance = p.balance;
  await ctx.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), name = path.basename(url.pathname);
    if (url.origin === base) {
      if (req.method()!=='GET' || path.posix.dirname(url.pathname)!=='/releases/'+release ||
          !/^[\w.-]+\.(js|css|html|json|svg|webmanifest|png)$/.test(name)) return route.abort();
      const asset = path.join(__dirname,'..','releases',release,name);
      if (!fs.existsSync(asset)) return route.fulfill({status:404});
      if (!asset.endsWith('.html')) return route.fulfill({path:asset});
      const body=fs.readFileSync(asset,'utf8').replace(/<link rel="preconnect"[^>]*>/g,'');
      return route.fulfill({body,contentType:'text/html;charset=utf-8'});
    }
    if (!url.pathname.startsWith('/rest/v1/rpc/')) return route.abort();
    const send=json=>route.fulfill({json});
    if (name==='lts_browser_cash_today_v242') return send(cash);
    if (name==='lts_browser_product_v1') return send({...flags,ok:true,mvp:{...fixture.product(),flow:{days:[cash.day],events:[]}}});
    if (name==='lts_browser_flow_v242') {
      const result = fixture.response(name,req.postDataJSON()), future = result.flow.current_future;
      for (const day of future.days) {
        for (const p of cash.bank_positions) day[p.institution].balance=p.balance;
        if (day.date<due) continue;
        day.Bradesco.balance=76.55;
        day.Consolidado.bank_balance=876.55;
        Object.assign(day.fix86_columns,{saldo_anterior:876.55,saldo_final:876.55,
          saldo_apos_d0_1:1076.55,saldo_apos_rsu:1376.55,saldo_apos_fgts:1876.55});
        if (day.date!==due) continue;
        day.Bradesco.net=day.Consolidado.economic_net=-123.45;
        Object.assign(day.fix86_columns,{saldo_anterior:1000,saidas:123.45});
        future.events.push({event_date:due,account:'Bradesco',source:'card_invoice',
          source_ref:'Visa Aeternum|2027-01',description:'Visa Aeternum',signed_amount:-123.45});
      }
      return send({...result,...flags});
    }
    return route.fallback();
  });
}

async function verify(browser,width) {
  const h=await setup(browser,width,890,today+'T14:00:00Z');
  h.page.setDefaultTimeout(10000);
  try {
    await mock(h.ctx);
    await h.page.goto(base+'/releases/'+release+'/app.html');
    await h.page.frameLocator('#shell').locator('.v168-dashboard').waitFor();
    const f=h.page.frames().find(frame=>frame.url().includes('/releases/'+release+'/index.html'));
    await f.locator('.v337-bank-list').waitFor();
    assert.match(await f.locator('.v337-bank-list').innerText(),/1\.000,00/);
    await f.locator('#nav [data-v="Fluxo Diário"]:visible,#dx1MobileNav [data-mobile-route="Fluxo Diário"]:visible').click();
    await f.waitForFunction(()=>!FLOWLOADING&&FLOWQ?.from);
    const dueRow=f.locator('#d-'+due);
    const checkLabels=async row=>{
      const values=await row.locator(':scope > .fx87-cell:not(.fx87-date)').evaluateAll(nodes=>nodes.map(n=>({
        role:n.getAttribute('role'), label:n.getAttribute('aria-label'),
        caption:getComputedStyle(n,'::before').content.replace(/["']/g,''),
        fits:n.scrollWidth<=n.clientWidth+2
      })));
      assert.deepEqual(values.map(v=>v.label),labels);
      assert.ok(values.every(v=>v.role==='group'&&v.fits));
      if(width<=820) assert.deepEqual(values.map(v=>v.caption),labels);
      else {
        assert.ok(values.every(v=>v.caption==='none'||v.caption==='normal'));
        assert.deepEqual(await f.locator('.fx87-head.fx87-bank>div').allInnerTexts().then(a=>a.slice(1).map(v=>v.toLowerCase())),
          labels.map(v=>v.toLowerCase()));
      }
    };
    for(const bank of ['Itaú','C6','Bradesco','Consolidado']) {
      await f.locator('[data-a="'+bank+'"]:visible').first().click();
      await f.waitForFunction(value=>ACC===value&&!FLOWLOADING,bank);
      const row=f.locator('#d-'+today);
      if(bank!=='Consolidado') await checkLabels(row);
      if(bank!=='Bradesco'&&bank!=='Consolidado') continue;
      await dueRow.waitFor();
      const button=dueRow.locator('.exp');
      if(await button.getAttribute('aria-expanded')!=='true') await button.click();
      const detail=f.locator('#d-'+due+' + .fx89-details');
      assert.equal(await detail.locator('.fx89-detail-row:visible').filter({hasText:/Aeternum/i}).count(),1);
      assert.match(await detail.innerText(),/123,45/);
      assert.match(await dueRow.locator(':scope > :nth-child(4)').innerText(),/123,45/);
      if(bank==='Bradesco') await checkLabels(dueRow);
      if(process.env.LTS_SCREENSHOTS) await h.page.screenshot({path:path.join(process.env.LTS_SCREENSHOTS,bank+'-'+width+'.png')});
      await button.click();
      assert.equal(await button.getAttribute('aria-expanded'),'false');
      if(bank==='Bradesco') await checkLabels(dueRow);
    }
    assert.deepEqual(h.errors,[]);
    assert.deepEqual(h.writes,[]);
    console.log('Passed',browser.browserType().name(),width);
  } finally {await h.ctx.close();}
}
(async()=>{
  for (const type of [chromium,webkit]) {
    const browser=await type.launch({executablePath:type===chromium?process.env.LTS_TEST_CHROMIUM:webkit.executablePath(),
      proxy:{server:'http://127.0.0.1:1',bypass:'127.0.0.1'}});
    try {for(const width of [320,393,820,821,1366]) await verify(browser,width);}
    finally {await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
