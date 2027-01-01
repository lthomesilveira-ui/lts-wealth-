/* Portuguese review intents. Every returned value comes from the supplied catalog.
   This module does not access accounts, send answers, or create classifications. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LTSChatLanguage553=api;})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const words=value=>normalize(value).split(' ').filter(Boolean);
  const singular=word=>word.endsWith('oes')?word.slice(0,-3)+'ao':word.endsWith('ns')?word.slice(0,-2)+'m':
    word.length>4&&word.endsWith('ais')?word.slice(0,-3)+'al':word.length>4&&word.endsWith('eis')?word.slice(0,-3)+'el':
    word.length>4&&word.endsWith('s')?word.slice(0,-1):word;
  const key=value=>words(value).map(singular).join(' ');
  const values=items=>(Array.isArray(items)?items:[]).map(x=>typeof x==='string'?{value:x,label:x}:x).filter(x=>x&&typeof x.value==='string'&&x.value);
  const phrases=option=>[option.value,option.label,...(option.aliases||[])].filter(Boolean);
  const grammar=new Set(words('essa esta esse este essas estas esses estes a o as os isso isto compra compras despesa despesas gasto gastos pagamento pagamentos lancamento lancamentos item itens foi e era sao sendo trata se de do da dos das para pra por um uma como em com categoria classificacao classifica classificar classifique lancar lanca lance colocar coloca coloque pode ser favor pfv pf mesmo aqui entao agora nesse nesta nessa no na nos nas'));
  const synonyms=[
    ['Presentes',['presente','presentes','lembranca','lembrancas','lembrancinha','lembrancinhas']],
    ['Restaurantes',['restaurante','restaurantes','comer fora','refeicao fora','refeicoes fora']],
    ['Saúde',['saude','medico','medica','consulta','consultas','tratamento','fisioterapia']],
    ['Vestuário',['vestuario','roupa','roupas','vestimenta','vestimentas']],
    ['Educação',['educacao','escola','escolar','mensalidade escolar']],
    ['Brinquedos e presentes',['brinquedo','brinquedos']],
    ['Assinaturas',['assinatura','assinaturas']],
    ['Supermercado',['supermercado','supermercados']],
    ['Transporte',['transporte','transportes']],
    ['Medicamentos',['medicamento','medicamentos','remedio','remedios']]
  ];
  const contains=(text,phrase)=>(' '+text+' ').includes(' '+phrase+' ');
  function command(value){
    const text=normalize(value);
    if(/^(pula|pular|pule|depois|deixa para depois|deixar para depois|proximo|proxima)$/.test(text))return 'skip';
    if(/^(todas assim|todos assim|aplica em todas|aplicar em todas|aplica em todos|aplicar em todos|todas iguais|todos iguais)$/.test(text))return 'bulk';
    if(/^(nao|cancelar|cancela|desistir)$/.test(text))return 'cancel';
    if(/^(sim|sim aceito|sim pode ser|sim pode aceitar|sim esta certo|aceito|aceitar|aceito a sugestao|aceitar a sugestao|aceitar sugestao|pode aceitar|pode classificar|pode aplicar|confirmo|confirmar|pode confirmar|ok|okay|ok pode aceitar|correto|certo|esta certo|ta certo|isso|isso mesmo|de acordo|pode ser)$/.test(text))return 'confirm';
    if(/^(pendencias|atualizar|resumo|listar|ver pendencias)$/.test(text))return 'refresh';
    if(/^(nao\b|corrig[ea]\b|corrija\b|corrigir\b|troca\b|troque\b|muda\b|mude\b|altera\b|altere\b|na verdade\b)/.test(text))return 'correct';
    return 'classify';
  }
  function correctionText(value){
    let text=normalize(value);
    const last=text.match(/^nao (?:foi|era|e) .+? (?:foi|era|e|mas) (.+)$/);
    if(last)return last[1];
    return text.replace(/^(?:nao\s*|corrig[ea]\s*|corrija\s*|corrigir\s*|troca\s*|troque\s*|muda\s*|mude\s*|altera\s*|altere\s*|na verdade\s*)/,'').replace(/^(?:a (?:anterior|ultima)|o (?:anterior|ultimo)|a classificacao|para|por)\s+/g,'');
  }
  function candidates(text,catalog){
    const opts=values(catalog),target=key(text);
    if(!target)return [];
    let found=opts.filter(o=>phrases(o).some(p=>key(p)===target));
    if(found.length)return found;
    const aliasTargets=[];
    for(const [canonical,aliases]of synonyms){
      if(!aliases.some(a=>key(a)===target))continue;
      aliasTargets.push(...opts.filter(o=>key(o.value)===key(canonical)));
    }
    if(aliasTargets.length)return [...new Map(aliasTargets.map(o=>[o.value,o])).values()];
    found=opts.filter(o=>phrases(o).some(p=>{
      const required=words(p).filter(w=>!grammar.has(w)).map(singular);
      return required.length&&required.every(w=>words(text).map(singular).includes(w));
    }));
    // A named category is stronger than a longer category containing that word.
    // For example, "presentes" selects Presentes, never Brinquedos e presentes.
    const exactWords=found.filter(o=>phrases(o).some(p=>key(words(p).filter(w=>!grammar.has(w)).join(' '))===target));
    return exactWords.length?exactWords:found;
  }
  function interpret(value,context={}){
    const intent=command(value);
    if(!['classify','correct'].includes(intent))return {intent};
    const original=normalize(intent==='correct'?correctionText(value):value);
    const categories=values(context.categories),people=values(context.people),homes=values(context.homes);
    let text=original;
    const persons=people.filter(p=>phrases(p).some(n=>contains(text,normalize(n))));
    const owner=people.find(p=>normalize(p.value)==='lucas');
    if(owner&&/\b(minha|meu|mim)\b/.test(text)&&!persons.includes(owner))persons.push(owner);
    for(const p of persons)for(const n of phrases(p))text=(' '+text+' ').split(' '+normalize(n)+' ').join(' ').trim();
    text=text.replace(/\b(minha|meu|mim)\b/g,' ');
    const residual=words(text).filter(w=>!grammar.has(w)).join(' ');
    const found=candidates(residual,categories);
    const property=candidates(residual,homes);
    let category=found.length===1?found[0].value:null;
    if(!category&&persons.length===1&&!residual)category=context.category||(!context.needCategory?context.existingCategory:null)||null;
    const beneficiary=persons.length===1?persons[0].value:null;
    const effectivePerson=beneficiary||context.beneficiary||context.existingBeneficiary||null;
    const rowNeedsPerson=context.needPerson&&(!category||normalize(category)===normalize(context.existingCategory));
    const needsPerson=Boolean(rowNeedsPerson||(people.length&&/^(saude|educacao|vestuario)$/.test(normalize(category||context.existingCategory))&&!context.existingBeneficiary));
    const uncertain=/\b(talvez|acho|possivelmente|ou|nao sei|nao lembro|pode ser)\b/.test(original);
    const recipient=original.match(/\b(?:para|pra|do|da|de)\s+([a-z][a-z ]*)$/)?.[1];
    const unknownRecipient=Boolean(category&&normalize(category)==='presentes'&&recipient&&!persons.length&&
      !/^(natal|aniversario|casamento|lembranca|fim de ano)$/.test(recipient)&&!candidates(recipient,categories).length);
    let ask=null,choices=[];
    if(persons.length>1){ask='Foi de quem?';choices=persons;}
    else if(found.length>1){ask='Qual destas classificações?';choices=found;}
    else if(uncertain){ask='Qual opção você confirma?';choices=found;}
    else if(needsPerson&&!effectivePerson||unknownRecipient){ask=(normalize(category||context.existingCategory)==='saude'?'Saúde de quem?':normalize(category)==='presentes'?'Presentes para quem?':'Para quem foi?');choices=people;}
    else if(context.needCategory!==false&&!category&&!property.length){ask='Qual foi a finalidade?';choices=found;}
    else if(homes.length&&property.length!==1&&!context.property){ask='Qual é o imóvel?';choices=homes;}
    const ready=!ask&&Boolean(category||beneficiary||property.length===1)&&(!needsPerson||effectivePerson);
    return {intent,category,beneficiary,property:property.length===1?property[0].value:null,
      ready:Boolean(ready),ask,choices,candidates:found,needsPerson,uncertain,recognized:Boolean(category||beneficiary||property.length)};
  }
  function suggestions(item,catalog,recent=[]){
    const opts=values(catalog),out=[];
    const add=value=>{const option=opts.find(o=>o.value===value||normalize(o.label)===normalize(value));if(option&&!out.includes(option))out.push(option);};
    const r=item?.r||item||{},hint=r.suggestion;
    if(!r.conflict&&!r.confirmed_exceptions?.length&&hint?.category)add(hint.category);
    const name=normalize(r.description||'');
    if(/\b(ri happy|brinquedo|toy|oar com de brinq)\b/.test(name)){add('Presentes');add('Brinquedos e presentes');}
    if(/\b(farmacia|drogaria|raia|consulta|clinica|hospital)\b/.test(name))add('Saúde');
    if(/\b(restaurante|restaurant|ifood|truck|lanchonete)\b/.test(name))add('Restaurantes');
    if(/\b(shopee|mercado livre|mercadolivre)\b/.test(name)){add('Presentes');add('Vestuário');add('Brinquedos e presentes');}
    for(const c of recent)add(c);
    if(!out.length)for(const c of ['Presentes','Restaurantes','Saúde','Vestuário','Educação'])add(c);
    return out.slice(0,5);
  }
  function seriesCount(item){
    const r=item?.r||{};
    if(item?.kind!=='card'||r.conflict||r.confirmed_exceptions?.length)return 1;
    return Number.isInteger(r.series_size)&&r.series_size>1&&Array.isArray(r.source_refs)&&r.source_refs.includes(r.source_ref)&&
      new Set(r.source_refs).size===r.series_size&&r.source_refs.length===r.series_size?r.series_size:1;
  }
  function merchantEvidence(item){
    const name=normalize(item?.r?.description||'');
    return /\bri happy\b/.test(name)?{label:'Loja de brinquedos · site oficial',url:'https://www.rihappy.com.br/',checked:'2026-12-30'}:null;
  }
  return Object.freeze({normalize,key,command,correctionText,interpret,candidates,suggestions,seriesCount,merchantEvidence});
});
