import {QUOTE_MERCHANDISE_ID} from '../data/defaults.js';
import {supplyCatalog} from './supply-catalog.js';

// Modelo de costos unitarios independiente de DOM y localStorage.
// null significa que todavía no se registraron los datos de ese insumo.
export function normalizeSupplySettings(raw,merchandiseIds=null,customSupplies=[]){
  const source=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
  return Object.fromEntries(supplyCatalog({customSupplies}).map(item=>{
    const entry=source[item.id]&&typeof source[item.id]==='object'?source[item.id]:{};
    const cost=Number(entry.packageCost),qty=Number(entry.units);
    const isDelivery=entry.isDelivery===true||entry.isDelivery==='true'||entry.isDelivery==='si';
    const requested=String(entry.merchandiseId||QUOTE_MERCHANDISE_ID);
    const merchandiseId=isDelivery?null:(merchandiseIds===null||merchandiseIds.has(requested)?requested:QUOTE_MERCHANDISE_ID);
    return [item.id,{
      packageCost:entry.packageCost==null||entry.packageCost===''?null:Number.isFinite(cost)&&cost>=0?cost:null,
      units:entry.units==null||entry.units===''?null:Number.isSafeInteger(qty)&&qty>0?qty:null,
      merchandiseId,isDelivery,
      ...(Number.isSafeInteger(Number(entry.remoteId))&&Number(entry.remoteId)>0?{remoteId:Number(entry.remoteId)}:{})
    }];
  }));
}
export function supplyUnitCost(entry){
  if(!entry||entry.packageCost===null||entry.units===null||!Number.isFinite(entry.packageCost)||!Number.isSafeInteger(entry.units)||entry.units<=0)return null;
  return entry.packageCost/entry.units;
}
export function parseSupplyEntry(costText,unitsText,name,merchandiseId=QUOTE_MERCHANDISE_ID,isDelivery=false){
  const a=String(costText??'').trim(),b=String(unitsText??'').trim();
  const delivery=Boolean(isDelivery);
  // Los insumos para entrega son globales: no dependen de una mercancía.
  const assignedMerchandise=delivery?null:merchandiseId;
  if(a===''&&b==='')return {packageCost:null,units:null,merchandiseId:assignedMerchandise,isDelivery:delivery};
  if(a===''||b==='')throw new Error(`Completa costo y unidades del paquete de ${name}, o deja ambos campos vacíos.`);
  const packageCost=Number(a),units=Number(b);
  if(!Number.isFinite(packageCost)||packageCost<0)throw new Error(`El costo del paquete de ${name} debe ser un número mayor o igual a cero.`);
  if(!Number.isSafeInteger(units)||units<=0)throw new Error(`Las unidades del paquete de ${name} deben ser un entero mayor que cero.`);
  return {packageCost,units,merchandiseId:assignedMerchandise,isDelivery:delivery};
}
