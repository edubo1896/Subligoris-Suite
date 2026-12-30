import test from 'node:test';
import assert from 'node:assert/strict';
import {PAYMENT_TO_ID,STAGE_TO_ID,validateContactForBigint,remoteNumericId,classifyPayment,toRemoteSales} from '../src/domain/sales-relational.js';
import {createLiveSalesService} from '../src/application/live-sales-service.js';
import {saleTotal,saleProfit,saleBalance} from '../src/domain/sales.js';
import {SupabaseSalesRepository} from '../src/infrastructure/supabase-sales-rest.js';
const products=[{id:'prod_db_7',remoteId:7,name:'Llavero Rex',price:80,active:true,supplyAmount:20,laborAmount:20,gain:40}];
const state={clients:[{ID:10,Nombre:'Cliente de Prueba',NumeroCelular:5512345678}],sales:[{ID:3,Folio:'V-1',ClienteID:10,EstatusPagoID:2,Total:'250.00',FechaRegistro:'2026-12-29T10:00:00'}],parts:[{ID:17,VentaID:3,ProductoID:7,Cantidad:2,EstatusVentaID:1}],paymentStatuses:[1,2,3,4].map(ID=>({ID})),orderStatuses:[1,2,3,4,5].map(ID=>({ID}))};
function fake(){const calls=[];return {calls,repo:{readAll:async()=>structuredClone(state),create:async data=>{calls.push(['create',data]);return {ID:4,Folio:'V-2'}},update:async data=>{calls.push(['update',data]);return {ID:data.ID,Folio:data.FolioOriginal}},changeStatuses:async(...values)=>{calls.push(['status',...values]);return {ID:3,Folio:'V-1'}}}}}
test('mapeo del DER respeta IDs de estatus y precio histórico desconocido',()=>{
 const [sale]=toRemoteSales(state,products);
 assert.equal(sale.id,'venta_pg_3');assert.equal(sale.folio,'V-1');assert.equal(sale.client,'Cliente de Prueba');
 assert.equal(sale.paymentStatusOverride,'partial');assert.equal(sale.lines[0].quantity,2);
 assert.equal(sale.lines[0].unitPrice,null);assert.equal(saleTotal(sale),250);
 assert.equal(saleProfit(sale),null);assert.equal(saleBalance(sale),null);
});
test('un producto remoto requiere ID válido, sin usar ID local inventado',()=>{
 assert.equal(remoteNumericId('prod_db_7','prod_db_'),7);
 assert.throws(()=>remoteNumericId('producto_local','prod_db_'),/sincronizado/);
 assert.equal(validateContactForBigint('55 1234 5678'),'5512345678');
 assert.throws(()=>validateContactForBigint('+52 55 1234 5678'),/bigint/);
});
test('clasifica pagos con catálogo existente y sin inventar abonos',()=>{
 assert.equal(classifyPayment(350,0,false),3);
 assert.equal(classifyPayment(350,100,false),2);
 assert.equal(classifyPayment(350,350,false),1);
 assert.equal(classifyPayment(0,0,true),4);
 assert.throws(()=>classifyPayment(200,201,false),/superar/);
});
test('registrar venta construye payload con IDs y Total, el folio lo devuelve SQL',async()=>{
 const {repo,calls}=fake(),svc=createLiveSalesService(repo,()=>products);await svc.load();
 const reply=await svc.create({client:'Cliente de Prueba',contactPhone:'55 1234 5678',date:'2026-12-29',orderStatus:'registrado',courtesy:false,paymentReceived:80,lines:[{name:'Llavero Rex',productId:'prod_db_7',quantity:2,unitPrice:80,extraCharge:0,discount:0,materialCost:40,laborCost:40,otherCost:0}]});
 assert.deepEqual(reply,{ID:4,Folio:'V-2'});assert.equal(calls[0][1].Total,160);
 assert.equal(calls[0][1].EstatusPagoID,2);assert.equal(calls[0][1].Partidas[0].EstatusVentaID,1);
 assert.ok(!('Folio' in calls[0][1]));
});
test('editar venta no cambia folio y valida partidas remotas',async()=>{
 const {repo,calls}=fake(),svc=createLiveSalesService(repo,()=>products);await svc.load();
 await svc.updateDetails('venta_pg_3',{client:'Cliente de Prueba',phone:'5512345678',total:'250',paymentStatus:'partial',lines:[{productId:'prod_db_7',quantity:3,stageId:4}]});
 assert.equal(calls[0][1].FolioOriginal,'V-1');assert.equal(calls[0][1].Partidas[0].Cantidad,3);
 await svc.updateStatuses('venta_pg_3',{paymentStatus:'paid',orderStatus:'entregado'});
 assert.deepEqual(calls[1],['status',3,1,5]);
});
test('infraestructura envía RPC con Content-Profile del esquema negocio',async()=>{
 const requests=[];const fakeOperational={authenticated:true,client:{request:async (path,options)=>{requests.push([path,options]);return {ID:15,Folio:'V-1'}}}};
 const repo=new SupabaseSalesRepository(fakeOperational,{venta:'negocio'});
 await repo.create({Cliente:'Cliente de Prueba'});
 assert.equal(requests[0][0],'/rest/v1/rpc/registrar_venta');
 assert.equal(requests[0][1].headers['Content-Profile'],'negocio');
 assert.equal(requests[0][1].authorized,true);
});
