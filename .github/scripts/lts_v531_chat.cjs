'use strict';
// Exercise the entire application with an isolated browser and fictional data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium, webkit} = require('playwright');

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
    card: [],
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
    let rows = queues[kind];
    if (kind === 'expense' && args.p_limit === 25 && blocked) {
      affected++;
      await gate;
      if (mode === 'failed') return route.fulfill({status:503,json:{message:'SQLSTATE FAKE_RPC_ERROR'}});
      if (mode === 'empty') rows = [];
    }
    const n = rows.length;
    await route.fulfill({json:{
      ok:true, from:args.p_from, to:args.p_to, offset:0, next_offset:null, rows,
      row_count:n, matched_count:n, additional_count:n, decision_rows:rows,
      category_options:categories, beneficiary_options:['Pessoa Alfa'],
      projection_decisions:[], pending_projections:[], decision_keys:[], review_source_refs:[]
    }});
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
    const choices = chat.locator('.wc-choice:visible');
    const submit = chat.locator('.wc-form button');
    const confirm = chat.locator('.wc-edit .wc-primary');
    const waitReady = () => submit.and(chat.locator(':enabled')).waitFor();
    const settled = () => f.waitForFunction(() => {
      const label = document.querySelector('#wealthChat .wc-bar span')?.textContent;
      return label && !/Conferindo|Tentando/.test(label);
    });
    const ask = async text => {await search.fill(text);await submit.click();await waitReady();};
    const audit = async step => {
      assert.doesNotMatch(await chat.innerText(), /rpc|payload|backend|source_ref|raw_hash|sqlstate|_v\d{3}|sample-preview/i);
      assert(await chat.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
        [...el.querySelectorAll('.wc-warning')].every(x => x.offsetHeight < innerHeight/3)));
      if (shots) await page.screenshot({path:path.join(shots, [mode,width,step].join('-')+'.png')});
    };
    await f.locator('#wealthChatOpen').click();
    await waitReady();
    await question.filter({hasText:'Crédito de teste'}).waitFor();
    assert.match(await question.innerText(), /28\/10/);
    assert.match(await question.innerText(), /17,25/);
    assert.equal(await chat.locator('.wc-item:visible').count(), 0);
    await audit('opening');
    await chat.locator('.wc-skip').click();
    await question.filter({hasText:'Compra de teste'}).waitFor();
    await chat.locator('.wc-show-queue').click();
    const items = chat.locator('.wc-item:visible');
    assert.equal(await items.count(), 2);
    await audit('list');
    await items.filter({hasText:'Crédito de teste'}).click();
    await question.filter({hasText:'Crédito de teste'}).waitFor();
    await waitReady();
    await search.fill('reem');
    await choices.nth(1).waitFor();
    assert.equal(await choices.count(), 2);
    await audit('search');
    await submit.click();
    await waitReady();
    assert.equal(await confirm.and(chat.locator(':enabled')).count(), 0, 'ambiguous input is not actionable');
    await search.fill('SALAR');
    await choices.filter({hasText:'Salário'}).click();
    await waitReady();
    await confirm.waitFor();
    assert.equal(await chat.locator('[name=category]').inputValue(), 'Salário');
    assert.equal(log.length, 0);
    await audit('preview');
    await confirm.evaluate(el => {el.click();el.click();});
    // Withhold the next expense response. Receipt and next question must still appear.
    await chat.locator('.wc-receipt').filter({hasText:'Salário'}).waitFor();
    await question.filter({hasText:'Compra de teste'}).waitFor();
    assert.equal(log.length, 1);
    assert.equal(log[0].p_source_ref, 'deposit-a');
    assert.equal(log[0].p_category, 'Salário');
    assert.equal(log[0].p_expected, 'sample-preview');
    await audit('loading');
    release();
    await waitReady();
    await settled();
    assert(affected > 0, 'refresh after saving');
    if (mode !== 'normal') {
      await chat.locator('.wc-warning:visible').first().waitFor();
      assert(affected >= 2, 'a second read attempted to recover the missing queue');
      assert.doesNotMatch(await chat.innerText(), /nenhuma (classificação|pendência)|tudo em dia/i);
      await audit('partial');
    }
    assert.match(await question.innerText(), /Compra de teste/);
    assert.match(await question.innerText(), /13,32/);
    assert.equal(await chat.locator('.wc-item').filter({hasText:'Crédito de teste'}).count(), 0);
    blocked = false;
    if (mode !== 'normal') {
      await chat.locator('.wc-bar button').first().click();
      await waitReady();
      await settled();
      assert.equal(await chat.locator('.wc-warning').count(), 0);
    }
    await search.fill('alimenta');
    await choices.filter({hasText:'Alimentação'}).click();
    await waitReady();
    assert.equal(await chat.locator('[name=category]').inputValue(), 'Alimentação');
    assert.equal(log.length, 1);
    if (mode === 'normal') {
      // The product lifecycle closes all open dialogs before the next paint.
      // Only the same signed-in session may resume this turn, without submitting.
      await f.evaluate(() => {window.sampleProduct = D; bootProductUnavailableV415();});
      await chat.waitFor({state:'detached'});
      await f.evaluate(async () => {
        await bootInstallProductV415({mvp:window.sampleProduct});
        delete window.sampleProduct;
      });
      await chat.waitFor({timeout:4000});
      await question.filter({hasText:'Compra de teste'}).waitFor();
      await settled();
      assert.equal(await chat.locator('[name=category]').inputValue(), 'Alimentação');
      assert.equal(log.length, 1);
      await audit('resumed');
    }
    queues.expense[0].amount = 25.39;
    await confirm.click();
    await waitReady();
    await question.filter({hasText:'25,39'}).waitFor();
    assert.equal(log.length, 1, 'changed source cannot be saved from the old draft');
    await ask('alimentacao');
    assert.equal(log.length, 1, 'text alone must only preview');
    await ask('confirmo');
    assert.equal(log.length, 2);
    assert.equal(log[1].p_source_ref, 'purchase-a');
    assert.equal(log[1].p_category_label, 'Alimentação');
    await settled();
    assert.equal(await question.count(), 0);
    assert.match(await chat.locator('.wc-queue').innerText(), /não há outras|nenhuma pendência|tudo em dia/i);
    await audit('empty');
    assert.deepEqual([errors, writes], [[], []]);
    console.log(width, mode, 'PASS');
  } finally {release(); await ctx.close();}
}

(async () => {
  if (shots) fs.mkdirSync(shots, {recursive:true});
  const binary = path.join(root, 'chrome-test');
  const engine = process.env.LTS_CHAT_ENGINE === 'webkit' ? webkit : chromium;
  const browser = await engine.launch(engine === webkit ? {} : {
    executablePath:process.env.LTS_CHROME_BIN || (fs.existsSync(binary) ? binary : undefined),
    proxy:{server:'http://127.0.0.1:1',bypass:'127.0.0.1'}
  });
  try {
    for (const mode of ['normal', 'failed', 'empty'])
      await Promise.all([390,1366].map(width => test(browser, width, mode)));
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});
