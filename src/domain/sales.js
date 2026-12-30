// Reglas puras para ventas. Sin DOM, Google Sheets ni localStorage.
export const SALE_PAYMENT_STATES = ['paid','partial','pending','courtesy','review'];
export const SALE_ORDER_STATES = ['registrado','elaboracion','pendiente','listo','entregado','sin_dato'];
export const MONTH_NAMES = ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
const cents=value=>Math.round((Number(value)||0)*100);
export const asMoney=value=>Math.round((Number(value)||0)*100)/100;
const sumMoney=values=>Math.round(values.reduce((total,x)=>total+cents(x),0))/100;
function moneyInput(value,label,{nullable=false}={}){
  if(nullable&&(value===null||value===undefined||value===''))return null;
  if(value===null||value===undefined||value===''||!Number.isFinite(Number(value))||Number(value)<0)
    throw new Error(`Captura un importe válido para ${label}.`);
  return asMoney(value);
}
export function validateSaleInput(values){
  const client=String(values?.client||'').trim();
  if(client.length<2||client.length>150)throw new Error('Captura el nombre del cliente (2 a 150 caracteres).');
  const contactPhone=String(values?.contactPhone??'').trim();
  if(contactPhone&&!/^[+\d][\d ()+.\-]{6,24}$/.test(contactPhone))throw new Error('El teléfono debe contener entre 7 y 25 caracteres: dígitos, espacios o el prefijo +.');
  const date=String(values?.date||'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('Captura una fecha válida.');
  const d=new Date(date+'T12:00:00Z');
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)throw new Error('Captura una fecha válida.');
  if(!SALE_ORDER_STATES.includes(values.orderStatus)||values.orderStatus==='sin_dato')throw new Error('Selecciona un estado de elaboración válido.');
  const lines=Array.isArray(values.lines)?values.lines:[];
  if(lines.length<1)throw new Error('Agrega al menos un producto a la venta.');
  const cleanLines=lines.map((raw,i)=>{
    const name=String(raw.name||'').trim();
    if(name.length<2||name.length>150)throw new Error(`Escribe el nombre del producto ${i+1}.`);
    const quantity=Number(raw.quantity);
    if(!Number.isSafeInteger(quantity)||quantity<1||quantity>100000)throw new Error(`Cantidad no válida en ${name}.`);
    const unitPrice=moneyInput(raw.unitPrice,`precio de ${name}`);
    const extraCharge=moneyInput(raw.extraCharge,`cargo extra de ${name}`);
    const discount=moneyInput(raw.discount,`descuento de ${name}`);
    const materialCost=moneyInput(raw.materialCost,`material de ${name}`);
    const laborCost=moneyInput(raw.laborCost,`mano de obra de ${name}`);
    const otherCost=moneyInput(raw.otherCost,`otros gastos de ${name}`);
    if(cents(discount)>cents(unitPrice)*quantity+cents(extraCharge))throw new Error(`El descuento de ${name} excede el importe de su partida.`);
    return {id:raw.id||null,productId:raw.productId||null,merchandiseId:raw.merchandiseId||null,name,quantity,unitPrice,extraCharge,discount,materialCost,laborCost,otherCost};
  });
  const total=computeSaleTotal(cleanLines);
  const courtesy=values.courtesy===true;
  const paymentReceived=moneyInput(values.paymentReceived??0,'importe recibido');
  if(courtesy&&cents(paymentReceived)>0)throw new Error('Una cortesía no puede tener cobros.');
  if(cents(paymentReceived)>cents(total))throw new Error('El importe recibido no puede ser mayor al total de la venta.');
  const notes=String(values.notes??'').trim();
  if(notes.length>1500)throw new Error('Las observaciones no pueden exceder 1500 caracteres.');
  return {client,contactPhone,date,orderStatus:values.orderStatus,lines:cleanLines,courtesy,paymentReceived,notes};
}
export function computeSaleTotal(lines){return sumMoney(lines.map(x=>asMoney(Number(x.quantity)*Number(x.unitPrice)+Number(x.extraCharge||0)-Number(x.discount||0))));}
export function computeSaleCosts(lines){return sumMoney(lines.map(x=>asMoney(Number(x.materialCost||0)+Number(x.laborCost||0)+Number(x.otherCost||0))));}
export function saleTotal(sale){return sale.source==='google_sheet_pedidos'||sale.source==='postgres_sale'?sale.recordedTotal:computeSaleTotal(sale.lines||[]);}
export function saleProfit(sale){
  if(sale.source==='google_sheet_pedidos')return sale.recordedProfit;
  if(sale.source==='postgres_sale')return null; // No se almacenan costos originales de las partidas en el DER.
  return asMoney((saleTotal(sale)||0)-computeSaleCosts(sale.lines||[]));
}
export function salePaymentStatus(sale){
  if(SALE_PAYMENT_STATES.includes(sale.paymentStatusOverride))return sale.paymentStatusOverride;
  if(sale.source==='google_sheet_pedidos')return SALE_PAYMENT_STATES.includes(sale.paymentStatus)?sale.paymentStatus:'review';
  if(sale.courtesy)return 'courtesy';
  const total=saleTotal(sale),received=Number(sale.paymentReceived||0);
  if(total===0)return 'review';
  if(cents(received)>=cents(total))return 'paid';
  return received>0?'partial':'pending';
}
export function saleBalance(sale){
  // Al actualizar un estatus no inventamos un abono ni alteramos el total de Excel.
  if(sale.source==='postgres_sale'){
    const state=salePaymentStatus(sale);return state==='paid'||state==='courtesy'?0:state==='pending'?saleTotal(sale):null;
  }
  if(SALE_PAYMENT_STATES.includes(sale.paymentStatusOverride)){
    const current=sale.paymentStatusOverride;
    if(current==='paid'||current==='courtesy')return 0;
    if(current==='review')return null;
    if(sale.source==='google_sheet_pedidos'){
      if(current==='pending')return saleTotal(sale);
      const match=String(sale.paymentLabel||'').match(/^falta\s*\$?\s*([\d,]+(?:\.\d+)?)$/i);
      // Sólo existe saldo parcial preciso cuando la hoja lo indica explícitamente.
      return match?asMoney(Number(match[1].replaceAll(',',''))):null;
    }
    return asMoney(Math.max(0,(saleTotal(sale)||0)-Number(sale.paymentReceived||0)));
  }
  if(sale.source==='postgres_sale'){
    const status=salePaymentStatus(sale);return status==='paid'||status==='courtesy'?0:status==='pending'?saleTotal(sale):null;
  }
  if(sale.source==='google_sheet_pedidos'){
    const status=salePaymentStatus(sale);if(status==='pending')return saleTotal(sale);
    if(status==='paid'||status==='courtesy')return 0;
    // Estado parcial: saldo explícito «Falta 149». No inventamos abonos.
    const match=String(sale.paymentLabel||'').match(/^falta\s*\$?\s*([\d,]+(?:\.\d+)?)$/i);
    return match?asMoney(Number(match[1].replaceAll(',',''))):null;
  }
  return sale.courtesy?0:asMoney(Math.max(0,(saleTotal(sale)||0)-Number(sale.paymentReceived||0)));
}
export function saleMonth(sale){
  if(sale.source==='google_sheet_pedidos'||(sale.source==='postgres_sale'&&sale.period))return sale.period||'SIN PERIODO';
  const month=Number(String(sale.date||'').slice(5,7));return MONTH_NAMES[month-1]||'SIN PERIODO';
}
export function saleSummary(sales){
  // El módulo no distingue ventas activas/inactivas. Las bajas antiguas se conservan como historial.
  const active=sales||[];
  const revenue=active.filter(x=>salePaymentStatus(x)!=='courtesy').reduce((s,x)=>s+(saleTotal(x)||0),0);
  const paid=active.filter(x=>salePaymentStatus(x)==='paid').reduce((s,x)=>s+(saleTotal(x)||0),0);
  const due=active.filter(x=>salePaymentStatus(x)==='pending'||salePaymentStatus(x)==='partial').map(saleBalance).filter(x=>x!==null).reduce((a,b)=>a+b,0);
  const profit=active.filter(x=>salePaymentStatus(x)!=='courtesy').map(saleProfit).filter(x=>x!==null).reduce((a,b)=>a+b,0);
  return {count:active.length,amount:asMoney(revenue),markedPaid:asMoney(paid),identifiedDue:asMoney(due),recordedProfit:asMoney(profit),reviewCount:active.filter(x=>(x.flags||[]).length>0).length};
}
export function validateSaleDeactivation(reason){if(typeof reason!=='string'||reason.trim().length<5||reason.trim().length>500)throw new Error('Escribe un motivo de baja de 5 a 500 caracteres.');return reason.trim()}
