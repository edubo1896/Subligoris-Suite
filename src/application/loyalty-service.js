import {uid} from '../domain/text.js';
import {loyaltyClientKey,loyaltyValidateClient,loyaltyMoneyToCents,loyaltyPurchasePreview,LOYALTY_STAMPS_PER_CARD} from '../domain/loyalty.js';

export function findLoyaltyCustomer(state,name){
  const key=loyaltyClientKey(name);
  return key?state.customers.find(x=>loyaltyClientKey(x.name)===key)||null:null;
}
export function registerLoyaltyPurchase(state,values,at=new Date().toISOString()){
  const name=loyaltyValidateClient(values?.clientName);
  const amountCents=loyaltyMoneyToCents(values?.amount);
  const reference=String(values?.reference??'').trim(),notes=String(values?.notes??'').trim();
  const saleId=values?.saleId==null?null:String(values.saleId).trim();
  if(saleId&&saleId.length>120)throw new Error('El identificador de venta no es válido.');
  if(reference.length>100)throw new Error('La referencia debe tener máximo 100 caracteres.');
  if(notes.length>400)throw new Error('Las observaciones deben tener máximo 400 caracteres.');
  let customer=findLoyaltyCustomer(state,name);
  if(reference&&customer&&state.movements.some(x=>x.type==='purchase'&&x.clientId===customer.id&&loyaltyClientKey(x.reference)===loyaltyClientKey(reference)))
    throw new Error('Este cliente ya tiene una compra registrada con esa referencia.');
  const fresh=!customer;
  if(fresh)customer={id:uid('leal_cliente_'),name,stamps:0,balanceCents:0};
  const change=loyaltyPurchasePreview(customer,amountCents);
  const movement={id:uid('leal_mov_'),type:'purchase',clientId:customer.id,clientName:customer.name,at,
    amountCents,saleId,previousStamps:change.previousStamps,previousBalanceCents:change.previousBalance,
    awarded:change.awarded,stampsAfter:change.stamps,balanceCents:change.balanceCents,reference,notes};
  if(fresh)state.customers.push(customer);
  customer.stamps=change.stamps;customer.balanceCents=change.balanceCents;
  state.movements.push(movement);
  return {customer,movement,preview:change};
}
export function saveLoyaltyReward(state,values,id=null){
  const name=String(values?.name??'').trim(),category=String(values?.category??'').trim(),notes=String(values?.notes??'').trim();
  if(name.length<2||name.length>120)throw new Error('El regalo necesita un nombre de 2 a 120 caracteres.');
  if(category.length>80||notes.length>400)throw new Error('La categoría u observaciones superan el máximo permitido.');
  const existing=state.rewards.find(r=>r.id===id);
  if(id&&!existing)throw new Error('No se encontró el regalo para editar.');
  if(state.rewards.some(r=>r.id!==id&&loyaltyClientKey(r.name)===loyaltyClientKey(name)))throw new Error('Ya existe un regalo con ese nombre.');
  if(existing){Object.assign(existing,{name,category,notes});return existing;}
  const reward={id:uid('leal_regalo_'),name,category,notes,active:true};
  state.rewards.push(reward);return reward;
}
export function setLoyaltyRewardActive(state,id,active){
  const reward=state.rewards.find(x=>x.id===id);
  if(!reward)throw new Error('No se encontró el regalo.');
  reward.active=active===true;return reward;
}
export function redeemLoyaltyReward(state,{clientId,rewardId},at=new Date().toISOString()){
  const customer=state.customers.find(x=>x.id===clientId);
  const reward=state.rewards.find(x=>x.id===rewardId&&x.active);
  if(!customer)throw new Error('Selecciona un cliente registrado en el programa.');
  if(customer.stamps!==LOYALTY_STAMPS_PER_CARD)throw new Error('Se necesitan los ocho sellos para canjear un regalo.');
  if(!reward)throw new Error('Selecciona un regalo activo.');
  const movement={id:uid('leal_mov_'),type:'redeem',clientId:customer.id,clientName:customer.name,at,
    rewardId:reward.id,rewardName:reward.name,stampsBefore:customer.stamps,stampsAfter:0,balanceCents:customer.balanceCents};
  customer.stamps=0;
  state.movements.push(movement);
  return {customer,movement};
}
