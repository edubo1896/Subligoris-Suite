import test from 'node:test';
import assert from 'node:assert/strict';
import {titleCase} from '../src/domain/text.js';
import {normalizeData,assertPrice,assertTypeCanDeactivate,productSeasonId} from '../src/domain/catalog.js';
import {saveProduct,upsertMaster,deactivate,reactivate,setSeasonForProducts} from '../src/application/catalog-service.js';
import {calculateQuote,selectQuoteOffer} from '../src/domain/quote.js';
import {SUPPLY_ITEMS,DEFAULT_MERCHANDISE} from '../src/data/defaults.js';
import {quoteExtraLines,saveQuotedProduct} from '../src/application/quote-service.js';
import {upsertMerchandise,deactivateMerchandise,reactivateMerchandise} from '../src/application/merchandise-service.js';
import {merchandiseAssociationCount} from '../src/domain/merchandise.js';
import {supplyUnitCost,parseSupplyEntry,normalizeSupplySettings} from '../src/domain/supplies.js';
import {buildConfiguration,normalizeConfiguration} from '../src/application/configuration-service.js';
import {createCustomSupply,supplyCatalog,normalizeCustomSupplies} from '../src/domain/supply-catalog.js';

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
 assert.equal(d.schemaVersion,5);assert.equal(productSeasonId(d.products[0]),'season_1');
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


test('observaciones opcionales se guardan, editan y conservan en migración v0.3',()=>{
 const d=mk();
 const p=saveProduct(d,{name:'LlAvErO COn baSe',typeId:'type_1',price:80,seasonId:'',notes:' 10 cm de altura\nUsar soportes '});
 assert.equal(p.notes,'10 cm de altura\nUsar soportes');
 const updated=saveProduct(d,{id:p.id,name:p.name,typeId:p.typeId,price:80,seasonId:'',notes:'Sin soportes'});
 assert.equal(updated.notes,'Sin soportes');
 assert.equal(updated.price,80);
 const migrated=normalizeData({schemaVersion:3, products:[{id:'old',name:'Figura antigua',cat:'Decoración',price:100,comments:'  Medidas: 10 × 20 cm  '} ]});
 assert.equal(migrated.products[0].notes,'Medidas: 10 × 20 cm');
 assert.equal(migrated.products[0].price,100);
 assert.equal(normalizeData({products:[{name:'Sin notas',cat:'Llaveros',price:50}]}).products[0].notes,'');
 assert.throws(()=>saveProduct(d,{name:'Figura',typeId:'type_1',price:150,notes:'x'.repeat(1501)}),/1500/);
});

test('se incluyen exactamente los 13 insumos solicitados',()=>{
 assert.deepEqual(SUPPLY_ITEMS.map(x=>x.name),['Imanes','Bolsa simple','Bolsa mediana','Bolsa grande','Argolla simple','Argolla de color','Switch','Vela','Caja chica','Caja mediana','Bolsa para playeras','Papel opalina','Papel fotográfico']);
});

test('costo unitario de insumos y validación de pares de valores',()=>{
 assert.equal(supplyUnitCost(parseSupplyEntry('189','200','Bolsa grande')),0.945);
 assert.deepEqual(parseSupplyEntry('','','Imanes'),{packageCost:null,units:null,merchandiseId:'mer_3d',isDelivery:false});
 assert.equal(supplyUnitCost({packageCost:null,units:null}),null);
 for(const [cost,units] of [['189',''],['','10'],['100','0'],['-1','20'],['100','1.5'],['abc','20']]){
   assert.throws(()=>parseSupplyEntry(cost,units,'Imanes'));
 }
 assert.equal(supplyUnitCost(parseSupplyEntry('0','10','Bolsa simple')),0);
});

