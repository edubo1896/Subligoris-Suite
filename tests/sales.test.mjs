import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSaleInput,computeSaleTotal,computeSaleCosts,saleProfit,saleBalance,salePaymentStatus,saleSummary,saleTotal} from '../src/domain/sales.js';
import {createSale,deactivateSale,reactivateSale,normalizeSales,mergeHistoricalSales} from '../src/application/sales-service.js';
const values=()=>({client:'Cliente prueba',date:'2026-12-09',orderStatus:'registrado',paymentReceived:100,courtesy:false,notes:'Entregar en sobre',lines:[
  {name:'Llavero 3D',quantity:2,unitPrice:100,extraCharge:0,discount:10,materialCost:40,laborCost:20,otherCost:5},
  {name:'Taza blanca',quantity:1,unitPrice:80,extraCharge:20,discount:0,materialCost:25,laborCost:10,otherCost:0}
]});
test('una venta puede registrar varios productos y conservar precios y costos originales',()=>{
 const v=validateSaleInput(values());assert.equal(v.lines.length,2);assert.equal(computeSaleTotal(v.lines),290);assert.equal(computeSaleCosts(v.lines),100);
 const state={records:[]};const record=createSale(state,v);assert.equal(saleTotal(record),290);assert.equal(saleProfit(record),190);assert.equal(salePaymentStatus(record),'partial');assert.equal(saleBalance(record),190);
 assert.equal(state.records[0].lines[0].unitPrice,100);
});
test('valida fechas, cliente, cantidades, descuentos y montos cobrados',()=>{
 for(const date of ['2026-02-30','09/12/2026',''])assert.throws(()=>validateSaleInput({...values(),date}),/fecha/i);
 assert.throws(()=>validateSaleInput({...values(),client:'a'}),/cliente/i);
 assert.throws(()=>validateSaleInput({...values(),lines:[{...values().lines[0],quantity:0}]}),/cantidad/i);
 assert.throws(()=>validateSaleInput({...values(),lines:[{...values().lines[0],discount:1000}]}),/descuento/i);
 assert.throws(()=>validateSaleInput({...values(),paymentReceived:400}),/recibido/i);
});
test('separación de cortesías, pendientes y importes pagados',()=>{
 const state={records:[]};const paid=createSale(state,{...values(),paymentReceived:290});const partial=createSale(state,values());const gift=createSale(state,{...values(),paymentReceived:0,courtesy:true});
 assert.equal(salePaymentStatus(paid),'paid');assert.equal(salePaymentStatus(partial),'partial');assert.equal(salePaymentStatus(gift),'courtesy');
 const totals=saleSummary(state.records);assert.equal(totals.count,3);assert.equal(totals.amount,580);assert.equal(totals.markedPaid,290);assert.equal(totals.identifiedDue,190);
});
test('histórico conserva total original, ganancia original y estado parcial sin inventar pagos',()=>{
 const historical={id:'legacy_pedidos_0034',client:'Cliente',source:'google_sheet_pedidos',sourceRow:34,period:'JUNIO',date:null,active:true,paymentStatus:'partial',paymentLabel:'Falta 149',paymentReceived:null,recordedTotal:349,recordedProfit:174.5,lines:[{name:'Porta Llaves',quantity:1,unitPrice:349,materialCost:87.25,laborCost:87.25}],flags:[]};
 assert.equal(saleBalance(historical),149);assert.equal(saleProfit(historical),174.5);assert.equal(salePaymentStatus(historical),'partial');
 const state=normalizeSales({records:[historical]});assert.equal(mergeHistoricalSales(state,[historical]),0);assert.equal(state.records.length,1);
});
test('baja lógica retiene registro, motivo e historial y admite reactivación',()=>{
 const state={records:[]};const r=createSale(state,values());
 assert.throws(()=>deactivateSale(state,r.id,'no'),/motivo/i);
 deactivateSale(state,r.id,'Venta duplicada al capturar');assert.equal(state.records.length,1);assert.equal(r.active,false);assert.equal(r.history.at(-1).action,'deactivate');
 reactivateSale(state,r.id);assert.equal(r.active,true);assert.equal(r.history.at(-1).action,'reactivate');
});
test('respaldo de ventas es serializable y no duplica IDs',()=>{
 const state={records:[]};createSale(state,values());const back=normalizeSales(JSON.parse(JSON.stringify(state)));assert.equal(back.records.length,1);
 const dup=normalizeSales({records:[...state.records,...state.records]});assert.equal(dup.records.length,1);
});
test('resumen monetario responde al subconjunto filtrado sin usar el estado activo',()=>{
 const state={records:[]};
 const pago=createSale(state,{...values(),client:'Cliente A',paymentReceived:290});
 const parcial=createSale(state,{...values(),client:'Cliente B',paymentReceived:100});
 const todos=saleSummary(state.records);
 assert.equal(todos.amount,580);
 assert.equal(todos.markedPaid,290);
 assert.equal(todos.identifiedDue,190);
 const soloA=saleSummary(state.records.filter(s=>s.client==='Cliente A'));
 assert.equal(soloA.count,1);
 assert.equal(soloA.amount,290);
 assert.equal(soloA.markedPaid,290);
 assert.equal(soloA.identifiedDue,0);
 const soloB=saleSummary(state.records.filter(s=>s.client==='Cliente B'));
 assert.equal(soloB.markedPaid,0);
 assert.equal(soloB.identifiedDue,190);
 // Se respetan respaldos antiguos, incluso si contienen un registro previamente desactivado.
 parcial.active=false;
 assert.equal(saleSummary(state.records).count,2);
 assert.equal(saleSummary(state.records).amount,580);
});
