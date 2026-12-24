// Infraestructura REST para las tablas YA existentes del usuario.
// No incorpora credenciales secretas ni crea tablas en la aplicación.
import {CLOUD_CONFIG_KEY,SupabaseSnapshotRepository,validateCloudConnection} from './supabase-rest.js';
export const PRODUCT_SCHEMAS=['catalogo','public','sistema'];
export const RELATIONAL_SCHEMA_KEY='sg_suite_relational_products_schema_081';
export function getRelationalConnection(store=globalThis.localStorage){
  const raw=JSON.parse(store.getItem(CLOUD_CONFIG_KEY)||'null');
  if(!raw)throw new Error('Guarda primero la URL y la clave pública en Ajustes → Base de datos.');
  return validateCloudConnection(raw);
}
export class SupabaseRelationalRepository {
  constructor(config,{fetchImpl,sessionStore,productSchema='catalogo'}={}){
    if(!PRODUCT_SCHEMAS.includes(productSchema))throw new Error('Esquema de Productos no permitido.');
    this.productSchema=productSchema;
    this.client=new SupabaseSnapshotRepository(config,{...(fetchImpl?{fetchImpl}:{}),...(sessionStore?{sessionStore}:{})});
  }
  get authenticated(){return this.client.authenticated;}
  get email(){return this.client.email;}
  async list(schema,table){
    const rows=[];
    for(let offset=0;offset<10000;offset+=500){
      const batch=await this.client.request(`/rest/v1/${encodeURIComponent(table)}?select=*&order=ID.asc&limit=500&offset=${offset}`,
        {authorized:true,headers:{'Accept-Profile':schema}});
      if(!Array.isArray(batch))throw new Error(`Respuesta no válida para ${schema}.${table}.`);
      rows.push(...batch);if(batch.length<500)return rows;
    }
    throw new Error(`Demasiados registros en ${schema}.${table}; divide la importación por lotes.`);
  }
  async readAll(){
    if(!this.authenticated)throw new Error('Inicia sesión en Supabase desde Ajustes antes de consultar las tablas.');
    const [products,types,seasons,merchandise,supplies,settings]=await Promise.all([
      this.list(this.productSchema,'Productos'),this.list('sistema','TipoProducto'),this.list('sistema','Temporada'),
      this.list('sistema','TipoMercancia'),this.list('catalogo','Insumos'),this.list('sistema','Configuracion')
    ]);
    return {products,types,seasons,merchandise,supplies,settings};
  }
  async update(schema,table,id,values,baseline={}){
    if(!Number.isSafeInteger(Number(id))||Number(id)<=0)throw new Error('ID remoto inválido.');
    const guard=Object.entries(baseline).map(([col,val])=>`&${encodeURIComponent(col)}=${val==null?'is.null':`eq.${encodeURIComponent(val)}`}`).join('');
    const path=`/rest/v1/${encodeURIComponent(table)}?ID=eq.${Number(id)}${guard}`;
    const result=await this.client.request(path,{method:'PATCH',authorized:true,body:values,
      headers:{'Content-Profile':schema,Prefer:'return=representation'}});
    if(!Array.isArray(result)||result.length!==1)throw new Error(`CONFLICTO: ${table} #${id} cambió o no tienes permisos. Vuelve a importar antes de intentar guardar.`);
    return result[0];
  }
  async create(schema,table,values){
    const result=await this.client.request(`/rest/v1/${encodeURIComponent(table)}?select=*`,{method:'POST',authorized:true,body:values,
      headers:{'Content-Profile':schema,Prefer:'return=representation'}});
    if(!Array.isArray(result)||result.length!==1||!Number.isInteger(Number(result[0].ID)))throw new Error(`No se confirmó el alta en ${table}.`);
    return result[0];
  }
}
