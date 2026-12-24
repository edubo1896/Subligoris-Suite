// Puente entre el modelo PostgreSQL ya creado por SubliGoris y los modelos de
// dominio locales. No depende de fetch, navegador ni de componentes visuales.
import {normalizeName} from './text.js';
import {normalizeData,splitPrice} from './catalog.js';
import {SUPPLY_ITEMS,QUOTE_MERCHANDISE_ID} from '../data/defaults.js';

export const CONFIG_IDS = Object.freeze({
  1:'filament',2:'electricity',3:'wear',4:'prep',5:'reserve',
  6:'laborrate',7:'activehours',8:'margin'
});
export const merchandiseLocalId = id => ({1:'mer_3d',2:'mer_cricut',3:'mer_sublim'}[Number(id)] || `mer_db_${id}`);
const int = v => Number.isSafeInteger(Number(v))&&Number(v)>0?Number(v):null;
const dbNonNeg = v => v===null||v===undefined||v===''?null:Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
const eq=(a,b)=>normalizeName(String(a??''))===normalizeName(String(b??''));
const byId=(rows,label)=>{
  if(!Array.isArray(rows))throw new Error(`La tabla ${label} no devolvió una lista.`);
  const ids=new Set();
  for(const row of rows){const id=int(row.ID);if(!id||ids.has(id))throw new Error(`ID ausente o duplicado en ${label}.`);ids.add(id)}
  return rows;
};
export function assertRelationalData(raw){
  for(const key of ['products','types','seasons','merchandise','supplies','settings'])byId(raw?.[key],key);
  for(const key of ['products','supplies']){
    const names=new Set();
    for(const row of raw[key]){
      const name=normalizeName(String(row.Descripcion||''));
      if(name&&names.has(name))throw new Error(`La tabla ${key} contiene descripciones duplicadas: «${row.Descripcion}». Corrige el origen antes de vincular datos.`);
      names.add(name);
    }
  }
  const typeIds=new Set(raw.types.map(x=>Number(x.ID)));
  const seasonIds=new Set(raw.seasons.map(x=>Number(x.ID)));
  const merchIds=new Set(raw.merchandise.map(x=>Number(x.ID)));
  for(const p of raw.products){
    if(!String(p.Descripcion||'').trim()||!typeIds.has(Number(p.TipoProductoID)))throw new Error(`Producto ${p.ID}: descripción o TipoProductoID inválidos.`);
    if(p.TemporadaID!=null&&!seasonIds.has(Number(p.TemporadaID)))throw new Error(`Producto ${p.ID}: temporada desconocida.`);
    if(dbNonNeg(p.Precio)===null)throw new Error(`Producto ${p.ID}: precio inválido.`);
  }
  for(const supply of raw.supplies){
    if(!String(supply.Descripcion||'').trim())throw new Error(`Insumo ${supply.ID} sin descripción.`);
    if(supply.TipoMercanciaID!=null&&!merchIds.has(Number(supply.TipoMercanciaID)))throw new Error(`Insumo ${supply.ID}: TipoMercanciaID inexistente.`);
  }
  return raw;
}
const getSupplyId=(row)=>{
  const known=SUPPLY_ITEMS.find(x=>eq(x.name,row.Descripcion));
  return known?.id||`ins_remote_${row.ID}`;
};
const normalizeList=(rows,prefix)=>rows.map(r=>({id:`${prefix}_${r.ID}`,name:String(r.Descripcion).trim(),active:true,remoteId:r.ID,history:[]}));

