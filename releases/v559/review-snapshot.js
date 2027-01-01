/* One owner-scoped, complete queue shared by chat and its count displays. */
(() => {
 'use strict';
 let owner=null,pending=null,value=null,generation=0,error=null,at=0;
 const uid=()=>window.LTSAccess552?.owner()||null;
 function reset(){const next=uid();if(next!==owner){owner=next;generation++;pending=value=null;error=null;at=0;}return owner;}
 const day=()=>typeof today==='function'?today():new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
 const key=(kind,r)=>kind+'|'+(kind==='card'?r.decision_key||r.source_ref:kind==='income'?JSON.stringify([r.source,r.open_finance_id||r.source_ref,r.event_date,r.account]):kind==='due'?r.occurrence_key||JSON.stringify([r.financial_event_id||r.source_ref,r.event_date,r.account]):r.key);
 function items(j){
  const refs=new Set(j.sources.card.review_source_refs||[]),out=[],seen=new Set();
  for(const kind of ['card','income','expense'])for(const r of j.sources[kind].rows){
   if(kind==='expense'&&r.source_table==='lts_open_finance_staging'&&r.question_kind==='classification'&&refs.has(r.source_ref))continue;
   const id=key(kind,r);if(seen.has(id))throw Error('duplicate queue');seen.add(id);out.push({key:id,kind,r});
  }
  for(const r of j.sources.expense.projection_decisions){
    if(!r.account||!r.source_ref||r.bank_confirmed===true||r.bank_confirmed==='true'||r.is_suppressed===true||r.is_suppressed==='true'||r.excluded===true||r.excluded==='true'||!Number(r.signed_amount))continue;
   const date=r.contractual_due_date||r.event_date||r.original_date;if(!/^\d{4}-\d\d-\d\d$/.test(date)||date>=day())continue;
   const row={...r,event_date:date},id=key('due',row);if(seen.has(id))throw Error('duplicate queue');seen.add(id);out.push({key:id,kind:'due',r:row});
  }
  return out;
 }
 function validate(j){
  if(j?.ok!==true||j.complete!==true||!Number.isInteger(j.counts?.total))throw Error('incomplete queue');
  for(const kind of ['card','income','expense']){
   const d=j.sources?.[kind];if(!Array.isArray(d?.rows)||d.row_count!==d.rows.length||d.next_offset!=null||d.complete!==true)throw Error('incomplete queue');
  }
  if(!Array.isArray(j.sources.expense.projection_decisions)||items(j).length!==j.counts.total)throw Error('queue count mismatch');
  for(const kind of ['card','income','expense','due'])if(items(j).filter(x=>x.kind===kind).length!==j.counts[kind])throw Error('queue subtotal mismatch');
  return j;
 }
 function publish(){if(value){for(const n of document.querySelectorAll('.lts-classification-badge,[data-v526-count],.v168-dashboard .dx1-count'))if(n.textContent!==String(value.counts.total))n.textContent=String(value.counts.total);}window.dispatchEvent(new Event('lts:review-snapshot'));}
 function invalidate(){reset();at=0;}
 async function read(options={}){
  if(!reset())throw Error('session');if(pending)return pending;if(!options.force&&value&&Date.now()-at<15000)return value;
  const before=generation;
  pending=(async()=>{
   try{const reply=await S.rpc('lts_browser_review_snapshot_v556',{});if(before!==generation||!reset())throw Error('session');
    if(reply.error)throw reply.error;value=validate(reply.data);at=Date.now();error=null;publish();return value;
   }catch(e){if(before===generation){error=e;publish();}throw e;}
   finally{if(before===generation)pending=null;}
  })();return pending;
 }
 function confirmed(item){
  reset();if(!value)return;
  const all=items(value);if(!all.some(x=>x.key===item.key))return;
  generation++;pending=null;error=null;
  if(item.kind==='due'){
   const expense=value.sources.expense;
   const projection_decisions=expense.projection_decisions.filter(r=>key('due',{...r,event_date:r.contractual_due_date||r.event_date||r.original_date})!==item.key);
   value=validate({...value,sources:{...value.sources,expense:{...expense,projection_decisions}},counts:{...value.counts,due:value.counts.due-1,total:value.counts.total-1}});publish();return;
  }
  const d=value.sources[item.kind];if(!d){invalidate();return;}
  const rows=d.rows.filter(r=>key(item.kind,r)!==item.key),sources={...value.sources,[item.kind]:{...d,rows,row_count:rows.length,matched_count:rows.length}};
  if(item.kind==='card')sources.card={...sources.card,decision_keys:rows.map(r=>r.decision_key),review_source_refs:rows.flatMap(r=>r.source_refs||[r.source_ref])};
  if(item.kind==='expense')sources.expense={...sources.expense,decision_rows:rows};
  if(item.kind==='card'){
   const refs=new Set(item.r.source_refs||[item.r.source_ref]);
   const expenses=sources.expense.rows.filter(r=>!(r.source_table==='lts_open_finance_staging'&&r.question_kind==='classification'&&refs.has(r.source_ref)));
   sources.expense={...sources.expense,rows:expenses,row_count:expenses.length,matched_count:expenses.length,decision_rows:expenses};
  }
  const next={...value,sources,counts:{...value.counts,[item.kind]:Math.max(0,value.counts[item.kind]-1),total:value.counts.total-1}};
  value=validate(next);publish();
 }
 const original=S.rpc.bind(S),readers={lts_browser_card_review_queue_v312:'card',lts_browser_income_review_queue_v296:'income',lts_browser_expense_review_queue_v229:'expense'};
 S.rpc=async function(name,args,...rest){
  const kind=readers[name];
  if(!kind||!reset()||!value||args?.p_from!=='2013-10-10'||args?.p_to!==day()||args?.p_query)return original(name,args,...rest);
  try{const j=await read({force:true}),source=j.sources[kind],offset=Number(args.p_offset||0),limit=Number(args.p_limit||25);
   return {data:{...source,rows:source.rows.slice(offset,offset+limit),offset,next_offset:offset+limit<source.rows.length?offset+limit:null},error:null};
  }catch(e){return {data:null,error:e};}
 };
 window.LTSReviewSnapshot556=Object.freeze({read,invalidate,confirmed,items,key,validate,
  get current(){reset();return value;},get failure(){reset();return error;}});
})();
