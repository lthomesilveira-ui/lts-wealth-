'use strict';
// Exercise the entire application with an isolated browser and fictional data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.resolve(process.env.LTS_PROJECT_ROOT || process.cwd());
const shots = process.env.LTS_CHAT_SCREENSHOTS;
const base = process.env.LTS_BROWSER_BASE = 'http://127.0.0.1:8788';
const {setup} = require(path.join(root, '.github/scripts/lts_v382_browser.cjs'));

async function test(browser, width, mode) {
  const {ctx, page, errors, writes} = await setup(browser, width, 820);
  const log = [], history = [];
  const categories = ['Alimentação', 'Livros', 'Presentes'];
  const incomeOptions = ['Reembolso', 'Reembolso de viagem', 'Salário'];
  const queues = {
    card: Array.from({length:4},(_,i)=>({source_table:'card',source_ref:'card-'+i,
      source_refs:['card-'+i],decision_key:'decision-'+i,raw_hash:'c'.repeat(64),event_date:'2026-10-28',
      account_source:'Cartão de teste',description:'Compra fictícia '+i,amount:25+i,series_size:1})),
    income: [{source:'open_finance', source_ref:'deposit-a', description:'Crédito de teste',
      event_date:'2026-10-28', account:'Conta de teste', signed_amount:17.25, editable:true}],
    expense: [{source_table:'ledger', key:'purchase-a', source_ref:'purchase-a',
      date:'2026-10-27', description:'Compra de teste', account_source:'Conta de teste',
      amount:13.32, question_kind:'classification'}]
  };
  let blocked = false, affected = 0, release;
  const gate = new Promise(resolve => {release = resolve;});
  await ctx.route(base+'/**', route => {
    const file = path.basename(new URL(route.request().url()).pathname);
    const asset = path.join(root, 'releases/v531', file);
    if (!/^[a-zA-Z0-9._-]+\.(css|js|html)$/.test(file) || !fs.existsSync(asset))
      return route.fulfill({status:404});
    return route.fulfill({path:asset});
  });
  const rpc = (name, handler) => ctx.route('**/rpc/'+name, route => handler(route, route.request().postDataJSON()));
  await rpc('lts_browser_card_category_options_v226', route =>
    route.fulfill({json:{ok:true, categories, aliases:{}}}));
  await rpc('lts_*_review_queue_v*', async (route, args) => {
    const kind = route.request().url().split('_review_queue_')[0].split('_').at(-1);
    if (!(kind in queues)) return route.fallback();
    const rows=queues[kind];
    if (kind !== 'card' && args.p_limit === 25 && blocked) {
      affected++;
      if(mode==='blocked')await gate;
      else return route.fulfill({status:500,json:{message:'Temporary',code:'55000'}});
    }
    const n = rows.length;
    await route.fulfill({json:{
      ok:true, from:args.p_from, to:args.p_to, offset:0, next_offset:null, rows,
      row_count:n, matched_count:n, additional_count:n, decision_rows:rows,
      category_options:categories, beneficiary_options:['Pessoa Alfa'],
      projection_decisions:[{event_date:'2026-10-27',account:'Banco de teste',source_ref:'pred',signed_amount:-12,description:'Previsão de teste'}], 
      pending_projections:[], decision_keys:rows.map(r=>r.decision_key), review_source_refs:rows.map(r=>r.source_ref)
    }});
  });
  await rpc('lts_browser_card_review_save_v312', (route,args) => {
    log.push(args);queues.card=queues.card.filter(row=>row.source_ref!==args.p_source_id);
    return route.fulfill({json:{ok:true}});
  });
  await rpc('lts_browser_income_category_v183', (route,args) => {
    if (args.p_category) {
      log.push(args);
      queues.income = [];
      blocked = true;
    }
    return route.fulfill({json:{ok:true, editable:true, token:'sample-preview',
      options:incomeOptions, saved:Boolean(args.p_category)}});
  });
  await rpc('lts_browser_expense_review_decision_v229', (route,args) => {
    log.push(args);
    queues.expense = [];
    return route.fulfill({json:{ok:true}});
  });
  await rpc('lts_chat_history_v529', (route,args) => {
    if (args.p_append) history.push(...args.p_append);
    return route.fulfill({json:history});
  });
  try {
    await page.goto(base+'/releases/v531/app.html');
    const f = page.frames().find(x=>x.url().includes('index.html'));
    await f.waitForFunction(() => window.__LTS_V312_CARD_REVIEW?.commit && D && !N.classList.contains('hidden'));
    await f.evaluate(() => {window.LTSWealthPush = {status:() => ({enabled:true, label:'Desativar avisos'})};});
    page.setDefaultTimeout(12000);
    const chat = f.locator('#wealthChat');
    const question = chat.locator('.wc-question:visible');
    const search = chat.locator('input.wc-search');
    const submit = chat.locator('.wc-form button');
    const confirm = chat.locator('.wc-edit .wc-primary');
    const waitReady = () => submit.and(chat.locator(':enabled')).waitFor();
    const ask = async text => {await search.fill(text);await submit.click();await waitReady();};
    const audit = async step => {
      assert.doesNotMatch(await chat.innerText(), /rpc|payload|backend|source_ref|raw_hash|sqlstate|_v\d{3}|sample-preview/i);
      assert(await chat.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
        [...el.querySelectorAll('.wc-warning')].every(x => x.offsetHeight < innerHeight/3)));
      if (shots) await page.screenshot({path:path.join(shots, [mode,width,step].join('-')+'.png')});
    };
    await f.locator('#wealthChatOpen').click();
    await waitReady();
    await question.filter({hasText:'Compra fictícia 0'}).waitFor();
    await chat.locator('.wc-item').nth(6).waitFor({state:'attached'});
    await ask('5: Salario');
    await confirm.waitFor();
    await confirm.click();
    await chat.locator('.wc-receipt').filter({hasText:'Salário'}).waitFor();
    await question.filter({hasText:'Compra de teste'}).waitFor();
    assert.equal(log.length,1);
    await audit('after-income');
    await chat.locator('.wc-show-queue').click();
    assert.equal(await chat.locator('.wc-item:visible').count(),6);
    await chat.locator('.wc-item:visible').first().click();
    await question.filter({hasText:'Compra fictícia 0'}).waitFor();
    await search.fill('alim');
    await chat.locator('.wc-choice').first().click();
    await confirm.waitFor();
    if(mode==='transient')await chat.locator('.wc-warning').waitFor();
    assert(affected>0);
    await confirm.evaluate(b=>{b.click();b.click()});
    await question.filter({hasText:'Compra fictícia 1'}).waitFor();
    assert.equal(log.length,2);
    assert.equal(log[1].p_category,'Alimentação');
    assert.equal(await chat.locator('.wc-item').count(),5);
    await ask('presentes');
    await confirm.waitFor();
    await f.evaluate(()=>{window.lastData=D;D=null;N.classList.add('hidden');bootPhase('preparing',true)});
    await chat.waitFor({state:'detached'});
    assert.equal(await f.locator('#wealthChatOpen').count(),0);
    await f.evaluate(()=>{D=window.lastData;bootPhase('ready');N.classList.remove('hidden')});
    await question.filter({hasText:'Compra fictícia 1'}).waitFor();
    assert.equal(await chat.locator('[name=category]').inputValue(),'Presentes');
    assert.equal(await chat.locator('.wc-receipt').count(),2);
    await audit('recovered');
    assert.equal(log.length,2);
    await f.evaluate(()=>{D=null;N.classList.add('hidden');bootPhase('preparing',true)});
    await chat.waitFor({state:'detached'});
    await f.evaluate(()=>{BOOT.generation++;D=window.lastData;bootPhase('ready');N.classList.remove('hidden')});
    await f.locator('#wealthChatOpen').waitFor();
    assert.equal(await chat.count(),0,'another session never reopens a previous chat');
    assert.deepEqual([errors,writes],[[],[]]);
    console.log(width, mode,'PASS');
  } finally {release(); await ctx.close();}
}

(async () => {
  if (shots) fs.mkdirSync(shots, {recursive:true});
  const binary = path.join(root, 'chrome-test');
  const browser = await chromium.launch({
    executablePath:process.env.LTS_CHROME_BIN || (fs.existsSync(binary) ? binary : undefined),
    proxy:{server:'http://127.0.0.1:1',bypass:'127.0.0.1'}
  });
  try {
    for (const mode of ['transient','blocked'])
      await Promise.all([390,1366].map(width => test(browser, width, mode)));
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});