// Importación ADITIVA: preserva los ID locales de productos existentes para
// no romper las referencias en ventas; nunca borra productos que solo son locales.
export function mergeRelationalIntoLocal(localData,localConfig,raw){
  assertRelationalData(raw);
  const existing=normalizeData(localData);
  const types=normalizeList(raw.types,'type');
  const seasons=normalizeList(raw.seasons,'season');
  const merchandise=raw.merchandise.map(r=>({id:merchandiseLocalId(r.ID),name:String(r.Descripcion).trim(),remoteId:r.ID,active:true,history:[]}));
  const mergeMaster=(remote,local)=>{
    const taken=new Set(remote.map(x=>normalizeName(x.name)));
    return [...remote,...local.filter(x=>!taken.has(normalizeName(x.name))&&!remote.some(t=>t.id===x.id))];
  };
  const nextTypes=mergeMaster(types,existing.types);
  const nextSeasons=mergeMaster(seasons,existing.seasons);
  const nextMerchandise=mergeMaster(merchandise,existing.merchandise);
  const mapLocalType=p=>{
    const oldType=existing.types.find(x=>x.id===p.typeId);
    return nextTypes.find(x=>eq(x.name,oldType?.name||p.cat))?.id||p.typeId;
  };
  const mapLocalSeason=p=>{
    const old=existing.seasons.find(x=>x.id===p.seasonId);
    return nextSeasons.find(x=>eq(x.name,old?.name))?.id||p.seasonId;
  };
  const localProducts=existing.products.map(p=>({...p,typeId:mapLocalType(p),seasonId:mapLocalSeason(p)}));
  const taken=new Set();let updated=0,added=0;
  for(const row of raw.products){
    const name=String(row.Descripcion).trim();
    const candidates=localProducts.filter(p=>p.remoteId===row.ID||eq(p.name,name));
    if(candidates.length>1)throw new Error(`Hay productos locales duplicados que coinciden con «${name}». Corrígelos antes de importar.`);
    const current=candidates[0];
    if(current&&taken.has(current.id))throw new Error(`Un mismo producto local coincide con más de un registro de Supabase: «${name}».`);
    if(current)taken.add(current.id);
    const price=dbNonNeg(row.Precio);
    const seasonId=row.TemporadaID==null?'':`season_${row.TemporadaID}`;
    const t=nextTypes.find(x=>x.id===`type_${row.TipoProductoID}`);
    const target={...(current||{}),id:current?.id||`prod_db_${row.ID}`,remoteId:Number(row.ID),name,typeId:t.id,cat:t.name,
      seasonId,seasonIds:seasonId?[seasonId]:[],price,notes:String(row.Observaciones??'').trim().slice(0,1500),
      active:row.EstaActivo!==false,source:'supabase',history:current?.history||[]};
    if(!current||current.price!==price){Object.assign(target,splitPrice(price));}
    if(current){const idx=localProducts.findIndex(p=>p.id===current.id);localProducts[idx]=target;updated++;}
    else{localProducts.push(target);added++;}
  }
  const baseConfig=localConfig;
  const mergedConfig={...baseConfig,customSupplies:[...baseConfig.customSupplies],supplies:{...baseConfig.supplies}};
  for(const row of raw.settings){const key=CONFIG_IDS[row.ID];const value=dbNonNeg(row.Valor);if(key&&value!==null)mergedConfig[key]=value;}
  for(const row of raw.supplies){
    const id=getSupplyId(row);
    if(id.startsWith('ins_remote_')&&!mergedConfig.customSupplies.some(x=>x.id===id))mergedConfig.customSupplies.push({id,name:String(row.Descripcion).trim()});
    const isDelivery=row.EsEntrega===true;
    mergedConfig.supplies[id]={packageCost:dbNonNeg(row.CostoPaquete),units:int(row.UnidadesPaquete),
      isDelivery,merchandiseId:isDelivery?null:merchandiseLocalId(row.TipoMercanciaID||1),remoteId:Number(row.ID)};
  }
  return {data:normalizeData({products:localProducts,types:nextTypes,seasons:nextSeasons,merchandise:nextMerchandise}),
    config:mergedConfig,stats:{added,updated,remote:raw.products.length}};
}

export function productDbPayload(product){
  const type=int(String(product.typeId||'').match(/^type_(\d+)$/)?.[1]);
  const season=product.seasonId?int(String(product.seasonId).match(/^season_(\d+)$/)?.[1]):null;
  const price=dbNonNeg(product.price);
  if(!type||price===null||price===0)throw new Error(`El producto «${product.name}» necesita un tipo válido de Supabase y un precio positivo.`);
  if(product.seasonId&&!season)throw new Error(`«${product.name}» tiene una temporada local que no existe en Supabase.`);
  return {Descripcion:String(product.name).trim(),TipoProductoID:type,Precio:price,
    TemporadaID:season,Observaciones:String(product.notes||'').trim()||null,EstaActivo:product.active!==false};
}
export function supplyDbPayload(row,config){
  const supply = [...SUPPLY_ITEMS,...(config.customSupplies||[])].find(x=>x.id===row.id);
  if(!supply)throw new Error(`Insumo local desconocido: ${row.id}`);
  const settings=config.supplies?.[row.id]||{};
  const rawMerchandise=settings.merchandiseId;
  const merchId=rawMerchandise==null?null:int(String(rawMerchandise).match(/^(?:mer_db_|mer_)(\d+)$/)?.[1]);
  const known={mer_3d:1,mer_cricut:2,mer_sublim:3}[rawMerchandise];
  const delivery=settings.isDelivery===true;
  const typeId=delivery?null:(known||merchId);
  if(!delivery&&!typeId)throw new Error(`El insumo «${supply.name}» no tiene tipo de mercancía de Supabase.`);
  return {Descripcion:supply.name,TipoMercanciaID:typeId,EsEntrega:delivery,
    CostoPaquete:dbNonNeg(settings.packageCost),UnidadesPaquete:int(settings.units)};
}
export function settingDbPayload(row,config){
  const key=CONFIG_IDS[row.ID];
  if(!key)throw new Error(`La configuración ${row.ID} no tiene equivalencia en la suite.`);
  const value=dbNonNeg(config[key]);
  if(value===null)throw new Error(`Valor de configuración inválido: ${key}`);
  return {Valor:value};
}
export function getLocalSupplyId(name,remoteId){return SUPPLY_ITEMS.find(x=>eq(x.name,name))?.id||`ins_remote_${remoteId}`;}
