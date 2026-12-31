/* A classification reader may lose admission when the banking snapshot changes. */
(function (root) {
  'use strict';
  const queues = new Set([
    'lts_browser_income_review_queue_v296',
    'lts_browser_expense_review_queue_v229',
    'lts_browser_card_review_queue_v312'
  ]);
  function transient(issue) {
    if (!issue) return false;
    if ([401, 403].includes(issue.status)) return false;
    if ([408, 429, 502, 503, 504].includes(issue.status)) return true;
    if (['40001', '55000', '57014', 'NETWORK', 'DEADLINE'].includes(issue.code)) return true;
    return /^(?:aborted|aborterror(?::.*)?|the operation was aborted\.?|signal is aborted without reason|failed to fetch|load failed|networkerror when attempting to fetch resource\.?|canceling statement due to statement timeout|expense review is waiting for the existing product refresh)$/i.test(issue.message || '');
  }
  function deferred(issue) {
    return issue?.code==='55000' && /^Expense review is waiting for the existing product refresh$/i.test(issue.diagnostic||issue.message||'');
  }
  function confirmed(reply,row) {
    return reply?.ok===true && reply.resolved===true && !!row.source_ref && !!row.source_table &&
      reply.source_table===row.source_table && reply.source_ref===row.source_ref;
  }
  function withoutResolved(data,row) {
    if(!data)return null;
    const keep=x=>x.source_table!==row.source_table || x.source_ref!==row.source_ref;
    const rows=data.rows.filter(keep),removed=data.rows.length-rows.length;
    const decision_rows=data.decision_rows?.filter(keep);
    return {...data,rows,decision_rows,row_count:decision_rows?.length??Math.max(0,data.row_count-removed),
      matched_count:Math.max(0,data.matched_count-removed)};
  }
  async function read(rpc, name, args, applicable) {
    if (!queues.has(name)) throw Error('Unknown classification queue');
    let result;
    try {
      result = await rpc(name, args);
    } catch (error) {
      if (!transient(error)) throw error;
      result = {data: null, error};
    }
    // A protected queue cannot become ready by immediately repeating the same read.
    if (name==='lts_browser_expense_review_queue_v229' && deferred(result?.error)) return result;
    if (!transient(result?.error) || !applicable()) return result;
    await new Promise(resolve => setTimeout(resolve, 750));
    if (!applicable()) return result;
    return rpc(name, args);
  }
  // A deadline limits the wait for a receipt. Never replay or cancel the original writer.
  async function once(operation,ms=25000) {
    let timer;
    const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('unconfirmed')),ms);});
    try{return await Promise.race([operation(),timeout]);}
    finally{clearTimeout(timer);}
  }
  function afterReceipt(operation,onFailure) {
    try{Promise.resolve(operation()).catch(onFailure);}
    catch{onFailure();}
  }
  const api = {read,deferred,confirmed,withoutResolved,once,afterReceipt};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LTSReviewRead = api;
})(typeof window === 'undefined' ? null : window);