test('configuración conserva ajustes anteriores y permite respaldar insumos',()=>{
 const legacy=normalizeConfiguration({filament:280,margin:50});
 assert.equal(legacy.filament,280);
 assert.equal(legacy.supplies.imanes.packageCost,null);
 const supplies=Object.fromEntries(SUPPLY_ITEMS.map(x=>[x.id,{packageCost:'',units:''}]));
 supplies.imanes={packageCost:'120',units:'25'};
 const numeric=Object.fromEntries(Object.keys(legacy).filter(k=>k!=='supplies').map(key=>[key,String(legacy[key])]));
 const next=buildConfiguration(numeric,supplies);
 assert.equal(next.supplies.imanes.packageCost,120);
 assert.equal(next.supplies.imanes.units,25);
 assert.equal(supplyUnitCost(normalizeConfiguration(JSON.parse(JSON.stringify(next))).supplies.imanes),4.8);
 assert.throws(()=>buildConfiguration({...numeric,margin:101},supplies),/margen/i);
});

test('normalización de insumos ignora registros inválidos o ajenos',()=>{
 const n=normalizeSupplySettings({imanes:{packageCost:189,units:200},extra:{packageCost:10,units:3},switch:{packageCost:-50,units:0}});
 assert.equal(Object.keys(n).length,13);
 assert.equal(n.imanes.units,200);
 assert.equal(n.switch.packageCost,null);
 assert.equal(n.switch.units,null);
});


test('migración desde v0.4 crea tres mercancías y asigna insumos antiguos a Producto 3D',()=>{
 const d=normalizeData({schemaVersion:4,products:[{name:'Llavero Ham',cat:'Llaveros',price:80}]});
 assert.deepEqual(d.merchandise.map(m=>m.name),['Producto 3D','Papelería (Cricut)','Sublimación']);
 const c=normalizeConfiguration({supplies:{imanes:{packageCost:100,units:20}}},d.merchandise);
 assert.equal(c.supplies.imanes.merchandiseId,'mer_3d');
 assert.equal(c.supplies.imanes.isDelivery,false);
 assert.equal(c.supplies.imanes.packageCost,100);
});

test('alta, edición, baja lógica y reactivación de mercancía con protección por asociación',()=>{
 const d=mk(),config=normalizeConfiguration({},d.merchandise);
 const m=upsertMerchandise(d,{name:'Calcomanías'});
 assert.equal(m.name,'Calcomanías');
 assert.equal(upsertMerchandise(d,{id:m.id,name:'Viniles'}).name,'Viniles');
 assert.throws(()=>upsertMerchandise(d,{name:'Producto 3D'}),/existe/i);
 assert.equal(merchandiseAssociationCount(config,'mer_3d'),13);
 assert.throws(()=>deactivateMerchandise(d,config,'mer_3d','Quedó obsoleta'),/asociado/i);
 deactivateMerchandise(d,config,m.id,'Ya no se utiliza');
 assert.equal(m.active,false);assert.equal(m.deletionReason,'Ya no se utiliza');
 reactivateMerchandise(d,m.id);assert.equal(m.active,true);assert.equal(m.history.at(-1).action,'reactivate');
});

test('metadatos de mercancía y entrega se guardan en los 13 insumos',()=>{
 const cfg=normalizeConfiguration({filament:300});
 const numeric=Object.fromEntries(Object.keys(cfg).filter(k=>k!=='supplies').map(k=>[k,String(cfg[k])]));
 const entries=Object.fromEntries(SUPPLY_ITEMS.map(x=>[x.id,{packageCost:'',units:'',merchandiseId:'mer_3d',isDelivery:false}]));
 entries.imanes={packageCost:'120',units:'12',merchandiseId:'mer_cricut',isDelivery:false};
 entries.bolsa_grande={packageCost:'189',units:'200',merchandiseId:'mer_sublim',isDelivery:'si'};
 const saved=buildConfiguration(numeric,entries,DEFAULT_MERCHANDISE);
 assert.equal(saved.supplies.imanes.merchandiseId,'mer_cricut');
 assert.equal(saved.supplies.bolsa_grande.isDelivery,true);
 assert.equal(saved.supplies.bolsa_grande.merchandiseId,null);
 assert.equal(normalizeConfiguration(saved).supplies.bolsa_grande.units,200);
 assert.throws(()=>buildConfiguration(numeric,{...entries,imanes:{...entries.imanes,merchandiseId:'desconocido'}},DEFAULT_MERCHANDISE),/Mercancía/i);
});

