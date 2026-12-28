import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCloudBackup,packCloudSnapshot,unpackCloudSnapshot} from '../src/domain/cloud-snapshot.js';
import {createCloudSyncService} from '../src/application/cloud-sync-service.js';
import {validateCloudConnection,SupabaseSnapshotRepository} from '../src/infrastructure/supabase-rest.js';

const sampleBackup=()=>({schemaVersion:5,products:[{id:'p1',name:'Llavero'}],types:[{id:'t1',name:'Llaveros'}],seasons:[],merchandise:[{id:'m1',name:'3D'}],config:{filament:300},sales:{records:[]},loyalty:{customers:[],rewards:[],movements:[]}});
const config={url:'https://proyecto-demo.supabase.co',key:'sb_publishable_demo123'};
const memoryStore=()=>{const state=new Map();return {getItem:k=>state.get(k)||null,setItem:(k,v)=>state.set(k,v),removeItem:k=>state.delete(k)}};
const mockResponse=(value,status=200)=>({ok:status<400,status,async text(){return value===undefined?'':JSON.stringify(value)}});

test('Respaldo completo: valida y empaqueta sin mutar el original',()=>{
  const backup=sampleBackup(),payload=packCloudSnapshot(backup);
  payload.backup.products[0].name='Editado';
  assert.equal(backup.products[0].name,'Llavero');
  assert.equal(unpackCloudSnapshot(payload).products[0].name,'Editado');
});
test('Rechaza respaldo sin ventas o lealtad completos',()=>{
  for(const field of ['products','config','sales','loyalty']){const invalid=sampleBackup();delete invalid[field];assert.throws(()=>validateCloudBackup(invalid));}
  assert.throws(()=>unpackCloudSnapshot({cloudSchemaVersion:999,backup:sampleBackup()}));
});
test('Valida HTTPS de Supabase y bloquea service_role/secret',()=>{
  assert.deepEqual(validateCloudConnection(config),config);
  assert.throws(()=>validateCloudConnection({url:'http://proyecto-demo.supabase.co',key:config.key}));
  assert.throws(()=>validateCloudConnection({url:'https://evil.com',key:config.key}));
  assert.throws(()=>validateCloudConnection({...config,key:'sb_secret_PELIGRO'}));
  assert.throws(()=>validateCloudConnection({...config,key:'unacualquiera'}));
});
test('Primera carga en nube: revisión 0, después 1; el siguiente guardado usa revisión 1',async()=>{
  const calls=[];let revision=0;
  const repo={email:'yo@ejemplo.com',authenticated:true,async getSnapshot(){return null},async saveSnapshot(payload,expected){calls.push({payload,expected});revision++;return {revision,updatedAt:'2026-12-23T12:00:00Z'}}};
  const svc=createCloudSyncService({repository:repo,getLocalBackup:sampleBackup,applyRemoteBackup:()=>{},saveSafetyBackup:()=>{}});
  await svc.upload();await svc.upload();
  assert.deepEqual(calls.map(c=>c.expected),[0,1]);assert.equal(svc.knownRevision,2);
});
test('Si ya hay respaldo remoto, prohíbe subir sin descargar primero',async()=>{
  const repo={authenticated:true,async getSnapshot(){return {revision:4,payload:packCloudSnapshot(sampleBackup())}},async saveSnapshot(){throw new Error('No debió guardar')}};
  const svc=createCloudSyncService({repository:repo,getLocalBackup:sampleBackup,applyRemoteBackup:()=>{},saveSafetyBackup:()=>{}});
  await assert.rejects(()=>svc.upload(),/descárgala/);
  assert.equal(svc.knownRevision,null);
});
test('Descarga crea respaldo preventivo antes de reemplazar los datos',async()=>{
  const calls=[];
  const repo={authenticated:true,async getSnapshot(){return {revision:4,updatedAt:'2026-12-23T12:00:00Z',payload:packCloudSnapshot(sampleBackup())}}};
  const svc=createCloudSyncService({repository:repo,getLocalBackup:sampleBackup,
    saveSafetyBackup:()=>calls.push('seguridad'),applyRemoteBackup:()=>calls.push('restaurar')});
  await svc.download();assert.deepEqual(calls,['seguridad','restaurar']);assert.equal(svc.knownRevision,4);
});
test('Si falla el respaldo preventivo, no se restaura el remoto',async()=>{
  let restored=false;
  const repo={authenticated:true,async getSnapshot(){return {revision:3,payload:packCloudSnapshot(sampleBackup())}}};
  const svc=createCloudSyncService({repository:repo,getLocalBackup:sampleBackup,saveSafetyBackup:()=>{throw new Error('sin espacio')},applyRemoteBackup:()=>{restored=true}});
  await assert.rejects(()=>svc.download(),/sin espacio/);assert.equal(restored,false);
});
test('REST: login usa grant_type=password, no persiste contraseña, y lee con token',async()=>{
  const recorded=[],store=memoryStore();
  const fetchImpl=async(url,opts)=>{
    recorded.push({url,opts});
    if(url.includes('/auth/v1/token?'))return mockResponse({access_token:'jwt-demo',refresh_token:'refresh-demo',expires_in:3600,user:{id:'user-123',email:'yo@ejemplo.com'}});
    if(url.includes('/rest/v1/suite_snapshots?'))return mockResponse([{revision:3,payload:packCloudSnapshot(sampleBackup()),updated_at:'2026-12-23T12:00:00Z'}]);
    return mockResponse({},404);
  };
  const repo=new SupabaseSnapshotRepository(config,{fetchImpl,sessionStore:store});
  await repo.login('yo@ejemplo.com','secreto-temporal');
  const cloud=await repo.getSnapshot();
  assert.equal(cloud.revision,3);
  assert.equal(recorded[1].opts.headers.Authorization,'Bearer jwt-demo');
  assert.equal(store.getItem('sg_suite_cloud_session_08').includes('secreto-temporal'),false);
  assert.equal(repo.email,'yo@ejemplo.com');
  repo.logout();assert.equal(store.getItem('sg_suite_cloud_session_08'),null);
});
test('REST RPC transmite número de revisión esperado y respaldo completo',async()=>{
  let sent=null;const store=memoryStore();
  const fetchImpl=async(url,opts)=>{
    if(url.includes('/auth/'))return mockResponse({access_token:'x',refresh_token:'y',expires_in:3600,user:{id:'one',email:'a@b.com'}});
    sent={url,opts};return mockResponse([{revision:7,updated_at:'2026-12-23T12:00:00Z'}]);
  };
  const repo=new SupabaseSnapshotRepository(config,{fetchImpl,sessionStore:store});await repo.login('a@b.com','clave');
  const result=await repo.saveSnapshot(packCloudSnapshot(sampleBackup()),6);
  assert.equal(result.revision,7);assert.ok(sent.url.endsWith('/rpc/write_suite_snapshot'));
  assert.equal(JSON.parse(sent.opts.body).p_expected_revision,6);
});
test('Detecta conflicto de revisión de PostgreSQL y no lo oculta',async()=>{
  const fetchImpl=async(url)=>url.includes('/auth/')?mockResponse({access_token:'x',refresh_token:'y',expires_in:3600,user:{id:'one',email:'a@b.com'}}):mockResponse({message:'CONFLICTO_REVISION'},400);
  const repo=new SupabaseSnapshotRepository(config,{fetchImpl,sessionStore:memoryStore()});await repo.login('a@b.com','clave');
  await assert.rejects(()=>repo.saveSnapshot(packCloudSnapshot(sampleBackup()),5),/CONFLICTO_REVISION/);
});

