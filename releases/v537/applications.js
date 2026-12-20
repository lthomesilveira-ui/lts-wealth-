/* A reported principal has an asset value. Only bank-confirmed liquidity
   belongs in the operational forecast. No amounts are inferred from cash. */
(function (root) {
  'use strict';
  const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  function cents(x) {
    if (x == null || x === '' || typeof x === 'boolean') return null;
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
        c.source_date<c.application_date || !validDay(date) || date<c.application_date) return null;
    const total=liquid==null?null:liquid+principal;
    if (total!=null && !Number.isSafeInteger(total)) return null;
    return {principal,liquid,total,applied:day(c.application_date),source:day(c.source_date),
      note:c.bank_status==='PENDING'?'Aplicação informada. Efetivação e prazo de resgate a confirmar.':'Aplicação efetivada. Saldo líquido e prazo de resgate a confirmar.'};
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
    const info=el('small','CDB DI Bradesco · '+fmt(a.principal)+' · a confirmar');
    info.style.cssText='display:block;font-weight:500;color:#82530e;line-height:1.5;margin-top:3px';
    s.append(info);card.append(s);
    card.append(el('p','Cofrinho Itaú · '+fmt(a.liquid)),el('p','CDB DI Bradesco · '+fmt(a.principal)+' em '+a.applied+'. '+a.note),
      el('p','Posição bancária de '+a.source+'. A baixa automática já integra o saldo em conta. O CDB DI fica fora do caixa disponível.'));
    slot.querySelector('.v337-bank-list')?.after(card);
  }
  function currentCard(card,cash) {
    const a=composition(cash,cash?.d0,cash?.as_of);
    if(!card||!a||a.total==null)return false;
    const fmt=n=>money.format(n/100);
    card.dataset.investmentSummary='';
    card.querySelector('span').textContent='Aplicações D0/D1';
    const total=card.querySelector('strong');
    total.textContent=fmt(a.total);
    total.style.fontSize='clamp(17px, 4.8vw, 22px)';
    const lines=card.querySelector('small');
    lines.style.cssText='display:grid;gap:3px;color:#456078;line-height:1.35;white-space:normal';
    const line=(text,color)=>{
      const row=card.ownerDocument.createElement('div');
      row.textContent=text;
      if(color)row.style.color=color;
      return row;
    };
    const cdb=line('CDB DI Bradesco · '+fmt(a.principal),'#173953');
    cdb.style.fontWeight='650';
    lines.replaceChildren(cdb,line('Cofrinho Itaú · '+fmt(a.liquid)),
      line(cash.reported_cdb.bank_status==='PENDING'?'CDB a confirmar pelo banco':'Liquidez do CDB a confirmar','#845213'));
    return true;
  }
  root.LTSApplications={composition,dashboard,currentCard};
})(typeof window==='undefined'?globalThis:window);

