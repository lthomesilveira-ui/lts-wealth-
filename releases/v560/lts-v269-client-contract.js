/* Presentation negotiation only. Existing authentication and ownership checks are unchanged. */
(function(root){
 'use strict';
 const previous=root.fetch.bind(root),origin='https://tadhkamnwtsbdozwkyut.supabase.co',capability='lts-wealth-v269-c6-completeness';
 const prepared=new Set(['lts_browser_month_overview_v393','lts_browser_flow_v242','lts_browser_card_cycles_v226','lts_browser_card_cycles_v229','lts_browser_card_detail_v226','lts_browser_product_v1','lts_browser_open_v556']);
 const partialReaders=new Set(["lts_browser_dashboard_cockpit_v1","lts_browser_month_overview_v393","lts_browser_expenses_v229","lts_browser_monthly_v229","lts_browser_wealth_detail_v242","lts_browser_awards_v178","lts_browser_expense_review_queue_v229","lts_browser_income_review_queue_v296","lts_browser_card_review_queue_v312","lts_browser_expense_detail_v374","lts_browser_expense_composition_v374","lts_browser_expense_scope_detail_v374"]);
 const parsedProducts=new WeakMap();
 let stateKnown=false,incomplete=false,sequence=0,accepted=0,acceptedEpoch=-1,acceptedRevision=null;
 root.__LTS_V269_COMPLETENESS=()=>({known:stateKnown,incomplete,revision:acceptedRevision});
 root.fetch=async function(input,init){
  let url;try{url=new URL(typeof input==='string'?input:input?.url||String(input),root.location?.href);}catch{return previous(input,init);}
  if(url.origin!==origin||!url.pathname.startsWith('/rest/v1/rpc/'))return previous(input,init);
  let reader=url.pathname.split('/').pop();
  if(['lts_browser_flow_v3','lts_browser_flow_v4','lts_browser_flow_v241'].includes(reader)){reader='lts_browser_flow_v242';url.pathname='/rest/v1/rpc/'+reader;}
  if(!prepared.has(reader)&&!partialReaders.has(reader))return previous(input,init);
  const headers=new Headers(input instanceof Request?input.headers:undefined);
  new Headers(init?.headers).forEach((v,k)=>headers.set(k,v));headers.set('x-client-info',partialReaders.has(reader)?'lts-wealth-v516-partial-reports':capability);
  const target=input instanceof Request?new Request(url.href,input):url.href;
  const issued=++sequence,response=await previous(target,{...init,headers});
  if(response.ok){
   try{const data=await response.clone().json();parsedProducts.set(response,data);const uncertain=data.source_complete===false||(data.source_complete!==true&&!partialReaders.has(reader)&&(data.complete===false||data.mvp?.complete===false));const globalRead=['lts_browser_product_v1','lts_browser_open_v556','lts_browser_flow_v242'].includes(reader);const epoch=Number.isFinite(data.source_epoch)?data.source_epoch:null;const canRecover=!incomplete||(data.source_complete===true&&typeof data.source_revision==='string'&&epoch!==null&&epoch>=acceptedEpoch);if((uncertain&&(epoch===null?issued>=accepted:epoch>acceptedEpoch||(epoch===acceptedEpoch&&issued>=accepted)))||(globalRead&&issued>=accepted&&canRecover)){accepted=Math.max(accepted,issued);if(epoch!==null)acceptedEpoch=Math.max(acceptedEpoch,epoch);const changed=uncertain&&(!incomplete||(data.source_revision&&data.source_revision!==acceptedRevision));if(data.source_revision)acceptedRevision=data.source_revision;stateKnown=true;incomplete=uncertain;if(changed)root.document?.querySelectorAll('dialog[open],#v178Drawer').forEach(x=>{if(x.id==='wealthChat'&&root.LTSWealthChat?.keepDuringPreparation)return;if(x.close)x.close();else x.remove()});root.__LTS_V269_RECHECK?.();}}catch{}
  }
  return response;
 };
 root.__LTS_V269_PRESENTATION={installed:true,capability,takeProduct(response){const value=parsedProducts.get(response);parsedProducts.delete(response);return value;},prepared:[...prepared],authentication_changed:false};
})(window);
