import {titleCase,normalizeName,uid} from '../domain/text.js';
import {assertPrice,assertTypeCanDeactivate,productSeasonId,splitPrice} from '../domain/catalog.js';

// Casos de uso independientes de la vista y del mecanismo de persistencia.
export function saveProduct(data,values,now=new Date().toISOString()){
  const prior=values.id?data.products.find(p=>p.id===values.id):null;
  if(values.id&&!prior)throw new Error('El producto que intentas editar ya no existe.');
  const name=titleCase(values.name);
  if(name.length<2)throw new Error('Escribe un nombre válido de al menos dos caracteres.');
  const type=data.types.find(t=>t.id===values.typeId);
  if(!type || (!type.active&&(!prior||prior.typeId!==type.id)))throw new Error('Selecciona un tipo de producto activo.');
  const price=assertPrice(values.price);
  const notes=String(values.notes??'').trim();
  if(notes.length>1500)throw new Error('Las observaciones no pueden exceder 1500 caracteres.');
  const seasonId=values.seasonId||'';
  const season=data.seasons.find(x=>x.id===seasonId);
  if(seasonId&&(!season||(!season.active&&productSeasonId(prior||{})!==seasonId)))throw new Error('Selecciona una temporada activa o deja el campo vacío.');
  const priceChanged=!prior||prior.price!==price;
  const product={...(prior||{}),id:prior?.id||uid('prod_'),name,typeId:type.id,cat:type.name,price,notes,
    seasonId,seasonIds:seasonId?[seasonId]:[],
    gain:priceChanged?splitPrice(price).gain:prior.gain,
    active:prior?prior.active:true,source:prior?.source??false,
    history:[...(prior?.history||[]),{action:prior?'update':'create',at:now}]};
  if(priceChanged)Object.assign(product,splitPrice(price));
  if(prior)data.products=data.products.map(p=>p.id===prior.id?product:p);else data.products.push(product);
  return product;
}
export function upsertMaster(data,kind,values,now=new Date().toISOString()){
  if(kind!=='type'&&kind!=='season')throw new Error('Tipo de catálogo desconocido.');
  const list=kind==='type'?data.types:data.seasons;
  const name=titleCase(values.name);
  if(name.length<2)throw new Error('Escribe un nombre de al menos dos caracteres.');
  if(list.some(x=>normalizeName(x.name)===normalizeName(name)&&x.id!==values.id))throw new Error('Ya existe un registro con ese nombre.');
  let item=values.id?list.find(x=>x.id===values.id):null;
  if(values.id&&!item)throw new Error('No se encontró el registro.');
  if(item){item.name=name;item.history.push({action:'update',at:now})}
  else{item={id:uid(kind==='type'?'type_':'season_'),name,active:true,history:[{action:'create',at:now}]};list.push(item)}
  if(kind==='type')data.products.forEach(p=>{if(p.typeId===item.id)p.cat=item.name});
  return item;
}
export function deactivate(data,kind,id,reason,now=new Date().toISOString()){
  const list=kind==='product'?data.products:kind==='type'?data.types:kind==='season'?data.seasons:null;
  if(!list)throw new Error('Registro no válido.');
  const item=list.find(x=>x.id===id);
  if(!item||!item.active)throw new Error('Este registro ya no está activo.');
  if(kind==='type')assertTypeCanDeactivate(data,id);
  if(typeof reason!=='string'||reason.trim().length<5)throw new Error('Indica un motivo de baja de al menos cinco caracteres.');
  item.active=false;item.deletionReason=reason.trim();item.deletedAt=now;
  item.history.push({action:'deactivate',at:now,reason:item.deletionReason});
  return item;
}
export function setSeasonForProducts(data,ids,seasonId,now=new Date().toISOString()){
  const season=data.seasons.find(s=>s.id===seasonId&&s.active);
  if(!season)throw new Error('Selecciona una temporada activa.');
  const selected=new Set(ids);let updated=0;
  data.products.forEach(p=>{
    if(!p.active||!selected.has(p.id)||productSeasonId(p)===seasonId)return;
    p.seasonId=seasonId;p.seasonIds=[seasonId];p.history.push({action:'set-season',at:now,seasonId});updated++;
  });
  return updated;
}

export function reactivate(data,kind,id,now=new Date().toISOString()){
  const list=kind==='product'?data.products:kind==='type'?data.types:kind==='season'?data.seasons:null;
  if(!list)throw new Error('Registro no válido.');
  const item=list.find(x=>x.id===id);
  if(!item||item.active)throw new Error('Este registro ya está activo o no existe.');
  item.active=true;
  item.history.push({action:'reactivate',at:now});
  return item;
}
