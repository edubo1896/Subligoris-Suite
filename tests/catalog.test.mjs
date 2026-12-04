import test from 'node:test';
import assert from 'node:assert/strict';
import {titleCase} from '../src/domain/text.js';
import {normalizeData,assertPrice,assertTypeCanDeactivate,productSeasonId} from '../src/domain/catalog.js';
import {saveProduct,upsertMaster,deactivate,reactivate,setSeasonForProducts} from '../src/application/catalog-service.js';
import {calculateQuote} from '../src/domain/quote.js';

const mk=()=>normalizeData({products:[{id:'p1',name:'Producto existente',typeId:'type_1',cat:'Llaveros',price:80,gain:40,active:true,seasonIds:[]} ]});

test('capitalización española, conectores y siglas',()=>{
 assert.equal(titleCase('  llavero DE LA luna PARA iphone 3d CON USB-C  '),'Llavero de la Luna para iPhone 3D con USB-C');
 assert.equal(titleCase('auto y LOGO F1 para PS5'),'Auto y Logo F1 para PS5');
});
test('el precio vacío, cero, negativo y no numérico se rechaza',()=>{
 for(const value of ['',0,'0',null,-3,NaN,'ABC'])assert.throws(()=>assertPrice(value));
 assert.equal(assertPrice('0.01'),.01);
});
test('el alta y la edición requieren precio >0 y permiten temporada opcional única',()=>{
 const d=mk();
 const name='sOPORTE CON LA BASE PARA iPhone';
 for (const value of ['',0]) assert.throws(()=>saveProduct(d,{name,typeId:'type_1',price:value,seasonId:''}));
 const p=saveProduct(d,{name,typeId:'type_1',price:150,seasonId:''});
 assert.equal(p.name,'Soporte con la Base para iPhone');
 assert.equal(p.seasonId,'');assert.deepEqual(p.seasonIds,[]);assert.equal(p.gain,75);
 assert.throws(()=>saveProduct(d,{id:p.id,name,typeId:'type_1',price:0,seasonId:''}));
 const edited=saveProduct(d,{id:p.id,name,typeId:'type_1',price:200,seasonId:'season_1'});
 assert.equal(edited.seasonId,'season_1');assert.deepEqual(edited.seasonIds,['season_1']);
});
test('tipo asociado no puede darse de baja aun si el producto está inactivo',()=>{
 const d=mk();const type=d.types[0];
 assert.throws(()=>deactivate(d,'type',type.id,'Descontinuado'),/producto\(s\) asociado/);
 deactivate(d,'product','p1','Se descontinuó el producto');
 assert.throws(()=>assertTypeCanDeactivate(d,type.id));
 const orphan=upsertMaster(d,'type',{name:'sin productos asociados'});
 deactivate(d,'type',orphan.id,'Ya no se utiliza');
 assert.equal(orphan.active,false);
 assert.equal(orphan.deletionReason,'Ya no se utiliza');
 assert.equal(orphan.history.at(-1).action,'deactivate');
});
test('baja lógica de producto mantiene el registro, fecha, motivo e historial',()=>{
 const d=mk();deactivate(d,'product','p1','Error de captura','2026-12-04T20:00:00Z');
 assert.equal(d.products.length,1);assert.equal(d.products[0].active,false);
 assert.equal(d.products[0].deletedAt,'2026-12-04T20:00:00Z');
 assert.equal(d.products[0].deletionReason,'Error de captura');
 assert.equal(d.products[0].history.at(-1).action,'deactivate');
});
test('importación de v0.2 asigna la primera temporada y conserva referencia histórica a las otras',()=>{
 const d=normalizeData({schemaVersion:2, products:[{id:'old1',name:'Navidad',cat:'Decoración',price:100,seasonIds:['season_1','season_2'],history:[]} ]});
 assert.equal(d.schemaVersion,3);assert.equal(productSeasonId(d.products[0]),'season_1');
 assert.deepEqual(d.products[0].seasonIds,['season_1']);
 assert.deepEqual(d.products[0].legacySeasonIds,['season_1','season_2']);
});
test('asignación masiva sustituye temporada (no agrega varias)',()=>{
 const d=mk();d.products[0].seasonId='season_1';d.products[0].seasonIds=['season_1'];
 assert.equal(setSeasonForProducts(d,['p1'],'season_2'),1);
 assert.equal(d.products[0].seasonId,'season_2');
 assert.deepEqual(d.products[0].seasonIds,['season_2']);
});
test('el cotizador conserva el cálculo de costo y margen',()=>{
 const q=calculateQuote({grams:100,factor:1,plates:1,pieces:1,hours:5,advanced:false},{filament:300,electricity:.5,wear:2,prep:5,laborrate:0,activehours:0,reserve:10,margin:50});
 assert.ok(Math.abs(q.cost-52.25)<1e-9);assert.ok(Math.abs(q.sale-104.5)<1e-9);
});

test('reactivar un registro conserva la baja original en el historial',()=>{
 const d=mk();
 deactivate(d,'product','p1','Fuera de temporada');
 reactivate(d,'product','p1');
 assert.equal(d.products[0].active,true);
 assert.deepEqual(d.products[0].history.map(e=>e.action),['deactivate','reactivate']);
 assert.equal(d.products[0].deletionReason,'Fuera de temporada');
});
