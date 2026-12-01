'use strict';
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');
const { setup } = require('./lts_v382_browser.cjs');

async function verify(browser, width, height) {
  const { ctx, page } = await setup(browser, width, height);
  try {
    const category = 'Despesas Organon';
    const row = {
      source_ref: 'test-purchase', raw_hash: 'a'.repeat(64), description: 'Compra de teste',
      event_date: '2026-10-29', currency: 'BRL', amount: 15, account_source: 'Cartão de teste',
      last4: '1234', suggestion: { category: 'Alimentação' }
    };
    const saves = [];
    await ctx.route('**/rpc/lts_browser_card_review_queue_v312', route => {
      const rows = saves.length ? [] : [row];
      return route.fulfill({ json: { ok: true, rows, row_count: rows.length, matched_count: rows.length,
        additional_count: 0, offset: 0, category_options: ['Alimentação', category] } });
    });
    await ctx.route('**/rpc/lts_browser_card_review_save_v312', route => {
      saves.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true } });
    });
    await page.goto('http://127.0.0.1:8788/releases/v501/app.html');
    const frame = page.frameLocator('#shell');
    await frame.locator('[data-mobile-route="Atualizações"]:visible,#nav [data-v="Atualizações"]:visible').first().click();
    await frame.locator('[data-v312-review]').first().click();
    const dialog = frame.getByRole('dialog');
    const save = dialog.getByRole('button', { name: 'Confirmar classificação' });
    await save.waitFor();
    assert.equal(await save.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(16, 43, 80)');
    await dialog.locator('select[name=category]').selectOption(category);
    await dialog.getByText('Por que sugerimos', { exact: true }).click();
    assert.equal(saves.length, 0);
    await save.click();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(saves, [{ p_source_id: row.source_ref, p_expected_raw_hash: row.raw_hash,
      p_category: category, p_beneficiary: null }]);
    console.log('Classification confirmed at', width, height);
  } finally { await ctx.close(); }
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
