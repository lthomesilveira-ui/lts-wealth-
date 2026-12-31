/* Concise recovery copy; raw errors remain available to private diagnostics. */
(() => {
 'use strict';
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const original=S.rpc.bind(S);
 const retryable=e=>['40001','55000','57014','NETWORK','DEADLINE'].includes(e?.code)||[408,429,500,502,503,504,522,524].includes(Number(e?.status));
 window.LTSRecovery556=Object.freeze({message:()=> 'Não foi possível atualizar agora. Vou tentar novamente.',retryable});
 S.rpc=async function(name,args,...rest){
  const mapped=name==='lts_browser_product_v1'?'lts_browser_open_v556':name;
  let reply;
  for(let attempt=0;attempt<2;attempt++){
   reply=await original(mapped,mapped==='lts_browser_open_v556'?{}:args,...rest);
   if(!reply?.error||!['40001','55000','57014'].includes(reply.error.code)||!/^lts_browser_(?:open_v556|review_snapshot_v556|flow_v)/.test(mapped))break;
   if(attempt===0)await wait(700+Math.random()*120);
  }
  if(reply?.error){
   const error=reply.error;return {...reply,error:{...error,diagnostic:error.message,
    message:retryable(error)?'A consulta demorou mais que o esperado. Tente novamente em instantes.':
     [401,403].includes(Number(error.status))?'Não foi possível verificar seu acesso. Entre novamente.':'Não foi possível concluir a consulta. Tente novamente.'}};
  }
  return reply;
 };
})();
