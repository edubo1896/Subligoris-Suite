import test from 'node:test';
import assert from 'node:assert/strict';
import {getConfiguredConnection,getConfiguredSchemas,getConfiguredProductsSchema,getConnectionStatus,validateTableSchemas,DEFAULT_TABLE_SCHEMAS} from '../src/infrastructure/connection-config.js';
import {getRelationalConnection} from '../src/infrastructure/supabase-relational-rest.js';
const source={supabase:{url:'https://demo-proyecto.supabase.co/',publishableKey:'sb_publishable_una_clave_publica',schemas:{
  productos:'public',insumos:'insumos_3d',tipoProducto:'sistema',tipoMercancia:'sistema',temporada:'sistema',configuracion:'ajustes'
}}};

test('config.js define un esquema independiente por tabla sin localStorage',()=>{
  const value=getConfiguredConnection(source);
  assert.deepEqual(value,{url:'https://demo-proyecto.supabase.co',key:'sb_publishable_una_clave_publica'});
  const schemas=getConfiguredSchemas(source);
  assert.deepEqual(schemas,{productos:'public',insumos:'insumos_3d',tipoProducto:'sistema',tipoMercancia:'sistema',temporada:'sistema',configuracion:'ajustes'});
  assert.equal(getConfiguredProductsSchema(source),'public');
  assert.deepEqual(getConnectionStatus(source),{url:value.url,schemas});
  assert.equal(Object.isFrozen(schemas),true);
  const old=globalThis.SUBLIGORIS_CONFIG;
  try{globalThis.SUBLIGORIS_CONFIG=source;assert.deepEqual(getRelationalConnection(),value);}
  finally{globalThis.SUBLIGORIS_CONFIG=old;}
});

test('un archivo v0.8.2 con productsSchema sigue funcionando; la configuración nueva tiene prioridad',()=>{
  const legacy={supabase:{productsSchema:'sistema'}};
  assert.equal(getConfiguredSchemas(legacy).productos,'sistema');
  assert.equal(getConfiguredSchemas(legacy).insumos,'catalogo');
  const both={supabase:{productsSchema:'sistema',schemas:{productos:'catalogo'}}};
  assert.equal(getConfiguredProductsSchema(both),'catalogo');
  assert.deepEqual(getConfiguredSchemas({supabase:{}}),DEFAULT_TABLE_SCHEMAS);
});

test('Configuración incompleta muestra error sin recurrir a capturas de interfaz',()=>{
  assert.throws(()=>getConfiguredConnection({supabase:{url:'',publishableKey:''}}),/config.js/);
  assert.throws(()=>getConfiguredConnection(),/config.js/);
});

test('esquemas inválidos/comas/claves inexistentes y credenciales secretas se rechazan',()=>{
  assert.throws(()=>getConfiguredSchemas({supabase:{schemas:{productos:'catalogo,sistema'}}}),/sin comas/);
  assert.throws(()=>getConfiguredSchemas({supabase:{schemas:{insumos:'Otro Esquema'}}}),/sin comas/);
  assert.throws(()=>getConfiguredSchemas({supabase:{schemas:{temporada:'public;drop'}}}),/sin comas/);
  assert.throws(()=>getConfiguredSchemas({supabase:{schemas:{tiposProducto:'sistema'}}}),/desconocida/);
  assert.throws(()=>validateTableSchemas('catalogo'),/objeto/);
  assert.throws(()=>getConfiguredSchemas({supabase:{schemas:'catalogo,sistema'}}),/objeto/);
  assert.throws(()=>getConfiguredSchemas({supabase:{schemas:null}}),/objeto/);
  assert.throws(()=>getConfiguredConnection({supabase:{...source.supabase,publishableKey:'sb_secret_no_debe_exponerse'}}),/clave pública/);
  assert.throws(()=>getConfiguredConnection({supabase:{...source.supabase,url:'http://inseguro.supabase.co'}}),/https/);
});
