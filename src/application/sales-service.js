import {uid} from '../domain/text.js';
import {validateSaleInput,validateSaleDeactivation,saleTotal,salePaymentStatus,SALE_PAYMENT_STATES,SALE_ORDER_STATES,asMoney} from '../domain/sales.js';
// Casos de uso del nuevo módulo. Los registros históricos se mantienen inmutables.
export function createSale(state,values,now=new Date().toISOString()){
  // La aplicación impone el estado inicial, aun si una interfaz envía otro valor.
  const valid=validateSaleInput({...values,orderStatus:'registrado'});
  const entry={id:uid('venta_'),source:'suite_v06',sourceRow:null,period:null,
    ...valid,loyaltyAutoAccrue:true,lines:valid.lines.map(x=>({...x,id:uid('partida_')})),active:true,flags:[],history:[{action:'create',at:now}]};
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

// Sólo se modifican los estados; se preservan productos, importes de origen y
// pago inicial. Los cambios quedan auditados en el historial del registro.
export function updateSaleStatuses(state,id,values,now=new Date().toISOString()){
  const sale=state.records.find(row=>row.id===id);
  if(!sale)throw new Error('No se encontró la venta.');
  const orderStatus=String(values?.orderStatus||'');
  const paymentStatus=String(values?.paymentStatus||'');
  if(!SALE_ORDER_STATES.includes(orderStatus))throw new Error('Elige un Estatus de Venta válido.');
  if(!SALE_PAYMENT_STATES.includes(paymentStatus))throw new Error('Elige un Estatus de Pago válido.');
  if(paymentStatus==='courtesy'&&sale.source!=='google_sheet_pedidos'&&Number(sale.paymentReceived||0)>0)
    throw new Error('No es posible marcar como cortesía una venta que tiene pagos registrados.');
  const original={orderStatus:sale.orderStatus,paymentStatus:salePaymentStatus(sale)};
  if(original.orderStatus===orderStatus&&original.paymentStatus===paymentStatus)return sale;
  sale.orderStatus=orderStatus;
  sale.paymentStatusOverride=paymentStatus;
  sale.history=[...(sale.history||[]),{action:'update_status',at:now,
    fromOrderStatus:original.orderStatus,toOrderStatus:orderStatus,
    fromPaymentStatus:original.paymentStatus,toPaymentStatus:paymentStatus}];
  return sale;
}
// Construye la partida desde el catálogo; la interfaz no determina costos ni precios.
export function saleLineFromCatalog(product,quantity,extraCharge=0,discount=0){
  if(!product||product.active===false||product.price===null||!Number.isFinite(Number(product.price)))
    throw new Error('Selecciona un producto vigente del Catálogo 3D.');
  const price=asMoney(product.price),qty=Number(quantity);
  const residual=product.gain===null||product.gain===undefined?0:Math.max(0,price-Number(product.gain));
  const unitMaterial=product.supplyAmount??residual/2;
  const unitLabor=product.laborAmount??residual/2;
  return {productId:product.id,merchandiseId:'mer_3d',name:product.name,quantity:qty,
    unitPrice:price,extraCharge:Number(extraCharge),discount:Number(discount),
    materialCost:asMoney(qty*Number(unitMaterial)),laborCost:asMoney(qty*Number(unitLabor)),otherCost:0};
}
