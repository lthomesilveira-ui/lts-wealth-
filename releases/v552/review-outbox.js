/* Private local drafts only. This module never sends a financial decision. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LTSReviewOutbox552=api.create(root.localStorage);})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const prefix='lts_review_outbox_552:';
  function create(storage){
    function list(owner){
      if(!owner)return [];
      const raw=storage.getItem(prefix+owner);
      if(raw==null)return [];
      const data=JSON.parse(raw);
      if(!Array.isArray(data)||data.some(x=>x.owner!==owner||!x.key||!x.item||!x.choice))throw Error('Não foi possível recuperar suas respostas neste aparelho.');
      return data;
    }
    function put(owner,job){
      if(!owner||!job?.key||!job.item||!job.choice)throw Error('Não foi possível guardar a resposta.');
      const jobs=list(owner),index=jobs.findIndex(x=>x.key===job.key);
      const previous=jobs[index],entry={...previous,...job,owner,created:previous?.created||Date.now(),updated:Date.now()};
      if(index<0&&jobs.length>=60)throw Error('Há respostas aguardando confirmação. Confira as anteriores antes de continuar.');
      if(index<0)jobs.push(entry);else jobs[index]=entry;
      const encoded=JSON.stringify(jobs);
      if(encoded.length>350000)throw Error('Não foi possível guardar a resposta neste aparelho.');
      storage.setItem(prefix+owner,encoded);
      if(storage.getItem(prefix+owner)!==encoded)throw Error('Não foi possível guardar a resposta neste aparelho.');
      return entry;
    }
    function receipt(owner,key){const jobs=list(owner).filter(x=>x.key!==key);storage.setItem(prefix+owner,JSON.stringify(jobs));}
    return {list,put,receipt};
  }
  return {create};
});
