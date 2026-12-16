'use strict';
// In-memory synthetic queues and a standalone launcher with the real two nested frames.
// Exercise the visual viewport reported by iOS without depending on a hardware keyboard.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium, webkit} = require('playwright');
const root = path.resolve(process.env.LTS_PROJECT_ROOT || process.cwd());
const shots = process.env.LTS_CHAT_SCREENSHOTS;
const base = process.env.LTS_BROWSER_BASE = 'http://127.0.0.1:8788';
const {setup} = require(path.join(root, '.github/scripts/lts_v382_browser.cjs'));
const portrait = {width:393,height:852}, landscape = {width:852,height:393};

function latch() {
  let release;
  const promise = new Promise(resolve => {release = resolve;});
  return {promise, release};
}

async function fixture(ctx) {
  const gates = {card:latch(), income:latch(), expense:latch()};
  const blocked = new Set();
  const categories = ['Livros', 'Presentes', 'Alimentação'];
  const queues = {
    card:[{description:'Livraria de teste', account_source:'Cartão fictício', last4:'0000',
      amount:24.98, event_date:'2026-10-28', source_table:'card', source_ref:'card-a',
      series_size:3, source_refs:['card-a','card-b','card-c'], installment_numbers:[1,2,3],
      decision_key:'d-a', raw_hash:'c'.repeat(64)}],
    income:[{description:'Crédito de teste', event_date:'2026-10-28', account:'Conta fictícia',
      source:'open_finance', source_ref:'deposit-a', signed_amount:17.25, editable:true}],
    expense:Array.from({length:8}, (_,i) => ({source_table:'ledger', key:'purchase-'+i,
      source_ref:'purchase-'+i, date:'2026-10-27', description:'Despesa de teste '+i,
      account_source:'Conta fictícia', amount:11.32, question_kind:'classification'}))
  };
  await ctx.route(base+'/**', route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/mobile/current.json')
      return route.fulfill({json:{release:'v532',entry:'../releases/v532/app.html'}});
    const file = pathname === '/mobile/' ? '/mobile/index.html' : pathname;
    const asset = path.join(root, file);
    if (!/^\/(mobile|releases\/v532)\/[\w.-]+\.(html|css|js)$/.test(file) || !fs.existsSync(asset))
      return route.fulfill({status:404});
    if(file.endsWith('/wealth-chat.css')){
      // Simulate WebKit exposing the same insets inside the frames.
      const css=fs.readFileSync(asset,'utf8').replace(/env\(safe-area-inset-(top|bottom)(?:,[^)]*)?\)/g,
        'var(--fixture-inset,0px)');
      return route.fulfill({contentType:'text/css',body:css+'\n@media(orientation:portrait){:root{--fixture-inset:59px}}'});
    }
    return route.fulfill({path:asset});
  });
  const rpc = (name,handler) => ctx.route('**/rpc/'+name, route =>
    handler(route, JSON.parse(route.request().postData()||'{}')));
  await rpc('lts_browser_card_category_options_v226', route =>
    route.fulfill({json:{ok:true,categories,aliases:{}}}));
  await rpc('lts_browser_income_category_v183', (route,args) => {
    assert(!args.p_category, 'preview only');
    return route.fulfill({json:{ok:true,editable:true,token:'preview',options:['Salário','Reembolso']}});
  });
  await rpc('lts_chat_history_v529', route => route.fulfill({json:[]}));
  await rpc('lts_*_review_queue_v*', async (route,args) => {
    const kind = route.request().url().split('_review_queue_')[0].split('_').at(-1);
    if (!(kind in queues)) return route.fallback();
    if (args.p_limit === 25) {
      blocked.add(kind);
      await gates[kind].promise;
    }
    const rows = queues[kind], n = rows.length;
    return route.fulfill({json:{ok:true,from:args.p_from,to:args.p_to,offset:0,next_offset:null,rows,
      row_count:n,matched_count:n,additional_count:n,decision_rows:rows,projection_decisions:[],
      pending_projections:[], category_options:categories,beneficiary_options:['Pessoa fictícia'],
      decision_keys:rows.map(r=>r.decision_key),review_source_refs:rows.map(r=>r.source_ref)}});
  });
  return {blocked, gates, release:() => Object.values(gates).forEach(g=>g.release())};
}

