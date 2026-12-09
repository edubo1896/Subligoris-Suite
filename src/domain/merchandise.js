import {DEFAULT_MERCHANDISE} from '../data/defaults.js';
import {normalizeName} from './text.js';

export function normalizeMerchandise(raw){
  const source=Array.isArray(raw)&&raw.length?raw:DEFAULT_MERCHANDISE;
  return source.filter(x=>x&&typeof x.name==='string'&&x.name.trim()).map((x,i)=>({
    ...x,id:String(x.id||`mer_${i+1}`),name:x.name.trim(),active:x.active!==false,
    history:Array.isArray(x.history)?x.history:[]
  }));
}
export function merchandiseAssociationCount(config,id){
  return Object.values(config.supplies||{}).filter(entry=>entry?.merchandiseId===id).length;
}
export function assertMerchandiseCanDeactivate(config,id){
  const count=merchandiseAssociationCount(config,id);
  if(count>0)throw new Error(`No puedes dar de baja esta mercancía: tiene ${count} insumo(s) asociado(s). Reasígnalos primero en Ajustes y guarda.`);
  return true;
}
export function assertMerchandiseNameUnique(list,name,excludeId){
  if(list.some(x=>x.id!==excludeId&&normalizeName(x.name)===normalizeName(name)))throw new Error('Ya existe una mercancía con ese nombre.');
}
