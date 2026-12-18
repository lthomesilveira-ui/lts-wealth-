'use strict';
// Full launcher, shell and app. Use only local files and in-memory, invented RPC replies.
// Run from the repository root with Playwright available. LTS_SCREENSHOTS is optional.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const root = path.resolve(process.env.LTS_PROJECT_ROOT || process.cwd());
const release = process.env.LTS_MOBILE_RELEASE || require(path.join(root, 'mobile/current.json')).release;
assert.match(release, /^v[0-9]+$/);
const scripts = process.env.LTS_TEST_SCRIPTS || __dirname;
const out = process.env.LTS_SCREENSHOTS;
if (out) fs.mkdirSync(out, {recursive:true});
const base = process.env.LTS_BROWSER_BASE = 'http://127.0.0.1:8788';
const {setup} = require(path.join(scripts, 'lts_v382_browser.cjs'));
const fixture = require(path.join(scripts, 'lts_v379_fixtures.cjs'));
const today = '2026-12-15';
const flags = {complete:true, source_complete:true, source_revision:'synthetic', source_epoch:1};
const cash = fixture.response('lts_browser_cash_today_v242', {});
cash.as_of = cash.day.date = today;
cash.day.position_only = true;
cash.bank_positions = [['Itaú','341',900],['Bradesco','237',90],['C6','336',10]]
  .map(([institution,institution_code,balance])=>({institution,institution_code,balance,as_of:today+'T13:55:00Z'}));
