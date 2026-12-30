'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const n=require('../releases/v553/chat-language.js');
const context={needCategory:true,categories:['Presentes','Brinquedos e presentes','Restaurantes','Saúde','Vestuário','Educação','Farmácia','Despesas Organon'],people:['Lucas','Larissa','Benjamin','Rafiki']};
for(const [input,category,beneficiary]of [
  ['Essa compra foi presentes','Presentes',null],['foi presentes','Presentes',null],['presente','Presentes',null],
  ['É SAÚDE da Larissa!','Saúde','Larissa'],['e saude da Larissa','Saúde','Larissa'],['restaurante','Restaurantes',null],
  ['foi em restaurantes','Restaurantes',null],['essa despesa foi de educação do Benjamin','Educação','Benjamin'],
  ['roupas para Larissa','Vestuário','Larissa'],['lembrancinhas','Presentes',null],['consulta da Larissa','Saúde','Larissa'],
  ['farmácia','Farmácia',null],['despesas Organon','Despesas Organon',null],['presentes de Natal','Presentes',null]
])test('existing catalog: '+input,()=>{const r=n.interpret(input,context);assert.equal(r.ready,true,JSON.stringify(r));assert.equal(r.category,category);assert.equal(r.beneficiary,beneficiary);assert(context.categories.includes(r.category));});
for(const input of ['pula','pular','pule','depois','deixa para depois'])test('skip: '+input,()=>assert.equal(n.interpret(input,context).intent,'skip'));
for(const input of ['todas assim','aplica em todas'])test('bounded bulk intent: '+input,()=>assert.equal(n.interpret(input,context).intent,'bulk'));
for(const input of ['não, foi presentes','corrige para presentes','não foi saúde, foi presentes'])test('correction: '+input,()=>{const r=n.interpret(input,context);assert.equal(r.intent,'correct');assert.equal(r.category,'Presentes');assert(r.ready);});
test('Saúde asks for an existing person; incremental answer retains category',()=>{const r=n.interpret('foi saúde',context);assert.equal(r.ready,false);assert.equal(r.ask,'Saúde de quem?');assert.deepEqual(r.choices.map(x=>x.value),context.people);const next=n.interpret('da Larissa',{...context,category:r.category});assert(next.ready);assert.equal(next.category,'Saúde');assert.equal(next.beneficiary,'Larissa');});
test('two existing categories or people ask a specific question, never save',()=>{for(const input of ['presentes ou saúde','saúde da Larissa e do Lucas']){const r=n.interpret(input,context);assert(!r.ready);assert(r.choices.length>=2);}});
test('does not create categories or people from unrecognized text',()=>{for(const input of ['categoria completamente nova','presentes para Pessoa Nova','talvez foi saúde'])assert(!n.interpret(input,context).ready);const r=n.interpret('restaurante',{...context,categories:['Presentes']});assert(!r.ready);assert.equal(r.category,null);});
test('no personal attribution from store, current date, or category alone',()=>{const r=n.interpret('saúde',{...context,item:{r:{description:'Clínica de teste'}}});assert(!r.beneficiary);assert(!r.ready);const gift=n.interpret('presentes',context);assert(gift.ready);assert.equal(gift.beneficiary,null);});
test('scoped catalog aliases remain canonical and singular does not invent values',()=>{const r=n.interpret('transportes',{...context,categories:[{value:'Táxi/Uber',label:'Táxi/Uber',aliases:new Set(['transportes'])}]});assert.equal(r.category,'Táxi/Uber');assert(r.ready);});
test('single category outranks longer labels that contain it',()=>{const r=n.interpret('Essa compra foi presentes',context);assert.equal(r.category,'Presentes');assert.equal(r.candidates.length,1);});
test('suggestions only contain allowed catalog values; marketplace is never a person or a rule',()=>{for(const description of ['Loja de teste','RI HAPPY','Mercado Livre','Shopee','Farmácia']){const s=n.suggestions({r:{description}},context.categories);assert(s.every(o=>context.categories.includes(o.value)));assert(s.every(o=>!o.beneficiary&&!o.rule));}});
test('a series needs exact received references; merchant and amount are insufficient',()=>{const item={kind:'card',r:{description:'Loja de teste',amount:17.25,series_size:3,source_refs:['a','b','c']}};assert.equal(n.seriesCount(item),3);assert.equal(n.seriesCount({...item,r:{...item.r,source_refs:['a']}}),1);assert.equal(n.seriesCount({...item,r:{...item.r,confirmed_exceptions:[{}]}}),1);assert.equal(n.seriesCount({...item,r:{...item.r,conflict:true}}),1);});
