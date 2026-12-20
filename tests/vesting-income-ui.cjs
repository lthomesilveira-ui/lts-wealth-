'use strict';
// Synthetic positions. Route all services locally, including both monthly readers.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const root=fs.existsSync(path.join(__dirname,'wealth/mobile/current.json'))?path.join(__dirname,'wealth'):path.join(__dirname,'..');
const load=name=>require(path.join(root,'.github/scripts/'+name+'.cjs'));
const {setup}=load('lts_v382_browser'), fixture=load('lts_v379_fixtures'), {empty}=load('lts_v393_fixtures');
const release='v538',today='2026-12-18',base='http://127.0.0.1:8788';
function report({p_from,p_to},withVesting){
 const data=empty({p_from,p_to},today),cash=data.cash;
 for(const [id,d,amount,label] of [[1,'2026-12-08',501.01,'Salário de teste'],[2,'2026-12-14',-72,'Pagamento de teste'],[3,'2026-12-22',60,'Previsão de teste']]){
  if(d<p_from||d>p_to)continue;
  const state=d>today?'forecast':'realized';
  cash.items.push({account:'Bradesco',event_date:d,signed_amount:amount,source:'open_finance',source_ref:'test-'+id,cash_state:state,description:label});
  for(const m of [cash.total,cash[state],data.months.find(x=>x.month===d.slice(0,7)+'-01').cash]){
   m.entries+=Math.max(0,amount);m.payments-=Math.min(0,amount);m.result+=amount;m.count++;
  }
 }
 const item=(id,d,value)=>({event_id:id,event_date:d,amount_brl:value,label:'RSUs Organon'});
 const award=item('a','2026-12-09',45010.57);
 if(withVesting)data.vesting_income=[award,{...award},item('b','2026-12-09',45010.57),item('c',today,30000.25),item('dec-future','2026-12-20',500000),item('old','2026-11-15',600000),item('wrong','2026-12-99',800000),item('','2026-12-11',700000)];
 return {...data,source_revision:'synthetic',source_epoch:1};
}
async function run(browser,width,vested){
 const h=await setup(browser,width,width===393?852:900,today+'T14:00:00Z');
 const tag=browser.browserType().name()+'-'+width+'-'+vested;
 const click=el=>width<600?el.tap():el.click();
 h.page.setDefaultTimeout(9000);
 try{
  await h.ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),name=path.basename(url.pathname);
   if(url.origin===base){
    const file=url.pathname==='/mobile/'?'/mobile/index.html':url.pathname;
    if(!['/mobile','/releases/'+release].includes(path.posix.dirname(file))||!/^[-.\w]+\.(js|html|css|json|svg|png|webmanifest)$/.test(path.basename(file)))return route.fulfill({status:404});
    const asset=path.join(root,file);if(!fs.existsSync(asset))return route.fulfill({status:404});
    if(!file.endsWith('.html'))return route.fulfill({path:asset});
    return route.fulfill({body:fs.readFileSync(asset,'utf8').replace(/<link rel="preconnect"[^>]*>/g,''),contentType:'text/html;charset=utf-8'});
   }
   if(!url.pathname.startsWith('/rest/v1/rpc/'))return route.abort();
   const send=json=>route.fulfill({json});
   if(name==='lts_browser_prepared_month_v509')return send(report({p_from:'2026-12-01',p_to:'2026-12-31'},vested));
   if(name==='lts_browser_month_overview_v393')return send(report(req.postDataJSON(),vested));
   if(name==='lts_browser_cash_today_v242'){
    const c=fixture.response(name,{});c.as_of=c.day.date=today;c.day.position_only=true;return send(c);
   }
   return route.fallback();
  });
  await h.page.goto(base+'/mobile/');
  const outer=h.page.frameLocator('#wealth').frameLocator('#shell'),panel=outer.locator('.v337-month'),card=panel.locator('.v337-metric.income');
  await card.waitFor();await h.page.waitForLoadState('networkidle');
  assert.match(await card.innerText(),vested?/120\.582,40/:/561,01/);
  assert.match(await panel.locator('.v337-metric.result>strong').innerText(),/489,01/);
  if(vested){
   assert.match(await panel.locator('.v337-metric.result>small').innerText(),/120\.510,40/);
   assert.match(await card.innerText(),/Receitas do mês/);
   assert.equal(await card.evaluate(el=>[el,...el.querySelectorAll('*')].some(x=>x.clientWidth&&x.scrollWidth>x.clientWidth+2)),false);
   if(process.env.LTS_SCREENSHOTS)await panel.screenshot({path:path.join(process.env.LTS_SCREENSHOTS,tag+'-income.png')});
   await click(card);
   const detail=outer.locator('.v538-income-detail[open]');await detail.waitFor();
   const body=await detail.innerText();
   assert.equal((body.match(/Morgan Stanley/g)||[]).length,3);
   assert.equal((body.match(/09\/12\/2026/g)||[]).length,2);
   assert.match(body,/18\/12\/2026/);assert.match(body,/Salário de teste/);assert.match(body,/Previsão de teste/);
   assert.doesNotMatch(body,/Pagamento de teste|source_ref|open_finance|dec-future|test-1|undefined|NaN|lts_/);
   if(process.env.LTS_SCREENSHOTS)await detail.screenshot({path:path.join(process.env.LTS_SCREENSHOTS,tag+'-detail.png')});
   await click(detail.locator('[data-v393-close]'));await detail.waitFor({state:'detached'});
   await click(panel.locator('[data-v393-stage=realized]'));
   assert.match(await card.innerText(),/120\.522,40/);
   await click(card);await detail.waitFor();
   assert.doesNotMatch(await detail.innerText(),/Previsão de teste/);await h.page.keyboard.press('Escape');await detail.waitFor({state:'detached'});
  }
  await click(panel.locator('[data-v393-stage=forecast]'));assert.match(await card.innerText(),/60,00/);assert.doesNotMatch(await card.innerText(),/RSU/);
  await click(panel.locator('[data-v393-detail=cash]'));const cash=outer.locator('#v393MonthDetail[open]');await cash.waitFor();
  assert.doesNotMatch(await cash.innerText(),/Organon|Morgan Stanley/);assert.match(await cash.innerText(),/Pagamento de teste/);
  await click(cash.locator('[data-v393-close]'));
  if(vested){
   await click(panel.locator('[data-v393-stage=total]'));await click(panel.locator('[data-v379-mode=period]'));
   await panel.locator('[aria-label="Data inicial do balanço"]').fill('2026-12-10');await panel.locator('[aria-label="Data final do balanço"]').fill('2026-12-19');
   await click(panel.locator('[data-v379-apply]'));await panel.locator('[data-v538-income]').waitFor();
   assert.match(await card.innerText(),/30\.000,25/);assert.match(await card.innerText(),/Receitas do período/);
  }
  assert.deepEqual(h.writes,[]);assert.deepEqual(h.errors,[]);
  console.log(tag,'passed');
 }catch(e){console.error(tag,h.errors,h.writes,(await h.page.frameLocator('#wealth').frameLocator('#shell').locator('body').innerText({timeout:700}).catch(()=>'' )).slice(0,1300));throw e;}
 finally{await h.ctx.close();}
}
(async()=>{
 for(const type of [chromium,webkit]){
  const browser=await type.launch({executablePath:type===chromium?process.env.LTS_TEST_CHROMIUM:webkit.executablePath(),proxy:{server:'http://127.0.0.1:1',bypass:'127.0.0.1'}});
  try{for(const w of [393,1366])for(const vested of [true,false])await run(browser,w,vested);}
  finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
