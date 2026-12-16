'use strict';
// Local browser acceptance. Push service, notification permission and all backend data
// are synthetic. Actual launcher, app frames and Service Worker are served unmodified.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(process.env.LTS_PROJECT_ROOT||process.cwd());
const fixture=require(path.join(root,'.github/scripts/lts_v379_fixtures.cjs'));
const empty=require(path.join(root,'.github/scripts/lts_v393_fixtures.cjs')).empty;
const session={access_token:'mock-access',refresh_token:'mock-refresh',expires_at:4102444800,
  user:{id:'00000000-0000-4000-8000-000000000001',email:'viewer@example.invalid'}};
const point=()=>crypto.createECDH('prime256v1').generateKeys().toString('base64url');
const key=point();
const subscription={endpoint:'https://web.push.apple.com/mock-service-synthetic-identifier',expirationTime:null,
  keys:{p256dh:point(),auth:crypto.randomBytes(16).toString('base64url')}};
const names={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css',
  '.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const stage=path.join(__dirname,'gh/out');
const base=path.resolve(process.env.LTS_PUSH_PREVIEW||(fs.existsSync(stage)?stage:root));
const {release}=JSON.parse(fs.readFileSync(path.join(base,'mobile/current.json'),'utf8'));
assert.match(release,/^v[0-9]+$/);
const allowed=new RegExp('^(?:mobile|releases/'+release+')/[A-Za-z0-9._-]+$');
const port=async server=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return 'http://127.0.0.1:'+server.address().port};
function serve(req,res){
  const pathname=new URL(req.url,'http://127.0.0.1').pathname.replace(/^\/(?:lts-wealth-\/)?/,'');
  if(pathname==='test-push-monitor'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('monitor');}
  const file=pathname.endsWith('/')?pathname+'index.html':pathname;
  if(!allowed.test(file)||!names[path.extname(file)]){
    res.writeHead(404);return res.end();
  }
  const src=path.join(base,file);
  if(!fs.existsSync(src)){res.writeHead(404);return res.end();}
  res.writeHead(200,{'Content-Type':names[path.extname(file)]+'; charset=utf-8','Cache-Control':'no-store'});
  res.end(fs.readFileSync(src));
}
function installMocks({subscription,session,standalone,permit,loggedIn,serviceUnavailable}){
  if(window!==window.top||location.hostname!=='127.0.0.1')return;
  if(loggedIn)localStorage.setItem('lts_supabase_session_v1',JSON.stringify(session));
  sessionStorage.setItem('lts_of_open_refresh_at',String(Date.now()));
  Object.defineProperty(navigator,'standalone',{get:()=>standalone});
  window.__interactions=[];
  const record=event=>window.__interactions.push(event);
  let decision=localStorage.getItem('test-permission')||'default';
  if(serviceUnavailable){Object.defineProperty(window,'PushManager',{value:undefined});Object.defineProperty(navigator,'serviceWorker',{value:undefined});return;}
  Object.defineProperty(Notification,'permission',{get:()=>decision,configurable:true});
  Object.defineProperty(Notification,'requestPermission',{value:async()=>{
    record({action:'ask',userGesture:navigator.userActivation.isActive});
    decision=permit?'granted':'denied';localStorage.setItem('test-permission',decision);
    return decision;
  }});
  const unpack=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  const local=()=>({...subscription,getKey:name=>unpack(subscription.keys[name]).buffer,
     options:{applicationServerKey:unpack(localStorage.getItem('test-subscription')).buffer,userVisibleOnly:true},
     toJSON:()=>subscription,
     unsubscribe:async()=>{record({action:'unsubscribe'});localStorage.removeItem('test-subscription');return true;}});
  const manager={
    permissionState:async()=>decision,
    getSubscription:async()=>localStorage.getItem('test-subscription')?local():null,
    subscribe:async opts=>{
      if(decision!=='granted')throw Error('Permission not granted');
      const vapid=btoa(String.fromCharCode(...new Uint8Array(opts.applicationServerKey))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
      record({action:'subscribe',visible:opts.userVisibleOnly,vapid});
      localStorage.setItem('test-subscription',vapid);return local();
    }
  };
  Object.defineProperty(ServiceWorkerRegistration.prototype,'pushManager',{get:()=>manager});
}
async function build(browser,origin,{prefix='',width=390,standalone=true,permit=true,loggedIn=true,serviceUnavailable=false}={}){
  const ctx=await browser.newContext({viewport:{width,height:width>640?840:844},isMobile:width<=640,hasTouch:width<=640,locale:'pt-BR',timezoneId:'America/Sao_Paulo',
    userAgent:width<=640?'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1':undefined});

  await ctx.addInitScript(installMocks,{session,subscription,standalone,permit,loggedIn,serviceUnavailable});
  const events=[],errors=[],traffic=[],scope=origin+prefix+'/mobile/';
  const state={enabled:false,failOn:false};
  ctx.on('page',p=>p.on('pageerror',e=>errors.push(String(e))));
  ctx.setDefaultTimeout(8000);
  await ctx.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url());
    if(u.origin===origin)return r.continue();
    const name=u.pathname.split('/').pop();
    if(!u.hostname.endsWith('.supabase.co'))return r.abort();
    const args=JSON.parse(req.postData()||'{}');
    const reply=json=>r.fulfill({json});
    traffic.push(name);
    if(name==='token')return loggedIn?reply(session):r.fulfill({status:401,json:{error:'unauthorized'}});
    if(name==='lts_chat_device_v529'){
      events.push(args);const {p_action,p_device}=args;
      if(p_action==='on'&&state.failOn)return r.fulfill({status:503,json:{message:'simulated'}})
      if(p_action==='on')state.enabled=true;
      if(p_action==='off')state.enabled=false;
      return reply({key,enabled:state.enabled&&p_device?.endpoint===subscription.endpoint,accepted:null,shown:null,failures:0});
    }
    if(name==='lts_chat_history_v529')return reply([]);
    if(name==='lts_browser_product_v1')return reply({ok:true,mvp:fixture.product()});
    if(/_review_queue_v/.test(name))return reply({ok:true,from:args.p_from,to:args.p_to,row_count:0,matched_count:0,additional_count:0,offset:0,next_offset:null,rows:[],projection_decisions:[],category_options:[]});
    if(/^lts_browser_card_cycles_/.test(name))return reply(fixture.cards());
    if(/recurring_future_gap/.test(name))return reply(fixture.recurring());
    if(name==='lts_browser_month_overview_v393')return reply(empty(args,'2026-12-15'));
    if(/^lts_browser_monthly_/.test(name))return reply(fixture.monthly(args.p_from,args.p_to));
    if(name==='lts_browser_recurring_plans_v366')return reply({ok:true,rules:[]});
    if(/_save_|_apply_|_delete_|_confirm_|_upload_|_mutate_|_classify_|_classification_|_create_|_update_/.test(name)){errors.push('unwanted mutation '+name);return r.abort()}
    return reply(fixture.response(name,args));
  });
  return {ctx,events,errors,traffic,scope,state,width};
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(func,msg,ms=6000){
  const end=Date.now()+ms;
  do{const result=await func();if(result)return result;await pause(50)}while(Date.now()<end);
  throw Error('Timed out: '+msg);
}
async function launch(h,url=h.scope+'?source=home-screen'){
  const page=await h.ctx.newPage();
  await page.goto(url,{waitUntil:'domcontentloaded'});
  const frame=await until(()=>page.frames().find(f=>f.url().includes('/releases/'+release+'/index.html')),'inner app frame '+url);
  return {page,frame,button:frame.locator('#wealthChat .wc-notice button'),dialog:frame.locator('#wealthChat[open]')};
}
async function ready(h,app,deep=false){
  const {frame,dialog,button}=app;
  await frame.locator('#wealthChatOpen').waitFor({state:'attached'});
  if(!deep){
    assert.equal(await dialog.count(),0,'normal opening does not force the chat');
    await frame.locator('#wealthChatOpen').click();
  }
  await dialog.waitFor({state:'visible'});
  await until(async()=>!await button.isDisabled()||await button.getAttribute('data-enabled')!==null,'chat push initial state');
  const size=await dialog.evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,width:innerWidth,overflow:el.scrollWidth-el.clientWidth}));
  assert(size.left>=-1&&size.right<=size.width+1&&size.overflow<=2,'chat fits the viewport '+JSON.stringify(size));
  assert.deepEqual(h.errors,[]);
}
async function check(scenario,browser,origin,opts,test){
  const h=await build(browser,origin,opts);
  try{
    await test(h);
    assert.deepEqual(h.errors,[]);
    console.log('PASS',scenario,'width',h.width,'actions',h.events.map(e=>e.p_action).join(',')||'none');
  }catch(e){
    for(const p of h.ctx.pages())for(const f of p.frames())if(f.url().includes(release+'/index'))console.log('frame',await f.evaluate(()=>({phase:document.body.dataset.ltsBootState,chat:!!window.LTSWealthChat,push:!!window.LTSWealthPush,notice:document.querySelector('.wc-notice')?.textContent,launcher:!!document.querySelector('#wealthChatOpen')})).catch(()=>null));
    console.error('FAIL',scenario,{events:h.events.map(e=>e.p_action),errors:h.errors,traffic:h.traffic.slice(-7)});throw e;
  }finally{await h.ctx.close()}
}
// Chrome DevTools supplies the local push event directly. Permission and subscriptions
// are mocked, so there is no push service request. A monitor outside the worker scope
// lets us issue delivery after the app window itself has closed.
async function monitor(h){
  const observer=await h.ctx.newPage();
  await observer.goto(new URL('/test-push-monitor',h.scope).href);
  const cdp=await h.ctx.newCDPSession(observer);
  let registrationId;
  cdp.on('ServiceWorker.workerRegistrationUpdated',({registrations})=>{
    for(const r of registrations)if(!r.isDeleted&&r.scopeURL===h.scope)registrationId=r.registrationId;
  });
  await cdp.send('ServiceWorker.enable');
  return async payload=>{
    await until(()=>registrationId,'real worker registration for '+h.scope);
    const worker=await until(()=>h.ctx.serviceWorkers().find(w=>w.url().startsWith(h.scope+'wealth-sw.js')),'real wealth worker');
    await worker.evaluate(async()=>{
      self.__mockNotification=null;
      self.__events=[];
      if(!self.__instrumented){
        self.__instrumented=true;
        // Headless Chromium disallows the OS prompt in the worker. Capture the native
        // presentation boundary and perform all payload checks there.
        self.registration.showNotification=async(title,options)=>{
          self.__mockNotification={...options,title,close(){self.__mockNotification=null}};
          self.__events.push(['shown',title,options]);
        };
        self.fetch=async(url,options)=>{
          self.__events.push(['receipt',url,options?.body,options?.mode,options?.redirect,options?.credentials]);return new Response(null,{status:204});
        };
      }
    });
    await cdp.send('ServiceWorker.deliverPushMessage',{origin:new URL(h.scope).origin,registrationId,data:JSON.stringify(payload)});
    const events=await until(()=>worker.evaluate(n=>self.__events?.length>=n&&self.__events,payload.receipt?.length===64?2:1),'local SW display and acknowledgment');
    assert.equal(events[0][0],'shown');
    assert.equal(events[0][1],'LTS Wealth');
    const options=events[0][2];
    assert.equal(options.tag,'wealth-pending');
    assert.equal(options.icon,h.scope+'icon-192.png');
    assert.deepEqual(options.data,{action:'chat'});
    assert.match(options.body,payload.type==='active'?/Avisos ativados/:/pendências/);
    assert.doesNotMatch(JSON.stringify(options),/R\$|CONFIDENTIAL|redirect|receipt|malicious/);
    if(payload.receipt?.length===64){
      assert.equal(events.length,2);assert.equal(events[1][0],'receipt');
      assert.deepEqual(JSON.parse(events[1][2]),{receipt:payload.receipt});assert.deepEqual(events[1].slice(3),['cors','error','omit']);
    }else assert.equal(events.length,1);
    return worker;
  };
}
async function dispatchClick(worker){
  // Synthetic notificationclick cannot receive OS user activation. Stub only the
  // gesture-gated focus/openWindow calls. Keep the real matchAll and postMessage.
  return worker.evaluate(async()=>{
    const n=self.__mockNotification;
    if(!n)throw Error('No displayed notification to click');
    let waiting;
    const calls=[];
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const focus=WindowClient.prototype.focus,open=self.clients.openWindow;
    WindowClient.prototype.focus=async function(){calls.push(['focus',this.url]);return this};
    self.clients.openWindow=async url=>{calls.push(['open',url]);return null};
    try {
      const event=new Event('notificationclick');
      Object.defineProperty(event,'notification',{value:n});
      Object.defineProperty(event,'waitUntil',{value:p=>waiting=p});
      self.dispatchEvent(event);
      if(!waiting)throw Error('No click handler');
      await waiting;
    }finally{WindowClient.prototype.focus=focus;self.clients.openWindow=open}
    return {calls,clients:windows.length};
  });
}
async function optIn(h,app){
  const {page,button}=app;
  assert.deepEqual(await page.evaluate(()=>window.__interactions),[]);
  assert(h.events.every(e=>e.p_action==='status'));
  assert.equal(await button.getAttribute('data-enabled'),'false');
  await button.click();
  await until(async()=>await button.getAttribute('data-enabled')==='true','opt-in accepted');
  const steps=await page.evaluate(()=>window.__interactions);
  assert.deepEqual(steps,[{action:'ask',userGesture:true},{action:'subscribe',visible:true,vapid:key}]);
  assert.equal(h.events.filter(e=>e.p_action==='on').length,1);
  const d=h.events.find(e=>e.p_action==='on').p_device;
  assert.equal(d.endpoint,subscription.endpoint);assert.deepEqual(d.keys,subscription.keys);assert.equal(d.vapid,key);
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
}
async function runWebPush(h){
  const dispatch=await monitor(h);
  const app=await launch(h);
  await ready(h,app);await optIn(h,app);
  await app.frame.locator('#wealthChat .wc-close').click();
  const receipt='4'.repeat(64);
  const worker=await dispatch({type:'active',receipt});
  const warm=await dispatchClick(worker);
  assert.deepEqual(warm.calls,[['focus',app.page.url()]]);
  await app.dialog.waitFor({state:'visible'});
  assert.equal(h.ctx.pages().length,2,'warm click reuses the app');
  await app.page.close();
  const sw=await dispatch({type:'pending',receipt:'invalid',body:'CONFIDENTIAL R$ 99,00',url:'https://malicious.invalid/redirect'});
  const cold=await dispatchClick(sw);
  assert.deepEqual(cold.calls,[['open',h.scope+'?chat=1']]);
  const reopened=await launch(h,cold.calls[0][1]);await ready(h,reopened,true);
  assert.equal(await reopened.button.getAttribute('data-enabled'),'true');
  assert.deepEqual(await reopened.page.evaluate(()=>window.__interactions),[]);
  assert.equal(h.events.filter(e=>e.p_action==='on').length,1,'reopening must not re-enroll');
  await reopened.button.click();
  await until(async()=>await reopened.button.getAttribute('data-enabled')==='false','opt-out accepted');
  assert.equal(h.events.filter(e=>e.p_action==='off').length,1);
  assert.equal(h.events.find(e=>e.p_action==='off').p_device.endpoint,subscription.endpoint);
  assert.equal(await reopened.page.evaluate(()=>localStorage.getItem('test-subscription')),null);
}
async function main(){
  assert(fs.existsSync(path.join(base,'mobile/wealth-sw.js')),'stage a build with its worker first');
  const server=http.createServer(serve);
  const origin=await port(server);
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(fs.existsSync(path.join(root,'chrome-test'))?path.join(root,'chrome-test'):undefined),
      // Only the loopback origin is served. build() intercepts all other requests
      // and the resolver blocks outbound DNS even in a service worker.
      args:['--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
    await check('registration, warm and cold push, reentry and revocation',browser,origin,{prefix:'/lts-wealth-'},runWebPush);
    await check('denied permission',browser,origin,{width:390,permit:false},async h=>{
      const app=await launch(h,h.scope+'?chat=1');await ready(h,app,true);await app.button.click();
      await until(async()=>await app.button.isDisabled()&&await app.frame.locator('.wc-notice').innerText().then(t=>/bloquead|Ajustes/i.test(t)),'denial feedback');
      assert.deepEqual(await app.page.evaluate(()=>window.__interactions),[{action:'ask',userGesture:true}]);
      assert(h.events.every(e=>e.p_action==='status'));
    });
    await check('web push unavailable',browser,origin,{width:390,serviceUnavailable:true},async h=>{
      const app=await launch(h,h.scope+'?chat=1');await ready(h,app,true);
      assert.equal(await app.button.getAttribute('data-enabled'),'false');
      assert.deepEqual(await app.page.evaluate(()=>window.__interactions),[]);
      assert(h.events.every(e=>e.p_action==='status'));
    });
    await check('signed-out deep link',browser,origin,{loggedIn:false,prefix:'/lts-wealth-'},async h=>{
      const app=await launch(h,h.scope+'?chat=1');
      await app.frame.waitForFunction(()=>['login','signed-out'].includes(document.body?.dataset.ltsBootState));
      assert.equal(await app.frame.locator('#wealthChatOpen,#wealthChat').count(),0);
      assert.deepEqual(await app.page.evaluate(()=>window.__interactions),[]);
      assert(!h.traffic.some(x=>x.startsWith('lts_chat_')),'no chat requests before authentication');
    });
    await check('iPhone regular browser',browser,origin,{standalone:false,width:390},async h=>{
      const app=await launch(h,h.scope+'?chat=1');await ready(h,app,true);
      assert(await app.button.isDisabled());
      assert.match(await app.frame.locator('.wc-notice').innerText(),/Tela de Início/);
      assert.deepEqual(await app.page.evaluate(()=>window.__interactions),[]);
      assert.equal(h.events.length,0);
    });
    await check('failed save and recovery',browser,origin,{width:390},async h=>{
      h.state.failOn=true;
      const app=await launch(h);await ready(h,app);
      await app.button.click();
      await until(async()=>await app.button.innerText()==='Consultar avisos','retry after API failure',12000);
      assert.equal(h.state.enabled,false);
      assert.equal(await app.button.getAttribute('data-enabled'),'false');
      h.state.failOn=false;
      await app.button.click();
      await until(async()=>await app.button.innerText()==='Ativar avisos','status on retry');
      await app.button.click();
      await until(async()=>await app.button.getAttribute('data-enabled')==='true','enroll again');
      const calls=await app.page.evaluate(()=>window.__interactions.map(e=>e.action));
      assert.deepEqual(calls,['ask','subscribe'],'retry must reuse the same subscription');
      assert.equal(h.state.enabled,true);
    });
    await check('direct link outside standalone',browser,origin,{standalone:false,width:1366,prefix:'/lts-wealth-'},async h=>{
      const app=await launch(h,h.scope+'?chat=1');await ready(h,app,true);
      assert.deepEqual(await app.page.evaluate(()=>window.__interactions),[]);
    });
  }finally{if(browser)await browser.close();server.closeAllConnections();server.close()}
}
if(require.main===module)main().catch(error=>{console.error(error.stack);process.exitCode=1});
