'use strict';
// Invented data only. Deliberately different current positions and projections.
const prior=require('./lts_root_v550_fixture.cjs');
function product(){
 const p=prior.product();
 p.dashboard.position={as_of:'2026-12-28',accounts:[{institution:'Itaú',balance:700,as_of:'2026-12-28T10:00:00-03:00'},{institution:'Bradesco',balance:300,as_of:'2026-12-28T11:00:00-03:00'},{institution:'C6',balance:0,as_of:'2026-12-28T12:00:00-03:00'}],assets:[{name:'Cofrinho de teste',value_brl:200,as_of:'2026-12-28',available_now:true,liquidity_class:'D+0'}],bank_cash:1000,liquid_d0_assets:200};
 p.wealth_executive.liquidity={bank_cash:1000,d0:200,d3:25,fgts_contingency:0,future_awards_excluded:9000};
 p.wealth_executive.summary.liquidity_through_d3=1225;
 p.planning_executive={period:{from:'2026-12-28',to:'2027-12-28'},summary:{worst_balance:0,gap_episode_count:0},gap_episodes:[],layers:[{id:'cash',label:'Caixa',starting_amount:900,first_need_next_layer:'2027-01-05'},{id:'d01',label:'Cofrinho / D+0-D+1',starting_amount:200},{id:'rsu_vested',label:'RSU vested',starting_amount:25},{id:'future_vestings',label:'Novos vestings programados',starting_amount:0,worst_balance:300}]};
 return p;
}
function response(name,args){
 if(name==='lts_browser_product_v1')return{ok:true,mvp:product()};
 if(name==='lts_browser_expense_executive_v3')return prior.response(name,args);
 if(name==='lts_browser_flow_v3'){
  const r=prior.response(name,args);
  r.flow.current_future.days.forEach((d,i)=>{const cash=-400-i*100,c=d.fix86_columns;c.saldo_anterior=i?cash+100:cash;c.saldo_final=cash;c.entradas=0;c.saidas=i?100:0;c.liq_d0_1_recurso=200;c.rsus_vested=25;c.fgts=0;c.saldo_apos_d0_1=cash+200;c.liq_d0_1=cash+200;c.saldo_apos_rsu=cash+225;c.saldo_apos_fgts=cash+225;d.Consolidado.bank_balance=cash;d.Itaú.balance=cash;});
  return r;
 }
 throw Error('Unexpected read '+name);
}
module.exports={product,response};
