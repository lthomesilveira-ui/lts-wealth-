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
  // Old cached cash responses only. An authoritative empty book supersedes
  // every previous holding, including the single-position compatibility field.
  function legacyBook(cash) {
    const c=cash?.reported_cdb;
    if(!c||c.liquidity_confirmed!==false||!['PENDING','POSTED'].includes(c.bank_status)||!validDay(c.application_date))return null;
    return {positions:[{...c,key:'legacy',term:'D0/D1',basis:'principal',short_brl:c.amount_brl,immediate_brl:0}],
      total_brl:c.amount_brl,short_brl:c.amount_brl,immediate_brl:0,review_count:0};
  }
  function composition(cash, confirmed, date) {
    const book=cash?.investment_book??legacyBook(cash), liquid=cents(confirmed);
    if(!book||!Array.isArray(book.positions)||!validDay(date)||!validDay(cash.as_of)||date<cash.as_of)return null;
    const keys=new Set(),positions=[];
    let gross=0,principal=0,immediate=0;
    for(const x of book.positions){
      const amount=cents(x?.amount_brl),short=cents(x?.short_brl),now=cents(x?.immediate_brl),available=cents(x?.available_brl);
      if(!x||typeof x.key!=='string'||!x.key||keys.has(x.key)||typeof x.name!=='string'||!x.name.trim()||
         !['POSTED','PENDING','ACTIVE'].includes(x.bank_status)||!['principal','net','gross'].includes(x.basis)||
         !validDay(x.source_date)||x.source_date>cash.as_of||
         (x.application_date!=null&&(!validDay(x.application_date)||x.application_date>x.source_date))||
         !(amount>0)||short==null||now==null||now<0||short<now||amount<short||
         (short>0&&!['D0','D1','D0/D1'].includes(x.term))||
         (now>0&&(x.term!=='D0'||x.basis!=='net'||x.bank_status!=='ACTIVE'||available==null||available<now))||
         (available!=null&&(available<0||short>available))||
         (x.bank_status!=='ACTIVE'&&(x.basis!=='principal'||!x.application_date))||
         (x.basis==='principal'&&(x.bank_status==='ACTIVE'||available!=null)))return null;
      keys.add(x.key);
      const applied=x.application_date?day(x.application_date):null;
      const pending=x.bank_status==='PENDING',source=day(x.source_date);
      const label=pending?'Em processamento':x.basis==='principal'?'Aporte':x.basis==='gross'?'Saldo bruto':'Saldo líquido';
      const term=({D0:'D0',D1:'D1','D0/D1':'D0/D1 informado',locked:'Com restrição',other:'Acima de D1'})[x.term]||'Prazo não informado';
      const note=[applied?'Aplicação de '+applied:null,pending?'Efetivação a confirmar':x.bank_status==='POSTED'?'Efetivada':null,
        term,x.basis!=='net'?'Saldo líquido não informado pelo banco':available==null?'Resgate não informado pelo banco':null,
        validDay(x.due_date)?'Vencimento em '+day(x.due_date):null].filter(Boolean).join(' · ');
      // Only a dated net position is evidence of a net balance. The
      // withdrawable part may be smaller and is never a substitute for it.
      const net=x.basis==='net'?amount:null;
      positions.push({name:x.name.trim(),amount,short,now,net,available,applied,source,label,note,term,pending,basis:x.basis});
      gross+=amount;principal+=short;immediate+=now;
    }
    if(!Number.isSafeInteger(gross)||gross!==cents(book.total_brl)||principal!==cents(book.short_brl)||
       immediate!==cents(book.immediate_brl)||!Number.isSafeInteger(book.review_count)||book.review_count<0)return null;
    const total=liquid==null?null:liquid+principal;
    if(total!==null&&!Number.isSafeInteger(total))return null;
    return {positions,short:positions.filter(x=>x.short>0),other:positions.filter(x=>x.amount>x.short),
      principal,otherTotal:gross-principal,immediate,liquid,total,review:book.review_count};
  }
  function positionTotals(cash) {
    const [bank,d0,broker,base]=[cash?.cash,cash?.d0,cash?.brokerage_available,cash?.available_total].map(cents);
    if([bank,d0,broker,base].includes(null)||bank+d0+broker!==base)return null;
    const a=composition(cash,cash.d0,cash.as_of);
    if(!a||!a.principal||a.total===null)return null;
    const combined=bank+a.total+broker,immediate=base+a.immediate;
    if(cash.available_d0_d1_total!=null&&cents(cash.available_d0_d1_total)!==combined)return null;
    if(!Number.isSafeInteger(combined)||!Number.isSafeInteger(immediate))return null;
    return {combined,immediate};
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
        '.position-line .basis{display:block;color:#6a5845;font-size:11px;line-height:1.35}',
        '.position-dialog dt,.position-dialog dd{overflow-wrap:anywhere;min-width:0;max-width:100%}',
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
      apps.querySelector('span').textContent='Aplicações D0/D1';
      const lines=apps.querySelector('small');lines.replaceChildren();
      const savings=c.savings_valuation;
      const facts=[['Cofrinho Itaú',fmt(c.d0)]];
      if(savings&&validDay(savings.source_date)&&savings.source_date<=c.as_of&&
         cents(savings.available_brl)===a?.liquid&&cents(savings.net_brl)!=null&&cents(savings.net_brl)>=a.liquid){
        if(cents(savings.net_brl)>a.liquid)facts.push(['Saldo líquido total',fmt(savings.net_brl)]);
        facts.push(['Open Finance',date(savings.source_date)]);
      }else facts.push(['Posição do Cofrinho',date(c.position_dates?.d0)]);
      if(a?.short.length&&a.total!==null){
        apps.dataset.investmentSummary='';
        apps.querySelector('strong').textContent=fmt(a.total/100);
        const line=(name,value,basis)=>{
          const row=node('div',null,'position-line'),label=node('div',name);
          if(basis)label.append(node('span',basis,'basis'));
          row.append(label,node('b',fmt(value/100)));lines.append(row);
        };
        for(const x of a.short.slice(0,3))line(x.name,x.short,x.pending?x.label:null);
        if(a.short.length>3)line('Demais aplicações',a.short.slice(3).reduce((n,x)=>n+x.short,0));
        line('Cofrinho Itaú',a.liquid);
        for(const x of a.short){
          facts.push([x.name,fmt(x.short/100)]);
          if(x.basis==='principal'){
            facts.push(['Aplicação',x.applied],['Situação',x.pending?'Efetivação a confirmar':'Efetivada'],
              ['Extrato da conta',x.source]);
          }else{
            if(x.basis==='gross')facts.push(['Saldo bruto',fmt(x.amount/100)]);
            facts.push(['Open Finance',x.source]);
          }
          facts.push(['Saldo líquido',x.net===null?'Não informado pelo banco':fmt(x.net/100)]);
          if(x.available!==null&&x.available!==x.net)facts.push(['Resgate informado',fmt(x.available/100)]);
          facts.push(['Prazo de resgate',x.term]);
        }
      }
      if(c.investment_book&&!a)apps.querySelector('strong').textContent='—';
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
      const rows=[['Contas correntes',fmt(c.cash)],['Cofrinho Itaú',fmt(c.d0)]];
      if(values){
        total.querySelector('span').textContent='Total disponível';
        total.querySelector('strong').textContent=fmt(values.combined/100);
        for(const x of a.short){
          rows.push([x.name,fmt(x.short/100)]);
          if(x.net===null)rows.push(['Saldo líquido','Não informado pelo banco']);
          else if(x.net!==x.short)rows.push(['Saldo líquido total',fmt(x.net/100)]);
        }
      }
      const invalid=(c.investment_book&&!a)||(a?.principal&&!values);
      if(invalid){
        total.querySelector('strong').textContent='—';
        lines.textContent='Confira as aplicações em Patrimônio.';
      }
      rows.push(['Morgan Stanley',fmt(c.brokerage_available)],
        [total.querySelector('span').textContent,invalid?'—':fmt(values?values.combined/100:c.available_total)]);
      bind(total,total.querySelector('span').textContent,rows);
    }
  }

  // The server carries a dated savings leg and a separate investment leg.
  // Legacy projections only have savings. Replace a prior leg, never add it twice.
  const balances=['liq_d0_1','saldo_apos_d0_1','posicao_antes_rsus','saldo_apos_rsu',
    'disponivel_total','posicao_curto_prazo','saldo_apos_fgts','saldo_apos_fgts_documental','posicao_economica_total'];
  function projectDays(rows,w) {
    const slot=w.__LTS_V178_STATE?.cash;
    if(!Array.isArray(rows)||!slot||!w.__LTS_V178_REVIEW?.cashComplete?.(slot))return rows;
    const cash=slot.data,a=composition(cash,cash?.d0,cash?.as_of);
    if(!a||a.total===null)return rows;
    return rows.map(d=>{
      const c=d?.fix86_columns;
      if(!c||d.historical||!validDay(d.date)||d.date<cash.as_of||c.cdb_projection_cents!=null)return d;
      const savings=c.d0_composition,amount=cents(c.liq_d0_1_recurso);
      const previous=c.investment_projection_cents??0;
      if(!Number.isSafeInteger(previous)||previous<0||amount===null||savings?.complete===false||
          (savings?.has_anchor&&savings.available_brl==null))return d;
      const base=amount-previous;
      const reference=savings?.available_brl??c.savings_projection_brl;
      if((reference!=null?cents(reference):a.liquid)!==base)return d;
      const short=base+a.principal;
      const close=cents(w.parent?.LTSV268ReadTools?.projectedCash?.(d,'Consolidado')?.closing??
        c.saldo_final_operacional??c.saldo_final);
      const old=cents(c.saldo_apos_d0_1);
      const change=close===null||old===null?a.principal-previous:close+short-old;
      if(c.investment_projection_cents===a.principal&&change===0)return d;
      if(!Number.isSafeInteger(short))return d;
      const out={...c,investment_projection_cents:a.principal,liq_d0_1_recurso:short/100};
      for(const field of balances){
        const n=cents(c[field]);
        if(n===null)continue;
        const total=n+change;
        if(!Number.isSafeInteger(total))return d;
        out[field]=total/100;
      }
      return {...d,fix86_columns:out};
    });
  }
  root.LTSApplications={composition,positionTotals,renderPositions,projectDays};
})(typeof window==='undefined'?globalThis:window);
