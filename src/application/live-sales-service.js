import {validateSaleInput,computeSaleTotal} from '../domain/sales.js';
import {PAYMENT_TO_ID,STAGE_TO_ID,remoteNumericId,validateContactForBigint,classifyPayment,toRemoteSales} from '../domain/sales-relational.js';
// Casos de uso; no conoce esquemas, HTTP ni DOM.
export function createLiveSalesService(repository,getProducts){
  let snapshot=null;
  const ids=()=>new Set((snapshot?.clients||[]).map(c=>Number(c.ID)));
  const checkStages=()=>{if(!snapshot||!snapshot.paymentStatuses.length||!snapshot.orderStatuses.length)throw new Error('Los catálogos EstatusPago y EstatusVenta están vacíos o bloqueados por RLS.');
    if([1,2,3,4].some(id=>!snapshot.paymentStatuses.some(s=>Number(s.ID)===id))||[1,2,3,4,5].some(id=>!snapshot.orderStatuses.some(s=>Number(s.ID)===id)))throw new Error('Los IDs de EstatusPago o EstatusVenta no coinciden con el diagrama.');};
  async function load(){snapshot=await repository.readAll();checkStages();return toRemoteSales(snapshot,getProducts());}
  async function create(values){
    if(!snapshot)throw new Error('Carga primero las ventas desde Supabase.');
    const sale=validateSaleInput({...values,orderStatus:'registrado'});
    const total=sale.courtesy?0:computeSaleTotal(sale.lines);
    const data={Cliente:sale.client,NumeroCelular:validateContactForBigint(sale.contactPhone),
      EstatusPagoID:classifyPayment(total,sale.paymentReceived,sale.courtesy),Total:total,
      Partidas:sale.lines.map(line=>({ProductoID:remoteNumericId(line.productId,'prod_db_'),Cantidad:line.quantity,EstatusVentaID:1}))};
    return repository.create(data);
  }
  async function updateDetails(id,values){
    if(!snapshot)throw new Error('Carga primero las ventas desde Supabase.');
    const row=snapshot.sales.find(x=>Number(x.ID)===remoteNumericId(id,'venta_pg_'));
    if(!row)throw new Error('La venta ya no existe. Actualiza el historial.');
    if(!ids().has(Number(row.ClienteID)))throw new Error('El cliente ya no existe.');
    const nombre=String(values.client||'').trim();
    if(nombre.length<2||nombre.length>150)throw new Error('Cliente inválido.');
    const total=Number(values.total);if(!Number.isFinite(total)||total<0)throw new Error('Importe total inválido.');
    const statuses=PAYMENT_TO_ID[values.paymentStatus];if(!statuses)throw new Error('Estatus de Pago inválido.');
    if(!Array.isArray(values.lines)||!values.lines.length)throw new Error('Agrega al menos una partida.');
    const originalParts=snapshot.parts.filter(part=>Number(part.VentaID)===Number(row.ID));
    const data={ID:Number(row.ID),FolioOriginal:row.Folio,ClienteID:Number(row.ClienteID),Cliente:nombre,
      NumeroCelular:validateContactForBigint(values.phone),Total:Math.round(total*100)/100,
      EstatusPagoID:statuses,Partidas:values.lines.map(line=>{
        const quantity=Number(line.quantity);
        if(!Number.isSafeInteger(quantity)||quantity<1||quantity>100000)throw new Error('Cantidad de partida inválida.');
        const productId=remoteNumericId(line.productId,'prod_db_');
        const stageId=Number(line.stageId);
        if(!Object.values(STAGE_TO_ID).includes(stageId))throw new Error('Estatus de partida inválido.');
        return {ProductoID:productId,Cantidad:quantity,EstatusVentaID:stageId};
      })};
    return repository.update(data);
  }
  async function updateStatuses(id,{orderStatus,paymentStatus}){
    const saleId=remoteNumericId(id,'venta_pg_'),stage=STAGE_TO_ID[orderStatus],payment=PAYMENT_TO_ID[paymentStatus];
    if(!stage||!payment)throw new Error('Selecciona un estatus válido del catálogo.');
    return repository.changeStatuses(saleId,payment,stage);
  }
  return {load,create,updateDetails,updateStatuses,get snapshot(){return snapshot;}};
}
