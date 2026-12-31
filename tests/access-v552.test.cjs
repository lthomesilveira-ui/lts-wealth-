'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const accessRelease=process.env.LTS_ACCESS_RELEASE||'v552';
const source=fs.readFileSync('releases/'+accessRelease+'/access.js','utf8');
const makeStorage=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k),data};};
function harness(fetch){const localStorage=makeStorage(),sessionStorage=makeStorage(),window={fetch,localStorage,sessionStorage,LTSAccess552Options:{scope:'root',timeoutMs:15,backoffMs:1}};
 const ctx=vm.createContext({window,setTimeout,clearTimeout,AbortController,Date,Math,Promise,Map,Set,JSON,Error});vm.runInContext(source,ctx);
 return {api:window.LTSAccess552,localStorage,sessionStorage,window};}
const user={id:'test-owner'},session={access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_at:4102444800,user};
const response=(status,data)=>({ok:status>=200&&status<300,status,json:async()=>data});
test('a refresh timeout preserves the local session and reports a bounded recoverable error',async()=>{
 let calls=0;const h=harness(()=>{calls++;return new Promise(()=>{});});h.localStorage.setItem('lts_supabase_session_v1',JSON.stringify({...session,expires_at:1}));
 const start=Date.now(),r=await h.api.createClient('https://example.invalid','public-test').auth.getSession();
 assert.equal(r.error.code,'DEADLINE');assert(Date.now()-start<500);assert.equal(JSON.parse(h.localStorage.getItem('lts_supabase_session_v1')).refresh_token,'synthetic-refresh');
 const repeated=await h.api.createClient('https://example.invalid','public-test').auth.getSession();assert.equal(repeated.error.code,'DEADLINE');assert.equal(calls,1,'the startup handoff must not repeat the same failed refresh immediately');
});
test('concurrent clients share one refresh and a newer logout cannot be undone by a delayed reply',async()=>{
 let calls=0,finish;const h=harness(()=>{calls++;return new Promise(r=>finish=r);});h.localStorage.setItem('lts_supabase_session_v1',JSON.stringify({...session,expires_at:1}));
 const c=h.api.createClient('https://example.invalid','test'),a=c.auth.getSession(),b=h.api.createClient('https://example.invalid','test').auth.getSession();
 finish(response(200,{...session,access_token:'renewed',refresh_token:'renewed-refresh',expires_in:3600}));
 assert.equal((await a).data.session.access_token,'renewed');assert.equal((await b).data.session.access_token,'renewed');assert.equal(calls,1);
 h.localStorage.setItem('lts_supabase_session_v1',JSON.stringify({...session,expires_at:1}));const pending=c.auth.getSession();h.localStorage.removeItem('lts_supabase_session_v1');
 finish(response(200,{...session,refresh_token:'late-refresh'}));assert((await pending).error);assert.equal(h.localStorage.getItem('lts_supabase_session_v1'),null);
});
test('a gateway failure retries an explicit read with backoff and never replays a financial writer',async()=>{
 const calls=[];const h=harness(async url=>{calls.push({url,at:Date.now()});return response(522,{message:'Origin unavailable'});});h.localStorage.setItem('lts_supabase_session_v1',JSON.stringify(session));
 const c=h.api.createClient('https://example.invalid','test');const r=await c.rpc('lts_browser_card_review_queue_v312');assert.equal(r.error.status,522);assert.equal(calls.length,2);assert(calls[1].at>calls[0].at);
 await c.rpc('lts_browser_card_review_save_v312',{p_source_id:'fictional'});assert.equal(calls.length,3);
});
test('invalid credentials and cancelled reads are never retried',async()=>{
 let calls=0;const h=harness(async()=>{calls++;return response(401,{error_code:'invalid_credentials',message:'Invalid credentials'});});h.localStorage.setItem('lts_supabase_session_v1',JSON.stringify(session));
 assert.equal((await h.api.createClient('https://example.invalid','test').rpc('lts_browser_product_v1')).error.status,401);assert.equal(calls,1);
 const abort=new AbortController();abort.abort();await h.api.createClient('https://example.invalid','test').rpc('lts_browser_product_v1',{}, {signal:abort.signal});assert.equal(calls,1);
});
test('network errors remain compatible with the matching projection recovery consumer',async()=>{
 const legacy=fs.readFileSync('releases/'+accessRelease+'/lts-v412-projection-policy.js','utf8');
 const body=legacy.slice(legacy.indexOf('function retryablePolicyRead(error)'),legacy.indexOf('    async function readPolicy('));
 const retryable=vm.runInNewContext('('+body.trim()+')');
 const h=harness(async()=>{throw TypeError('Failed to fetch');});h.localStorage.setItem('lts_supabase_session_v1',JSON.stringify(session));
 const r=await h.api.createClient('https://example.invalid','test').rpc('lts_browser_projection_policy_v412');assert.equal(r.error.code,'NETWORK');assert.equal(retryable(r.error),true);
 const slow=harness(()=>new Promise(()=>{}));slow.localStorage.setItem('lts_supabase_session_v1',JSON.stringify(session));
 const t=await slow.api.createClient('https://example.invalid','test').rpc('lts_browser_projection_policy_v412');assert.equal(retryable(t.error),true);
});
test('only an explicitly complete owner-scoped snapshot is cached; a partial response cannot replace it',()=>{
 const h=harness(async()=>response(200,{}));h.localStorage.setItem('lts_supabase_session_v1',JSON.stringify(session));
 const payload={source_complete:true,mvp:{dashboard:{position:{bank_cash:17.25}}}};
 assert.equal(h.api.snapshots.put(user.id,payload),true);assert.equal(h.api.snapshots.put(user.id,{mvp:{}}),false);
 assert.equal(h.api.snapshots.put(user.id,{...payload,complete:false}),false);assert.equal(h.api.snapshots.get(user.id).payload.mvp.dashboard.position.bank_cash,17.25);
 assert.equal(h.api.snapshots.get('another-owner'),null);h.localStorage.setItem('lts_supabase_session_v1',JSON.stringify({...session,user:{id:'another-owner'}}));assert.equal(h.api.snapshots.get(user.id),null);
});
test('a lost classification receipt stays in the durable outbox after recreating the app; another user cannot see it',()=>{
 const {create}=require('../releases/v552/review-outbox.js'),storage=makeStorage(),first=create(storage),item={kind:'card',key:'card|fictional',r:{source_ref:'fictional',amount:17.25}};
 first.put('test-owner',{key:item.key,item,choice:{category:'Presentes'},phase:'unconfirmed'});
 const restored=create(storage);assert.equal(restored.list('test-owner')[0].phase,'unconfirmed');assert.deepEqual(restored.list('another-owner'),[]);
 restored.receipt('test-owner','another-source');assert.equal(restored.list('test-owner').length,1);restored.receipt('test-owner',item.key);assert.deepEqual(restored.list('test-owner'),[]);
});
test('a full or damaged local store fails visibly without discarding earlier answers',()=>{
 const {create}=require('../releases/v552/review-outbox.js'),storage=makeStorage(),outbox=create(storage);
 storage.setItem('lts_review_outbox_552:test-owner','broken');assert.throws(()=>outbox.list('test-owner'));assert.equal(storage.getItem('lts_review_outbox_552:test-owner'),'broken');
 storage.removeItem('lts_review_outbox_552:test-owner');storage.setItem=()=>{throw Error('Storage full');};assert.throws(()=>outbox.put('test-owner',{key:'a',item:{},choice:{category:'Presentes'}}),/Storage full/);
});

test('translated deferred admission retains its diagnostic and never becomes an immediate reread',async()=>{
 const raw='Expense review is waiting for the existing product refresh';
 const S={rpc:async()=>({data:null,error:{code:'55000',status:400,message:'Não foi possível concluir a consulta.',diagnostic:raw}})};
 vm.runInNewContext(fs.readFileSync('releases/v557/recovery-v556.js','utf8'),{S,window:{},setTimeout,Math,Promise});
 const reply=await S.rpc('lts_browser_expense_review_queue_v229',{});
 assert.equal(reply.error.diagnostic,raw);assert.doesNotMatch(reply.error.message,/Expense review/);
 assert.equal(require('../releases/v557/lts-review-read.js').deferred(reply.error),true);
});