test('Extras por pieza y Entrega seleccionada por lote, sin duplicados',()=>{
 const cfg=normalizeConfiguration({
  filament:300,electricity:.5,wear:2,prep:5,reserve:10,laborrate:0,activehours:0,margin:50,
  supplies:{switch:{packageCost:100,units:20,merchandiseId:'mer_3d',isDelivery:false},
  bolsa_grande:{packageCost:189,units:200,merchandiseId:'mer_sublim',isDelivery:true},
  imanes:{packageCost:100,units:10,merchandiseId:'mer_cricut',isDelivery:false}}
 });
 const extras=quoteExtraLines(cfg,{switch:{selected:true,quantityPerPiece:2},bolsa_grande:{selected:true,quantityPerLot:1}});
 assert.equal(extras.lines.some(x=>x.id==='imanes'),false);
 assert.equal(extras.lines.find(x=>x.id==='switch').delivery,false);
 assert.equal(extras.lines.find(x=>x.id==='bolsa_grande').delivery,true);
 const quote=calculateQuote({grams:100,factor:1,hoursPerPlate:4,plates:3,piecesPerPlate:6,advanced:false},cfg,extras.lines);
 assert.equal(quote.totalHours,12);assert.equal(quote.pieces,18);
 assert.equal(quote.grams,100); // Gramaje capturado como total del lote.
 assert.equal(quote.breakdown.optionalExtrasCost,180);
 assert.equal(quote.breakdown.deliveryExtrasCost,0.945);
 assert.ok(Math.abs(quote.cost-263.445)<1e-9);
 assert.equal(quote.pricedExtras.find(x=>x.id==='switch').units,36);
 assert.equal(quote.pricedExtras.find(x=>x.id==='bolsa_grande').units,1);
 assert.ok(quote.offers.economic.price<quote.offers.recommended.price);
 assert.ok(quote.offers.recommended.price<quote.offers.premium.price);
 for(const offer of Object.values(quote.offers)){
  assert.ok(Math.abs((offer.price-quote.unit)-offer.profit)<1e-9);
  assert.ok(Math.abs((offer.profit/offer.price)*100-offer.margin)<1e-9);
 }
});

test('entrega seleccionada sin costo no se ignora silenciosamente',()=>{
 const cfg=normalizeConfiguration({supplies:{caja_chica:{packageCost:null,units:null,merchandiseId:'mer_sublim',isDelivery:true}}});
 const extras=quoteExtraLines(cfg,{caja_chica:{selected:true,quantityPerLot:1}});
 assert.deepEqual(extras.missingDelivery,['Caja chica']);
 assert.equal(extras.lines.find(x=>x.id==='caja_chica').unitCost,null);
});

test('la cuota premium y la económica se limitan a márgenes válidos',()=>{
 const q1=calculateQuote({grams:100,factor:1,hoursPerPlate:1,plates:1,piecesPerPlate:1},normalizeConfiguration({margin:0}));
 assert.equal(q1.offers.economic.targetMargin,0);
 const q2=calculateQuote({grams:100,factor:1,hoursPerPlate:1,plates:1,piecesPerPlate:1},normalizeConfiguration({margin:95}));
 assert.equal(q2.offers.premium.targetMargin,95);
});

test('entrega global no conserva mercancía y no bloquea bajas de mercancía',()=>{
 const deliveries=normalizeConfiguration({supplies:{switch:{packageCost:80,units:10,merchandiseId:'mer_cricut',isDelivery:true}}});
 assert.equal(deliveries.supplies.switch.isDelivery,true);
 assert.equal(deliveries.supplies.switch.merchandiseId,null);
 const associated=merchandiseAssociationCount(deliveries,'mer_cricut');
 assert.equal(associated,0);
 const lines=quoteExtraLines(deliveries,{},'mer_3d').lines;
 assert.equal(lines.find(x=>x.id==='switch').delivery,true);
 assert.equal(lines.find(x=>x.id==='switch').unitCost,8);
});

