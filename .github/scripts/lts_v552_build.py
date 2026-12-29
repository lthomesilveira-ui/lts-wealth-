from pathlib import Path
import hashlib,json,re,shutil

root=Path(__file__).resolve().parents[2]
target=root/'releases/v552'
for item in (root/'releases/v549').iterdir():
    if item.is_file(): shutil.copy2(item,target/item.name)
access=(target/'access.js').read_text()

def install_access(text,scope):
    blocks=list(re.finditer(r'<script\b[^>]*>([\s\S]*?)</script>',text))
    found=[m for m in blocks if "const STORE='lts_supabase_session_v1'" in m.group(1) and 'window.supabase={createClient}' in m.group(1)]
    assert len(found)==1
    m=found[0]
    replacement='<script>window.LTSAccess552Options={scope:'+json.dumps(scope)+'};\n'+access+'</script>'
    return text[:m.start()]+replacement+text[m.end():]

recovery=r'''
let root552Busy=false;
function root552Recovery(message,owner){
 D=null;N.classList.add('hidden');
 const saved=window.LTSAccess552.snapshots.get(owner);
 const value=saved?.payload?.mvp?.dashboard?.position?.bank_cash;
 const known=value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value));
 const previous=saved?'<p>Última posição completa recebida em '+esc(new Date(saved.at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}))+'. Consulta sem decisões financeiras.</p>'+(known?'<p>Caixa bancário naquela posição: <strong>'+brl(value)+'</strong></p>':''):'';
 A.innerHTML='<section class="login" role="alert"><h1>Atualização indisponível</h1><p>'+esc(message)+'</p>'+previous+'<button type="button" id="root552Retry" class="btn">Tentar novamente</button></section>';
 document.getElementById('root552Retry').onclick=load;
}
async function load(){
 if(root552Busy)return;root552Busy=true;
 A.innerHTML='<div class="empty" role="status">Verificando seu acesso…</div>';
 let owner=null;
 try{
  const checked=await S.auth.getSession();
  if(checked.error){if(['session_not_found','refresh_token_not_found','refresh_token_already_used','invalid_grant'].includes(checked.error.code))login('Sua sessão terminou. Entre novamente.');else root552Recovery('Não foi possível verificar seu acesso. Tente novamente.',null);return;}
  const session=checked.data?.session;
  if(!session){login();return;}owner=session.user?.id;
  LO.classList.remove('hidden');
  A.innerHTML='<div class="empty" role="status">Carregando seu Wealth…</div>';
  const {data:j,error}=await S.rpc('lts_browser_product_v1');
  if(error||!j?.mvp||j.complete===false||j.source_complete===false||j.mvp.complete===false||j.partial===true){
   root552Recovery('Não foi possível obter o painel completo. Os dados incompletos não estão disponíveis para decisões.',owner);return;
  }
  D=j.mvp;N.classList.remove('hidden');
  const t0=today(),z0=new Date(t0+'T12:00:00');z0.setDate(z0.getDate()+29);
  FLOWPRESET='Próximos 30 dias';FLOWFORCEZERO=false;renderNav();render();
  loadFlowRange(t0,z0.toISOString().slice(0,10));
 }catch{root552Recovery('Não foi possível atualizar o painel. Tente novamente.',owner);}
 finally{root552Busy=false;}
}
'''
body=install_access((root/'releases/v551/app.html').read_text(),'root')
body=body.replace('<title>LTS Wealth · V551</title>','<title>LTS Wealth · V552</title>').replace('V551 · Relatórios executivos','V552 · Relatórios executivos').replace('Versão V551','Versão V552')
body=body.replace('<main id="app" class="wrap"></main>','<main id="app" class="wrap"><div class="empty" role="status">Verificando seu acesso…</div></main>')
matches=[line for line in body.splitlines() if line.startswith('async function load(){')]
assert len(matches)==1
body=body.replace(matches[0],recovery)
body=body.replace("msg.textContent='Login: '+(r.error?.message||'falha desconhecida')","msg.textContent=r.error?.code==='invalid_credentials'?'Confira seu e-mail e senha.':'Não foi possível conectar. Tente novamente em instantes.'")
body=body.replace('<label>E-mail</label><input id="email" type="email">','<label for="email">E-mail</label><input id="email" type="email" autocomplete="username">').replace('<label>Senha</label><input id="password" type="password">','<label for="password">Senha</label><input id="password" type="password" autocomplete="current-password">')
(target/'root.html').write_text(body)
(root/'index.html').write_text(body)

mobile=install_access((target/'index.html').read_text(),'mobile')
mobile=mobile.replace('<script defer src="wealth-chat.js">','<script defer src="review-outbox.js"></script><script defer src="wealth-chat.js">')
assert 'src="review-outbox.js"' in mobile
mobile=mobile.replace("msg.textContent='Login: '+(r.error?.message||'falha desconhecida')","msg.textContent=r.error?.code==='invalid_credentials'?'Confira seu e-mail e senha.':'Não foi possível conectar. Tente novamente em instantes.'")
mobile=mobile.replace('<label>E-mail</label><input id="email" type="email">','<label for="email">E-mail</label><input id="email" type="email" autocomplete="username">').replace('<label>Senha</label><input id="password" type="password">','<label for="password">Senha</label><input id="password" type="password" autocomplete="current-password">')
mobile=mobile.replace('<b>LTS Wealth</b>','<b>LTS Wealth <span data-lts-public-version style="font-size:12px;font-weight:500">V552</span></b>',1)
snapshot=r'''
function bootSnapshot552(){
 const saved=window.LTSAccess552.snapshots.get(window.LTSAccess552.owner());
 if(!saved)return;
 const card=bootPanel().querySelector('.boot-card');if(!card)return;
 const note=document.createElement('p');note.textContent='Última posição completa recebida em '+new Date(saved.at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+'. Consulta sem decisões financeiras.';
 card.append(note);
 const value=saved.payload?.mvp?.dashboard?.position?.bank_cash;
 if(value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))){const amount=document.createElement('p');amount.textContent='Caixa bancário naquela posição: '+brl(value);card.append(amount);}
}
'''
mobile=mobile.replace('function bootRenderReadFailure(phase){',snapshot+'\nfunction bootRenderReadFailure(phase){')
needle="bootScreen(phase,phase==='timeout'?'O carregamento demorou mais que o esperado':'Não foi possível carregar o painel','Tente novamente para atualizar os dados.',true,true);"
assert needle in mobile
mobile=mobile.replace(needle,needle+'\n bootSnapshot552();')
(target/'index.html').write_text(mobile)
(target/'app.html').write_text((target/'app.html').read_text().replace('V549','V552'))
(target/'provenance.json').write_text(json.dumps({'release':'v552','base_release':'v549','root_base':'v551','scope':'Bounded access and read retries; preserve session on network failure; owner-scoped complete snapshot; durable local review drafts with explicit receipts. Financial records and readers unchanged.','authenticated_acceptance':'Pending live validation; upstream service availability is separate.'},indent=2)+'\n')
(root/'mobile/current.json').write_text(json.dumps({'release':'v552','entry':'../releases/v552/app.html'},indent=2)+'\n')
launcher=root/'mobile/index.html'
launcher.write_text(launcher.read_text().replace('launcher.js?v=497','launcher.js?v=552'))
print('Prepared V552 root and mobile documents; run the manifest writer after review changes.')
