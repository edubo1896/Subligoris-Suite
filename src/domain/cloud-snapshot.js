// Validación pura de respaldos en la nube. No conoce HTTP, DOM ni localStorage.
export const CLOUD_SCHEMA_VERSION = 1;
export function validateCloudBackup(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('El respaldo remoto no es un objeto válido.');
  const validEntries=(list,check)=>Array.isArray(list)&&list.every(check);
  if(!validEntries(raw.products,x=>x&&typeof x.id==='string'&&typeof x.name==='string'))throw new Error('El respaldo remoto no contiene productos válidos.');
  if(!validEntries(raw.types,x=>x&&typeof x.id==='string'&&typeof x.name==='string'))throw new Error('El respaldo remoto no contiene tipos válidos.');
  if(!validEntries(raw.seasons,x=>x&&typeof x.id==='string'&&typeof x.name==='string'))throw new Error('El respaldo remoto no contiene temporadas válidas.');
  if(!validEntries(raw.merchandise,x=>x&&typeof x.id==='string'&&typeof x.name==='string'))throw new Error('El respaldo remoto no contiene mercancías válidas.');
  if(!raw.config||typeof raw.config!=='object'||Array.isArray(raw.config))throw new Error('El respaldo remoto no contiene configuración válida.');
  if(!raw.sales||!validEntries(raw.sales.records,x=>x&&typeof x.id==='string'&&typeof x.client==='string'&&Array.isArray(x.lines)))throw new Error('El respaldo remoto no contiene ventas válidas.');
  if(!raw.loyalty||!Array.isArray(raw.loyalty.customers)||!Array.isArray(raw.loyalty.rewards)||!Array.isArray(raw.loyalty.movements))throw new Error('El respaldo remoto no contiene lealtad válida.');
  return raw;
}
export function packCloudSnapshot(backup){
  validateCloudBackup(backup);
  return {cloudSchemaVersion:CLOUD_SCHEMA_VERSION,createdAt:new Date().toISOString(),backup:JSON.parse(JSON.stringify(backup))};
}
export function unpackCloudSnapshot(payload){
  if(!payload||payload.cloudSchemaVersion!==CLOUD_SCHEMA_VERSION||!payload.backup)throw new Error('El formato del respaldo en nube no es compatible con esta versión.');
  return JSON.parse(JSON.stringify(validateCloudBackup(payload.backup)));
}
