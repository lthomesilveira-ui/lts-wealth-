/* Chat inside the authenticated Wealth frame. Only a fresh, explicit
   confirmation may call the same decision writers used by Ações. */
(() => {
  'use strict';
  if (window.LTSWealthChat) return;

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
  const signedIn = () => typeof BOOT==='object' && BOOT.phase==='ready' && !BOOT.logout &&
    !!D && !N.classList.contains('hidden');
  const live = state => state === active && state.generation===BOOT.generation && signedIn();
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
  function scrollEnd(state) {
    if (live(state)) state.log.scrollTop = state.log.scrollHeight;
  }
  function bubble(state,text,role='assistant',persist=true) {
    if (!live(state)) return;
    const p=node('p',role==='user' ? 'wc-me' : 'wc-them',text);
    state.edit.before(p);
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
    const data=await rpc(state,names[kind],args);
    if (!Array.isArray(data.rows) || !Number.isInteger(data.row_count) || data.row_count<data.rows.length ||
        (data.offset!=null && data.offset!==offset)) throw Error('partial');
    if(kind==='expense'){
      // The expense reader also serves results without an explicit success flag.
      if(data.from!==args.p_from || data.to!==args.p_to || data.offset!==offset ||
          !Number.isInteger(data.matched_count) || data.matched_count>data.row_count ||
          data.rows.length>data.matched_count || data.rows.length>args.p_limit)throw Error('partial');
    }else if(data.ok!==true)throw Error('partial');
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
  function fillQueue(state,retrying=false) {
    const items=[],seen=new Set(),failed=[];
    for (const kind of ['card','income','expense']) {
      const d=state.data[kind];
      if (!d) {failed.push(labels[kind]);continue;}
      for(const r of d.rows) {
        if (!r || kind==='expense'&&overlaps(r,state.data.card))continue;
        const key=rowId(kind,r);
        if(seen.has(key))continue;
        seen.add(key);
        items.push({kind,r,key});
      }
    }
    const expenses=state.data.expense;
    if(expenses&&!Array.isArray(expenses.projection_decisions))failed.push(labels.due);
    for(const r of dueRows(expenses||{})){
      const key=rowId('due',r);
      if(!seen.has(key)){items.push({kind:'due',r,key});seen.add(key);}
    }
    state.items=items;
    const area=state.queue;
    area.replaceChildren();
    if(failed.length)area.append(node('p','wc-warning','Consulta parcial. Não consegui verificar '+failed.join(', ')+
      (retrying?'. Vou tentar novamente.':'. Toque em Atualizar para tentar de novo.')));
    const extra=Object.values(state.data).some(d=>d?.next_offset!=null || d && d.row_count>d.rows.length);
    if(!items.length && !failed.length && !extra)area.append(node('p','wc-them','Nenhuma classificação ou previsão em aberto nessas listas.'));
    if(items.length) {
      area.append(node('p','wc-them',items.length===1?'Tenho uma pendência para você revisar.':'Toque em um item ou responda com o número e a classificação.'));
      items.forEach((item,i)=>{
        const b=button('',()=>interact(state,()=>choose(state,item,'')),'wc-item');
        b.disabled=retrying;
        const text=node('span','wc-data');
        text.append(node('strong','',nameOf(item)),node('span','wc-info',detail(item)));
        const prompt=promptFor(item),suggestion=suggested(item);
        if(prompt)text.append(node('span','wc-note',prompt));
        if(suggestion){
          const note=item.kind==='card'&&orderHint(item.r)?orderNote(item.r):'';
          text.append(node('span','wc-suggest','Sugestão · '+suggestion+(note?' · '+note:'')));
        }
        b.append(node('span','wc-index',i+1),text,node('span','wc-chevron','›'));
        area.append(b);
      });
    }
    if(extra)area.append(node('small','wc-note','Mostro os primeiros itens de cada lista. As demais páginas estão em Ações.'));
    area.append(button('Ver todas as ações',()=>goActions(state),'wc-link'));
    state.sub.textContent=retrying?'Tentando novamente…':failed.length?'Consulta parcial':'Atualizado às '+new Date().toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'});
  }
  function goActions(state) {
    if (!live(state)||state.saving) return;
    state.dialog.close();
    V='Atualizações';renderNav();render();
    const box=document.querySelector('details[data-section="decisions"]');
    if(box){box.open=true;box.scrollIntoView({block:'start'});}
  }
  async function refresh(state) {
    if (!live(state) || state.loading) return;
    state.loading=true;
    const epoch=++state.epoch, current=()=>live(state)&&state.dialog.open&&state.epoch===epoch;
    const draft=state.draft;
    if(draft)state.pending={
      item:draft.item,category:draft.category,beneficiary:draft.beneficiary,property_code:draft.property
    };
    state.draft=state.chosen=null;
    state.edit.replaceChildren();
    state.send.disabled=state.reload.disabled=true;
    state.sub.textContent='Conferindo as listas…';
    state.queue.replaceChildren(node('p','wc-them','Buscando as pendências em Ações…'));
    // Requery only missing lists, once. No writer, history call or confirmation
    // runs inside this loop. A closed chat or another session cancels the retry.
    try{
      const retry=[];
      async function read(kind,first) {
        try{
          const result=await queue(state,kind);
          if(!current())return;
          state.data[kind]=result;
          if(first&&kind==='expense'&&!Array.isArray(result.projection_decisions))retry.push(kind);
        }catch(error){
          if(!current())return;
          if(first)state.data[kind]=null;
          const transient=['40001','55000','57014'].includes(error?.code);
          const status=Number(error?.status);
          if(first&&![401,403].includes(status)&&
            (!status||status>=500||[408,429].includes(status)||transient))retry.push(kind);
        }
      }
      window.__LTS_V227_TRANSPORT?.clearReviewCache?.();
      await Promise.all(Object.keys(names).map(kind=>read(kind,true)));
      if(!current())return;
      if(retry.length&&document.visibilityState!=='hidden'){
        fillQueue(state,true);
        await new Promise(resolve=>setTimeout(resolve,900));
        if(!current())return;
        if(document.visibilityState!=='hidden'){
          window.__LTS_V227_TRANSPORT?.clearReviewCache?.();
          await Promise.all(retry.map(kind=>read(kind,false)));
          if(!current())return;
        }
      }
      fillQueue(state);
      state.log.scrollTop=0;
      // A remembered draft contains fields, never an instruction to save.
      // Rebuild it with current options and a fresh token for the same source.
      const pending=state.pending;
      if(!pending||!state.data[pending.item.kind])return;
      const previous=pending.item;
      const candidates=state.items.filter(x=>x.key===previous.key);
      state.pending=null;
      if(candidates.length===1&&fingerprint(previous.kind,candidates[0].r)===fingerprint(previous.kind,previous.r)){
        try{await choose(state,candidates[0],'',pending);}
        catch{if(current())state.pending=pending;}
      }
    }finally{
      if(live(state)&&state.epoch===epoch){
        state.loading=false;
        state.send.disabled=state.reload.disabled=state.busy;
      }
    }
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
  async function categories(source) {
    let catalog;
    try{catalog=await window.LTSCategoryRegistry?.get();}catch{}
    const items=options(catalog?.categories?.length ? catalog.categories : source);
    return items.map(o=>({...o,label:display(o.label),aliases:new Set(Object.entries(catalog?.aliases||{})
      .filter(([,value])=>value===o.value).map(([alias])=>clean(alias)))}));
  }
  function setDraft(state,item,proposed,restored) {
    const {kind,r}=item, draft=state.draft;
    if(!draft || draft.item!==item)return;
    const body=state.edit;
    body.replaceChildren();
    const head=node('div','wc-recap');
    head.append(node('strong','',nameOf(item)),node('span','wc-info',detail(item)));
    if(r.series_size>1)head.append(node('span','wc-note',promptFor(item)));
    body.append(head);
    let text=clean(proposed).replace(/^(e |foi |era |classificar |lancar |colocar |categoria |para |como )+/,'');
    const persons=draft.people.map(o=>({...o,word:[clean(o.label),clean(o.value)]
      .find(key=>key&&(' '+text+' ').includes(' '+key+' '))})).filter(o=>o.word);
    const person=persons.length===1 ? persons[0] : null;
    if(person)text=(' '+text+' ').replace(' '+person.word+' ',' ').trim().replace(/ (do|da|de|para)$/,'');
    const category=matchChoice(draft.categories,text) || (person&&!text ? draft.category : '');
    const property=matchChoice(draft.homes,text);
    const rejected=proposed && ((!category&&!property&&text) || persons.length>1 || (!person&&!category&&!property));
    if(rejected)bubble(state,'Não consegui identificar uma única opção. Escolha abaixo antes de confirmar.');
    const controls={};
    function picker(key,title,choices,value) {
      const label=node('label','',title),select=node('select');
      select.name=key;
      select.append(new Option('Selecione…',''));
      for(const o of choices)select.append(new Option(o.label,o.value));
      select.value=value || '';
      controls[key]=select;
      label.append(select);
      body.append(label);
      select.onchange=update;
    }
    const suggestion=restored||(!proposed&&suggested(item)?r.suggestion:null);
    if(draft.needCategory)picker('category','Classificação',draft.categories,rejected?'':category||window.LTSCategoryRegistry?.canonical?.(suggestion?.category)||suggestion?.category);
    if(draft.people.length)picker('beneficiary',draft.needPerson?'Pessoa':'Pessoa ou contexto',draft.people,rejected?'':person?.value||suggestion?.beneficiary);
    if(draft.homes.length)picker('property','Imóvel',draft.homes,property||suggestion?.property_code);
    const foot=node('div','wc-actions');
    const cancel=button('Cancelar',()=>cancelDraft(state));
    const confirm=button('Confirmar',()=>interact(state,()=>save(state)),'wc-primary');
    const note=node('small','wc-note');
    function update() {
      draft.category=controls.category?.value||null;
      draft.beneficiary=controls.beneficiary?.value||null;
      draft.property=controls.property?.value||null;
      const needsPerson=draft.needPerson || draft.people.length && /^(saude|educacao|vestuario)$/.test(clean(draft.category))&&!r.beneficiary;
      const missing=draft.needCategory&&!draft.category || draft.homes.length&&!draft.property ||
        needsPerson&&!draft.beneficiary;
      confirm.disabled=!!missing || !(draft.category||draft.beneficiary||draft.property);
      draft.ready=!confirm.disabled;
      const summary=Object.values(controls).filter(s=>s.value).map(s=>s.selectedOptions[0].textContent).join(' · ');
      note.textContent=draft.ready?'Confirma '+summary+'?':needsPerson&&!draft.beneficiary?'Para quem foi? Selecione ou escreva o nome.':'Complete a classificação antes de confirmar.';
    }
    foot.append(cancel,confirm);
    body.append(note,foot);
    update();
    scrollEnd(state);
  }
  function cancelDraft(state) {
    if (state.busy || !live(state))return;
    state.edit.replaceChildren();state.chosen=state.draft=null;
    bubble(state,'Tudo bem. Não fiz nenhuma alteração.');
  }
  async function choose(state,item,answer,restored) {
    if(!state.items.includes(item))return;
    const {kind,r}=item;
    state.pending=state.draft=null;
    state.chosen=item;
    state.edit.replaceChildren();
    if(kind==='due'){
      const keep=/^(aguardar|ainda vai entrar|vai entrar|vai sair|manter|ainda nao|nao entrou|paguei|ja paguei|ja entrou|ja caiu|sim|confirmo)$/.test(clean(answer));
      bubble(state,keep?'A previsão continua em aberto até o banco confirmar. Não alterei o saldo.':nameOf(item)+' · '+detail(item)+'\n'+promptFor(item)+' Para ajustar data ou classificação, revise a previsão no Fluxo.');
      const edit=button('Revisar previsão',()=>interact(state,async()=>{
        const now=await queue(state,'expense');
        const found=dueRows(now).find(x=>fingerprint('due',x)===fingerprint('due',r));
        if(!found)return changed(state);
        state.dialog.close();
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
      bubble(state,'Este item exige uma revisão mais detalhada. Abra Ações para conferir antes de alterar.');
      state.edit.append(button('Abrir Ações',()=>goActions(state),'wc-primary'));scrollEnd(state);return;
    }
    const d=state.data[kind];
    const draft={item,needPerson:r.question_kind==='person',needCategory:!['property','person'].includes(r.question_kind),
      categories:[],people:[],homes:[]};
    if(kind==='income'){
      const check=await rpc(state,'lts_browser_income_category_v183',incomeArgs(r));
      if(!check.editable || !check.token || !check.options?.length)return changed(state);
      draft.categories=options(check.options);draft.token=check.token;
    }else{
      if(draft.needCategory)draft.categories=await categories(d.category_options);
      if(kind==='card')draft.people=options(window.__LTS_V312_CARD_REVIEW?.people);
      else if(r.question_kind==='property')draft.homes=options(d.property_options);
      else if(r.question_kind!=='property_purpose')draft.people=options(d.beneficiary_options);
    }
    if(!live(state)||!state.dialog.open)return;
    if(draft.needCategory&&!draft.categories.length || (draft.needPerson||kind==='card')&&!draft.people.length || r.question_kind==='property'&&!draft.homes.length){
      bubble(state,'Não consegui consultar as opções deste item. Veja a lista em Ações.');return;
    }
    state.draft=draft;
    if(!answer&&!restored){
      const evidence=kind==='card'&&orderHint(r)?orderNote(r)||'A sugestão considera os itens deste pedido.':'';
      bubble(state,'Revise a classificação de '+nameOf(item)+'. '+(evidence||'Você também pode digitar sua resposta.'));
    }
    setDraft(state,item,answer,restored);
  }

  async function changed(state) {
    state.pending=state.draft=state.chosen=null;
    bubble(state,'A lista mudou. Confira os itens atualizados e escolha novamente. Não gravei a resposta.');
    await refresh(state);
  }
  async function save(state) {
    const d=state.draft;
    if(!live(state)||state.saving||!d?.ready)return;
    state.saving=true;
    const {kind,r}=d.item;
    const category=d.category, beneficiary=d.beneficiary;
    const who=[display(category||r.category),beneficiary,d.property].filter(Boolean).join(' · ');
    state.edit.replaceChildren(node('small','wc-note','Conferindo a pendência…'));
    try {
      // Revalidate exact purchase (including installments), never a list index,
      // merchant name or text from a previous session. Do not resubmit on a timeout.
      window.__LTS_V227_TRANSPORT?.clearReviewCache?.();
      const latest=await queue(state,kind);
      const matches=latest.rows.filter(row=>rowId(kind,row)===d.item.key);
      if(matches.length!==1 || fingerprint(kind,matches[0])!==fingerprint(kind,r))return await changed(state);
      if(kind==='expense' && r.source_table==='lts_open_finance_staging' && r.question_kind==='classification'
         && overlaps(r,await queue(state,'card')))return await changed(state);
      if(!live(state))return;
      state.draft=state.chosen=null;
      state.edit.replaceChildren(node('small','wc-note','Salvando a classificação…'));
      if(kind==='card'){
        const saved=await window.__LTS_V312_CARD_REVIEW.commit(r,category,beneficiary);
        if(!saved)throw Error('unconfirmed');
      }else if(kind==='income'){
        const result=await rpc(state,'lts_browser_income_category_v183',{...incomeArgs(r),p_category:category,p_expected:d.token});
        if(!result.saved)throw Error('unconfirmed');
        window.__LTS_V227_TRANSPORT?.invalidate?.();
        const m=window.__LTS_V175_STATE?.monthly;
        if(m){m.token=(m.token||0)+1;m.data=null;m.key='';m.loading=false;}
        window.dispatchEvent(new CustomEvent('lts:income-classified',{detail:{event:r,category}}));
      }else{
        const review=window.__LTS_V181_STATE?.review;
        if(review?.saving)throw Error('busy');
        await rpc(state,'lts_browser_expense_review_decision_v229',{p_source_table:r.source_table,
          p_source_ref:r.source_ref,p_category_label:category,p_beneficiary:beneficiary,p_property_code:d.property});
        window.dispatchEvent(new CustomEvent('lts:expense-classified',{detail:{...r,category:category||r.category,beneficiary:beneficiary||r.beneficiary}}));
        if(review)review.drafts.delete(String(r.key));
        window.__LTS_V227_TRANSPORT?.invalidate?.();
        if(category && r.source_table==='lts_open_finance_staging' && r.question_kind==='classification')
          window.dispatchEvent(new CustomEvent('lts:card-classified',{detail:{sourceRef:r.source_ref}}));
        else window.__LTS_V181_REGRESSION_CLOSURE?.refreshReview();
      }
      if(!live(state))return;
      bubble(state,'Classificação salva. '+nameOf(d.item)+' · '+who+'.');
    } catch {
      const sent=!state.draft;
      state.draft=d;
      bubble(state,sent?'Não consegui confirmar a gravação. Confira se o item continua pendente antes de confirmar de novo.':
        'Não consegui conferir a pendência. A classificação não foi enviada.');
    } finally {
      state.saving=false;
    }
    await refresh(state);
    scrollEnd(state);
  }

  async function interact(state,fn) {
    if(!live(state) || state.busy || state.loading)return;
    state.busy=true;
    state.send.disabled=state.reload.disabled=true;
    try {await fn();}
    catch {bubble(state,'Não consegui conferir esse item. Atualize a conversa e tente de novo.');}
    finally{
      state.busy=false;
      state.send.disabled=state.reload.disabled=false;
    }
  }
  async function reply(state,text) {
    state.input.value='';
    const word=clean(text);
    bubble(state,text,'user');
    if(['pendencias','atualizar','resumo','listar','ver pendencias'].includes(word)){
      await refresh(state);state.log.scrollTop=0;return;
    }
    if(['nao','cancelar','cancela','desistir'].includes(word)){
      state.pending=state.draft=state.chosen=null;state.edit.replaceChildren();
      bubble(state,'Tudo bem. Não fiz nenhuma alteração.');return;
    }
    if(['sim','confirmo','confirmar','pode confirmar','ok','correto'].includes(word)){
      if(state.draft?.ready)return save(state);
      if(state.chosen?.kind==='due')return choose(state,state.chosen,text);
      bubble(state,'Primeiro escolha o item e confira a classificação.');return;
    }
    const part=text.match(/^\s*(?:item\s+|#)?(\d+)(?:\s*[:.,)\-]\s*|\s+|$)(.*)$/i);
    const item=part ? state.items[Number(part[1])-1] : state.chosen || (state.items.length===1?state.items[0]:null);
    if(!item){
      bubble(state,state.items.length?'Indique um item da lista. Por exemplo, “1: alimentação”.':'Escreva “pendências” para atualizar a lista.');return;
    }
    const answer=part?part[2].trim():text;
    if(!part&&state.draft?.item===item)return setDraft(state,item,answer);
    await choose(state,item,answer);
  }

  async function push(state,toggle) {
    const b=state.push;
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
    dialog.setAttribute('aria-labelledby','wealthChatTitle');
    const state={dialog,generation:BOOT.generation,items:[],data:{},epoch:0,pending:null,loading:false,busy:false,saving:false};
    const bar=node('div','wc-bar'),title=node('div','wc-data');
    const h=node('h2','','Chat do Wealth');
    h.id='wealthChatTitle';
    state.sub=node('span','','Pendências');
    title.append(h,state.sub);
    state.reload=button('Atualizar',()=>interact(state,async()=>{await refresh(state);state.log.scrollTop=0;}));
    const close=button('×',()=>{if(!state.saving)dialog.close();},'wc-close');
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
    state.log.append(state.edit);
    const form=node('form','wc-form');
    state.input=node('input');
    state.input.type='text';
    state.input.placeholder='Digite sua resposta';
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
    };
    dialog.append(bar,notice,state.log,form);
    dialog.addEventListener('cancel',e=>{if(state.saving)e.preventDefault();});
    dialog.addEventListener('close',()=>{
      if(!state.saving&&!dialog.open){
        state.epoch++;state.loading=false;
        state.pending=state.draft=state.chosen=null;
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
      if(active.draft||active.chosen||active.input.value.trim()){
        active.sub.textContent='Novo aviso. Atualize ao concluir.';
      }else refresh(active);
      return;
    }
    active.dialog.showModal();
    push(active,false);
    if(!active.busy)refresh(active);
  }
  function reset() {
    if(active){active.dialog.close();active.dialog.remove();active=null;}
    launcher.remove();
  }
  function mount() {
    if(!signedIn()){reset();return;}
    if(active&&!live(active))reset();
    if(!launcher.isConnected)LO.before(launcher);
    if(wanted)openChat();
  }
  const observer=new MutationObserver(mount);
  // iOS changes the visible area, not the nested frame height, on keyboard open.
  try{
    const viewport=window.top.visualViewport;
    const fit=()=>{
      const dialog=active?.dialog;
      if(!dialog?.open||!viewport||viewport.scale!==1)return;
      dialog.style.setProperty('--wc-height',Math.round(Math.min(innerHeight,viewport.height))+'px');
      dialog.style.setProperty('--wc-top',Math.max(0,Math.round(viewport.offsetTop))+'px');
    };
    viewport?.addEventListener('resize',fit);
    viewport?.addEventListener('scroll',fit);
  }catch{}
  observer.observe(document.body,{attributes:true,attributeFilter:['data-lts-boot-state']});
  observer.observe(N,{attributes:true,attributeFilter:['class']});
  LO.addEventListener('click',()=>{wanted=false;reset();},true);
  S.auth.onAuthStateChange?.(event=>{if(event==='SIGNED_OUT'){wanted=false;reset();}});
  window.addEventListener('lts:open-chat',openChat);
  window.LTSWealthChat=Object.freeze({open:openChat});
  mount();
})();
