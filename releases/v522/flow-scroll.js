(() => {
 'use strict';
 let active=null;
 function mount(view, key) {
  if (active?.view===view) { active.measure(); return; }
  const saved=active?.key===key ? active.offset : null;
  if(active){active.observer.disconnect();window.removeEventListener('resize',active.measure);active=null;}
  if(!view)return;
  const panel=view.parentElement;
  const state={view,key,offset:{top:0,left:0}};
  function rail(label,axis){
   const bar=document.createElement('input');
   bar.type='range';bar.min='0';bar.step='1';bar.value='0';bar.hidden=true;
   bar.className='flow-scroll-rail '+axis;bar.setAttribute('aria-label',label);
   bar.setAttribute('aria-controls','flow-scroll-days');bar.setAttribute('aria-orientation',axis);
   bar.oninput=()=>{if(axis==='vertical')view.scrollTop=Number(bar.value);else view.scrollLeft=Number(bar.value);};
   panel.append(bar);return bar;
  }
  view.id='flow-scroll-days';
  const vertical=rail('Rolar dias do fluxo','vertical'),horizontal=rail('Rolar colunas do fluxo','horizontal');
  function measure(){
   if(!view.isConnected)return;
   const top=view.getBoundingClientRect().top;
   view.style.setProperty('--flow-window-height',Math.max(120,innerHeight-Math.max(0,top)-22)+'px');
   const maxY=Math.max(0,view.scrollHeight-view.clientHeight),maxX=Math.max(0,view.scrollWidth-view.clientWidth);
   for(const [bar,max,position] of [[vertical,maxY,view.scrollTop],[horizontal,maxX,view.scrollLeft]]){
    bar.max=String(max);bar.hidden=max<=1;bar.value=String(Math.round(position));
   }
   panel.classList.toggle('flow-has-y',maxY>1);panel.classList.toggle('flow-has-x',maxX>1);
  }
  panel.classList.add('flow-scroll-frame');
  view.addEventListener('scroll',()=>{
   state.offset={top:view.scrollTop,left:view.scrollLeft};
   vertical.value=String(Math.round(view.scrollTop));horizontal.value=String(Math.round(view.scrollLeft));
  },{passive:true});
  const observer=new ResizeObserver(measure);
  observer.observe(view);const controls=panel.previousElementSibling;if(controls)observer.observe(controls);
  window.addEventListener('resize',measure,{passive:true});
  active=Object.assign(state,{observer,measure});
  measure();
  if(saved){view.scrollTop=saved.top;view.scrollLeft=saved.left;state.offset={...saved};measure();}
 }
 window.LTSFlowScroll={mount};
})();
