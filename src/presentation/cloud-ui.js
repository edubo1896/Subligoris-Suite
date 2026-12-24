import {createCloudSyncService} from '../application/cloud-sync-service.js';
import {CLOUD_CONFIG_KEY,validateCloudConnection,SupabaseSnapshotRepository} from '../infrastructure/supabase-rest.js';

// Presentación de la conexión opcional. No toca datos sin confirmación explícita.
export function initCloudUI({getLocalBackup,applyRemoteBackup,saveSafetyBackup,toast}){
  const el=id=>document.getElementById(id);
  let service=null;
  const buttons=['cloud-login','cloud-upload','cloud-download','cloud-check','cloud-logout','cloud-save-config'];
  const setMessage=(text)=>{el('cloud-message').textContent=text;};
  const busy=state=>buttons.forEach(id=>{el(id).disabled=state;});
  const update=()=>{
    const signed=Boolean(service?.authenticated);
    el('cloud-identity').textContent=signed?`Sesión: ${service.email}`:'Sin sesión iniciada';
    ['cloud-upload','cloud-download','cloud-check','cloud-logout'].forEach(id=>{el(id).disabled=!signed;});
    el('cloud-login').disabled=signed;
    el('cloud-email').disabled=signed;
    el('cloud-password').disabled=signed;
  };
  const makeService=config=>createCloudSyncService({repository:new SupabaseSnapshotRepository(config),getLocalBackup,applyRemoteBackup,saveSafetyBackup});
  try{
    const cached=JSON.parse(localStorage.getItem(CLOUD_CONFIG_KEY)||'null');
    if(cached){const config=validateCloudConnection(cached);el('cloud-url').value=config.url;el('cloud-key').value=config.key;service=makeService(config);}
  }catch{setMessage('La configuración previa no es válida. Vuelve a capturar los datos del proyecto.');}
  update();
  el('cloud-save-config').addEventListener('click',()=>{
    try{
      const config=validateCloudConnection({url:el('cloud-url').value,key:el('cloud-key').value});
      service?.logout();
      localStorage.setItem(CLOUD_CONFIG_KEY,JSON.stringify(config));
      service=makeService(config);
      el('cloud-password').value='';
      setMessage('Conexión pública configurada. Inicia sesión con tu usuario de Supabase Auth.');
      update();toast('Configuración de base de datos guardada.');
    }catch(error){setMessage(error.message);}
  });
  async function run(action){
    busy(true);
    try{await action();}
    catch(error){setMessage(error.message);}
    finally{busy(false);update();}
  }
  el('cloud-login-form').addEventListener('submit',e=>{e.preventDefault();run(async()=>{
    if(!service)throw new Error('Primero guarda la URL y la clave pública del proyecto.');
    await service.login(el('cloud-email').value,el('cloud-password').value);
    el('cloud-password').value='';
    setMessage(`Conectado: ${service.email}. Los datos todavía están guardados en este navegador. Consulta la nube para conocer su estado.`);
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
