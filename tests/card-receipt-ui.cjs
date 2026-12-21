'use strict';
// Synthetic observations only. The shared setup blocks every unhandled external request.
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const {setup} = require('../.github/scripts/lts_v382_browser.cjs');
const {quietPlanning, checkCount} = require('../.github/scripts/lts_decisions.cjs');
const base = process.env.LTS_BROWSER_BASE || 'http://127.0.0.1:8788';
const release = process.env.LTS_TEST_RELEASE || require('../mobile/current.json').release;

async function verify(engine, width) {
  const browser = await engine.launch();
  const {ctx, page, errors, writes} = await setup(browser, width, 844);
  let frame, unblock;
  const barrier = new Promise(resolve => { unblock = resolve; });
  const submissions = [];
  const card = {
    source_ref:'card-test', source_refs:['card-test'], decision_key:'source:card-test',
    event_date:'2026-10-29', description:'Livraria de teste', amount:47.35, currency:'BRL',
    raw_hash:'c'.repeat(64), account_source:'Cartão de teste', series_size:1
  };
  const expense = {
    key:'expense-test', source_ref:'bank-test', source_table:'lts_open_finance_staging',
    date:'2026-10-28', description:'Despesa independente', amount:19.20,
    account_source:'Conta de teste', question_kind:'classification'
  };
  const categories = ['Presentes','Lazer'];
  const expected = {p_source_id:card.source_ref, p_expected_raw_hash:card.raw_hash,
    p_category:'Presentes', p_beneficiary:'Lucas'};
  const mismatches = [{source_id:'another-card'}, {category:'Lazer'}, {beneficiary:'Benjamin'}];
  let saved = false, failRead = true, failedReads = 0, quick = false, quickAttempts = 0;
  try {
    await quietPlanning(ctx);
    await ctx.route('**/rpc/lts_browser_card_category_options_v226', r =>
      r.fulfill({json:{ok:true, categories, aliases:{}}}));
    await ctx.route('**/rpc/lts_browser_expense_review_queue_v229', r => {
      const args = r.request().postDataJSON();
      return r.fulfill({json:{ok:true, from:args.p_from, to:args.p_to, offset:0, next_offset:null,
        rows:quick?[]:[expense], decision_rows:quick?[]:[expense], row_count:quick?0:1, matched_count:quick?0:1,
        projection_decisions:[], pending_projections:[], category_options:categories}});
    });
    await ctx.route('**/rpc/lts_browser_card_review_queue_v312', async r => {
      if (saved && failRead) {
        // The receipt and removal of the last row must not depend on a successful reread.
        await barrier;
        failedReads++;
        return r.fulfill({status:400, json:{message:'Unavailable'}});
      }
      const rows = saved ? [] : [quick ? {...card,source_ref:'one',source_refs:['one'],decision_key:'single',description:'Última compra',suggestion:{category:'Lazer',basis:'merchant_history'}} : card];
      return r.fulfill({json:{ok:true, offset:0, next_offset:null, rows, row_count:rows.length,
        matched_count:rows.length, additional_count:rows.length, category_options:categories,
        decision_keys:rows.map(x=>x.decision_key), review_source_refs:rows.map(x=>x.source_ref)}});
    });
    await ctx.route('**/rpc/lts_browser_card_review_save_v312', async r => {
      const args = r.request().postDataJSON();
      if (quick) {
        assert.equal(args.p_source_id,'one');
        assert.equal(args.p_category,'Lazer');
        assert.equal(args.p_beneficiary,null);
        quickAttempts++;
        if (quickAttempts === 1) return r.fulfill({json:{ok:true}});
        saved = true;
        return r.fulfill({json:{ok:true,source_id:'one',category:'Lazer',already_classified:true}});
      }
      submissions.push(args);
      const mismatch = mismatches[submissions.length - 1];
      await new Promise(resolve=>setTimeout(resolve, 120));
      if (!mismatch) saved = true;
      return r.fulfill({json:{ok:true, source_id:args.p_source_id, category:args.p_category,
        beneficiary:args.p_beneficiary, financial_effect:'none', ...mismatch}});
    });

    await page.goto(base+'/releases/'+release+'/app.html');
    frame = page.frames().find(f=>f.url().includes('/'+release+'/index.html'));
    await frame.locator('.v168-dashboard').first().waitFor();
    await frame.locator('#nav [data-v="Atualizações"]:visible,#dx1MobileNav [data-mobile-route="Atualizações"]:visible').first().click();
    await checkCount(frame, 2);
    await page.waitForLoadState('networkidle');
    const other = frame.locator('[data-v181-review-key="expense-test"] [data-v181-category]');
    await other.selectOption('Lazer');
    const row = frame.locator('.lts-card-review-row').filter({hasText:card.description});
    await row.locator('[data-v312-review]').click();
    const dialog = frame.locator('#v312CardDialog[open]');
    const category = dialog.locator('select[name=category]');
    const person = dialog.locator('select[name=beneficiary]');
    const submit = dialog.locator('button[type=submit]');
    const receipt = frame.locator('[data-section="decisions"] [data-card-receipt][role=status]');
    await category.selectOption(expected.p_category);
    await person.selectOption(expected.p_beneficiary);
    assert.equal(submissions.length, 0);
    for (const [index, mismatch] of mismatches.entries()) {
      const response = page.waitForResponse(r=>r.url().endsWith('/rpc/lts_browser_card_review_save_v312'));
      await submit.click();
      await response;
      await dialog.getByText(/Não foi possível confirmar/i).waitFor();
      assert.equal(await category.inputValue(), expected.p_category);
      assert.equal(await person.inputValue(), expected.p_beneficiary);
      assert.equal(await receipt.count(), 0, JSON.stringify(mismatch));
      assert.equal(await row.count(), 1);
      assert.equal(submissions.length, index + 1);
      assert.deepEqual(submissions[index], expected);
    }

    async function verifyReceipt() {
      await receipt.waitFor();
      const message = await receipt.innerText();
      for (const text of ['Classificação salva', card.description, '47,35', expected.p_category]) {
        assert.ok(message.includes(text), message);
      }
      assert.equal(await row.count(), 0);
      assert.equal(await other.inputValue(), 'Lazer');
      assert.equal(submissions.length, mismatches.length + 1, 'one submission per confirmation');
      assert.deepEqual(submissions.at(-1), expected);
    }
    await submit.evaluate(button=>{button.click();button.click();});
    await dialog.waitFor({state:'detached'});
    await verifyReceipt();
    unblock();
    const retry = frame.locator('[data-v312-retry]');
    await retry.waitFor();
    assert.ok(failedReads > 0);
    await checkCount(frame, 1, true);
    await verifyReceipt();
    assert.ok(await frame.evaluate(()=>document.scrollingElement.scrollWidth<=innerWidth+2));
    if (process.env.LTS_SCREENSHOTS) {
      await receipt.scrollIntoViewIfNeeded();
      await page.screenshot({scale:'css', path:process.env.LTS_SCREENSHOTS+'/card-receipt-'+width+'.png'});
    }
    failRead = false;
    await retry.click();
    await checkCount(frame, 1);
    await verifyReceipt();
    assert.doesNotMatch(await frame.locator('body').innerText(), /SQLSTATE|source_ref|lts_browser_|raw_hash|undefined|NaN/i);
    quick = true;
    saved = false;
    await frame.locator('[data-check-classifications]').click();
    const button=frame.locator('[data-v312-confirm]');
    await button.click();
    await frame.locator('[data-card-receipt][role=alert]').waitFor();
    assert.equal(await receipt.count(),0);
    assert.ok(await button.isEnabled());
    await button.click();
    await receipt.filter({hasText:'Última compra'}).waitFor();
    await checkCount(frame,0);
    assert.equal(quickAttempts,2);
    assert.match(await receipt.innerText(),/já salva.*Lazer/);
    assert.equal(await frame.locator('.lts-card-review-row').count(),0);
    assert.equal(await frame.locator('[data-card-receipt]').count(),1);
    if (process.env.LTS_SCREENSHOTS) await page.screenshot({path:process.env.LTS_SCREENSHOTS+'/card-empty-'+engine.name()+'-'+width+'.png'});
    assert.deepEqual(errors, []);
    assert.deepEqual(writes, []);
    console.log(engine.name(), width, 'card receipt, mismatches, single submission, independent expense and recovery passed');
  } catch (error) {
    console.error({errors,writes,submissions}, await frame?.locator('body').innerText().then(t=>t.slice(0,1500)).catch(()=>null));
    throw error;
  } finally {
    unblock();
    await browser.close();
  }
}

(async()=>{
  for (const [engine,width] of [[chromium,1366],[webkit,393],[chromium,393],[webkit,1366]]) await verify(engine,width);
})().catch(error=>{console.error(error);process.exitCode=1;});
