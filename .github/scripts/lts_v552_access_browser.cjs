'use strict';
const {chromium,webkit}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const base='http://127.0.0.1:8788',out='qa/v552';fs.mkdirSync(out,{recursive:true});
async function check(browser,engine,width,kind){
 const ctx=await browser.newContext({viewport:{width,height:900}}),page=await ctx.newPage();let release,requests=0;
 const held=new Promise(r=>release=r);
 await ctx.addInitScript(()=>localStorage.setItem('lts_supabase_session_v1',JSON.stringify({access_token:'synthetic-expired',refresh_token:'synthetic-refresh',expires_at:1,user:{id:'synthetic-owner'}})));
 await ctx.route('**/*.supabase.co/**',async route=>{requests++;await held;return route.abort().catch(()=>{});});
 try{
  const start=performance.now();await page.goto(base+(kind==='root'?'/':'/releases/v552/app.html'),{waitUntil:'domcontentloaded'});
  const ui=kind==='root'?page:page.frameLocator('#shell');
  await ui.getByRole('button',{name:'Tentar novamente',exact:true}).waitFor({timeout:13000});
  const elapsed=(performance.now()-start)/1000;
  assert(elapsed>=7.8&&elapsed<12,'the default auth deadline must expose a recovery action in about eight seconds: '+elapsed);
  const scope=kind==='root'?page:page.frames().find(f=>f.url().includes('/releases/v552/index.html'));
  const retained=await scope.evaluate(()=>JSON.parse(localStorage.getItem('lts_supabase_session_v1')).refresh_token==='synthetic-refresh');assert(retained);
  const copy=await ui.locator('body').innerText();assert.doesNotMatch(copy,/Failed to fetch|RPC|SQLSTATE|raw_hash/);
  assert.equal(requests,1,'one single-flight refresh, with no password prompt or financial request');
  await page.screenshot({path:out+'/'+engine+'-'+width+'-'+kind+'-access-recovery.png'});
  return {engine,width,kind,pass:true,synthetic_data:true,private_session:false,recovery_seconds:Number(elapsed.toFixed(3)),retained_session:true,requests};
 }finally{release();await ctx.close();}
}
(async()=>{const results=[];for(const[engine,type]of[['chromium',chromium],['webkit',webkit]]){const b=await type.launch();try{results.push(...await Promise.all([393,1366].flatMap(width=>['root','mobile'].map(kind=>check(b,engine,width,kind)))));}finally{await b.close();}}fs.writeFileSync(out+'/access-result.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));})().catch(e=>{console.error(e);process.exitCode=1;});
