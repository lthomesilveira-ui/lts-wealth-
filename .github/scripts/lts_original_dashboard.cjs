'use strict';
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const {setup} = require('./lts_v382_browser.cjs');
const {product, response} = require('./lts_v379_fixtures.cjs');
const release = require('../../mobile/current.json').release;
const base = process.env.LTS_BROWSER_BASE || 'http://127.0.0.1:8788';

async function chart(browser, width, reference) {
  const {page, ctx, errors} = await setup(browser, width, 844);
  const flags = {complete:true, source_complete:true, source_epoch:1, source_revision:'fixture-complete'};
  await ctx.route(/\/rpc\/lts_browser_(?:product_v1|open_v556)$/, route => route.fulfill({json:{ok:true, mvp:product(), ...flags}}));
  await ctx.route('**/rpc/lts_browser_flow_v242', route => {
    const args = route.request().postDataJSON();
    return route.fulfill({json:{...response('lts_browser_flow_v242', args), ...flags}});
  });
  try {
    const version = reference ? 'v513' : release;
    await page.goto(base + (reference ? '/releases/v513/app.html' : '/mobile/?source=home-screen'), {waitUntil:'domcontentloaded'});
    const shell = reference ? page.frameLocator('#shell') : page.frameLocator('#wealth').frameLocator('#shell');
    const svg = shell.locator('.v168-chart svg[data-v244-rows]');
    await svg.waitFor({state:'visible'});
    const frame = page.frames().find(f => new URL(f.url()).pathname.endsWith('/releases/'+version+'/index.html'));
    assert(frame);
    await frame.locator('#v337Overview .v393-stages').waitFor();
    await page.waitForLoadState("networkidle");
    const before = await svg.evaluate(el => ({
      visible:el.getBoundingClientRect().height > 0 && !el.closest('details:not([open])'),
      belowSummary:Boolean(document.querySelector('#v337Overview').compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING),
      legends:[...el.parentElement.querySelectorAll('.v168-legend span')].map(s=>s.textContent.trim()),
      paths:[...el.querySelectorAll('path')].map(p=>[p.getAttribute('class'),p.getAttribute('d')]),
      filter:document.getElementById('v242ChartYear').value,
      viewport:document.documentElement.scrollWidth<=innerWidth+2,
      substitute:!!document.querySelector('#ltsBankProjection')
    }));
    assert(before.visible && before.belowSummary && before.viewport && !before.substitute, JSON.stringify({...before, paths:before.paths.map(x=>x[0])}));
    assert.deepEqual(before.legends,['Caixa e aplicações','Com ações','Com FGTS']);
    assert.deepEqual(before.paths.map(([name])=>name),['base','vested','fgts']);
    assert(before.paths.every(([,value])=>value && value.includes('C')));
    await frame.locator('#v242ChartYear').selectOption('2026');
    await frame.waitForFunction(()=>JSON.parse(document.querySelector('svg[data-v244-rows]').dataset.v244Rows).every(r=>r.date.startsWith('2026-')));
    await svg.focus();
    await svg.press('End');
    await frame.locator('#v244-chart-values[data-date="2026-12-31"]').waitFor();
    assert.deepEqual(errors,[]);
    return before;
  } finally { await ctx.close(); }
}
(async()=>{
  for(const engine of process.env.LTS_TEST_CHROMIUM?[chromium]:[chromium,webkit]){
    const browser=await engine.launch(process.env.LTS_TEST_CHROMIUM?{executablePath:process.env.LTS_TEST_CHROMIUM}:{});
    try {
      for(const width of [393,1366]){
        const original=await chart(browser,width,true);
        assert.deepEqual(await chart(browser,width,false),original);
        console.log(engine.name(),width,'matches original open chart, values, curves, filters and inspection');
      }
    } finally { await browser.close(); }
  }
})().catch(error=>{console.error(error);process.exitCode=1});
