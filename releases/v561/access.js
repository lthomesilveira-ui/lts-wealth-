/* Bounded transport. Existing endpoints, credentials and financial replies are preserved. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else {root.LTSAccess552=api;root.supabase={createClient:api.createClient};}
})(typeof window==='undefined'?globalThis:window,function(root){
  'use strict';
  const STORE='lts_supabase_session_v1',refreshes=new Map(),refreshFailures=new Map(),reads=new Map();
  const readNames=new Set(['lts_browser_open_v556','lts_browser_review_snapshot_v556','lts_browser_card_receipt_v556','lts_browser_product_v1','lts_browser_cash_today_v242','lts_browser_prepared_month_v509',
    'lts_browser_flow_v3','lts_browser_flow_v242','lts_browser_expense_executive_v3',
    'lts_browser_income_review_queue_v296','lts_browser_expense_review_queue_v229','lts_browser_card_review_queue_v312',
    'lts_browser_product_refresh_status_v415','lts_browser_open_finance_status_v1']);
  const options=()=>root.LTSAccess552Options||{};
  const now=()=>Math.floor(Date.now()/1000);
  const read=()=>{try{return JSON.parse(root.localStorage.getItem(STORE)||'null');}catch{return null;}};
  const write=s=>{if(s)root.localStorage.setItem(STORE,JSON.stringify(s));else root.localStorage.removeItem(STORE);};
  const errorObject=e=>({message:e?.code==='invalid_credentials'?'Confira seu e-mail e senha.':e?.code==='CANCELLED'?'Consulta cancelada.':['session_not_found','refresh_token_not_found','invalid_grant'].includes(e?.code)?'Sua sessão terminou. Entre novamente.':'Não foi possível concluir a consulta. Tente novamente em instantes.',diagnostic:e?.message||String(e),status:e?.status,code:e?.code,name:e?.name});
  function issue(message,code,status){const e=Error(message);e.code=code;e.status=status;return e;}
  function transient(e){return !['55000','57014'].includes(e?.code)&&![401,403].includes(e?.status)&&
    (['NETWORK','DEADLINE'].includes(e?.code)||[408,429,500,502,503,504,522,524].includes(e?.status));}
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  async function request(url,init={},canRetry=false,deadlineMs=8000){
    const maximum=canRetry?2:1;
    for(let attempt=0;attempt<maximum;attempt++){
      const controller=new AbortController(),external=init.signal;
      const abort=()=>controller.abort();
      if(external?.aborted)throw issue('Consulta cancelada.','CANCELLED');
      external?.addEventListener('abort',abort,{once:true});
      let timer,expired=false;
      try{
        const operation=(async()=>{
          let response;
          try{response=await root.fetch(url,{...init,signal:controller.signal});}
          catch(e){if(external?.aborted)throw issue('Consulta cancelada.','CANCELLED');
            if(expired){const failure=issue('The operation was aborted.','DEADLINE');failure.name='AbortError';throw failure;}
            throw issue(e?.message||'Failed to fetch','NETWORK');}
          let data=null;
          try{data=root.__LTS_V269_PRESENTATION?.takeProduct?.(response)??await response.json();}catch{}
          if(!response.ok){const e=issue(data?.msg||data?.message||data?.error_description||data?.error||'Serviço indisponível.',data?.code||data?.error_code,response.status);throw e;}
          if(data===null)throw issue('A resposta está incompleta. Tente novamente.','INCOMPLETE');
          return data;
        })();
        const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{
          expired=true;controller.abort();const failure=issue('The operation was aborted.','DEADLINE');failure.name='AbortError';reject(failure);
        },options().timeoutMs||deadlineMs);});
        return await Promise.race([operation,deadline]);
      }catch(e){
        if(attempt+1===maximum||!transient(e)||external?.aborted)throw e;
      }finally{clearTimeout(timer);external?.removeEventListener('abort',abort);}
      await wait((options().backoffMs??650)*2**attempt+Math.floor(Math.random()*100));
    }
  }
  function owner(){return read()?.user?.id||null;}
  const snapshotKey=id=>'lts_complete_snapshot_552:'+String(options().scope||'root')+':'+id;
  function complete(j){return !!j?.mvp&&(j.source_complete===true||j.complete===true)&&
    j.complete!==false&&j.source_complete!==false&&j.mvp.complete!==false&&j.partial!==true;}
  const snapshots={
    put(id,payload){
      if(!id||owner()!==id||!complete(payload))return false;
      try{root.sessionStorage.setItem(snapshotKey(id),JSON.stringify({owner:id,at:Date.now(),payload}));return true;}catch{return false;}
    },
    get(id){
      if(!id||owner()!==id)return null;
      try{const s=JSON.parse(root.sessionStorage.getItem(snapshotKey(id))||'null');
        return s?.owner===id&&Date.now()>=s.at&&Date.now()-s.at<86400000&&complete(s.payload)?s:null;
      }catch{return null;}
    },
    clear(id){if(id)try{root.sessionStorage.removeItem(snapshotKey(id));}catch{}}
  };
  function createClient(U,K){
    async function refresh(s){
      if(!s?.refresh_token)throw issue('Sua sessão terminou. Entre novamente.','session_not_found',401);
      const key=U+'|'+s.refresh_token,prior=refreshFailures.get(key),age=prior?Date.now()-prior.at:null;
      if(prior&&age>=0&&age<2000)throw prior.error;
      if(refreshes.has(key))return refreshes.get(key);
      const work=(async()=>{
        try{
          const j=await request(U+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:K,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:s.refresh_token})});
          if(!j.access_token||!j.refresh_token||!j.user?.id)throw issue('Não foi possível verificar seu acesso.','INCOMPLETE');
          const n={access_token:j.access_token,refresh_token:j.refresh_token,token_type:j.token_type||'bearer',expires_in:j.expires_in||3600,expires_at:now()+(j.expires_in||3600),user:j.user};
          // A logout or a newer sign-in wins over an older response.
          if(read()?.refresh_token!==s.refresh_token)throw issue('O acesso mudou. Recarregue a página.','CANCELLED');
          write(n);refreshFailures.delete(key);return n;
        }catch(e){
          // Network failures are not evidence of revocation. Never discard a token on a 5xx or timeout.
          if([400,401].includes(e?.status)&&['refresh_token_not_found','refresh_token_already_used','session_not_found','invalid_grant'].includes(e?.code)&&read()?.refresh_token===s.refresh_token)write(null);
          if(transient(e))refreshFailures.set(key,{error:e,at:Date.now()});
          throw e;
        }finally{refreshes.delete(key);}
      })();
      refreshes.set(key,work);return work;
    }
    async function session(){const s=read();return s?.expires_at&&s.expires_at<now()+60?refresh(s):s;}
    return {auth:{
      async getSession(){try{return {data:{session:await session()},error:null};}catch(e){return {data:{session:null},error:errorObject(e)};}},
      async signInWithPassword({email,password}){
        try{
          const j=await request(U+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:K,'Content-Type':'application/json'},body:JSON.stringify({email,password})});
          if(!j.access_token||!j.refresh_token||!j.user?.id)throw issue('Não foi possível verificar seu acesso.','INCOMPLETE');
          const s={access_token:j.access_token,refresh_token:j.refresh_token,token_type:j.token_type||'bearer',expires_in:j.expires_in||3600,expires_at:now()+(j.expires_in||3600),user:j.user};
          write(s);return {data:{session:s,user:j.user},error:null};
        }catch(e){return {data:{session:null,user:null},error:errorObject(e)};}
      },
      async signOut(){const s=read();snapshots.clear(s?.user?.id);write(null);
        try{if(s?.access_token)await request(U+'/auth/v1/logout',{method:'POST',headers:{apikey:K,Authorization:'Bearer '+s.access_token}});}catch{}
        return {error:null};}
    },async rpc(fn,args={},settings={}){
      try{
        const s=await session();if(!s)throw issue('Sua sessão terminou. Entre novamente.','session_not_found',401);
        const requested=fn;fn=fn==='lts_browser_product_v1'?'lts_browser_open_v556':['lts_browser_flow_v3','lts_browser_flow_v4','lts_browser_flow_v241'].includes(fn)?'lts_browser_flow_v242':fn;const body=JSON.stringify(fn==='lts_browser_open_v556'?{}:args||{});
        const key=JSON.stringify([U,s.user?.id,fn,body]);
        if(readNames.has(fn)&&!settings.signal&&reads.has(key))return await reads.get(key);
        const work=(async()=>{
          const data=await request(U+'/rest/v1/rpc/'+encodeURIComponent(fn),{method:'POST',headers:{apikey:K,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json',Accept:'application/json'},body,signal:settings.signal,ltsOnReadStart:settings.onReadStart},readNames.has(fn)&&!['lts_browser_open_v556','lts_browser_flow_v242'].includes(fn),fn==='lts_browser_open_v556'?10000:fn==='lts_browser_flow_v242'?20000:fn==='lts_browser_review_snapshot_v556'?22000:readNames.has(fn)?15000:25000);
          if(fn==='lts_browser_open_v556'&&owner()===s.user?.id)snapshots.put(s.user.id,data);
          return {data,error:null};
        })();
        if(readNames.has(fn)&&!settings.signal){reads.set(key,work);try{return await work;}finally{reads.delete(key);}}
        return await work;
      }catch(e){return {data:null,error:errorObject(e)};}
    }};
  }
  return {createClient,request,transient,owner,snapshots,complete};
});
