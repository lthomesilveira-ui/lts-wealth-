'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
// Run from repository root. All sessions, replies and financial data are synthetic.
// Set LTS_CHAT_SCREENSHOTS to a private directory for optional visual evidence.
const root=path.resolve(process.env.LTS_PROJECT_ROOT||process.cwd());
const shots=process.env.LTS_CHAT_SCREENSHOTS;
let base,setup;
const server=require('node:http').createServer((req,res)=>{
 const src=path.basename(new URL(req.url,base).pathname);
 if (!/^[a-zA-Z0-9._-]+\.(?:css|js|html)$/.test(src)) return res.writeHead(404).end();
 const from=path.join(root,'releases/v529',src);
 if(!fs.existsSync(from))return res.writeHead(404).end();
 const body=fs.readFileSync(from,'utf8');
 res.writeHead(200,{'Content-Type':(src.endsWith('css')?'text/css':src.endsWith('js')?'text/javascript':'text/html')+'; charset=utf-8'});res.end(body);
});
async function test(width, browser){
 const {ctx,page,errors,writes}=await setup(browser,width,800);
 const capture=async state=>{
   if(shots)await page.screenshot({path:path.join(shots,'chat-'+state+'-'+width+'.png')});
 };
 const queue={
   card:[{source_ref:'a',source_refs:['a','b'],decision_key:'order-a',series_size:2,description:'Loja de teste',amount:44.20,account_source:'Banco de teste',event_date:'2026-10-28',raw_hash:'a'.repeat(64),installment_numbers:[1,2]},
     {source_ref:'d',source_refs:['d'],decision_key:'order-d',conflict:true,description:'Loja com conflito',amount:62,account_source:'Banco B',event_date:'2026-10-28',raw_hash:'d'.repeat(64)}],
   income:[{source:'open_finance',source_ref:'i',description:'Crédito de teste',event_date:'2026-10-28',account:'Banco de teste',signed_amount:20,editable:true}],
   expense:[{key:'E',source_table:'ledger',source_ref:'e',date:'2026-10-28',description:'Despesa de teste',amount:12,account_source:'Banco de teste',question_kind:'classification'}]
 };
 const history=[],records=[],categories=['Alimentação','Vestuário','Presentes'];
 let failCard=false;
 await ctx.route('**/rpc/lts_browser_card_category_options_v226',route=>route.fulfill({json:{ok:true,categories,aliases:{'Roupa':'Vestuário','Pessoa Alfa — Vestuário':'Vestuário'}}}));
 await ctx.route('**/rpc/lts_*_review_queue_v*',async route=>{
  const kind=route.request().url().split('_review_queue_')[0].split('_').at(-1),r=queue[kind];if(!r)return route.fallback();
  if(failCard&&kind==='card')return route.fulfill({status:400,json:{error:'Bad'}});
  const a=route.request().postDataJSON();
  const rows=kind==='expense'&&queue.card.some(x=>x.source_ref==='a')?[...r,{key:'overlap',source_table:'lts_open_finance_staging',question_kind:'classification',source_ref:'b',description:'Parcela duplicada'}]:[...r];
  const index=kind==='card'?{decision_keys:rows.map(r=>r.decision_key),review_source_refs:rows.flatMap(r=>r.source_refs)}:{};
  await route.fulfill({json:{ok:kind==='expense'?undefined:true,from:a.p_from,to:a.p_to,offset:0,row_count:rows.length,matched_count:rows.length,additional_count:rows.length,
    category_options:categories,beneficiary_options:['Pessoa Alfa','Pessoa Beta'],next_offset:null,rows,...index,
    decision_rows:rows,pending_projections:[],projection_decisions:[
      {event_date:'2026-10-29',signed_amount:200,description:'Previsão sem confirmação',account:'Banco de teste',source_ref:'deposit'},
      {event_date:'2026-10-30',signed_amount:100,description:'Vence hoje',account:'Banco de teste',source_ref:'future'}
    ]}});
 });
 await ctx.route('**/rpc/lts_browser_card_review_save_v312',async route=>{
  const a=route.request().postDataJSON();
  records.push(a);
  queue.card=queue.card.filter(x=>x.source_ref!==a.p_source_id);await route.fulfill({json:{ok:true}});
 });
 await ctx.route('**/rpc/lts_browser_expense_review_decision_v229',async route=>{
  const a=route.request().postDataJSON();
  records.push(a);
  queue.expense=[];await route.fulfill({json:{ok:true}});
 });
 await ctx.route('**/rpc/lts_browser_income_category_v183',async route=>{
  const a=route.request().postDataJSON();
  if(a.p_category){records.push(a);queue.income=[];}
  await route.fulfill({json:{ok:true,editable:true,token:'preview',options:['Salário','Reembolso'],saved:!!a.p_category}});
 });
 await ctx.route('**/rpc/lts_chat_history_v529',async route=>{
  const a=route.request().postDataJSON();
  if(a.p_append)history.push(...a.p_append);
  await route.fulfill({json:history});
 });
 page.on('pageerror',err=>console.error(err.message,err.stack?.slice(0,280)));
 try{
  await page.goto(base+'/releases/v529/app.html');
  const f=page.frames().find(x=>x.url().includes('index.html'));
  await f.waitForFunction(()=>window.__LTS_V312_CARD_REVIEW?.commit && D&&!N.classList.contains('hidden'));
  const c=f.locator('#wealthChatOpen');
  await c.waitFor({timeout:4000});
  const result=await f.evaluate(()=>({rects:[...document.querySelectorAll('.brand,#wealthChatOpen,#logout,#accountPasswordOpen,#nav')].filter(x=>x.getClientRects().length).map(x=>[x.id||x.className,...['x','y','width','height'].map(k=>Math.round(x.getBoundingClientRect()[k]))]),vw:innerWidth,sw:document.scrollingElement.scrollWidth}));
  const privateWords=/rpc|backend|source_ref|source_fingerprint|_v\d{3}|payload|raw_hash|sqlstate/i;
  assert.doesNotMatch(await c.innerText(),privateWords);
  assert.equal(await f.locator('#wealthChat').count(),0);
  assert.equal(result.vw,result.sw);
  assert(result.rects.every(([,x,,w])=>x>=0&&x+w<=width));
  await capture('closed');
  await f.evaluate(()=>{const cards=window.__LTS_V312_CARD_REVIEW;if (!cards.people.length)throw Error('people');Object.assign(cards,{people:['Pessoa Alfa','Pessoa Beta']})});
  await f.evaluate(()=>{window.LTSWealthPush={status:()=>({enabled:false,label:'Ativar avisos neste aparelho',hint:'No iPhone, abra o Wealth pela Tela de Início.'}),toggle:()=>({enabled:true,label:'Desativar avisos',hint:'Avisos ativos'})}});
  await c.click();
  const chat=f.locator('#wealthChat'),items=chat.locator('.wc-item');
  const ask=async text=>{await chat.locator('input').fill(text);await chat.locator('.wc-form button').click()};
  await items.first().waitFor({timeout:5000});
  assert.equal(await items.count(),5);
  assert.equal(await chat.getByText('Vence hoje').count(),0);
  assert.equal(await chat.getByText('Parcela duplicada').count(),0);
  assert.equal(await chat.getByText('Previsão sem confirmação').count(),1);
  assert.doesNotMatch(await chat.innerText(),privateWords);
  queue.card[1].description='Outro conflito';
  await f.evaluate(()=>window.dispatchEvent(new Event('lts:open-chat')));
  await chat.getByText('Outro conflito').waitFor();
  await capture('open');
  await chat.locator('.wc-notice button').click();
  assert.equal(await chat.locator('.wc-notice button').innerText(),'Desativar avisos');
  const confirm=chat.locator('.wc-edit .wc-primary');
  await ask('1: Roupa');
  await confirm.waitFor();
  assert.equal(await confirm.isDisabled(),true);
  assert.equal(await chat.locator('[name=category]').inputValue(),'Vestuário');
  await ask('Pessoa Alfa');
  assert.equal(await confirm.isEnabled(),true);
  await ask('Não foi vestuário Pessoa Alfa');
  assert.equal(await confirm.isEnabled(),false);
  await ask('1: Vestuário Pessoa Alfa');
  await confirm.waitFor();
  await f.evaluate(()=>window.dispatchEvent(new Event('lts:open-chat')));
  assert.equal(records.length,0);
  assert.equal(await chat.locator('[name=category]').inputValue(),'Vestuário');
  assert.equal(await chat.locator('[name=beneficiary]').inputValue(),'Pessoa Alfa');
  await capture('edit');
  await confirm.evaluate(btn=>{btn.click();btn.click();});
  await f.waitForFunction(()=>document.querySelectorAll('.wc-item').length===4);
  assert.equal(records.length,1);assert.equal(records[0].p_source_id,'a');assert.equal(records[0].p_beneficiary,'Pessoa Alfa');
  await ask('1: Vestuário Pessoa Beta');
  assert.equal(await chat.getByText('Abrir Ações').count(),1);
  assert.equal(records.length,1);
  await ask('2: Salário');
  await confirm.waitFor();
  await ask('confirmo');
  await f.waitForFunction(()=>document.querySelectorAll('.wc-item').length===3);
  assert.equal(records[1].p_expected,'preview');
  await ask('2: presentes');
  queue.expense[0].amount=38;
  await confirm.click();
  await f.waitForFunction(()=>document.querySelector('.wc-queue')?.innerText.includes('38,00'));
  assert.equal(records.length,2);
  await ask('2: presentes');
  await confirm.click();
  await f.waitForFunction(()=>document.querySelectorAll('.wc-item').length===2);
  assert.equal(records[2].p_category_label,'Presentes');
  await ask('2: ainda vai entrar');
  assert.equal(records.length,3);
  await chat.locator('.wc-close').click();
  failCard=true;
  await f.evaluate(()=>window.dispatchEvent(new Event('lts:open-chat')));
  await chat.locator('.wc-warning').waitFor();
  assert.equal(await items.count(),1);
  assert(history.length>3);
  assert(await chat.locator('.wc-warning').evaluate(x=>x.offsetHeight<innerHeight/3));
  assert.doesNotMatch(await chat.innerText(),privateWords);
  await capture('partial');
  await chat.locator('.wc-close').click();
  await f.evaluate(()=>{N.classList.add('hidden')});
  await chat.waitFor({state:'detached'});
  await f.evaluate(()=>{N.classList.remove('hidden');window.LTSWealthChat.open()});
  await chat.locator('summary').click();
  await chat.locator('.wc-past .wc-me').first().waitFor();
  assert.equal(await chat.locator('.wc-past button').count(),0);
  assert.equal(records.length,3);
  await f.evaluate(()=>{N.classList.add('hidden');});
  await chat.waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
  assert.deepEqual(writes,[]);
  assert.equal(new Set(history.map(row=>row.id)).size,history.length);
  assert(history.every(row=>['user','assistant'].includes(row.role)&&row.text.length<=1400&&
     Object.keys(row).sort().join(',')==='at,id,role,text'));
  console.log(width,'PASS');
 } finally {await ctx.close()}
}
async function run() {
 if(shots)fs.mkdirSync(shots,{recursive:true});
 await new Promise((resolve,reject)=>server.on('error',reject).listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  process.env.LTS_BROWSER_BASE=base='http://127.0.0.1:'+server.address().port;
  setup=require(path.join(root,'.github/scripts/lts_v382_browser.cjs')).setup;
  const local=path.join(root,'chrome-test');
  browser=await chromium.launch({
    executablePath:process.env.LTS_CHROME_BIN || (fs.existsSync(local)?local:undefined),
    proxy:{server:'http://127.0.0.1:1',bypass:'127.0.0.1'}
  });
  for(const widths of [[390,1366],[320,375,360]])
    await Promise.all(widths.map(width=>test(width,browser)));
 } finally {
   server.close();
   if(browser)await browser.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
