// Cálculos puros: datos de impresión, extras, reserva y propuestas de precio.
const nonnegative=v=>Math.max(0,Number(v)||0);
const positiveInt=v=>Math.max(1,Math.round(nonnegative(v)));
const centsUp=v=>Math.ceil((v-1e-10)*100)/100;
function offer(unit,margin,name){
  const targetMargin=Math.min(95,Math.max(0,margin));
  const sale=centsUp(unit/(1-targetMargin/100));
  const profit=sale-unit;
  return {name,price:sale,profit,margin:sale>0?profit/sale*100:0,targetMargin};
}
export function calculateQuote(input,config,extras=[]){
  const plates=positiveInt(input.plates);
  const piecesPerPlate=input.piecesPerPlate===undefined?null:positiveInt(input.piecesPerPlate);
  const pieces=piecesPerPlate===null?positiveInt(input.pieces):plates*piecesPerPlate;
  const hoursPerPlate=input.hoursPerPlate===undefined?null:nonnegative(input.hoursPerPlate);
  const totalHours=hoursPerPlate===null?nonnegative(input.hours):hoursPerPlate*plates;
  // El gramaje se captura como TOTAL DEL LOTE, sin multiplicarlo por placas.
  const grams=nonnegative(input.grams)*nonnegative(input.factor);
  const materialCost=grams*nonnegative(config.filament)/1000;
  const electricityCost=totalHours*nonnegative(config.electricity);
  const wearCost=totalHours*nonnegative(config.wear);
  const preparationCost=plates*nonnegative(config.prep);
  const laborCost=nonnegative(config.laborrate)*nonnegative(config.activehours);
  const productionSubtotal=materialCost+electricityCost+wearCost+preparationCost+laborCost;
  const reserveCost=productionSubtotal*nonnegative(config.reserve)/100;
  let optionalExtrasCost=0,deliveryExtrasCost=0;
  const pricedExtras=extras.map(x=>{
    const units=!x.selected?0:x.delivery?positiveInt(x.quantityPerLot):pieces*positiveInt(x.quantityPerPiece);
    const total=(x.unitCost===null||!Number.isFinite(x.unitCost))?null:units*x.unitCost;
    if(total!==null){if(x.delivery)deliveryExtrasCost+=total;else optionalExtrasCost+=total;}
    return {...x,units,total};
  });
  const cost=productionSubtotal+reserveCost+optionalExtrasCost+deliveryExtrasCost;
  const unit=cost/pieces,margin=Math.min(95,nonnegative(config.margin));
  const economic=offer(unit,margin-15,'Económico');
  const recommended=offer(unit,margin,'Recomendado');
  const premium=offer(unit,margin+15,'Premium');
  return {
    grams,plates,pieces,piecesPerPlate,totalHours,cost,unit,
    // Alias compatibles con otras integraciones.
    sale:recommended.price,profit:recommended.profit,
    offers:{economic,recommended,premium},pricedExtras,
    breakdown:{materialCost,electricityCost,wearCost,preparationCost,laborCost,
      productionSubtotal,reserveCost,optionalExtrasCost,deliveryExtrasCost}
  };
}

// El nivel elegido cambia el precio y la utilidad, nunca los costos de producción.
export function selectQuoteOffer(quote,tier='recommended'){
  if(!['economic','recommended','premium'].includes(tier))throw new Error('Selecciona un nivel de precio válido.');
  const offer=quote?.offers?.[tier];
  if(!offer||!Number.isFinite(offer.price)||offer.price<=0||!Number.isFinite(quote.cost)||!Number.isFinite(quote.unit)||!Number.isFinite(quote.pieces)||quote.pieces<=0)
    throw new Error('La cotización no tiene un precio válido para guardar.');
  return {tier,...offer,lotTotal:Math.round(offer.price*quote.pieces*100)/100,lotProfit:Math.round((offer.price*quote.pieces-quote.cost)*100)/100};
}
