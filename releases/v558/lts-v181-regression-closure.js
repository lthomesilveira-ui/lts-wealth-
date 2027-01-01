/* V181 closes the card-flow regression and turns pending identifications into an authenticated review workflow. */
(function(){
 'use strict';
 const outer=document.getElementById('shell');let generation=0;
 function runtime(){
  'use strict';
  if(window.__LTS_V181_REGRESSION_CLOSURE?.installed||!window.__LTS_V180_DOCUMENTARY_REFRESH?.installed||!window.__LTS_V178_REVIEW_ACTIONS?.installed)return;
  const v168=window.__LTS_V168_STATE,v175=window.__LTS_V175_STATE,v178=window.__LTS_V178_STATE,detailApi=window.__LTS_V178_REVIEW;
  const previousRender=render,previousNav=renderNav,previousExpenses=despesas,previousUpdates=atualizacoes;
  const state=window.__LTS_V181_STATE={
   review:{status:'idle',data:null,error:null,key:'',offset:0,query:'',saving:null,notice:'',drafts:new Map()},
   reconciliation:{status:'idle',data:null,error:null,key:''},
   categoryView:'beneficiary',focusQueue:false
  };
  const arr=value=>Array.isArray(value)?value:[];
  const finite=value=>value===null||value===undefined||value===''?null:(Number.isFinite(Number(value))?Number(value):null);
  const sum=values=>arr(values).reduce((total,value)=>total+(finite(value)||0),0);
  const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
  const money=value=>finite(value)==null?'—':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(value));
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const dateLabel=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||''))?String(value).split('-').reverse().join('/'):String(value||'—');
  const monthLabel=value=>{const key=String(value||'').slice(0,7);return /^\d{4}-\d{2}$/.test(key)?new Intl.DateTimeFormat('pt-BR',{month:'short',year:'numeric'}).format(new Date(key+'-01T12:00:00Z')).replace('.',''):key||'—'};
  const template=html=>{const node=document.createElement('template');node.innerHTML=html;return node};
  function addDays(value,days){const date=new Date(String(value).slice(0,10)+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10)}
  function expenseRange(){
   const source=v168?.expense||{},end=today(),year=end.slice(0,4);let from=year+'-01-01',label='Ano atual';
   if(source.key==='all'){from='2013-10-10';label='Desde 2013'}
   else if(source.key==='6m'||source.key==='12m'){const date=new Date(end.slice(0,7)+'-01T12:00:00Z');date.setUTCMonth(date.getUTCMonth()-(source.key==='6m'?5:11));from=date.toISOString().slice(0,10);label=source.key==='6m'?'6 meses':'12 meses'}
   else if(source.key==='custom'){from=source.customFrom||from;label='Período personalizado'}
   return{from,to:source.key==='custom'?(source.customTo||end):end,label};
  }
  async function rpc(name,args,timeoutMs=22000){
   // This read already has separate admission and execution bounds in the
   // authenticated transport. A wall timer here discarded valid queued reads.
   // Mutations retain their original timeout and submission path.
   if(name==='lts_browser_expense_review_queue_v229'&&window.__LTS_V227_TRANSPORT?.installed){
    const reader=window.parent.LTSReviewRead;
    const result=reader?await reader.read(S.rpc.bind(S),name,args,()=>!!D&&state.review.status==='loading'&&document.visibilityState!=='hidden'):await S.rpc(name,args||{});
    if(reader?.deferred(result?.error))throw result.error;
    if(result?.error||result?.data==null)throw Error('Lista indisponível.');
    return result.data;
   }
   let timer;const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Tempo de leitura excedido.')),timeoutMs)});
   try{const result=await Promise.race([S.rpc(name,args||{}),timeout]);if(result?.error||result?.data==null)throw Error(result?.error?.message||name+' indisponível');return result.data}
   finally{clearTimeout(timer)}
  }
  function optionRows(values,empty,selected,display=value=>value){
   const seen=new Set(),items=[];
   for(const raw of arr(values)){const value=String(typeof raw==='string'?raw:(raw?.value??raw?.label??'')).trim(),label=String(typeof raw==='string'?raw:(raw?.label??raw?.value??'')).trim();if(!value||seen.has(value)||/^(a classificar|identifica[cç][oõ]es pendentes)$/i.test(value))continue;seen.add(value);items.push({value,label:label||value})}
   selected=items.find(x=>normalize(x.value)===normalize(selected))?.value||items.find(x=>normalize(x.value)===normalize(String(selected||'').replace(/^(Lucas|Larissa|Benjamin)\s*[-—]\s*/i,'')))?.value;
   return '<option value="">'+escape(empty)+'</option>'+items.map(item=>'<option value="'+escape(item.value)+'"'+(item.value===selected?' selected':'')+'>'+escape(display(item.label))+'</option>').join('');
  }
  const reviewGeneration=()=>typeof BOOT==='object'?BOOT.generation:D;
  let reviewOwner=reviewGeneration();
  function syncReviewSession(){
   const owner=reviewGeneration();
   if(owner!==reviewOwner){
    reviewOwner=owner;
    const s=state.review;
    s.retry=null;
    Object.assign(s,{status:'idle',data:null,error:null,key:'',offset:0,query:'',saving:null,notice:'',unconfirmed:false,sequence:(s.sequence||0)+1});
    s.drafts.clear();
   }
   return owner;
  }
  async function ensureReview(force=false){
   const owner=syncReviewSession(),range={from:'2013-10-10',to:today()},s=state.review;
   const queryKey=()=>[range.from,today(),s.offset,s.query].join('|'),key=queryKey();
   if(s.status==='loading'||(!force&&s.status==='ready'&&s.key===key))return;
   const snapshot=window.__LTS_V415_REFRESH?.snapshot();
   if(s.status==='waiting'&&snapshot?.polling&&['pending','running'].includes(snapshot.refresh?.state)&&s.key===key)return;
   const sequence=(s.sequence||0)+1;s.sequence=sequence;
   const offset=s.offset,query=s.query;
   const current=()=>state.review===s&&owner===reviewGeneration()&&sequence===s.sequence&&key===s.key&&key===queryKey();
   if(s.key&&s.key!==key)s.data=null;
   s.status='loading';s.error=null;s.key=key;if(V==='Atualizações')render();
   try{
    const data=await rpc('lts_browser_expense_review_queue_v229',{p_from:range.from,p_to:range.to,p_offset:offset,p_limit:25,p_query:query||null});
    if(!current())return;
    if(!data||data.from!==range.from||data.to!==range.to||data.offset!==offset||!Array.isArray(data.rows)||data.rows.length>25||!Number.isInteger(data.row_count)||data.row_count<0||!Number.isInteger(data.matched_count)||data.matched_count<0||data.matched_count>data.row_count||data.rows.length>data.matched_count||
      data.decision_rows!=null&&(!Array.isArray(data.decision_rows)||data.decision_rows.length!==data.row_count||data.decision_rows.some(x=>!x?.key)))throw Error('Lista indisponível.');
    s.data=data;s.status='ready';
    if(offset>0&&!data.rows.length&&offset>=data.matched_count){
     s.offset=Math.max(0,Math.floor((data.matched_count-1)/25)*25);
     s.status='idle';queueMicrotask(()=>ensureReview(true));
    }
   }catch(error){
    if(!current())return;
    if(window.parent.LTSReviewRead.deferred(error)){
     // Retain only this user's current page and drafts. The existing bounded
     // status poll wakes all queues on product-ready. Never replay a write.
     s.status='waiting';
     window.dispatchEvent(new Event('lts:deferred-read-failed'));
    }else{
     s.status='error';s.data=null;s.error='Lista indisponível.';
    }
   }
   finally{if(current()){if(V==='Atualizações'||(V==='Despesas'&&v168?.expense?.tab==='categories'))render();else window.__LTS_V296_CLASSIFICATIONS?.badges();}}
  }
  function refreshReviewAfterCardClassification(event){
   syncReviewSession();
   const s=state.review;
   const ref=event?.detail?.sourceRef,d=s.data,refs=new Set([ref,...arr(event?.detail?.sourceRefs)]);
   if(ref&&d){
    const rows=d.rows.filter(row=>!(row.source_table==='lts_open_finance_staging'&&refs.has(row.source_ref)&&row.question_kind==='classification'));
    const removed=d.rows.length-rows.length;
    const decision_rows=d.decision_rows?.filter(row=>!(row.source_table==='lts_open_finance_staging'&&refs.has(row.source_ref)&&row.question_kind==='classification'));
    const count=decision_rows?decision_rows.length:Math.max(0,d.row_count-removed);
    if(removed||count!==d.row_count)s.data={...d,rows,decision_rows,row_count:count,matched_count:Math.max(0,d.matched_count-removed)};
   }
   // A read started before the saved decision must not restore its old rows.
   // Keep the known list and drafts until a new bounded read succeeds.
   s.sequence=(s.sequence||0)+1;s.status='idle';s.error=null;
   if(D)void ensureReview(true);
  }
  window.addEventListener('lts:card-classified',refreshReviewAfterCardClassification);
  window.addEventListener('lts:product-refresh-ready',()=>{
   if(D&&!N.classList.contains('hidden'))refreshReviewAfterCardClassification();
  });
  async function ensureReconciliation(force=false){
   const s=state.reconciliation,from=today(),to=addDays(from,730),key=from+'|'+to;
   if(s.status==='loading'||(!force&&s.status==='ready'&&s.key===key))return;
   s.status='loading';s.error=null;s.key=key;render();
   try{s.data=await rpc('lts_browser_invoice_flow_reconciliation_v181',{p_from:from,p_to:to});s.status='ready'}
   catch(error){s.status='error';s.error=String(error?.message||error)}
   finally{render()}
  }
  function reviewFields(row,data){
   const draft=state.review.drafts.get(String(row.key)),choice=name=>draft&&Object.hasOwn(draft,name)?draft[name]:row.suggestion?.[name];
   const person=optionRows(data?.beneficiary_options,'Selecione a pessoa/contexto',choice('beneficiary')),property=optionRows(data?.property_options,'Selecione o imóvel',choice('property_code')),category=optionRows(data?.category_options,'Selecione a categoria',choice('category'),window.LTSCategoryDisplay.category);
   if(row.question_kind==='person')return '<label>Pessoa/contexto<select data-v181-beneficiary>'+person+'</select></label>';
   if(row.question_kind==='property')return '<label>Imóvel<select data-v181-property>'+property+'</select></label>';
   if(row.question_kind==='property_purpose')return '<label>Finalidade/categoria<select data-v181-category>'+category+'</select></label>';
   return '<label>Pessoa/contexto <small>opcional</small><select data-v181-beneficiary>'+person+'</select></label><label>Categoria <small>opcional</small><select data-v181-category>'+category+'</select></label>';
  }
  function reviewPanel(){
   syncReviewSession();
   const s=state.review,data=s.data||{},model=window.LTSDecisionList(),rows=model.expenseRows;
   const overlaps=arr(data.rows).length-rows.length,busy=s.status==='loading';
   if(s.status==='ready'&&!model.counts.expenses&&!s.query&&!s.offset&&s.data)return '';
   const waiting=s.status==='waiting'?'<p role="status">Atualizando despesas…</p>':'';
   const head='<article class="v168-card v181-review" id="v181ReviewQueue"><div class="v168-cardhead"><h2>Outras despesas</h2><strong>'+(s.data?model.counts.expenses:'…')+'</strong></div>';
   if(waiting&&!s.data)return head+waiting+'</article>';
   if(s.status==='idle'||(busy&&!s.data))return head+'<p role="status">Consultando despesas…</p></article>';
   if(s.status==='error'&&!s.data)return head+'<div class="v526-alert" role="alert">Não foi possível consultar as despesas. <button class="v168-btn" data-v181-review-retry>Tentar novamente</button></div></article>';

   const search='<div class="v181-review-search"><input type="search" data-v181-review-query value="'+escape(s.query)+'" placeholder="Buscar descrição, conta ou categoria"><button class="v168-btn" data-v181-review-search>Buscar</button></div>';
   const body=rows.map(row=>'<section class="v181-review-row" data-v181-review-key="'+escape(row.key)+'"><div class="v181-review-fact"><span>'+escape(dateLabel(row.date))+' · '+escape(row.account_source||'Origem não informada')+'</span><b>'+escape(row.description||'Lançamento')+'</b><small>Atual: '+escape(row.beneficiary||'pessoa não identificada')+' · '+escape(window.LTSCategoryDisplay.category(row.category||'categoria não identificada'))+'</small></div><strong>'+money(row.amount)+'</strong><div class="v181-question"><b>'+escape(row.review_question||'Confirme a classificação correta.')+'</b><div class="v181-fields">'+reviewFields(row,data)+'</div><small data-v181-choice-note>'+escape(row.suggestion?.note||(row.suggestion?.category?'Sugestão do histórico: '+window.LTSCategoryDisplay.category(row.suggestion.category)+' · confirme antes de salvar.':'Confirme a finalidade deste lançamento.'))+'</small>'+suggestionSource(row)+'</div><button class="v168-btn primary" data-v181-review-save disabled>'+((row.suggestion?.category||row.suggestion?.beneficiary||row.suggestion?.property_code)?'Confirmar sugestão':'Salvar classificação')+'</button></section>').join('')||(busy||waiting?'':'<div class="v168-empty">Nenhuma identificação pendente neste recorte.</div>');
   const start=Number(data.offset||0),matched=Number(data.matched_count??data.row_count??0),prev=start>0,next=data.next_offset!=null;
   const paging='<div class="v181-paging"><span>'+(overlaps?rows.length+' outros lançamentos nesta página':matched?((start+1)+'–'+Math.min(start+rows.length,matched)+' de '+matched):'0 itens')+'</span><div><button class="v168-btn" data-v181-review-prev '+(prev?'':'disabled')+'>Anterior</button><button class="v168-btn" data-v181-review-next '+(next?'':'disabled')+'>Próxima</button></div></div>';
   const warning=s.status==='error'?'<div class="v526-alert" role="alert">Despesas desatualizadas. <button class="v168-btn" data-v181-review-retry>Tentar novamente</button></div>':'';
   return head+warning+waiting+(s.query||data.row_count>5?search:'')+'<div class="v181-review-list">'+body+'</div>'+(prev||next?paging:'')+'</article>';
  }
  function suggestionSource(row){
   const url=row.suggestion?.source_url;if(!url)return'';
   try{if(new URL(url).protocol!=='https:')return''}catch{return''}
   return '<a href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">Consultar estabelecimento</a>';
  }
  function paymentDecisions(){
   const data=state.review.data,canonical=Array.isArray(data?.projection_decisions);
   // An empty list from the current reader clears old decisions, even if another
   // report or an earlier page still has the same unposted projection cached.
   const rows=canonical?data.projection_decisions:arr(data?.pending_projections);
   const seen=new Set(),result=[],localDay=today();
   for(const e of rows){
    if(!e||e.bank_confirmed||e.is_suppressed||e.excluded||!e.source_ref||!e.account||!finite(e.signed_amount))continue;
    const due=e.contractual_due_date||e.event_date||e.original_date;
    if(!/^\d{4}-\d\d-\d\d$/.test(due)||due>=localDay)continue;
    if(!canonical&&!e.requires_user_decision&&e.match_status!=='ambiguous'&&!e.unposted_current_projection&&!e.unposted_past_projection&&
       !['documented_scheduled','documented_expected','documented_open'].includes(e.confidence)&&e.source!=='card_invoice')continue;
    const key=e.occurrence_key||JSON.stringify([e.financial_event_id||e.source_ref,due,e.account]);
    if(seen.has(key))continue;
    seen.add(key);result.push({...e,event_date:due});
   }
   return result;
  }
  function awaitingProjection(){
   const seen=new Set(),localDay=today();
   return arr(state.review.data?.pending_projections).filter(e=>{
    if(!e||e.bank_confirmed||e.is_suppressed||e.excluded||!e.source_ref||!e.account||!finite(e.signed_amount))return false;
    const due=e.contractual_due_date||e.event_date||e.original_date;
    if(!/^\d{4}-\d\d-\d\d$/.test(due)||due<localDay)return false;
    const key=e.occurrence_key||JSON.stringify([e.financial_event_id||e.source_ref,due,e.account]);
    if(seen.has(key))return false;
    seen.add(key);return true;
   }).map(e=>({...e,event_date:e.contractual_due_date||e.event_date||e.original_date}));
  }
  function pendingProjectionPanel(){
   const rows=window.LTSDecisionList().payments;if(!rows.length)return '';
   return '<article class="v168-card v181-pending-projections"><div class="v168-cardhead"><h2>Movimentações que precisam da sua confirmação</h2><strong>'+rows.length+'</strong></div>'+rows.map((e,i)=>{
    const reason=e.match_status==='ambiguous'?'Há mais de um lançamento possível no banco.':'Falta confirmação do banco.';
    const question=Number(e.signed_amount)>0?'Esse crédito ainda vai entrar, mudou de data ou precisa ser reclassificado?':'Confirme se fez o pagamento.';
    const detail=e.detail||reason+' '+(e.question||question);
    return '<section class="v181-review-row"><div class="v181-review-fact"><span>'+escape(dateLabel(e.event_date))+' · '+escape(e.account)+'</span><b>'+escape(e.description||e.title)+'</b><small>'+escape(detail)+'</small></div><strong>'+money(Math.abs(Number(e.signed_amount)))+'</strong><button class="v168-btn" data-v230-review-projection="'+i+'">Ver detalhe no fluxo</button><button class="v168-btn" data-payment-edit="'+i+'">Revisar previsão</button></section>';
   }).join('')+'</article>';
  }
  function updates181(){
   const t=template(previousUpdates()),root=t.content.querySelector('.v168-updates');if(!root)return t.innerHTML;
   const missing=state.review.status==='ready'&&!window.LTSDecisionList().projectionsReady;
   root.querySelector('[data-list="payments"]').innerHTML=pendingProjectionPanel()+(missing?'<div class="v526-alert" role="alert">Faltam confirmações de pagamento. <button class="v168-btn" data-v181-review-retry>Tentar novamente</button></div>':'');
   root.querySelector('[data-list="expenses"]').innerHTML=reviewPanel();
   // The receipt is independent of the queue, including an empty or delayed page.
   const s=state.review;
   if(s.notice)root.querySelector('[data-section="decisions"] .v526-content')?.insertAdjacentHTML('afterbegin',
    '<div data-expense-receipt '+(s.unconfirmed?'class="v526-alert" role="alert"':'class="v181-success" role="status"')+'>'+escape(s.notice)+'</div>');
   const awaiting=awaitingProjection().map(e=>'<div class="v526-resolved"><div><b>'+escape(e.description)+'</b><small>'+escape(dateLabel(e.event_date))+' · '+escape(e.account)+' · '+(e.event_date>today()?'A vencer':'Aguardando o banco')+'</small></div><strong>'+money(Math.abs(Number(e.signed_amount)))+'</strong></div>');
   if(awaiting.length)root.querySelector('[data-list="waiting"]').innerHTML='<details class="v526-tool"><summary>Aguardando vencimento ou confirmação · '+awaiting.length+'</summary>'+awaiting.join('')+'</details>';
   return t.innerHTML;
  }
  function reconciliationPanel(){
   const s=state.reconciliation,data=s.data||{},rows=arr(data.rows);
   if(s.status==='idle'||(s.status==='loading'&&!s.data))return '<article class="v168-card v181-reconciliation"><div class="v168-cardhead"><div><span>Conciliação financeira</span><h2>Faturas e previsões × Fluxo</h2></div></div><div class="v181-loading">Conferindo cada cartão e vencimento…</div></article>';
   if(s.status==='error'&&!s.data)return '<article class="v168-card v181-reconciliation"><div class="v168-cardhead"><div><span>Conciliação financeira</span><h2>Faturas e previsões × Fluxo</h2></div></div><div class="v168-error">Não foi possível conferir os cartões. Tente novamente.</div><button class="v168-btn primary" data-v181-reconciliation-retry>Tentar novamente</button></article>';
   const ok=Number(data.issue_count||0)===0;
   return '<article class="v168-card v181-reconciliation"><div class="v168-cardhead"><div><span>Conciliação financeira</span><h2>Faturas e previsões × Fluxo</h2></div><strong class="'+(ok?'positive':'negative')+'">'+(ok?'Sem divergências':escape(data.issue_count+' divergência(s)'))+'</strong></div><div class="v181-tablewrap"><table class="v181-table"><thead><tr><th>Cartão</th><th>Competência / vencimento</th><th>Referência do cartão</th><th>No Fluxo</th><th>Diferença</th><th>Situação</th><th></th></tr></thead><tbody>'+rows.map(row=>{const reconciled=row.reconciliation_status==='reconciled'&&Math.abs(Number(row.difference)||0)<=0.02;return '<tr><td><b>'+escape(row.card_name||'Cartão')+'</b></td><td>'+escape(monthLabel(row.reference_month))+'<small>'+escape(dateLabel(row.due_date))+'</small><small>'+(row.invoice_status==='projected'?'Previsão · compras e parcelas conhecidas':'Fatura recebida')+'</small></td><td>'+money(row.documented_amount)+'</td><td>'+money(row.flow_amount)+'</td><td class="'+(reconciled?'positive':'negative')+'">'+money(row.difference)+'</td><td><span class="v181-status '+(reconciled?'ok':'issue')+'">'+(reconciled?(row.invoice_status==='projected'?'Previsão alinhada':'Fatura alinhada'):'Conferir vínculo')+'</span></td><td><button class="v168-btn" data-v181-flow-date="'+escape(row.due_date)+'">Abrir no Fluxo</button></td></tr>'}).join('')+'</tbody></table></div><div class="v181-rule"><b>Regra aplicada</b><span>Para o mesmo cartão e competência, a fatura recebida substitui a previsão antiga. Compras e parcelas ainda sem fatura emitida permanecem como previsão. Valores alinhados não comprovam pagamento.</span></div></article>';
  }
  function decorateCards(root){
   const host=root.querySelector('.v175-cards');if(!host)return;
   host.querySelector('.v175-inventory')?.remove();
   const first=host.firstElementChild;first?.insertAdjacentHTML('beforebegin',reconciliationPanel());
   const planning=[...host.children].find(node=>node.matches?.('article.v168-card')&&!node.classList.contains('v181-reconciliation'));
   if(planning){const kicker=planning.querySelector('.v168-cardhead span'),title=planning.querySelector('.v168-cardhead h2'),small=planning.querySelector('.v168-cardhead small');if(kicker)kicker.textContent='Planejamento';if(title)title.textContent='Parcelas e estimativas futuras';if(small)small.textContent='não substitui a conciliação acima';planning.insertAdjacentHTML('afterbegin','<div class="v181-plan-note">Valores futuros sem fatura documentada são cenários de planejamento, não uma segunda obrigação no caixa.</div>')}
  }
  function monthlySummary(data){
   const selected=String(v175?.monthly?.year||''),rows=arr(data?.monthly_totals).filter(row=>String(row.month||'').slice(0,4)===selected);
   if(!rows.length)return'';
   const totals={entries:0,expenses:0,result:0};
   const body=rows.map(row=>{const entries=(finite(row.revenue)||0)+(finite(row.extraordinary)||0),expenses=finite(row.expenses)||0,result=finite(row.cash_after_extraordinary)??(entries-expenses);totals.entries+=entries;totals.expenses+=expenses;totals.result+=result;return '<tr><th>'+escape(monthLabel(row.month))+'</th><td>'+money(entries)+'<small>operacionais '+money(row.revenue)+' · extraordinárias '+money(row.extraordinary)+'</small></td><td>'+money(expenses)+'</td><td class="'+(result<0?'negative':'positive')+'">'+money(result)+'</td></tr>'}).join('');
   return '<article class="v175-section v181-month-summary"><div class="v168-cardhead"><div><span>'+escape(selected)+'</span><h2>Resumo de cada mês</h2></div><small>entradas − despesas = resultado</small></div><div class="v181-tablewrap"><table class="v181-table"><thead><tr><th>Mês</th><th>Entradas</th><th>Despesas</th><th>Resultado</th></tr></thead><tbody>'+body+'<tr class="total"><th>Total de '+escape(selected)+'</th><td>'+money(totals.entries)+'</td><td>'+money(totals.expenses)+'</td><td class="'+(totals.result<0?'negative':'positive')+'">'+money(totals.result)+'</td></tr></tbody></table></div><div class="v181-rule"><b>Resultado do mês</b><span>É a diferença entre entradas e despesas do mês; não é o saldo bancário acumulado.</span></div></article>';
  }
  function decorateMonthly(root){
   const host=root.querySelector('.v175-monthly');if(!host)return;
   for(const section of host.querySelectorAll('.v175-section'))if(normalize(section.querySelector('h2')?.textContent)==='resultado anual')section.remove();
   const kpis=host.querySelector('.v168-kpis'),html=monthlySummary(v175?.monthly?.data);if(kpis&&html)kpis.insertAdjacentHTML('afterend',html);
  }
  function categorySourceRows(data){
   const groups=arr(data?.management_groups),coverage=groups.find(group=>['faturas conciliadas pelo total','faturas sem composicao individual'].includes(normalize(group.name))),rows=[];
   for(const group of groups){
    if(group===coverage)continue;
    const property=/apartamento|moradia|im[oó]vel/i.test(String(group.name||'')),children=property?arr(group.subgroups).filter(child=>child?.name&&finite(child.total)!=null):[];
    const childTotal=sum(children.map(child=>child.total)),canSplit=children.length>1&&Math.abs(childTotal-(finite(group.total)||0))<=0.02;
    if(canSplit)for(const child of children)rows.push({group:group.name,subgroup:child.name,total:Number(child.total),property:true});
    else rows.push({group:group.name,subgroup:null,total:Number(group.total)||0,property});
   }
   return{rows,coverage};
  }
  function categoryDimensions(data){
   const source=categorySourceRows(data),options=arr(state.review.data?.beneficiary_options),named=new Set(options.filter(item=>!/sem prefixo|minha/i.test(String(item?.label||''))).map(item=>normalize(item?.value||item?.label)).filter(Boolean));
   const enriched=source.rows.map(row=>{
    const raw=String(row.group||''),parts=raw.split(/\s+—\s+/),property=row.property||/apartamento|moradia|im[oó]vel/i.test(raw),exactNamed=named.has(normalize(raw));
    let beneficiary,nature;
    if(property){beneficiary='Casa';nature=row.subgroup||raw}
    else if(parts.length>1){beneficiary=parts.shift();nature=parts.join(' — ')}
    else if(exactNamed){beneficiary=raw;nature='Outras despesas'}
    else if(/a classificar|identifica[cç][oõ]es pendentes/i.test(raw)){beneficiary='A confirmar';nature='A classificar'}
    else{beneficiary='Minhas despesas (sem prefixo)';nature=row.subgroup||raw}
    if(normalize(nature)==='custos de moradia')nature='Apartamento – custos recorrentes';
    return{...row,beneficiary,nature};
   });
   return{...source,rows:enriched};
  }
  function groupDimension(rows,key){const map=new Map();for(const row of rows){const label=row[key],item=map.get(label)||{label,total:0,rows:[]};item.total+=row.total;item.rows.push(row);map.set(label,item)}return[...map.values()].sort((a,b)=>Math.abs(b.total)-Math.abs(a.total))}
  function categorySections(data){
   const dimensions=categoryDimensions(data),key=state.categoryView==='nature'?'nature':'beneficiary',groups=groupDimension(dimensions.rows,key);
   const contextLabel=label=>label==='Minhas despesas (sem prefixo)'?'Demais grupos':label;
   return groups.map(group=>'<section class="v181-category-group"><header><div><span>'+(key==='nature'?'Natureza':'Pessoa/contexto')+'</span><h3>'+escape(key==='nature'?window.LTSCategoryDisplay.category(group.label):contextLabel(group.label))+'</h3></div><strong>'+money(group.total)+'</strong></header><div>'+group.rows.sort((a,b)=>Math.abs(b.total)-Math.abs(a.total)).map(row=>{const label=key==='nature'?contextLabel(row.beneficiary):window.LTSCategoryDisplay.category(row.nature);return '<button type="button" data-v181-detail-group="'+escape(row.group)+'" '+(row.subgroup?'data-v181-detail-subgroup="'+escape(row.subgroup)+'"':'')+'><span>'+escape(label)+'<small>'+escape(row.subgroup?window.LTSCategoryDisplay.category(row.group):'Ver lançamentos')+'</small></span><b>'+money(row.total)+'</b></button>'}).join('')+'</div></section>').join('');
  }
  function decorateCategories(root){
   const host=root.querySelector('.v175-categories'),data=v175?.expense?.data;if(!host||!data)return;
   const dimensions=categoryDimensions(data),organized=sum(dimensions.rows.map(row=>row.total)),coverage=finite(dimensions.coverage?.total)||0,selected=finite(data?.summary?.selected_total),difference=selected==null?null:selected-organized-coverage;
   host.classList.add('v181-category-panel');host.innerHTML='<div class="v168-cardhead"><div><span>Leituras alternativas do mesmo total</span><h2>Despesas por categoria e pessoa</h2></div><strong>'+money(selected)+'</strong></div><div class="v181-category-toggle" role="tablist"><button class="v168-btn '+(state.categoryView==='beneficiary'?'primary':'')+'" data-v181-category-view="beneficiary">Por pessoa</button><button class="v168-btn '+(state.categoryView==='nature'?'primary':'')+'" data-v181-category-view="nature">Por categoria</button></div><p class="v181-lead">Toque em uma categoria ou pessoa para ver os lançamentos.</p><div class="v181-category-grid">'+categorySections(data)+'</div><div class="v181-total-check"><span>Grupos e identificações <b>'+money(organized)+'</b></span><span>Faturas sem composição individual <b>'+money(coverage)+'</b></span><span>Total do período <b>'+money(selected)+'</b></span><strong class="'+(difference!=null&&Math.abs(difference)<=0.02?'ok':'issue')+'">'+(difference==null?'Conferência indisponível':Math.abs(difference)<=0.02?'Fechamento sem dupla contagem':'Diferença '+money(difference))+'</strong></div>'+(dimensions.coverage?'<button class="v168-btn v181-coverage-button" data-v181-detail-group="'+escape(dimensions.coverage.name)+'">Abrir faturas sem composição individual</button>':'');
  }
  function expenses181(){
   const t=template(previousExpenses()),root=t.content.querySelector('.v168-expenses');if(!root)return t.innerHTML;
   const tab=v168?.expense?.tab;if(tab==='cards')decorateCards(root);if(tab==='monthly')decorateMonthly(root);if(tab==='categories')decorateCategories(root);
   return t.innerHTML;
  }
  function goFlow(date){
   V='Fluxo Diário';renderNav();render();setTimeout(()=>{const row=document.getElementById('d-'+date);row?.scrollIntoView({behavior:'smooth',block:'center'});const button=row?.querySelector('button');if(button&&window.EXP instanceof Set&&!EXP.has(date))button.click()},120);
  }
  function goReview(){state.focusQueue=true;V='Atualizações';renderNav();render()}
  function invalidateExpense(){
   // The transport already invalidated the mutation and started a status
   // check. Another invalidate here aborts that very check.
   if(window.__LTS_V172_STATE)window.__LTS_V172_STATE.flowSequence++;FLOWLOADING=false;FLOWQ=null;window.__LTS_V226?.invalidate?.();
   if(v168?.expense)v168.expense.data=null;
   if(v175){v175.expense.token=(v175.expense.token||0)+1;v175.expense.data=null;v175.expense.key='';v175.monthly.token=(v175.monthly.token||0)+1;v175.monthly.data=null;v175.monthly.key=''}
   if(v178?.dashboardReport){v178.dashboardReport.token=(v178.dashboardReport.token||0)+1;v178.dashboardReport.status='idle';v178.dashboardReport.data=null}
   return detailApi.refresh?.({alreadyInvalidated:true});
  }
  function updateReviewChoice(row,remember=false){
   const model=arr(state.review.data?.rows).find(x=>String(x.key)===row.dataset.v181ReviewKey)||{};
   const person=row.querySelector('[data-v181-beneficiary]')?.value,property=row.querySelector('[data-v181-property]')?.value,category=row.querySelector('[data-v181-category]')?.value;
   if(remember){const draft={};if(person!==undefined)draft.beneficiary=person;if(property!==undefined)draft.property_code=property;if(category!==undefined)draft.category=category;state.review.drafts.set(String(row.dataset.v181ReviewKey),draft)}
   const needsPerson=/^(saúde|saude|educação|educacao|vestuário|vestuario)$/i.test(category||'');
   const knownCategory=!!model.category&&!/^(a classificar|sem categoria|nao identificado|não identificado)$/i.test(model.category);
   const ready=model.question_kind==='person'?!!person:model.question_kind==='property'?!!property:model.question_kind==='property_purpose'?!!category:(!!category&&(!needsPerson||!!person||!!model.beneficiary))||(knownCategory&&!!person);
   const button=row.querySelector('[data-v181-review-save]');
   if(button){
    const retry=state.review.retry;
    const same=retry&&retry.key===String(model.key)&&retry.table===model.source_table&&retry.ref===model.source_ref&&
     retry.category===(category||null)&&retry.beneficiary===(person||null)&&retry.property===(property||null);
    if(!button.dataset.originalLabel)button.dataset.originalLabel=button.textContent;
    button.disabled=!ready||Boolean(state.review.saving);
    button.textContent=state.review.saving===String(model.key)?'Salvando…':same?'Confirmar novamente':button.dataset.originalLabel;
   }
   const note=row.querySelector('[data-v181-choice-note]');if(note&&needsPerson&&!person&&!model.beneficiary)note.textContent=(model.suggestion?.note||'')+' Confirme também de quem é a despesa.';

  }
  async function commitExpense(row,category,beneficiary,property){
   const owner=syncReviewSession(),s=state.review,key=String(row.key);
   if(s.saving||!D||!row.source_ref||!row.source_table)return false;
   s.saving=key;s.notice='';s.unconfirmed=false;s.retry=null;
   // Preserve explicit choices, including empty fields, across a failed request and rerenders.
   s.drafts.set(key,{category:category||'',beneficiary:beneficiary||'',property_code:property||''});
   const current=()=>owner===reviewGeneration()&&s===state.review&&!!D&&!N.classList.contains('hidden');
   const args={p_source_table:row.source_table,p_source_ref:row.source_ref,p_beneficiary:beneficiary,
    p_property_code:property,p_category_label:category};
   let reply;
   try{
    reply=await rpc('lts_browser_expense_review_decision_v229',args);
   }catch{/* A missing acknowledgement is never a reason to repeat the write. */}
   if(owner!==reviewGeneration()||state.review!==s)return false;
   s.saving=null;
   if(!current())return false;
   if(!window.parent.LTSReviewRead.confirmed(reply,row)){
    const repeatable=row.source_table==='lts_open_finance_staging'&&row.question_kind==='classification'&&!!category;
    if(repeatable)s.retry={key,table:row.source_table,ref:row.source_ref,category,beneficiary,property};
    s.unconfirmed=true;s.notice='Gravação não confirmada. Sua seleção foi mantida. '+
     (repeatable?'Use “Confirmar novamente” para verificar a mesma classificação.':'Confira a lista antes de tentar novamente.');
    if(V==='Atualizações')render();
    return false;
   }
   // The receipt is final even if the next projection or queue read fails.
   s.sequence=(s.sequence||0)+1;
   s.data=window.parent.LTSReviewRead.withoutResolved(s.data,row);
   s.drafts.delete(key);s.status='idle';s.error=null;
   const label=[category&&window.LTSCategoryDisplay.category(category),beneficiary,property].filter(Boolean).join(' · ');
   s.notice=(reply.idempotent===true?'Classificação já salva. ':'Classificação salva. ')+money(row.amount)+' · '+label;
   window.dispatchEvent(new CustomEvent('lts:expense-classified',{detail:{...row,category:category||row.category,beneficiary:beneficiary||row.beneficiary}}));
   if(category&&row.source_table==='lts_open_finance_staging'&&row.question_kind==='classification')
    window.dispatchEvent(new CustomEvent('lts:card-classified',{detail:{sourceRef:row.source_ref}}));
   else void ensureReview(true);
   const receiptSequence=s.sequence;
   window.parent.LTSReviewRead.afterReceipt(invalidateExpense,()=>{
    if(current()&&!s.saving&&!s.unconfirmed&&s.sequence===receiptSequence){
     s.notice+=' Atualize a tela para conferir os totais.';
     if(V==='Atualizações')render();
    }
   });
   return true;
  }
  async function saveReview(button){
   if(button.disabled||state.review.saving)return;
   const host=button.closest('[data-v181-review-key]'),key=host?.dataset.v181ReviewKey,row=arr(state.review.data?.rows).find(item=>String(item.key)===String(key));if(!row)return;
   const beneficiary=host.querySelector('[data-v181-beneficiary]')?.value||null,property=host.querySelector('[data-v181-property]')?.value||null,category=host.querySelector('[data-v181-category]')?.value||null;if(!beneficiary&&!property&&!category)return;
   button.disabled=true;button.textContent='Salvando…';
   const owner=reviewGeneration();
   await commitExpense(row,category,beneficiary,property);
   if(owner===reviewGeneration()&&V==='Atualizações')document.querySelector('[data-expense-receipt]')?.scrollIntoView({block:'nearest'});
  }
  function decorateDrawer(){
   const host=document.getElementById('v178Drawer'),detail=v178?.detail;if(!host||!detail||detail.composition)return;
   const title=host.querySelector('#v178DetailTitle'),period=host.querySelector('.v178-drawer>header small'),summary=host.querySelector('.v178-detail-summary span:first-child'),property=/apartamento/i.test(String(detail.group||''));
   const setText=(node,value)=>{if(node&&node.textContent!==value)node.textContent=value};
   setText(period,detail.archive?'Histórico completo documentado · independente do filtro atual':'Período selecionado: '+dateLabel(detail.range?.from)+' a '+dateLabel(detail.range?.to));
   setText(summary?.firstChild,detail.archive?'Investimentos documentados no histórico completo':'Despesas no período selecionado');
   if(property){host.classList.add('v181-property-drawer');for(const button of host.querySelectorAll('.v178-components button')){const span=button.querySelector('span');if(normalize(span?.textContent)==='custos de moradia')setText(span,'Apartamento – custos recorrentes')}setText(host.querySelector('.v178-archive small'),'Histórico completo documentado · independente do filtro atual')}
   if(detail.archive)setText(title,'Histórico completo de investimentos');
   const byKey=new Map(arr(detail.rows).map(row=>[String(row.key),row]));
   const titles={'__card_total__':'Cartões · composição do total','__account_total__':'Contas · composição do total'};
   if(titles[detail.group])setText(title,titles[detail.group]);
   const aggregateGroup=['faturas conciliadas pelo total','faturas sem composicao individual'].includes(normalize(detail.group));
   for(const tr of host.querySelectorAll('tr[data-row-key]')){
    if(tr.dataset.v181Row)continue;const row=byKey.get(String(tr.dataset.rowKey));if(!row)continue;tr.dataset.v181Row='1';
    const cell=tr.children[1],aggregate=aggregateGroup||row.document_status==='composition_missing'||/consolidado hist[oó]rico dos cart[oõ]es/i.test(String(row.account_source||''));
    if(row.current_category){const note=document.createElement('small');note.className='v231-classification';note.textContent='Classificação: '+window.LTSCategoryDisplay.category(row.current_category)+(row.category!==row.current_category?' · '+row.category:'');cell?.appendChild(note)}
    if(row.source_identity){const note=document.createElement('small');note.className='v231-source-note';note.textContent=row.source_identity.note+' Origem: '+row.source_identity.sheet+' · linha(s) '+arr(row.source_identity.rows).join(', ')+'.';cell?.appendChild(note)}
    if(row.source_audit&&row.composition?.status!=='complete'){const a=row.source_audit,note=document.createElement('small');note.className='v231-source-note v234-source-audit';note.textContent=a.note+' Origem: '+a.file+' · '+a.sheet+' · linha(s) '+arr(a.rows).join(', ')+'. Valor na fonte: '+money(a.source_amount)+'.'+(a.status==='unreconciled_detail'?' Detalhe recebido: '+a.detail_rows+' linhas · '+money(a.detail_total)+'. Diferença (detalhe − total): '+money(a.difference)+'.':'');cell?.appendChild(note)}
    if(aggregate&&row.composition?.status!=='complete'){const note=document.createElement('small');note.className='v181-aggregate-note';note.textContent='Registro de fatura sem composição completa. Não equivale a compras classificadas.'+(row.transaction_date?' Data do registro: '+dateLabel(row.transaction_date)+'.':'')+(row.invoice_month?' Fatura de '+monthLabel(row.invoice_month)+'.':'');cell?.appendChild(note)}
    if(!row.composition&&row.source_audit?.status!=='signed_adjustment'&&row.invoice_month&&row.invoice_family&&window.__LTS_V226?.openDetail){const button=document.createElement('button');button.className='v168-btn v231-invoice-detail';button.textContent='Ver composição da fatura';button.onclick=()=>window.__LTS_V226.openDetail(row.invoice_family,row.invoice_month);cell?.appendChild(button)}
    if(!row.composition&&['card_invoice_aggregate_fallback','card_workbook_signed_adjustment_v235'].includes(row.coverage_mode)&&window.__LTS_V235_HISTORY){const button=document.createElement('button');button.className='v168-btn v235-record-button';button.textContent='Conferir origem e composição';button.onclick=()=>window.__LTS_V235_HISTORY.openRecord(row);cell?.appendChild(button)}
    if(row.can_classify===true&&!detail.archive){const button=document.createElement('button');button.className='v168-btn v231-edit-classification';button.textContent='Corrigir classificação';button.onclick=()=>openClassification(row,{...detail.range},button);cell?.appendChild(button)}

   }
  }
  let classificationOptions=null;
  async function openClassification(row,range,trigger){
   document.getElementById('v231Classification')?.remove();
   const dialog=document.createElement('dialog');dialog.id='v231Classification';dialog.className='v231-classification-dialog';
   dialog.innerHTML='<form><header><h2>Corrigir classificação</h2><button type="button" data-close aria-label="Fechar">×</button></header><p><b>'+escape(row.description)+'</b><br>'+escape(row.account_source)+' · '+money(row.amount)+'</p><p class="v231-original">Descrição, data e valor originais serão preservados.</p><div data-fields>Carregando categorias…</div><p role="status"></p><footer><button type="button" class="v168-btn" data-close>Cancelar</button><button type="submit" class="v168-btn primary" disabled>Salvar classificação</button></footer></form>';
   document.body.appendChild(dialog);dialog.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>dialog.close());dialog.addEventListener('close',()=>{dialog.remove();trigger?.focus()});dialog.showModal();
   let saving=false;
   try{
    classificationOptions=window.LTSCategoryRegistry?await window.LTSCategoryRegistry.get(true):await rpc('lts_browser_card_category_options_v226',{});
    if(!dialog.isConnected)return;
    const categories=[row.current_category,...arr(classificationOptions.categories)],people=[{value:'Lucas',label:'Minha / sem prefixo'},'Larissa','Benjamin','Rafiki'],properties=[{value:'cipo396',label:'CIPÓ 396'},{value:'other_property',label:'Outro imóvel'},{value:'not_property',label:'Não é despesa de imóvel'}];
    dialog.querySelector('[data-fields]').innerHTML='<label>Categoria<select name="category" required>'+optionRows(categories,'Selecione a categoria',row.current_category,window.LTSCategoryDisplay.category)+'</select></label><label>Pessoa/contexto <small>opcional</small><select name="person">'+optionRows(people,'Preservar identificação atual',row.beneficiary)+'</select></label><label>Imóvel <small>opcional</small><select name="property">'+optionRows(properties,'Preservar identificação atual',row.property_code)+'</select></label>';
    window.LTSCategoryRegistry?.attach(dialog.querySelector('[name=category]'));
    const submit=dialog.querySelector('[type=submit]');submit.disabled=false;
    dialog.querySelector('form').onsubmit=async event=>{
     event.preventDefault();if(saving)return;saving=true;submit.disabled=true;submit.textContent='Salvando…';const status=dialog.querySelector('form > [role=status]');status.textContent='';
     try{
      await rpc('lts_browser_expense_classification_v232',{p_from:row.event_date||range.from,p_to:row.event_date||range.to,p_row_key:row.key,p_category:dialog.querySelector('[name=category]').value||null,p_beneficiary:dialog.querySelector('[name=person]').value||null,p_property_code:dialog.querySelector('[name=property]').value||null});
      const current=v178?.detail,group=current?.group,subgroup=current?.subgroup;state.review.data=null;state.review.status='idle';state.review.unconfirmed=false;state.review.notice='Classificação salva a partir do detalhamento.';
      dialog.close();invalidateExpense();render();await detailApi.openDetail(group,subgroup,range,null);
     }catch(error){status.textContent='Não foi possível salvar a classificação. Confira a conexão e tente novamente.';submit.disabled=false;submit.textContent='Salvar classificação'}
     finally{saving=false}
    };
   }catch(error){dialog.querySelector('[role=status]').textContent='Não foi possível carregar as categorias. Feche e tente novamente.'}
  }
  let chartPosition={period:'',left:null};
  function decorateExpenseNumbers(){
   if(V!=='Despesas'||v168?.expense?.tab!=='overview')return;
   const root=document.querySelector('.v168-expenses'),report=v175?.expense?.data;if(!root||!report)return;
   const range=expenseRange(),summary=report.summary||{},comparison=report.comparison||{};
   const monthly=arr(report.monthly_detail).filter(row=>String(row.month).slice(0,7)>=range.from.slice(0,7)&&String(row.month).slice(0,7)<=range.to.slice(0,7));
   const last=monthly.at(-1);
   const monthRange=(value,end)=>({from:String(value).slice(0,7)+'-01',to:end||new Date(Date.UTC(Number(String(value).slice(0,4)),Number(String(value).slice(5,7)),0)).toISOString().slice(0,10)});
   const specs={
    'total do periodo':{expected:summary.selected_total},'cartoes':{group:'__card_total__',expected:summary.card_total},'contas':{group:'__account_total__',expected:summary.account_total},
    'media mensal':{expected:summary.selected_total,note:'Média mensal = total dos lançamentos ÷ '+report.period?.months_in_selection+' meses.'},
    'ultimo mes disponivel':{expected:last?.total},
   };
   if(last){
    const dates=monthRange(last.month);
    specs['ultimo mes disponivel'].range={from:dates.from<range.from?range.from:dates.from,to:dates.to>range.to?range.to:dates.to};
   }
   const last12=new Date(range.to.slice(0,7)+'-01T12:00:00Z');last12.setUTCMonth(last12.getUTCMonth()-11);specs['ultimos 12 meses']={range:{from:last12.toISOString().slice(0,10),to:range.to},expected:summary.last_12m};
   const previous=new Date(range.to.slice(0,7)+'-01T12:00:00Z');previous.setUTCMonth(previous.getUTCMonth()-1);const priorRange=monthRange(previous.toISOString());priorRange.to=priorRange.to.slice(0,8)+String(Math.min(Number(range.to.slice(8)),Number(priorRange.to.slice(8)))).padStart(2,'0');specs['mes anterior']={range:priorRange,expected:comparison.previous_total};
   const shortDate=iso=>iso.slice(8,10)+'/'+iso.slice(5,7);
   for(const stat of root.querySelectorAll('.v168-stat>span')){
    if(stat.textContent==='Variação do último mês'){
     const current={from:range.to.slice(0,8)+'01',to:range.to};
     stat.textContent='Variação de '+shortDate(current.from)+' a '+shortDate(current.to)+' vs. '+shortDate(priorRange.from)+' a '+shortDate(priorRange.to);
     const value=stat.parentElement.querySelector(':scope>b');
     if(value&&finite(comparison.variation_pct)!=null&&finite(comparison.current_total)!=null&&finite(comparison.previous_total)!=null){
      const disclosure=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent=value.textContent;summary.setAttribute('aria-label','Ver os dois períodos da variação de '+value.textContent);
      disclosure.append(summary);
      for(const [dates,total] of [[current,comparison.current_total],[priorRange,comparison.previous_total]]){
       const button=document.createElement('button');button.type='button';button.className='v231-number-detail';
       button.textContent=shortDate(dates.from)+' a '+shortDate(dates.to)+' · '+money(total);
       button.onclick=()=>detailApi.openDetail(null,null,dates,total);
       disclosure.append(button);
      }
      value.replaceWith(disclosure);
     }
    }
   }
   for(const bar of root.querySelectorAll('button[data-expense-month]')){
    const row=monthly.find(item=>String(item.month)===bar.dataset.expenseMonth);
    if(!row)continue;
    const bounds=monthRange(row.month);
    bar.onclick=()=>detailApi.openDetail(null,null,{from:bounds.from<range.from?range.from:bounds.from,to:bounds.to>range.to?range.to:bounds.to},row.total);
   }
   for(const bar of root.querySelectorAll('button[data-expense-year]')){
    const year=bar.dataset.expenseYear,total=finite(bar.dataset.periodTotal);
    const first=year+'-01-01',last=year+'-12-31';
    const dates={from:first<range.from?range.from:first,to:last>range.to?range.to:last};
    if(total!=null&&dates.from<=dates.to)bar.onclick=()=>detailApi.openDetail(null,null,dates,total);
   }
   const chart=root.querySelector('button[data-expense-month],button[data-expense-year]')?.closest('.v168-bars');
   if(chart&&chart.scrollWidth>chart.clientWidth&&!chart.dataset.scrollReady){
    const period=range.from+'|'+range.to;
    if(chartPosition.period!==period)chartPosition={period,left:null};
    chart.scrollLeft=chartPosition.left??chart.scrollWidth;
    chart.dataset.scrollReady='1';
    chart.addEventListener('scroll',()=>{if(chart.isConnected&&chartPosition.period===period)chartPosition.left=chart.scrollLeft;},{passive:true});
   }
   for(const node of root.querySelectorAll('.v168-kpi,.v168-stat')){
    const label=normalize(node.querySelector(':scope>span')?.textContent).replace(/ · ate o mesmo dia$/,''),spec=specs[label],value=node.querySelector(':scope>strong,:scope>b');
    if(!spec||!value||value.querySelector('button')||finite(spec.expected)==null)continue;
    const dates=spec.range||range;
    const period=dates.from.split('-').reverse().join('/')+' a '+dates.to.split('-').reverse().join('/');
    const caption=node.querySelector(':scope>span');
    if(label==='total do periodo'||label==='periodo selecionado')caption.textContent='Despesas acumuladas no período';
    if(label==='ultimo mes disponivel')caption.textContent='Despesas do mês · '+dates.from.slice(5,7)+'/'+dates.from.slice(0,4);
    const periodNote=document.createElement('small');
    periodNote.textContent=period;
    if(!node.textContent.includes(period))node.appendChild(periodNote);
    const button=document.createElement('button');button.className='v231-number-detail';button.setAttribute('aria-label','Ver composição: '+node.querySelector(':scope>span').textContent);button.textContent=value.textContent;
    button.onclick=async()=>{await detailApi.openDetail(spec.group||null,null,spec.range||range,spec.expected);if(spec.note&&document.querySelector('#v178Drawer .v178-detail-summary')){const note=document.createElement('small');note.className='v231-average-note';note.textContent=spec.note;document.querySelector('#v178Drawer .v178-detail-summary').appendChild(note)}};value.replaceChildren(button);
   }
  }
  function decorateMonthlyNumbers(){
   if(V!=='Despesas'||v168?.expense?.tab!=='monthly'||!v175?.monthly?.data)return;
   const data=v175.monthly.data,range=expenseRange(),year=String(v175.monthly.year),months=arr(data.months).filter(m=>String(m).startsWith(year));
   const bounded=(from,to)=>({from:from<range.from?range.from:from,to:to>range.to?range.to:to});
   function attach(cell,group,dates,expected){
    if(!cell||cell.querySelector('button')||finite(expected)==null||expected===0||dates.from>dates.to)return;
    const button=document.createElement('button');button.className='v231-number-detail';button.textContent=cell.textContent;
    button.setAttribute('aria-label','Ver lançamentos: '+(group||'Despesas')+' · '+dates.from+' a '+dates.to);
    button.onclick=()=>detailApi.openDetail(group,null,dates,expected);cell.replaceChildren(button);
   }
   for(const section of document.querySelectorAll('.v175-monthly .v175-section')){
    const title=section.querySelector('h2')?.textContent;
    if(title==='Despesas por categoria')for(const row of section.querySelectorAll('tbody tr')){
     const name=row.dataset.ltsCategoryKey??row.querySelector('th')?.textContent,group=arr(data.expense_groups).find(g=>g.label===name||g.name===name);if(!group)continue;
     const cells=[...row.querySelectorAll('td')];
     months.forEach((month,i)=>{const date=new Date(String(month).slice(0,7)+'-01T12:00:00Z');date.setUTCMonth(date.getUTCMonth()+1);date.setUTCDate(0);attach(cells[i],name,bounded(String(month).slice(0,10),date.toISOString().slice(0,10)),finite(arr(group.monthly).find(x=>String(x.month)===String(month))?.amount))});
     attach(cells.at(-1),name,bounded(year+'-01-01',year+'-12-31'),sum(arr(group.monthly).filter(m=>String(m.month).startsWith(year)).map(m=>m.amount)));
    }
    if(title==='Resultado anual')for(const row of section.querySelectorAll('tbody tr')){
     const y=row.querySelector('th')?.textContent;attach(row.querySelectorAll('td')[1],null,bounded(y+'-01-01',y+'-12-31'),sum(arr(data.monthly_totals).filter(m=>String(m.month).startsWith(y)).map(m=>m.expenses)));
    }
   }
  }
  function decorateVersion(){
   document.querySelectorAll('.brand small').forEach(node=>node.setAttribute('aria-label','V181 · Homologação'));
   document.querySelectorAll('.v168-headmeta').forEach(node=>{if(!node.querySelector('.v181-release'))node.insertAdjacentHTML('beforeend','<span class="v181-release">V181 · Homologação</span>')});
   try{const scope=window.parent.document.getElementById('scope');if(scope)scope.setAttribute('aria-label','V181 · '+(V==='Fluxo Diário'?'Fluxo de caixa':V)+' · Homologação')}catch{}
  }
  function bind(){
   syncReviewSession();
   decorateVersion();decorateDrawer();decorateExpenseNumbers();decorateMonthlyNumbers();
   if(D&&!N.classList.contains('hidden')&&state.review.status==='idle')queueMicrotask(()=>ensureReview(false));

   if(V==='Despesas'&&v168?.expense?.tab==='cards'&&state.reconciliation.status==='idle')queueMicrotask(()=>ensureReconciliation(false));
   document.querySelectorAll('.v178-pending-open').forEach(button=>{button.textContent=button.textContent.replace('Identificações pendentes','Classificar identificações');button.onclick=goReview});
   document.querySelectorAll('.v178-coverage-open').forEach(button=>{button.textContent=button.textContent.replace('Faturas a detalhar','Faturas sem composição individual')});
   document.querySelectorAll('[data-v181-review-key] select').forEach(select=>select.onchange=()=>updateReviewChoice(select.closest('[data-v181-review-key]'),true));
   document.querySelectorAll('[data-v181-category]').forEach(select=>window.LTSCategoryRegistry?.attach(select));
   document.querySelectorAll('[data-v181-review-save]').forEach(button=>button.onclick=()=>saveReview(button));
   document.querySelectorAll('[data-v181-review-key]').forEach(row=>updateReviewChoice(row));
   document.querySelectorAll('[data-v230-review-projection]').forEach(button=>button.onclick=async()=>{
    const e=paymentDecisions()[Number(button.dataset.v230ReviewProjection)];if(!e)return;
    const bank=e.account,date=e.event_date;
    ACC=['Itaú','Bradesco','C6'].includes(bank)?bank:'Consolidado';
    V='Fluxo Diário';renderNav();await loadFlowRange(date,date);
    if(V!=='Fluxo Diário')return;
    EXP.add(date);render();document.getElementById('d-'+date)?.scrollIntoView({block:'center'});
   });
   document.querySelectorAll('[data-payment-edit]').forEach(button=>button.onclick=async()=>{
    const e=paymentDecisions()[Number(button.dataset.paymentEdit)];if(!e)return;
    V='Fluxo Diário';renderNav();await loadFlowRange(e.event_date,e.event_date);if(V==='Fluxo Diário')await openFlowEditor(e);
   });
   document.querySelector('[data-v181-review-retry]')?.addEventListener('click',()=>{state.review.status='idle';ensureReview(true)});
   document.querySelector('[data-v181-review-search]')?.addEventListener('click',()=>{state.review.query=document.querySelector('[data-v181-review-query]')?.value.trim()||'';state.review.offset=0;state.review.status='idle';ensureReview(true)});
   document.querySelector('[data-v181-review-query]')?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();document.querySelector('[data-v181-review-search]')?.click()}});
   document.querySelector('[data-v181-review-prev]')?.addEventListener('click',()=>{state.review.offset=Math.max(0,state.review.offset-25);state.review.status='idle';ensureReview(true)});
   document.querySelector('[data-v181-review-next]')?.addEventListener('click',()=>{state.review.offset=Number(state.review.data?.next_offset||state.review.offset);state.review.status='idle';ensureReview(true)});
   document.querySelector('[data-v181-reconciliation-retry]')?.addEventListener('click',()=>{state.reconciliation.status='idle';ensureReconciliation(true)});
   document.querySelectorAll('[data-v181-flow-date]').forEach(button=>button.onclick=()=>goFlow(button.dataset.v181FlowDate));
   document.querySelectorAll('[data-v181-category-view]').forEach(button=>button.onclick=()=>{state.categoryView=button.dataset.v181CategoryView;render()});
   document.querySelectorAll('[data-v181-detail-group]').forEach(button=>button.onclick=()=>detailApi.openDetail(button.dataset.v181DetailGroup,button.dataset.v181DetailSubgroup||null,expenseRange(),null));
   document.querySelectorAll('.v181-category-panel .v178-review-actions').forEach(node=>node.remove());
   if(state.focusQueue&&V==='Atualizações'){state.focusQueue=false;setTimeout(()=>document.getElementById('v181ReviewQueue')?.scrollIntoView({behavior:'smooth',block:'start'}),80)}
  }
  despesas=expenses181;atualizacoes=updates181;
  render=function(){const result=previousRender();bind();return result};
  renderNav=function(){const result=previousNav();decorateVersion();return result};
  const observer=new MutationObserver(()=>decorateDrawer());observer.observe(document.body,{childList:true,subtree:true});
  window.__LTS_V181_REGRESSION_CLOSURE={installed:true,paymentDecisions,commitExpense,refreshReview:()=>ensureReview(true),version:'v181-regression-closure',baseline:'v180-documentary-refresh',contracts:{one_invoice_per_card_cycle:true,review_requires_explicit_confirmation:true,owner_category_has_no_prefix:true,category_views_are_alternatives:true,aggregate_only_rows_disclosed:true,drawer_decoration_idempotent:true,protected_root_unchanged:true},state};
  if(D&&!N.classList.contains('hidden'))render();
 }
 function install(){try{
  const frameWindow=outer?.contentWindow,frameDocument=outer?.contentDocument;if(!frameWindow?.__LTS_V180_DOCUMENTARY_REFRESH?.installed||!frameWindow?.__LTS_V178_REVIEW_ACTIONS?.installed)return false;
  if(!frameDocument.getElementById('v181-style')){const link=frameDocument.createElement('link');link.id='v181-style';link.rel='stylesheet';link.href='lts-v181-regression-closure.css?v=20260922-v181a';frameDocument.head.appendChild(link)}
  if(!frameWindow.__LTS_V181_REGRESSION_CLOSURE?.installed&&!frameDocument.getElementById('v181-runtime')){const script=frameDocument.createElement('script');script.id='v181-runtime';script.textContent='('+runtime.toString()+')();';frameDocument.head.appendChild(script)}
  if(frameWindow.__LTS_V181_REGRESSION_CLOSURE?.installed){document.getElementById('gate')?.remove();return true}return false;
 }catch{return false}}
 function burst(){const current=++generation;let count=0;function step(){if(current!==generation)return;if(!install()&&++count<320)setTimeout(step,100)}step()}
 outer?.addEventListener('load',burst);burst();
 window.LTSV339Boot?.watch('lts-v181-regression-closure.js',install);
})();
