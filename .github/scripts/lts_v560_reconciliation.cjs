const {setup}=require('./lts_v382_browser.cjs'), fixture=require('./lts_v379_fixtures.cjs'), {chromium,webkit}=require('playwright'),assert=require('node:assert/strict');
const today='2027-01-02',base='http://127.0.0.1:8788/';
async function run(browser,width,mobile){
 const {page,ctx,errors,writes}=await setup(browser,width,850,today+'T12:00:00Z');page.setDefaultTimeout(18000);
 const p=mobile?fixture.product():require("./lts_root_v551_fixture.cjs").product();
 if(!mobile)p.dashboard.position={accounts:[{institution:'Itaú',balance:1000,as_of:today}],assets:[],liquid_d0_assets:0,bank_cash:1000,as_of:today};
 await ctx.route(/\/rpc\/lts_browser_(?:open_v556|product_v1)$/,r=>r.fulfill({json:{ok:true,mvp:p,complete:true,source_complete:true}}));
 await ctx.route('**/rpc/lts_browser_flow_v242',r=>{
 const {p_from:from,p_to:to}=r.request().postDataJSON(),days=[];
 for(let t=Date.parse(from);t<=Date.parse(to);t+=86400000){
 const d=new Date(t).toISOString().slice(0,10),fin=d<today?975:950;
 days.push({date:d,historical:d<today,is_today:d===today,'Itaú':{balance:fin,net:-25},Consolidado:{bank_balance:fin,net:-25},fix86_columns:{saldo_final:fin,saldo_anterior:fin+25,entradas:0,saidas:25,investment_projection_cents:6234,savings_projection_brl:0,liq_d0_1_recurso:62.34,liq_d0_1:fin+62.34,saldo_apos_d0_1:fin+62.34,saldo_apos_rsu:fin+62.34,saldo_apos_fgts:fin+62.34}})}
 const evt={account:'Itaú',source:'current_event',source_ref:'test',event_date:today,signed_amount:-25,unposted_current_projection:true,category:'Educação',description:'Teste atual',bank_confirmed:false};
 const rc={reconciled:true,observed:1000,projected:950,pending_net:-50,unexplained:0,as_of:today,accounts:[{name:'Itaú',observed:1000,closing:950,items:[{date:'2027-01-01',description:'Teste anterior',amount:-25,carried:true},{date:today,amount:-25,description:'Teste atual'}]}]};
 return r.fulfill({json:{ok:true,source_complete:true,flow:{from,to,cash_reconciliation:rc,historical:{days:days.filter(x=>x.historical),events:[]},current_future:{days:days.filter(x=>!x.historical),events:[evt]}}}});
 });
 const cat='Aula "A" e B',mon={rows:190,month:'2027-01-01',total:190,category_detail_pct:100,transaction_detail_pct:100,is_partial:true,top_categories:[{name:cat,total:190}],people:[{name:'Pessoa',total:190}]};
 await ctx.route('**/rpc/lts_browser_expense_executive_v3',r=>{const {p_from:from,p_to:to}=r.request().postDataJSON();let w={...mon,from,to,monthly_average:63.33};return r.fulfill({json:{version:'expense-executive-v560-canonical',period:{from,to,last_available:mon.month},summary:{...w,months:3,selected_total:190},monthly_detail:[mon],rolling_windows:{'3m':w,'6m':w,'12m':w}}})});
 await ctx.route('**/rpc/lts_browser_expense_month_detail_v2',r=>r.fulfill({json:{...mon,category_filter:r.request().postDataJSON().p_category,categories:mon.top_categories,items:Array.from({length:190},(_,i)=>({category:cat,amount:1,counterparty:'Fictício '+i,event_date:today}))}}));
 try{
 await page.goto(base+(mobile?'mobile/':''));
 const f=mobile?page.frameLocator('#wealth').frameLocator('#shell'):page;
 if(mobile)await page.waitForFunction(()=>document.getElementById('wealth')?.contentDocument?.getElementById('shell')?.contentDocument?.body?.dataset.ltsBootState==='ready');
 await f.locator('#nav [data-v="Fluxo Diário"]:visible,#dx1MobileNav [data-mobile-route="Fluxo Diário"]:visible').first().click();
 await f.locator('html[data-display-flow="ready"],html[data-root-flow-state="ready"]').waitFor({state:'attached'});
 const toggle=f.locator('[data-d="'+today+'"]').first();await toggle.waitFor();await toggle.click();
 await f.locator('.fx89-details [data-cash-bridge]').first().waitFor();
 let msg=await f.locator('.fx89-details [data-cash-bridge]').first().innerText();assert(msg.includes('Teste anterior')&&msg.includes('950,00'));
 if(!mobile){
 const opt=f.locator('[data-root551-options]');assert.equal(await opt.getAttribute('open'),null);await opt.locator('summary').first().click();await opt.locator('[data-cash-bridge]').waitFor();
 assert((await opt.locator('[data-root551-flow-cash]').innerText()).includes('1.062,34'));await page.keyboard.press('Escape');await f.locator('[data-v="Planejamento"]').click();await f.locator('[data-root551-plan] [data-cash-bridge]').waitFor();
 assert((await f.locator('[data-root551-plan]').innerText()).includes('1.062,34'));
 await f.locator('[data-v="Despesas"]').click();await f.locator('.ex135-window').first().waitFor();
 await f.locator('.ex135-monthrow').first().click();await f.locator('.ex135-item').last().waitFor();assert.equal(await f.locator('.ex135-item').count(),190);
 await f.locator('.ex135-detailcats button').last().click();await f.locator('.ex135-detailcats button.active').getByText(/Aula/).or(f.locator('.ex135-detailcats button.active').filter({hasText:'Aula'})).first().waitFor();
 await f.locator('.ex135-window[data-period="6m"]').click();await f.locator('.ex135-window.active').waitFor();
 }
 assert.equal(writes.length,0);console.log({width,mobile,engine:browser.browserType().name(),errors,writes,pass:true});
 }catch(e){console.log({width,mobile,errors,writes,html:(await page.locator('body').innerText()).slice(0,550),frames:page.frames().map(f=>f.url()).slice(0,4)});console.error(e.message.slice(0,460));process.exitCode=1}
 await ctx.close()
}
(async()=>{for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{for(const width of [390,1366])await Promise.all([run(browser,width,false),run(browser,width,true)])}finally{await browser.close()}
}})();
