'use strict';
// All finance endpoints are intercepted in isolated fictional browser contexts.
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium,webkit}=require('playwright'),{setup}=require('./lts_v382_browser.cjs');
const out=process.env.LTS_CHAT_EVIDENCE_DIR||'qa/v561';fs.mkdirSync(out,{recursive:true});
const sample=process.env.LTS_CHAT_SAMPLE_FILE?JSON.parse(fs.readFileSync(process.env.LTS_CHAT_SAMPLE_FILE)):null;
const categories=['Presentes','Brinquedos e presentes','Saúde','Restaurantes','Vestuário','Educação'];
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function rows(){return Array.from({length:11},(_,i)=>({source_table:'lts_open_finance_staging',source_ref:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),
  source_refs:i===6?['00000000-0000-4000-8000-000000000007','series-b','series-c']:['00000000-0000-4000-8000-'+String(i+1).padStart(12,'0')],decision_key:'review-test-'+i,raw_hash:'b'.repeat(64),
  description:i===0?(sample?.description||'Loja de presentes de teste'):i===6?'Compra parcelada de teste':'Compra de teste '+(i+1),
  amount:i===0?(sample?.amount||17.25):i+12.32,purchase_date:'2026-12-28',account_source:'Cartão fictício',last4:'0000',
  series_size:i===6?3:1}));}
