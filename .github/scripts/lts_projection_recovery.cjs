'use strict';
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const {setup} = require('./lts_v382_browser.cjs');
const {policy} = require('./lts_v412_projection_fixtures.cjs');
const {product} = require('./lts_v379_fixtures.cjs');
const release = require('../../mobile/current.json').release;
const base = process.env.LTS_BROWSER_BASE || 'http://127.0.0.1:8788';

async function check(browser, width, scenario) {
  const {ctx,page} = await setup(browser,width,844);
  let reads = 0, writes = 0, releasePolicy;
  const held = new Promise(resolve => {releasePolicy = resolve;});
  await ctx.route(/\/rpc\/lts_browser_(?:product_v1|open_v556)$/, r=>r.fulfill({json:{ok:true,mvp:product()}}));
  await ctx.route('**/rpc/lts_browser_projection_refresh_v412', r=>{writes++;return r.abort();});
  await ctx.route('**/rpc/lts_browser_projection_policy_v412', async r=>{
    reads++;
    if (scenario === 'invalid') return r.fulfill({json:{version:'invalid'}});
    if (scenario === 'outage') {
      if (reads <= 4) return r.fulfill({status:503,json:{message:'Temporarily unavailable'}});
      return r.fulfill({json:policy()});
    }
    if (reads===1) return r.fulfill({status:503,json:{message:'Temporarily unavailable'}});
    if (reads===2) return r.abort('connectionreset');
    await held;
    return r.fulfill({json:policy()});
  });
  try {
    await page.goto(base+'/mobile/?source=home-screen',{waitUntil:'domcontentloaded'});
    const ui=page.frameLocator('#wealth').frameLocator('#shell');
    await ui.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
    const frame=page.frames().find(f=>f.url().includes('/releases/'+release+'/index.html'));
    if(scenario === 'invalid'){
      await ui.locator('[data-v412-policy="dashboard-warning"]').waitFor();
      await frame.waitForFunction(()=>document.querySelector('#ltsScreenStatus')?.textContent.includes('parcial'));
      assert.equal(reads,1);
    } else if (scenario === 'outage') {
      await ui.locator('[data-v412-policy="dashboard-warning"]').waitFor({timeout:55000});
      assert.equal(reads,4);
      assert.doesNotMatch(await ui.locator('#ltsScreenStatus').innerText(),/pronto para análise/);
      await frame.waitForFunction(()=>window.__LTS_V412_PROJECTION?.status==='ready',null,{timeout:60000});
      assert.equal(reads,5);
      assert.equal(await ui.locator('[data-v412-policy="dashboard-warning"]').count(),0);
      await ui.locator('svg[data-v244-rows]').waitFor();
    } else {
      await frame.waitForFunction(()=>window.__LTS_V412_PROJECTION?.status==='loading');
      assert.doesNotMatch(await ui.locator('#ltsScreenStatus').innerText(),/pronto para análise/);
      releasePolicy();
      await frame.waitForFunction(()=>window.__LTS_V412_PROJECTION?.status==='ready');
      assert(reads>=3);
      await ui.locator('svg[data-v244-rows]').waitFor();
      assert.equal(await ui.locator('[data-v412-policy="dashboard-warning"]').count(),0);
    }
    assert.equal(writes,0);
    console.log(browser.browserType().name(),width,scenario);
  } catch(error) {
    console.error(JSON.stringify({scenario,width,reads,writes,states:await Promise.all(page.frames().map(async f=>({url:f.url(),projection:await f.evaluate(()=>window.__LTS_V412_PROJECTION).catch(()=>null)})))}));
    throw error;
  } finally {releasePolicy(); await ctx.close();}
}
(async()=>{
  for(const type of process.env.LTS_TEST_CHROMIUM?[chromium]:[chromium,webkit]){
    const browser=await type.launch(process.env.LTS_TEST_CHROMIUM?{executablePath:process.env.LTS_TEST_CHROMIUM}:{});
    try {
      for(const width of [393,1366]) {
        for(const scenario of ['interrupted','invalid']) await check(browser,width,scenario);
      }
      await check(browser,393,'outage');
    }
    finally {await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
