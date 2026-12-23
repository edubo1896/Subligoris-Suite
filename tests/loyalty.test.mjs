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

import {accrueLoyaltyForSale} from '../src/application/loyalty-sales-service.js';
import {createSale} from '../src/application/sales-service.js';
import {saleTotal} from '../src/domain/sales.js';

const createEligibleSale=(state,amount,{client='Cliente Lealtad',courtesy=false,phone='55 1234 5678',status='entregado'}={})=>createSale(state,{
  client,contactPhone:phone,date:'2026-12-22',orderStatus:status,paymentReceived:0,courtesy,
  notes:'',lines:[{name:'Llavero 3D',quantity:1,unitPrice:amount,extraCharge:0,discount:0,materialCost:0,laborCost:0,otherCost:0}]
},timestamp);

test('ventas nuevas acreditan de manera automática $80 y luego $220; no duplican al reintentar',()=>{
  const sales={records:[]},loyalty=emptyLoyalty();
  const a=createEligibleSale(sales,80),b=createEligibleSale(sales,220);
  assert.equal(a.orderStatus,'registrado');assert.equal(b.orderStatus,'registrado');
  assert.equal(a.contactPhone,'55 1234 5678');
  const first=accrueLoyaltyForSale(loyalty,a,timestamp);
  assert.equal(first.movement.awarded,0);
  assert.equal(first.customer.balanceCents,8000);
  assert.equal(accrueLoyaltyForSale(loyalty,a,timestamp),null);
  const second=accrueLoyaltyForSale(loyalty,b,timestamp);
  assert.equal(second.movement.awarded,3);
  assert.equal(second.customer.balanceCents,0);
  assert.equal(loyalty.movements.length,2);
  assert.equal(loyalty.movements[0].saleId,a.id);
  assert.equal(normalizeLoyalty(JSON.parse(JSON.stringify(loyalty))).movements[0].saleId,a.id);
});

test('cortesía, venta anterior e histórico importado NO se acreditan retroactivamente',()=>{
  const sales={records:[]},loyalty=emptyLoyalty();
  const courtesy=createEligibleSale(sales,500,{courtesy:true});
  assert.equal(accrueLoyaltyForSale(loyalty,courtesy,timestamp),null);
  const preExisting={...createEligibleSale(sales,350),loyaltyAutoAccrue:undefined};
  assert.equal(accrueLoyaltyForSale(loyalty,preExisting,timestamp),null);
  const historical={...createEligibleSale(sales,1000),source:'google_sheet_pedidos',recordedTotal:1000};
  assert.equal(accrueLoyaltyForSale(loyalty,historical,timestamp),null);
  assert.equal(loyalty.movements.length,0);
});

test('venta con anticipo cero suma total vendido y descuentos reducen sellos',()=>{
  const sales={records:[]},loyalty=emptyLoyalty();
  const sale=createEligibleSale(sales,350);
  sale.lines[0].discount=50;
  assert.equal(saleTotal(sale),300);
  const result=accrueLoyaltyForSale(loyalty,sale,timestamp);
  assert.equal(result.movement.amountCents,30000);
  assert.equal(result.customer.stamps,3);
  assert.equal(result.customer.balanceCents,0);
});

test('teléfono opcional: se valida sin cambiar el histórico ni permitir letras',()=>{
  const sales={records:[]};
  assert.throws(()=>createEligibleSale(sales,120,{phone:'llamar a Ana'}),/teléfono/i);
  const sale=createEligibleSale(sales,120,{phone:'+52 55 1234 5678'});
  assert.equal(sale.contactPhone,'+52 55 1234 5678');
  assert.equal(sale.orderStatus,'registrado');
});
