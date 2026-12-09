import {titleCase,uid} from '../domain/text.js';
import {assertMerchandiseCanDeactivate,assertMerchandiseNameUnique} from '../domain/merchandise.js';

export function upsertMerchandise(data,values,now=new Date().toISOString()){
  const name=titleCase(values.name);
  if(name.length<2)throw new Error('Escribe un nombre válido de al menos dos caracteres.');
  assertMerchandiseNameUnique(data.merchandise,name,values.id);
  let item=values.id?data.merchandise.find(x=>x.id===values.id):null;
  if(values.id&&!item)throw new Error('No se encontró la mercancía.');
  if(item){item.name=name;item.history.push({action:'update',at:now})}
  else{item={id:uid('mer_'),name,active:true,history:[{action:'create',at:now}]};data.merchandise.push(item)}
  return item;
}
export function deactivateMerchandise(data,config,id,reason,now=new Date().toISOString()){
  const item=data.merchandise.find(x=>x.id===id);
  if(!item||!item.active)throw new Error('La mercancía no está activa.');
  assertMerchandiseCanDeactivate(config,id);
  if(typeof reason!=='string'||reason.trim().length<5)throw new Error('Indica un motivo de baja de al menos cinco caracteres.');
  item.active=false;item.deletionReason=reason.trim();item.deletedAt=now;
  item.history.push({action:'deactivate',at:now,reason:item.deletionReason});
  return item;
}
export function reactivateMerchandise(data,id,now=new Date().toISOString()){
  const item=data.merchandise.find(x=>x.id===id);
  if(!item||item.active)throw new Error('La mercancía ya está activa o no existe.');
  item.active=true;item.history.push({action:'reactivate',at:now});return item;
}
