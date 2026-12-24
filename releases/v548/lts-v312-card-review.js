/* Review every received card observation; learning never turns a suggestion into a decision. */
(function(){
 'use strict';
 const shell=document.getElementById('shell');
 function runtime(){
  if(window.__LTS_V312_CARD_REVIEW)return;
  const cardPeople529=Object.freeze(['Lucas','Larissa','Benjamin','Rafiki']);
  const oldRender=render,oldUpdates=atualizacoes;
  const state={generation:null,sequence:0,decisionRevision:0,loading:false,reload:false,deferredRender:false,error:false,data:null,readAt:0,startedInUpdates:false,offset:0,query:'',drafts:new Map(),saving:new Set(),message:''};
  const current=()=>typeof BOOT==='object'?BOOT.generation:D;
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const label=x=>window.LTSCategoryDisplay?.category(x)||x||'';
  const date=x=>/^\d{4}-\d{2}-\d{2}$/.test(x||'')?x.split('-').reverse().join('/'):'Data não informada';
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const money=r=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:r.currency||'BRL'}).format(Number(r.amount));
  function session(){
   if(state.generation!==current()){
    state.generation=current();state.sequence++;state.loading=false;state.reload=false;state.deferredRender=false;state.error=false;state.data=null;state.readAt=0;state.startedInUpdates=false;state.offset=0;state.query='';state.drafts.clear();state.saving.clear();state.feedbackError=false;state.message='';
    document.getElementById('v312CardDialog')?.close();
   }
  }
  function go(){V='Atualizações';renderNav();render();document.getElementById('v312CardReview')?.scrollIntoView({block:'start'});}
  function notice(){
   document.getElementById('v312CardReviewNotice')?.remove();
   const n=state.data?.row_count;if(!n||V!=='Despesas'||window.__LTS_V168_STATE?.expense?.tab!=='cards')return;
   const head=document.querySelector('.v226-upcoming');if(!head)return;
   const b=document.createElement('button');b.id='v312CardReviewNotice';b.className='v168-btn lts-card-review-notice';
   b.textContent=n+(n===1?' compra':' compras')+' a classificar · Ver em Ações';b.onclick=go;head.insertAdjacentElement('afterend',b);
  }
  async function load(force=false){
   session();if(!D||N.classList.contains('hidden'))return;
   if(state.loading){if(force)state.reload=true;return;}
   const inUpdates=V==='Atualizações';
   if(!force&&Date.now()-state.readAt<300000)return;
   const generation=state.generation,sequence=++state.sequence,revision=state.decisionRevision,query=state.query,offset=state.offset;state.loading=true;
   state.startedInUpdates=inUpdates;
   if(inUpdates)render();
   try{
    const args={p_from:'2013-10-10',p_to:today(),p_offset:offset,p_limit:10,p_query:query||null};
    const applicable=()=>generation===current()&&sequence===state.sequence&&query===state.query&&offset===state.offset
     &&D&&!N.classList.contains('hidden')&&document.visibilityState!=='hidden';
    const reader=window.parent.LTSReviewRead,rpc=S.rpc.bind(S);
    const r=reader ? await reader.read(rpc,'lts_browser_card_review_queue_v312',args,applicable) : await rpc('lts_browser_card_review_queue_v312',args);
    if(generation!==current()||sequence!==state.sequence)return;
    if(revision!==state.decisionRevision||query!==state.query||offset!==state.offset){state.reload=true;return;}
    if(r.error||r.data?.ok!==true||!Array.isArray(r.data.rows)||!Number.isInteger(r.data.row_count)||r.data.row_count<0||r.data.rows.length>r.data.row_count||(r.data.decision_keys!=null&&(!Array.isArray(r.data.decision_keys)||new Set(r.data.decision_keys).size!==r.data.row_count||r.data.rows.some(x=>!x.decision_key||!r.data.decision_keys.includes(x.decision_key)))))throw Error('unavailable');
    state.data=r.data;state.error=false;state.readAt=Date.now();
    if(state.offset>0&&!r.data.rows.length&&r.data.matched_count<=state.offset){state.offset=Math.max(0,Math.floor((r.data.matched_count-1)/10)*10);state.readAt=0;}
   }catch{if(generation===current()&&sequence===state.sequence){state.error=true;state.data=null;state.readAt=Date.now();}}
   finally{
    if(generation===current()&&sequence===state.sequence){state.loading=false;if(V==='Atualizações')render();else{renderNav();notice();}if(state.reload||(!state.error&&state.readAt===0)){state.reload=false;queueMicrotask(()=>load(true));}}
   }
  }
  function panel(){
   const d=state.data,rows=d?.rows||[];
   if(!state.error&&d&&!d.row_count&&!state.query&&!state.offset)return '';
   const header='<article class="v168-card lts-card-review" id="v312CardReview"><div class="v168-cardhead"><h2>Cartões</h2><strong data-v312-count>'+(d?esc(d.row_count):'…')+'</strong></div>';
   const warning=state.error&&!state.loading?'<div class="v526-alert" role="alert">'+(d?'Cartões desatualizados.':'Não foi possível consultar os cartões.')+' <button class="v168-btn" data-v312-retry>Tentar novamente</button></div>':'';
   if(!d)return header+(warning||'<p role="status">Consultando cartões…</p>')+'</article>';
   const search='<form class="lts-card-review-search"><label>Buscar compras<input type="search" name="card-query" maxlength="300" value="'+esc(state.query)+'" placeholder="Descrição, cartão ou final"></label><button type="submit" class="v168-btn">Buscar</button></form>';
   const list=rows.map((r,i)=>({r,i})).sort((a,b)=>Number(!!b.r.conflict)-Number(!!a.r.conflict)).map(({r,i})=>{
    const hint=cardSuggestion(r),suggestion=hint?.category,quick=suggestion&&!verifiedOrder(hint)&&!(r.series_size>1);
    return '<section class="lts-card-review-row" data-card-index="'+i+'" data-card-ref="'+esc(r.source_ref)+'"><div><small>'+esc(purchaseDate(r))+' · '+esc(r.account_source||'Cartão')+(r.last4?' · final '+esc(String(r.last4).slice(-4)):'')+'</small><b>'+esc(r.description)+'</b>'+
      '<small>'+esc(reason(r))+'</small>'+(r.confirmed_exceptions?.length?'<details><summary>Classificações preservadas</summary>'+installmentEvidence(r)+'</details>':'')+(suggestion?'<span class="lts-card-review-suggestion">Sugestão de categoria · '+esc(label(suggestion))+'</span>':'')+
      '</div><strong>'+esc(money(r))+'</strong><div class="lts-card-review-actions">'+
      (quick?'<button type="button" class="v168-btn primary" data-v312-confirm="'+i+'" '+(state.saving.has(r.source_ref)?'disabled':'')+'>Confirmar '+esc(label(suggestion))+'</button>':'')+
      '<button type="button" class="v168-btn '+(quick?'':'primary')+'" data-v312-review="'+i+'">'+(r.conflict?'Resolver conflito':quick?'Alterar':'Classificar')+'</button><span role="status"></span></div></section>';
   }).join('')||'<p>'+(state.error?'Conferência pendente.':'Nenhuma compra encontrada nesta busca.')+'</p>';
   const off=d.offset||0,total=d.matched_count||0;
   const paging='<div class="lts-card-review-paging"><span>'+(total?((off+1)+'–'+Math.min(off+rows.length,total)+' de '+total):'0 itens')+'</span><div><button class="v168-btn" data-v312-prev '+(off?'':'disabled')+'>Anterior</button><button class="v168-btn" data-v312-next '+(d.next_offset==null?'disabled':'')+'>Próxima</button></div></div>';
   return header+warning+(state.query||d.row_count>10?search:'')+list+(off||d.next_offset!=null?paging:'')+'</article>';
  }
  // Only the authenticated reader can connect an order to a purchase.
  function verifiedOrder(hint){
   return hint?.basis==='documentary_receipt'&&hint.evidence?.verified_order===true&&
     hint.requires_confirmation===true&&hint.beneficiary==null;
  }
  function cardSuggestion(row){
   const hint=row.suggestion;
   if(row.conflict||row.confirmed_exceptions?.length||!hint?.category)return null;
   if((row.series_size>1||hint.basis==='documentary_receipt')&&!verifiedOrder(hint))return null;
   return hint;
  }
  function purchaseDate(row){
   if(/^\d{4}-\d{2}-\d{2}T/.test(row.purchase_date)&&Number.isFinite(Date.parse(row.purchase_date)))return new Date(row.purchase_date).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
   return date(row.purchase_date||row.event_date);
  }
  function reason(r){
   if(r.conflict)return 'Há classificações diferentes. Revise as parcelas sem decisão.';
   if(r.series_size>1)return 'Uma classificação para '+r.series_size+' parcelas. Valor por parcela.';
   if(r.installment_number)return 'Parcela '+r.installment_number+'/'+(r.total_installments||'?')+' · Finalidade a identificar.';
   return 'Falta identificar a finalidade da compra.';
  }
  function installmentEvidence(row){
   const choices=Array.isArray(row.confirmed_exceptions)?row.confirmed_exceptions:[];
   const list=Array.isArray(row.installment_numbers)?row.installment_numbers:[];
   const details=choices.map(x=>'<li>Parcela '+esc(x.installment_number)+' · '+esc(label(x.category))+(x.beneficiary?' · '+esc(x.beneficiary):'')+'</li>').join('');
   const target=list.length?'Parcelas a classificar · '+esc(list.join(', '))+(row.total_installments?' de '+esc(row.total_installments):''):'';
   return (target?'<p>'+target+'</p>':'')+(details?'<p>Estas classificações serão preservadas</p><ul>'+details+'</ul>':'');
  }
  function open(row){
   if(state.saving.has(row.source_ref))return;
   document.getElementById('v312CardDialog')?.close();
   const generation=state.generation,draft=state.drafts.get(row.source_ref),hint=cardSuggestion(row),suggested=hint?.category;
   const selected=draft?.category??suggested??'';
   const person=draft?.beneficiary??'';
   const dialog=document.createElement('dialog');dialog.id='v312CardDialog';dialog.className='lts-card-review-dialog';
   dialog.innerHTML='<header><div><small>'+esc(purchaseDate(row))+' · '+esc(money(row))+'</small><h2>Classificar compra</h2></div><button class="v168-btn" data-v312-close>Fechar</button></header><p><b>'+esc(row.description)+'</b><br>'+esc(row.account_source)+' · final '+esc(String(row.last4||'—').slice(-4))+'</p><p>'+esc(reason(row))+'</p>'+installmentEvidence(row)+'<form><label>Classificação<select name="category" required><option value="">Selecione…</option>'+(state.data?.category_options||[]).map(c=>'<option value="'+esc(c)+'"'+(c===selected?' selected':'')+'>'+esc(label(c))+'</option>').join('')+'</select></label><label>Pessoa · opcional<select name="beneficiary"><option value="">Sem identificação adicional</option>'+cardPeople529.map(p=>'<option value="'+p+'"'+(p===person?' selected':'')+'>'+p+'</option>').join('')+'</select></label>'+(suggested?'<p class="lts-card-review-suggestion">Categoria sugerida. Confira antes de confirmar.</p>':'<p>Escolha a finalidade da compra para orientar novas sugestões.</p>')+'<details><summary>Por que sugerimos</summary><p>'+esc(verifiedOrder(hint)?hint.note||'A sugestão considera os itens deste pedido.':row.series_size>1?'Compras parceladas exigem uma única escolha para as parcelas ainda sem classificação.':hint?.note||'Ainda falta informação para sugerir uma classificação.')+'</p></details><footer class="lts-card-review-footer"><p role="status" aria-live="polite"></p><button type="submit" class="v168-btn primary" '+(selected?'':'disabled')+'>Confirmar classificação</button></footer></form>';
   document.body.appendChild(dialog);dialog.showModal();
   const form=dialog.querySelector('form'),select=form.elements.category,beneficiary=form.elements.beneficiary,save=form.querySelector('[type=submit]'),status=form.querySelector('[role=status]');
   function remember(){state.drafts.set(row.source_ref,{category:select.value,beneficiary:beneficiary.value});save.disabled=!select.value||state.saving.has(row.source_ref);}
   select.onchange=remember;beneficiary.onchange=remember;
   dialog.querySelector('[data-v312-close]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{dialog.remove();if(V==='Atualizações')render();});
   window.LTSCategoryRegistry?.attach(select);remember();
   dialog.addEventListener('cancel',e=>{if(state.saving.has(row.source_ref))e.preventDefault();});
   form.onsubmit=async event=>{
    event.preventDefault();remember();if(save.disabled||generation!==current()||state.saving.has(row.source_ref))return;
    save.disabled=true;select.disabled=beneficiary.disabled=true;dialog.querySelector('[data-v312-close]').disabled=true;
    const ok=await commit(row,select.value,beneficiary.value||null,status);
    if(ok&&dialog.isConnected)dialog.close();
    else if(dialog.isConnected){select.disabled=beneficiary.disabled=false;save.disabled=!select.value;save.textContent='Confirmar novamente';dialog.querySelector('[data-v312-close]').disabled=false;}
   };
  }
  function confirmedCard(reply,row,category,beneficiary){
   if(reply?.ok!==true||!row.source_ref||reply.source_id!==row.source_ref||reply.category!==category)return false;
   // A replay verifies the selection on the server but omits the saved person.
   if(reply.already_classified===true&&!Object.hasOwn(reply,'beneficiary'))return true;
   return Object.hasOwn(reply,'beneficiary') && reply.beneficiary===(beneficiary||null);
  }
  async function commit(row,category,beneficiary,status){
   session();if(!category||state.saving.has(row.source_ref))return false;
   const generation=state.generation;state.saving.add(row.source_ref);
   state.feedbackError=false;state.message='';document.querySelector('[data-card-receipt]')?.remove();
   if(status)status.textContent='Salvando…';
   try{
    const r=await window.parent.LTSReviewRead.once(()=>S.rpc('lts_browser_card_review_save_v312',{p_source_id:row.source_ref,p_expected_raw_hash:row.raw_hash,p_category:category,p_beneficiary:beneficiary}));
    if(generation!==current())return false;
    if(r.error||!confirmedCard(r.data,row,category,beneficiary))throw Error('unconfirmed');
    state.drafts.delete(row.source_ref);state.readAt=0;state.message=[r.data.already_classified===true?'Classificação já salva':'Classificação salva',row.description,money(row),label(category),beneficiary].filter(Boolean).join(' · ');
    const receipt=state.message;
    window.parent.LTSReviewRead.afterReceipt(()=>{
     if(window.__LTS_V226){window.__LTS_V226.cycles=null;window.__LTS_V226.loadedAt=0;}
     const reports=window.__LTS_V175_STATE;
     for(const key of ['expense','monthly','cards']){
      const report=reports?.[key];if(report)Object.assign(report,{token:(report.token||0)+1,key:'',data:null,loading:false,error:null});
     }
     window.dispatchEvent(new CustomEvent('lts:card-classified',{detail:{sourceRef:row.source_ref,sourceRefs:row.source_refs,decisionKey:row.decision_key,category,beneficiary,row}}));
     return window.__LTS_V178_REVIEW?.refresh?.({alreadyInvalidated:true});
    },()=>{
     if(generation===current()&&state.message===receipt){state.message+=' · Atualize a tela para conferir os totais.';if(V==='Atualizações')render();}
    });
    return true;
   }catch{
    if(generation===current()&&status){
     const message='Não foi possível confirmar a gravação. Você pode confirmar novamente a mesma classificação.';
     if(status.closest('dialog')&&status.isConnected)status.textContent=message;
     else{state.feedbackError=true;state.message=message;}
    }
    return false;
   }
   finally{
    if(generation===current()){
     state.saving.delete(row.source_ref);
     if(state.feedbackError&&V==='Atualizações')render();
     if(status&&state.message&&V==='Atualizações')requestAnimationFrame(()=>{
      if(generation===current()&&V==='Atualizações')document.querySelector('[data-card-receipt]')?.scrollIntoView({block:'nearest'});
     });
    }
   }
  }

  function bind(){
   const host=document.getElementById('v312CardReview');if(!host)return;
   host.querySelector('[data-v312-retry]')?.addEventListener('click',()=>load(true));
   host.querySelector('form')?.addEventListener('submit',event=>{event.preventDefault();const input=event.target.elements['card-query'];state.query=input.value.trim();state.offset=0;input.blur();load(true);});
   host.querySelector('[data-v312-prev]')?.addEventListener('click',()=>{state.offset=Math.max(0,state.offset-10);load(true);});
   host.querySelector('[data-v312-next]')?.addEventListener('click',()=>{state.offset=Number(state.data?.next_offset||0);load(true);});
   function displayedCard(button){
    const ref=button.closest('[data-card-ref]')?.dataset.cardRef;
    const matches=state.data?.rows?.filter(row=>ref&&row.source_ref===ref)||[];
    if(matches.length===1)return matches[0];
    load(true);
   }
   host.querySelectorAll('[data-v312-confirm]').forEach(b=>b.onclick=async()=>{const row=displayedCard(b);if(!row?.suggestion?.category||b.disabled)return;b.disabled=true;const ok=await commit(row,row.suggestion.category,null,b.parentElement.querySelector('[role=status]'));if(!ok&&b.isConnected)b.disabled=false;});
   host.querySelectorAll('[data-v312-review]').forEach(b=>b.onclick=()=>{const row=displayedCard(b);if(row)open(row);});
  }
  atualizacoes=function(){
   session();const t=document.createElement('template');t.innerHTML=oldUpdates();
   t.content.querySelector('[data-list="cards"]').innerHTML=panel();
   if(state.message){
    const receipt=document.createElement('div');
    receipt.dataset.cardReceipt='';receipt.className=state.feedbackError?'v526-alert':'v181-success';
    receipt.setAttribute('role',state.feedbackError?'alert':'status');
    receipt.textContent=state.message;
    t.content.querySelector('[data-section="decisions"] .v526-content')?.prepend(receipt);
   }
   return t.innerHTML;
  };
  render=function(){
   session();const active=document.activeElement;
   if(V==='Atualizações'&&active?.closest('#v312CardDialog,#v312CardReview')&&['INPUT','SELECT','TEXTAREA'].includes(active.tagName)){state.deferredRender=true;return;}
   state.deferredRender=false;
   const r=oldRender();bind();notice();if(D&&!N.classList.contains('hidden'))queueMicrotask(()=>load(false));return r;
  };
  window.addEventListener('lts:card-classified',event=>{
   session();
   const ref=event.detail?.sourceRef,d=state.data;
   state.decisionRevision++;
   if(ref&&d){
    const row=d.rows.find(row=>row.source_ref===ref||row.source_refs?.includes(ref)||event.detail?.decisionKey&&row.decision_key===event.detail.decisionKey);
    if(row){
     const refs=new Set([ref,...(row.source_refs||[])]);
     state.data={...d,rows:d.rows.filter(item=>item!==row),review_source_refs:d.review_source_refs?.filter(id=>!refs.has(id)),
      decision_keys:d.decision_keys?.filter(key=>key!==row.decision_key),
      row_count:Math.max(0,d.row_count-1),matched_count:Math.max(0,d.matched_count-1)};
    }
   }
   if(state.loading&&V==='Atualizações')render();
   state.readAt=0;load(true);
  });
  // A blur-time render on mobile can remove the tapped button before click.
  document.addEventListener('click',()=>{if(state.deferredRender)setTimeout(()=>{if(state.deferredRender)render();},0);});
  document.addEventListener('visibilitychange',()=>{if(state.deferredRender&&!document.hidden)render();});
  window.addEventListener('lts:categories-changed',e=>{if(state.data&&Array.isArray(e.detail?.categories))state.data.category_options=e.detail.categories;});
  const style=document.createElement('style');style.textContent=`
   [data-card-receipt]{overflow-wrap:anywhere;line-height:1.45}
   .lts-card-review-actions{display:flex;gap:8px;flex-wrap:wrap;max-width:260px}.lts-card-review-actions [role=status]{flex-basis:100%;font-size:12px;color:#8b3b26}.lts-card-saved{color:#235c42!important}.lts-card-review-dialog form{margin:0}.lts-card-review-footer{position:sticky;bottom:-20px;background:#fff;border-top:1px solid #dbe3eb;margin:12px -4px -4px;padding:12px 4px 4px;z-index:1}.lts-card-review-footer>button{width:100%}.lts-card-review-footer [role=status]{margin:0 0 5px;min-height:0!important}

   .lts-card-review{margin-bottom:16px}.lts-card-review>p,.lts-card-review-update{color:#526174;line-height:1.5}
   .lts-card-review-search{display:flex;align-items:end;gap:10px;margin:16px 0}.lts-card-review-search label{flex:1;font-size:13px}
   .lts-card-review-search input{display:block;box-sizing:border-box;width:100%;min-height:44px;margin-top:6px;border:1px solid #cbd5df;border-radius:8px;padding:10px}
   .lts-card-review-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:12px;align-items:start;padding:14px 0;border-top:1px solid #e1e7ef}
   .lts-card-review-row b,.lts-card-review-row small{display:block;line-height:1.5;overflow-wrap:anywhere}.lts-card-review-row small{color:#526174}.lts-card-review-row>strong{white-space:nowrap}
   .lts-card-review-suggestion{display:block;color:#8a621f;font-size:13px;line-height:1.5;margin-top:5px}
   .lts-card-review-paging{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:14px}.lts-card-review-paging>div{display:flex;gap:8px}
   .lts-card-review-update{margin-top:14px;font-size:12px}.lts-card-review-notice{margin:0 0 16px;text-align:left;white-space:normal;line-height:1.5}
   .lts-card-review-dialog{box-sizing:border-box;width:min(560px,calc(100vw - 24px));max-height:90dvh;overflow:auto;border:1px solid #d9e1e9;border-radius:16px;padding:20px;color:#20344a;background:white}
   .lts-card-review-dialog::backdrop{background:#14253599}.lts-card-review-dialog header{display:flex;align-items:start;justify-content:space-between;gap:12px}.lts-card-review-dialog h2{font-size:20px;margin:5px 0 12px}
   .lts-card-review-dialog p{line-height:1.5;overflow-wrap:anywhere}.lts-card-review-dialog label{display:block;margin:15px 0;font-size:13px}.lts-card-review-dialog select{box-sizing:border-box;width:100%;min-height:44px;padding:8px;margin-top:6px;border:1px solid #cbd5df;border-radius:8px;background:white;color:#20344a}
   .lts-card-review-dialog details{margin:16px 0;color:#526174;font-size:13px}.lts-card-review-dialog button{min-height:44px;white-space:normal}.lts-card-review-dialog [role=status]{min-height:20px;font-size:13px}
   @media(max-width:640px){.lts-card-review-row{grid-template-columns:minmax(0,1fr) auto}.lts-card-review-row>.lts-card-review-actions{grid-column:1/-1;max-width:none}.lts-card-review-actions>button{min-height:44px}.lts-card-review-search{flex-wrap:wrap}.lts-card-review-search label{flex-basis:100%}.lts-card-review-dialog{padding:16px}}
  `;document.head.appendChild(style);
  window.__LTS_V312_CARD_REVIEW={installed:true,state,refresh:()=>load(true),open,commit,people:cardPeople529};
  window.addEventListener('lts:product-refresh-ready',()=>load(true));
  session();if(D&&!N.classList.contains('hidden')){render();queueMicrotask(()=>load(false));}
 }
 function install(){try{const w=shell?.contentWindow,d=shell?.contentDocument;if(!w?.__LTS_V296_CLASSIFICATIONS?.installed||!w.LTSCategoryRegistry)return false;if(!w.__LTS_V312_CARD_REVIEW){const s=d.createElement('script');s.textContent='('+runtime.toString()+')();';d.head.appendChild(s);}return !!w.__LTS_V312_CARD_REVIEW;}catch{return false;}}
 let attempts=0;function start(){if(!install()&&++attempts<400)setTimeout(start,100);}shell?.addEventListener('load',()=>{attempts=0;start();});start();
 window.LTSV339Boot?.watch('lts-v312-card-review.js',install);
})();
