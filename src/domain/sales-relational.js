// Dominio: traducción explícita de los identificadores del DER a estados de la Suite.
// No conoce DOM ni API REST.
export const PAYMENT_TO_ID=Object.freeze({paid:1,partial:2,pending:3,courtesy:4});
export const PAYMENT_FROM_ID=Object.freeze({1:'paid',2:'partial',3:'pending',4:'courtesy'});
export const STAGE_TO_ID=Object.freeze({registrado:1,elaboracion:2,pendiente:3,listo:4,entregado:5});
export const STAGE_FROM_ID=Object.freeze({1:'registrado',2:'elaboracion',3:'pendiente',4:'listo',5:'entregado'});
export function remoteNumericId(value,prefix){
  if(typeof value==='number'&&Number.isSafeInteger(value)&&value>0)return value;
  const id=String(value??'');
  if(!id.startsWith(prefix)||!/^[0-9]+$/.test(id.slice(prefix.length)))throw new Error('Selecciona un registro sincronizado con PostgreSQL.');
  const num=Number(id.slice(prefix.length));if(!Number.isSafeInteger(num)||num<=0)throw new Error('ID remoto inválido.');return num;
}
export function validateContactForBigint(phone){
  const normalized=String(phone||'').replace(/[\s().-]/g,'').trim();
  if(!normalized)return null;
  if(!/^[0-9]{7,15}$/.test(normalized))throw new Error('El campo NumeroCelular de tu base es bigint: captura de 7 a 15 dígitos, sin +52 ni extensiones.');
  return normalized;
}
export function validateSaleComments(value){
  const comments=String(value??'').trim();
  if(comments.length>1500)throw new Error('Los comentarios no pueden exceder 1500 caracteres.');
  return comments;
}
export function classifyPayment(total,paid,courtesy){
  if(courtesy)return 4;
  if(!Number.isFinite(Number(total))||Number(total)<=0)throw new Error('La venta necesita un total mayor que cero o ser cortesía.');
  const cents=Math.round(Number(total)*100),received=Math.round(Number(paid||0)*100);
  if(received<0||received>cents)throw new Error('El abono no puede superar el total.');
  return received===cents?1:received>0?2:3;
}
export function toRemoteSales(raw,catalogProducts=[]){
  const products=new Map(catalogProducts.filter(p=>p.remoteId).map(p=>[Number(p.remoteId),p]));
  const clients=new Map((raw.clients||[]).map(x=>[Number(x.ID),x]));
  const importedBySale=new Map((raw.importRows||[]).filter(x=>x.MigradoVentaID!=null).map(x=>[Number(x.MigradoVentaID),x]));
  const partsBySale=new Map();
  for(const p of raw.parts||[]){const id=Number(p.VentaID);if(!partsBySale.has(id))partsBySale.set(id,[]);partsBySale.get(id).push(p);}
  return (raw.sales||[]).map(s=>{
    const customer=clients.get(Number(s.ClienteID));
    const parts=partsBySale.get(Number(s.ID))||[];
    const origin=importedBySale.get(Number(s.ID));
    const codes=[...new Set(parts.map(p=>Number(p.EstatusVentaID)))];
    const orderStatus=codes.length===1?STAGE_FROM_ID[codes[0]]||'sin_dato':'sin_dato';
    const lines=parts.map(row=>{const product=products.get(Number(row.ProductoID));return {
      id:`partida_pg_${row.ID}`,remoteId:Number(row.ID),productId:`prod_db_${row.ProductoID}`,merchandiseId:'mer_3d',
      name:product?.name||`Producto #${row.ProductoID} (no disponible)`,quantity:Number(row.Cantidad)||0,
      unitPrice:null,extraCharge:0,discount:0,materialCost:0,laborCost:0,otherCost:0,
      remoteStageId:Number(row.EstatusVentaID)
    }});
    const timestamp=String(s.FechaRegistro||'');
    return {id:`venta_pg_${s.ID}`,remoteId:Number(s.ID),source:'postgres_sale',folio:String(s.Folio||''),
      clientId:Number(s.ClienteID),client:customer?.Nombre||`Cliente #${s.ClienteID}`,contactPhone:customer?.NumeroCelular==null?'':String(customer.NumeroCelular),
      date:timestamp.slice(0,10)||null,period:origin?.Periodo||null,sourceRow:origin?.FilaExcel||null,
      orderStatus,paymentStatusOverride:PAYMENT_FROM_ID[Number(s.EstatusPagoID)]||'review',paymentLabel:origin?.Pago||null,
      recordedTotal:s.Total==null?null:Number(s.Total),recordedProfit:origin?.['Ganancia neta']!=null&&/^-?[0-9.,]+$/.test(String(origin['Ganancia neta']))?Number(String(origin['Ganancia neta']).replaceAll(',','')):null,
      paymentReceived:null,notes:String(s.Comentarios??''),
      courtesy:Number(s.EstatusPagoID)===4,lines,history:[],flags:[],active:true,loyaltyAutoAccrue:false};
  });
}
