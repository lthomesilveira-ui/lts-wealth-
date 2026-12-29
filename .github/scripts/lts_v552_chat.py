from pathlib import Path
p=Path(__file__).resolve().parents[2]/'releases/v552/wealth-chat.js'
s=p.read_text()
anchor='  function dueRows(data) {'
addition=r'''
  function keepAnswer552(state,d,phase){
    const owner=window.LTSAccess552?.owner();
    const store=window.LTSReviewOutbox552;
    if(!owner||!store)throw Error('Não foi possível guardar a resposta neste aparelho.');
    const choice={category:d.category||null,beneficiary:d.beneficiary||null,property_code:d.property||null};
    if(!Object.values(choice).some(Boolean))return null;
    const prior=store.list(owner).find(j=>j.key===d.item.key);
    return store.put(owner,{key:d.item.key,item:d.item,proof:fingerprint(d.item.kind,d.item.r),choice,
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
'''
assert s.count(anchor)==1
s=s.replace(anchor,addition+'\n'+anchor)
anchor='    const area=state.queue;\n    area.replaceChildren();'
assert s.count(anchor)==1
s=s.replace(anchor,anchor+'\n    savedAnswers552(state,area);')
anchor="      draft.ready=!confirm.disabled;"
assert s.count(anchor)==1
s=s.replace(anchor,anchor+"\n      try{keepAnswer552(state,draft);}catch{state.historyNote.textContent='Não foi possível guardar a resposta neste aparelho. Mantenha esta conversa aberta e tente novamente.';}")
anchor="    try {\n      // Revalidate exact purchase"
assert s.count(anchor)==1
s=s.replace(anchor,"    try {\n      keepAnswer552(state,d,'queued');\n      // Revalidate exact purchase")
anchor="      state.draft=state.chosen=null;\n      state.edit.replaceChildren(node('small','wc-note','Salvando a classificação…'));"
assert s.count(anchor)==1
s=s.replace(anchor,"      keepAnswer552(state,d,'sending');\n"+anchor)
anchor='      state.saved.add(d.item.key);'
assert s.count(anchor)==1
s=s.replace(anchor,anchor+"\n      try{window.LTSReviewOutbox552.receipt(window.LTSAccess552.owner(),d.item.key);}catch{state.historyNote.textContent='Classificação confirmada. Não foi possível limpar a resposta guardada neste aparelho.';}")
anchor="      bubble(state,sent?'Não consegui confirmar a gravação. Confira se o item continua pendente antes de confirmar de novo.':\n        'Não consegui conferir a pendência. A classificação não foi enviada.');"
assert s.count(anchor)==1
s=s.replace(anchor,"      try{keepAnswer552(state,d,sent?'unconfirmed':'queued');}catch{}\n      bubble(state,nameOf(d.item)+' · '+detail(d.item)+': '+(sent?'Não consegui confirmar a gravação. A resposta está guardada; confira a pendência antes de confirmar novamente.':\n        'Não consegui conferir a pendência. A classificação não foi enviada. Mantive a resposta; tente novamente.'));")
p.write_text(s)
print('Prepared durable, source-specific review answers and actionable item errors.')
