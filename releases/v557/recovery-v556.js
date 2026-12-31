/* Concise recovery copy; raw errors remain available to private diagnostics. */
(() => {
 'use strict';
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const original=S.rpc.bind(S);
 const clock=()=>typeof performance!=='undefined'?performance.now():Date.now();
 const trace={last:null};window.LTSOpeningDiagnostics557=trace;
 function recordOpening(reply,started){
  const info=reply?.data?.opening||{},e=reply?.error;
  const unavailable=!!e||!reply?.data?.mvp,stale=reply?.data?.cache?.is_stale===true;
  trace.last={checked_at:new Date().toISOString(),elapsed_ms:Math.round(clock()-started),stage:info.stage||(!unavailable?'complete_snapshot':'opening_failed'),
   code:e?.code||(unavailable?'PAINEL_NAO_RECEBIDO':stale?'ATUALIZACAO_EM_CURSO':null),http_status:e?.status||null,request_version:info.request_version||reply?.data?.refresh?.request_version||null,
   detail:e?.diagnostic||e?.message||null};
  if(typeof document==='undefined')return;
  document.getElementById('ltsOpeningDiagnostic557')?.remove();
  if(!unavailable&&!stale)return;
  const d=document.createElement('details');d.id='ltsOpeningDiagnostic557';d.setAttribute('role','status');
  d.style.cssText='position:fixed;bottom:12px;left:12px;right:12px;z-index:2000;max-height:40vh;overflow:auto;padding:12px;background:#fff6e8;color:#49381e;border:1px solid #d7ad68;border-radius:10px;font:14px system-ui';
  const summary=document.createElement('summary');summary.textContent=stale?'Atualizando · versão completa anterior':'Detalhes da falha de abertura';
  const p=document.createElement('p');p.textContent=(stale?'A atualização ainda está em processamento. Confira a data dos números antes de decidir. ':'')+
   'Etapa: '+trace.last.stage+'. Código: '+trace.last.code+'. HTTP: '+(trace.last.http_status||'—')+'. Tempo: '+(trace.last.elapsed_ms/1000).toFixed(2)+' s. Referência: '+(trace.last.request_version||'sem referência')+'. '+(trace.last.detail||'');
  d.append(summary,p);document.body.append(d);
 }

 const retryable=e=>['40001','55000','57014','NETWORK','DEADLINE'].includes(e?.code)||[408,429,500,502,503,504,522,524].includes(Number(e?.status));
 window.LTSRecovery556=Object.freeze({message:()=> 'Não foi possível atualizar agora. Vou tentar novamente.',retryable});
 S.rpc=async function(name,args,...rest){
  const mapped=name;
  let reply;const started=clock();
  for(let attempt=0;attempt<2;attempt++){
   reply=await original(mapped,mapped==='lts_browser_open_v556'?{}:args,...rest);
   if(!reply?.error||!['40001','55000','57014'].includes(reply.error.code)||!/^lts_browser_(?:review_snapshot_v556|flow_v)/.test(mapped))break;
   if(attempt===0)await wait(700+Math.random()*120);
  }
  if(/^lts_browser_(?:product_v1|open_v556)$/.test(name))recordOpening(reply,started);
  if(reply?.error){
   const error=reply.error;return {...reply,error:{...error,diagnostic:error.diagnostic||error.message,
    message:retryable(error)?'A consulta demorou mais que o esperado. Tente novamente em instantes.':
     [401,403].includes(Number(error.status))?'Não foi possível verificar seu acesso. Entre novamente.':'Não foi possível concluir a consulta. Tente novamente.'}};
  }
  return reply;
 };
})();
