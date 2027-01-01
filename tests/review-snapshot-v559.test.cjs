'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('releases/v559/review-snapshot.js','utf8');
function snapshot(){
 const empty=()=>({complete:true,rows:[],row_count:0,matched_count:0,next_offset:null,projection_decisions:[],review_source_refs:[]});
 return {ok:true,complete:true,counts:{card:0,income:0,expense:0,due:0,total:0},sources:{card:empty(),income:empty(),expense:empty()}};
}
function harness(reply){
 let owner='owner-a',calls=0;const events=[];
 const window={LTSAccess552:{owner:()=>owner},dispatchEvent:e=>events.push(e.type)};
 const S={rpc:async(name)=>{calls++;assert.equal(name,'lts_browser_review_snapshot_v556');return typeof reply==='function'?reply():{data:reply,error:null};}};
 const context={window,S,document:{querySelectorAll:()=>[]},today:()=> '2027-01-01',Event:class{constructor(type){this.type=type;}},Date,Set,Map,Number,JSON,Error};
 vm.runInNewContext(source,context);
 return {api:window.LTSReviewSnapshot556,S,events,get calls(){return calls;},setOwner:x=>owner=x};
}
test('one exact snapshot supplies all three lists concurrently',async()=>{
 const h=harness(snapshot()),args={p_from:'2013-10-10',p_to:'2027-01-01',p_offset:0,p_limit:25,p_query:null};
 await h.api.read();
 const before=h.calls;
 const results=await Promise.all([h.api.read(),...['card','income','expense'].map(k=>h.S.rpc({card:'lts_browser_card_review_queue_v312',income:'lts_browser_income_review_queue_v296',expense:'lts_browser_expense_review_queue_v229'}[k],args))]);
 assert.equal(h.calls-before,1);assert.equal(results[0].counts.total,0);for(const r of results.slice(1))assert.equal(r.data.row_count,0);
});
test('failed refresh preserves the last complete count and exposes the error',async()=>{
 let fail=false;const j=snapshot();j.sources.expense.projection_decisions=[{source_ref:'due-1',account:'Itaú',event_date:'2026-12-31',signed_amount:-10}];j.counts.due=j.counts.total=1;
 const h=harness(()=>fail?{data:null,error:{code:'57014',message:'fixture timeout'}}:{data:j,error:null});
 await h.api.read();fail=true;h.api.invalidate();assert.equal(h.api.current.counts.total,1);
 await assert.rejects(h.api.read());assert.equal(h.api.current.counts.total,1);assert.equal(h.api.failure.code,'57014');
});
test('subtotals cannot disagree even when the total matches',async()=>{
 const j=snapshot();j.counts.card=1;j.counts.income=-1;const h=harness(j);await assert.rejects(h.api.read(),/subtotal/);assert.equal(h.api.current,null);
});
test('a receipt removes the same card once, including its duplicate expense representation',async()=>{
 const j=snapshot(),card={decision_key:'purchase-1',source_ref:'ref-1',source_refs:['ref-1']};
 j.sources.card={...j.sources.card,rows:[card],row_count:1,review_source_refs:['ref-1'],decision_keys:['purchase-1']};
 j.sources.expense={...j.sources.expense,rows:[{key:'expense-1',source_table:'lts_open_finance_staging',source_ref:'ref-1',question_kind:'classification'}],row_count:1};j.counts.card=j.counts.total=1;
 const h=harness(j);await h.api.read();const item=h.api.items(h.api.current)[0];h.api.confirmed(item);h.api.confirmed(item);
 assert.equal(h.api.current.counts.total,0);assert.equal(h.api.items(h.api.current).length,0);assert.equal(h.api.current.sources.expense.rows.length,0);
});
test('a confirmed payment advances the same complete queue',async()=>{
 const j=snapshot();j.sources.expense.projection_decisions=[{source_ref:'due-1',account:'Itaú',event_date:'2026-12-31',signed_amount:-10}];j.counts.due=j.counts.total=1;
 const h=harness(j);await h.api.read();h.api.confirmed(h.api.items(h.api.current)[0]);assert.equal(h.api.current.counts.total,0);
});
test('another owner never receives the previous complete snapshot',async()=>{
 const h=harness(snapshot());await h.api.read();h.setOwner('owner-b');assert.equal(h.api.current,null);await h.api.read();assert.equal(h.calls,2);
});

function visibleCounts(current,failure=null){
 const {JSDOM}=require('jsdom');
 const dom=new JSDOM('<body><nav id="nav"><button data-v="Atualizações">Atualizações</button></nav><main class="v168-updates"><strong data-v526-count>2+</strong><p data-v526-partial="true">Contagem parcial · 2 decisões pendentes</p><section data-section="decisions"><div class="v526-content"></div></section></main></body>',{runScripts:'outside-only'});
 const w=dom.window;let paint;
 w.requestAnimationFrame=fn=>{paint=fn;return 1;};
 w.LTSAccess552={owner:()=> 'fixture-owner'};
 w.LTSReviewSnapshot556={current,failure};
 w.LTSDecisionList=()=>({otherChecks:2,otherCheckRows:[{type:'maintenance_request',action:'invoice_manual_update',title:'C6 · 02/2027'},{type:'maintenance_request',action:'invoice_manual_update',title:'Aeternum · 02/2027'}]});
 w.eval(fs.readFileSync('releases/v559/decision-counts.js','utf8'));paint();
 return dom;
}
test('zero financial decisions and two future invoices have distinct visible labels',()=>{
 const dom=visibleCounts(snapshot()),d=dom.window.document;
 try{
  assert.equal(d.querySelector('[data-v526-count]').textContent,'0');
  assert.equal(d.querySelector('.lts-classification-badge').textContent,'0');
  assert.match(d.querySelector('[data-other-checks559]').textContent,/2 faturas futuras a conferir: C6 · 02\/2027; Aeternum · 02\/2027/);
  assert.match(d.querySelector('[data-other-checks559]').textContent,/Fora da fila financeira/);
  assert.equal(d.querySelector('[data-v526-partial]'),null);
  assert.doesNotMatch(d.body.textContent,/2 decisões pendentes|Contagem parcial|2\+/);
 }finally{dom.window.close();}
});
test('an unknown queue has no invented zero or partial numeric badge',()=>{
 const dom=visibleCounts(null),d=dom.window.document;
 try{
  assert.equal(d.querySelector('[data-v526-count]').textContent,'…');
  assert.equal(d.querySelector('.lts-classification-badge').textContent,'…');
  assert.match(d.querySelector('[data-v526-partial]').textContent,/Conferindo a fila financeira/);
  assert.doesNotMatch(d.body.textContent,/2 decisões pendentes|Contagem parcial|2\+/);
 }finally{dom.window.close();}
});
test('a last verified zero is visibly stale when the next check fails',()=>{
 const dom=visibleCounts(snapshot(),{code:'57014'}),d=dom.window.document;
 try{
  assert.equal(d.querySelector('[data-v526-count]').textContent,'0');
  assert.match(d.querySelector('#nav button').getAttribute('aria-label'),/última conferência completa; atualização indisponível/);
  assert.match(d.querySelector('[role="alert"]').textContent,/última conferência completa/);
  assert.match(d.querySelector('[data-v526-partial]').textContent,/Não foi possível conferir/);
 }finally{dom.window.close();}
});