async function launch(page, deepLink) {
  await page.goto(base+'/mobile/'+(deepLink?'?chat=1':''));
  await page.addStyleTag({content:`
    @media(orientation:portrait){:root{--wealth-safe-top:59px;--wealth-safe-bottom:59px}}
    @media(orientation:landscape){:root{--wealth-safe-left:59px;--wealth-safe-right:59px}}`});
  const shell = page.frameLocator('#wealth').frameLocator('#shell');
  await shell.locator('#wealthChatOpen').waitFor();
  await page.locator('#openingStatus').waitFor({state:'hidden'});
  const f = page.frames().find(x=>x.url().includes('/releases/v532/index.html'));
  await f.evaluate(() => {
    window.LTSWealthPush = {status:() => ({enabled:true, label:'Desativar avisos',
      hint:'Este aparelho já confirmou a exibição de avisos.'})};
  });
  if (deepLink) await f.locator('#wealthChat[open]').waitFor();
  else await f.locator('#wealthChatOpen').click();
  return f;
}

// Simulate the top window's visual viewport, leaving both layout viewports unchanged.
async function viewport(page, offsetTop, height, returning=false) {
  await page.evaluate(({offsetTop,height,returning}) => {
    const v = window.visualViewport;
    Object.defineProperties(v, {offsetTop:{value:offsetTop,configurable:true},
      height:{value:height,configurable:true}});
    v.dispatchEvent(new Event('resize'));
    v.dispatchEvent(new Event('scroll'));
    if (returning) {
      const app=document.querySelector('#wealth').contentDocument.querySelector('#shell').contentWindow;
      for (const w of [window,app]){
        w.dispatchEvent(new w.Event('pageshow'));
        w.document.dispatchEvent(new w.Event('visibilitychange'));
      }
    }
  }, {offsetTop,height,returning});
  await page.waitForTimeout(240);
}

