'use strict';
// Adapt the existing fictional per-source responses to the consolidated read.
// Production APIs and credentials are never used by this fixture adapter.
module.exports=async function install(ctx,fixture,now){
 const route=ctx.route.bind(ctx),handlers=[];
 const matches=(p,url)=>p instanceof RegExp?(p.lastIndex=0,p.test(url)):new RegExp('^'+p.split('*').map(x=>x.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$').test(url);
 async function source(name,args,start=handlers.length-1){
  const url='https://tadhkamnwtsbdozwkyut.supabase.co/rest/v1/rpc/'+name;
  for(let i=start;i>=0;i--){
   const h=handlers[i];if(!matches(h.pattern,url))continue;
   let data,answered=false;
   const request={url:()=>url,method:()=> 'POST',postDataJSON:()=>args,postData:()=>JSON.stringify(args),headers:()=>({'content-type':'application/json'})};
   const fake={request:()=>request,fulfill:async r=>{if(r.status>=400)throw Error('fictional source unavailable');data=r.json??JSON.parse(r.body);answered=true;},fallback:async()=>{data=await source(name,args,i-1);answered=true;},continue:async()=>{data=await source(name,args,i-1);answered=true;},abort:async()=>{throw Error('fictional source unavailable');}};
   await h.fn(fake);if(answered)return data;
  }
  if(/_(?:card|income)_review_queue_/.test(name))return {ok:true,rows:[],row_count:0,matched_count:0,offset:args.p_offset,next_offset:null,category_options:[]};
  return fixture.response(name,args);
 }
 await route('**/rpc/lts_browser_review_snapshot_v556',async r=>{
  try{
   const sources={},to=now.slice(0,10);
   for(const [kind,name]of Object.entries({card:'lts_browser_card_review_queue_v312',income:'lts_browser_income_review_queue_v296',expense:'lts_browser_expense_review_queue_v229'})){
    let off=0,first,rows=[];
    for(let i=0;i<200;i++){
     const part=await source(name,{p_from:'2013-10-10',p_to:to,p_offset:off,p_limit:25,p_query:null});
     if(!Array.isArray(part?.rows)||!Number.isInteger(part.row_count))throw Error('fictional source incomplete');
     first??=part;rows.push(...part.rows);if(part.next_offset==null)break;if(part.next_offset<=off)throw Error('fictional pagination');off=part.next_offset;
    }
    if(rows.length!==first.row_count)throw Error('fictional source incomplete');
    sources[kind]={...first,complete:true,rows,row_count:rows.length,matched_count:rows.length,offset:0,next_offset:null};
   }
   sources.card.review_source_refs??=sources.card.rows.flatMap(x=>x.source_refs||[x.source_ref]);
   sources.expense.projection_decisions??=sources.expense.pending_projections||[];
   const refs=new Set(sources.card.review_source_refs);
   const counts={card:sources.card.rows.length,income:sources.income.rows.length,expense:sources.expense.rows.filter(x=>!(x.source_table==='lts_open_finance_staging'&&x.question_kind==='classification'&&refs.has(x.source_ref))).length,
    due:sources.expense.projection_decisions.filter(x=>x.account&&x.source_ref&&!x.bank_confirmed&&!x.is_suppressed&&!x.excluded&&Number(x.signed_amount)&&(x.contractual_due_date||x.event_date||x.original_date)<to).length};
   counts.total=Object.values(counts).reduce((x,y)=>x+y,0);
   await r.fulfill({json:{ok:true,complete:true,sources,counts}});
  }catch(e){await r.fulfill({status:503,json:{code:'55000',message:e.message}});}
 });
 ctx.route=async(pattern,fn,...options)=>{handlers.push({pattern,fn});return route(pattern,fn,...options);};
};
