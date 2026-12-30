/* Candidate-only receipt review. No amount/date mutation and no broad rule. */
(function(){
 'use strict';
 function runtime(){
  if(window.__LTS_V183_INCOME_REVIEW)return;
  const oldBadge=flowClassificationBadge,oldBind=bindFlowEditor;
  const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function receiptKey(e){return JSON.stringify([e.source||e.source_table||'',e.source_ref||'',e.event_date||'',e.account||'',String(e.signed_amount??'')])}
  function isUnclassifiedReceipt(e){return Number(e.signed_amount)>0&&!e.internal_transfer&&!e.asset_movement&&!e.excluded_from_spend&&!e.excluded&&!e.is_projection&&!e.unposted_past_projection&&!e.unposted_current_projection&&['','a classificar','—','classificação pendente','sem categoria','não identificado'].includes(String(e.category||'').trim().toLowerCase())}
  function request(e){return {p_source:e.open_finance_id?'open_finance':(e.source||e.source_table||''),p_source_ref:String(e.open_finance_id||e.source_ref||''),p_event_date:e.event_date,p_account:e.account,p_amount:Number(e.signed_amount)}}
  function invalidateMonthly(){
   const monthly=window.__LTS_V175_STATE?.monthly;
   if(monthly){monthly.token=(monthly.token||0)+1;monthly.key='';monthly.data=null;monthly.loading=false;monthly.error=null;monthly.progress=''}
  }
  async function openReceipt(e,trigger){
   const generation=()=>typeof BOOT==='object'?BOOT.generation:D,owner=generation();
   const source=request(e),reader=window.parent.LTSReviewRead;
   const inspect=()=>reader.once(()=>S.rpc('lts_browser_income_category_v183',source),14000);
   document.getElementById('v183-income-dialog')?.remove();
   const dialog=document.createElement('dialog');dialog.id='v183-income-dialog';
   dialog.setAttribute('aria-labelledby','v183-income-title');
   dialog.innerHTML='<h2 id="v183-income-title">Revisar esta receita</h2><p><strong>'+safe(e.description||'Recebimento')+'</strong><br>'+safe(e.event_date)+' · '+safe(e.account)+' · '+safe(brl(e.signed_amount))+'</p><p>Somente a categoria deste lançamento. Valor, data, conta e saldo não serão alterados.</p><div class="income-content" aria-live="polite">Conferindo a origem…</div><p class="income-status" role="status"></p><div class="income-actions"><button type="button" class="chip income-close">Fechar</button></div>';
   document.body.appendChild(dialog);let saving=false,preview=null;
   const active=()=>owner===generation()&&dialog.isConnected&&!!D&&!N.classList.contains('hidden');
   const status=dialog.querySelector('.income-status'),content=dialog.querySelector('.income-content'),close=dialog.querySelector('.income-close');
   const finish=()=>{if(saving)return;dialog.close();dialog.remove();if(trigger?.isConnected)trigger.focus()};
   close.onclick=finish;dialog.oncancel=event=>{event.preventDefault();finish()};dialog.showModal();close.focus();
   try{
    const {data,error}=await inspect();
    if(!active())return;
    if(error||!data?.ok)throw Error(error?.message||'Não foi possível conferir a origem.');
    if(!data.editable){content.textContent='Este recebimento já está classificado.'+(data.category?' Classificação: '+data.category+'.':'');return}
    if(!data.token||!Array.isArray(data.options)||!data.options.length)throw Error('Conferência incompleta; nenhuma gravação disponível.');
    preview=data;
    content.innerHTML='<label for="v183-income-category">Categoria da receita</label><select id="v183-income-category"><option value="">Selecione…</option>'+data.options.map(x=>'<option value="'+safe(x)+'">'+safe(x)+'</option>').join('')+'</select><p>Não cria uma regra para outros lançamentos com a mesma descrição.</p>';
    const select=content.querySelector('select'),save=document.createElement('button');save.type='button';save.className='chip';save.textContent='Salvar somente esta categoria';save.disabled=true;
    dialog.querySelector('.income-actions').prepend(save);select.onchange=()=>{save.disabled=!select.value};window.LTSCategoryRegistry?.attach(select);select.focus();
    let pending=null;
    save.onclick=async()=>{
     if(saving||!active()||(!pending&&!select.value))return;
     const category=pending||select.value;
     const controls=Array.from(content.querySelectorAll('select,input,button'));
     saving=true;save.disabled=true;close.disabled=true;controls.forEach(control=>control.disabled=true);
     try{
      let confirmed=false;
      if(!pending){
       status.textContent='Salvando a categoria…';
       try{
        const result=await reader.once(()=>S.rpc('lts_browser_income_category_v183',{...source,p_category:category,p_expected:preview.token}));
        confirmed=!result.error&&result.data?.saved===true&&result.data.ok!==false&&
         (result.data.category==null||result.data.category===category);
       }catch{/* Only a read can resolve a lost acknowledgement. */}
      }
      if(!active())return;
      if(!confirmed){
       pending=category;status.textContent='Conferindo a classificação desta receita…';
       let fresh;
       try{const check=await inspect();if(!check.error&&check.data?.ok===true)fresh=check.data;}catch{}
       if(!active())return;
       if(fresh?.editable===false&&fresh.category===category)confirmed=true;
       else if(fresh?.editable===false&&fresh.category){
        status.textContent='Esta receita já foi classificada em '+fresh.category+'. A classificação foi preservada.';
        save.remove();return;
       }else if(fresh?.editable===true&&fresh.token&&Array.isArray(fresh.options)&&fresh.options.includes(category)){
        preview=fresh;pending=null;controls.forEach(control=>control.disabled=false);select.value=category;
        save.disabled=!select.value;save.textContent='Confirmar novamente';
        status.textContent='A receita ainda aparece sem classificação. Sua seleção foi mantida.';return;
       }else{
        save.textContent='Conferir gravação';save.disabled=false;
        status.textContent='Gravação não confirmada. Confira novamente sem reenviar.';return;
       }
      }
      status.textContent='Classificação salva.';save.remove();
      reader.afterReceipt(async()=>{
       window.__LTS_V227_TRANSPORT?.invalidate();invalidateMonthly();
       window.dispatchEvent(new CustomEvent('lts:income-classified',{detail:{event:e,category}}));
       if(V==='Fluxo Diário')await loadFlowRange(FLOWFROM||e.event_date,FLOWTO||e.event_date);
      },()=>{if(active())status.textContent='Classificação salva. Atualize a tela para conferir o fluxo.';});
     }finally{saving=false;close.disabled=false;if(active())close.focus();}
    };
   }catch(err){if(dialog.isConnected)content.textContent='Não foi possível abrir este recebimento. Atualize a lista e tente novamente.'}
  }
  flowClassificationBadge=function(e){return isUnclassifiedReceipt(e)?'<button type="button" class="tag flow-unclassified v183-income-review" data-income-key="'+safe(receiptKey(e))+'">Receita a classificar · revisar</button>':oldBadge(e)};
  bindFlowEditor=function(){const result=oldBind();document.querySelectorAll('.v183-income-review').forEach(button=>button.onclick=()=>{
   const matches=mergedFlowEvents().filter(e=>receiptKey(e)===button.dataset.incomeKey);
   if(matches.length===1)openReceipt(matches[0],button);else alert('Lançamento ausente ou ambíguo. Atualize o período antes de revisar.');
  });return result};
  const style=document.createElement('style');style.textContent='#v183-income-dialog{color:#17283c;border:1px solid #cfdae4;border-radius:18px;padding:24px;width:min(520px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;box-sizing:border-box;box-shadow:0 20px 80px #0004}#v183-income-dialog::backdrop{background:#10203388}#v183-income-dialog select{display:block;width:100%;padding:12px;margin:8px 0;border:1px solid #aebdca;border-radius:8px}#v183-income-dialog .income-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:12px}#v183-income-dialog p{line-height:1.5}';document.head.appendChild(style);
  window.__LTS_V183_INCOME_REVIEW={installed:true,source_keyed:true,cash_unchanged:true,openReceipt,isUnclassifiedReceipt};
  if(D&&!N.classList.contains('hidden')&&V==='Fluxo Diário')render();
 }
 const shell=document.getElementById('shell');
 function install(){try{const w=shell?.contentWindow,d=shell?.contentDocument;if(!w?.__LTS_V182_FEEDBACK?.installed)return false;if(w.__LTS_V183_INCOME_REVIEW)return true;const s=d.createElement('script');s.textContent='('+runtime.toString()+')();';d.head.appendChild(s);return !!w.__LTS_V183_INCOME_REVIEW}catch{return false}}
 let attempts=0;const timer=setInterval(()=>{if(install()||++attempts>160)clearInterval(timer)},150);
 shell?.addEventListener('load',()=>{attempts=0;const retry=setInterval(()=>{if(install()||++attempts>160)clearInterval(retry)},150)});
 window.LTSV339Boot?.watch('lts-v183-income-review.js',install);
})();
