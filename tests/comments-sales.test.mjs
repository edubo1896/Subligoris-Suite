import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSaleComments,toRemoteSales} from '../src/domain/sales-relational.js';
import {createLiveSalesService} from '../src/application/live-sales-service.js';

const product={id:'prod_db_7',remoteId:7,name:'Llavero Rex',price:80,active:true,supplyAmount:20,laborAmount:10};
const snapshot={clients:[{ID:10,Nombre:'Cliente',NumeroCelular:null}],sales:[{ID:9,Folio:'V-3',ClienteID:10,EstatusPagoID:3,Total:160,FechaRegistro:'2026-12-30T10:00:00',Comentarios:'Antes de editar'}],parts:[{ID:50,VentaID:9,ProductoID:7,Cantidad:2,EstatusVentaID:1}],paymentStatuses:[1,2,3,4].map(ID=>({ID})),orderStatuses:[1,2,3,4,5].map(ID=>({ID}))};
const fake=()=>{const calls=[];return {calls,repo:{readAll:async()=>structuredClone(snapshot),create:async(data)=>{calls.push({op:'create',data});return {ID:22,Folio:'V-4'}},update:async(data)=>{calls.push({op:'update',data});return {ID:9,Folio:'V-3'}}}}};

test('mapea comentarios existentes desde negocio.Venta',()=>{
  const [sale]=toRemoteSales(snapshot,[product]);assert.equal(sale.notes,'Antes de editar');
});
test('validación de Comentarios conserva Unicode y no acepta más de 1500',()=>{
  assert.equal(validateSaleComments('  Entregar el sábado ✅  '),'Entregar el sábado ✅');
  assert.equal(validateSaleComments(null),'');
  assert.throws(()=>validateSaleComments('x'.repeat(1501)),/1500/);
});
test('crear venta envía Comentarios a la RPC de negocio',async()=>{
  const {repo,calls}=fake(),svc=createLiveSalesService(repo,()=>[product]);await svc.load();
  await svc.create({client:'Cliente',contactPhone:'',date:'2026-12-30',orderStatus:'registrado',courtesy:false,paymentReceived:0,notes:'  Entregar con caja  ',lines:[{productId:'prod_db_7',name:'Llavero Rex',quantity:2,unitPrice:80,extraCharge:0,discount:0,materialCost:0,laborCost:0,otherCost:0}]});
  assert.equal(calls[0].data.Comentarios,'Entregar con caja');
});
test('editar venta conserva ProductoID y permite cantidad, comentarios y partidas nuevas',async()=>{
  const {repo,calls}=fake(),svc=createLiveSalesService(repo,()=>[product]);await svc.load();
  await svc.updateDetails('venta_pg_9',{client:'Cliente',phone:'',paymentStatus:'pending',total:240,comments:'  Cambio de entrega  ',lines:[{partId:'partida_pg_50',productId:'prod_db_7',quantity:3,stageId:1},{partId:null,productId:'prod_db_7',quantity:1,stageId:1}]});
  assert.equal(calls[0].data.Comentarios,'Cambio de entrega');
  assert.equal(calls[0].data.Partidas[0].PartidaID,50);
  assert.equal(calls[0].data.Partidas[1].PartidaID,null);
  assert.equal(calls[0].data.Partidas[1].Cantidad,1);
});
test('rechaza sustitución del producto de una partida existente',async()=>{
  const {repo,calls}=fake(),svc=createLiveSalesService(repo,()=>[product]);await svc.load();
  await assert.rejects(()=>svc.updateDetails('venta_pg_9',{client:'Cliente',phone:'',paymentStatus:'pending',total:160,comments:'',lines:[{partId:'partida_pg_50',productId:'prod_db_8',quantity:2,stageId:1}]}),/No se puede cambiar el producto/);
  assert.equal(calls.length,0);
});
