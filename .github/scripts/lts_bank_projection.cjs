'use strict';
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {setup}=require('./lts_v382_browser.cjs');
const {product}=require('./lts_v379_fixtures.cjs');
const base=process.env.LTS_BROWSER_BASE||'http://127.0.0.1:8788';
const day='2026-10-30';
async function test(browser,width) {
 const {page,ctx,errors}=await setup(browser,width,844);
 let complete=false,fail=false,reads=0;
 const flags=()=>({source_complete:complete,source_revision:complete?'closed':'open',source_epoch:complete?2:1,complete});
 await ctx.route('**/rpc/lts_browser_product_v1',r=>r.fulfill({json:{ok:true,mvp:product(),...flags()}}));
 await ctx.route('**/rpc/lts_browser_month_overview_v393',r=>r.fulfill({status:400,json:{message:'Unavailable'}}));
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
  await card.getByRole('cell',{name:'R$ 172,00',exact:true}).first().waitFor();
  const content=await card.innerText();assert.match(content,/Itaú e Bradesco/);assert.match(content,/—/);
  assert.doesNotMatch(content,/99\.999|77\.777/);
  assert.equal(await card.locator('details').getAttribute('open'),null);
  await card.locator('summary').click();
  assert.equal(await card.locator('details tbody tr').count(),91);
  await card.locator('summary').click();
  assert(await card.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1));
  const canvas=card.locator('canvas');
  assert(await canvas.evaluate(c=>c.width>0&&c.height>0));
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
 for(const engine of [chromium,webkit]){const browser=await engine.launch();try{for(const width of [393,1366])await test(browser,width);}finally{await browser.close();}}
})().catch(e=>{console.error(e);process.exitCode=1;});
