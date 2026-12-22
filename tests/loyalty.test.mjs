import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyLoyalty,normalizeLoyalty,loyaltyMoneyToCents,loyaltyPurchasePreview,loyaltyNextStampCents} from '../src/domain/loyalty.js';
import {registerLoyaltyPurchase,findLoyaltyCustomer,saveLoyaltyReward,setLoyaltyRewardActive,redeemLoyaltyReward} from '../src/application/loyalty-service.js';

const timestamp='2026-12-22T12:00:00.000Z';
const purchase=(state,clientName,amount,reference='')=>registerLoyaltyPurchase(state,{clientName,amount,reference},timestamp);

test('compra de $80 no genera sellos y $220 después genera 3, saldo 0',()=>{
  const state=emptyLoyalty(),first=purchase(state,'Cliente de prueba',80,'V-1');
  assert.equal(first.customer.stamps,0);assert.equal(first.customer.balanceCents,8000);
  const second=purchase(state,'cliente DE prueba',220,'V-2');
  assert.equal(second.movement.awarded,3);assert.equal(second.customer.stamps,3);
  assert.equal(second.customer.balanceCents,0);assert.equal(state.customers.length,1);
});

test('compra de $350 genera 3 sellos y conserva $50',()=>{
  const state=emptyLoyalty(),result=purchase(state,'María',350);
  assert.equal(result.movement.awarded,3);assert.equal(result.customer.balanceCents,5000);
  assert.equal(loyaltyNextStampCents(result.customer),5000);
});

test('al alcanzar 8 sellos se habilita canje, se conserva saldo, se reinician sellos',()=>{
  const state=emptyLoyalty(),customer=purchase(state,'Sofía',750).customer;
  assert.equal(customer.stamps,7);assert.equal(customer.balanceCents,5000);
  purchase(state,'Sofía',350);
  assert.equal(customer.stamps,8);assert.equal(customer.balanceCents,30000); // Exceso reservado.
  const gift=saveLoyaltyReward(state,{name:'Llavero',category:'3D',notes:'Regalo pequeño'});
  const redeemed=redeemLoyaltyReward(state,{clientId:customer.id,rewardId:gift.id},timestamp);
  assert.equal(redeemed.movement.stampsBefore,8);assert.equal(customer.stamps,0);assert.equal(customer.balanceCents,30000);
  const after=purchase(state,'Sofía',100);
  assert.equal(after.movement.awarded,4);assert.equal(after.customer.stamps,4);assert.equal(after.customer.balanceCents,0);
  assert.equal(state.movements.at(-2).rewardName,'Llavero');
});

test('no se puede canjear antes de ocho sellos ni con regalo desactivado',()=>{
  const state=emptyLoyalty(),customer=purchase(state,'Cliente',700).customer;
  const reward=saveLoyaltyReward(state,{name:'Taza blanca'});
  assert.throws(()=>redeemLoyaltyReward(state,{clientId:customer.id,rewardId:reward.id}),/ocho sellos/);
  purchase(state,'Cliente',100);setLoyaltyRewardActive(state,reward.id,false);
  assert.throws(()=>redeemLoyaltyReward(state,{clientId:customer.id,rewardId:reward.id}),/regalo activo/);
  assert.equal(customer.stamps,8);
  setLoyaltyRewardActive(state,reward.id,true);
  redeemLoyaltyReward(state,{clientId:customer.id,rewardId:reward.id});assert.equal(customer.stamps,0);
});

test('no se duplican referencias por cliente, y se admite la misma referencia para otro cliente',()=>{
  const state=emptyLoyalty();purchase(state,'Jorge',100,'Pedido 001');
  assert.throws(()=>purchase(state,'Jorge',100,'PEDIDO 001'),/ya tiene una compra/);
  purchase(state,'Juan',100,'Pedido 001');assert.equal(state.customers.length,2);
  assert.equal(findLoyaltyCustomer(state,'Jorge').stamps,1);
});

test('importe de compra debe ser válido, positivo y con máximo dos decimales',()=>{
  for(const x of [0,'',-1,'abc',3.141,100000001])assert.throws(()=>loyaltyMoneyToCents(x));
  assert.equal(loyaltyMoneyToCents(150.99),15099);
  assert.deepEqual(loyaltyPurchasePreview(null,30000),{previousStamps:0,previousBalance:0,amountCents:30000,total:30000,awarded:3,stamps:3,balanceCents:0});
});

test('regalos pueden editarse, desactivarse, reactivarse; no se repiten nombres',()=>{
  const state=emptyLoyalty();const reward=saveLoyaltyReward(state,{name:'Figura 3D'});
  assert.throws(()=>saveLoyaltyReward(state,{name:'figura 3d'}),/Ya existe/);
  saveLoyaltyReward(state,{name:'Figura 3D miniatura',category:'Impresión 3D'},reward.id);
  assert.equal(state.rewards.length,1);assert.equal(reward.category,'Impresión 3D');
  setLoyaltyRewardActive(state,reward.id,false);assert.equal(reward.active,false);
  setLoyaltyRewardActive(state,reward.id,true);assert.equal(reward.active,true);
});

test('respaldo conserva saldos, sellos, historial y regalo entregado; rechaza datos corruptos',()=>{
  const state=emptyLoyalty();const customer=purchase(state,'Anna',800).customer;
  const gift=saveLoyaltyReward(state,{name:'Imán decorativo'});redeemLoyaltyReward(state,{clientId:customer.id,rewardId:gift.id});
  const backup=JSON.parse(JSON.stringify(state)),restored=normalizeLoyalty(backup);
  assert.deepEqual(restored,backup);assert.equal(restored.movements.length,2);
  assert.throws(()=>normalizeLoyalty({...backup,customers:[{...customer,stamps:9}]}));
  assert.throws(()=>normalizeLoyalty({...backup,movements:[{...backup.movements[0],clientId:'noexiste'}]}));
});
