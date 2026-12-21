'use strict';
// Public, invented fixtures. Intercept every external request before the session opens.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {setup}=require('../.github/scripts/lts_v382_browser.cjs');
const {quietPlanning,checkCount}=require('../.github/scripts/lts_decisions.cjs');
const fixtures=require('../.github/scripts/lts_v379_fixtures.cjs');
const base=process.env.LTS_BROWSER_BASE||'http://127.0.0.1:8788';
const release=require('../mobile/current.json').release;
async function verify(engine,width){
 const browser=await engine.launch();
 const {ctx,page,errors,writes}=await setup(browser,width,844);
 let frame;
 try{
  await quietPlanning(ctx);
  const product=fixtures.product();
  product.dashboard_cockpit.work={actionable_count:0,top_actions:[]};
  let version=1,waiting=false,blocked=0,checks=0;
  const submissions=[];
  const status=()=>({state:waiting?'running':'ready',required:waiting,cached_available:true,
    request_version:version,completed_version:waiting?version-1:version,cached_refreshed_at:'2026-10-30T10:00:00Z'});
  await ctx.route('**/rpc/lts_browser_product_v1',r=>r.fulfill({json:{ok:true,mvp:product,refresh:status()}}));
  await ctx.route('**/rpc/lts_browser_product_refresh_status_v415',async r=>{
    checks++;await new Promise(resolve=>setTimeout(resolve,180));
    await r.fulfill({json:{ok:true,refresh:status()}});
  });
  const expense=i=>({source_ref:'ex-'+i,key:'review-'+i,source_table:'lts_open_finance_staging',
   date:'2026-10-28',amount:23.25,description:'Despesa de teste '+i,account_source:'Conta teste',question_kind:'classification'});
  const rows=[expense(1),expense(2)];
  await ctx.route('**/rpc/lts_browser_expense_review_queue_v229',r=>{
   if(waiting){
    blocked++;
    return r.fulfill({status:500,json:{code:'55000',message:'Expense review is waiting for the existing product refresh'}});
   }
   const args=r.request().postDataJSON();
   return r.fulfill({json:{ok:true,from:args.p_from,to:args.p_to,offset:0,rows,decision_rows:rows,
     row_count:rows.length,matched_count:rows.length,projection_decisions:[],next_offset:null,category_options:['Lazer','Presentes']}});
  });
  const card={source_ref:'card-1',description:'Outra compra',event_date:'2026-10-29',amount:12,currency:'BRL',account_source:'Cartão'};
  await ctx.route('**/rpc/lts_browser_card_review_queue_v312',r=>r.fulfill({json:{ok:true,matched_count:1,row_count:1,
    offset:0,next_offset:null,rows:[card],category_options:['Lazer']}}));
  await ctx.route('**/rpc/lts_browser_expense_review_decision_v229',async r=>{
   const args=r.request().postDataJSON();
   submissions.push(args);
   const ok=submissions.length===1;
   if(ok){rows.shift();waiting=true;version++;}
   await new Promise(resolve=>setTimeout(resolve,160));
   await r.fulfill({json:{ok:true,resolved:true,source_table:args.p_source_table,source_ref:ok?args.p_source_ref:'wrong-id'}});
  });
  await page.goto(base+'/releases/'+release+'/app.html');
  frame=page.frames().find(f=>f.url().includes('/'+release+'/index.html'));
  await frame.locator('.v168-dashboard').first().waitFor();
  await frame.locator('#nav [data-v="Atualizações"]:visible,#dx1MobileNav [data-mobile-route="Atualizações"]:visible').first().click();
  await checkCount(frame,3);
  await page.waitForLoadState('networkidle');
  const item=i=>frame.locator('[data-v181-review-key="review-'+i+'"]');
  const select=i=>item(i).locator('[data-v181-category]');
  await select(2).selectOption('Presentes');
  await select(1).selectOption('Lazer');
  await item(1).locator('[data-v181-review-save]').evaluate(b=>{b.click();b.click()});
  const receipt=frame.locator('[data-expense-receipt]');
  await receipt.waitFor();
  assert.match(await receipt.innerText(),/Classificação salva.*23,25.*Lazer/);
  await frame.getByText('Atualizando despesas…',{exact:true}).waitFor();
  await checkCount(frame,2,true);
  await page.waitForTimeout(1100);
  assert.equal(submissions.length,1);
  assert.equal(submissions[0].p_source_ref,'ex-1');
  assert.equal(await item(1).count(),0);
  assert.equal(await select(2).inputValue(),'Presentes');
  assert.equal(blocked,1,'no repeated busy reads');
  assert.ok(checks>0);
  assert.equal(await frame.locator('#ltsRefreshStatusV415[role=alert]').count(),0);
  assert.ok(await frame.getByText('Outra compra',{exact:true}).isVisible());
  assert.ok(await frame.evaluate(()=>document.scrollingElement.scrollWidth<=innerWidth+2));
  if(process.env.LTS_SCREENSHOTS)await page.screenshot({path:process.env.LTS_SCREENSHOTS+'/receipt-'+width+'.png'});
  waiting=false;
  await checkCount(frame,2);
  assert.equal(await select(2).inputValue(),'Presentes');
  assert.equal(await item(1).count(),0);
  assert.equal(submissions.length,1);
  assert.doesNotMatch(await frame.locator('body').innerText(),/SQLSTATE|source_ref|RPC|lts_browser_|55000|undefined|NaN/i);
  await item(2).locator('[data-v181-review-save]').click();
  await frame.locator('[data-expense-receipt][role=alert]').waitFor();
  assert.match(await receipt.innerText(),/não confirmada/i);
  assert.equal(await select(2).inputValue(),'Presentes');
  assert.equal(submissions.length,2);
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  console.log(engine.name(),width,'single save, independent queues, retained draft, recovery and mismatched receipt passed');
 }catch(e){
  console.error({errors,writes},await frame?.locator('body').innerText().then(t=>t.slice(0,1450)).catch(()=>null));
  throw e;
 }finally{await browser.close();}
}
(async()=>{for(const [engine,width] of [[chromium,1366],[webkit,393]])await verify(engine,width);})()
 .catch(e=>{console.error(e);process.exitCode=1});
