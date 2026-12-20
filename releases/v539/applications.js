/* A reported principal has an asset value. Only bank-confirmed liquidity
   belongs in immediately available cash. No amounts are inferred from cash. */
(function (root) {
  'use strict';
  const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  function cents(x) {
    if ((typeof x!=='number' && typeof x!=='string') || String(x).trim()==='') return null;
    const n = Math.round(Number(x)*100);
    return Number.isSafeInteger(n) ? n : null;
  }
  function validDay(x) {
    return typeof x==='string' && /^\d{4}-\d\d-\d\d$/.test(x) &&
      Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10)===x;
  }
  function day(x) { return x.split('-').reverse().join('/'); }
  function composition(cash, confirmed, date) {
    const c=cash?.reported_cdb, principal=cents(c?.amount_brl), liquid=cents(confirmed);
    if (!c || c.name!=='CDB DI Bradesco' || c.liquidity_confirmed!==false ||
        !['PENDING','POSTED'].includes(c.bank_status) || !(principal>0) ||
        !validDay(c.application_date) || !validDay(c.source_date) ||
        c.source_date<c.application_date || !validDay(date) || date<c.source_date) return null;
    const total=liquid==null?null:liquid+principal;
    if (total!=null && !Number.isSafeInteger(total)) return null;
    return {principal,liquid,total,applied:day(c.application_date),source:day(c.source_date),
      note:c.bank_status==='PENDING'?'Aplicação informada. Efetivação e prazo de resgate a confirmar.':'Aplicação efetivada. Saldo líquido e prazo de resgate a confirmar.'};
  }
  // Current positions only. A forecast choice must never change either figure.
  function positionTotals(cash) {
    const [bank,d0,broker,immediate]=[cash?.cash,cash?.d0,cash?.brokerage_available,cash?.available_total].map(cents);
    if ([bank,d0,broker,immediate].includes(null) || bank+d0+broker!==immediate) return null;
    const a=composition(cash,cash.d0,cash.as_of);
    if (!a || a.total===null) return null;
    const combined=bank+a.total+broker;
    if (!Number.isSafeInteger(combined) || combined-immediate!==a.principal) return null;
    return {combined,immediate};
  }
  function dashboard(doc,slot,cash) {
    const a=composition(cash,cash?.d0,cash?.as_of);
    if (!slot || !a || slot.querySelector('[data-applications]')) return;
    const el=(tag,txt)=>{const n=doc.createElement(tag);if(txt)n.textContent=txt;return n;};
    const card=el('details'),s=el('summary');
    card.dataset.applications='';card.className='v337-source';
    const fmt=n=>n==null?'A confirmar':money.format(n/100);
    s.style.cssText='cursor:pointer;padding:9px 0;line-height:1.4;list-style-position:inside';
    s.append(el('b','Aplicações D0/D1 · '+fmt(a.total)));
    const info=el('small','CDB DI Bradesco · '+fmt(a.principal));
    info.style.cssText='display:block;font-weight:500;color:#47617b;line-height:1.5;margin-top:3px';
    s.append(info);card.append(s);
    card.append(el('p','Cofrinho Itaú · '+fmt(a.liquid)),el('p','CDB DI Bradesco · '+fmt(a.principal)+' em '+a.applied+'. '+a.note),
      el('p','Posição bancária de '+a.source+'. A baixa automática já integra o saldo em conta. O CDB DI fica fora do caixa disponível.'));
    slot.querySelector('.v337-bank-list')?.after(card);
  }
  const bound=new WeakSet();
  function renderPositions(doc,root,c,f) {
    const section=root.querySelector('.v168-kpi-section.current');
    if(!section)return;
    const cards=Array.from(section.querySelectorAll('.v168-kpi'));
    const find=title=>cards.find(n=>n.querySelector('span')?.textContent.trim()===title);
    const fmt=value=>cents(value)===null?'—':money.format(cents(value)/100);
    const date=d=>validDay(d)?day(d):'—';
    const node=(tag,text,cl)=>{const n=doc.createElement(tag);n.textContent=text||'';if(cl)n.className=cl;return n;};
    function bind(card,label,rows){
      if(!card)return;
      const b=node('button',null,'position-open');
      b.type='button'; b.setAttribute('aria-label','Detalhar '+label);b.setAttribute('aria-haspopup','dialog');
      b.dataset.positionTitle=label;
      b.dataset.positionFacts=JSON.stringify(rows);
      card.append(b);
    }
    if(!bound.has(doc)){
      bound.add(doc);
      const style=node('style',[
        '.v168-dashboard,.v168-dashboard>.v168-kpi-section.current{grid-template-columns:minmax(0,1fr);min-width:0}',
        '.v168-dashboard #ltsClassificationNotice{white-space:normal!important;overflow-wrap:anywhere;min-width:0;max-width:100%}',
        '.v168-dashboard .current .v168-kpi{position:relative;min-width:0;overflow-wrap:anywhere}',
        '.v168-dashboard .current .v168-kpi>span{padding-right:16px;display:block}',
        '.v168-dashboard .current .v168-kpi>small:empty{display:none}',
        '.v168-dashboard .current .v168-kpi .position-open{position:absolute;inset:0;display:block;width:100%;height:100%;border:0;background:none;border-radius:inherit;cursor:pointer;margin:0;padding:0;box-shadow:none;color:inherit}',
        '.v168-dashboard .current .position-open:after{content:"›";position:absolute;top:12px;right:14px;font:500 21px/1 system-ui;opacity:.7}',
        '.v168-dashboard .current .position-open:focus-visible{outline:3px solid #489af2;outline-offset:-3px}',
        '.v168-dashboard .current .position-line{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 6px;min-width:0;color:#47617b;font-size:12px;line-height:1.45;margin-top:4px;font-weight:500}',
        '.position-line b{white-space:nowrap;color:#173654;font-weight:600;font-variant-numeric:tabular-nums}',
        '.v168-dashboard .current .position-line.immediate{color:#d6e5f4}.position-line.immediate b{color:#fff}',
        '.position-line i{display:inline-block;position:relative;width:11px;height:11px;border:1.4px solid #98622a;border-radius:50%;margin-left:5px;vertical-align:baseline}',
        '.position-line i:before{content:"";position:absolute;left:4px;top:1px;width:3px;height:4px;border-left:1px solid #98622a;border-bottom:1px solid #98622a}',
        '.position-dialog{box-sizing:border-box;width:min(420px,calc(100vw - 28px));max-height:85dvh;overflow:auto;padding:19px;border:0;border-radius:17px;color:#173654;background:white;font:14px/1.45 system-ui}',
        '.position-dialog::backdrop{background:#0c243d77}.position-dialog>div{display:flex;align-items:center;justify-content:space-between;gap:10px}',
        '.position-dialog h2{margin:0;font-size:17px}.position-dialog button{font:600 14px system-ui;min-height:44px;padding:0 11px;color:#184878;background:#eef4fa;border-radius:10px;border:0;cursor:pointer}',
        '.position-dialog dl{margin:8px 0 0}.position-dialog dl div{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:4px 12px;padding:11px 0;border-top:1px solid #e2e9f0}',
        '.position-dialog dd{margin:0 0 0 auto;text-align:right;font-weight:600}.position-dialog dt{color:#516b83}',
        '.v168-dashboard .current .v225-balance-freshness{margin:0;min-width:0}',
        '@media(max-width:520px){.v168-dashboard>.v168-kpi-section.current>.v168-kpis{grid-template-columns:minmax(0,1fr);min-width:0;gap:9px}.v168-dashboard .current .v168-kpi{padding:13px 16px;min-height:0}}',
        '@media(min-width:1251px) and (max-width:1390px){.v168-dashboard .current .v168-kpi>strong{font-size:19px!important}}'
      ].join('\n'));
      doc.head.append(style);
      doc.addEventListener('click',e=>{
        const b=e.target.closest?.('.current .position-open');
        if(!b)return;
        doc.querySelector('dialog.position-dialog')?.remove();
        const d=node('dialog',null,'position-dialog'),hdr=node('div'),close=node('button','Fechar'),dl=node('dl');
        d.setAttribute('aria-label',b.dataset.positionTitle);close.type='button';
        hdr.append(node('h2',b.dataset.positionTitle),close);
        for(const [k,v] of JSON.parse(b.dataset.positionFacts)){
          const row=node('div');row.append(node('dt',k),node('dd',v));dl.append(row);
        }
        close.onclick=()=>d.close();d.onclose=()=>{d.remove();if(b.isConnected)b.focus({preventScroll:true});};
        d.append(hdr,dl);doc.body.append(d);d.showModal();
      });
    }
    const fg=find('FGTS');
    const evidence=f?.version==='fgts-position-evidence-v386';
    const dated=evidence&&f.status==='dated_documentary_position'&&validDay(f.balance_as_of)&&cents(f.balance_brl)!==null;
    const fallback=!evidence&&validDay(c?.position_dates?.fgts)&&c.position_dates.fgts<=c.as_of&&cents(c.fgts)!==null;
    if(fg){
      const when=dated?f.balance_as_of:fallback?c.position_dates.fgts:null;
      const value=dated?f.balance_brl:fallback?c.fgts:null;
      fg.querySelector('strong').textContent=fmt(value);
      fg.querySelector('small').textContent=when?date(when):'';
      bind(fg,'FGTS',[['Saldo restrito',when?fmt(value):'Sem posição confirmada'],['Último extrato',date(when)],['Disponibilidade','Restrita']]);
    }
    if(!c)return;
    const bank=find('Contas correntes hoje'),a=composition(c,c.d0,c.as_of),apps=find('Aplicações D0');
    if(bank&&bank.querySelector('small').textContent==='Saldo informado pelos bancos')bank.querySelector('small').textContent='';
    if(apps){
      const lines=apps.querySelector('small');lines.replaceChildren();
      const facts=[['Cofrinho Itaú',fmt(c.d0)],['Posição do Cofrinho',date(c.position_dates?.d0)]];
      if(a&&a.total!==null){
        apps.dataset.investmentSummary='';
        apps.querySelector('span').textContent='Aplicações D0/D1';
        apps.querySelector('strong').textContent=fmt(a.total/100);
        for(const [name,value,estimate] of [['CDB DI Bradesco',a.principal,true],['Cofrinho Itaú',a.liquid,false]]){
          const row=node('div',null,'position-line'),label=node('div',name);
          if(estimate){
            const clock=node('i');clock.setAttribute('role','img');clock.setAttribute('aria-label','Liquidez a confirmar');clock.title='Liquidez a confirmar';label.append(clock);
          }
          row.append(label,node('b',fmt(value/100)));lines.append(row);
        }
        facts.unshift(['CDB DI Bradesco',fmt(a.principal/100)],['Aplicação',a.applied],['Posição do Bradesco',a.source],
          ['Situação',c.reported_cdb.bank_status==='PENDING'?'Efetivação a confirmar':'Efetivada'],['Prazo de resgate','A confirmar pelo banco']);
      }
      bind(apps,'Aplicações',facts);
    }
    const broker=find('RSUs já disponíveis');
    if(broker){
      broker.querySelector('span').textContent='Morgan Stanley';
      broker.querySelector('small').textContent='';
      bind(broker,'Morgan Stanley',[['Disponível na corretora',fmt(c.brokerage_available)],['Posição',date(c.position_dates?.brokerage)]]);
    }
    const total=find('Total disponível hoje');
    if(total){
      const lines=total.querySelector('small'),values=positionTotals(c);
      lines.replaceChildren();
      const rows=[['Contas correntes',fmt(c.cash)],['Cofrinho Itaú',fmt(c.d0)],['Morgan Stanley',fmt(c.brokerage_available)],['Total disponível hoje',fmt(c.available_total)]];
      if(values){
        total.querySelector('span').textContent='Total com aplicações';
        total.querySelector('strong').textContent=fmt(values.combined/100);
        const row=node('div',null,'position-line immediate');
        row.append(node('div','Disponível hoje'),node('b',fmt(values.immediate/100)));
        lines.append(row);
        rows.push(['CDB DI Bradesco',fmt(a.principal/100)],['Total com aplicações',fmt(values.combined/100)],
          ['Aplicação',a.applied],['Posição do Bradesco',a.source],['Liquidez do CDB','A confirmar pelo banco']);
      }
      bind(total,total.querySelector('span').textContent,rows);
    }
  }
  root.LTSApplications={composition,positionTotals,dashboard,renderPositions};
})(typeof window==='undefined'?globalThis:window);


