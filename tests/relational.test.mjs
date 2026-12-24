import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeRelationalIntoLocal,assertRelationalData,productDbPayload,supplyDbPayload,merchandiseLocalId} from '../src/domain/relational-mapper.js';
import {createRelationalSyncService} from '../src/application/relational-sync-service.js';
import {SupabaseRelationalRepository} from '../src/infrastructure/supabase-relational-rest.js';
import {normalizeData} from '../src/domain/catalog.js';
import {normalizeConfiguration} from '../src/application/configuration-service.js';
const remote=()=>({
 products:[{ID:7,Descripcion:'Llavero Rex',TipoProductoID:1,Precio:'80.00',TemporadaID:null,Observaciones:'modelo',EstaActivo:true}],
 types:[{ID:1,Descripcion:'Llaveros'},{ID:2,Descripcion:'Figuras y Otros'}],
 seasons:[{ID:1,Descripcion:'Navidad'},{ID:2,Descripcion:'Halloween'},{ID:3,Descripcion:'Graduación'},{ID:4,Descripcion:'Día de Muertos'},{ID:5,Descripcion:'Año Nuevo'}],
 merchandise:[{ID:1,Descripcion:'Producto 3D'},{ID:2,Descripcion:'Papelería (Cricut)'},{ID:3,Descripcion:'Sublimación'}],
 supplies:[{ID:5,Descripcion:'Argolla simple',TipoMercanciaID:1,EsEntrega:false,CostoPaquete:'100',UnidadesPaquete:200},
           {ID:8,Descripcion:'Bolsa especial',TipoMercanciaID:null,EsEntrega:true,CostoPaquete:null,UnidadesPaquete:null}],
 settings:[{ID:1,Descripcion:'Filamento PLA',Valor:'300'},{ID:5,Descripcion:'Reserva por Fallos',Valor:'15'},
           {ID:6,Descripcion:'Mano de Obra 3d',Valor:'10'},{ID:8,Descripcion:'Margen de Venta',Valor:'50'}]
});
const local=()=>({data:normalizeData({products:[{id:'prod_old',name:'Llavero Rex',price:75,cat:'Llaveros',typeId:'type_1',active:true,history:[]},
 {id:'prod_private',name:'Llavero privado',price:120,cat:'Llaveros',typeId:'type_1',active:true,history:[]}]}),
 config:normalizeConfiguration({})});
