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
