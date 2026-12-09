import {DEFAULT_CONFIG,DEFAULT_MERCHANDISE} from '../data/defaults.js';
import {normalizeSupplySettings,parseSupplyEntry} from '../domain/supplies.js';
import {normalizeCustomSupplies,supplyCatalog} from '../domain/supply-catalog.js';

export const NUMERIC_CONFIG_KEYS=Object.keys(DEFAULT_CONFIG).filter(k=>k!=='supplies');
export function normalizeConfiguration(raw={},merchandise=DEFAULT_MERCHANDISE){
  const obj=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
  const output={};
  for(const key of NUMERIC_CONFIG_KEYS){
    const v=Number(obj[key]);
    output[key]=obj[key]!==null&&obj[key]!==undefined&&obj[key]!==''&&Number.isFinite(v)&&v>=0?v:DEFAULT_CONFIG[key];
  }
  output.reserve=Math.min(100,output.reserve);
  output.margin=Math.min(95,output.margin);
  output.customSupplies=normalizeCustomSupplies(obj.customSupplies);
  output.supplies=normalizeSupplySettings(obj.supplies,new Set(merchandise.map(x=>x.id)),output.customSupplies);
  return output;
}
export function buildConfiguration(numeric,supplies,merchandise=DEFAULT_MERCHANDISE,customSupplies=[]){
  const result={};
  for(const key of NUMERIC_CONFIG_KEYS){
    const text=String(numeric[key]??'').trim();
    if(text===''||!Number.isFinite(Number(text))||Number(text)<0)throw new Error(`Ingresa un valor numérico válido para ${key}.`);
    const amount=Number(text);
    if(key==='reserve'&&amount>100)throw new Error('La reserva por fallos no puede superar el 100%.');
    if(key==='margin'&&amount>95)throw new Error('El margen de venta no puede superar el 95%.');
    result[key]=amount;
  }
  result.customSupplies=normalizeCustomSupplies(customSupplies);
  result.supplies={};
  for(const item of supplyCatalog(result)){
    const values=supplies[item.id]||{};
    const isDelivery=values.isDelivery===true||values.isDelivery==='true'||values.isDelivery==='si';
    // Una entrega global no necesita mercancía. Si es opcional, sí la requiere.
    const merchandiseId=isDelivery?null:(values.merchandiseId===''?'':String(values.merchandiseId??'mer_3d'));
    if(!isDelivery){
      const merch=merchandise.find(m=>m.id===merchandiseId);
      if(!merch||merch.active===false)throw new Error(`Selecciona una mercancía activa para ${item.name}.`);
    }
    result.supplies[item.id]=parseSupplyEntry(values.packageCost,values.units,item.name,merchandiseId,isDelivery);
  }
  return result;
}