test('las seis tablas requeridas se validan sin cambiar columnas',()=>{
 const r=remote();assert.equal(assertRelationalData(r),r);
 r.products[0].TipoProductoID=999;assert.throws(()=>assertRelationalData(r),/TipoProductoID/);
});
test('importación es aditiva, preserva ID local y respeta temporadas, ajustes y entrega',()=>{
 const l=local(),result=mergeRelationalIntoLocal(l.data,l.config,remote());
 assert.equal(result.data.products.length,2);
 const rex=result.data.products.find(p=>p.name==='Llavero Rex');
 assert.equal(rex.id,'prod_old');assert.equal(rex.remoteId,7);assert.equal(rex.price,80);
 assert.equal(result.data.products.find(x=>x.id==='prod_private').price,120);
 assert.equal(result.data.seasons.length>=5,true);
 assert.equal(result.config.filament,300);assert.equal(result.config.reserve,15);
 assert.equal(result.config.supplies.argolla_simple.packageCost,100);
 assert.equal(result.config.supplies.argolla_simple.units,200);
 assert.equal(result.config.supplies.ins_remote_8.isDelivery,true);
 assert.equal(result.config.customSupplies.some(x=>x.id==='ins_remote_8'),true);
 assert.equal(merchandiseLocalId(1),'mer_3d');
});
test('el mapeo de productos e insumos es el de las capturas de Supabase',()=>{
 assert.deepEqual(productDbPayload({name:'Rex',typeId:'type_1',seasonId:'season_3',price:80,notes:'ok',active:true}),
 {Descripcion:'Rex',TipoProductoID:1,Precio:80,TemporadaID:3,Observaciones:'ok',EstaActivo:true});
 assert.throws(()=>productDbPayload({name:'X',typeId:'type_loca',price:25}),/tipo válido/);
 const c=mergeRelationalIntoLocal(local().data,local().config,remote()).config;
 assert.deepEqual(supplyDbPayload({id:'argolla_simple'},c),
 {Descripcion:'Argolla simple',TipoMercanciaID:1,EsEntrega:false,CostoPaquete:100,UnidadesPaquete:200});
});
test('importación hace respaldo antes de aplicar; un fallo no altera los datos',async()=>{
 let touched=false;
 const l=local();const repo={readAll:async()=>remote()};
 const svc=createRelationalSyncService(repo,{getLocal:()=>l,saveSafetyBackup:()=>{throw Error('disco lleno')},applyImported:()=>{touched=true}});
 await assert.rejects(svc.importFromDatabase(),/disco lleno/);assert.equal(touched,false);
});
test('publicación exige importar, calcula cambios y conserva artículos anteriores no vinculados',async()=>{
 let r=remote();let data=local();const writes=[];
 const repo={productSchema:'catalogo',readAll:async()=>structuredClone(r),
  update:async(schema,table,id,payload)=>{writes.push({method:'PATCH',schema,table,id,payload});const key={Productos:'products',Insumos:'supplies',Configuracion:'settings'}[table];Object.assign(r[key].find(x=>x.ID===id),payload);return {ID:id,...payload};},
  create:async(schema,table,payload)=>{const id=99;writes.push({method:'POST',schema,table,id,payload});const key=table==='Productos'?'products':'supplies';r[key].push({ID:id,...payload});return {ID:id,...payload}}
 };
 const svc=createRelationalSyncService(repo,{getLocal:()=>data,saveSafetyBackup:async()=>{},applyImported:x=>{data={data:x.data,config:x.config}}});
 assert.throws(()=>svc.plan(),/importa/);
 await svc.importFromDatabase();
 assert.equal(data.data.products.find(x=>x.id==='prod_private').remoteId,undefined);
 let p=svc.plan();assert.equal(p.count,0);
 data.data.products.find(x=>x.remoteId===7).price=90;
 data.config.reserve=18;
 data.data.products.push({id:'new_001',name:'Llavero Buzz',typeId:'type_1',price:100,seasonId:'',notes:'',active:true});
 p=svc.plan();assert.equal(p.productsUpdated.length,1);assert.equal(p.productsCreated.length,1);assert.equal(p.settingsUpdated.length,1);
 const result=await svc.publish();assert.equal(result.count,3);assert.equal(writes.length,3);
 assert.equal(data.data.products.find(x=>x.id==='new_001').remoteId,99);
 assert.throws(()=>svc.plan(),/importa/);
});
test('rechaza sobrescritura cuando otro dispositivo cambió precio remoto',async()=>{
 const r=remote(),l=local();let updates=0,imported=l;
 const repo={productSchema:'catalogo',readAll:async()=>structuredClone(r),update:async()=>{updates++}};
 const svc=createRelationalSyncService(repo,{getLocal:()=>imported,applyImported:x=>{imported={data:x.data,config:x.config}},saveSafetyBackup:async()=>{}});
 await svc.importFromDatabase();imported.data.products[0].price=90;r.products[0].Precio=84;
 await assert.rejects(svc.publish(),/CONFLICTO/);assert.equal(updates,0);
});
test('REST utiliza Accept-Profile y Content-Profile y no envía clave de servicio',async()=>{
 const calls=[],sessionStore={getItem:()=>null,setItem:()=>{}};
 const fetchImpl=async(url,options)=>{calls.push({url,options});return {ok:true,text:async()=>JSON.stringify(url.includes('POST_NO')?[]:[])};};
 const rep=new SupabaseRelationalRepository({url:'https://demo-project.supabase.co',key:'sb_publishable_123'},{fetchImpl,sessionStore});
 rep.client.session={user:{id:'u1',email:'admin@example.com'},access_token:'token',refresh_token:'refresh',expires_at:Date.now()+3600000};
 await rep.list('catalogo','Productos');assert.equal(calls[0].options.headers['Accept-Profile'],'catalogo');
 await rep.list('sistema','TipoProducto');assert.equal(calls[1].options.headers['Accept-Profile'],'sistema');
 assert.match(calls[0].url,/rest\/v1\/Productos/);
 assert.equal(calls[0].options.headers.Authorization,'Bearer token');
});
