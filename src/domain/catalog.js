import {normalizeName,numberOrNull,uid} from './text.js';
import {DEFAULT_TYPES,DEFAULT_SEASONS} from '../data/defaults.js';
import {normalizeMerchandise} from './merchandise.js';

// Compatibilidad con respaldos v0.1 y v0.2. Solo una temporada vigente por producto.
export function normalizeData(input,seed=[]){
  const raw=Array.isArray(input)?{products:input}:input&&typeof input==='object'?input:{};
  const source=Array.isArray(raw.products)?raw.products:seed;
  const types=(Array.isArray(raw.types)?raw.types:DEFAULT_TYPES.map((name,i)=>({id:`type_${i+1}`,name,active:true,history:[]})))
    .filter(x=>x&&typeof x.name==='string'&&x.name.trim())
    .map((x,i)=>({...x,id:String(x.id||`type_${i+1}`),name:x.name.trim(),active:x.active!==false,history:Array.isArray(x.history)?x.history:[]}));
  function resolveType(name){
    let t=types.find(t=>normalizeName(t.name)===normalizeName(name));
    if(!t){t={id:uid('type_'),name:String(name||'Sin tipo'),active:true,history:[]};types.push(t)}
    return t.id;
  }
  const seasons=(Array.isArray(raw.seasons)?raw.seasons:DEFAULT_SEASONS.map((name,i)=>({id:`season_${i+1}`,name,active:true,history:[]})))
    .filter(x=>x&&typeof x.name==='string'&&x.name.trim())
    .map((x,i)=>({...x,id:String(x.id||`season_${i+1}`),name:x.name.trim(),active:x.active!==false,history:Array.isArray(x.history)?x.history:[]}));
  const allowedTypes=new Set(types.map(t=>t.id)),allowedSeasons=new Set(seasons.map(s=>s.id));
  const products=source.filter(x=>x&&typeof x.name==='string').map((p,i)=>{
    const original=Array.isArray(p.seasonIds)?p.seasonIds.map(String).filter(x=>allowedSeasons.has(x)):[];
    const seasonId=allowedSeasons.has(String(p.seasonId))?String(p.seasonId):(original[0]||'');
    const legacySeasonIds=Array.isArray(p.legacySeasonIds)?p.legacySeasonIds:original.length>1?original:undefined;
    const rawNotes=p.notes??p.comments??p.comentarios??p.observaciones??'';
    return {...p,id:String(p.id||`legacy_${i+1}`),name:p.name.trim(),notes:typeof rawNotes==='string'?rawNotes.trim().slice(0,1500):'',price:numberOrNull(p.price),gain:numberOrNull(p.gain),
      typeId:allowedTypes.has(String(p.typeId))?String(p.typeId):resolveType(p.cat||'Sin tipo'),
      seasonId,seasonIds:seasonId?[seasonId]:[],
      ...(legacySeasonIds?{legacySeasonIds}:{}),
      active:p.active!==false&&p.isActive!==false,deletionReason:typeof p.deletionReason==='string'?p.deletionReason:'',
      deletedAt:p.deletedAt||null,history:Array.isArray(p.history)?p.history:[]};
  });
  return {schemaVersion:5,products,types,seasons,merchandise:normalizeMerchandise(raw.merchandise)};
}
export function productSeasonId(product){return product.seasonId || product.seasonIds?.[0] || ''}
export function typeAssociationCount(data,id){return data.products.filter(p=>p.typeId===id).length}
export function assertTypeCanDeactivate(data,id){
  const count=typeAssociationCount(data,id);
  if(count>0)throw new Error(`No puedes dar de baja este tipo: tiene ${count} producto(s) asociado(s), incluidos los inactivos. Reasigna sus productos primero.`);
  return true;
}
export function assertPrice(price){
  if(price===null||price===undefined||price===''||!Number.isFinite(Number(price))||Number(price)<=0)throw new Error('El precio de venta es obligatorio y debe ser mayor a $0.00.');
  // Un valor de hasta dos decimales es admitido, por coherencia con el control.
  return Number(price);
}
export const splitPrice = price => ({gain:Math.round(price*50)/100,supplyAmount:Math.round(price*25)/100,laborAmount:Math.round(price*25)/100});
