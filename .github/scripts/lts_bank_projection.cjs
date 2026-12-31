'use strict';
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {setup}=require('./lts_v382_browser.cjs');
const {product}=require('./lts_v379_fixtures.cjs');
const base=process.env.LTS_BROWSER_BASE||'http://127.0.0.1:8788';
const day='2026-10-30';
const {empty}=require('./lts_v393_fixtures.cjs');
async function test(browser,width,monthAvailable) {
 const {page,ctx,errors}=await setup(browser,width,844);
 // The two-bank layout was retired after V520. Keep testing its immutable release.
 await ctx.route('**/mobile/current.json', r => r.fulfill({json:{release:'v520',entry:'../releases/v520/app.html'}}));
 let complete=false,fail=false,reads=0;
 const flags=()=>({source_complete:complete,source_revision:complete?'closed':'open',source_epoch:complete?2:1,complete});
 await ctx.route(/\/rpc\/lts_browser_(?:product_v1|open_v556)$/,r=>r.fulfill({json:{ok:true,mvp:product(),...flags()}}));
 await ctx.route('**/rpc/lts_browser_month_overview_v393',r=>monthAvailable
  ? r.fulfill({json:{...empty(r.request().postDataJSON(),day),cash_complete:complete,...flags()}})
  : r.fulfill({status:400,json:{message:'Unavailable'}}));
 await ctx.route('**/rpc/lts_browser_flow_v242',r=>{
  const {p_from,p_to}=r.request().postDataJSON();reads++;
  if(fail)return r.fulfill({status:400,json:{message:'Unavailable'}});
  const days=[];
  for(let t=Date.parse(p_from+'T12:00:00Z');t<=Date.parse(p_to+'T12:00:00Z');t+=86400000){
   const date=new Date(t).toISOString().slice(0,10);
   days.push({date,'Itaú':{balance:172+days.length},Bradesco:{balance:days.length===0?null:-53},C6:{balance:99999},Consolidado:{balance:77777}});
  }
  return r.fulfill({json:{...flags(),incomplete_families:['c6'],flow:{from:p_from,to:p_to,current_future:{days,events:[],complete}}}});
 });
 try{
  await page.goto(base+'/mobile/?source=home-screen',{waitUntil:'domcontentloaded'});
  const app=page.frameLocator('#wealth').frameLocator('#shell'),card=app.locator('#ltsBankProjection');
  const openBanks=card.locator('.bank-disclosure > summary');
  const host=monthAvailable?app.locator('.v168-dashboard .v168-card:has(> #ltsBankProjection)'):app.locator('#ltsPartialHome');
  await host.locator('#ltsBankProjection').waitFor();
  if(monthAvailable){
   const overview=app.locator('#v337Overview');
   await overview.locator('.v393-tabs').waitFor();
   // Rendering replaces the complete article. Read both live elements in
   // one frame instead of measuring a locator from a prior render.
   const frame=page.frames().find(f=>f.url().includes('/releases/')&&f.url().includes('index.html'));
   await frame.waitForFunction(()=>{
    const overview=document.querySelector('#v337Overview');
    const article=document.querySelector('.v227-liquidity > .v168-card > #ltsBankProjection')?.parentElement;
    return overview && article && article.getBoundingClientRect().height>0
      && (overview.compareDocumentPosition(article)&Node.DOCUMENT_POSITION_FOLLOWING)
      && overview.getBoundingClientRect().top<article.getBoundingClientRect().top;
   });
  }else{
   await host.getByRole('heading',{name:'Contas correntes'}).waitFor();
   assert(await host.evaluate(el=>el.querySelector('dl').offsetTop<el.querySelector('#ltsBankProjection').offsetTop));
  }
  assert.equal(await card.locator('.bank-disclosure').getAttribute('open'),null);
  assert.equal(await card.locator('table:visible,canvas:visible').count(),0);
  assert(await card.evaluate(el=>el.getBoundingClientRect().height<150),'Closed projection must not dominate the phone');
  if(process.env.LTS_SCREENSHOTS)await page.screenshot({path:process.env.LTS_SCREENSHOTS+'/'+width+'-'+monthAvailable+'-closed.png'});
  await openBanks.click();
  await card.getByRole('cell',{name:'R$ 172,00',exact:true}).first().waitFor();
  const content=await card.innerText();assert.match(content,/Itaú e Bradesco/);assert.match(content,/—/);
  assert.doesNotMatch(content,/99\.999|77\.777/);
  assert.equal(await card.locator('.daily-balances').getAttribute('open'),null);
  await card.locator('.daily-balances > summary').click();
  await card.locator('.daily-balances tbody tr').nth(90).waitFor({state:'attached'});
  assert.equal(await card.locator('.daily-balances tbody tr').count(),91);
  await card.locator('.daily-balances > summary').click();
  assert(await card.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1));
  const canvas=card.locator('canvas');
  assert(await canvas.evaluate(c=>c.width>0&&c.height>0));
  if(process.env.LTS_SCREENSHOTS)await page.screenshot({path:process.env.LTS_SCREENSHOTS+'/'+width+'-'+monthAvailable+'-open.png'});
  fail=true;await card.getByRole('combobox').selectOption('2027');
  await card.getByText('Não foi possível consultar a projeção deste período.').waitFor();
  assert.equal(await card.locator('tbody tr:visible').count(),0);
  fail=false;await card.getByRole('button',{name:'Tentar novamente'}).click();
  await card.getByRole('cell',{name:'31/12/2027'}).first().waitFor();
  await app.getByRole('button',{name:'Patrimônio',exact:true}).first().click();
  await card.waitFor({state:'detached'});
  complete=true;
  const frame=page.frames().find(f=>f.url().includes('/releases/')&&f.url().includes('index.html'));
  await frame.evaluate(async()=>{await S.rpc('lts_browser_product_v1');});
  await app.locator('#nav [data-v=Dashboard]:visible,#dx1MobileNav [data-mobile-route=Dashboard]:visible').first().click();
  assert.equal(await card.count(),0);assert(reads>=3);assert.deepEqual(errors,[]);
  console.log(browser.browserType().name(),width,'partial balances, missing day value, change of period, retry and recovery passed');
 }catch(e){
  const frame=page.frames().find(f=>f.url().includes('/releases/')&&f.url().includes('index.html'));
  console.error({reads,errors,ui:await frame?.evaluate(()=>({status:document.querySelector('#ltsBankProjection')?.innerText,guard:window.__LTS_V269_COMPLETENESS?.(),boot:document.body.dataset.ltsBootState,active:typeof V==='string'?V:null,text:document.body.innerText.slice(0,450)}))});throw e;
 }finally{await ctx.close();}
}
(async()=>{
 for(const engine of process.env.LTS_TEST_CHROMIUM?[chromium]:[chromium,webkit]){
  const browser=await engine.launch(process.env.LTS_TEST_CHROMIUM?{executablePath:process.env.LTS_TEST_CHROMIUM}:{});
  try{for(const width of [393,1366])for(const monthAvailable of [true,false])await test(browser,width,monthAvailable);}finally{await browser.close();}}
})().catch(e=>{console.error(e);process.exitCode=1;});