async function run(browser,engine,width,entry){
  const h=await setup(browser,width,852,'2026-12-30T21:41:00Z'),original=rows(),originalHash=digest(original),saved=new Map(),history=[],writes=[],trace=[];
  let current=original.slice(),f,stage='opening';
  const prefix=entry+'-'+engine+'-'+width;
  async function record(event){
    const tested_at=new Date().toISOString();
    const screenshot=process.env.LTS_CHAT_STEP_EVIDENCE==='1'?out+'/'+prefix+'-step-'+String(trace.length+1).padStart(2,'0')+'.png':null;
    if(screenshot)await h.page.screenshot({path:screenshot});
    trace.push({...event,tested_at,...(screenshot?{screenshot}:{})});
  }
  const rpc=(name,fn)=>h.ctx.route('**/rpc/'+name,r=>fn(r,r.request().postDataJSON()));
  await rpc('lts_browser_card_category_options_v226',r=>r.fulfill({json:{ok:true,categories,aliases:{}}}));
  await rpc('lts_*_review_queue_v*',(r,a)=>{
    const kind=r.request().url().split('_review_queue_')[0].split('_').at(-1);
    if(!['card','income','expense'].includes(kind))return r.fallback();
    const list=kind==='card'?current:[];
    return r.fulfill({json:{ok:true,from:a.p_from,to:a.p_to,offset:a.p_offset||0,next_offset:null,row_count:list.length,matched_count:list.length,
      rows:list,category_options:categories,beneficiary_options:['Lucas','Larissa','Benjamin','Rafiki'],property_options:[],
      decision_keys:kind==='card'?list.map(x=>x.decision_key):[],review_source_refs:list.flatMap(x=>x.source_refs),decision_rows:list,projection_decisions:[],pending_projections:[]}});
  });
  await rpc('lts_chat_history_v529',(r,a)=>{if(a.p_append)history.push(...a.p_append);return r.fulfill({json:history});});
  await rpc('lts_browser_card_review_save_v312',(r,a)=>{
    const row=current.find(x=>x.source_ref===a.p_source_id);assert(row,'writer targets a pending exact source');assert.equal(a.p_expected_raw_hash,row.raw_hash);
    const receipt={category:a.p_category,beneficiary:a.p_beneficiary||null,property_code:null,decided_at:'2026-12-30T21:41:'+String(writes.length).padStart(2,'0')+'Z',basis:'authenticated_user_v226'};
    saved.set(row.source_ref,receipt);writes.push({type:'classify',...a});current=current.filter(x=>x!==row);
    return r.fulfill({json:{ok:true,source_id:row.source_ref,category:a.p_category,beneficiary:a.p_beneficiary||null}});
  });
  await rpc('lts_chat_classification_v553',(r,a)=>{
    const prior=saved.get(a.p_source_ref);assert(prior,'correction addresses an actually saved decision');
    if(a.p_action==='preview')return r.fulfill({json:{ok:true,source_table:a.p_source_table,source_ref:a.p_source_ref,receipt:prior}});
    assert.deepEqual(a.p_expected,prior,'compare the previous receipt before changing it');
    const after={...prior,category:a.p_category,beneficiary:a.p_beneficiary||null,decided_at:'2026-12-30T21:42:00Z'};
    saved.set(a.p_source_ref,after);writes.push({type:'correct',...a});
    return r.fulfill({json:{ok:true,source_table:a.p_source_table,source_ref:a.p_source_ref,receipt:after}});
  });

  await rpc('lts_browser_open_v556',(r)=>r.fulfill({json:{...require('./lts_root_v551_fixture.cjs').response('lts_browser_product_v1',{}),complete:true,source_complete:true}}));
  await rpc('lts_browser_review_snapshot_v556',r=>{
    const empty=()=>({ok:true,complete:true,from:'2013-10-10',to:'2026-12-30',offset:0,next_offset:null,row_count:0,matched_count:0,rows:[],decision_rows:[],category_options:categories,beneficiary_options:['Lucas','Larissa','Benjamin','Rafiki'],projection_decisions:[],pending_projections:[]});
    const card={...empty(),row_count:current.length,matched_count:current.length,rows:current,decision_keys:current.map(x=>x.decision_key),review_source_refs:current.flatMap(x=>x.source_refs)};
    return r.fulfill({json:{ok:true,complete:true,sources:{card,income:empty(),expense:empty()},counts:{card:current.length,income:0,expense:0,due:0,total:current.length}}});
  });
  await rpc('lts_browser_card_receipt_v556',(r,a)=>r.fulfill({json:{ok:true,source_ref:a.p_source_id,receipt:saved.get(a.p_source_id)}}));
  if(entry==='root'){
    const fixture=require('./lts_root_v551_fixture.cjs');
    for(const name of ['lts_browser_product_v1','lts_browser_flow_v3','lts_browser_flow_v242','lts_browser_expense_executive_v3'])
      await rpc(name,(r,a)=>r.fulfill({json:fixture.response(name==='lts_browser_flow_v242'?'lts_browser_flow_v3':name,a)}));
  }
  async function ready(){await f.waitForFunction(()=>D&&!N.classList.contains('hidden')&&window.LTSWealthChat);}
  const chat=()=>f.locator('#wealthChat');
  const question=()=>chat().locator('.wc-question strong');
  const count=()=>chat().locator('.wc-bar .wc-data>span');
  async function send(text){
    await chat().locator('.wc-form button').waitFor({state:'visible'});
    await f.waitForFunction(()=>!document.querySelector('#wealthChat .wc-form button').disabled);
    await chat().locator('input.wc-search').fill(text);await chat().locator('.wc-form button').click();
  }
  async function classified(text,category,beneficiary=null){
    const target=await question().innerText(),before=current.length;
    await send(text);
    await chat().getByText(new RegExp('Classifiquei '+target.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+' ·')).waitFor();
    await f.waitForFunction(n=>document.querySelector('#wealthChat .wc-bar .wc-data>span')?.textContent.startsWith(n+' '),before-1);
    const actual=writes.at(-1);assert.equal(actual.p_category,category);assert.equal(actual.p_beneficiary||null,beneficiary);
    assert.notEqual(await question().innerText(),target,'advance without asking again');
    await record({input:text,understood:{category,beneficiary},confirmation:(await chat().locator('.wc-them').allTextContents()).at(-1),before,after:current.length,next:await question().innerText()});
  }
  try{
    await h.page.goto((process.env.LTS_BROWSER_BASE||'http://127.0.0.1:8788').replace(/\/$/,'')+'/'+(entry==='root'?'':'mobile/'));
    if(entry==='root')f=h.page;
    else{
      await h.page.waitForFunction(()=>document.getElementById('wealth')?.contentDocument?.getElementById('shell')?.contentDocument?.body?.dataset.ltsBootState==='ready');
      f=h.page.frames().find(x=>x.url().includes('/releases/v561/index.html'));
    }
    assert(f);await ready();await f.locator('#wealthChatOpen').click();await question().waitFor();
    await count().filter({hasText:'11 pendências'}).waitFor();
    assert.equal(await chat().locator('.wc-manual-picker[open]').count(),0,'manual fallback starts closed');
    await chat().getByRole('button',{name:'Presentes',exact:true}).waitFor({state:'visible'});
    stage='natural language';
    await classified('Essa compra foi presentes','Presentes');
    await h.page.screenshot({path:out+'/'+prefix+'-natural-receipt.png'});
    await classified('foi presentes','Presentes');await classified('presente','Presentes');
    await classified('é saúde da Larissa','Saúde','Larissa');await classified('restaurante','Restaurantes');
    stage='correction';
    const next=await question().innerText(),prior=current.length;
    await send('não, foi presentes');
    await chat().getByText(/Corrigi Compra de teste 5.*Presentes/).waitFor();
    assert.equal(writes.at(-1).type,'correct');assert.equal(writes.at(-1).p_source_ref,original[4].source_ref);
    assert.equal(current.length,prior);assert.equal(await question().innerText(),next,'correction keeps the next question');
    await record({input:'não, foi presentes',understood:{target:original[4].description,category:'Presentes'},confirmation:(await chat().locator('.wc-them').allTextContents()).at(-1),before:prior,after:current.length,next});
    await send('corrige para saúde da Larissa');await chat().getByText(/Corrigi Compra de teste 5.*Saúde.*Larissa/).waitFor();
    assert.equal(writes.at(-1).p_category,'Saúde');assert.equal(writes.at(-1).p_beneficiary,'Larissa');assert.equal(current.length,prior);
    await record({input:'corrige para saúde da Larissa',understood:{category:'Saúde',beneficiary:'Larissa'},confirmation:(await chat().locator('.wc-them').allTextContents()).at(-1),before:prior,after:current.length,next:await question().innerText()});
    stage='skip and same purchase';
    const writesBeforeSkip=writes.length;await send('pula');await question().filter({hasText:'Compra parcelada de teste'}).waitFor();
    assert.equal(writes.length,writesBeforeSkip);assert.equal(current.length,6);
    await record({input:'pula',understood:'defer without classifying',before:6,after:6,next:await question().innerText()});
    await classified('foi presentes','Presentes');
    const beforeBulk=writes.length;await send('todas assim');await chat().getByText(/já vale para as 3 parcelas identificadas/).waitFor();
    assert.equal(writes.length,beforeBulk,'the verified purchase series is not rewritten');assert.equal(current.length,5);
    await record({input:'todas assim',understood:'only the 3 identified installments of the same purchase',confirmation:(await chat().locator('.wc-them').allTextContents()).at(-1),affected_installments:3,before:5,after:5});
    await send('aplica em todas');await chat().getByText(/já vale para as 3 parcelas identificadas/).last().waitFor();assert.equal(writes.length,beforeBulk);
    for(const input of ['pular','depois']){const prev=await question().innerText();await send(input);await f.waitForFunction(prev=>document.querySelector('#wealthChat .wc-question strong')?.textContent!==prev,prev);assert.equal(writes.length,beforeBulk);await record({input,understood:'defer without classifying',before:5,after:5,next:await question().innerText()});}
    stage='person clarification';
    await send('saúde');await chat().getByText('Saúde de quem?',{exact:true}).waitFor();assert.equal(current.length,5);
    await h.page.screenshot({path:out+'/'+prefix+'-person-question.png'});
    await chat().getByRole('button',{name:'Larissa',exact:true}).click();await chat().getByText(/Classifiquei Compra de teste 10.*Saúde.*Larissa/).waitFor();assert.equal(current.length,4);
    await record({input:'saúde → toque Larissa',understood:{category:'Saúde',beneficiary:'Larissa'},confirmation:(await chat().locator('.wc-them').allTextContents()).at(-1),before:5,after:4,next:await question().innerText()});
    stage='final queue';
    await chat().getByRole('button',{name:'Presentes',exact:true}).click();await chat().getByText(/Classifiquei Compra de teste 11.*Presentes/).waitFor();
    await count().filter({hasText:'3 pendências'}).waitFor();assert.equal(current.length,3);
    await chat().getByRole('button',{name:/Ver fila · 3/}).click();
    assert.equal(await chat().locator('.wc-item').count(),3);await h.page.screenshot({path:out+'/'+prefix+'-queue.png'});
    const text=await chat().innerText();assert.doesNotMatch(text,/Não identifiquei a categoria|Digite parte do nome|SQLSTATE|source_ref|payload|lts_browser_/i);
    const geo=await chat().evaluate(e=>({left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,width:innerWidth,height:e.getBoundingClientRect().height,viewport:innerHeight}));
    assert(geo.left>=-1&&geo.right<=geo.width+1&&geo.height<=geo.viewport+2,JSON.stringify(geo));
    assert.equal(digest(original),originalHash,'all original dates, amounts and sources are unchanged');assert.deepEqual(h.errors,[]);
    return {pass:true,tested_at:new Date().toISOString(),engine,width,entry,live_public_entry:h.page.url().startsWith('https:'),synthetic_data:true,private_session:false,production_writes:0,original_queue:11,final_queue:3,deferred:3,classification_writes:writes.filter(x=>x.type==='classify').length,correction_writes:writes.filter(x=>x.type==='correct').length,trace,geometry:geo};
  }catch(error){
    const failure={stage,error:error.stack,errors:h.errors,reads:h.reads,writes,history,body:f?(await f.locator('body').innerText()).slice(0,15000):''};
    console.error(JSON.stringify({fictional_browser_failure:failure}));
    fs.writeFileSync(out+'/'+prefix+'-failure.json',JSON.stringify(failure,null,2));
    await h.page.screenshot({path:out+'/'+prefix+'-failure.png'}).catch(()=>{});throw error;
  }finally{await h.ctx.close();}
}
(async()=>{
  const results=[],engines=process.env.LTS_CHAT_ENGINES?.split(',')||['chromium','webkit'];
  for(const engine of engines){const type=engine==='webkit'?webkit:chromium,browser=await type.launch(engine==='chromium'&&process.env.LTS_CHROMIUM_PATH?{executablePath:process.env.LTS_CHROMIUM_PATH}:{});
    try{for(const width of (process.env.LTS_CHAT_WIDTHS||'390,1366').split(',').map(Number))for(const entry of ['root','mobile'])results.push(await run(browser,engine,width,entry));}finally{await browser.close();}}
  fs.writeFileSync(out+'/chat-result.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));
})().catch(e=>{console.error(e);process.exitCode=1;});
