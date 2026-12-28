import test from 'node:test';
import assert from 'node:assert/strict';
import {createLiveCatalogService} from '../src/application/live-catalog-service.js';

function fake(){
 const tables={
  products:[{ID:7,Descripcion:'Llavero Rex',TipoProductoID:1,Precio:'80.00',TemporadaID:null,Observaciones:null,EstaActivo:true}],
  types:[{ID:1,Descripcion:'Llaveros'}],
  seasons:[{ID:1,Descripcion:'Navidad'}],
  merchandise:[{ID:1,Descripcion:'Producto 3D'}],
  supplies:[{ID:2,Descripcion:'Bolsa simple',TipoMercanciaID:1,EsEntrega:false,CostoPaquete:100,UnidadesPaquete:200}],
  settings:[{ID:1,Descripcion:'Filamento PLA',Valor:300},{ID:8,Descripcion:'Margen de Venta',Valor:50}]
 };
 const calls=[];
 const rowsFor=kind=>({tipoProducto:'types',tipoMercancia:'merchandise',temporada:'seasons'}[kind]);
 const repo={
  readAll:async()=>structuredClone(tables),
  createProduct:async payload=>{calls.push(['createProduct',payload]);tables.products.push({ID:9,...payload});return {ID:9,...payload}},
  updateProduct:async(id,payload,baseline)=>{calls.push(['updateProduct',id,payload,baseline]);Object.assign(tables.products.find(r=>r.ID===id),payload)},
  createMaster:async(kind,p)=>{const key=rowsFor(kind),id=Math.max(...tables[key].map(x=>x.ID))+1;calls.push(['createMaster',kind,p]);tables[key].push({ID:id,...p})},
  updateMaster:async(kind,id,p)=>{calls.push(['updateMaster',kind,id,p]);Object.assign(tables[rowsFor(kind)].find(r=>r.ID===id),p)},
  deleteMaster:async(kind,id)=>{calls.push(['deleteMaster',kind,id]);const key=rowsFor(kind);tables[key]=tables[key].filter(r=>r.ID!==id)},
  updateSupply:async(id,p)=>{calls.push(['updateSupply',id,p]);Object.assign(tables.supplies.find(r=>r.ID===id),p)},
  createSupply:async p=>{const id=10+tables.supplies.length;calls.push(['createSupply',p]);tables.supplies.push({ID:id,...p})},
  deleteSupply:async id=>{calls.push(['deleteSupply',id]);tables.supplies=tables.supplies.filter(r=>r.ID!==id)},
  updateSetting:async(id,p)=>{calls.push(['updateSetting',id,p]);Object.assign(tables.settings.find(r=>r.ID===id),p)}
 };
 return {repo,tables,calls};
}
test('al entrar solo se exponen productos y catálogos remotos, sin insertar productos locales',async()=>{
 const {repo}=fake(),service=createLiveCatalogService(repo);
 await service.load();const view=service.getView();
 assert.equal(view.data.products.length,1);assert.equal(view.data.products[0].name,'Llavero Rex');
 assert.equal(view.data.types.length,1);assert.equal(view.data.seasons.length,1);assert.equal(view.data.merchandise.length,1);
 assert.equal(view.config.filament,300);
});
test('CRUD productos hace POST, PATCH y baja lógica usando EstaActivo',async()=>{
 const {repo,calls,tables}=fake(),service=createLiveCatalogService(repo);
 await service.load();
 await service.saveProduct({name:'Llavero Buzz',price:100,typeId:'type_1',seasonId:'season_1',notes:'',active:true});
 assert.equal(tables.products.length,2);assert.equal(tables.products.at(-1).TipoProductoID,1);
 assert.equal(service.getView().data.products.length,2);
 await service.saveProduct({...service.getView().data.products.find(x=>x.remoteId===9),price:110});
 assert.equal(tables.products.at(-1).Precio,110);
 await service.setProductActive(9,false);assert.equal(tables.products.at(-1).EstaActivo,false);
 await service.setProductActive(9,true);assert.equal(tables.products.at(-1).EstaActivo,true);
 assert.ok(calls.some(c=>c[0]==='updateProduct'&&c[2].EstaActivo===false));
});
test('catálogos maestros usan IDs remotos y rechazan eliminación si están asociados',async()=>{
 const {repo,tables}=fake(),svc=createLiveCatalogService(repo);await svc.load();
 await svc.saveMaster('type','Tarjeteros');assert.ok(tables.types.some(x=>x.Descripcion==='Tarjeteros'));
 const id=tables.types.find(x=>x.Descripcion==='Tarjeteros').ID;
 await svc.saveMaster('type','Tarjeteros Nuevo',id);assert.equal(tables.types.find(x=>x.ID===id).Descripcion,'Tarjeteros Nuevo');
 await assert.rejects(svc.deleteMaster('type',1),/referenciado/);
 await svc.deleteMaster('type',id);assert.equal(tables.types.some(x=>x.ID===id),false);
});
test('insumos y ajustes se guardan directamente, con controles contra duplicados',async()=>{
 const {repo,tables,calls}=fake(),svc=createLiveCatalogService(repo);await svc.load();
 await svc.createSupply('Bolsa especial');
 assert.ok(tables.supplies.some(x=>x.Descripcion==='Bolsa especial'));
 await assert.rejects(svc.createSupply('Bolsa especial'),/ya existe/);
 const existing=tables.supplies.find(x=>x.Descripcion==='Bolsa especial');
 await svc.renameSupply(existing.ID,'Bolsa especial chica');
 assert.equal(tables.supplies.find(x=>x.ID===existing.ID).Descripcion,'Bolsa especial chica');
 await svc.deleteSupply(existing.ID);assert.equal(tables.supplies.find(x=>x.ID===existing.ID),undefined);
 const view=svc.getView(),config=structuredClone(view.config);
 config.filament=320;config.supplies.bolsa_simple.packageCost=110;
 const n=await svc.saveSettings(config);
 assert.equal(n,2);assert.equal(tables.settings[0].Valor,320);assert.equal(tables.supplies[0].CostoPaquete,110);
 assert.ok(calls.some(c=>c[0]==='updateSetting'));
});

test('no se habilita la suite si RLS devuelve todos los catálogos maestros vacíos',async()=>{
 const {repo,tables}=fake(),svc=createLiveCatalogService(repo);
 tables.products=[];tables.supplies=[];tables.types=[];tables.merchandise=[];tables.settings=[];
 await assert.rejects(svc.load(),/RLS/);
 assert.equal(svc.loaded,false);
});
