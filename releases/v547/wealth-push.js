/* Keep permission and PushManager on the installed home-screen window.
   The inner document owns the authenticated RPC client. */
(() => {
 'use strict';
 let host;try{host=window.top;void host.location.pathname;}catch{return;}
 const path=host.location.pathname;
 const official=/\/mobile\/(?:index\.html)?$/.test(path);
 const nav=host.navigator;
 const ios=/iPhone|iPad|iPod/.test(nav.userAgent)||(nav.platform==='MacIntel'&&nav.maxTouchPoints>1);
 const installed=nav.standalone===true||host.matchMedia('(display-mode: standalone)').matches;
 const result=(label,hint,enabled=false,disabled=false)=>({label,hint,enabled,disabled});
 let current=null, busy=false;
 const signed=()=>BOOT.phase==='ready'&&!BOOT.logout&&D&&!N.classList.contains('hidden');
 const announce=()=>window.dispatchEvent(new Event('lts:open-chat'));
 const denial=()=>result('Avisos bloqueados','Permita notificações do Wealth em Ajustes para receber avisos.',false,true);
 const install=()=>result('Avisos no iPhone','No Safari, adicione o Wealth à Tela de Início. Abra pelo ícone e ative os avisos.',false,true);
 const raw=v=>host.Uint8Array.from(host.atob(v.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
 const bytes=k=>btoa(String.fromCharCode(...new Uint8Array(k))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 const saved=sub=>({endpoint:sub.endpoint,keys:{p256dh:bytes(sub.getKey('p256dh')),auth:bytes(sub.getKey('auth'))}});
 const deadline=(fn,ms=12000)=>{let tid;return Promise.race([fn,new Promise((_,rej)=>{tid=host.setTimeout(()=>rej(Error('timeout')),ms)})]).finally(()=>host.clearTimeout(tid));};
 async function server(action,device){
  const r=await S.rpc('lts_chat_device_v529',{p_action:action,p_device:device});
  if(r?.error||!r?.data)throw Error('status');
  return r.data;
 }
 const mark=(st)=>result('Desativar avisos',st.failures>0?'Houve uma falha no último envio. Nova tentativa automática.':
    st.shown?'Este aparelho já confirmou a exibição de avisos.':
    st.accepted?'Avisos ativos. O último envio foi aceito e aguarda confirmação.':
    'Avisos ativos. O primeiro deve chegar em até 5 minutos.',true);
 async function status(){
   current=null;
   if(!signed())throw Error('session');
   if(!official)return result('Avisos no celular','Abra o Wealth pelo ícone da Tela de Início para ativar os avisos.',false,true);
   if(ios&&!installed)return install();
   if(!host.isSecureContext||!nav.serviceWorker||!host.Notification||!host.PushManager)
     return result('Avisos indisponíveis','Este navegador não oferece notificações. No iPhone, abra pelo ícone do Wealth.',false,true);
   if(host.Notification.permission==='denied')return denial();
   const scope=new URL('./',host.location.href).href;
   await deadline(nav.serviceWorker.register(new URL('wealth-sw.js',scope).href,{scope,updateViaCache:'none'}));
   const reg=await deadline(nav.serviceWorker.ready);
   if(reg.scope!==scope)throw Error('scope');
   const sub=await reg.pushManager.getSubscription();
   const data=await server('status',sub?{endpoint:sub.endpoint}:null);
   if(!signed()||!data.key||raw(data.key).length!==65)throw Error('setup');
   const enabled=!!(sub&&data.enabled&&host.Notification.permission==='granted');
   current={enabled,sub,reg,key:data.key};
   return enabled?mark(data):result('Ativar avisos','Receba um aviso quando houver novas pendências, sem expor valores na tela bloqueada.');
 }
 async function toggle(){
  if(busy||!signed())throw Error('session');
  if(!current)return status();
  const prev=current;
  busy=true;
  try{
   if(prev.enabled){
    await server('off',{endpoint:prev.sub.endpoint});
    current={...prev,enabled:false,sub:null};
    await prev.sub.unsubscribe().catch(()=>false);
    return result('Ativar avisos','Avisos desativados neste aparelho.');
   }
   // The prompt is issued directly on tap, before network work or any other await.
   const permission=host.Notification.permission==='granted'?'granted':await host.Notification.requestPermission();
   if(permission==='denied')return denial();
   if(permission!=='granted')return result('Ativar avisos','Permita os avisos para continuar.');
   if(!signed())throw Error('session');
   let sub=prev.sub;
   if(sub&&sub.options?.applicationServerKey&&bytes(sub.options.applicationServerKey)!==prev.key){
     await sub.unsubscribe();sub=null;
   }
   if(!sub){
    try{sub=await deadline(prev.reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:raw(prev.key)}),18000);}
    catch{return result('Tentar ativar','A inscrição não foi concluída. Toque novamente para ativar.');}
   }
   current={...prev,sub};
   if(!signed()){await sub.unsubscribe().catch(()=>{});throw Error('session');}
   const st=await server('on',{...saved(sub),vapid:prev.key});
   if(!st.enabled)throw Error('not linked');
   current.enabled=true;
   return mark(st);
  }finally{busy=false;}
 }
 async function logout(){
   if(!official||!nav.serviceWorker||!host.Notification||host.Notification.permission!=='granted')return;
   try{
    const reg=await nav.serviceWorker.getRegistration(new URL('./',host.location.href).href);
    const sub=await reg?.pushManager.getSubscription();
    current=null;
    if(sub)await Promise.allSettled([sub.unsubscribe(),server('off',{endpoint:sub.endpoint})]);
   }catch{}
 }
 window.LTSWealthPush=Object.freeze({status,toggle,logout:()=>deadline(logout(),1800).catch(()=>{})});
 if(official){
  const onMessage=e=>{if(e.data?.type==='lts:open-chat'&&(!e.origin||e.origin===host.location.origin))announce();};
  nav.serviceWorker?.addEventListener('message',onMessage);
  window.addEventListener('pagehide',e=>{if(!e.persisted)nav.serviceWorker?.removeEventListener('message',onMessage);});
  const here=new URL(host.location.href);
  if(here.searchParams.get('chat')==='1'){
   here.searchParams.delete('chat');
   try{host.history.replaceState(host.history.state,'',here.href);}catch{}
   if(window.LTSWealthChat)announce();else document.addEventListener('DOMContentLoaded',announce,{once:true});
  }
 }
})();
