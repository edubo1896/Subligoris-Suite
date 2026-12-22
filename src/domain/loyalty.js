import {normalizeName} from './text.js';

// Reglas puras del programa. El dinero se guarda en centavos para evitar errores binarios.
export const LOYALTY_STAMPS_PER_CARD=8;
export const LOYALTY_CENTS_PER_STAMP=10000;
export const loyaltyClientKey=name=>normalizeName(String(name??'').replace(/\s+/g,' '));
export function loyaltyMoneyToCents(input,{allowZero=false}={}){
  const raw=String(input??'').trim();
  const number=Number(raw);
  if(!raw||!Number.isFinite(number)||number<0||(!allowZero&&number===0)||number>100000000||Math.abs(number*100-Math.round(number*100))>0.000001)
    throw new Error('Captura un importe mayor a $0.00 con máximo dos decimales.');
  return Math.round(number*100);
}
export function loyaltyValidateClient(name){
  const cleaned=String(name??'').trim().replace(/\s+/g,' ');
  if(cleaned.length<2||cleaned.length>150)throw new Error('Escribe un cliente de 2 a 150 caracteres.');
  return cleaned;
}
export function loyaltyPurchasePreview(profile,amountCents){
  if(!Number.isSafeInteger(amountCents)||amountCents<0)throw new Error('Importe de compra no válido.');
  const previousStamps=Number(profile?.stamps??0),previousBalance=Number(profile?.balanceCents??0);
  if(!Number.isInteger(previousStamps)||previousStamps<0||previousStamps>LOYALTY_STAMPS_PER_CARD||!Number.isSafeInteger(previousBalance)||previousBalance<0)
    throw new Error('El saldo del cliente no es válido.');
  const total=previousBalance+amountCents;
  if(!Number.isSafeInteger(total))throw new Error('Importe acumulado demasiado grande.');
  const awarded=Math.min(LOYALTY_STAMPS_PER_CARD-previousStamps,Math.floor(total/LOYALTY_CENTS_PER_STAMP));
  return {previousStamps,previousBalance,amountCents,total,awarded,
    stamps:previousStamps+awarded,balanceCents:total-awarded*LOYALTY_CENTS_PER_STAMP};
}
export function loyaltyNextStampCents(profile){
  if(!profile||profile.stamps>=LOYALTY_STAMPS_PER_CARD)return null;
  return Math.max(0,LOYALTY_CENTS_PER_STAMP-(profile.balanceCents??0));
}
export function normalizeLoyalty(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('El respaldo de lealtad no es válido.');
  const {customers,rewards,movements}=raw;
  if(!Array.isArray(customers)||!Array.isArray(rewards)||!Array.isArray(movements))throw new Error('El respaldo de lealtad debe contener clientes, regalos y movimientos.');
  const ids=new Set(),keys=new Set();
  const validCustomers=customers.map(customer=>{
    if(!customer||typeof customer.id!=='string'||!customer.id||typeof customer.name!=='string')throw new Error('Cliente de lealtad no válido.');
    const name=loyaltyValidateClient(customer.name),key=loyaltyClientKey(name);
    if(ids.has(customer.id)||keys.has(key)||!Number.isSafeInteger(customer.stamps)||customer.stamps<0||customer.stamps>8||!Number.isSafeInteger(customer.balanceCents)||customer.balanceCents<0)throw new Error('El respaldo incluye clientes repetidos o saldos incorrectos.');
    ids.add(customer.id);keys.add(key);
    return {id:customer.id,name,stamps:customer.stamps,balanceCents:customer.balanceCents};
  });
  const rewardIds=new Set();
  const validRewards=rewards.map(reward=>{
    if(!reward||typeof reward.id!=='string'||!reward.id||typeof reward.name!=='string'||reward.name.trim().length<2||reward.name.length>120||rewardIds.has(reward.id))throw new Error('El respaldo contiene regalos no válidos.');
    rewardIds.add(reward.id);
    return {id:reward.id,name:reward.name.trim(),category:String(reward.category??'').slice(0,80),notes:String(reward.notes??'').slice(0,400),active:reward.active!==false};
  });
  const movementIds=new Set();
  const validMovements=movements.map(item=>{
    if(!item||!['purchase','redeem'].includes(item.type)||typeof item.id!=='string'||movementIds.has(item.id)||!ids.has(item.clientId)||typeof item.at!=='string'||!Number.isFinite(Date.parse(item.at)))
      throw new Error('El respaldo contiene movimientos de lealtad incorrectos.');
    if(!Number.isSafeInteger(item.balanceCents)||item.balanceCents<0||!Number.isInteger(item.stampsAfter)||item.stampsAfter<0||item.stampsAfter>8)
      throw new Error('El respaldo contiene saldos de movimientos incorrectos.');
    if(item.type==='purchase'&&(!Number.isSafeInteger(item.amountCents)||item.amountCents<=0||!Number.isInteger(item.awarded)||item.awarded<0||item.awarded>8))throw new Error('Hay una compra de lealtad incorrecta.');
    movementIds.add(item.id);return {...item};
  });
  return {schemaVersion:1,customers:validCustomers,rewards:validRewards,movements:validMovements};
}
export function emptyLoyalty(){return {schemaVersion:1,customers:[],rewards:[],movements:[]}}