for (const p of cash.bank_positions) cash.day[p.institution].balance = p.balance;
function projection(){
  const row = structuredClone(cash.day);
  row.position_only = false;
  row.projected_cash_applied = true;
  for (const p of cash.bank_positions) row[p.institution].observed_balance = p.balance;
  const project = opening=>({opening, closing:opening+138.25, entries:150.75, exits:12.50, position_delta:0});
  row.Itaú.projected_cash = project(900);
  row.Itaú.balance = 1038.25;
  row.Consolidado.projected_cash = project(1000);
  row.Consolidado.bank_balance = 1138.25;
  Object.assign(row.fix86_columns, {saldo_final:1138.25, saldo_apos_d0_1:1338.25, saldo_apos_rsu:1638.25, saldo_apos_fgts:2138.25});
  return row;
}
function budget(year){
  const months = Array.from({length:12},(_,i)=>({
    month:year+'-'+String(i+1).padStart(2,'0'), actual:32.34, pending:0, target:50, started:year<=2026,
    complete:true, income_target:1500, income_regular:1300, income_extraordinary:100, income_bonus:0, income_thirteenth:0
  }));
  return {ok:true, version:'budget-v441', year, as_of:today, plan_revision:3, flow_provision_included:false,
    basis:'canonical_consumption_not_card_payment', months, category_aliases:{}, income_approvals:{year:true},
    reference:{months:12,salary_months:12,salary_monthly:1500,from:'2025-01-01',to:'2025-12-31'},
    unclassified_actual:0, rows:[{category:'Educação',reference_monthly:50,
      months:months.map(m=>({...m,card_actual:0,target_basis:'owner'}))}]};
}
const row = (y,real,estimate)=>({
  trade_year:y,filing_year:y+1,title:'Reserva IRPF '+(y+1)+' | Vendas Morgan Stanley '+y,status:'Estimado',
  reserve_brl:real+estimate, sales_based_reserve_brl:real, provisional_remittance_reserve_brl:estimate,
  sales_period_end:y+'-09-30'
});
const examples = [row(2031,45.75,0),row(2030,150,30)];
const report = rows=>({ok:true,enabled:true,rows});
const compact = s=>s.replace(/\s+/g,'');
const digest = obj=>crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
const leak = /\b(?:RPC|payload|backend|sqlstate|epoch|source_ref|source_fingerprint|cache|undefined|NaN|stack trace|morgan_irpf_reserve_v1|lts_\w+)\b/i;
const history = '#v441Budget #planningHistory';
const reserveRPC = 'lts_browser_planning_reserves_v534';
function latch(){
  let release;
  const promise = new Promise(resolve=>{release=resolve;});
  return {release,promise};
}
async function mock(h, scenario){
  await h.ctx.route('**/*',async route=>{
    const req = route.request(), url = new URL(req.url()), name = path.basename(url.pathname);
    const send = json=>route.fulfill({json});
    if (url.origin === base){
      const file = url.pathname === '/mobile/' ? '/mobile/index.html' : url.pathname;
      const folder = path.posix.dirname(file);
      if (!['/mobile', '/releases/' + release].includes(folder) ||
          !/^[\w.-]+\.(js|css|html|json|svg|webmanifest|png)$/.test(path.posix.basename(file)))
        return route.fulfill({status:404});
      const asset = path.join(root,file);
      if (!fs.existsSync(asset)) return route.fulfill({status:404});
      if (!file.endsWith('.html')) return route.fulfill({path:asset});
      const body = fs.readFileSync(asset,'utf8').replace(/<link rel="preconnect"[^>]*>/g,'');
      return route.fulfill({body,contentType:'text/html;charset=utf-8'});
    }
    if (!url.pathname.startsWith('/rest/v1/rpc/')) return route.abort();
    const args = req.postDataJSON() || {};
    if (name === reserveRPC){
      scenario.calls++;
      assert.deepEqual(args,{});
      await scenario.gate.promise;
      if (scenario.failed) return route.fulfill({status:400,json:{message:'RPC backend error SQLSTATE 99999'}});
      return send(scenario.data);
    }
    if (name === 'lts_browser_product_v1') return send({...flags,ok:true,mvp:{...fixture.product(),flow:{days:[projection()],events:[]}}});
    if (name === 'lts_browser_cash_today_v242') return send(cash);
    if (/^lts_browser_flow_v\d+/.test(name)){
      const data = fixture.response(name,args);
      data.flow.current_future.days = data.flow.current_future.days.map(d=>d.date===today?projection():d);
      return send({...data,...flags});
    }
    if (name === 'lts_browser_budget_read_v441') return send(budget(args.p_year));
    return route.fallback();
  });
}
async function navigate(f,view){
  const route = f.locator('#nav [data-v="'+view+'"]:visible,#dx1MobileNav [data-mobile-route="'+view+'"]:visible');
  assert.equal(await route.count(),1);
  await route.click();
  await f.waitForFunction(v=>V===v,view);
}
async function planning(f){
  await navigate(f,'Despesas');
  await f.locator('[data-v168-exp-tab="monthly"]').click();
  await f.locator('#v441Budget .v441-kpis').waitFor();
}
async function capture(h,name,selector){
  const {frame:f,page} = h;
  if (selector) await f.locator(selector).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  assert.doesNotMatch(await f.locator('body').innerText(),leak);
  assert(await f.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'page must fit');
  if (out) await page.screenshot({path:path.join(out,h.tag+'-'+name+'.png')});
}
async function smoke(h){
  const {frame:f,page} = h;
  const bank = f.locator('.v337-banks');
  await f.locator('svg[data-v244-rows]').waitFor();
  await page.waitForLoadState('networkidle');
  await capture(h,'dashboard');
  assert.equal(await bank.locator('details[open]').count(),0);
  assert((await bank.locator('details').boundingBox()).height<65);
  assert.match(compact(await bank.innerText()),/R\$1\.000,00.*R\$1\.138,25/);
  const chart = await f.locator('svg[data-v244-rows]').evaluate(el=>JSON.parse(el.dataset.v244Rows));
  assert.equal(chart[0].date,today);
  assert.equal(chart[0].base,1338.25);
  await bank.locator('summary').click();
  await capture(h,'dashboard-open');
  await bank.locator('summary').click();
  await navigate(f,'Fluxo Diário');
  await f.waitForFunction(()=>!FLOWLOADING&&FLOWQ?.from);
  await page.waitForLoadState('networkidle');
  await capture(h,'flow');
  const data = await f.evaluate(()=>FLOWQ);
  assert(!/Reserva IRPF/.test(await f.locator('body').innerText()));
  assert((await f.locator('.flow-sticky-controls').boundingBox()).height<240);
  assert.equal(await f.locator('.v382-tools[open]').count(),0);
  await f.locator('.v382-tools>summary').click();
  await capture(h,'flow-open');
  await f.locator('.v382-tools>summary').click();
  return {flow:digest(data),chart:digest(chart)};
}
async function checkRows(h,tag){
  const {frame:f} = h, host = f.locator(history);
  await host.getByText(examples[1].title,{exact:true}).waitFor();
  assert.equal(await host.count(),1);
  assert.equal(await host.getByRole('heading',{name:'Histórico de reservas',exact:true}).count(),1);
  for (const x of examples) assert.equal(await f.getByText(x.title,{exact:true}).count(),1);
  assert.equal(await host.getByText('Estimado',{exact:true}).count(),examples.length);
  assert.equal(await host.locator('details[open]').count(),0);
  const visible = compact(await host.innerText());
  assert.match(visible,/R\$180,00/);
  assert.match(visible,/R\$45,75/);
  assert.doesNotMatch(visible,/R\$150,00|R\$30,00/);
  assert(!await host.locator('input,select,a,button').count());
  assert(await host.evaluate(el=>Array.from(el.querySelectorAll('*')).every(n=>{
    if(!n.getClientRects().length)return true;
    const b=n.getBoundingClientRect();
    return b.left>=-1 && b.right<=innerWidth+1;
  })));
  await capture(h,tag,history);
}
async function exercise(h,scenario){
  const {frame:f,page} = h, host = f.locator(history);
  const before = await smoke(h);
  await planning(f);
  const kpi = f.locator('#v441Budget .v441-kpis');
  assert.match(compact(await kpi.innerText()),/R\$1\.450,00.*R\$1\.267,66/);
  const budgetSnapshot = await kpi.innerText();
  await host.waitFor();
  assert.match(await host.innerText(),/carregando|consultando|atualizando/i);
  assert.doesNotMatch(await host.innerText(),/R\$/);
  await capture(h,'loading',history);
  scenario.gate.release();
  await checkRows(h,'closed');
  const summaries = host.locator('summary').filter({hasText:/Composição da reserva/});
  assert.equal(await summaries.count(),2);
  for(let i=0;i<2;i++){
    const control = summaries.nth(i);
    assert((await control.boundingBox()).height<100);
    await control.focus();
    await page.keyboard.press('Enter');
    assert.equal(await host.locator('details[open]').count(),1);
    await capture(h,'open-'+i,history);
    if((await host.locator('details[open]').innerText()).includes('150,00')){
      assert.match(compact(await host.innerText()),/R\$30,00/);
      assert.match(await host.innerText(),/30\/09\/2030/);
      assert.match(await host.innerText(),/15%/);
      h.breakdown = true;
    }
    await control.click();
  }
  assert(h.breakdown);
  await f.locator('#v441Budget [data-mode="year"]').click();
  await checkRows(h,'year');
  await f.locator('#v441Budget input[aria-label="Ano do orçamento"]').fill('2027');
  await f.waitForFunction(()=>window.__LTS_V441_BUDGET.state.data?.year===2027);
  await checkRows(h,'other-year');
  await navigate(f,'Dashboard');
  assert.equal(await f.locator('#planningHistory').count(),0);
  const after = await smoke(h);
  assert.deepEqual(before,after,'cash flow and chart unchanged');
  await planning(f);
  await checkRows(h,'return');
  await f.locator('#v441Budget [data-mode="month"]').click();
  await f.locator('#v441Budget input[aria-label="Mês do orçamento"]').fill('2026-12');
  await f.waitForFunction(()=>window.__LTS_V441_BUDGET.state.data?.year===2026);
  assert.equal(await kpi.innerText(),budgetSnapshot);
  assert.equal(await host.count(),1);
  // An update replaces the provisional portion without altering the budget or adding another row.
  scenario.data=report([examples[0],row(2030,172.50,0)]);
  await f.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await host.locator(".irpf-heading strong").filter({hasText:"172,50"}).waitFor();
  assert.equal(await host.getByText(examples[1].title,{exact:true}).count(),1);
  assert.equal(await host.locator('details[open]').count(),0);
  assert.doesNotMatch(await host.innerText(),/180,00/);
  await host.locator('[data-irpf-year="2030"] summary').click();
  assert.doesNotMatch(await host.innerText(),/provisório|30,00/i);
  await capture(h,'replaced',history);
  assert.equal(await kpi.innerText(),budgetSnapshot);
  const release={kind:'vesting',release_date:'2030-11-21',filing_year:2031,status:'Estimado',
    title:'Reserva IRPF 2031 | Liberação Organon 2030',base_brl:1000,rate:0.15,
    withheld_brl:0,already_reserved_brl:0,reserve_brl:150};
  scenario.data={...scenario.data,releases:[release],estimated_by_filing_year:{2031:322.50,2032:45.75}};
  const refresh=()=>f.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await refresh();
  await host.getByText(release.title,{exact:true}).waitFor();
  assert.equal(await host.locator('.irpf-item').count(),3);
  assert.match(compact(await host.locator('.irpf-total').innerText()),/IRPF2031R\$322,50/);
  assert.match(compact(await host.innerText()),/15%×R\$1\.000,00/);
  scenario.data.releases=[{...release,base_brl:800,withheld_brl:10,already_reserved_brl:20,reserve_brl:90}];
  scenario.data.estimated_by_filing_year[2031]=262.50;
  await refresh();
  await host.locator('.irpf-total strong').filter({hasText:'262,50'}).waitFor();
  assert.equal(await host.getByText(release.title,{exact:true}).count(),1);
  await host.locator('[data-irpf-year="release-2030-11-21"] summary').click();
  assert.match(compact(await host.innerText()),/Retençãodocumentada−R\$10,00/);
  assert.match(compact(await host.innerText()),/Járeservadoemvendas−R\$20,00/);
  assert.equal(await kpi.innerText(),budgetSnapshot);
  await capture(h,'release',history);
  return {...before,budget:budgetSnapshot};
}
async function test(browser,width,height,mode){
  const h = await setup(browser,width,height,today+'T14:00:00Z');
  const scenario = {gate:latch(),data:report(examples),failed:mode==='failed',calls:0};
  if (mode==='disabled') scenario.data={ok:true,enabled:false,rows:[]};
  if (mode==='empty') scenario.data=report([]);
  if (mode==='incomplete') scenario.data=report([{...examples[0],reserve_brl:null}]);
  if (mode==='duplicate') scenario.data=report([examples[0],examples[0]]);
  if (mode==='inconsistent') scenario.data=report([{...examples[0],reserve_brl:10}]);
  if (mode!=='healthy') scenario.gate.release();
  h.tag = browser.browserType().name()+'-'+width+'-'+mode;
  await mock(h,scenario);
  const {page,errors,writes} = h;
  page.setDefaultTimeout(10000);
  try{
    await page.goto(base+'/mobile/');
    await page.frameLocator('#wealth').frameLocator('#shell').locator('.v168-dashboard').waitFor();
    await page.locator('#openingStatus').waitFor({state:'hidden'});
    const f = h.frame = page.frames().find(x=>x.url().includes('/releases/' + release + '/index.html'));
    assert(f,release + ' app opened by mobile launcher');
    const host = f.locator(history);
    let result={};
    if (mode==='healthy') result=await exercise(h,scenario);
    else {
      await planning(f);
      await page.waitForLoadState('networkidle');
      assert(scenario.calls>0);
      if(mode==='disabled') assert.equal(await f.locator('#planningHistory:visible').count(),0);
      else {
        await capture(h,mode,history);
        assert.doesNotMatch(await host.innerText(),/R\$/);
        if (mode==='empty') assert.match(await host.innerText(),/sem |nenhuma|não há|não existem/i);
        else {
          assert((await host.boundingBox()).height<height/3);
          const retry=host.getByRole('button',{name:'Tentar novamente'});
          await retry.waitFor();
          scenario.failed=false;
          scenario.data=report(examples);
          await retry.click();
          await checkRows(h,'recovered');
        }
      }
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[]);
    console.log(JSON.stringify({tag:h.tag,ok:true,...result}));
  } catch(error){
    if(h.frame) console.error(h.tag,errors,writes,await h.frame.locator('#v441Budget').innerText({timeout:800}).catch(()=>''));
    throw error;
  } finally {scenario.gate.release();await h.ctx.close();}
}
(async()=>{
  const engines = process.env.LTS_TEST_CHROMIUM ? ['chromium'] : (process.env.LTS_CHAT_BROWSERS||'chromium,webkit').split(',');
  for(const engine of engines){
    const type = {chromium,webkit}[engine.trim()];
    assert(type,'supported test browser');
    const browser=await type.launch({executablePath:process.env.LTS_TEST_CHROMIUM,
      proxy:{server:'http://127.0.0.1:1',bypass:'127.0.0.1'}});
    try{
      for (const [w,h] of [[393,852],[1366,900]])
        for(const mode of ['healthy','failed','empty','disabled','incomplete','inconsistent','duplicate'])
          await test(browser,w,h,mode);
    } finally {await browser.close();}
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