test('Ajustes: mercancía es obligatoria solo para Extras, no para entregas',()=>{
 const cfg=normalizeConfiguration({});
 const numeric=Object.fromEntries(Object.keys(cfg).filter(k=>k!=='supplies').map(k=>[k,String(cfg[k])]));
 const entries=Object.fromEntries(SUPPLY_ITEMS.map(x=>[x.id,{packageCost:'',units:'',merchandiseId:'mer_3d',isDelivery:false}]));
 entries.imanes={packageCost:'100',units:'10',merchandiseId:'',isDelivery:true};
 const delivered=buildConfiguration(numeric,entries,DEFAULT_MERCHANDISE);
 assert.equal(delivered.supplies.imanes.merchandiseId,null);
 assert.equal(delivered.supplies.imanes.isDelivery,true);
 entries.imanes.isDelivery=false;
 assert.throws(()=>buildConfiguration(numeric,entries,DEFAULT_MERCHANDISE),/mercancía activa/i);
 entries.imanes.merchandiseId='mer_3d';
 assert.equal(buildConfiguration(numeric,entries,DEFAULT_MERCHANDISE).supplies.imanes.merchandiseId,'mer_3d');
});

test('Extra sin costo puede seleccionarse pero se conserva como pendiente',()=>{
 const cfg=normalizeConfiguration({});
 const {lines}=quoteExtraLines(cfg,{switch:{selected:true,quantityPerPiece:2}});
 const selected=lines.find(x=>x.id==='switch');
 assert.equal(selected.selected,true);
 assert.equal(selected.unitCost,null);
 const q=calculateQuote({grams:10,factor:1,hoursPerPlate:1,plates:1,piecesPerPlate:2},cfg,lines);
 const row=q.pricedExtras.find(x=>x.id==='switch');
 assert.equal(row.units,4);
 assert.equal(row.total,null);
});


test('Extras y Entrega sin seleccionar cuestan cero y solo seleccionados afectan el total',()=>{
 const cfg=normalizeConfiguration({supplies:{
  switch:{packageCost:100,units:10,merchandiseId:'mer_3d',isDelivery:false},
  bolsa_grande:{packageCost:100,units:20,isDelivery:true}
 }});
 const quoteInput={grams:0,factor:1,hoursPerPlate:0,plates:1,piecesPerPlate:3};
 const base=calculateQuote(quoteInput,cfg,quoteExtraLines(cfg,{}).lines);
 assert.equal(base.breakdown.optionalExtrasCost,0);
 assert.equal(base.breakdown.deliveryExtrasCost,0);
 assert.equal(quoteExtraLines(cfg,{}).missingDelivery.length,0);
 const onlyExtra=calculateQuote(quoteInput,cfg,quoteExtraLines(cfg,{switch:{selected:true,quantityPerPiece:2}}).lines);
 assert.equal(onlyExtra.breakdown.optionalExtrasCost,60);
 assert.equal(onlyExtra.breakdown.deliveryExtrasCost,0);
 const onlyDelivery=calculateQuote(quoteInput,cfg,quoteExtraLines(cfg,{bolsa_grande:{selected:true,quantityPerLot:2}}).lines);
 assert.equal(onlyDelivery.breakdown.optionalExtrasCost,0);
 assert.equal(onlyDelivery.breakdown.deliveryExtrasCost,10);
 const deselected=quoteExtraLines(cfg,{switch:{selected:false,quantityPerPiece:9},bolsa_grande:{selected:false,quantityPerLot:8}});
 assert.equal(deselected.lines.find(x=>x.id==='switch').quantityPerPiece,0);
 assert.equal(deselected.lines.find(x=>x.id==='bolsa_grande').quantityPerLot,0);
 assert.equal(calculateQuote(quoteInput,cfg,deselected.lines).breakdown.deliveryExtrasCost,0);
});

