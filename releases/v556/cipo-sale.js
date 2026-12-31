/* Loaded on demand inside the existing property dialog. No storage or financial writes. */
(function(){
  'use strict';
  const node=(tag,text,cls)=>{
    const n=document.createElement(tag);
    if(text!=null)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  };
  const button=(label,fn,cls)=>{
    const b=node('button',label,cls);b.type='button';b.onclick=fn;return b;
  };
  const prose=(root,text,cls)=>root.append(node('p',text,cls));
  const section=(root,title,cls)=>{
    const d=node('details',null,cls);d.append(node('summary',title));root.append(d);return d;
  };
  const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  const money=n=>Number.isSafeInteger(n)?currency.format(n/100):'A confirmar';
  const period=d=>d?d.split('-').reverse().join('/'):'data pendente';
  const percent=(a,t)=>(100*a/t).toLocaleString('pt-BR',{maximumFractionDigits:2})+'%';
  function span(a){return !a?'A confirmar':a[0]===a[1]?money(a[0]):money(a[0])+' a '+money(a[1]);}
  const groupName={compra:'Compra e corretagem',obra:'Obra e melhorias',consorcio:'Consórcio',custas:'ITBI, registro e tarifas',
    credito:'Crédito para despesas',financing:'Prestações do Bradesco',loans:'Créditos pessoais · hipótese'};
  function fact(root,name,value){
    const f=node('div',null,'sale-fact');
    f.append(node('span',name),node('b',typeof value==='string'?value:money(value)));root.append(f);
  }
  function list(root,title,rows,showSavings=false){
    if(!rows.length)return;
    const d=section(root,title+' ('+rows.length+')');
    let pos=0;
    const more=button('Mostrar mais',add,'sale-more');
    function add(){
      more.remove();
      for(const r of rows.slice(pos,pos+25)){
        const line=node('div',null,'sale-line');
        fact(line,r.label,r.cents);
        let on=r.date?period(r.date):'Sem dia confirmado';
        if(r.from&&r.to)on+=' · janela de '+period(r.from)+' a '+period(r.to);
        line.append(node('small',on+' · '+r.source));
        if(r.parts)line.append(node('small',Object.entries(r.parts).map(([k,v])=>k+' '+money(v)).join(' · ')));
        if(showSavings&&r.bounds)line.append(node('small','Poupança · '+span(r.bounds)));
        d.append(line);pos++;
      }
      if(pos<rows.length)d.append(more);
    }
    d.ontoggle=()=>{if(d.open&&!pos)add();};
  }
  function field(form,key,label,initial,type='text'){
    const box=node('label',label),input=node('input');
    input.name=key;input.type=type;input.autocomplete='off';
    if(type==='text')input.inputMode='decimal';
    input.value=initial??'';box.append(input);form.append(box);return input;
  }
  function readMoney(el,optional=false){
    const txt=el.value.trim().replace(/^R\$\s*/,'').replace(/\s/g,'');
    if(!txt&&optional)return null;
    if(!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$|^\d+\.\d{1,2}$/.test(txt))throw el;
    const normalized=txt.includes(',')||/\.\d{3}$/.test(txt)?txt.replaceAll('.','').replace(',','.'):txt;
    const n=Math.round(Number(normalized)*100);
    if(!Number.isSafeInteger(n)||n>90000000000)throw el;
    return n;
  }
  function check(root,label,on){
    const box=node('label',null,'sale-check'),c=node('input');
    c.type='checkbox';c.checked=on;box.append(c,node('span',label));root.append(box);return c;
  }
  // The local BCB extract covers the last closed month. Request only newer public
  // observations when a subsequent anniversary has actually elapsed.
  async function extend(data) {
    if(!data.rateThrough || !data.rates)return;
    const start=new Date(data.rateThrough);start.setUTCDate(start.getUTCDate()+1);
    const end=new Date(data.asOf);end.setUTCDate(Math.min(end.getUTCDate(),28));end.setUTCMonth(end.getUTCMonth()-1);
    if(start>end)return;
    const controller=new AbortController(),id=setTimeout(()=>controller.abort(),6000);
    try{
      const url=new URL('https://api.bcb.gov.br/dados/serie/bcdata.sgs.195/dados');
      for(const [key,day] of [['dataInicial',start],['dataFinal',end]])url.searchParams.set(key,period(day.toISOString().slice(0,10)));
      url.searchParams.set('formato','json');
      const res=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if(!res.ok)return;
      for(const item of await res.json()){
        const day=item.data.split('/').reverse().join('-'),rate=Number(item.valor);
        if(day>data.rateThrough&&day<=data.asOf&&item.valor!=null&&item.valor!==''&&Number.isFinite(rate)&&rate>=0&&rate<100)data.rates[day]=rate;
      }
    }catch{/* The model withholds the savings comparison if any required rate is missing. */}
    finally{clearTimeout(id);}
  }
  function reconciliation(root,d) {
    if(d.bridge){
      const b=d.bridge,doc=section(root,'Como o histórico se concilia');
      fact(doc,'Subtotal de partida',b.subtotal);
      for(const r of b.items){fact(doc,r.label,r.cents);prose(doc,r.source);}
      fact(doc,'Diferença de escopo e datas',b.historical-b.subtotal);
      fact(doc,'Compra, financiamento e obra no histórico',b.historical);
      prose(doc,b.note);
    }
    for(const f of d.findings||[]){
      const x=section(root,f.title);
      for(const note of f.notes)prose(x,note);
      if(f.rows)list(x,'Ver lançamentos',f.rows);
    }
  }
  function showPayments(root,b,d,scenario){
    for(const [key,n] of Object.entries(b.groups))fact(root,groupName[key]||key,n);
    fact(root,'Caixa próprio líquido estimado',b.total);
    if(d.creditNote)prose(root,d.creditNote,'sale-note');
    if(b.pending)prose(root,'Só na planilha, fora do caixa · '+money(b.pending)+'.');
    const origin=section(root,'Pagamentos, datas e fontes');
    prose(origin,'Valores líquidos pelos documentos e registros até '+period(d.cut)+'. Os cartões entram pela parcela da obra em cada fatura.');
    for(const [key,n] of Object.entries(b.groups)){
      const rows=b.flows.filter(r=>r.group===key);
      const g=section(origin,(groupName[key]||key)+' · '+money(n));
      if(key==='obra'){
        const codes=[...new Set(rows.map(r=>r.component))];
        for(const code of codes){
          const items=rows.filter(r=>r.component===code);
          list(g,items[0].label+' · '+(items[0].origin||'')+' · '+money(items.reduce((s,r)=>s+r.cents,0)),items,true);
        }
      }else list(g,'Ver datas',rows,true);
    }
    list(origin,'Fora do cenário',b.excluded);
    if(d.loanRows?.length&&!scenario.linkLoans){
      const partial=section(root,'E se os empréstimos pessoais financiaram a entrada?');
      const other=window.LtsCipoSaleModel.basis(d.rows,d.asOf,d.rates,{...scenario,linkLoans:true});
      fact(partial,'Efeito parcial no caixa',other.total-b.total);
      fact(partial,'Aportes rastreados nessa hipótese',other.total);
      prose(partial,'A hipótese retira o crédito da entrada e soma só as prestações identificadas. Faltam o vínculo e a liquidação dos contratos. Não é uma estimativa de economia.');
      list(partial,'Valores da hipótese',d.loanRows);
    }
    reconciliation(root,d);
  }
  function comparison(root,b,d){
    fact(root,'Saldo equivalente na poupança',span(b.savings));
    fact(root,'Caixa com data registrada',money(b.attributed)+' · '+percent(b.attributed,b.total));
    fact(root,'Dia de caixa comprovado',money(b.exact)+' · '+percent(b.exact,b.total));
    fact(root,'Dia a confirmar',money(b.total-b.exact)+' · '+percent(b.total-b.exact,b.total));
    const works=b.flows.filter(r=>r.group==='obra');
    if(works.length&&b.groups.obra>0){
      const exact=works.filter(r=>!r.from&&r.date).reduce((s,r)=>s+r.cents,0);
      fact(root,'Obra com baixa comprovada',money(exact)+' · '+percent(exact,b.groups.obra));
    }
    if(b.rateGap)prose(root,'Faltam taxas do Banco Central para concluir a comparação.','sale-note');
    if(b.noDates)prose(root,'Faltam datas ou intervalos de pagamento.','sale-note');
    if(d.rangeNote)prose(root,d.rangeNote);
    list(root,'Itens sem baixa excluídos',b.excluded.filter(r=>r.optional));
    list(root,'Dias a confirmar e hipóteses',b.missing,true);
    list(root,'Conferir cada saída e seu rendimento',b.flows,true);
    const origin=section(root,'Origem e cálculo');
    prose(origin,'Banco Central · SGS 195. Para cada saída, acumulamos as taxas desde o início de cada período até o último aniversário completo em '+period(d.asOf)+'. Para dias 29 a 31, o período começa no dia 1º seguinte. O arredondamento ocorre na soma final.');
    prose(origin,'Os limites usam o menor e o maior fator disponível em cada janela. Créditos entram com sinal negativo. A faixa mede a incerteza das datas, sem prever variação de dívida ou imposto.');
    const a=node('a','Consultar a série oficial');a.href='https://dadosabertos.bcb.gov.br/dataset/195-depositos-de-poupanca-a-partir-de-04052012---rentabilidade-no-periodo';a.target='_blank';a.rel='noopener noreferrer';origin.append(a);
  }
  window.LtsCipoSale=async function(root,data){
    const m=window.LtsCipoSaleModel;
    await extend(data);
    if(!root.isConnected)return;
    const market=data.market||{},debt=data.debt||{};
    const baseValue=Number.isSafeInteger(market.value)?market.value:null;
    const quote=Number.isSafeInteger(debt.quote)&&debt.quote>=0&&debt.quoteDate===data.asOf;
    const ref=m.date(debt.date)&&debt.date<=data.asOf&&Number.isSafeInteger(debt.value)&&debt.value>=0?debt.value:null;
    const options={feeBps:500,costs:0,sale:baseValue,debt:quote?debt.quote:ref};
    const scenario={consortium:true,includeUnmatched:false,loanRows:data.loanRows};
    let b=m.basis(data.rows,data.asOf,data.rates,scenario),p=m.price(b,options);
    let chosen=null,manual=false,dt=quote?debt.quoteDate:debt.date;
    const status=node('p',null,'sale-note'),grid=node('div',null,'sale-grid'),panel=node('div',null,'sale-panel');
    panel.id='sale-composition';panel.hidden=true;panel.tabIndex=-1;
    status.setAttribute('aria-live','polite');
    root.replaceChildren(status,grid,panel);
    const assumptions=section(root,'Premissas da venda','sale-assumptions');
    prose(assumptions,'Simulação local em reais. Informe a quitação exigida na venda e a data da cotação. Deixe em branco para usar a última referência disponível.');
    const form=node('div',null,'sale-grid sale-form');assumptions.append(form);
    const format=x=>x==null?'':(x/100).toFixed(2).replace('.',',');
    const sale=field(form,'sale','Preço de venda',format(baseValue)), fee=field(form,'fee','Corretagem (%)','5');
    const costs=field(form,'costs','Outros custos','0'),payoff=field(form,'payoff','Quitação total','');
    const payoffDate=field(form,'payoffDate','Data da quitação','', 'date');payoffDate.max=data.asOf;
    const cons=data.rows.some(r=>r.group==='consorcio')?check(assumptions,'Incluir o consórcio pago',true):null;
    const extra=b.pending?check(assumptions,'Incluir '+money(b.pending)+' só da planilha como hipótese',false):null;
    const warn=node('p',null,'sale-alert');warn.setAttribute('role','alert');
    const actions=node('div',null,'sale-actions');
    const apply=button('Aplicar cenário',()=>{
      try{
        const f=readMoney(fee),c=readMoney(costs),sv=readMoney(sale,true),q=readMoney(payoff,true);
        if(f>=10000)throw fee;
        if(q!=null&&(!m.date(payoffDate.value)||payoffDate.value>data.asOf))throw payoffDate;
        if(q==null&&payoffDate.value)throw payoff;
        const sc={...scenario,consortium:cons?.checked??true,includeUnmatched:!!extra?.checked};
        const next=m.basis(data.rows,data.asOf,data.rates,sc);
        const op={sale:sv,feeBps:f,costs:c,debt:q??(quote?debt.quote:ref)};
        const results=m.price(next,op);
        b=next;p=results;Object.assign(scenario,sc);Object.assign(options,op);
        manual=q!=null;dt=manual?payoffDate.value:quote?debt.quoteDate:debt.date;
        warn.textContent='';assumptions.open=false;chosen=null;rentResult.replaceChildren();draw();grid.scrollIntoView({block:'nearest'});
      }catch(e){
        warn.textContent=e===payoffDate?'Informe a data da cotação, até hoje.':e===fee?'Use uma corretagem de 0 a 99,99%.':'Confira os valores do cenário e a data.';
        e?.focus?.();
      }
    });apply.dataset.apply='';
    actions.append(apply,button('Restaurar',()=>{
      sale.value=format(baseValue);fee.value='5';costs.value='0';payoff.value='';payoffDate.value='';
      if(cons)cons.checked=true;if(extra)extra.checked=false;apply.click();
    }));assumptions.append(warn,actions);
    const rent=section(root,'Comprar ou alugar · opcional');
    prose(rent,'Comparação nominal até '+period(data.asOf)+'. Use totais do período, sem repetir valores já incluídos. Só some custos que caberiam ao proprietário e receitas efetivamente recebidas fora dos períodos de uso próprio.');
    const fields=node('div',null,'sale-grid sale-form');rent.append(fields);
    const avoided=field(fields,'avoided','Aluguel evitado','0'),extras=field(fields,'extras','Custos extras','0'),income=field(fields,'income','Receita líquida','0');
    const rentResult=node('div');rentResult.setAttribute('aria-live','polite');
    const compare=button('Comparar',()=>{
      rentResult.replaceChildren();
      try{
        const result=m.rent(b,options,{avoided:readMoney(avoided),extras:readMoney(extras),income:readMoney(income)});
        fact(rentResult,'Preço de equilíbrio com uso · antes do IR',result.cash);
        fact(rentResult,'Vantagem de comprar ao vender pelo preço informado',result.delta);
        prose(rentResult,'Cenário separado, sem remuneração do aluguel ou alteração dos quatro valores acima.');
      }catch(e){prose(rentResult,'Confira os valores informados.');e?.focus?.();}
    },'sale-more');rent.append(compare,rentResult);
    for(const input of fields.querySelectorAll('input'))input.oninput=()=>rentResult.replaceChildren();
    const source=()=>manual?'Quitação informada':quote?'Quitação documentada':'Saldo do extrato';
    function show(key){
      chosen=key===chosen?null:key;panel.replaceChildren();panel.hidden=!chosen;
      for(const btn of grid.children)btn.setAttribute('aria-expanded',String(chosen===btn.dataset.sale));
      if(!chosen)return;
      if(key==='market'){
        panel.append(node('h4','Avaliação de '+period(market.date)));
        fact(panel,'Valor de mercado',baseValue);
        if(market.low!=null&&market.high!=null)fact(panel,'Faixa estimada',span([market.low,market.high]));
        prose(panel,market.basis||'Estimativa patrimonial do imóvel.');
        if(market.date&&Date.parse(data.asOf)-Date.parse(market.date)>90*86400000)prose(panel,'A avaliação tem mais de 90 dias. Vale atualizá-la antes de negociar.','sale-note');
      }else{
        const save=key==='savings',liquid=key==='net';
        const target=save?span(b.savings):money(b.total);
        const gross=save?span(p.savings):money(p.cash);
        panel.append(node('h4',liquid?'Líquido da venda':save?'Igualar a poupança':'Recuperar o caixa próprio'));
        if(liquid)fact(panel,'Preço informado',options.sale);
        else fact(panel,'Meta líquida',target);
        fact(panel,source()+(dt?' · '+period(dt):''),options.debt);
        const feeLabel='Corretagem de '+(options.feeBps/100).toLocaleString('pt-BR')+'%';
        const feeFor=(sale,goal)=>sale==null?null:sale-options.debt-options.costs-goal;
        fact(panel,feeLabel,liquid?p.fee:save?span(p.savings?.map((v,i)=>feeFor(v,b.savings[i]))):feeFor(p.cash,b.total));
        fact(panel,'Outros custos',options.costs);
        fact(panel,liquid?'Sobra antes do IR':'Preço bruto antes do IR',liquid?p.net:gross);
        if(liquid)fact(panel,'Resultado sobre o caixa investido',p.delta);
        prose(panel,manual?'Quitação informada neste cenário.':debt.source||'Sem cotação do banco para a venda.');
        prose(panel,'Corretagem e despesas de venda são hipóteses. O imposto depende da apuração fiscal. A dívida reduz o dinheiro recebido e não foi abatida do ganho fiscal.');
        if(save)comparison(panel,b,data);
        else if(!liquid)showPayments(panel,b,data,scenario);
        else if(data.taxNote)prose(panel,data.taxNote);
      }
      panel.focus({preventScroll:true});panel.scrollIntoView({block:'nearest'});
    }
    function draw(){
      const when=options.debt==null?'Informe o valor para quitação.':(manual||quote)&&dt===data.asOf?source()+' em '+period(dt)+'.':'Sem quitação atual. '+source()+' de '+period(dt)+' como referência.';
      status.textContent='Estimativas antes do IR · '+(options.feeBps/100).toLocaleString('pt-BR')+'% de corretagem. '+when+(data.cut<data.asOf?' Base revisada em '+period(data.cut)+'.':'')+(data.review?' Há parcelas a conferir.':'');
      panel.hidden=true;panel.replaceChildren();grid.replaceChildren();
      for(const [id,label,val,note] of [
        ['market','Mercado',money(baseValue),period(market.date)],
        ['cash','Empatar no caixa',money(p.cash),data.creditNote?'Crédito a conferir':'Preço bruto'],
        ['savings','Bater a poupança',span(p.savings),b.rateGap?'Faltam taxas':b.noDates?'Faltam datas':b.missing.length?'Faixa por datas':'Preço bruto'],
        ['net','Sobra na venda',money(p.net),'Venda a '+money(options.sale)]]){
        const btn=button(null,()=>show(id));btn.dataset.sale=id;btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-controls',panel.id);
        btn.append(node('span',label),node('strong',val),node('small',note));grid.append(btn);
      }
    }
    draw();
  };
})();