/* Optional principal-only projection. Raw positions and ledger rows are never written. */
(function (api) {
 'use strict';
 const choices=new WeakMap();
 const fields=['liq_d0_1_recurso','saldo_apos_d0_1','saldo_apos_rsu','saldo_apos_fgts','saldo_apos_fgts_documental'];
 function cents(x) {
  if ((typeof x!=='string'&&typeof x!=='number')||String(x).trim()==='')return null;
  const n=Math.round(Number(x)*100);
  return Number.isSafeInteger(n)?n:null;
 }
 function scenario(w){
  const state=w.__LTS_V178_STATE, slot=state?.cash;
  if(!slot||!w.__LTS_V178_REVIEW?.cashComplete?.(slot))return null;
  const cash=slot.data,c=cash.reported_cdb;
  if(!c||c.source_date>cash.as_of)return null;
  const a=api.composition(cash,cash.d0,cash.as_of);
  if(!a||a.total===null)return null;
  const key=[slot.sessionGeneration,slot.authEpoch,cash.as_of,c.application_date,a.principal].join('|');
  return {key,asOf:cash.as_of,principal:a.principal,enabled:choices.get(state)!==key};
 }
 function projectDays(rows,choice){
  if(!choice?.enabled||!Number.isSafeInteger(choice.principal)||choice.principal<=0||!Array.isArray(rows))return rows;
  return rows.map(d=>{
   const c=d?.fix86_columns;
   if(!c||d.historical||!d.date||d.date<choice.asOf||c.cdb_projection_cents!=null)return d;
   // If the official D0 amount already has another component, never add it blindly.
   const savings=c.d0_composition,amount=cents(c.liq_d0_1_recurso);
   if(amount===null||savings?.complete===false||
      (savings?.available_brl!=null&&cents(savings.available_brl)!==amount))return d;
   const out={...c,cdb_projection_cents:choice.principal};
   for(const field of fields){
    const n=cents(c[field]);
    if(n===null)continue;
    const total=n+choice.principal;
    if(!Number.isSafeInteger(total))return d;
    out[field]=total/100;
   }
   return {...d,fix86_columns:out};
  });
 }
 function toggle(doc,choice){
  const label=doc.createElement('label'), input=doc.createElement('input');
  label.style.cssText='display:inline-flex;align-items:center;gap:8px;cursor:pointer;min-height:44px;max-width:100%;font:600 13px/1.35 system-ui;color:#234366';
  input.type='checkbox';input.dataset.cdbProjection='';
  input.setAttribute('aria-label','Incluir CDB DI Bradesco na projeção estimada');
  input.style.cssText='appearance:auto;accent-color:#1c558f;min-height:0;width:18px;height:18px;flex:none;margin:0;padding:0';
  if(choice.enabled)input.setAttribute('checked','');
  label.append(input,'Incluir CDB · estimativa');
  return label;
 }
 function dashboardToggle(root,choice){
  const period=root.querySelector('.v168-chart #v242ChartYear')?.closest('label');
  if(!period||!choice||root.querySelector('[data-cdb-projection]'))return;
  const row=root.ownerDocument.createElement('div');
  row.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:4px 10px;flex-wrap:wrap;margin:0 0 10px';
  period.before(row);period.style.margin='0';row.append(toggle(root.ownerDocument,choice),period);
 }
 function setEnabled(w,enabled){
  const choice=scenario(w);
  if(!choice)return false;
  if(enabled)choices.delete(w.__LTS_V178_STATE);
  else choices.set(w.__LTS_V178_STATE,choice.key);
  return true;
 }
 Object.assign(api,{scenario,projectDays,toggle,dashboardToggle,setEnabled});
})((typeof window==='undefined'?globalThis:window).LTSApplications);
