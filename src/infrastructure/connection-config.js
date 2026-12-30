// Infraestructura: única fuente de conexión y esquemas; nunca formulario/localStorage.
import {validateCloudConnection} from './supabase-rest.js';

export const DEFAULT_TABLE_SCHEMAS=Object.freeze({
  productos:'catalogo',
  insumos:'catalogo',
  tipoProducto:'sistema',
  tipoMercancia:'sistema',
  temporada:'sistema',
  configuracion:'sistema',
  cliente:'negocio',
  venta:'negocio',
  partidasVenta:'negocio',
  estatusPago:'sistema',
  estatusVenta:'sistema'
});

const IDENTIFIER=/^[a-z_][a-z0-9_]*$/;

export function validateTableSchemas(raw={}){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('supabase.schemas debe ser un objeto con un esquema por tabla en config.js.');
  const keys=Object.keys(DEFAULT_TABLE_SCHEMAS);
  for(const key of Object.keys(raw))if(!keys.includes(key))throw new Error(`Clave de esquema «${key}» desconocida en config.js. Revisa el nombre de la tabla.`);
  const result={};
  for(const key of keys){
    const candidate=raw[key]??DEFAULT_TABLE_SCHEMAS[key];
    if(typeof candidate!=='string'||!IDENTIFIER.test(candidate.trim()))
      throw new Error(`Esquema inválido para ${key}: utiliza un único nombre sin comas (ejemplo: catalogo o sistema) en config.js.`);
    result[key]=candidate.trim();
  }
  return Object.freeze(result);
}

export function getConfiguredConnection(source=globalThis.SUBLIGORIS_CONFIG){
  const raw=source?.supabase;
  if(!raw?.url||!raw?.publishableKey){
    throw new Error('Falta configurar Supabase en config.js: completa supabase.url y supabase.publishableKey.');
  }
  return validateCloudConnection({url:raw.url,key:raw.publishableKey});
}

export function getConfiguredSchemas(source=globalThis.SUBLIGORIS_CONFIG){
  const raw=source?.supabase||{};
  if(Object.prototype.hasOwnProperty.call(raw,'schemas') && (!raw.schemas||typeof raw.schemas!=='object'||Array.isArray(raw.schemas)))
    throw new Error('supabase.schemas debe ser un objeto con una propiedad por tabla en config.js.');
  // Compatibilidad con el archivo anterior v0.8.2 (productsSchema).
  // Si existe "schemas.productos", tiene prioridad sobre productsSchema.
  const legacy=raw.productsSchema==null?{}:{productos:raw.productsSchema};
  return validateTableSchemas({...legacy,...(raw.schemas??{})});
}

export function getConfiguredProductsSchema(source=globalThis.SUBLIGORIS_CONFIG){
  return getConfiguredSchemas(source).productos;
}

export function getConnectionStatus(source=globalThis.SUBLIGORIS_CONFIG){
  return {url:getConfiguredConnection(source).url,schemas:getConfiguredSchemas(source)}; // Nunca mostrar la clave.
}
