import test from 'node:test';
import assert from 'node:assert/strict';
import {getConfiguredConnection,getConfiguredProductsSchema,getConnectionStatus} from '../src/infrastructure/connection-config.js';
import {getRelationalConnection} from '../src/infrastructure/supabase-relational-rest.js';
const source={supabase:{url:'https://demo-proyecto.supabase.co/',publishableKey:'sb_publishable_una_clave_publica',productsSchema:'sistema'}};

test('Conexión única procede del archivo y nunca de localStorage',()=>{
  const value=getConfiguredConnection(source);
  assert.deepEqual(value,{url:'https://demo-proyecto.supabase.co',key:'sb_publishable_una_clave_publica'});
  assert.equal(getConfiguredProductsSchema(source),'sistema');
  assert.deepEqual(getConnectionStatus(source),{url:value.url,productsSchema:'sistema'});
  const old=globalThis.SUBLIGORIS_CONFIG;
  try{
    globalThis.SUBLIGORIS_CONFIG=source;
    assert.deepEqual(getRelationalConnection(),value);
  }finally{globalThis.SUBLIGORIS_CONFIG=old;}
});

test('Configuración incompleta muestra error sin recurrir a capturas de interfaz',()=>{
  assert.throws(()=>getConfiguredConnection({supabase:{url:'',publishableKey:''}}),/config.js/);
  assert.throws(()=>getConfiguredConnection(),/config.js/);
});

test('Esquema inválido y credenciales secretas se rechazan incluso desde config.js',()=>{
  assert.throws(()=>getConfiguredProductsSchema({supabase:{productsSchema:'inventado'}}),/productsSchema/);
  assert.throws(()=>getConfiguredConnection({supabase:{...source.supabase,publishableKey:'sb_secret_no_debe_exponerse'}}),/clave pública/);
  assert.throws(()=>getConfiguredConnection({supabase:{...source.supabase,url:'http://inseguro.supabase.co'}}),/https/);
});
