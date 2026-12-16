// Invocation uses either a one-use random capability issued by pg_cron or
// a separate receipt sent only inside the encrypted Web Push payload.
import { generateVapidKeys, sendPush } from './push-crypto.mjs';
const db = Deno.env.get('SUPABASE_URL')!;
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const subject = 'https://lthomesilveira-ui.github.io/lts-wealth-/mobile/';
const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2,'0')).join('');
const respond = (status:number) => new Response(null,{status,headers:{'Cache-Control':'no-store','Access-Control-Allow-Origin':'https://lthomesilveira-ui.github.io'}});
async function rpc(p_op:string,p_token:string,p_data:Record<string,unknown>={}) {
 const res=await fetch(db+'/rest/v1/rpc/lts_push_delivery_v529',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(4500),
  headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},
  body:JSON.stringify({p_op,p_token,p_data})
 });
 if(!res.ok){await res.body?.cancel();throw Error(res.status===403?'access':'backend');}
 return res.json();
}
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST'||Number(req.headers.get('content-length'))>384)return respond(400);
 let body;
 try{const text=await req.text(); if(text.length>384)return respond(400);body=JSON.parse(text);}catch{return respond(400);}
 const valid=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
 try{
  if(valid(body?.receipt)){await rpc('shown',body.receipt);return respond(204);}
  if(!valid(body?.dispatch))return respond(403);
  const token=body.dispatch,receipt=hex();
  const job=await rpc('take',token,{receipt});
  if(job.bootstrap){
   await rpc('init',token,await generateVapidKeys());
  }else{
   const res=await sendPush(job.subscription,job.vapid,subject,{type:job.type,receipt});
   await rpc('finish',token,{status:res.status,retryAfter:res.retryAfter});
  }
  return respond(204);
 }catch(e){return respond(e instanceof Error&&e.message==='access'?403:503);}
});
