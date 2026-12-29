// Infraestructura REST para las tablas YA existentes del usuario.
// No incorpora credenciales secretas ni crea tablas en la aplicación.
import {SupabaseSnapshotRepository} from './supabase-rest.js';
import {getConfiguredConnection,validateTableSchemas} from './connection-config.js';
export function getRelationalConnection(){
  return getConfiguredConnection();
}
export class SupabaseRelationalRepository {
  constructor(config,{fetchImpl,sessionStore,schemas,productSchema}={}){
    this.schemas=validateTableSchemas({...((productSchema===undefined)?{}:{productos:productSchema}),...(schemas||{})});
    this.productSchema=this.schemas.productos; // Alias de compatibilidad con la v0.8.2.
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
    if(!this.authenticated)throw new Error('Inicia sesión para consultar los catálogos.');
    const [products,types,seasons,merchandise,supplies,settings]=await Promise.all([
      this.list(this.schemas.productos,'Productos'),this.list(this.schemas.tipoProducto,'TipoProducto'),this.list(this.schemas.temporada,'Temporada'),
      this.list(this.schemas.tipoMercancia,'TipoMercancia'),this.list(this.schemas.insumos,'Insumos'),this.list(this.schemas.configuracion,'Configuracion')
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
  async delete(schema,table,id,baseline={}){
    if(!Number.isSafeInteger(Number(id))||Number(id)<=0)throw new Error('ID remoto inválido.');
    const guard=Object.entries(baseline).map(([col,val])=>`&${encodeURIComponent(col)}=${val==null?'is.null':`eq.${encodeURIComponent(val)}`}`).join('');
    const rows=await this.client.request(`/rest/v1/${encodeURIComponent(table)}?ID=eq.${Number(id)}${guard}`,{
      method:'DELETE',authorized:true,headers:{'Content-Profile':schema,Prefer:'return=representation'}});
    if(!Array.isArray(rows)||rows.length!==1)throw new Error(`No se eliminó ${table} #${id}. Revisa permisos y asociaciones.`);
    return rows[0];
  }
  static masterNames=Object.freeze({tipoProducto:'TipoProducto',tipoMercancia:'TipoMercancia',temporada:'Temporada'});
  masterTable(kind){
    const table=SupabaseRelationalRepository.masterNames[kind];
    if(!table)throw new Error('Catálogo maestro desconocido.');
    return {schema:this.schemas[kind],table};
  }
  createMaster(kind,values){const {schema,table}=this.masterTable(kind);return this.create(schema,table,values);}
  updateMaster(kind,id,values,baseline){const {schema,table}=this.masterTable(kind);return this.update(schema,table,id,values,baseline);}
  deleteMaster(kind,id,baseline){const {schema,table}=this.masterTable(kind);return this.delete(schema,table,id,baseline);}
  deleteSupply(id,baseline){return this.delete(this.schemas.insumos,'Insumos',id,baseline);}
  // Operaciones semánticas para que Application no conozca esquemas PostgreSQL.
  updateProduct(id,values,baseline){return this.update(this.schemas.productos,'Productos',id,values,baseline);}
  createProduct(values){return this.create(this.schemas.productos,'Productos',values);}
  updateSupply(id,values,baseline){return this.update(this.schemas.insumos,'Insumos',id,values,baseline);}
  createSupply(values){return this.create(this.schemas.insumos,'Insumos',values);}
  updateSetting(id,values,baseline){return this.update(this.schemas.configuracion,'Configuracion',id,values,baseline);}
}
