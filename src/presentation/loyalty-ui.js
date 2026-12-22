import {normalizeName} from '../domain/text.js';
import {LOYALTY_STAMPS_PER_CARD,LOYALTY_CENTS_PER_STAMP,loyaltyMoneyToCents,loyaltyPurchasePreview,loyaltyNextStampCents,normalizeLoyalty} from '../domain/loyalty.js';
import {findLoyaltyCustomer,registerLoyaltyPurchase,saveLoyaltyReward,setLoyaltyRewardActive,redeemLoyaltyReward} from '../application/loyalty-service.js';
import {loadLoyalty,persistLoyalty} from '../infrastructure/loyalty-storage.js';

const l$=id=>document.getElementById(id);
const lEsc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const lMoney=cents=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(cents/100);
const lDate=at=>{const d=new Date(at);return Number.isNaN(+d)?'':d.toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'})};
let loyaltyState=loadLoyalty(),loyaltyCtx=null,editingRewardId=null;
export function getLoyaltyBackup(){return JSON.parse(JSON.stringify(loyaltyState))}
export function restoreLoyaltyBackup(raw){
  const next=normalizeLoyalty(raw);
  persistLoyalty(next);loyaltyState=next;
  if(loyaltyCtx)refreshLoyaltyUI();
}
function lToast(message){loyaltyCtx.toast(message)}
function persistAction(action){
  const snapshot=getLoyaltyBackup();
  try{const result=action();persistLoyalty(loyaltyState);return result;}
  catch(err){loyaltyState=snapshot;throw err;}
}
function selectedCustomer(){return findLoyaltyCustomer(loyaltyState,l$('loyalty-client').value)}
function allKnownClients(){
  const map=new Map();
  for(const sale of loyaltyCtx.getSales()){
    const name=String(sale.client??'').trim(),key=normalizeName(name);
    if(key&&!map.has(key))map.set(key,name);
  }
  for(const profile of loyaltyState.customers)map.set(normalizeName(profile.name),profile.name);
  return [...map.values()].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'}));
}
function renderClientOptions(){
  l$('loyalty-known-clients').innerHTML=allKnownClients().map(name=>`<option value="${lEsc(name)}"></option>`).join('');
}
function renderStampPanel(){
  const name=l$('loyalty-client').value.trim(),profile=selectedCustomer(),stamps=profile?.stamps??0,balance=profile?.balanceCents??0;
  l$('loyalty-current-client').textContent=profile?.name||(name?`Nuevo cliente: ${name}`:'Selecciona un cliente');
  l$('loyalty-count').textContent=`${stamps} / ${LOYALTY_STAMPS_PER_CARD}`;
  l$('loyalty-balance').textContent=lMoney(balance);
  l$('loyalty-needed').textContent=stamps===8?'Recompensa disponible':lMoney(loyaltyNextStampCents(profile)??LOYALTY_CENTS_PER_STAMP);
  l$('loyalty-next-label').textContent=stamps===8?'Estado de la tarjeta':'Para el próximo sello';
  l$('loyalty-stamp-grid').innerHTML=Array.from({length:LOYALTY_STAMPS_PER_CARD},(_,i)=>`<span class="loyalty-stamp ${i<stamps?'filled':''}" aria-label="Sello ${i+1}: ${i<stamps?'ganado':'pendiente'}">${i<stamps?'✓':i+1}</span>`).join('');
  l$('loyalty-progress').setAttribute('aria-valuenow',String(stamps));
  l$('loyalty-progress-fill').style.width=`${stamps/8*100}%`;
  l$('loyalty-reward-available').hidden=stamps!==8;
  l$('loyalty-overflow-note').hidden=balance<LOYALTY_CENTS_PER_STAMP;
  l$('loyalty-overflow-note').textContent=balance>=LOYALTY_CENTS_PER_STAMP?(stamps===8?`Se reservaron ${lMoney(balance)} para compras posteriores porque esta tarjeta ya tiene ocho sellos.`:`Tienes ${lMoney(balance)} reservados del ciclo anterior; se convertirán en sellos al registrar una nueva compra.`):'';
}
function renderPurchasePreview(){
  const profile=selectedCustomer(),raw=l$('loyalty-purchase-amount').value;
  const label=l$('loyalty-purchase-preview');
  if(!raw){label.textContent='Ingresa un importe para calcular los sellos de esta compra.';return;}
  try{
    const preview=loyaltyPurchasePreview(profile,loyaltyMoneyToCents(raw));
    label.innerHTML=`<strong>+${preview.awarded} sello${preview.awarded===1?'':'s'}</strong> · Avance: <strong>${preview.stamps}/8</strong> · Saldo pendiente: <strong>${lMoney(preview.balanceCents)}</strong>`;
  }catch(err){label.textContent=err.message;}
}
function renderRewards(){
  const list=l$('loyalty-rewards-list');
  const rewards=[...loyaltyState.rewards].sort((a,b)=>Number(b.active)-Number(a.active)||a.name.localeCompare(b.name,'es'));
  list.innerHTML=rewards.length?rewards.map(item=>`<div class="loyalty-reward-item ${item.active?'':'loyalty-off'}">
    <div class="loyalty-reward-icon" aria-hidden="true">${item.active?'✦':'○'}</div>
    <div class="loyalty-reward-text"><strong>${lEsc(item.name)}</strong><small>${lEsc(item.category||'Sin categoría')} · ${item.active?'Disponible':'Inactivo'}</small>${item.notes?`<p>${lEsc(item.notes)}</p>`:''}</div>
    <div class="loyalty-reward-actions"><button type="button" class="btn small" data-loyalty-reward-edit="${lEsc(item.id)}">Editar</button><button type="button" class="btn small ${item.active?'':'primary'}" data-loyalty-reward-toggle="${lEsc(item.id)}">${item.active?'Desactivar':'Activar'}</button></div>
  </div>`).join(''):'<p class="hint">Todavía no hay regalos disponibles. Agrega el primero en el formulario.</p>';
  const previous=l$('loyalty-gift-choice').value;
  const active=rewards.filter(x=>x.active);
  l$('loyalty-gift-choice').innerHTML='<option value="">Selecciona un regalo</option>'+active.map(x=>`<option value="${lEsc(x.id)}">${lEsc(x.name)}</option>`).join('');
  if(active.some(x=>x.id===previous))l$('loyalty-gift-choice').value=previous;
  renderRedemption();
}
function renderRedemption(){
  const profile=selectedCustomer(),ready=profile?.stamps===LOYALTY_STAMPS_PER_CARD;
  l$('loyalty-redeem-button').disabled=!(ready&&l$('loyalty-gift-choice').value);
  l$('loyalty-redeem-message').textContent=!profile?'Consulta un cliente para ver si puede canjear.':ready?'¡Tarjeta completa! Selecciona el regalo y registra el canje.':`Faltan ${LOYALTY_STAMPS_PER_CARD-profile.stamps} sellos para obtener un regalo.`;
}
function renderHistory(){
  const customer=selectedCustomer(),rows=customer?loyaltyState.movements.filter(x=>x.clientId===customer.id):[];
  const sorted=[...rows].reverse();
  l$('loyalty-history-count').textContent=customer?`${rows.length} movimiento${rows.length===1?'':'s'}`:'Selecciona un cliente para consultar su historial.';
  l$('loyalty-history-rows').innerHTML=sorted.map(m=>`<tr><td>${lEsc(lDate(m.at))}</td><td><span class="sale-status ${m.type==='redeem'?'courtesy':'paid'}">${m.type==='redeem'?'Canje':'Compra'}</span></td><td>${m.type==='purchase'?lMoney(m.amountCents):`Regalo: ${lEsc(m.rewardName||'')}`}${m.reference?`<div class="hint">Ref.: ${lEsc(m.reference)}</div>`:''}${m.notes?`<div class="hint">${lEsc(m.notes)}</div>`:''}</td><td class="num">${m.type==='purchase'?`+${m.awarded}`:'−8'}</td><td class="num">${m.stampsAfter}/8</td><td class="num">${lMoney(m.balanceCents)}</td></tr>`).join('')||'<tr><td colspan="6" class="muted" style="text-align:center;padding:24px">No hay movimientos de este cliente.</td></tr>';
}
export function refreshLoyaltyUI(){if(!loyaltyCtx)return;renderClientOptions();renderStampPanel();renderPurchasePreview();renderRewards();renderHistory()}
function clearRewardForm(){editingRewardId=null;l$('loyalty-reward-form').reset();l$('loyalty-reward-heading').textContent='Agregar regalo';l$('loyalty-reward-save').textContent='Guardar regalo';l$('loyalty-reward-cancel').hidden=true}
export function initLoyaltyUI({getSales,toast}){
  loyaltyCtx={getSales,toast};
  document.addEventListener('subligoris:tab',e=>{if(e.detail==='lealtad')refreshLoyaltyUI()});
  l$('loyalty-client').addEventListener('input',()=>{renderStampPanel();renderPurchasePreview();renderRedemption();renderHistory()});
  l$('loyalty-client').addEventListener('change',()=>{renderStampPanel();renderPurchasePreview();renderRedemption();renderHistory()});
  l$('loyalty-purchase-amount').addEventListener('input',renderPurchasePreview);
  l$('loyalty-purchase-form').addEventListener('submit',e=>{
    e.preventDefault();
    try{
      const result=persistAction(()=>registerLoyaltyPurchase(loyaltyState,{
        clientName:l$('loyalty-client').value,amount:l$('loyalty-purchase-amount').value,
        reference:l$('loyalty-purchase-reference').value,notes:l$('loyalty-purchase-notes').value
      }));
      l$('loyalty-purchase-form').reset();l$('loyalty-client').value=result.customer.name;
      refreshLoyaltyUI();lToast(`Compra registrada: +${result.movement.awarded} sello(s).`);
    }catch(err){lToast(err.message)}
  });
  l$('loyalty-reward-form').addEventListener('submit',e=>{
    e.preventDefault();
    try{
      const result=persistAction(()=>saveLoyaltyReward(loyaltyState,{
        name:l$('loyalty-reward-name').value,category:l$('loyalty-reward-category').value,notes:l$('loyalty-reward-notes').value
      },editingRewardId));
      clearRewardForm();renderRewards();lToast(`Regalo «${result.name}» guardado.`);
    }catch(err){lToast(err.message)}
  });
  l$('loyalty-reward-cancel').addEventListener('click',clearRewardForm);
  l$('loyalty-rewards-list').addEventListener('click',e=>{
    const edit=e.target.closest('[data-loyalty-reward-edit]'),toggle=e.target.closest('[data-loyalty-reward-toggle]');
    if(edit){const reward=loyaltyState.rewards.find(x=>x.id===edit.dataset.loyaltyRewardEdit);if(!reward)return;
      editingRewardId=reward.id;l$('loyalty-reward-name').value=reward.name;l$('loyalty-reward-category').value=reward.category;l$('loyalty-reward-notes').value=reward.notes;
      l$('loyalty-reward-heading').textContent='Editar regalo';l$('loyalty-reward-save').textContent='Guardar cambios';l$('loyalty-reward-cancel').hidden=false;
      l$('loyalty-reward-name').focus();return;
    }
    if(toggle){const reward=loyaltyState.rewards.find(x=>x.id===toggle.dataset.loyaltyRewardToggle);if(!reward)return;
      try{persistAction(()=>setLoyaltyRewardActive(loyaltyState,reward.id,!reward.active));renderRewards();lToast('Disponibilidad del regalo actualizada.');}
      catch(err){lToast(err.message)}
    }
  });
  l$('loyalty-gift-choice').addEventListener('change',renderRedemption);
  l$('loyalty-redeem-form').addEventListener('submit',e=>{
    e.preventDefault();const customer=selectedCustomer(),reward=loyaltyState.rewards.find(x=>x.id===l$('loyalty-gift-choice').value);
    if(!customer||!reward)return;
    if(!window.confirm(`¿Entregar «${reward.name}» a ${customer.name}? Se consumirán los 8 sellos y se conservará el saldo pendiente.`))return;
    try{persistAction(()=>redeemLoyaltyReward(loyaltyState,{clientId:customer.id,rewardId:reward.id}));refreshLoyaltyUI();lToast('Regalo canjeado. La tarjeta volvió a 0 de 8 sellos.');}
    catch(err){lToast(err.message)}
  });
  refreshLoyaltyUI();
}
