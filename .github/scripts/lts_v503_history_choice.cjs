'use strict';
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');
const { setup } = require('./lts_v382_browser.cjs');

async function verify(browser, width, height) {
  const { ctx, page } = await setup(browser, width, height);
  let allowRefresh;
  const refreshGate = new Promise(resolve => { allowRefresh = resolve; });
  try {
    const category = 'Vestuário';
    const row = {
      source_ref: 'test-purchase', raw_hash: 'a'.repeat(64), description: 'Compra de teste',
      event_date: '2026-10-29', currency: 'BRL', amount: 15, account_source: 'Cartão de teste',
      last4: '1234', suggestion: { category: 'Alimentação' }
    };
    await ctx.route('**/rpc/lts_browser_card_category_options_v226', route => route.fulfill({
      json: {categories: ['Alimentação', category], aliases: {'Benjamin - Vestuário': category}}
    }));
    const saves = [];
    const similar = { ...row, source_ref: 'other-purchase', description: 'Outra compra' };
    await ctx.route('**/rpc/lts_browser_card_review_queue_v312', async route => {
      if (saves.length) await refreshGate;
      const rows = saves.length ? [similar] : [row, similar];
      return route.fulfill({ json: { ok: true, rows, row_count: rows.length, matched_count: rows.length,
        additional_count: 0, offset: 0, category_options: ['Alimentação', category] } });
    });
    await ctx.route('**/rpc/lts_browser_card_review_save_v312', route => {
      saves.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true } });
    });
    await ctx.route('**/rpc/lts_browser_expense_review_queue_v229', async route => {
      const args = route.request().postDataJSON();
      if (saves.length) await refreshGate;
      const rows = saves.length ? [] : [{ key: 'expense-row', source_table: 'lts_open_finance_staging',
        source_ref: row.source_ref, question_kind: 'classification', description: row.description,
        account_source: row.account_source, date: row.event_date, amount: row.amount }];
      return route.fulfill({ json: { ok: true, from: args.p_from, to: args.p_to, offset: 0,
        rows, row_count: rows.length, matched_count: rows.length } });
    });
    await page.goto('http://127.0.0.1:8788/releases/v503/app.html');
    const frame = page.frameLocator('#shell');
    await frame.locator('[data-mobile-route="Atualizações"]:visible,#nav [data-v="Atualizações"]:visible').first().click();
    await frame.locator('[data-v312-review]').first().click();
    const dialog = frame.getByRole('dialog');
    const save = dialog.getByRole('button', { name: 'Confirmar classificação' });
    await save.waitFor();
    assert.equal(await save.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(16, 43, 80)');
    await dialog.getByLabel('Buscar classificação').fill('benjamin vestuario');
    const picker=dialog.locator('select[name=category]');
    await picker.selectOption({label:'Benjamin — Vestuário'});
    assert.equal(await picker.inputValue(),category);
    assert.equal(await dialog.locator('[name=beneficiary]').inputValue(),'Benjamin');
    await dialog.getByLabel('Buscar classificação').fill('');
    assert.equal(await picker.inputValue(),category);
    await dialog.getByText('Por que sugerimos', { exact: true }).click();
    assert.equal(saves.length, 0);
    await save.click();
    await dialog.waitFor({ state: 'detached' });
    const cardRows = frame.locator('.lts-card-review-row');
    assert.equal(await cardRows.filter({ hasText: row.description }).count(), 0);
    assert.equal(await frame.locator('[data-v181-review-key="expense-row"]').count(), 0);
    assert.equal(await cardRows.filter({ hasText: similar.description }).count(), 1);
    allowRefresh();
    await frame.locator('#v312CardReview').getByText('Atualizando…', { exact: true }).waitFor({ state: 'hidden' });
    assert.equal(await cardRows.filter({ hasText: row.description }).count(), 0);
    assert.deepEqual(saves, [{ p_source_id: row.source_ref, p_expected_raw_hash: row.raw_hash,
      p_category: category, p_beneficiary: 'Benjamin' }]);
    console.log('Classification confirmed at', width, height);
  } finally { allowRefresh(); await ctx.close(); }
}

(async () => {
  for (const engine of [webkit, chromium]) {
    const browser = await engine.launch();
    try {
      for (const [width, height] of [[393, 852], [320, 568], [1280, 850]]) {
        await verify(browser, width, height);
      }
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
