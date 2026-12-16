/* Only notifications. Never intercept requests or store app and bank data. */
'use strict';
const destination=()=>new URL('./?chat=1',self.registration.scope).href;
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let data;
 try{data=event.data?.json();}catch{}
 const receipt=data?.receipt;
 event.waitUntil((async()=>{
   await self.registration.showNotification('LTS Wealth',{
    body:data?.type==='active'?'Avisos ativados neste aparelho. Toque para abrir o chat.':'Há pendências para você revisar. Toque para abrir o chat.',
    icon:new URL('./icon-192.png',self.registration.scope).href,
    tag:'wealth-pending',lang:'pt-BR',data:{action:'chat'}
   });
   if(typeof receipt==='string' && /^[a-f0-9]{64}$/.test(receipt)){
    // Only after showNotification succeeded. Acknowledges display, not reading.
    try{await fetch('https://tadhkamnwtsbdozwkyut.supabase.co/functions/v1/lts-wealth-push',{
     method:'POST',mode:'no-cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
     headers:{'Content-Type':'text/plain'},body:JSON.stringify({receipt}),signal:AbortSignal.timeout(4500)
    });}catch{}
   }
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of windows){
   if(client.frameType==='nested'||!client.url.startsWith(self.registration.scope))continue;
   try{await client.focus();client.postMessage({type:'lts:open-chat'});return;}catch{}
  }
  if(self.clients.openWindow)await self.clients.openWindow(destination());
 })());
});
