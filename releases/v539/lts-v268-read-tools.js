/* Read-only period states and explicit clipboard export. No financial writer. */
(function(root,factory){
 'use strict';
 const tools=factory();
 if(typeof module==='object'&&module.exports){module.exports=tools;return;}
 root.LTSV268ReadTools=tools;
 const shell=document.getElementById('shell');
 function install(){
  try{
   const w=shell?.contentWindow,d=shell?.contentDocument;
   if(!w?.__LTS_V226?.installed||!d?.getElementById('app'))return false;
   if(w.__LTS_V268_READ_TOOLS?.installed)return true;
   const runtime=function(){
    const tools=window.parent.LTSV268ReadTools;
    let copying=false;
    function snapshot(){
     return tools.consolidatedTsv({from:FLOWFROM,to:FLOWTO,loading:FLOWLOADING,error:FLOWQ?.error,
      days:typeof mergedFlowDays==='function'?(window.parent.LTSApplications?.projectDays(mergedFlowDays(),window.parent.LTSApplications.scenario(window))??mergedFlowDays()):[],events:typeof mergedFlowEvents==='function'?mergedFlowEvents():[],
      contract:FLOWQ?.historical_balance_truth_contract,policy:window.parent.LTSHistoryCoverage});
    }
    function bind(){
     if(V!=='Fluxo Diário')return;
     const anchor=document.getElementById('flowCloseDetails');if(!anchor)return;
     let button=document.getElementById('flowCopyConsolidated');
     if(!button){button=document.createElement('button');button.id='flowCopyConsolidated';button.type='button';button.className='chip';button.textContent='Copiar Consolidado';button.title='Copiar todos os dias do período carregado, inclusive dias sem movimento. O banco e os filtros não mudam.';anchor.after(button);}
     button.disabled=copying||FLOWLOADING||!FLOWQ||!!FLOWQ.error;
     button.onclick=async()=>{
      if(copying)return;
      const result=snapshot();
      let notice=document.getElementById('flowCopyStatus');
      if(!notice){notice=document.createElement('span');notice.id='flowCopyStatus';notice.className='mut';notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');button.after(notice);}
      if(!result.ok){notice.textContent=result.message;return;}
      copying=true;button.disabled=true;
      try{
       if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(result.text);
       else{
        const previousFocus=document.activeElement,area=document.createElement('textarea');
        area.value=result.text;area.style.cssText='position:fixed;left:-10000px;top:0';document.body.appendChild(area);area.select();
        let copied;try{copied=document.execCommand('copy');}finally{area.remove();previousFocus?.focus?.({preventScroll:true});}
        if(!copied)throw new Error('clipboard unavailable');
       }
       if(notice.isConnected)notice.textContent=result.rows+' dia(s) do Consolidado copiado(s). Saldos sem comprovação estão identificados.';
      }catch{
       if(notice.isConnected)notice.textContent='Não foi possível copiar. Autorize a área de transferência e tente novamente.';
      }finally{copying=false;if(button.isConnected)button.disabled=FLOWLOADING||!FLOWQ||!!FLOWQ.error;}
     };
    }
    const previous=render;render=function(){const result=previous.apply(this,arguments);bind();return result;};
    const style=document.createElement('style');style.textContent='.v268-period[data-period-state="awaiting"],.v268-period[data-period-state="gap"]{border-color:#c4a167}.v268-period[data-period-state="actual"]{border-color:#8cae9d}.v268-period[data-period-state="forecast"]{border-color:#a5b4c6}.v268-period{white-space:normal;max-width:100%;font-size:11px}#flowCopyStatus{max-width:340px;overflow-wrap:anywhere}';document.head.appendChild(style);
    window.__LTS_V268_READ_TOOLS={installed:true,financial_data_changed:false,export_scope:'consolidated-full-loaded-period',snapshot};bind();
   };
   const script=d.createElement('script');script.textContent='('+runtime.toString()+')();';d.head.appendChild(script);
   return !!w.__LTS_V268_READ_TOOLS?.installed;
  }catch{return false;}
 }
 let tries=0;const timer=setInterval(()=>{if(install()||++tries>200)clearInterval(timer);},100);
 shell?.addEventListener('load',install);
})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 function periodState(p){
  if(p?.status==='awaiting_payment_evidence')return 'awaiting';
  if(p?.status==='review')return 'gap';
  if(Number(p?.actual_events)>0)return 'actual';
  if(Number(p?.future_events)>0)return 'forecast';
  if(p?.status==='no_payment_due')return 'no_payment';
  return 'unknown';
 }
 const number=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))?null:Number(v);
 function validDate(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v||''))return false;const d=new Date(v+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;}
 const cell=v=>v==null?'Não comprovado':Number(v).toFixed(2).replace('.',',');
 function isNonCashAwardEvent(e){
  const src=String(e?.source||'').toLowerCase(),cat=String(e?.category||'').toLowerCase(),acct=String(e?.account||'').toLowerCase();
  return /^future_(rsu|cash_rsu)_available$/.test(src)||src==='future_award_vesting_marker'||(src.startsWith('future_')&&acct==='corretora'&&/(rsu|cash rsu)/.test(cat));
 }
 // The bank totals include both legs of transfers. The operational columns
 // describe the cash crossing the boundary of the consolidated accounts.
 function pairedTransferCents(date,events){
  const banks=['Itaú','Bradesco','C6'];
  const legs=(events||[]).filter(e=>e.event_date===date && banks.includes(e.account) && e.bank_confirmed===true &&
   e.internal_transfer===true && e.open_finance_id && Number.isFinite(Number(e.signed_amount)));
  const amount=e=>Math.round(Number(e.signed_amount)*100);
  function matches(debit,credit){
   if(debit.account===credit.account || debit.open_finance_id===credit.open_finance_id || amount(debit)!==-amount(credit))return false;
   if(debit.own_transfer_counterparty_id || credit.own_transfer_counterparty_id)return debit.classification_confirmed===true &&
    credit.classification_confirmed===true && debit.own_transfer_counterparty_id===credit.open_finance_id &&
    credit.own_transfer_counterparty_id===debit.open_finance_id;
   const route='Transferência entre contas — '+debit.account+' → '+credit.account;
   return [debit,credit].every(e=>e.source==='internal_transfer' && e.confidence==='documented_current_internal_transfer' &&
    e.counterparty==='Própria' && e.description===route);
  }
  const debits=legs.filter(e=>amount(e)<0),credits=legs.filter(e=>amount(e)>0);
  let paired=0;
  for(const debit of debits){
   const peers=credits.filter(credit=>matches(debit,credit));
   if(peers.length===1 && debits.filter(other=>matches(other,peers[0])).length===1)paired+=amount(peers[0]);
  }
  return paired;
 }
 function historicalConsolidatedCash(row,events){
  const c=row.fix86_columns||{}, gross={entries:number(c.entradas),exits:number(c.saidas)};
  const proof=row.v170_cash_arithmetic, summary=row.summary?.Consolidado;
  if(!row.historical || row.movements_complete===false || row.Consolidado?.documentary_reconstruction!==true ||
     proof?.version!=='account-positions-plus-effective-cash-v237' || proof.balanced!==true || !summary)return gross;
  const entries=number(c.entradas_operacionais),exits=number(c.saidas_operacionais);
  const opening=number(c.saldo_anterior_operacional),closing=number(c.saldo_final_operacional);
  const summaryIn=number(summary.entries),summaryOut=number(summary.exits);
  if([entries,exits,opening,closing,summaryIn,summaryOut].some(value=>value===null) || entries<0 || exits<0)return gross;
  const cents=value=>Math.round(value*100);
  if(cents(entries)!==cents(summaryIn) || cents(exits)!==cents(summaryOut) ||
     cents(opening)+cents(entries)-cents(exits)!==cents(closing))return gross;
  if(gross.entries===null || gross.exits===null)return gross;
  const discount=cents(gross.entries)-cents(entries);
  if(discount===0 && cents(gross.exits)===cents(exits))return {entries,exits};
  if(discount<=0 || discount!==cents(gross.exits)-cents(exits) || discount!==pairedTransferCents(row.date,events))return gross;
  return {entries,exits};
 }
 // Keep the original bank position separate from the server's cash projection.
 function projectedCash(row,account){
  const p=row?.[account]?.projected_cash;
  if(!p||typeof p!=='object'||row[account].projection_complete===false)return null;
  const entries=number(p.entries),exits=number(p.exits);
  if(entries===null||exits===null||entries<0||exits<0)return null;
  return {entries,exits,opening:number(p.opening),closing:number(p.closing),positionDelta:number(p.position_delta)};
 }
 // The balance can be anchored to a bank position while the ledger is still incomplete.
 function identifiedCash(row,account,events){
  const projection=projectedCash(row,account);
  if(projection)return {entries:projection.entries,exits:projection.exits};
  const guard=row?.cash_position_guard;
  if(row?.historical||guard?.version!=='observed-position-not-reconciled-ledger-v1'||guard.as_of!==row.date)return null;
  const cents=value=>{const n=number(value);return n===null?null:Math.round(n*100);};
  const carried=cents((account==='Consolidado'?row:row[account])?.estimated_outflow_carried)||0;
  if(account==='Consolidado'){
   const columns=guard.previous_columns,entries=cents(columns?.entradas),exits=cents(columns?.saidas);
   const net=cents(row.Consolidado?.known_movements_net);
   if((!guard.known_day_summary?.events&&!carried)||entries===null||exits===null||net===null||entries<0||exits<0||entries-exits!==net)return null;
   return {entries:entries/100,exits:(exits+carried)/100};
  }
  const bank=row[account],net=cents(bank?.known_movements_net);
  if(bank?.movements_complete!==false||net===null||!Array.isArray(events))return null;
  let incoming=0,outgoing=0,count=0;
  for(const e of events){
   if(e.estimated_carried||e.event_date!==row.date||e.account!==account||e.source==='economic_withholding'||isNonCashAwardEvent(e))continue;
   const amount=cents(e.signed_amount);if(amount===null)return null;
   if(amount<0)outgoing-=amount;else incoming+=amount;
   count++;
  }
  return (count||carried)&&incoming-outgoing===net?{entries:incoming/100,exits:(outgoing+carried)/100}:null;
 }
 function consolidatedTsv(input){
  const {from,to,days,events,contract,policy}=input;
  if(input.loading)return {ok:false,message:'Aguarde o carregamento completo do período.'};
  if(input.error)return {ok:false,message:'O período não foi carregado. Tente novamente antes de copiar.'};
  if(!validDate(from)||!validDate(to)||from>to||!Array.isArray(days)||!Array.isArray(events))return {ok:false,message:'Selecione e carregue um período válido.'};
  const rows=days.filter(x=>x&&x.date>=from&&x.date<=to).slice().sort((a,b)=>a.date.localeCompare(b.date));
  const expected=Math.round((Date.parse(to+'T12:00:00Z')-Date.parse(from+'T12:00:00Z'))/86400000)+1;
  if(!rows.length||rows.length!==expected||new Set(rows.map(x=>x.date)).size!==expected||rows.some(x=>!validDate(x.date)))return {ok:false,message:'Há dias ausentes no período. Recarregue antes de copiar.'};
  const cash=new Map(),transfers=new Map();
  for(const e of events){
   if(e.internal_transfer){const day=transfers.get(e.event_date)||[];day.push(e);transfers.set(e.event_date,day);continue;}
   if(e.source==='economic_withholding'||isNonCashAwardEvent(e))continue;const date=e.event_date||e.date,n=number(e.signed_amount),tot=cash.get(date)||{entries:0,exits:0,valid:true};if(n==null)tot.valid=false;else if(n>0)tot.entries+=n;else tot.exits-=n;cash.set(date,tot);}
  const text=['Data\tSaldo anterior\tEntradas\tSaídas\tSaldo final\tD+0/1\tSaldo após D+0/1\tRSU vested\tSaldo após RSU\tFGTS\tSaldo após FGTS\tBase do saldo'];
  let invalidArithmetic=false;
  rows.forEach((row,i)=>{
   const c=row.fix86_columns||{},z=row.Consolidado||{},tot=cash.get(row.date)||{entries:0,exits:0,valid:true};
   let opening=number(c.saldo_anterior_operacional??c.saldo_anterior),closing=number(c.saldo_final_operacional??c.saldo_final??z.bank_balance),entries=number(c.entradas??c.entradas_operacionais),exits=number(c.saidas??c.saidas_operacionais);
   let documented=true,basis='Operacional';
   if(row.historical){
    const arithmetic=row.v170_cash_arithmetic?.balanced===true;
    const source=(z.workbook_cash_reconciled===true||z.documentary_reconstruction===true)&&number(z.bank_balance)!=null&&arithmetic;
    const reconciled=policy?.dayStatus(row.date,'Consolidado',contract)==='reconciled';
    documented=!row.relative_balance_display&&z.balance_basis!=='relative_tracked_bank_ledger'&&(source||reconciled);
    basis=documented?(source?'Posição reconstruída de fonte identificada':'Intervalo conciliado'):'Saldo histórico sem comprovação';
    if(documented&&closing!=null&&opening==null){const previous=rows[i-1];opening=number(previous?.fix86_columns?.saldo_final_operacional??previous?.Consolidado?.bank_balance);if(opening==null&&number(z.economic_net??z.net)!=null)opening=closing-number(z.economic_net??z.net);}
    const amounts=source?historicalConsolidatedCash(row,transfers.get(row.date)):null;
    entries=amounts?.entries??null;exits=amounts?.exits??null;
   }
   const observedUnreconciled=row.movements_complete===false &&
    row.cash_position_guard?.version==='observed-position-not-reconciled-ledger-v1';
   const projection=projectedCash(row,'Consolidado');
   const residual=projection?.positionDelta??(observedUnreconciled?((number(row.cash_position_guard.position_delta)??0)+(number(row.pending_position_coverage)??0)):0);
   if(projection){
    ({opening,closing,entries,exits}=projection);
    documented=closing!==null;
    basis='Saldo projetado';
    if(Math.abs(residual)>.005)basis+=' · diferença de posição: '+cell(residual);
   }else if(observedUnreconciled){
    const known=identifiedCash(row,'Consolidado');
    entries=known?.entries??null;exits=known?.exits??null;
    basis='Posição bancária informada · movimentação não conciliada';
    if(known){
     if(number(row.estimated_outflow_carried)>0)basis+=' · inclui saídas estimadas';
     if(Math.abs(residual)>.005)basis+=' · diferença de posição: '+cell(residual);
    }
   }else{
    if(entries==null)entries=tot.valid?tot.entries:null;
    if(exits==null)exits=tot.valid?tot.exits:null;
   }
   if(!documented){opening=null;closing=null;}
   if([opening,entries,exits,closing].every(x=>x!==null)&&Math.abs(opening+entries-exits+residual-closing)>0.021)invalidArithmetic=true;
   const values=[opening,entries,exits,closing,number(c.liq_d0_1_recurso),documented?number(c.saldo_apos_d0_1):null,number(c.rsus_vested),documented?number(c.saldo_apos_rsu):null,number(c.fgts),documented?number(c.saldo_apos_fgts):null];
   text.push(row.date+'\t'+values.map(cell).join('\t')+'\t'+basis);
  });
  if(invalidArithmetic)return {ok:false,message:'As entradas e saídas não fecham com os saldos do período. Recarregue o Fluxo antes de copiar.'};
  return {ok:true,text:text.join('\n'),rows:rows.length,from,to};
 }
 return Object.freeze({periodState,consolidatedTsv,isNonCashAwardEvent,historicalConsolidatedCash,identifiedCash,projectedCash});
});
