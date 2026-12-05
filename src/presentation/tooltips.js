// Adaptador de interfaz: tooltips que funcionan con mouse, teclado y toque.
// Se muestran fuera de la tabla para que el scroll horizontal no los recorte.
export function initTooltips(resolveNote){
  const tip=document.getElementById('suite-tooltip');
  if(!tip)return;
  let active=null,pinned=false;
  const trigger=e=>e.target instanceof Element?e.target.closest('[data-help],[data-product-note]'):null;
  const content=button=>button?.dataset.help || (button?.dataset.productNote?resolveNote(button.dataset.productNote):'') || '';
  function position(){
    if(!active||tip.hidden)return;
    const r=active.getBoundingClientRect();
    // Iniciar dentro de la pantalla para obtener sus medidas reales.
    tip.style.left='12px';tip.style.top='12px';
    const width=tip.getBoundingClientRect().width,height=tip.getBoundingClientRect().height;
    const x=Math.min(Math.max(12,r.left),Math.max(12,window.innerWidth-width-12));
    const below=r.bottom+9;
    const y=below+height>window.innerHeight-10&&r.top-height-9>=10?r.top-height-9:Math.min(below,Math.max(10,window.innerHeight-height-10));
    tip.style.left=`${x}px`;tip.style.top=`${y}px`;
  }
  function show(button,stick=false){
    const message=content(button);
    if(!message)return;
    active=button;pinned=stick;
    tip.textContent=message;tip.hidden=false;
    button.setAttribute('aria-expanded',stick?'true':'false');
    position();
  }
  function hide(force=false){
    if(pinned&&!force)return;
    if(active)active.setAttribute('aria-expanded','false');
    tip.hidden=true;active=null;pinned=false;
  }
  document.addEventListener('pointerover',e=>{
    if(pinned||e.pointerType==='touch')return;
    const button=trigger(e);if(button&&button!==active)show(button);
  });
  document.addEventListener('pointerout',e=>{
    if(pinned||!active)return;
    if(active.contains(e.relatedTarget))return;
    if(active===trigger(e))hide();
  });
  document.addEventListener('focusin',e=>{const button=trigger(e);if(button&&!pinned)show(button)});
  document.addEventListener('focusout',e=>{if(!pinned&&active===trigger(e))hide()});
  document.addEventListener('click',e=>{
    const button=trigger(e);
    if(button){if(active===button&&pinned)hide(true);else{hide(true);show(button,true)}}
    else if(!tip.contains(e.target))hide(true);
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hide(true)});
  window.addEventListener('resize',()=>{if(active)position()});
  window.addEventListener('scroll',()=>{if(active)position()},true);
  return {close:()=>hide(true)};
}
