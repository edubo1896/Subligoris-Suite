import {getRelationalConnection,RELATIONAL_SCHEMA_KEY,SupabaseRelationalRepository} from '../infrastructure/supabase-relational-rest.js';
import {createRelationalSyncService} from '../application/relational-sync-service.js';

// Presentación exclusiva: no contiene reglas financieras ni SQL.
export function initRelationalUI({getLocal,applyImported,saveSafetyBackup,saveCatalog,toast}){
  const el=id=>document.getElementById(id);
  const ids=['rel-check','rel-import','rel-plan','rel-publish'];
  let busy=false,service=null,connectedKey='';
  const say=message=>{el('rel-message').textContent=message;};
  const update=()=>{ids.forEach(id=>{el(id).disabled=busy;});};
  try{el('rel-products-schema').value=localStorage.getItem(RELATIONAL_SCHEMA_KEY)||'catalogo';}catch{}
  const currentService=()=>{
    const config=getRelationalConnection();
    const productSchema=el('rel-products-schema').value;
    const key=`${config.url}|${config.key}|${productSchema}`;
    if(!service||key!==connectedKey){
      const repository=new SupabaseRelationalRepository(config,{productSchema});
      if(!repository.authenticated)throw new Error('Inicia sesión arriba en «Base de datos · Supabase PostgreSQL» y vuelve a intentar.');
      service=createRelationalSyncService(repository,{getLocal,applyImported,saveSafetyBackup});
      connectedKey=key;
    }
    return service;
  };
  el('rel-products-schema').addEventListener('change',()=>{
    connectedKey='';service=null;
    localStorage.setItem(RELATIONAL_SCHEMA_KEY,el('rel-products-schema').value);
    say('Cambiaste el esquema de Productos. Comprueba las tablas y vuelve a importarlas antes de publicar.');
  });
  async function action(callback){
    busy=true;update();
    try{await callback();}catch(error){say(`No se completó la operación: ${error.message}`);}finally{busy=false;update();}
  }
  el('rel-check').onclick=()=>action(async()=>{
    const r=await currentService().inspect();
    say(`Conexión correcta: ${r.products} productos, ${r.supplies} insumos, ${r.settings} configuraciones, ${r.types} tipos de producto, ${r.seasons} temporadas y ${r.merchandise} tipos de mercancía. Aún no se importó nada.`);
  });
  el('rel-import').onclick=()=>action(async()=>{
    if(!confirm('¿Leer Productos, Insumos y Configuración desde Supabase e incorporarlos a este navegador? Se descargará primero un JSON local de seguridad. NO se borrarán las ventas, los sellos ni los productos que solo existan localmente.'))return;
    const result=await currentService().importFromDatabase();
    say(`Importación completada: ${result.remote} productos remotos; ${result.added} incorporados, ${result.updated} vinculados o actualizados. Configuración e insumos actualizados. Los registros locales que no estaban en la nube se conservaron.`);
    toast('Tablas de Supabase importadas al catálogo y cotizador.');
  });
  el('rel-plan').onclick=()=>action(async()=>{
    const p=currentService().plan();
    say(p.count?`Pendientes para publicar: ${p.productsUpdated.length} productos modificados, ${p.productsCreated.length} productos nuevos, ${p.suppliesUpdated.length} insumos modificados, ${p.suppliesCreated.length} insumos nuevos y ${p.settingsUpdated.length} ajustes. No se eliminará nada.`:'No hay cambios pendientes respecto de la última importación.');
  });
  el('rel-publish').onclick=()=>action(async()=>{
    const s=currentService();const p=s.plan();
    if(!p.count){say('No hay cambios para publicar.');return;}
    if(!confirm(`¿PUBLICAR ${p.count} cambio(s) en Supabase? Se enviarán hasta ${p.productsUpdated.length+p.productsCreated.length} productos, ${p.suppliesUpdated.length+p.suppliesCreated.length} insumos y ${p.settingsUpdated.length} valores de configuración. Las ventas y los sellos NO se enviarán. Si falla una petición, algunos cambios pueden haber quedado guardados.`))return;
    const result=await s.publish();
    saveCatalog();
    say(`Se guardaron ${result.count} cambios en Supabase (${result.products} productos, ${result.supplies} insumos, ${result.settings} valores). Vuelve a presionar «Importar tablas» antes de una segunda publicación para actualizar los IDs y detectar cambios de otros dispositivos.`);
    toast('Cambios enviados a PostgreSQL.');
  });
}
