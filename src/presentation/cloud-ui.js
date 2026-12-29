import {createCloudSyncService} from '../application/cloud-sync-service.js';
import {SupabaseSnapshotRepository} from '../infrastructure/supabase-rest.js';
import {getConfiguredConnection,getConnectionStatus} from '../infrastructure/connection-config.js';

// Respaldos opcionales. La autenticación se realiza una sola vez en auth-ui.
export function initCloudUI({getLocalBackup,applyRemoteBackup,saveSafetyBackup,toast,afterRestore}){
  const el=id=>document.getElementById(id);
  let service=null,busy=false;
  const setMessage=text=>el('cloud-message').textContent=text;
  const update=()=>{
    const signed=!!service?.authenticated;
    el('cloud-identity').textContent=signed?`Sesión: ${service.email}`:'Sin sesión iniciada';
    ['cloud-upload','cloud-download','cloud-check'].forEach(id=>el(id).disabled=busy||!signed);
  };
  function refreshSession(){
    try{
      service=createCloudSyncService({repository:new SupabaseSnapshotRepository(getConfiguredConnection()),getLocalBackup,applyRemoteBackup,saveSafetyBackup});
      const status=getConnectionStatus();
      el('cloud-config-status').textContent=`Proyecto configurado: ${status.url} · Esquemas: ${[...new Set(Object.values(status.schemas))].join(', ')}`;
      setMessage('Respaldos en la nube disponibles para la sesión activa.');
    }catch(error){service=null;setMessage(error.message);}
    update();
  }
  async function run(fn){busy=true;update();try{await fn();}catch(error){setMessage(error.message);}finally{busy=false;update();}}
  el('cloud-check').onclick=()=>run(async()=>{
    const info=await service.inspect();
    setMessage(info?`Respaldo remoto · Revisión ${info.revision} · ${new Date(info.updatedAt).toLocaleString('es-MX')}`:'No existe respaldo remoto.');
  });
  el('cloud-upload').onclick=()=>run(async()=>{
    if(!confirm('¿Subir un respaldo completo de ESTE navegador? No modifica las tablas operativas.'))return;
    const info=await service.upload();setMessage(`Respaldo guardado (revisión ${info.revision}).`);toast('Respaldo remoto guardado.');
  });
  el('cloud-download').onclick=()=>run(async()=>{
    if(!confirm('¿Restaurar respaldo? Las ventas y lealtad locales serán reemplazadas. Los catálogos operativos volverán a cargarse desde PostgreSQL.'))return;
    const info=await service.download();await afterRestore?.();
    setMessage(`Respaldo restaurado (revisión ${info.revision}); catálogo actualizado desde PostgreSQL.`);toast('Respaldo restaurado.');
  });
  refreshSession();
  return {refreshSession};
}