test('un insumo de entrega sin costo solo bloquea si se selecciona',()=>{
 const cfg=normalizeConfiguration({supplies:{caja_chica:{packageCost:null,units:null,isDelivery:true}}});
 assert.deepEqual(quoteExtraLines(cfg,{}).missingDelivery,[]);
 assert.deepEqual(quoteExtraLines(cfg,{caja_chica:{selected:true,quantityPerLot:1}}).missingDelivery,['Caja chica']);
});

test('crear insumos dinámicos valida duplicados y guarda sus definiciones',()=>{
 let cfg=normalizeConfiguration({});
 cfg=createCustomSupply(cfg,'Funda antirayaduras','ins_abc123456');
 assert.equal(supplyCatalog(cfg).length,14);
 assert.throws(()=>createCustomSupply(cfg,'funda ANTIRAYADURAS','ins_abc123457'),/existe/i);
 assert.throws(()=>createCustomSupply(cfg,'Imanes','ins_abc123458'),/existe/i);
 const inputs=Object.fromEntries(supplyCatalog(cfg).map(x=>[x.id,{packageCost:'',units:'',merchandiseId:'mer_3d',isDelivery:false}]));
 inputs.ins_abc123456={packageCost:'60',units:'30',merchandiseId:'mer_3d',isDelivery:false};
 const numeric={};
 for(const key of ['filament','electricity','wear','prep','reserve','laborrate','activehours','margin'])numeric[key]=String(cfg[key]);
 const saved=buildConfiguration(numeric,inputs,DEFAULT_MERCHANDISE,cfg.customSupplies);
 const recovered=normalizeConfiguration(JSON.parse(JSON.stringify(saved)));
 assert.equal(recovered.customSupplies[0].name,'Funda antirayaduras');
 assert.equal(recovered.supplies.ins_abc123456.packageCost,60);
 assert.equal(recovered.supplies.ins_abc123456.units,30);
 const lines=quoteExtraLines(recovered,{ins_abc123456:{selected:true,quantityPerPiece:2}});
 assert.equal(lines.lines.find(x=>x.id==='ins_abc123456').unitCost,2);
 assert.equal(calculateQuote({grams:0,plates:1,piecesPerPlate:3,hoursPerPlate:0},recovered,lines.lines).breakdown.optionalExtrasCost,12);
});

test('un nuevo insumo puede clasificarse como Entrega y aparecer en todas las mercancías',()=>{
 let cfg=createCustomSupply(normalizeConfiguration({}),'Cinta de empaque','ins_abc999876');
 const entries=Object.fromEntries(supplyCatalog(cfg).map(x=>[x.id,{packageCost:'',units:'',merchandiseId:'mer_3d',isDelivery:false}]));
 entries.ins_abc999876={packageCost:'50',units:'100',merchandiseId:'',isDelivery:true};
 const numeric=Object.fromEntries(['filament','electricity','wear','prep','reserve','laborrate','activehours','margin'].map(k=>[k,String(cfg[k])]));
 cfg=buildConfiguration(numeric,entries,DEFAULT_MERCHANDISE,cfg.customSupplies);
 const from3D=quoteExtraLines(cfg,{ins_abc999876:{selected:true,quantityPerLot:1}},'mer_3d');
 const fromSublim=quoteExtraLines(cfg,{ins_abc999876:{selected:true,quantityPerLot:1}},'mer_sublim');
 assert.equal(from3D.lines.find(x=>x.id==='ins_abc999876').unitCost,.5);
 assert.equal(fromSublim.lines.find(x=>x.id==='ins_abc999876').delivery,true);
});

