import {SUPPLY_ITEMS} from '../data/defaults.js';
import {normalizeName} from './text.js';

// Definiciones del catálogo. Los 13 insumos originales permanecen fijos y
// los nuevos viajan con la configuración, el respaldo y la futura base de datos.
export function normalizeCustomSupplies(raw){
  if(!Array.isArray(raw))return [];
  const ids=new Set(SUPPLY_ITEMS.map(s=>s.id));
  const names=new Set(SUPPLY_ITEMS.map(s=>normalizeName(s.name)));
  const output=[];
  for(const row of raw){
    if(!row||typeof row.name!=='string'||typeof row.id!=='string')continue;
    const name=row.name.trim().replace(/\s+/g,' '),id=row.id;
    if(!name||name.length>80||!/^ins_[a-zA-Z0-9_-]{6,80}$/.test(id)||ids.has(id)||names.has(normalizeName(name)))continue;
    ids.add(id);names.add(normalizeName(name));output.push({id,name});
  }
  return output;
}
export function supplyCatalog(config){return [...SUPPLY_ITEMS,...normalizeCustomSupplies(config?.customSupplies)]}
export function createCustomSupply(config,name,id){
  const value=String(name??'').trim().replace(/\s+/g,' ');
  if(value.length<2||value.length>80)throw new Error('El nombre del insumo debe tener entre 2 y 80 caracteres.');
  if(supplyCatalog(config).some(x=>normalizeName(x.name)===normalizeName(value)))throw new Error('Ya existe un insumo con ese nombre.');
  const candidate=id||`ins_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,10)}`;
  if(!/^ins_[a-zA-Z0-9_-]{6,80}$/.test(candidate)||supplyCatalog(config).some(x=>x.id===candidate))throw new Error('Identificador de insumo inválido o duplicado.');
  return {...config,customSupplies:[...normalizeCustomSupplies(config.customSupplies),{id:candidate,name:value}]};
}
