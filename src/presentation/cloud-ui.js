import {createCloudSyncService} from '../application/cloud-sync-service.js';
import {SupabaseSnapshotRepository} from '../infrastructure/supabase-rest.js';
import {getConfiguredConnection,getConnectionStatus} from '../infrastructure/connection-config.js';

// Presentación: autenticación de usuario, no captura ni almacenamiento de configuración.
export function initCloudUI({getLocalBackup,applyRemoteBackup,saveSafetyBackup,toast}){
  const el=id=>document.getElementById(id);
  let service=null;
  const buttons=['cloud-login','cloud-upload','cloud-download','cloud-check','cloud-logout'];
  const clearDetail=()=>{el('cloud-error-details').hidden=true;el('cloud-error-details').open=false;el('cloud-error-text').textContent='';};
  const setMessage=text=>{el('cloud-message').textContent=text;clearDetail();};
  const showDetail=error=>{
    const details=error?.diagnostic;
    const lines=details?[
      `Categoría: ${details.category||'No identificada'}`,
      `Operación: ${details.method||'—'} ${details.endpoint||'—'}`,
      ...(details.httpStatus?[`HTTP: ${details.httpStatus}`]:[]),
      ...(details.errorCode?[`Código de Supabase: ${details.errorCode}`]:[]),
      ...(details.serverMessage?[`Respuesta de Supabase: ${details.serverMessage}`]:[]),
      ...(details.browserError?[`Error del navegador: ${details.browserError}`]:[]),
      `Qué revisar: ${details.recommendation||'Consulta la consola del navegador.'}`
    ]:[`Error: ${error?.name||'Error'} — ${error?.message||'Sin detalle'}`];
    el('cloud-error-text').textContent=lines.join('\n');
    el('cloud-error-details').hidden=false;
  };
  const busy=state=>buttons.forEach(id=>{el(id).disabled=state;});
  const update=()=>{
    const signed=Boolean(service?.authenticated);
    el('cloud-identity').textContent=signed?`Sesión: ${service.email}`:'Sin sesión iniciada';
    ['cloud-upload','cloud-download','cloud-check','cloud-logout'].forEach(id=>{el(id).disabled=!signed;});
    el('cloud-login').disabled=signed||!service;
    el('cloud-email').disabled=signed||!service;
    el('cloud-password').disabled=signed||!service;
  };
  try{
    const config=getConfiguredConnection();
    const status=getConnectionStatus();
    service=createCloudSyncService({repository:new SupabaseSnapshotRepository(config),getLocalBackup,applyRemoteBackup,saveSafetyBackup});
    el('cloud-config-status').textContent=`Proyecto configurado: ${status.url} · Esquemas operativos: ${[...new Set(Object.values(status.schemas))].join(', ')}`;
    setMessage('Conexión cargada desde config.js. Inicia sesión con Supabase Auth para operar.');
  }catch(error){
    el('cloud-config-status').textContent='Conexión no configurada';
    setMessage(error.message);
  }
  update();
  async function run(action){
    busy(true);
    try{await action();}
    catch(error){setMessage(error.message);showDetail(error);}
    finally{busy(false);update();}
  }
  el('cloud-login-form').addEventListener('submit',e=>{e.preventDefault();run(async()=>{
    if(!service)throw new Error('Configura la conexión en config.js y recarga la aplicación.');
    await service.login(el('cloud-email').value,el('cloud-password').value);
    el('cloud-password').value='';
    setMessage(`Conectado: ${service.email}. Consulta la nube para conocer su estado.`);
    toast('Sesión de Supabase iniciada.');
  });});
  el('cloud-check').addEventListener('click',()=>run(async()=>{
    const info=await service.inspect();
    setMessage(info?`Existe respaldo remoto · Revisión ${info.revision} · Última actualización ${new Date(info.updatedAt).toLocaleString('es-MX')}. Para reemplazarlo, descárgalo primero.`:'No existe respaldo remoto. Puedes subir los datos de este navegador.');
  }));
  el('cloud-upload').addEventListener('click',()=>run(async()=>{
    if(!confirm('¿Subir el catálogo, ventas, configuración y lealtad de ESTE navegador a la base de datos? No se eliminará la copia local. Los cambios NO se sincronizarán automáticamente.'))return;
    const info=await service.upload();
    setMessage(`Respaldo guardado en PostgreSQL. Revisión ${info.revision} · ${new Date(info.updatedAt).toLocaleString('es-MX')}.`);
    toast('Respaldo subido a Supabase.');
  }));
  el('cloud-download').addEventListener('click',()=>run(async()=>{
    if(!confirm('¿REEMPLAZAR todos los datos de este navegador por los que están en la nube? Se descargará antes un JSON de seguridad local.'))return;
    const info=await service.download();
    setMessage(`Datos restaurados desde PostgreSQL (revisión ${info.revision}). Antes del reemplazo se descargó un respaldo local de seguridad.`);
    toast('Datos de la nube cargados en SubliGoris.');
  }));
  el('cloud-logout').addEventListener('click',()=>{
    service?.logout();el('cloud-password').value='';
    setMessage('Sesión cerrada. Los datos guardados en este navegador permanecen disponibles.');
    update();
  });
  document.addEventListener('subligoris:tab',event=>{if(event.detail==='ajustes')update();});
}
