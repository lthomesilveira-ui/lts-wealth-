/* Chat inside the authenticated Wealth frame. Only a fresh, explicit
   confirmation may call the same decision writers used by Ações. */
(() => {
  'use strict';
  if (window.LTSWealthChat) return;
  const language=window.LTSChatLanguage553,host=window.LTSChatHost553;
  if(!language)return;
  const boot=()=>host?host.boot():BOOT;

  const names = {
    card: 'lts_browser_card_review_queue_v312',
    income: 'lts_browser_income_review_queue_v296',
    expense: 'lts_browser_expense_review_queue_v229'
  };
  const labels = {card:'Cartões', income:'Receitas', expense:'Despesas', due:'Fluxo Diário'};
  const list = x => Array.isArray(x) ? x : [];
  const clean = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const display = s => window.LTSCategoryDisplay?.category(s) || s || '';
  const money = r => {
    const amount = r.amount ?? r.signed_amount;
    if (amount == null || amount === '' || !Number.isFinite(Number(amount))) return '';
    const currency = r.currency || 'BRL';
    if (!/^[A-Z]{3}$/.test(currency)) return '';
    return Math.abs(Number(amount)).toLocaleString('pt-BR',{style:'currency',currency});
  };
  function when(r) {
    const d = r.purchase_date || r.date || r.event_date;
    if (/^\d{4}-\d\d-\d\dT/.test(d) && Number.isFinite(Date.parse(d)))
      return new Date(d).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
    return /^\d{4}-\d\d-\d\d$/.test(d) ? d.split('-').reverse().join('/') : '';
  }
  const node = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  function button(text, click, cls='') {
    const b = node('button',cls,text);
    b.type = 'button';
    b.onclick = click;
    return b;
  }
  const signedIn = () => !boot().logout && ['ready','preparing','preparing-error'].includes(boot().phase) &&
    !LO.classList.contains('hidden');
  const live = state => state === active && state.generation===boot().generation && signedIn();
  let active, wanted=false;
  const launcher = button('Chat',openChat);
  launcher.id='wealthChatOpen';
  launcher.setAttribute('aria-haspopup','dialog');
  launcher.setAttribute('aria-label','Chat do Wealth');
  launcher.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8 18.5 3.5 21l.7-5.1A9 9 0 0 1 3 11.5C3 6.9 7 3 12 3s9 3.9 9 8.5S17 20 12 20a10 10 0 0 1-4-1.5Z"/><path d="M8 10h8m-8 4h5"/></svg>');

  async function rpc(state, name, args) {
    if (!live(state)) throw Error('session');
    const result=await S.rpc(name,args);
    if (!live(state))throw Error('session');
    if(result?.error)throw result.error;
    if(result?.data==null || result.data.ok===false)throw Error('unavailable');
    return result.data;
  }
  function scrollEnd(state,reading=false) {
    if (!live(state)) return;
    const {log,edit,choices}=state;
    // Keep the start of a tall question in view until the user starts answering.
    const name=reading&&!choices.childElementCount&&edit.querySelector('.wc-question strong');
    if(name)log.scrollTop+=name.getBoundingClientRect().top-log.getBoundingClientRect().top-8;
    else log.scrollTop=log.scrollHeight;
  }
  function bubble(state,text,role='assistant',persist=true) {
    if (!live(state)) return;
    const p=node('p',role==='user' ? 'wc-me' : 'wc-them',text);
    state.queue.before(p);
    scrollEnd(state);
    if (persist) {
      const msg={role,text:String(text).slice(0,1400),id:crypto.randomUUID(),at:new Date().toISOString()};
      state.chain=state.chain.then(()=>rpc(state,'lts_chat_history_v529',{p_append:[msg]}))
        .catch(()=>{if(live(state))state.historyNote.textContent='O histórico pode estar incompleto. As decisões são salvas separadamente.';});
    }
  }

  const rowId = (kind,r) => kind + '|' + (kind==='card' ? r.decision_key || r.source_ref :
    kind==='income' ? JSON.stringify([r.source,r.open_finance_id||r.source_ref,r.event_date,r.account]) :
    kind==='due' ? r.occurrence_key||JSON.stringify([r.financial_event_id||r.source_ref,r.event_date,r.account]) : r.key);
  const fingerprint = (kind,r) => JSON.stringify([rowId(kind,r),r.source_table,r.source_ref,r.raw_hash,r.description,
    r.purchase_date,r.account_source,r.date,r.event_date,r.account,r.amount,r.signed_amount,r.currency,r.question_kind,
    r.category,r.beneficiary,r.conflict,r.series_size,r.source_refs,r.installment_numbers,r.confirmed_exceptions,
    orderHint(r)?[r.suggestion.category,r.suggestion.beneficiary,r.suggestion.note]:null]);
  const source = r => [r.account_source || r.account, r.last4 && 'final '+String(r.last4).slice(-4)].filter(Boolean).join(' · ');
  const nameOf = item => item.r.description||item.r.title||labels[item.kind];
  const detail = item => [when(item.r),source(item.r),money(item.r),item.r.series_size>1&&'por parcela'].filter(Boolean).join(' · ');

  function keepAnswer552(state,d,phase){
    const owner=window.LTSAccess552?.owner();
    const store=window.LTSReviewOutbox552;
    if(!owner||!store)throw Error('Não foi possível guardar a resposta neste aparelho.');
    const choice={category:d.category||null,beneficiary:d.beneficiary||null,property_code:d.property||null};
    if(!Object.values(choice).some(Boolean))return null;
    const prior=store.list(owner).find(j=>j.key===d.item.key);
    return store.put(owner,{key:d.item.key,item:d.item,proof:fingerprint(d.item.kind,d.item.r),choice,
      intent:d.correction?'correction':'classify',previous_choice:d.correction?.last.choice||null,
      previous_receipt:d.correction?.expected||null,request_id:d.correction?.requestId||null,
      phase:phase||prior?.phase||'draft'});
  }
  function savedAnswers552(state,area){
    const owner=window.LTSAccess552?.owner();if(!owner||!window.LTSReviewOutbox552)return;
    let jobs;
    try{jobs=window.LTSReviewOutbox552.list(owner).filter(j=>!state.saved.has(j.key));}
    catch{area.append(node('p','wc-warning','Não consegui recuperar as respostas guardadas neste aparelho. As classificações do banco não foram alteradas.'));return;}
    if(!jobs.length)return;
    const box=node('details','wc-local-answers');
    box.append(node('summary','','Respostas guardadas neste aparelho · '+jobs.length));
    for(const job of jobs){
      const item=job.item,card=node('div','wc-local-answer');
      card.append(node('strong','',nameOf(item)),node('p','wc-info',detail(item)),
        node('p','wc-note',Object.values(job.choice).filter(Boolean).map(display).join(' · ')));
      const uncertain=['sending','unconfirmed'].includes(job.phase);
      card.append(node('p','wc-note',uncertain?'O envio ainda não tem confirmação. Nenhuma repetição automática será feita.':'Resposta preservada. A classificação ainda precisa de confirmação.'));
      card.append(button('Retomar resposta',()=>interact(state,async()=>{
        if(job.intent==='correction'&&job.previous_choice){
          state.lastDecision={item:job.item,choice:job.previous_choice};
          await beginCorrection(state,'',job.choice,job);return;
        }
        const current=state.items.find(x=>x.key===job.key);
        if(!current||fingerprint(current.kind,current.r)!==job.proof){
          bubble(state,'Não consegui conferir '+nameOf(item)+' · '+detail(item)+'. A resposta continua guardada. Atualize a lista ou confira em Ações.');return;
        }
        await choose(state,current,'',job.choice);
      }),'wc-link'));
      box.append(card);
    }
    area.append(box);
  }

  function dueRows(data) {
    const rows = Array.isArray(data.projection_decisions) ? data.projection_decisions : [];
    return rows.filter(r=>r && r.account && r.source_ref && !r.bank_confirmed && !r.is_suppressed && !r.excluded && Number(r.signed_amount))
      .map(r=>({...r,event_date:r.contractual_due_date||r.event_date||r.original_date}))
      .filter(r=>/^\d{4}-\d\d-\d\d$/.test(r.event_date) && r.event_date<today());
  }
  function cardRefs(d) {
    return new Set(d?.review_source_refs || list(d?.rows).flatMap(r=>r.source_refs||[r.source_ref]));
  }
  function overlaps(r,cards) {
    return r.source_table==='lts_open_finance_staging' && r.question_kind==='classification' &&
      (!cards || cardRefs(cards).has(r.source_ref));
  }
  async function queue(state,kind,offset=0) {
    const args={p_from:'2013-10-10',p_to:today(),p_offset:offset,p_limit:25,p_query:null};
    if(window.LTSReviewSnapshot556&&(kind!=='card'||window.LTSReviewSnapshot556.current)){const snapshot=await window.LTSReviewSnapshot556.read();return snapshot.sources[kind];}
    const data=await rpc(state,names[kind],args);
    if (!Array.isArray(data.rows) || !Number.isInteger(data.row_count) || data.row_count<data.rows.length ||
        (data.offset!=null && data.offset!==offset)) throw Error('partial');
    if(kind==='expense'){
      // The expense reader also serves results without an explicit success flag.
      if(data.from!==args.p_from || data.to!==args.p_to || data.offset!==offset ||
          !Number.isInteger(data.matched_count) || data.matched_count>data.row_count ||
          data.rows.length>data.matched_count || data.rows.length>args.p_limit)throw Error('partial');
    }else if(data.ok!==true)throw Error('partial');
    if(!offset&&data.row_count>0&&(!data.rows.length||data.matched_count===0))throw Error('partial');
    if(data.rows.some(row=>!row||typeof row!=='object'||!row.source_ref&&!row.open_finance_id)||
       new Set(data.rows.map(row=>rowId(kind,row))).size!==data.rows.length)throw Error('partial');
    if(kind==='card'&&data.decision_keys!=null&&(!Array.isArray(data.decision_keys)||
       new Set(data.decision_keys).size!==data.row_count||data.rows.some(r=>!data.decision_keys.includes(r.decision_key))))throw Error('partial');
    return data;
  }
  function promptFor(item) {
    const {kind,r}=item;
    if(kind==='due')return r.detail || r.question ||
      (r.signed_amount>0?'Esse crédito ainda vai entrar, mudou de data ou precisa ser reclassificado?':'Falta confirmar o pagamento com o banco.');
    if(kind==='card' && (r.conflict||r.confirmed_exceptions?.length))return 'Há parcelas com decisões anteriores. Revise as exceções em Ações.';
    if(r.series_size>1)return 'Uma decisão para '+r.series_size+' parcelas pendentes.';
    if(r.question_kind==='person')return 'De quem é essa despesa?';
    if(r.question_kind==='property')return 'Qual é o imóvel?';
    if(kind==='income')return 'Qual é a origem desta receita?';
    return r.installment_number?'Parcela '+r.installment_number+' de '+(r.total_installments||'?'):'';
  }
  function orderHint(r) {
    const hint=r.suggestion;
    return !r.conflict&&!r.confirmed_exceptions?.length&&hint?.basis==='documentary_receipt'&&
      hint.evidence?.verified_order===true&&hint.requires_confirmation===true&&hint.beneficiary==null&&!!hint.category;
  }
  function orderNote(r) {
    const text=typeof r.suggestion?.note==='string'?r.suggestion.note.trim():'';
    return text.length>160?text.slice(0,157)+'…':text;
  }
  function suggested(item) {
    const r=item.r;
    if(r.conflict||r.confirmed_exceptions?.length||item.kind==='due'||
       (r.series_size>1||item.kind==='card'&&r.suggestion?.basis==='documentary_receipt')&&!(item.kind==='card'&&orderHint(r)))return '';
    return [r.question_kind!=='person'&&display(r.suggestion?.category),r.suggestion?.beneficiary].filter(Boolean).join(' · ');
  }
  const same=(a,b)=>a&&b&&a.key===b.key&&fingerprint(a.kind,a.r)===fingerprint(b.kind,b.r);
  function queueCount(state){
    if(!Object.keys(names).every(kind=>state.data[kind]))return {count:state.items.length,exact:false};
    let count=0,exact=true;
    for(const kind of Object.keys(names)){
      const data=state.data[kind];
      if(kind==='expense'){
        const rows=Array.isArray(data.decision_rows)&&data.decision_rows.length===data.row_count?data.decision_rows:
          data.rows.length===data.row_count?data.rows:null;
        if(rows)count+=rows.filter(r=>!overlaps(r,state.data.card)&&!state.saved.has(rowId(kind,r))).length;
        else{exact=false;count+=state.items.filter(item=>item.kind===kind).length;}
      }else{
        const keys=kind==='card'&&Array.isArray(data.decision_keys)?data.decision_keys.map(key=>'card|'+key):data.rows.map(r=>rowId(kind,r));
        count+=Math.max(0,data.row_count-keys.filter(key=>state.saved.has(key)).length);
      }
    }
    count+=dueRows(state.data.expense).filter(r=>!state.saved.has(rowId('due',r))).length;
    return {count,exact};
  }
  function queueLabel(state) {
    if(!Object.keys(names).every(kind=>state.data[kind]))return state.failed.size?'Consulta parcial · '+state.items.length+' itens disponíveis':'Conferindo pendências…';
    const {count,exact}=queueCount(state);
    if(!exact)return 'Contagem indisponível · '+state.items.length+' itens recebidos';
    return count+' pendência'+(count===1?'':'s')+
      (state.failed.size?' · consulta parcial':state.reading?' · atualizando':'')+
      (state.deferred?.size?' · '+state.deferred.size+' para depois':'');
  }
  function fillQueue(state) {
    const wasAtEnd=state.log.scrollHeight-state.log.clientHeight-state.log.scrollTop<12;
    const items=[],seen=new Set(),old=new Map(state.items.map(x=>[x.key,x]));
    function add(kind,r) {
      const key=rowId(kind,r);
      if(seen.has(key)||state.saved.has(key))return;
      seen.add(key);
      const item={kind,r,key};
      items.push(same(old.get(key),item)?old.get(key):item);
    }
    for(const kind of Object.keys(names)){
      for(const r of list(state.data[kind]?.rows)){
        if(kind==='expense'&&overlaps(r,state.data.card))continue;
        add(kind,r);
      }
    }
    for(const r of dueRows(state.data.expense||{}))add('due',r);
    // Answers can refer to a number. Append slower sources after the rows
    // already shown, keeping the same objects for unchanged decisions.
    const position=new Map(state.items.map((item,i)=>[item.key,i]));
    items.sort((a,b)=>(position.get(a.key)??position.size)-(position.get(b.key)??position.size));
    state.items=items;
    const area=state.queue;
    area.replaceChildren();
    savedAnswers552(state,area);
    const failed=[...state.failed].map(k=>labels[k]);
    const extra=Object.values(state.data).some(d=>d?.next_offset!=null||d&&d.row_count>d.rows.length);
    if(failed.length)area.append(node('p','wc-warning','Consulta parcial em '+failed.join(', ')+'. '+
      (state.retrying?'Vou tentar novamente.':items.length?'Mantive os itens disponíveis. Toque em Atualizar.':'Toque em Atualizar para tentar de novo.')));
    if(!items.length&&!failed.length&&!state.reading&&!extra){
      area.append(node('p','wc-them','Não há outras classificações ou previsões nestas listas.'));
    }
    if(items.length){
      const wrap=node('div','wc-list');
      wrap.hidden=!state.expanded;
      const toggle=button('',()=>{
        state.expanded=!state.expanded;
        wrap.hidden=!state.expanded;
        caption();
        if(state.expanded)state.log.scrollTop+=area.getBoundingClientRect().top-state.log.getBoundingClientRect().top-8;
        else scrollEnd(state,true);
      },'wc-show-queue');
      function caption(){
        const info=queueCount(state);
        toggle.textContent=(state.expanded?'Ocultar fila':'Ver fila')+' · '+(info.exact?info.count:'contagem indisponível');
        toggle.setAttribute('aria-expanded',String(state.expanded));
      }
      caption();
      area.append(toggle,wrap);
      items.forEach((item,i)=>{
        const b=button('',()=>interact(state,()=>choose(state,item,'')),'wc-item');
        const text=node('span','wc-data');
        text.append(node('strong','',nameOf(item)),node('span','wc-info',detail(item)));
        const prompt=promptFor(item),suggestion=suggested(item);
        if(prompt)text.append(node('span','wc-note',prompt));
        if(suggestion)text.append(node('span','wc-suggest','Sugestão · '+suggestion+
          (item.kind==='card'&&orderHint(item.r)&&orderNote(item.r)?' · '+orderNote(item.r):'')));
        b.append(node('span','wc-index',i+1),text,node('span','wc-chevron','›'));
        wrap.append(b);
      });
      if(extra)wrap.append(node('small','wc-note','Mostro '+items.length+' itens desta fila. Veja as demais páginas em Ações.'));
      wrap.append(button('Ver todas as ações',()=>goActions(state),'wc-link'));
    }else if(!state.reading)area.append(button('Ver todas as ações',()=>goActions(state),'wc-link'));
    if(!items.length&&state.reading&&!failed.length)area.append(node('p','wc-them','Buscando suas pendências…'));
    state.sub.textContent=queueLabel(state);
    if(wasAtEnd&&!state.expanded)scrollEnd(state);
  }
  function goActions(state) {
    if (!live(state)||state.saving) return;
    state.wasOpen=false;state.dialog.close();
    V='Atualizações';renderNav();render();
    const box=document.querySelector('details[data-section="decisions"]');
    if(box){box.open=true;box.scrollIntoView({block:'start'});}
  }
  // Preserve the last usable page from each source. A delayed or interrupted
  // read can never erase an unrelated decision list or replay a write.
  async function refresh(state) {
    if(!live(state)||!state.dialog.open||state.reading)return;
    window.LTSReviewSnapshot556?.invalidate();
    const epoch=++state.epoch,current=()=>live(state)&&state.dialog.open&&state.epoch===epoch;
    state.reading=true;
    state.retrying=false;
    state.failed.clear();
    const retry=new Set(),arrived=new Map();
    const prior=state.items.slice();
    let paint;
    function present(){
      clearTimeout(paint);
      paint=null;
      if(!current())return;
      for(const [kind,data] of arrived)state.data[kind]=data;
      fillQueue(state);
      if(state.correction)return;
      if(state.chosen&&!state.items.includes(state.chosen)){
        if(state.reading)return;
        if(state.input.value.trim()){
          state.sub.textContent='A lista mudou. Confira a pergunta.';
          state.input.value='';
        }
        state.pending=state.draft=state.chosen=null;
        state.edit.replaceChildren();
        state.choices.replaceChildren();
        bubble(state,'Essa pendência mudou. Confira a nova pergunta antes de responder.','assistant',false);
      }
      if(state.chosen)return;
      const first=state.items.find(item=>!state.deferred.has(item.key)&&item.key!==state.postponed&&
        (!state.reading||arrived.has(item.kind==='due'?'expense':item.kind)));
      if(first)void choose(state,first,'',null,true).catch(()=>{
        if(current())state.sub.textContent='Toque em Atualizar para tentar de novo.';
      });
    }
    async function read(kind,first) {
      try{
        const data=await queue(state,kind);
        if(!current())return;
        const prev=prior.filter(item=>item.kind===kind&&!state.saved.has(item.key));
        // A validated zero is authoritative; externally resolved items must disappear.
        if(kind==='expense'){
          const dates=state.data.expense?.projection_decisions;
          if(!Array.isArray(data.projection_decisions)){
            data.projection_decisions=list(dates);
            state.failed.add('due');
            if(first)retry.add(kind);
          }else state.failed.delete('due');
        }
        state.failed.delete(kind);
        arrived.set(kind,data);
        // Coalesce simultaneous replies, even when all readers took seconds.
        // A stalled sibling never gates the first usable question or its options.
        if(paint==null)paint=setTimeout(present,35);
      }catch(error){
        if(!current())return;
        state.failed.add(kind);
        if(kind==='expense'&&window.parent.LTSReviewRead?.deferred(error)){
          window.dispatchEvent(new Event('lts:deferred-read-failed'));
          return;
        }
        const transient=['40001','55000','57014'].includes(error?.code);
        const status=Number(error?.status);
        if(first&&![401,403].includes(status)&&
          (!status||status>=500||[408,429].includes(status)||transient))retry.add(kind);
      }
    }
    fillQueue(state);
    try{
      window.__LTS_V227_TRANSPORT?.clearReviewCache?.();
      await Promise.all(Object.keys(names).map(kind=>read(kind,true)));
      if(!current())return;
      if(retry.size&&document.visibilityState!=='hidden'){
        state.retrying=true;
        present();
        await new Promise(resolve=>setTimeout(resolve,900));
        if(!current())return;
        if(document.visibilityState!=='hidden'){
          window.__LTS_V227_TRANSPORT?.clearReviewCache?.();
          await Promise.all([...retry].map(kind=>read(kind,false)));
        }
      }
      if(!current())return;
      state.reading=state.retrying=false;
      present();
    }finally{clearTimeout(paint);}
  }

  function options(raw) {
    const items=new Map();
    for(const item of list(raw)){
      const value=typeof item==='string'?item:item?.value||item?.label;
      if(typeof value==='string' && value && !/^(a classificar|sem categoria|identificacoes pendentes)$/.test(clean(value)))
        items.set(value,typeof item==='string'?value:item.label||value);
    }
    return [...items].map(([value,label])=>({value,label}));
  }
  function incomeArgs(r) {
    return {p_source:r.open_finance_id?'open_finance':r.source||r.source_table||'',
      p_source_ref:String(r.open_finance_id||r.source_ref||''),p_event_date:r.event_date,p_account:r.account,p_amount:Number(r.signed_amount)};
  }
  function matchChoice(opts,text) {
    const exact=opts.filter(o=>clean(o.value)===text || clean(o.label)===text || o.aliases?.has(text));
    if(exact.length===1)return exact[0].value;
    return '';
  }
  function offeredSuggestion(draft) {
    if(!draft||draft.correction||draft.edited||!suggested(draft.item))return null;
    const hint=draft.item.r.suggestion;
    const category=matchChoice(draft.categories,clean(hint.category));
    const beneficiary=hint.beneficiary?matchChoice(draft.people,clean(hint.beneficiary)):null;
    const property=hint.property_code?matchChoice(draft.homes,clean(hint.property_code)):null;
    if(!category||hint.beneficiary&&!beneficiary||hint.property_code&&!property)return null;
    return {category,beneficiary,property,label:[display(category),beneficiary,property].filter(Boolean).join(' · ')};
  }
  async function acceptSuggestion(state,draft,offer) {
    if(state.draft!==draft||state.chosen!==draft.item||draft.edited||!offer)return;
    draft.edited=true;
    setDraft(state,draft.item,[offer.category,offer.beneficiary,offer.property].filter(Boolean).join(' · '));
    if(draft.ready)return save(state);
  }
  async function categories(source) {
    let catalog;
    try{catalog=await (host?.catalog||window.LTSCategoryRegistry)?.get();}catch{}
    const items=options(catalog?.categories?.length ? catalog.categories : source);
    return items.map(o=>({...o,label:display(o.label),aliases:new Set(Object.entries(catalog?.aliases||{})
      .filter(([,value])=>value===o.value).map(([alias])=>clean(alias)))}));
  }
  function matches(draft,value){
    if(!draft)return [];
    return language.interpret(value,languageContext(draft)).candidates||[];
  }
  function languageContext(draft){
    return {...draft,existingCategory:draft.item.r.category,existingBeneficiary:draft.item.r.beneficiary};
  }
  function quickReplies(state,draft,parsed){
    if(state.draft!==draft)return;
    const area=state.choices;area.replaceChildren();
    const people=parsed?.ask&&/quem/.test(parsed.ask);
    const choices=parsed?.choices?.length?parsed.choices:people?draft.people:
      language.suggestions(draft.item,draft.categories,state.recent);
    if(!choices.length)return;
    const title=node('small','wc-note',parsed?.ask||'Sugestões');area.append(title);
    for(const choice of choices.slice(0,6)){
      const option=button(choice.label||display(choice.value),()=>interact(state,()=>reply(state,choice.value)),'wc-choice');
      option.onmousedown=event=>event.preventDefault();area.append(option);
    }
  }
  function search(state,value){
    const draft=state.draft;if(!draft)return;
    if(draft.confirm)draft.confirm.disabled=!draft.ready||!!value.trim();
    const parsed=value.trim()?language.interpret(value,languageContext(draft)):draft.interpretation;
    quickReplies(state,draft,parsed);
  }
  async function skip(state){
    if(!state.items.length)return;
    if(state.correction){state.correction=null;state.draft=state.chosen=null;}
    if(state.chosen)state.deferred.add(state.chosen.key);
    const next=state.items.find(item=>!state.deferred.has(item.key));
    bubble(state,'Deixei '+(state.chosen?nameOf(state.chosen):'a revisão')+' para depois. Continua na fila.','assistant',false);
    fillQueue(state);
    if(!next){
      state.postponed=state.chosen?.key;
      state.chosen=state.pending=state.draft=null;
      state.edit.replaceChildren();
      state.choices.replaceChildren();
      state.input.value='';
      bubble(state,'Ficou para depois. Você pode retomar o item em Ver fila.','assistant',false);
      return;
    }
    await choose(state,next,'');
  }
  function question(state,item){
    const box=node('div','wc-question');
    const top=node('div','wc-top');
    const skipButton=button('Pular',()=>interact(state,()=>skip(state)),'wc-skip');
    top.append(node('span','wc-kind',labels[item.kind]),skipButton);
    box.append(top,node('strong','',nameOf(item)),node('span','wc-info',detail(item)));
    const prompt=promptFor(item);
    if(prompt)box.append(node('span',item.kind==='income'?'wc-prompt':'wc-note',prompt));
    if(item.kind==='card'&&!item.r.conflict&&!item.r.confirmed_exceptions?.length||item.kind==='expense'&&!prompt)
      box.append(node('span','wc-prompt',item.kind==='card'?'Como você classificaria essa compra?':'Qual foi a finalidade dessa despesa?'));
    const hint=suggested(item);
    const draft=state.draft?.item===item?state.draft:null;
    if(hint&&!draft?.edited&&!draft?.correction){
      const offer=offeredSuggestion(draft);
      if(draft)draft.offeredSuggestion=offer;
      const accept=()=>interact(state,()=>{
        // A detached or twice-tapped control must never accept the next item.
        if(!draft||state.draft!==draft||state.chosen!==item)return;
        return reply(state,'Aceito a sugestão');
      });
      const suggestion=button('Sugestão · '+hint,accept,'wc-suggest wc-suggestion-link');
      suggestion.disabled=!offer;
      suggestion.setAttribute('aria-label','Sugestão · '+hint);
      box.append(suggestion);
      if(orderHint(item.r)&&orderNote(item.r))box.append(node('small','wc-note',orderNote(item.r)));
      const primary=button(draft?'Aceitar sugestão: '+hint:'Carregando sugestão…',accept,'wc-primary wc-accept-suggestion');
      primary.disabled=!offer;box.append(primary);
    }
    const evidence=language.merchantEvidence(item);
    if(evidence){
      const origin=node('details','wc-merchant-origin'),link=node('a','',evidence.label);
      link.href=evidence.url;link.target='_blank';link.rel='noopener noreferrer';
      origin.append(node('summary','','Por que estas sugestões?'),link);box.append(origin);
    }
    return box;
  }
  function setDraft(state,item,proposed,restored) {
    const {kind,r}=item, draft=state.draft;
    if(!draft || draft.item!==item)return;
    const body=state.edit;
    state.choices.replaceChildren();
    body.replaceChildren(question(state,item));
    const parsed=language.interpret(proposed,languageContext(draft));
    draft.interpretation=parsed;
    const choice=restored||{};
    const category=parsed.category||choice.category||(!proposed?draft.category:null);
    const beneficiary=parsed.beneficiary||choice.beneficiary||draft.beneficiary||r.beneficiary;
    const property=parsed.property||choice.property_code||draft.property;
    if(draft.correction)body.prepend(node('small','wc-note','Corrigindo a classificação anterior'));
    const controls={};
    const fields=node('div','wc-fields');
    const manual=node('details','wc-manual-picker');
    manual.append(node('summary','','Escolher na lista'),fields);
    body.append(manual);
    function picker(key,title,choices,value) {
      const label=node('label','',title),select=node('select');
      select.name=key;
      select.append(new Option('Selecione…',''));
      for(const o of choices)select.append(new Option(o.label,o.value));
      select.value=value || '';
      controls[key]=select;
      label.append(select);
      fields.append(label);
      select.onchange=()=>{
        draft.edited=true;draft.offeredSuggestion=null;
        for(const control of body.querySelectorAll('.wc-suggestion-link,.wc-accept-suggestion'))control.remove();
        update();
      };
    }
    if(draft.needCategory)picker('category','Classificação',draft.categories,category);
    if(draft.people.length)picker('beneficiary',draft.needPerson?'Pessoa':'Pessoa ou contexto',draft.people,beneficiary);
    if(draft.homes.length)picker('property','Imóvel',draft.homes,property);
    const foot=node('div','wc-actions');
    const cancel=button('Limpar',()=>cancelDraft(state));
    const confirm=button('Confirmar',()=>{if(state.draft===draft&&!state.input.value.trim())interact(state,()=>save(state));},'wc-primary');
    draft.categoryField=controls.category;
    draft.confirm=confirm;
    const note=node('small','wc-note');
    function update() {
      draft.category=controls.category?controls.category.value||null:category||null;
      draft.beneficiary=controls.beneficiary?.value||null;
      draft.property=controls.property?.value||null;
      const needsPerson=draft.needPerson&&(!draft.category||clean(draft.category)===clean(r.category)) ||
        draft.people.length && /^(saude|educacao|vestuario)$/.test(clean(draft.category))&&!r.beneficiary;
      const missing=draft.needCategory&&!draft.category || draft.homes.length&&!draft.property ||
        needsPerson&&!draft.beneficiary;
      confirm.disabled=!!missing || !(draft.category||draft.beneficiary||draft.property);
      draft.ready=!confirm.disabled;
      if(draft.edited||restored)try{keepAnswer552(state,draft);}catch{state.historyNote.textContent='Não foi possível guardar a resposta neste aparelho. Mantenha esta conversa aberta e tente novamente.';}
      const summary=Object.values(controls).filter(s=>s.value).map(s=>s.selectedOptions[0].textContent).join(' · ');
      note.textContent=draft.ready?'Confirmar '+summary+'?':needsPerson&&!draft.beneficiary?'Para quem foi?':'Escolha a classificação.';
    }
    foot.append(cancel,confirm);
    manual.append(note,foot);
    update();
    if(restored){manual.open=false;}
    quickReplies(state,draft,proposed&&!parsed.ready?parsed:null);
    scrollEnd(state,!draft.edited);
  }
  function cancelDraft(state) {
    if (state.busy || !live(state))return;
    state.input.value='';
    const d=state.draft;
    if(d){
      d.category=d.beneficiary=d.property=null;d.edited=false;d.ready=false;d.offeredSuggestion=null;
      let uncertain=false;
      try{
        const owner=window.LTSAccess552.owner(),store=window.LTSReviewOutbox552;
        const job=store.list(owner).find(j=>j.key===d.item.key);
        uncertain=['sending','unconfirmed'].includes(job?.phase);
        if(job&&!uncertain)store.receipt(owner,d.item.key);
      }catch{}
      setDraft(state,d.item,'',null);
      bubble(state,uncertain?'Limpei a resposta nesta tela. O envio anterior ainda precisa ser conferido.':'Limpei a resposta. Escolha uma sugestão ou escreva a classificação.','assistant',false);
    }
  }
  async function choose(state,item,answer,restored,automatic=false) {
    if(!state.items.includes(item)||state.pending?.item===item)return;
    const {kind,r}=item;
    state.postponed=state.pending=state.draft=null;
    state.chosen=item;
    if(!automatic)state.deferred.delete(item.key);
    const collapse=state.expanded;
    state.expanded=false;
    if(!automatic)state.input.value='';
    state.choices.replaceChildren();
    if(collapse)fillQueue(state);
    state.edit.replaceChildren(question(state,item));
    scrollEnd(state,true);
    if(kind==='due'){
      const keep=/^(aguardar|ainda vai entrar|vai entrar|vai sair|manter|ainda nao|nao entrou|paguei|ja paguei|ja entrou|ja caiu|sim|confirmo)$/.test(clean(answer));
      if(keep)bubble(state,'A previsão continua em aberto até o banco confirmar. Não alterei o saldo.');
      const edit=button('Revisar previsão',()=>interact(state,async()=>{
        if(host){goActions(state);return;}
        const now=await queue(state,'expense');
        const found=dueRows(now).find(x=>fingerprint('due',x)===fingerprint('due',r));
        if(!found)return changed(state);
        state.wasOpen=false;state.dialog.close();
        V='Fluxo Diário';renderNav();
        await loadFlowRange(r.event_date,r.event_date);
        if(live(state)&&V==='Fluxo Diário')await openFlowEditor(found);
      }),'wc-primary');
      state.edit.append(edit);
      scrollEnd(state);
      return;
    }
    if(!r.source_ref&&!r.open_finance_id || kind==='card'&&(!r.raw_hash || r.conflict || r.confirmed_exceptions?.length) ||
        kind==='income'&&!r.editable || kind==='expense'&&!['person','property','property_purpose','classification'].includes(r.question_kind)){
      state.edit.append(node('small','wc-note','A revisão deste item está disponível em Ações.'));
      state.edit.append(button('Abrir Ações',()=>goActions(state),'wc-primary'));scrollEnd(state);return;
    }
    const d=state.data[kind];
    const draft={item,answer,restored,needPerson:r.question_kind==='person',needCategory:!['property','person'].includes(r.question_kind),
      categories:[],people:[],homes:[]};
    state.pending=draft;
    try{
    if(kind==='income'){
      const check=await rpc(state,'lts_browser_income_category_v183',incomeArgs(r));
      if(!check.editable || !check.token || !check.options?.length)throw Error('preview');
      draft.categories=options(check.options);draft.token=check.token;
    }else{
      draft.categories=await categories(d.category_options);
      if(kind==='card')draft.people=options(host?.people||window.__LTS_V312_CARD_REVIEW?.people);
      else if(r.question_kind==='property')draft.homes=options(d.property_options);
      else if(r.question_kind!=='property_purpose')draft.people=options(d.beneficiary_options);
    }
    }catch{draft.unavailable=true;}
    if(!live(state)||!state.dialog.open||state.chosen!==item||state.pending!==draft)return;
    state.pending=null;
    if(state.sub.textContent==='Conferindo as opções…')state.sub.textContent=queueLabel(state);
    if(draft.unavailable){
      state.edit.append(node('small','wc-note','Não consegui consultar as opções agora.'),
        button('Tentar de novo',()=>interact(state,()=>choose(state,item,'',null,true))));
      scrollEnd(state);
      return;
    }
    if(draft.needCategory&&!draft.categories.length || (draft.needPerson||kind==='card')&&!draft.people.length || r.question_kind==='property'&&!draft.homes.length){
      bubble(state,'Não consegui consultar as opções deste item. Veja a lista em Ações.');return;
    }
    state.draft=draft;
    draft.edited=!!answer||!!restored;
    setDraft(state,item,answer,restored);
  }

  async function changed(state) {
    state.pending=state.draft=state.chosen=null;
    bubble(state,'A lista mudou. Confira os itens atualizados e escolha novamente. Não gravei a resposta.');
    state.edit.replaceChildren();
    void refresh(state);
  }
  async function confirmedCardReceipt(state,d) {
    try{
      const result=window.LTSReviewSnapshot556?await rpc(state,'lts_browser_card_receipt_v556',{p_source_id:d.item.r.source_ref,p_expected_raw_hash:d.item.r.raw_hash}):await rpc(state,'lts_chat_classification_v553',{p_action:'preview',p_source_table:'lts_open_finance_staging',p_source_ref:d.item.r.source_ref,p_expected_raw_hash:d.item.r.raw_hash});
      if(result?.receipt)d.receipt=result.receipt;
      const r=result?.receipt;
      return result?.ok===true&&result.source_ref===d.item.r.source_ref&&r?.category===d.category&&
        (r.beneficiary||null)===(d.beneficiary||null)&&(r.property_code||null)===(d.property||null);
    }catch{return false;}
  }
  function savingFeedback(state,label){
    state.edit.querySelector('.wc-action-status')?.remove();
    const status=node('p','wc-action-status',label);status.setAttribute('role','status');state.edit.append(status);
    for(const button of state.edit.querySelectorAll('button'))button.disabled=true;
    const action=state.edit.querySelector('.wc-accept-suggestion');
    if(action)action.textContent='Salvando…';
  }
  async function save(state) {
    const d=state.draft;
    if(!live(state)||state.saving||!d?.ready)return;
    if(d.correction)return saveCorrection(state,d);
    state.saving=true;
    const attempt=++state.epoch;
    state.reading=state.retrying=false;
    state.choices.replaceChildren();
    const {kind,r}=d.item;
    const category=d.category, beneficiary=d.beneficiary;
    const who=[display(category||r.category),beneficiary,d.property].filter(Boolean).join(' · ');
    savingFeedback(state,'Conferindo a classificação…');
    try {
      keepAnswer552(state,d,'queued');
      // Revalidate exact purchase (including installments), never a list index,
      // merchant name or text from a previous session. Do not resubmit on a timeout.
      window.__LTS_V227_TRANSPORT?.clearReviewCache?.();
      let alreadySaved=false;
      if(kind!=='card'||!window.LTSReviewSnapshot556){
       const latest=await queue(state,kind);const matches=latest.rows.filter(row=>rowId(kind,row)===d.item.key);
       alreadySaved=kind==='card'&&matches.length===0&&await confirmedCardReceipt(state,d);
       if(!alreadySaved&&(matches.length!==1||fingerprint(kind,matches[0])!==fingerprint(kind,r)))return await changed(state);
      }
      if(kind==='expense' && r.source_table==='lts_open_finance_staging' && r.question_kind==='classification'
         && overlaps(r,await queue(state,'card')))return await changed(state);
      if(!live(state)||state.epoch!==attempt)return;
      keepAnswer552(state,d,'sending');
      state.draft=state.chosen=null;
      savingFeedback(state,'Salvando a classificação…');
      if(kind==='card'){
        if(!alreadySaved){
          let saved=false;try{saved=await (host?.commitCard||window.__LTS_V312_CARD_REVIEW.commit)(r,category,beneficiary);}catch{}
          if((window.LTSReviewSnapshot556||!saved)&&!await confirmedCardReceipt(state,d))throw Error('unconfirmed');
        }
      }else if(kind==='income'){
        const result=await rpc(state,'lts_browser_income_category_v183',{...incomeArgs(r),p_category:category,p_expected:d.token});
        if(!result.saved)throw Error('unconfirmed');
        window.__LTS_V227_TRANSPORT?.invalidate?.();
        const m=window.__LTS_V175_STATE?.monthly;
        if(m){m.token=(m.token||0)+1;m.data=null;m.key='';m.loading=false;}
        window.dispatchEvent(new CustomEvent('lts:income-classified',{detail:{event:r,category}}));
      }else{
        const saved=await (host?.commitExpense||window.__LTS_V181_REGRESSION_CLOSURE?.commitExpense)?.(r,category,beneficiary,d.property);
        if(!saved)throw Error('unconfirmed');
      }
      if(!live(state)||state.epoch!==attempt)return;
      state.saved.add(d.item.key);window.LTSReviewSnapshot556?.confirmed(d.item);
      rememberDecision(state,{item:d.item,choice:{category,beneficiary,property_code:d.property},
        categories:d.categories,people:d.people,homes:d.homes,needCategory:d.needCategory,needPerson:d.needPerson});
      if(category)state.recent=[category,...state.recent.filter(c=>c!==category)].slice(0,5);
      try{window.LTSReviewOutbox552.receipt(window.LTSAccess552.owner(),d.item.key);}catch{state.historyNote.textContent='Classificação confirmada. Não foi possível limpar a resposta guardada neste aparelho.';}
      const position=state.items.indexOf(d.item);
      state.edit.replaceChildren();
      fillQueue(state);
      bubble(state,'Classifiquei '+nameOf(d.item)+' · '+money(r)+' como '+who+
        (language.seriesCount(d.item)>1?' — '+language.seriesCount(d.item)+' parcelas desta compra':'')+'.');
      state.queue.previousElementSibling?.classList.add('wc-receipt');
      state.next=state.items.slice(position).find(item=>!state.deferred.has(item.key))||state.items.find(item=>!state.deferred.has(item.key))||null;
    } catch {
      if(!live(state)||state.epoch!==attempt)return;
      const sent=!state.draft;
      state.draft=d;
      try{keepAnswer552(state,d,sent?'unconfirmed':'queued');}catch{}
      bubble(state,nameOf(d.item)+' · '+detail(d.item)+': '+(sent?'Não consegui confirmar a gravação. A resposta está guardada; confira a pendência antes de confirmar novamente.':
        'Não consegui conferir a pendência. A classificação não foi enviada. Mantive a resposta; tente novamente.'));
    } finally {
      state.saving=false;
    }
    if(!live(state)||state.epoch!==attempt)return;
    if(state.draft===d){
      state.chosen=d.item;
      setDraft(state,d.item,'',{category,beneficiary,property_code:d.property});
      state.edit.append(button('Conferir e tentar novamente',()=>interact(state,()=>save(state)),'wc-primary wc-retry-save'));
    }else if(state.next){
      const next=state.next;
      state.next=null;
      await choose(state,next,'',null,true);
    }
    scrollEnd(state);
    // The verified receipt already updates this queue snapshot. Reopen or
    // explicit refresh checks other sources; only an exhausted page needs a read.
    const more=Object.values(state.data).some(data=>data?.next_offset!=null||data&&data.row_count>data.rows.length);
    if(!state.chosen&&more)void refresh(state);
  }

  function rememberDecision(state,decision){
    state.lastDecision={...decision,owner:window.LTSAccess552?.owner(),at:Date.now()};
    try{sessionStorage.setItem('lts_chat_last_553:'+state.lastDecision.owner,JSON.stringify(state.lastDecision,
      (key,value)=>value instanceof Set?[...value]:value));}
    catch{state.historyNote.textContent='A classificação foi salva. O contexto desta conversa pode não permanecer ao fechar.';}
  }
  function restoredDecision(){
    const owner=window.LTSAccess552?.owner();
    try{
      const value=JSON.parse(sessionStorage.getItem('lts_chat_last_553:'+owner));
      return value?.owner===owner&&value.item?.key&&value.choice&&Date.now()-value.at<86400000?value:null;
    }catch{return null;}
  }
  async function beginCorrection(state,text,restored,job){
    const last=state.lastDecision;
    if(!last){bubble(state,'Qual item você quer corrigir? Escolha na fila.');return;}
    state.pending=null;
    state.correction={last,resumeKey:state.chosen?.key,requestId:job?.request_id||crypto.randomUUID(),expected:job?.previous_receipt||null};
    const draft={item:last.item,needCategory:last.needCategory!==false,needPerson:!!last.needPerson,
      categories:[],people:[],homes:[],correction:state.correction,edited:true};
    state.draft=draft;state.chosen=last.item;
    if(last.item.kind==='income'){
      const check=await rpc(state,'lts_browser_income_category_v183',incomeArgs(last.item.r));
      if(!check.editable||!check.token)throw Error('changed');
      draft.categories=options(check.options);draft.token=check.token;
    }else{
      draft.categories=await categories(last.categories?.length?last.categories:state.data[last.item.kind]?.category_options);
      draft.people=options(last.people?.length?last.people:last.item.kind==='card'?window.__LTS_V312_CARD_REVIEW?.people:state.data.expense?.beneficiary_options);
      draft.homes=options(last.homes);
    }
    if(!live(state)||state.draft!==draft)return;
    // A correction retains an explicitly known person unless the user supplies another.
    draft.beneficiary=last.choice.beneficiary||null;
    setDraft(state,last.item,text,restored);
    if(text&&draft.ready&&draft.interpretation.ready)return saveCorrection(state,draft);
  }
  async function saveCorrection(state,d){
    if(!live(state)||state.saving||!d.ready||!d.correction)return;
    const context=d.correction,{last}=context,{kind,r}=d.item;
    state.saving=true;state.pending=null;
    const selected={category:d.category||last.choice.category,beneficiary:d.beneficiary,property_code:d.property||last.choice.property_code||null};
    let sent=false;
    state.edit.replaceChildren(node('small','wc-note','Conferindo a correção…'));
    try{
      keepAnswer552(state,d,'queued');
      if(kind==='income'){
        const check=await rpc(state,'lts_browser_income_category_v183',incomeArgs(r));
        if(!check.editable||!check.token||check.current_category&&check.current_category!==last.choice.category)throw Error('changed');
        sent=true;
        const saved=await rpc(state,'lts_browser_income_category_v183',{...incomeArgs(r),p_category:selected.category,p_expected:check.token});
        if(saved.saved!==true)throw Error('unconfirmed');
      }else{
        const args={p_source_table:kind==='card'?'lts_open_finance_staging':r.source_table,
          p_source_ref:r.source_ref,p_expected_raw_hash:r.raw_hash||null};
        const before=await rpc(state,'lts_chat_classification_v553',{...args,p_action:'preview'});
        const choice=before.receipt;
        const sameChoice=choice&&choice.category===last.choice.category&&
          (choice.beneficiary||null)===(last.choice.beneficiary||null)&&
          (choice.property_code||null)===(last.choice.property_code||null);
        if(!sameChoice&&!context.expected)throw Error('changed');
        context.expected=context.expected||choice;
        keepAnswer552(state,d,'sending');sent=true;
        const saved=await rpc(state,'lts_chat_classification_v553',{...args,p_action:'correct',
          p_expected:context.expected,p_category:selected.category,p_beneficiary:selected.beneficiary,
          p_property_code:selected.property_code,p_request_id:context.requestId});
        if(saved.ok!==true||saved.source_ref!==r.source_ref||saved.receipt?.category!==selected.category||
          (saved.receipt.beneficiary||null)!==(selected.beneficiary||null))throw Error('unconfirmed');
      }
      if(!live(state))return;
      rememberDecision(state,{...last,choice:selected});
      window.LTSReviewOutbox552.receipt(window.LTSAccess552.owner(),d.item.key);
      state.draft=state.chosen=state.correction=null;state.edit.replaceChildren();state.choices.replaceChildren();
      bubble(state,'Corrigi '+nameOf(d.item)+' · '+money(r)+' para '+[display(selected.category),selected.beneficiary,selected.property_code].filter(Boolean).join(' · ')+'.');
      const next=state.items.find(item=>item.key===context.resumeKey)||state.items.find(item=>!state.deferred.has(item.key));
      if(next)await choose(state,next,'',null,true);
    }catch{
      if(!live(state))return;
      try{keepAnswer552(state,d,sent?'unconfirmed':'queued');}catch{}
      state.draft=d;state.chosen=d.item;
      bubble(state,'Não consegui confirmar a correção de '+nameOf(d.item)+' · '+money(r)+'. A resposta está guardada; confira a classificação antes de tentar de novo.');
      setDraft(state,d.item,'',selected);
    }finally{state.saving=false;}
    if(live(state))void refresh(state);
  }
  async function applySimilar(state){
    const last=state.lastDecision;
    if(!last){bubble(state,'Primeiro classifique uma compra para eu saber o que aplicar.');return;}
    const count=language.seriesCount(last.item);
    if(count>1){
      bubble(state,[display(last.choice.category),last.choice.beneficiary].filter(Boolean).join(' · ')+
        ' já vale para as '+count+' parcelas identificadas de '+nameOf(last.item)+'. Não criei regra para outras compras.');return;
    }
    // A shared merchant name is never evidence of a shared purchase. Offer a
    // bounded, visible set and require the owner's explicit confirmation.
    const candidates=state.items.filter(item=>item.kind===last.item.kind&&item.kind!=='due'&&
      clean(nameOf(item))===clean(nameOf(last.item))&&source(item.r)===source(last.item.r)&&
      !item.r.conflict&&!item.r.confirmed_exceptions?.length);
    if(!candidates.length){bubble(state,'Não há outras parcelas identificadas desta compra na fila. Qual compra você quer classificar igual?');return;}
    state.choices.replaceChildren();
    const box=node('div','wc-bulk-scope');
    box.append(node('p','wc-note','Aplicar '+display(last.choice.category)+' somente a estas '+candidates.length+' compras?'));
    for(const item of candidates)box.append(node('p','wc-info',nameOf(item)+' · '+detail(item)));
    box.append(button('Aplicar nestas '+candidates.length+' compras',()=>interact(state,async()=>{
      let confirmed=0;
      for(const item of candidates){
        if(!live(state))break;
        await choose(state,item,'',last.choice);
        if(!state.draft?.ready||state.draft.item.key!==item.key)break;
        await save(state);
        if(!state.saved.has(item.key))break;
        confirmed++;
      }
      bubble(state,'Confirmei '+confirmed+' de '+candidates.length+' compras deste conjunto. Nenhuma regra fixa foi criada.');
    }),'wc-primary'));
    state.choices.append(box);scrollEnd(state);
  }

  async function interact(state,fn) {
    if(!live(state) || state.busy || state.loading)return;
    state.busy=true;
    state.send.disabled=state.reload.disabled=true;
    state.send.textContent='Enviando…';state.dialog.setAttribute('aria-busy','true');
    try {await fn();}
    catch {bubble(state,'Não consegui conferir esse item. Atualize a conversa e tente de novo.');}
    finally{
      state.busy=false;
      state.send.disabled=state.reload.disabled=false;
      state.send.textContent='Enviar';state.dialog.removeAttribute('aria-busy');
    }
  }
  async function reply(state,text) {
    const word=clean(text);
    const intent=language.command(text),reload=intent==='refresh';
    const part=text.match(/^\s*(?:item\s+|#)?(\d+)(?:\s*[:.,)\-]\s*|\s+|$)(.*)$/i);
    const numbered=part&&state.items[Number(part[1])-1];
    if(!reload&&((state.reading&&!state.items.length)||
        (state.pending&&intent!=='skip'&&intent!=='correct'&&(!numbered||numbered===state.chosen)))){
      state.sub.textContent=state.pending?'Conferindo as opções…':'Conferindo as listas…';
      return;
    }
    state.input.value='';
    state.choices.replaceChildren();
    bubble(state,text,'user');
    if(reload){
      void refresh(state);return;
    }
    if(intent==='skip')return skip(state);
    if(intent==='bulk')return applySimilar(state);
    if(intent==='correct'&&state.lastDecision&&!state.correction&&!state.draft?.edited)return beginCorrection(state,text);
    if(intent==='cancel'){
      if(state.correction){
        const resume=state.correction.resumeKey;state.correction=state.draft=state.chosen=null;
        const next=state.items.find(item=>item.key===resume)||state.items.find(item=>!state.deferred.has(item.key));
        if(next)await choose(state,next,'',null,true);
        bubble(state,'Cancelei a correção. Mantive a classificação salva.');return;
      }
      if(state.draft)setDraft(state,state.chosen,'',{});
      bubble(state,'Tudo bem. Não fiz nenhuma alteração.');return;
    }
    if(intent==='confirm'){
      if(state.draft?.offeredSuggestion&&!state.draft.edited)
        return acceptSuggestion(state,state.draft,state.draft.offeredSuggestion);
      if(state.draft?.ready)return save(state);
      if(state.chosen?.kind==='due')return choose(state,state.chosen,text);
      bubble(state,'Não há uma sugestão pronta para este item. Qual opção você confirma?');
      if(state.draft)quickReplies(state,state.draft,state.draft.interpretation);
      return;
    }
    const item=part ? numbered : state.chosen || (state.items.length===1?state.items[0]:null);
    if(!item){
      bubble(state,state.items.length?'Indique um item da lista. Por exemplo, “1: alimentação”.':'Escreva “pendências” para atualizar a lista.');return;
    }
    const answer=part?part[2].trim():text;
    if(!part&&state.draft?.item===item){state.draft.edited=true;setDraft(state,item,answer);}
    else await choose(state,item,answer);
    if(state.draft?.item===item&&state.draft.ready&&state.draft.interpretation?.ready)return save(state);
  }

  async function push(state,toggle) {
    const b=state.push;
    if(!window.LTSWealthPush){b.closest('.wc-notice').hidden=true;return;}
    b.disabled=true;
    try{
      const status=await (toggle?window.LTSWealthPush.toggle():window.LTSWealthPush.status());
      if(!live(state))return;
      b.disabled=!!status.disabled;
      b.textContent=status.label;
      state.hint.textContent=status.hint||'';
      b.dataset.enabled=String(!!status.enabled);
    }catch{
      b.disabled=false;b.textContent='Consultar avisos';
      state.hint.textContent='Não consegui verificar os avisos. Tente novamente.';
      b.onclick=()=>push(state,false);
      return;
    }
    b.onclick=()=>push(state,true);
  }

  function makeDialog() {
    const dialog=node('dialog');
    dialog.id='wealthChat';
    // The mobile launcher's outer frame already excludes all four safe insets.
    try{dialog.toggleAttribute('data-inset',!!window.top.document.getElementById('appViewport'));}catch{}
    dialog.setAttribute('aria-labelledby','wealthChatTitle');
    const state={dialog,generation:boot().generation,items:[],data:{},saved:new Set(),failed:new Set(),deferred:new Set(),recent:[],lastDecision:restoredDecision(),epoch:0,pending:null,loading:false,busy:false,saving:false};
    const bar=node('div','wc-bar'),title=node('div','wc-data');
    const h=node('h2','','Chat do Wealth');
    h.id='wealthChatTitle';
    state.sub=node('span','','Pendências');
    title.append(h,state.sub);
    state.reload=button('Atualizar',()=>{if(!state.saving&&!state.busy)void refresh(state);});
    const close=button('×',()=>{if(!state.saving){state.wasOpen=false;dialog.close();}},'wc-close');
    close.setAttribute('aria-label','Fechar conversa');
    bar.append(title,state.reload,close);
    state.log=node('div','wc-log');
    state.log.setAttribute('aria-label','Conversa sobre pendências');
    const notice=node('div','wc-notice');
    state.push=button('Verificando avisos…',null);
    state.hint=node('small','wc-note');
    notice.append(state.push,state.hint);
    const history=node('details','wc-history'),past=node('div','wc-past');
    history.append(node('summary','','Conversas anteriores'),past);
    history.hidden=true;
    state.historyNote=node('small','wc-note');
    state.queue=node('div','wc-queue');
    state.log.append(history,state.historyNote,state.queue);
    state.log.setAttribute('aria-live','polite');
    state.edit=node('div','wc-edit');
    state.choices=node('div','wc-choices');
    state.log.append(state.edit,state.choices);
    const form=node('form','wc-form');
    state.input=node('input','wc-search');
    state.input.type='text';
    state.input.placeholder='Responda, corrija ou diga “pula”';
    state.input.oninput=()=>search(state,state.input.value);
    state.input.setAttribute('aria-label','Sua resposta');
    state.input.autocomplete='off';
    state.input.maxLength=350;
    state.send=node('button','wc-primary','Enviar');
    state.send.type='submit';
    form.append(state.input,state.send);
    form.onsubmit=e=>{
      e.preventDefault();
      const text=state.input.value.trim();
      if(text)interact(state,()=>reply(state,text));
      else{bubble(state,'Escreva uma resposta ou toque em uma sugestão.','assistant',false);state.input.focus();}
    };
    dialog.append(bar,notice,state.log,form);
    state.input.addEventListener('focus',fitChat);
    state.input.addEventListener('blur',()=>requestAnimationFrame(fitChat));
    dialog.addEventListener('cancel',e=>{if(state.saving)e.preventDefault();});
    dialog.addEventListener('close',()=>{
      if(!state.suspended&&!state.saving&&!dialog.open){
        state.wasOpen=false;state.epoch++;state.loading=state.reading=state.retrying=false;state.choices.replaceChildren();
        state.postponed=state.pending=state.draft=state.chosen=null;
        state.input.value='';state.edit.replaceChildren();
      }
    });
    state.chain=rpcAfterMount();
    async function rpcAfterMount(){
      await Promise.resolve();
      try{
        const entries=await rpc(state,'lts_chat_history_v529',{p_append:null});
        if(!Array.isArray(entries))throw Error('history');
        for(const row of entries){
          if(!['user','assistant'].includes(row.role)||typeof row.text!=='string')continue;
          const item=node('p',row.role==='user'?'wc-me':'wc-them',row.text);
          const time=new Date(row.at);
          if(Number.isFinite(time.getTime()))item.append(node('small','',time.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})));
          past.append(item);
        }
        history.hidden=!past.childElementCount;
      }catch{if(live(state))state.historyNote.textContent='Não consegui recuperar as conversas anteriores.';}
    }
    document.body.append(dialog);
    return state;
  }
  function openChat() {
    if (!signedIn()) {wanted=true;return;}
    wanted=false;
    if(active&&!live(active))reset();
    if(!active)active=makeDialog();
    if(active.dialog.open){
      if(active.busy||active.loading)return;
      if(active.input.value.trim()||active.draft?.edited){
        active.sub.textContent='Novo aviso. Atualize ao concluir.';
      }else refresh(active);
      return;
    }
    active.wasOpen=true;
    showChat();
    push(active,false);
    if(!active.busy)void refresh(active);
  }
  function reset() {
    if(active){active.dialog.close();active.dialog.remove();active=null;}
    launcher.remove();
  }
  window.addEventListener('lts:product-refresh-ready',()=>{
    if(active&&live(active)&&active.dialog.open&&!active.busy&&!active.saving&&!active.reading&&
       active.failed.has('expense')&&!active.draft&&!active.input.value.trim())void refresh(active);
  });
  const countBadge=node('span','wc-count');countBadge.dataset.ltsReviewCount='';launcher.append(countBadge);
  function paintCount(){const s=window.LTSReviewSnapshot556?.current;const label=s?String(s.counts.total):'…';if(countBadge.textContent!==label)countBadge.textContent=label;launcher.setAttribute('aria-label','Chat do Wealth'+(s?' · '+s.counts.total+' pendências':' · consultando pendências'));}
  window.addEventListener('lts:review-snapshot',paintCount);
  function mount() {
    // During product recalculation the dashboard may temporarily lose D.
    // Detach private DOM entirely, and only restore it for this same session.
    if(!signedIn()){
      if(active&&active.generation===boot().generation&&!boot().logout&&
         ['preparing','preparing-error'].includes(boot().phase)){
        if(!active.suspended){
          active.reopen=active.wasOpen||active.dialog.open;
          active.suspended=true;
          active.interrupted=active.saving;
          active.epoch++;
          active.reading=active.retrying=false;
          active.dialog.close();
          active.dialog.remove();
          launcher.remove();
        }
        return;
      }
      reset();return;
    }
    if(active&&!live(active))reset();
    if(active?.suspended){
      active.suspended=false;
      document.body.append(active.dialog);
      if(active.reopen){
        showChat();
        scrollEnd(active);
        if(active.saving||active.interrupted){
          active.pending=active.draft=active.chosen=null;
          active.edit.replaceChildren();
          active.interrupted=false;
          bubble(active,'A atualização interrompeu a conferência. Verifique a lista antes de confirmar novamente.','assistant',false);
        }else if(active.pending){
          // Only the option preview was interrupted. Resume the selected row,
          // never a write, and ignore the older preview if it arrives late.
          const {item,answer,restored}=active.pending;
          active.pending=null;
          void choose(active,item,answer,restored,true);
        }
        push(active,false);
        void refresh(active);
      }
    }
    if(!launcher.isConnected)LO.before(launcher);
    paintCount();if(window.LTSReviewSnapshot556&&!window.LTSReviewSnapshot556.current&&!window.LTSReviewSnapshot556.failure)void window.LTSReviewSnapshot556.read().catch(()=>{});
    if(wanted)openChat();
  }
  const observer=new MutationObserver(mount);
  function showChat(){
    const {dialog}=active;
    dialog.removeAttribute('data-keyboard');
    dialog.showModal();
    window.dispatchEvent(new Event('lts:chat-opened'));
    fitChat();
  }
  // Convert the keyboard's visible rectangle to local coordinates through both frames.
  // iOS can retain an old visualViewport offset after dismissal or an app switch.
  function fitChat(){
    if(!active?.dialog.open)return;
    const {dialog,input,log}=active;
    let start=0,end=innerHeight;
    if(!document.hidden&&document.activeElement===input){
      try{
        const v=window.top.visualViewport;
        const reduction=window.top.innerHeight-v?.height;
        if(v?.scale===1&&v.height>0&&reduction>80){
          let origin=0;
          for(let w=window;w!==window.top;w=w.parent){
            const frame=w.frameElement;
            origin+=frame.getBoundingClientRect().top+frame.clientTop;
          }
          const top=Math.max(0,Math.min(reduction,v.offsetTop))-origin;
          start=Math.max(0,Math.ceil(top));
          end=Math.min(innerHeight,Math.floor(top+v.height));
        }
      }catch{}
    }
    const keyboard=end>start&&(start>0||end<innerHeight);
    const wasOpen=dialog.hasAttribute('data-keyboard');
    if(!keyboard&&!wasOpen)return;
    const pinned=keyboard!==wasOpen||log.scrollHeight-log.clientHeight-log.scrollTop<12;
    dialog.toggleAttribute('data-keyboard',keyboard);
    dialog.style.setProperty('--wc-top',keyboard?start+'px':'');
    dialog.style.setProperty('--wc-height',keyboard?(end-start)+'px':'');
    if(pinned)alignQuestion();
  }
  function alignQuestion(){
    if(active?.dialog.open&&!active.expanded&&!active.log.querySelector('details[open]'))scrollEnd(active,true);
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&active?.dialog.open)active.input.blur();
    fitChat();
  });
  window.addEventListener('pageshow',fitChat);
  window.addEventListener('resize',()=>{fitChat();alignQuestion();});
  try{
    const viewport=window.top.visualViewport;
    viewport?.addEventListener('resize',fitChat);
    viewport?.addEventListener('scroll',fitChat);
  }catch{}
  observer.observe(document.body,{attributes:true,attributeFilter:['data-lts-boot-state']});
  observer.observe(N,{attributes:true,attributeFilter:['class']});
  observer.observe(LO,{attributes:true,attributeFilter:['class']});
  LO.addEventListener('click',()=>{wanted=false;reset();},true);
  S.auth.onAuthStateChange?.(event=>{if(event==='SIGNED_OUT'){wanted=false;reset();}});
  window.addEventListener('lts:open-chat',openChat);
  window.LTSWealthChat=Object.freeze({
    open:openChat,
    get keepDuringPreparation(){return !!active?.dialog.open&&live(active);},
    get requested(){return wanted || !!active?.dialog.open || !!(active?.suspended&&active.reopen);}
  });
  mount();
})();
