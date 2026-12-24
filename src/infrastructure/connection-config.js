// Adaptador de infraestructura: única fuente de configuración de conexión.
// Se obtiene de config.js (estático) y NUNCA de un formulario ni de localStorage.
import {validateCloudConnection} from './supabase-rest.js';

const ALLOWED_PRODUCT_SCHEMAS=['catalogo','public','sistema'];

export function getConfiguredConnection(source=globalThis.SUBLIGORIS_CONFIG){
  const raw=source?.supabase;
  if(!raw?.url||!raw?.publishableKey){
    throw new Error('Falta configurar Supabase en config.js: completa supabase.url y supabase.publishableKey.');
  }
  return validateCloudConnection({url:raw.url,key:raw.publishableKey});
}

export function getConfiguredProductsSchema(source=globalThis.SUBLIGORIS_CONFIG){
  const schema=String(source?.supabase?.productsSchema||'catalogo').trim();
  if(!ALLOWED_PRODUCT_SCHEMAS.includes(schema))throw new Error('productsSchema debe ser catalogo, public o sistema en config.js.');
  return schema;
}

export function getConnectionStatus(source=globalThis.SUBLIGORIS_CONFIG){
  const connection=getConfiguredConnection(source);
  const schema=getConfiguredProductsSchema(source);
  return {url:connection.url,productsSchema:schema}; // Nunca regresa la clave en la interfaz.
}