async function test(browser, mode) {
  const {ctx, page, errors, writes} = await setup(browser,portrait.width,portrait.height);
  const queues = await fixture(ctx);
  const tag = browser.browserType().name()+'-'+mode;
  const capture = async step => {
    if(shots)await page.screenshot({path:path.join(shots,tag+'-'+step+'.png')});
  };
  try {
    const f = await launch(page,mode==='income');
    page.setDefaultTimeout(5000);
    const chat=f.locator('#wealthChat'), q=chat.locator('.wc-question:visible');
    const input=chat.locator('.wc-search'), send=chat.locator('.wc-form button');
    const confirm=chat.locator('.wc-edit .wc-primary');
    const ready=() => chat.locator('.wc-form button:enabled').waitFor();
    const info=async () => {
      assert.equal(await q.locator('strong').textContent(),'Livraria de teste');
      assert.match(await q.locator('.wc-info').textContent(), /28\/10\/2026.*0000.*R\$\s*24,98.*por parcela/);
      assert.match(await q.innerText(), /3 parcelas/);
    };
    // A CSS-visible control can be fully clipped by either ancestor frame.
    async function inside(step, top, bottom, fields=[], full=true) {
      await capture(step);
      const rect=await chat.boundingBox(), screen=page.viewportSize();
      assert(rect && rect.y>=top-1 && rect.y+rect.height<=bottom+1 &&
        (!full || rect.height>=bottom-top-2),step+' '+JSON.stringify(rect)+' outside '+top+'..'+bottom);
      for(const el of [chat.locator('.wc-close'),input,send,...fields]){
        const b=await el.boundingBox();
        assert(b && b.y>=top-1 && b.y+b.height<=bottom+1 && b.x>=0 && b.x+b.width<=screen.width+1,
          step+' '+el+' '+JSON.stringify(b));
        assert(await el.evaluate(e=>{
          const b=e.getBoundingClientRect();
          return e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
        }),step+' occluded '+el);
      }
      assert(await chat.evaluate(el => el.scrollWidth<=el.clientWidth+1 &&
        el.querySelector('.wc-log').clientHeight>85 &&
        [...el.querySelectorAll('.wc-warning')].every(n=>n.offsetHeight<innerHeight/3)));
      assert.doesNotMatch(await chat.innerText(), /rpc|payload|backend|source_ref|raw_hash|sqlstate|_v\d{3}|preview/i);
    }

    if(mode==='layout'){
      // Return from another app before the first question has loaded. A stale
      // offset must neither displace the chat nor hide the shop or reply box.
      await viewport(page,337,515,true);
      queues.gates.card.release();
      await page.waitForTimeout(150);
      queues.release();
      await q.filter({hasText:'Livraria de teste'}).waitFor();
      await chat.locator('.wc-item').nth(9).waitFor({state:'attached'});
      await ready();
      const details = [q.locator('strong'),q.locator('.wc-info'),q.locator('.wc-prompt')];
      await info();
      await inside('return',59,793,details);
      await viewport(page,337,397,true);
      await inside('reduced',59,793,details);
      await chat.locator('.wc-close').click();
      await chat.waitFor({state:'hidden'});
      await viewport(page,0,852);
      await f.locator('#wealthChatOpen').click();
      await q.waitFor();
      await ready();
      await inside('reopen',59,793,details);
      assert.equal(await chat.locator('.wc-log').evaluate(el=>el.scrollTop),0);
      // Insets already belong to the outer launcher. Check the nested frame
      // does not add a second strip above the title and beneath the form.
      assert(await chat.locator('.wc-bar').evaluate(el=>parseFloat(getComputedStyle(el).paddingTop)<30));
      assert(await chat.locator('.wc-form').evaluate(el=>parseFloat(getComputedStyle(el).paddingBottom)<30));
      await chat.locator('.wc-show-queue').click();
      const log=chat.locator('.wc-log');
      assert(await log.evaluate(el=>el.scrollHeight>el.clientHeight));
      await log.evaluate(el=>{el.scrollTop=0;});
      await inside('queue',59,793,[chat.locator('.wc-item').first()]);
      await chat.locator('.wc-show-queue').click();
      await page.setViewportSize(landscape);
      await viewport(page,0,landscape.height);
      await inside('landscape',0,landscape.height,[],false);
      await page.setViewportSize(portrait);
      await viewport(page,0,portrait.height);
      await inside('portrait',59,793,details);
      await input.focus();
      await viewport(page,0,515);
      await inside('keyboard',59,515,[q.locator('strong'),q.locator('.wc-info')]);
      await input.fill('Livros');
      await viewport(page,337,515);
      await inside('keyboard-pan',337,793,[chat.locator('.wc-choice').first()]);
      // Leave with the keyboard up. A delayed viewport reset must not keep
      // the compact layout after the app is foregrounded.
      await f.evaluate(() => {
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.hidden;
      });
      await viewport(page,337,515,true);
      await inside('foreground',59,793,details);
      assert.equal(await input.inputValue(),'Livros');
      await viewport(page,0,852);
      await inside('restored',59,793,details);
      await send.click();
      await confirm.waitFor();
      await inside('confirmation',59,793,[confirm]);
      assert(await confirm.isEnabled());
      assert.equal(await chat.locator('[name=category]').inputValue(),'Livros');
    } else {
      const limit = performance.now()+4000;
      while(queues.blocked.size<3 && performance.now()<limit)await page.waitForTimeout(25);
      assert.equal(queues.blocked.size,3,'all chat queues in flight');
      const isCard=mode==='card', draft=isCard?'Livros':'Salário';
      await input.fill(draft);
      // All three arrive after the former one-shot 850 ms timer.
      await page.waitForTimeout(1000);
      assert.equal(await q.count(),0);
      const start = performance.now();
      queues.gates[mode].release();
      await q.filter({hasText:isCard?'Livraria de teste':'Crédito de teste'}).waitFor({timeout:1800});
      await chat.locator('.wc-choice').first().waitFor();
      await ready();
      const elapsed = Math.round(performance.now()-start);
      assert(elapsed<1800, 'first usable question took '+elapsed+' ms after first reply');
      assert.equal(await input.inputValue(),draft);
      await inside('partial',59,793);
      await send.click();
      await confirm.waitFor();
      assert(await confirm.isEnabled());
      queues.release();
      await chat.locator('.wc-item').nth(9).waitFor({state:'attached'});
      assert.equal(await q.locator('strong').textContent(),isCard?'Livraria de teste':'Crédito de teste');
      assert.equal(await chat.locator('.wc-item strong').first().textContent(),await q.locator('strong').textContent());
      assert.equal(await chat.locator('[name=category]').inputValue(),draft);
      await inside('complete',59,793,[confirm]);
      console.log(tag,'first question after reply',elapsed+'ms');
    }
    assert.deepEqual([errors,writes],[[],[]]);
    console.log(tag,'PASS');
  } catch(e) {
    await capture('failure');
    console.error(tag,errors,writes);
    throw e;
  } finally { queues.release();await ctx.close(); }
}

(async () => {
  if (shots) fs.mkdirSync(shots,{recursive:true});
  const binary = path.join(root,'chrome-test');
  const executablePath = process.env.LTS_CHROME_BIN || (fs.existsSync(binary)?binary:undefined);
  const engines = process.env.LTS_CHAT_BROWSERS?.split(',') || (executablePath?['chromium']:['chromium','webkit']);
  for(const name of engines){
    const engine={chromium,webkit}[name];
    const browser=await engine.launch({executablePath:name==='chromium'?executablePath:undefined,
      proxy:{server:'http://127.0.0.1:1',bypass:'127.0.0.1'}});
    try {
      for(const mode of process.env.LTS_CHAT_MODES?.split(',') || ['layout','card','income'])
        await test(browser,mode);
    } finally {await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
