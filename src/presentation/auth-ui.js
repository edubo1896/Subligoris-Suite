import {getConfiguredConnection,getConfiguredSchemas} from '../infrastructure/connection-config.js';
import {SupabaseRelationalRepository} from '../infrastructure/supabase-relational-rest.js';

// Pantalla de acceso: una sola sesión para todas las operaciones Supabase.
export function initAuthUI({onReady,onLogout}){
  const el=id=>document.getElementById(id);
  let repository=null,busy=false;
  const show=(message,error)=>{
    el('auth-message').textContent=message;
    const d=error?.diagnostic;
    const detail=d?[`Categoría: ${d.category||'—'}`,`Operación: ${d.method||''} ${d.endpoint||''}`,
      ...(d.httpStatus?[`HTTP: ${d.httpStatus}`]:[]),...(d.errorCode?[`Código: ${d.errorCode}`]:[]),
      ...(d.serverMessage?[`Supabase: ${d.serverMessage}`]:[]),...(d.browserError?[`Navegador: ${d.browserError}`]:[]),
      ...(d.recommendation?[`Revisa: ${d.recommendation}`]:[])]:[];
    el('auth-error-details').hidden=!detail.length;
    el('auth-error-text').textContent=detail.join('\n');
  };
  const loading=value=>{busy=value;el('auth-submit').disabled=value;el('auth-submit').textContent=value?'Conectando…':'Iniciar sesión';};
  async function enter(){
    // El acceso solo se permite cuando también se han leído correctamente las tablas.
    const view=await onReady(repository);
    document.body.dataset.auth='ready';
    el('auth-user').textContent=repository.email;
    show('Conectado.');
    return view;
  }
  try{
    repository=new SupabaseRelationalRepository(getConfiguredConnection(),{schemas:getConfiguredSchemas()});
    show('Introduce tu usuario de Supabase para cargar los catálogos.');
  }catch(error){show(error.message,error);el('auth-submit').disabled=true;}
  el('auth-form').addEventListener('submit',async event=>{
    event.preventDefault();if(!repository||busy)return;
    loading(true);show('Verificando credenciales y consultando PostgreSQL…');
    try{
      await repository.client.login(el('auth-email').value,el('auth-password').value);
      el('auth-password').value='';
      await enter();
    }catch(error){show(error.message,error);}
    finally{loading(false);}
  });
  el('auth-logout').addEventListener('click',()=>{
    repository?.client.logout();document.body.dataset.auth='locked';
    el('auth-user').textContent='';el('auth-password').value='';
    onLogout?.();show('Sesión cerrada. Inicia sesión para consultar PostgreSQL.');
  });
  async function restore(){
    if(!repository?.authenticated)return;
    loading(true);show('Restaurando sesión y consultando catálogos…');
    try{await repository.client.accessToken();await enter();}
    catch(error){show(`No se pudo restablecer la sesión: ${error.message}`,error);}
    finally{loading(false);}
  }
  void restore();
  return {get repository(){return repository}};
}
