import {SUPPLY_ITEMS,QUOTE_MERCHANDISE_ID} from '../data/defaults.js';
import {supplyUnitCost} from '../domain/supplies.js';

// Solo los insumos de esta mercancía son opcionales. Los de entrega se agregan
// obligatoriamente y exactamente una vez por lote, sin importar mercancía.
export function quoteExtraLines(config,selections={},merchandiseId=QUOTE_MERCHANDISE_ID){
  const lines=[],missingDelivery=[];
  for(const supply of SUPPLY_ITEMS){
    const entry=config.supplies?.[supply.id];
    if(!entry)continue;
    const delivery=entry.isDelivery===true;
    const optional=!delivery&&entry.merchandiseId===merchandiseId;
    if(!delivery&&!optional)continue;
    const unitCost=supplyUnitCost(entry);
    if(delivery&&unitCost===null)missingDelivery.push(supply.name);
    const selected=delivery||selections[supply.id]?.selected===true;
    const rawQty=Number(selections[supply.id]?.quantityPerPiece);
    const quantityPerPiece=Number.isSafeInteger(rawQty)&&rawQty>0?rawQty:1;
    lines.push({id:supply.id,name:supply.name,delivery,selected,unitCost,
      quantityPerPiece:delivery?null:quantityPerPiece});
  }
  return {lines,missingDelivery};
}