test('Diagnóstico de fallo de fetch: conserva causa técnica y oculta credenciales',async()=>{
  const repo=new SupabaseSnapshotRepository(config,{fetchImpl:async()=>{throw new TypeError('Failed to fetch')},sessionStore:memoryStore()});
  await assert.rejects(()=>repo.login('test@ejemplo.com','clave-no-mostrar'),error=>{
    assert.equal(error.diagnostic?.category,'NETWORK');
    assert.equal(error.diagnostic?.method,'POST');
    assert.equal(error.diagnostic?.endpoint,'/auth/v1/token');
    assert.match(error.diagnostic?.browserError,/TypeError: Failed to fetch/);
    assert.doesNotMatch(JSON.stringify(error.diagnostic),/clave-no-mostrar/);
    assert.doesNotMatch(JSON.stringify(error.diagnostic),/sb_publishable_demo123/);
    return true;
  });
});

test('Diagnóstico de error HTTP Auth: muestra estado, código y respuesta',async()=>{
  const repo=new SupabaseSnapshotRepository(config,{fetchImpl:async()=>mockResponse({code:'invalid_credentials',error_code:'invalid_credentials',message:'Invalid login credentials'},400),sessionStore:memoryStore()});
  await assert.rejects(()=>repo.login('test@ejemplo.com','clave-no-mostrar'),error=>{
    assert.equal(error.diagnostic?.category,'HTTP');
    assert.equal(error.diagnostic?.httpStatus,400);
    assert.equal(error.diagnostic?.errorCode,'invalid_credentials');
    assert.match(error.message,/HTTP 400/);
    assert.doesNotMatch(JSON.stringify(error.diagnostic),/clave-no-mostrar/);
    return true;
  });
});

test('Respuesta HTML inesperada: reporta el HTTP sin mostrar la respuesta completa',async()=>{
  const repo=new SupabaseSnapshotRepository(config,{fetchImpl:async()=>({ok:false,status:502,text:async()=>'<html>502 Bad Gateway</html>'}),sessionStore:memoryStore()});
  await assert.rejects(()=>repo.login('test@ejemplo.com','clave-no-mostrar'),error=>{
    assert.equal(error.diagnostic?.category,'UNREADABLE_RESPONSE');
    assert.equal(error.diagnostic?.httpStatus,502);
    assert.doesNotMatch(JSON.stringify(error.diagnostic),/<html>/);
    return true;
  });
});


test('REST: conserva contexto global para fetch nativo del navegador (evita Illegal invocation)',async()=>{
  const events=[];
  async function browserLikeFetch(url,opts){
    if(this!==globalThis)throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
    events.push({url,opts});
    if(url.includes('/auth/v1/token'))return mockResponse({access_token:'jwt-ok',refresh_token:'refresh-ok',expires_in:3600,user:{id:'123',email:'demo@ejemplo.com'}});
    return mockResponse([],200);
  }
  const repo=new SupabaseSnapshotRepository(config,{fetchImpl:browserLikeFetch,sessionStore:memoryStore()});
  await repo.login('demo@ejemplo.com','clave');
  await repo.getSnapshot();
  assert.equal(events.length,2);
  assert.ok(repo.authenticated);
  assert.equal(events[0].opts.method,'POST');
  assert.equal(events[1].opts.headers.Authorization,'Bearer jwt-ok');
});
