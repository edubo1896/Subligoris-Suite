import {selectQuoteOffer} from '../domain/quote.js';
import {saveProduct} from './catalog-service.js';
import {normalizeName} from '../domain/text.js';
import {QUOTE_MERCHANDISE_ID} from '../data/defaults.js';
import {supplyCatalog} from '../domain/supply-catalog.js';
import {supplyUnitCost} from '../domain/supplies.js';

// Extras: solo insumos vinculados a la mercancía. Entrega: insumos globales,
// pero solo se cobran si el usuario los selecciona explícitamente.
export function quoteExtraLines(config,selections={},merchandiseId=QUOTE_MERCHANDISE_ID){
  const lines=[],missingDelivery=[];
  for(const supply of supplyCatalog(config)){
    const entry=config.supplies?.[supply.id];
    if(!entry)continue;
    const delivery=entry.isDelivery===true;
    const optional=!delivery&&entry.merchandiseId===merchandiseId;
    if(!delivery&&!optional)continue;
    const unitCost=supplyUnitCost(entry);
    const selected=selections[supply.id]?.selected===true;
    if(delivery&&selected&&unitCost===null)missingDelivery.push(supply.name);
    const rawQty=Number(selections[supply.id]?.quantityPerPiece);
    const rawDeliveryQty=Number(selections[supply.id]?.quantityPerLot);
    const quantityPerPiece=selected&&Number.isSafeInteger(rawQty)&&rawQty>0?rawQty:selected?1:0;
    const quantityPerLot=selected&&Number.isSafeInteger(rawDeliveryQty)&&rawDeliveryQty>0?rawDeliveryQty:selected?1:0;
    lines.push({id:supply.id,name:supply.name,delivery,selected,unitCost,
      quantityPerPiece:delivery?0:quantityPerPiece,quantityPerLot:delivery?quantityPerLot:0});
  }
  return {lines,missingDelivery};
}

// Caso de uso: guarda el precio realmente elegido y los costos calculados.
// No se aplica el reparto fijo 50/25/25 usado por el alta manual del catálogo.
export function saveQuotedProduct(catalog,values,quote,tier='recommended'){
  if(quote?.pricedExtras?.some(line=>line.selected&&line.unitCost===null))
    throw new Error('Configura los costos pendientes de Extras y Entrega antes de guardar.');
  const selection=selectQuoteOffer(quote,tier);
  const name=String(values?.name||'').trim();
  if(!name)throw new Error('Escribe el nombre del producto antes de guardarlo.');
  if(catalog.products.some(p=>p.active&&p.typeId===values.typeId&&normalizeName(p.name)===normalizeName(name)))
    throw new Error('Ya existe un producto activo con ese nombre y tipo. Edítalo desde el catálogo si deseas cambiar su precio.');
  const detail=[`Cotización 3D · ${selection.name}`,`Gramaje lote: ${quote.grams.toFixed(1)} g`,
    `Placas: ${quote.plates}`,`Piezas por lote: ${quote.pieces}`,
    `Costo de producción del lote: $${quote.cost.toFixed(2)}`,
    `Precio seleccionado por pieza: $${selection.price.toFixed(2)}`].join(' · ');
  const product=saveProduct(catalog,{name,typeId:values.typeId,seasonId:values.seasonId||'',price:selection.price,notes:detail});
  // Los valores son por pieza y reflejan costos reales, no porcentajes fijos.
  const round=n=>Math.round((n+Number.EPSILON)*100)/100;
  const labor=round(quote.breakdown.laborCost/quote.pieces);
  const supply=round(quote.unit-labor);
  product.gain=round(selection.price-quote.unit);
  product.supplyAmount=supply;
  product.laborAmount=labor;
  product.source='quote_3d';
  product.quoteSnapshot={tier,pricePerPiece:selection.price,costPerPiece:round(quote.unit),pieces:quote.pieces,plates:quote.plates,grams:quote.grams,lotCost:round(quote.cost),lotTotal:selection.lotTotal,lotProfit:selection.lotProfit,breakdown:{...quote.breakdown},extras:quote.pricedExtras.filter(x=>x.selected).map(({id,name,delivery,units,total})=>({id,name,delivery,units,total})),createdAt:new Date().toISOString()};
  return product;
}
