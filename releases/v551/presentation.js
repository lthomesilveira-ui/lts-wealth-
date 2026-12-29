/* Read-only views. Existing financial responses and projection code are untouched. */
(function(){
 'use strict';if(window.__LTS_ROOT_551)return;
 const M=window.LTSRoot551,state={pending:0,sequence:0,flow:null,range:null,error:false,completedAt:null,goal:{monthlyIncome:'100000',targetAge:'55',age:'',capital:'',withdrawal:'',realReturn:''}};
 const money=v=>M.number(v)===null?'Indisponível':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v);
 const date=v=>M.day(v)?M.day(v).split('-').reverse().join('/'):'Data não informada';
 const percent=v=>new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(v)+'%';
 const text=(n,v)=>{if(n&&n.textContent!==String(v))n.textContent=String(v);};
 const el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;};
 function current(){return M.cash(D);}
 function flowReady(){return !FLOWLOADING&&!state.pending&&!state.error&&FLOWQ&&FLOWQ===state.flow&&state.range===String(FLOWFROM)+'|'+String(FLOWTO);}
 function summary(){return flowReady()?M.flowSummary(FLOWQ,FLOWFROM,FLOWTO):{status:FLOWLOADING||state.pending?'loading':'missing',from:FLOWFROM,to:FLOWTO};}
 function row(label,value,sub,total){return '<div class="root551-cash-row'+(total?' total':'')+'"><span>'+esc(label)+(sub?'<small>'+esc(sub)+'</small>':'')+'</span><strong>'+money(value)+'</strong></div>';}
 function cashHTML(c,showLayers){
  let html='<div class="root551-cash-rows">'+row('Contas bancárias',c.bank,'Posição recebida dos bancos')+row('Cofrinho e aplicações D+0/D+1',c.d0,'Somadas uma vez, fora do saldo das contas')+row('Contas + aplicações',c.total,'',true);
  if(showLayers)html+=row('RSU vested no Patrimônio',c.d3,'Separada das contas e do Cofrinho')+row('Liquidez até D+3',c.throughD3,'',true)+row('FGTS',c.fgts,'Restrito; fora do caixa imediato')+row('Awards futuros',c.future,'Fora do patrimônio disponível');
  html+='</div>';
  if(c.status==='missing'||c.status==='mismatch')html+='<p class="root551-warning">Composição bancária incompleta. Os saldos precisam de conferência.</p>';
  if(c.status==='undated')html+='<p class="root551-warning">Há posição sem data informada.</p>';
  if(showLayers&&c.throughD3!==null&&!c.wealthMatches)html+='<p class="root551-warning">A liquidez informada no Patrimônio difere desta composição.</p>';
  html+='<details class="root551-details" data-root551-cash-origin><summary>Origem e saldos por conta</summary><div class="root551-table-wrap"><table class="root551-table"><thead><tr><th>Conta ou aplicação</th><th>Posição</th><th>Data</th></tr></thead><tbody>';
  html+=[...c.accounts,...c.assets].map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+money(x.amount)+'</td><td>'+date(x.asOf)+'</td></tr>').join('');
  html+='</tbody></table></div><p class="root551-origin">Posição bancária recebida no aplicativo. O saldo projetado considera movimentos e estimativas do período e aparece separado.</p></details>';
  return html;
 }
 function kpi(label,value,sub,main){return '<div class="'+(main?'v136-main':'v136-card')+'"><span>'+esc(label)+'</span>'+(main?'<strong>':'<b>')+esc(value)+(main?'</strong>':'</b>')+'<small>'+esc(sub||'')+'</small></div>';}
 function layerDifference(s,c){const r=s.first?.resources;return!!r&&[['vested','d3'],['fgts','fgts']].some(([a,b])=>r[a]!==null&&c[b]!==null&&M.cents(r[a])!==M.cents(c[b]));}
 function basesHTML(s,c){
  if(s.status!=='ready')return'<p>Projeção ainda não confirmada.</p>';const r=s.first.resources;
  return '<div class="root551-table-wrap"><table class="root551-table"><thead><tr><th>Componente</th><th>Base do Fluxo · '+date(s.first.date)+'</th><th>Posição atual · '+date(c.asOf)+'</th></tr></thead><tbody>'+[['Caixa bancário',s.first.cash,c.bank],['D+0/D+1',r.d0,c.d0],['RSU vested',r.vested,c.d3],['FGTS',r.fgts,c.fgts]].map(([name,a,b])=>'<tr><td>'+name+'</td><td>'+money(a)+'</td><td>'+money(b)+'</td></tr>').join('')+'</tbody></table></div><p class="root551-origin">O Fluxo permanece com a base de projeção recebida, sem data individual de posição certificada. A conciliação das diferenças com as posições atuais está pendente.</p>';
 }
 function annualHTML(p){
  const s=p.summary||{},layers=p.layers||[],from=p.period?.from,to=p.period?.to,future=layers.find(x=>x.id==='future_vestings');
  return '<details class="v136-panel root551-details" data-root551-annual><summary>Cenário anual com vestings programados · '+date(from)+' a '+date(to)+'</summary><p class="root551-warning">Este cenário usa outra base inicial e inclui vestings futuros. Não representa o saldo atual nem elimina os negativos do Fluxo.</p><div class="root551-table-wrap"><table class="root551-table"><thead><tr><th>Indicador</th><th>Cenário com vestings</th></tr></thead><tbody><tr><td>Déficit informado após vestings</td><td>'+money(s.worst_balance)+'</td></tr><tr><td>Menor saldo com vestings</td><td>'+money(future?.worst_balance)+'</td></tr><tr><td>Episódios após vestings</td><td>'+(M.number(s.gap_episode_count)===null?'Indisponível':esc(s.gap_episode_count))+'</td></tr></tbody></table><table class="root551-table"><thead><tr><th>Camada</th><th>Base inicial deste cenário</th><th>Próxima camada necessária</th></tr></thead><tbody>'+layers.map(x=>'<tr><td>'+esc(x.label)+'</td><td>'+money(x.starting_amount)+'</td><td>'+(x.first_need_next_layer?date(x.first_need_next_layer):'Sem data de necessidade informada')+'</td></tr>').join('')+'</tbody></table></div><p class="root551-origin">A base bancária atual aparece na composição de caixa. Estes valores iniciais pertencem apenas ao cenário anual recebido.</p></details>';
 }
 function planHTML(){
  const s=summary(),c=current(),p=D?.planning_executive||{},ready=s.status==='ready',pending=s.status==='loading';
  const title=pending?'Carregando...':ready?(s.firstNegative?date(s.firstNegative):'Sem negativo no período'):'Indisponível';
  let html='<div class="v136 root551-plan" data-root551-plan><div class="v136-head"><div><span class="v136-eye">Planejamento</span><h1>Quando o caixa fica negativo.</h1><p class="v136-sub">Mesmo período e saldo bancário projetado do Fluxo Diário, sem antecipar vestings futuros.</p></div><div class="v136-tag" data-root551-plan-range>'+date(FLOWFROM)+' → '+date(FLOWTO)+'</div></div><div class="v136-hero">'+kpi('Primeiro saldo bancário negativo',title,'No período selecionado no Fluxo',true)+kpi('Pior saldo bancário projetado',ready?money(s.worst.cash):pending?'Carregando...':'Indisponível',ready?date(s.worst.date):'Consulta do Fluxo necessária')+kpi('Episódios negativos',ready?String(s.episodes.length):'—',ready?s.negativeDays+' dias negativos':'Sem contagem confirmada')+kpi('Saldo na primeira data',ready?money(s.first.cash):'Indisponível',ready?date(s.first.date):'')+'</div>';
  if(!ready)html+='<p class="root551-warning" data-root551-plan-warning>'+(pending?'Aguardando o Fluxo Diário.':'Não há projeção completa confirmada para esse período. Abra o Fluxo Diário e aplique o período.')+'</p>';
  if(ready)html+='<div class="root551-risk-row">'+[['Com D+0/D+1',s.d0Worst,'d0'],['Com RSU já vested',s.vestedWorst,'vested'],['Com FGTS restrito',s.fgtsWorst,'fgts']].map(([label,x,key])=>'<div><span>'+label+'</span><strong>'+money(x?.[key])+'</strong><small>'+(x?date(x.date):'Sem valor confirmado')+'</small></div>').join('')+'</div>';
  if(ready&&layerDifference(s,c))html+='<p class="root551-warning" data-root551-layer-warning>As posições de ações e FGTS da projeção diferem das atuais. Confira a comparação de bases abaixo.</p>';
  html+='<div class="v136-grid2"><div class="v136-panel"><div class="v136-title"><div><span>Posição bancária atual</span><h3>Caixa e Cofrinho</h3></div><small>'+date(c.asOf)+'</small></div>'+cashHTML(c,false)+'</div><div class="v136-panel"><div class="v136-title"><div><span>Risco de caixa</span><h3>Períodos negativos do Fluxo</h3></div></div>';
  if(ready)html+=s.episodes.length?s.episodes.map(e=>'<div class="v136-episode"><b>'+date(e.from)+' → '+date(e.to)+'</b><p>'+e.days+' dias · pior saldo '+money(e.worst)+' em '+date(e.worstDate)+'</p><small>'+(e.recovery?'Recupera em '+date(e.recovery):'Sem recuperação dentro do período')+'</small></div>').join(''):'<p>Não há saldo bancário negativo nesse período confirmado.</p>';else html+='<p>Contagem indisponível enquanto a projeção não estiver completa.</p>';
  html+='<button class="chip" data-root551-open-flow>Abrir Fluxo Diário</button></div></div><details class="v136-panel root551-details" data-root551-plan-bases><summary>Posições atuais e bases do Fluxo</summary>'+basesHTML(s,c)+'</details>'+annualHTML(p);
  html+='<details class="v136-panel root551-details" data-root551-plan-comparison><summary>Comparar as leituras</summary><p class="root551-origin">O resumo anterior não identificava o cenário com vestings. A leitura principal agora acompanha o caixa bancário do Fluxo. Os períodos e cenários abaixo são diferentes.</p><div class="root551-table-wrap"><table class="root551-table"><thead><tr><th>Indicador</th><th>Leitura anterior · com vestings</th><th>Leitura principal · Fluxo bancário</th></tr></thead><tbody><tr><td>Período</td><td>'+date(p.period?.from)+' a '+date(p.period?.to)+'</td><td>'+date(FLOWFROM)+' a '+date(FLOWTO)+'</td></tr><tr><td>“Pior saldo” anterior / menor saldo bancário</td><td>'+money(p.summary?.worst_balance)+'<small>Valor antes mostrado sem distinguir o déficit após vestings.</small></td><td>'+(ready?money(s.worst.cash):'Indisponível')+'</td></tr><tr><td>Episódios</td><td>'+(M.number(p.summary?.gap_episode_count)===null?'Indisponível':esc(p.summary.gap_episode_count))+'</td><td>'+(ready?s.episodes.length:'Indisponível')+'</td></tr></tbody></table></div></details></div>';
  return html;
 }
 function goalParams(){const g=state.goal;return{monthlyIncome:g.monthlyIncome,targetAge:g.targetAge,age:g.age,capital:g.capital,withdrawal:M.number(g.withdrawal)===null?null:Number(g.withdrawal)/100,realReturn:M.number(g.realReturn)===null?null:Number(g.realReturn)/100};}
 function goalResults(){
  const p=goalParams(),r=M.retirement(p),c=current(),hasTarget=M.number(r.target)!==null;
  let html='<div class="v136-hero">'+kpi('Patrimônio-alvo',hasTarget?money(r.target):'Escolha a taxa','Renda anual ÷ taxa de retirada')+kpi('Quanto falta',money(r.gap),'Conforme o capital escolhido por você')+kpi('Caminho percorrido',M.number(r.progress)===null?'—':percent(r.progress),'Capital escolhido ÷ patrimônio-alvo')+kpi('Aporte mensal necessário',money(r.monthly),r.months>0?r.months+' meses · aportes no fim do mês':'Informe idade e retorno real')+'</div>';
  if(r.status!=='ready')html+='<p class="root551-warning">'+(r.status==='deadline'?'O prazo informado já terminou e a meta ainda não foi atingida.':'Para completar a estimativa, escolha capital, idade, taxa de retirada e retorno real em Premissas.')+'</p>';
  html+='<div class="v136-panel"><div class="v136-title"><div><span>Sensibilidade</span><h3>Quanto muda com a taxa de retirada</h3></div></div><p class="root551-origin">Comparações ilustrativas de 3%, 4% e 5% ao ano. Nenhuma delas foi escolhida como sua premissa.</p><div class="root551-table-wrap"><table class="root551-table"><thead><tr><th>Retirada ao ano</th><th>Patrimônio-alvo</th><th>Quanto falta</th><th>Aporte mensal</th><th>Caminho</th></tr></thead><tbody>'+M.sensitivity(p).map(x=>'<tr><td>'+(x.withdrawal*100).toFixed(0)+'%</td><td>'+money(x.target)+'</td><td>'+money(x.gap)+'</td><td>'+money(x.monthly)+'</td><td>'+(M.number(x.progress)===null?'—':percent(x.progress))+'</td></tr>').join('')+'</tbody></table></div></div><p class="root551-origin">Liquidez identificada hoje: '+money(c.throughD3)+' · referência '+date(c.asOf)+'. Esse valor não foi escolhido automaticamente como capital para aposentadoria. Imóvel, veículo, FGTS e awards futuros não são presumidos como capital disponível para renda.</p>';
  return html;
 }
 function goalCaption(){return money(M.number(state.goal.monthlyIncome))+' por mês aos '+(M.number(state.goal.targetAge)===null?'—':state.goal.targetAge)+' anos.';}
 function goalHTML(){
  const fields=[['monthlyIncome','Renda mensal desejada (R$)','100000'],['targetAge','Idade da meta','55'],['age','Sua idade atual',''],['capital','Capital que você destina à meta (R$)',''],['withdrawal','Taxa de retirada anual (%)',''],['realReturn','Retorno real anual líquido (%)','']];
  return '<div class="v136 root551-goal"><div class="v136-head"><div><span class="v136-eye">Aposentadoria · somente leitura</span><h1 data-root551-goal-caption>'+esc(goalCaption())+'</h1><p class="v136-sub">Simulação em poder de compra de hoje. Não cria aportes nem movimentações.</p></div></div><div data-root551-goal-results>'+goalResults()+'</div><details class="v136-panel root551-details" data-root551-goal-premises><summary>Premissas do Lucas</summary><p class="root551-origin">Somente suas escolhas nesta tela completam a simulação. Não são salvas no cadastro financeiro e permanecem apenas enquanto esta página estiver aberta.</p><div class="root551-goal-fields">'+fields.map(([key,label])=>'<label>'+label+'<input type="number" step="any" data-root551-goal-field="'+key+'" aria-label="'+label+'" value="'+esc(state.goal[key])+'"></label>').join('')+'</div><div class="root551-goal-actions"><button class="chip" data-root551-use-liquid>Usar a liquidez identificada como capital</button></div><p class="root551-equation">Patrimônio-alvo = renda mensal × 12 ÷ taxa anual de retirada.<br>Aporte: capitalização mensal do capital escolhido até a idade-alvo, com depósitos no fim de cada mês. O retorno real deve descontar inflação, impostos e custos. A renda desejada também precisa considerar os custos da retirada.<br>A sensibilidade varia somente a taxa de retirada, mantendo suas outras escolhas. Retorno e retirada são hipóteses, sem garantia de renda ou preservação do patrimônio.</p></details><div class="footer">Versão V551</div></div>';
 }
 function bindGoal(){
  for(const input of A.querySelectorAll('[data-root551-goal-field]'))input.addEventListener('input',()=>{state.goal[input.dataset.root551GoalField]=input.value;const target=A.querySelector('[data-root551-goal-results]');target.innerHTML=goalResults();text(A.querySelector('[data-root551-goal-caption]'),goalCaption());});
  A.querySelector('[data-root551-use-liquid]')?.addEventListener('click',()=>{const v=current().throughD3;if(v===null)return;state.goal.capital=String(v);const field=A.querySelector('[data-root551-goal-field="capital"]');field.value=String(v);A.querySelector('[data-root551-goal-results]').innerHTML=goalResults();});
 }
 function renderGoal(){A.innerHTML=goalHTML();bindGoal();}
 function goalNav(){if(N.querySelector('[data-v="Aposentadoria"]'))return;const b=el('button',V==='Aposentadoria'?'active':'','Aposentadoria');b.dataset.v='Aposentadoria';b.onclick=()=>{V='Aposentadoria';renderNav();render();};N.append(b);}
 function cashBlock(host,c,layers){const signature=JSON.stringify(c);if(host.dataset.root551CashSignature===signature)return;host.dataset.root551CashSignature=signature;host.innerHTML=cashHTML(c,layers);}
 function enhanceFlow(){
  if(V!=='Fluxo Diário')return;const host=A.querySelector('.flow-sticky-controls');if(!host)return;
  const projection=summary(),ready=flowReady()&&projection.status==='ready'&&document.documentElement.dataset.rootFlowState==='ready',tables=A.querySelectorAll('.fx87-mesa');
  for(const t of tables){if(!ready){t.setAttribute('aria-hidden','true');t.inert=true;}else{t.removeAttribute('aria-hidden');t.inert=false;}}
  const status=host.querySelector('[data-root-flow-status]');
  if(flowReady()&&projection.status==='incomplete'){if(document.documentElement.dataset.rootFlowState!=='partial')document.documentElement.dataset.rootFlowState='partial';text(status,'Período incompleto. Use Aplicar período para tentar novamente.');}
  if(ready&&state.completedAt)text(status,'Atualizado às '+new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'}).format(state.completedAt)+' · '+new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'America/Sao_Paulo'}).format(state.completedAt));
  let options=host.querySelector('[data-root551-options]');if(!options){options=el('details','root551-options');options.dataset.root551Options='';options.append(el('summary','','Opções'));const body=el('div','root551-options-body');body.dataset.root551OptionsBody='';options.append(body);host.append(options);}
  const body=options.querySelector('[data-root551-options-body]');
  for(const n of host.querySelectorAll('[data-root-bank-evidence],[data-root-flow-dates]'))if(n.parentElement!==body)body.append(n);
  let position=body.querySelector('[data-root551-flow-cash]');if(!position){position=el('div');position.dataset.root551FlowCash='';body.prepend(position);}cashBlock(position,current(),false);
  const s=summary(),c=current(),different=s.status==='ready'&&s.first.date===today()&&c.bank!==null&&M.cents(s.first.cash)!==M.cents(c.bank);
  let warning=host.querySelector('[data-root551-flow-warning]');if(different&&!warning){warning=el('p','root551-warning');warning.dataset.root551FlowWarning='';options.insertAdjacentElement('beforebegin',warning);}if(different)text(warning,'Projeção de caixa e saldo bancário atual divergem. Confira Opções.');else warning?.remove();
  let comparison=body.querySelector('[data-root551-flow-basis]');if(!comparison){comparison=el('p','root551-origin');comparison.dataset.root551FlowBasis='';body.append(comparison);}
  text(comparison,s.status==='ready'?'Saldo bancário projetado em '+date(s.first.date)+': '+money(s.first.cash)+'. Posição bancária em '+date(c.asOf)+': '+money(c.bank)+'. As bases ainda diferem; a projeção recebida foi preservada.':'Projeção do período ainda não confirmada.');
  let bases=body.querySelector('[data-root551-flow-bases]');if(!bases){bases=el('div');bases.dataset.root551FlowBases='';body.append(bases);}const signature=JSON.stringify([s.status,s.first,c.bank,c.d0,c.d3,c.fgts,c.asOf]);if(bases.dataset.signature!==signature){bases.dataset.signature=signature;bases.innerHTML=basesHTML(s,c);}
 }
 function enhanceFreshness(){
  if(!D||V==='Despesas'||V==='Cartões'||V==='Aposentadoria')return;const c=current();if(c.bank===null)return;
  const badge=A.querySelector('[data-root-freshness]');text(badge,'Dados até '+date(c.asOf)+' · posição bancária');badge?.classList.toggle('root550-old',!!c.asOf&&c.asOf<today());
  const origin=A.querySelector('[data-root-flow-dates]');if(origin)text(origin,'Posições bancárias: '+c.accounts.map(x=>x.name+' · '+date(x.asOf)).join(' | ')+'. A projeção usa uma base distinta, preservada.');
  const bankEvidence=A.querySelector('[data-root-bank-evidence]');if(bankEvidence){const old=bankEvidence.textContent,at=old.indexOf('Extratos:');text(bankEvidence,'Posições bancárias: '+c.accounts.map(x=>x.name+' · '+date(x.asOf)).join(' | ')+(at>=0?' · '+old.slice(at):''));}
 }
 function enhanceWealth(){
  if(V!=='Patrimônio')return;const c=current(),panel=[...A.querySelectorAll('.v136-grid2>.v136-panel')].find(x=>x.querySelector('h3')?.textContent==='O que pode virar caixa e em quanto tempo'||x.hasAttribute('data-root551-wealth-cash'));if(!panel)return;
  if(!panel.hasAttribute('data-root551-wealth-cash')){panel.dataset.root551WealthCash='';panel.replaceChildren();const title=el('div','v136-title');const t=el('div');t.append(el('span','','Liquidez'),el('h3','','Caixa, aplicações e recursos separados'));title.append(t);panel.append(title);const body=el('div');body.dataset.root551CashBody='';panel.append(body);}
  cashBlock(panel.querySelector('[data-root551-cash-body]'),c,true);
 }
 let planSignature=null;
 function enhancePlanning(){if(V!=='Planejamento')return;const signature=JSON.stringify([summary(),current(),D?.planning_executive]);if(signature!==planSignature){const old=A.querySelector('[data-root551-plan]');if(old){old.outerHTML=planHTML();planSignature=signature;}}const button=A.querySelector('[data-root551-open-flow]');if(button)button.onclick=()=>{V='Fluxo Diário';renderNav();render();};}
 function sourceDisclosure(){
  if(V!=='Planejamento'&&V!=='Patrimônio')return;
  const details=A.querySelector('[data-root551-cash-origin]');if(!details)return;
  let sources=A.querySelector('[data-root-bank-evidence]');
  if(!sources){sources=el('p','root551-origin');sources.dataset.rootBankEvidence='';const docs=window.LTSRootPresentation550.evidence(D,'Extrato');sources.textContent=docs.length?'Extratos: '+docs.map(x=>x.name+' · '+date(x.date)).join(' | '):'Datas documentais não informadas.';}
  if(sources.parentElement!==details)details.append(sources);
 }
 function paint(){if(!D)return;goalNav();enhanceFreshness();enhanceFlow();enhanceWealth();enhancePlanning();sourceDisclosure();}
 const originalPlanning=planejamento;planejamento=planHTML;
 const originalRender=render;render=function(){if(V==='Aposentadoria'){renderGoal();goalNav();return;}const result=originalRender.apply(this,arguments);paint();return result;};
 const originalNav=renderNav;renderNav=function(){const result=originalNav.apply(this,arguments);goalNav();return result;};
 const rpc=S.rpc.bind(S);S.rpc=async function(name,args){if(name!=='lts_browser_flow_v3')return rpc(name,args);const sequence=++state.sequence;state.pending++;schedule();try{const r=await rpc(name,args);if(sequence===state.sequence){state.error=!!r.error;state.flow=r.data?.flow||null;state.range=String(args?.p_from)+'|'+String(args?.p_to);state.completedAt=!r.error&&state.flow?new Date():null;}return r;}catch(e){if(sequence===state.sequence)state.error=true;throw e;}finally{state.pending--;schedule();}};
 let scheduled=false;function schedule(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;paint();});}
 new MutationObserver(schedule).observe(A,{childList:true,subtree:true,characterData:true});
 new MutationObserver(schedule).observe(document.documentElement,{attributes:true,attributeFilter:['data-root-flow-state']});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')for(const n of A.querySelectorAll('[data-root551-options][open]'))n.open=false;});
 if(typeof FLOWQ!=='undefined'&&FLOWQ&&!FLOWLOADING){state.flow=FLOWQ;state.range=String(FLOWFROM)+'|'+String(FLOWTO);state.completedAt=new Date();}
 window.__LTS_ROOT_551=Object.freeze({version:'V551',installed:true});
 paint();
})();
