'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
// Run from repository root. All sessions, replies and financial data are synthetic.
// Set LTS_ORDER_SCREENSHOTS to a private directory for optional visual evidence.
const root=path.resolve(process.env.LTS_PROJECT_ROOT||process.cwd());
const shots=process.env.LTS_ORDER_SCREENSHOTS;
let base,setup;
const server=require('node:http').createServer((req,res)=>{
 const src=path.basename(new URL(req.url,base).pathname);
 if (!/^[a-zA-Z0-9._-]+\.(?:css|js|html)$/.test(src)) return res.writeHead(404).end();
 const from=path.join(root,'releases/v530',src);
 if(!fs.existsSync(from))return res.writeHead(404).end();
 const body=fs.readFileSync(from,'utf8');
 res.writeHead(200,{'Content-Type':(src.endsWith('css')?'text/css':src.endsWith('js')?'text/javascript':'text/html')+'; charset=utf-8'});res.end(body);
});
async function test(width, browser){
 const {ctx,page,errors,writes}=await setup(browser,width,800);
 const capture=async state=>{
   if(shots)await page.screenshot({path:path.join(shots,'chat-'+state+'-'+width+'.png')});
 };
 const hint={category:'Livros',basis:'documentary_receipt',evidence:{verified_order:true},
   requires_confirmation:true,beneficiary:null,confidence:'moderate',
   note:'O pedido contém um livro de ficção de uma loja de teste.'};
 const order=(key,extra={})=>({
  source_ref:key+'-1',source_refs:[key+'-1',key+'-2'],decision_key:'order-'+key,
  event_date:'2026-10-28',amount:12.34,currency:'BRL',account_source:'Cartão fictício',
  series_size:2,description:'Loja de teste',raw_hash:'a'.repeat(64),installment_numbers:[1,2],
  suggestion:{...hint},...extra
 });
 const rows=[
   order('a'),
   order('b',{suggestion:{category:'Livros',note:'Histórico genérico'}}),
   order('c',{conflict:true}),
   order('d',{confirmed_exceptions:[{installment_number:3,category:'Outra categoria'}]}),
   order('e',{series_size:1,source_refs:['e-1'],suggestion:{category:'Livros'}}),
   order('f',{suggestion:{...hint,evidence:{verified_order:false}}}),
   order('g',{suggestion:{...hint,requires_confirmation:false}}),
   order('h',{suggestion:{...hint,beneficiary:'Pessoa fictícia'}})
 ];
 const categories=['Livros','Presentes','Outra categoria'];
 const records=[],history=[];
 let failures=0,reads=0,failSave=true,failStatus=503;
 await ctx.route('**/rpc/lts_browser_card_category_options_v226',
   route=>route.fulfill({json:{ok:true,categories,aliases:{}}}));
 await ctx.route('**/rpc/lts_*_review_queue_v*',async route=>{
  const a=route.request().postDataJSON();
  const card=route.request().url().includes('card_review_queue');
  if(card&&a.p_limit===25){
    reads++;
    if(failures>0){
     failures--;
     return route.fulfill({status:failStatus,json:{message:'temporary'}});
    }
  }
  const list=card?rows:[];
  const index=card?{decision_keys:rows.map(r=>r.decision_key),review_source_refs:rows.flatMap(r=>r.source_refs)}:{};
  await route.fulfill({json:{ok:true,from:a.p_from,to:a.p_to,offset:0,row_count:list.length,matched_count:list.length,additional_count:list.length,
    category_options:categories,next_offset:null,rows:list,...index,
    decision_rows:list,pending_projections:[],projection_decisions:[]}});
 });
 await ctx.route('**/rpc/lts_browser_card_review_save_v312',async route=>{
  const a=route.request().postDataJSON();
  records.push(a);
  if(failSave){
   failSave=false;
   return route.fulfill({status:500,json:{message:'test failure'}});
  }
  const index=rows.findIndex(item=>item.source_ref===a.p_source_id);
  assert(index>=0);
  rows.splice(index,1);
  await route.fulfill({json:{ok:true}});
 });
 await ctx.route('**/rpc/lts_chat_history_v529',async route=>{
  const a=route.request().postDataJSON();
  if(a.p_append)history.push(...a.p_append);
  await route.fulfill({json:history});
 });
 try {
  await page.goto(base+'/releases/v530/app.html');
  const f=page.frames().find(x=>x.url().includes('index.html'));
  await f.waitForFunction(()=>window.__LTS_V312_CARD_REVIEW?.commit && D&&!N.classList.contains('hidden'));
  await f.evaluate(()=>{V='Atualizações';renderNav();render()});
  const row=n=>f.locator('#v312CardReview [data-card-index="'+n+'"]');
  await row(0).waitFor({state:'attached'});
  assert.equal(await row(0).locator('[data-v312-confirm]').count(),0);
  assert.equal(await row(0).locator('.lts-card-review-suggestion').count(),1);
  for(const n of [1,2,3,5,6,7])assert.equal(await row(n).locator('.lts-card-review-suggestion').count(),0);
  assert.equal(await row(4).locator('[data-v312-confirm]').count(),1,'ordinary quick classification remains available');
  const modal=f.locator('#v312CardDialog');
  const show=async i=>{
   await f.evaluate(i=>{const c=window.__LTS_V312_CARD_REVIEW;c.open(c.state.data.rows[i])},i);
   await modal.waitFor();
  };
  await show(0);
  assert.equal(await modal.locator('[name=category]').inputValue(),'Livros');
  assert.equal(await modal.locator('[name=beneficiary]').inputValue(),'');
  await modal.locator('details').filter({hasText:'Por que sugerimos'}).locator('summary').click();
  assert((await modal.innerText()).includes(hint.note));
  await modal.evaluate(el=>el.scrollTop=el.scrollHeight);
  await capture('order');
  await modal.locator('[name=category]').selectOption('Presentes');
  await modal.locator('[data-v312-close]').click();
  await show(0);
  assert.equal(await modal.locator('[name=category]').inputValue(),'Presentes','explicit edit survives reopening');
  await modal.locator('[data-v312-close]').click();
  for(const n of [1,2,3,5,6,7]){
   await show(n);
   assert.equal(await modal.locator('[name=category]').inputValue(),'');
   await modal.locator('[data-v312-close]').click();
  }
  assert.equal(records.length,0);
  failures=1;
  const open=()=>f.evaluate(()=>window.LTSWealthChat.open());
  const chat=f.locator('#wealthChat');
  const warning=chat.locator('.wc-warning');
  const items=chat.locator('.wc-item');
  const confirm=chat.locator('.wc-edit .wc-primary');
  const select=chat.locator('[name=category]');
  const waitReady=()=>f.waitForFunction(()=>!document.querySelector('#wealthChat .wc-form button')?.disabled);
  await open();
  await warning.filter({hasText:'Vou tentar novamente.'}).waitFor();
  await capture('retry');
  await waitReady();
  assert.equal(reads,2,'one retry for a failed list');
  assert.equal(await warning.count(),0);
  assert.equal(await items.count(),8);
  assert.equal(await items.nth(0).locator('.wc-suggest').count(),1);
  assert((await items.nth(0).innerText()).includes(hint.note));
  for(const n of [1,2,3,5,6,7])assert.equal(await items.nth(n).locator('.wc-suggest').count(),0);
  await items.first().click();
  await confirm.waitFor();
  assert.equal(await select.inputValue(),'Livros');
  assert((await chat.innerText()).includes(hint.note));
  await capture('order-chat');
  await select.selectOption('Presentes');
  const refresh=chat.locator('.wc-bar button').first();
  failures=1;
  await refresh.click();
  await warning.waitFor();
  await waitReady();
  assert.equal(await select.inputValue(),'Presentes','a successful retry preserves an edited draft');
  assert.equal(records.length,0);
  await confirm.click();
  await waitReady();
  assert.equal(records.length,1,'a failed writer must never be replayed');
  assert.equal(records[0].p_source_id,'a-1');
  assert.equal(records[0].p_category,'Presentes');
  assert.equal(await select.inputValue(),'Presentes','same unchanged purchase is ready for manual review');
  assert((await chat.innerText()).includes('Não consegui confirmar'));
  await capture('manual-review');
  await confirm.click();
  await waitReady();
  assert.equal(records.length,2);
  assert.deepEqual(records[1],records[0]);
  assert.equal(await items.count(),7);
  assert.equal(await select.count(),0);
  // A partial refresh stops after one retry, authentication failures are not retried.
  failures=4;
  let before=reads;
  await refresh.click();
  await waitReady();
  assert.equal(reads-before,2);
  assert((await warning.innerText()).includes('Atualizar'));
  assert.equal(records.length,2);
  failStatus=403;
  before=reads;
  await refresh.click();
  await waitReady();
  assert.equal(reads-before,1);
  assert.equal(records.length,2);
  failStatus=503;
  failures=2;
  before=reads;
  await refresh.click();
  await warning.filter({hasText:'Vou tentar novamente.'}).waitFor();
  await chat.locator('.wc-close').click();
  await page.waitForTimeout(1100);
  assert.equal(reads-before,1,'closing cancels scheduled retries');
  assert.deepEqual(errors,[]);
  assert.deepEqual(writes,[]);
  console.log(width,'PASS');
 }finally{await ctx.close();}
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
  for(const widths of [[390,1366]])
    await Promise.all(widths.map(width=>test(width,browser)));
 } finally {
   server.close();
   if(browser)await browser.close();
 }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
