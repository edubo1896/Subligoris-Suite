import {uid} from '../domain/text.js';
import {validateSaleInput,validateSaleDeactivation,saleTotal} from '../domain/sales.js';
// Casos de uso del nuevo módulo. Los registros históricos se mantienen inmutables.
export function createSale(state,values,now=new Date().toISOString()){
  const valid=validateSaleInput(values);
  const entry={id:uid('venta_'),source:'suite_v06',sourceRow:null,period:null,
    ...valid,lines:valid.lines.map(x=>({...x,id:uid('partida_')})),active:true,flags:[],history:[{action:'create',at:now}]};
  state.records.push(entry);return entry;
}
export function deactivateSale(state,id,reason,now=new Date().toISOString()){
  const item=state.records.find(x=>x.id===id);
  if(!item||item.active===false)throw new Error('Esta venta ya está inactiva o no existe.');
  const validatedReason=validateSaleDeactivation(reason);
  item.active=false;item.deletedAt=now;item.deletionReason=validatedReason;
  item.history=[...(item.history||[]),{action:'deactivate',reason:item.deletionReason,at:now}];
  return item;
}
export function reactivateSale(state,id,now=new Date().toISOString()){
  const item=state.records.find(x=>x.id===id);
  if(!item||item.active!==false)throw new Error('La venta ya está activa o no existe.');
  item.active=true;item.history=[...(item.history||[]),{action:'reactivate',at:now}];return item;
}
export function mergeHistoricalSales(state,records){
  if(!Array.isArray(records)||records.some(x=>!x||x.source!=='google_sheet_pedidos'||typeof x.id!=='string'))throw new Error('El archivo no contiene un historial PEDIDOS válido.');
  const ids=new Set(state.records.map(x=>x.id));let added=0;
  for(const r of records){if(ids.has(r.id))continue;state.records.push({...r,active:r.active!==false});ids.add(r.id);added++}
  return added;
}
export function normalizeSales(raw,seed=[]){
  const data=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
  const rows=Array.isArray(data.records)?data.records:seed;
  const unique=new Set(),records=[];
  for(const r of rows){if(!r||typeof r!=='object'||typeof r.id!=='string'||!Array.isArray(r.lines)||typeof r.client!=='string'||unique.has(r.id))continue;
    unique.add(r.id);records.push({...r,active:r.active!==false,flags:Array.isArray(r.flags)?r.flags:[],history:Array.isArray(r.history)?r.history:[]});}
  return {schemaVersion:1,records};
}
