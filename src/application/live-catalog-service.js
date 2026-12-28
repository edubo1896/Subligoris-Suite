// Casos de uso de catálogos en línea. Sin DOM, localStorage ni detalles HTTP.
// Supabase es la fuente de verdad; una mutación solo se considera exitosa tras
// confirmación de PostgreSQL. No se mezclan productos locales sin migrar.
import {assertRelationalData,mergeRelationalIntoLocal,productDbPayload,supplyDbPayload,settingDbPayload,CONFIG_IDS,getLocalSupplyId} from '../domain/relational-mapper.js';
import {normalizeConfiguration} from './configuration-service.js';
import {normalizeName} from '../domain/text.js';
import {SUPPLY_ITEMS} from '../data/defaults.js';

const mapKind={type:'tipoProducto',season:'temporada',merchandise:'tipoMercancia'};
const mapRows={type:'types',season:'seasons',merchandise:'merchandise'};
const norm=s=>normalizeName(String(s??''));
const changed=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
const productState=row=>({Descripcion:row.Descripcion,TipoProductoID:row.TipoProductoID,Precio:row.Precio,TemporadaID:row.TemporadaID,Observaciones:row.Observaciones,EstaActivo:row.EstaActivo});
const supplyState=row=>({Descripcion:row.Descripcion,TipoMercanciaID:row.TipoMercanciaID,EsEntrega:row.EsEntrega,CostoPaquete:row.CostoPaquete,UnidadesPaquete:row.UnidadesPaquete});
export function createLiveCatalogService(repository){
  let remote=null;
  const requireLoaded=()=>{if(!remote)throw new Error('Primero carga los catálogos desde Supabase.');return remote;};
  const byId=(rows,id,label)=>{const row=rows.find(r=>Number(r.ID)===Number(id));if(!row)throw new Error(`${label} no está disponible en Supabase. Actualiza los datos.`);return row;};
  async function load(){
    const incoming=assertRelationalData(await repository.readAll());
    if(!incoming.types.length||!incoming.merchandise.length||!incoming.settings.length){
      throw new Error('Supabase no devolvió catálogos maestros o configuración. Verifica que las tablas tengan datos y que tu usuario tenga permisos SELECT con RLS.');
    }
    remote=incoming;return getView();
  }
  function getView(){
    const current=requireLoaded();
    const base=normalizeConfiguration({});
    const result=mergeRelationalIntoLocal({products:[],types:[],seasons:[],merchandise:current.merchandise.map(r=>({id:`mer_db_${r.ID}`,name:r.Descripcion}))},base,current);
    // Los catálogos maestros y productos tienen origen EXCLUSIVAMENTE remoto.
    result.data.types=current.types.map(r=>({id:`type_${r.ID}`,remoteId:Number(r.ID),name:String(r.Descripcion),active:true,history:[]}));
    result.data.seasons=current.seasons.map(r=>({id:`season_${r.ID}`,remoteId:Number(r.ID),name:String(r.Descripcion),active:true,history:[]}));
    result.data.merchandise=current.merchandise.map(r=>({id:({1:'mer_3d',2:'mer_cricut',3:'mer_sublim'}[Number(r.ID)]||`mer_db_${r.ID}`),remoteId:Number(r.ID),name:String(r.Descripcion),active:true,history:[]}));
    result.config=normalizeConfiguration(result.config,result.data.merchandise);
    return result;
  }
  function assertUnique(list,name,skipId){if(list.some(r=>Number(r.ID)!==Number(skipId)&&norm(r.Descripcion)===norm(name)))throw new Error(`«${name}» ya existe en Supabase.`);}
  async function saveProduct(product){
    const r=requireLoaded(),payload=productDbPayload(product);assertUnique(r.products,payload.Descripcion,product.remoteId);
    if(product.remoteId){const before=byId(r.products,product.remoteId,'Producto');await repository.updateProduct(before.ID,payload,productState(before));}
    else await repository.createProduct(payload);
    return load();
  }
  async function setProductActive(id,active){
    const r=requireLoaded(),before=byId(r.products,id,'Producto');
    await repository.updateProduct(before.ID,{EstaActivo:Boolean(active)},{EstaActivo:before.EstaActivo,Descripcion:before.Descripcion});return load();
  }
  async function assignSeason(ids,seasonId){
    const r=requireLoaded();const sid=Number(String(seasonId).replace('season_',''));
    byId(r.seasons,sid,'Temporada');
    const items=ids.map(id=>byId(r.products,id,'Producto')).filter(p=>Number(p.TemporadaID)!==sid);
    let completed=0;
    try{for(const item of items){await repository.updateProduct(item.ID,{TemporadaID:sid},{TemporadaID:item.TemporadaID});completed++;}}
    finally{await load();}
    return completed;
  }
  async function saveMaster(kind,name,id){
    const r=requireLoaded(),key=mapKind[kind],list=r[mapRows[kind]];
    if(!key)throw new Error('Catálogo desconocido.');
    const clean=String(name||'').trim().replace(/\s+/g,' ');
    if(clean.length<2||clean.length>130)throw new Error('La descripción debe tener entre 2 y 130 caracteres.');
    assertUnique(list,clean,id);
    if(id){const before=byId(list,id,'Registro');await repository.updateMaster(key,before.ID,{Descripcion:clean},{Descripcion:before.Descripcion});}
    else await repository.createMaster(key,{Descripcion:clean});
    return load();
  }
  async function deleteMaster(kind,id){
    const r=requireLoaded(),key=mapKind[kind],list=r[mapRows[kind]];
    if(!key)throw new Error('Catálogo desconocido.');
    const before=byId(list,id,'Registro');
    const used=kind==='type'?r.products.some(p=>Number(p.TipoProductoID)===Number(id)):
      kind==='season'?r.products.some(p=>Number(p.TemporadaID)===Number(id)):
      r.supplies.some(s=>Number(s.TipoMercanciaID)===Number(id));
    if(used)throw new Error('No puedes eliminar este registro: está referenciado por productos o insumos. Reasigna sus relaciones primero.');
    await repository.deleteMaster(key,before.ID,{Descripcion:before.Descripcion});return load();
  }
  async function saveSettings(config){
    const r=requireLoaded();const writes=[];
    for(const row of r.settings){if(!CONFIG_IDS[row.ID])continue;
      const payload=settingDbPayload(row,config);
      if(Number(row.Valor)!==payload.Valor)writes.push(()=>repository.updateSetting(row.ID,payload,{Valor:row.Valor}));
    }
    for(const row of r.supplies){
      const id=getLocalSupplyId(row.Descripcion,row.ID);
      const payload=supplyDbPayload({id},config);
      // Respeta el nombre original de la base de datos.
      payload.Descripcion=row.Descripcion;
      const base=supplyState(row);
      if(changed(payload,{Descripcion:base.Descripcion,TipoMercanciaID:base.TipoMercanciaID,EsEntrega:base.EsEntrega,CostoPaquete:base.CostoPaquete,UnidadesPaquete:base.UnidadesPaquete})&&
        !Object.keys(payload).every(k=>payload[k]===base[k]||(payload[k]==null&&base[k]==null)||Number(payload[k])===Number(base[k])&&['CostoPaquete','UnidadesPaquete','TipoMercanciaID'].includes(k)))
        writes.push(()=>repository.updateSupply(row.ID,payload,base));
    }
    // Los 13 insumos fijos que aún no existen en PostgreSQL no se crean con valores vacíos.
    for(const item of SUPPLY_ITEMS){
      if(r.supplies.some(x=>norm(x.Descripcion)===norm(item.name)))continue;
      const v=config.supplies?.[item.id];if(!v||v.packageCost==null||v.units==null)continue;
      const payload=supplyDbPayload(item,config);
      writes.push(()=>repository.createSupply(payload));
    }
    let completed=0;
    try{for(const write of writes){await write();completed++;}}
    finally{await load();}
    return completed;
  }
  async function createSupply(name){
    const r=requireLoaded(),clean=String(name||'').trim().replace(/\s+/g,' ');
    if(clean.length<2||clean.length>80)throw new Error('Nombre de insumo inválido.');
    assertUnique(r.supplies,clean);
    const mer=r.merchandise.find(m=>norm(m.Descripcion)===norm('Producto 3D'))||r.merchandise.find(m=>Number(m.ID)===1);
    if(!mer)throw new Error('No existe la mercancía Producto 3D en Supabase.');
    await repository.createSupply({Descripcion:clean,TipoMercanciaID:Number(mer.ID),EsEntrega:false,CostoPaquete:null,UnidadesPaquete:null});return load();
  }
  async function renameSupply(id,name){
    const r=requireLoaded(),before=byId(r.supplies,id,'Insumo'),clean=String(name||'').trim().replace(/\s+/g,' ');
    if(clean.length<2||clean.length>80)throw new Error('Nombre de insumo inválido.');
    assertUnique(r.supplies,clean,id);
    await repository.updateSupply(before.ID,{Descripcion:clean},{Descripcion:before.Descripcion});return load();
  }
  async function deleteSupply(id){
    const r=requireLoaded(),before=byId(r.supplies,id,'Insumo');
    await repository.deleteSupply(before.ID,{Descripcion:before.Descripcion});return load();
  }
  return {load,getView,get loaded(){return Boolean(remote)},get remote(){return remote},saveProduct,setProductActive,assignSeason,saveMaster,deleteMaster,saveSettings,createSupply,renameSupply,deleteSupply};
}