test('elegir nivel de precio no modifica el costo, calcula importe y utilidad del lote',()=>{
  const q=calculateQuote({grams:145,factor:1.5,hoursPerPlate:6,plates:2,piecesPerPlate:3},{filament:300,electricity:1,wear:2,prep:5,laborrate:50,activehours:1,reserve:10,margin:50});
  const original=q.cost;
  const economic=selectQuoteOffer(q,'economic'),recommended=selectQuoteOffer(q,'recommended'),premium=selectQuoteOffer(q,'premium');
  assert.ok(economic.price<recommended.price);assert.ok(recommended.price<premium.price);
  assert.equal(q.cost,original);
  assert.equal(recommended.lotTotal,Math.round(recommended.price*6*100)/100);
  assert.equal(recommended.lotProfit,Math.round((recommended.price*6-q.cost)*100)/100);
  assert.throws(()=>selectQuoteOffer(q,'unknown'),/nivel/);
});

test('guardar cotización crea un producto con precio elegido y costos reales compatibles con ventas',()=>{
  const catalog=mk(),config={filament:300,electricity:1,wear:2,prep:5,laborrate:60,activehours:.5,reserve:10,margin:50};
  const quote=calculateQuote({grams:200,factor:1,plates:2,piecesPerPlate:4,hoursPerPlate:4},config);
  const product=saveQuotedProduct(catalog,{name:'Llavero de prueba 3D',typeId:'type_1',seasonId:'season_1'},quote,'premium');
  assert.equal(product.price,selectQuoteOffer(quote,'premium').price);
  assert.equal(product.quoteSnapshot.tier,'premium');
  assert.equal(product.quoteSnapshot.lotTotal,selectQuoteOffer(quote,'premium').lotTotal);
  assert.equal(product.gain,Math.round((product.price-quote.unit)*100)/100);
  assert.ok(Math.abs(product.supplyAmount+product.laborAmount-quote.unit)<.011);
  assert.equal(product.source,'quote_3d');
  assert.equal(product.seasonId,'season_1');
  assert.match(product.notes,/Cotización 3D/);
  const restored=normalizeData(catalog);
  assert.equal(restored.products.find(p=>p.id===product.id).quoteSnapshot.tier,'premium');
  assert.throws(()=>saveQuotedProduct(catalog,{name:'LLAVERO DE PRUEBA 3D',typeId:'type_1'},quote,'recommended'),/Ya existe/);
});

test('cotización no guarda sin tipo, nombre, precio válido ni extras sin costo',()=>{
  const catalog=mk(),cfg={filament:300,electricity:.5,wear:2,prep:5,laborrate:0,activehours:0,reserve:10,margin:50};
  const q=calculateQuote({grams:100,factor:1,plates:1,piecesPerPlate:1,hoursPerPlate:5},cfg);
  assert.throws(()=>saveQuotedProduct(catalog,{name:'',typeId:'type_1'},q),/nombre/);
  assert.throws(()=>saveQuotedProduct(catalog,{name:'Llavero test',typeId:''},q),/tipo/);
  const missing=calculateQuote({grams:100,factor:1,plates:1,piecesPerPlate:1,hoursPerPlate:5},cfg,[{id:'bolsa_grande',selected:true,delivery:true,quantityPerLot:1,unitCost:null}]);
  assert.throws(()=>saveQuotedProduct(catalog,{name:'Llavero test',typeId:'type_1'},missing),/costos pendientes/);
  assert.throws(()=>selectQuoteOffer(calculateQuote({grams:0,factor:1,plates:1,piecesPerPlate:1,hoursPerPlate:0},{filament:0,electricity:0,wear:0,prep:0,laborrate:0,activehours:0,reserve:0,margin:50}),'recommended'),/precio válido/);
});

test('los antiguos campos detallados se ignoran aunque aparezcan en datos heredados',()=>{
  const cfg={filament:300,electricity:0,wear:0,prep:0,laborrate:0,activehours:0,reserve:0,margin:50};
  const base=calculateQuote({grams:100,factor:1,plates:1,piecesPerPlate:1,hoursPerPlate:1},cfg);
  const legacy=calculateQuote({grams:100,factor:1,plates:1,piecesPerPlate:1,hoursPerPlate:1,advanced:true,supports:500,purge:500,modeling:300,packaging:150},cfg);
  assert.equal(legacy.cost,base.cost);assert.equal(legacy.grams,100);
});
