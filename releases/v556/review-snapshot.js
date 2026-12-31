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
   if(!r.account||!r.source_ref||r.bank_confirmed||r.is_suppressed||r.excluded||!Number(r.signed_amount))continue;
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
  return j;
 }
 function publish(){if(value){for(const n of document.querySelectorAll('.lts-classification-badge,[data-v526-count],.v168-dashboard .dx1-count'))if(n.textContent!==String(value.counts.total))n.textContent=String(value.counts.total);}window.dispatchEvent(new Event('lts:review-snapshot'));}
 function invalidate(){reset();generation++;pending=null;value=null;error=null;at=0;}
 async function read(){
  if(!reset())throw Error('session');if(value&&Date.now()-at<15000)return value;if(pending)return pending;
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
  const d=value.sources[item.kind];if(!d){invalidate();return;}
  const rows=d.rows.filter(r=>key(item.kind,r)!==item.key),sources={...value.sources,[item.kind]:{...d,rows,row_count:rows.length,matched_count:rows.length}};
  if(item.kind==='card')sources.card={...sources.card,decision_keys:rows.map(r=>r.decision_key),review_source_refs:rows.flatMap(r=>r.source_refs||[r.source_ref])};
  if(item.kind==='expense')sources.expense={...sources.expense,decision_rows:rows};
  const next={...value,sources,counts:{...value.counts,[item.kind]:Math.max(0,value.counts[item.kind]-1),total:value.counts.total-1}};
  value=validate(next);publish();
 }
 window.LTSReviewSnapshot556=Object.freeze({read,invalidate,confirmed,items,key,
  get current(){reset();return value;},get failure(){reset();return error;}});
})();
