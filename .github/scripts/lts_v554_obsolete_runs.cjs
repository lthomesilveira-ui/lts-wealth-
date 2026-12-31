'use strict';
// Only superseded validations on this PR's isolated branch; never main or a
// scheduled run. Current checks and their required status remain untouched.
const branch=process.env.VALIDATION_BRANCH,head=process.env.VALIDATION_HEAD,repo=process.env.GITHUB_REPOSITORY,token=process.env.VALIDATION_TOKEN;
if(!['work/v554-accept-suggestion','work/v554-release-recovery'].includes(branch)||repo!=='lthomesilveira-ui/lts-wealth-'||!/^[0-9a-f]{40}$/.test(head||'')||!token)throw Error('Missing validation scope');
const headers={Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28'};
async function request(path,method='GET'){
 const r=await fetch('https://api.github.com/repos/'+repo+path,{method,headers});
 if(method==='POST'&&[202,409].includes(r.status))return;
 if(!r.ok)throw Error('Validation API status '+r.status);
 return r.json();
}
(async()=>{
 const ref=await request('/git/ref/heads/'+branch);
 if(ref.object?.sha!==head){console.log('Branch moved; preserving newer validations.');return;}
 const obsolete=[];
 for(let page=1;page<=12;page++){
  const data=await request('/actions/runs?branch='+encodeURIComponent(branch)+'&per_page=100&page='+page);
  for(const r of data.workflow_runs||[])if(r.head_branch===branch&&r.head_sha!==head&&r.status!=='completed'&&['push','pull_request'].includes(r.event)&&r.id!==Number(process.env.GITHUB_RUN_ID))obsolete.push(r.id);
  if((data.workflow_runs||[]).length<100)break;
 }
 for(const id of obsolete){await request('/actions/runs/'+id+'/cancel','POST');console.log('Cancelled superseded validation '+id);}
 console.log('Current commit preserved; superseded validations requested to stop: '+obsolete.length);
})().catch(e=>{console.error(e.message);process.exitCode=1;});
