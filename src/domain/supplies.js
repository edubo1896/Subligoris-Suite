import {SUPPLY_ITEMS} from '../data/defaults.js';

// Modelo de costos unitarios independiente de DOM y localStorage.
// null significa que todavía no se registraron los datos de ese insumo.
export function normalizeSupplySettings(raw){
  const source=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
  return Object.fromEntries(SUPPLY_ITEMS.map(item=>{
    const entry=source[item.id]&&typeof source[item.id]==='object'?source[item.id]:{};
    const cost=Number(entry.packageCost),qty=Number(entry.units);
    return [item.id,{
      packageCost:entry.packageCost==null||entry.packageCost===''?null:Number.isFinite(cost)&&cost>=0?cost:null,
      units:entry.units==null||entry.units===''?null:Number.isSafeInteger(qty)&&qty>0?qty:null
    }];
  }));
}
export function supplyUnitCost(entry){
  if(!entry||entry.packageCost===null||entry.units===null||!Number.isFinite(entry.packageCost)||!Number.isSafeInteger(entry.units)||entry.units<=0)return null;
  return entry.packageCost/entry.units;
}
export function parseSupplyEntry(costText,unitsText,name){
  const a=String(costText??'').trim(),b=String(unitsText??'').trim();
  if(a===''&&b==='')return {packageCost:null,units:null};
  if(a===''||b==='')throw new Error(`Completa costo y unidades del paquete de ${name}, o deja ambos campos vacíos.`);
  const packageCost=Number(a),units=Number(b);
  if(!Number.isFinite(packageCost)||packageCost<0)throw new Error(`El costo del paquete de ${name} debe ser un número mayor o igual a cero.`);
  if(!Number.isSafeInteger(units)||units<=0)throw new Error(`Las unidades del paquete de ${name} deben ser un entero mayor que cero.`);
  return {packageCost,units};
}
