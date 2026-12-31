/* Shared authenticated chat access. Financial report readiness is independent. */
(() => {
  'use strict';
  if(window.LTSChatHost553)return;
  const executive=typeof BOOT==='undefined';
  if(executive)document.body.dataset.ltsChatHost='root';
  if(!window.LTSAccess552)try{window.LTSAccess552=window.parent.LTSAccess552;}catch{}
  let owner=null,generation=0,catalog=null,reading=null;
  function boot(){
    const current=window.LTSAccess552?.owner()||null;
    if(current!==owner){owner=current;generation++;catalog=null;reading=null;}
    return {generation,phase:owner&&!LO.classList.contains('hidden')?'ready':'idle',logout:!owner};
  }
  const current=()=>boot().generation;
  async function rpc(name,args){
    const before=current();
    if(boot().phase!=='ready')throw Error('session');
    const reply=await S.rpc(name,args);
    if(before!==current()||boot().phase!=='ready')throw Error('session');
    if(reply?.error)throw reply.error;
    return reply?.data;
  }
  const registry={
    async get(){
      boot();if(catalog)return catalog;
      if(reading)return reading;
      const before=current();
      reading=rpc('lts_browser_card_category_options_v226',{}).then(data=>{
        if(before!==current()||!Array.isArray(data?.categories))throw Error('catalog');
        catalog=data;return data;
      }).finally(()=>{if(before===current())reading=null;});
      return reading;
    },
    canonical(value){boot();return catalog?.aliases?.[value]||value;}
  };
  const people=['Lucas','Larissa','Benjamin','Rafiki'];
  async function commitCard(row,category,beneficiary){
    const before=current();
    try{
      const result=await rpc('lts_browser_card_review_save_v312',{p_source_id:row.source_ref,
        p_expected_raw_hash:row.raw_hash,p_category:category,p_beneficiary:beneficiary||null});
      if(before!==current()||result?.ok!==true||result.source_id!==row.source_ref||result.category!==category)return false;
      if(!(result.already_classified===true&&!Object.hasOwn(result,'beneficiary'))&&result.beneficiary!==(beneficiary||null))return false;
      window.dispatchEvent(new CustomEvent('lts:card-classified',{detail:{sourceRef:row.source_ref,sourceRefs:row.source_refs,
        decisionKey:row.decision_key,category,beneficiary,row}}));
      return true;
    }catch{return false;}
  }
  async function commitExpense(row,category,beneficiary,property){
    try{
      const reply=await rpc('lts_browser_expense_review_decision_v229',{p_source_table:row.source_table,
        p_source_ref:row.source_ref,p_category_label:category,p_beneficiary:beneficiary,p_property_code:property});
      const check=window.LTSReviewRead||window.parent.LTSReviewRead;
      return check.confirmed(reply,row);
    }catch{return false;}
  }
  window.LTSChatHost553=Object.freeze({boot,catalog:registry,people,commitCard,commitExpense});
  // Preserve the native mobile controls and their independent state.
  if(!window.LTSCategoryRegistry)window.LTSCategoryRegistry=registry;
  if(executive){
    window.__LTS_V312_CARD_REVIEW={people,commit:commitCard};
    window.__LTS_V181_REGRESSION_CLOSURE={commitExpense};
  }
})();
