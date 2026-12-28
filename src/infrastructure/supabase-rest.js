// Infraestructura: autenticación y PostgreSQL a través del REST API de Supabase.
// En el navegador SOLO se utiliza la clave pública; jamás una secret/service_role.
export const CLOUD_SESSION_KEY='sg_suite_cloud_session_08';

// Diagnósticos seguros: nunca incluir contraseñas, tokens o claves en la interfaz.
function safeDiagnostic(value,key=''){
  let result=String(value??'Sin detalle proporcionado por el navegador.');
  if(key)result=result.split(key).join('[CLAVE OCULTA]');
  return result.replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi,'[CLAVE OCULTA]')
    .replace(/\beyJ[A-Za-z0-9_.-]{24,}\b/g,'[TOKEN OCULTO]')
    .replace(/Bearer\s+\S+/gi,'Bearer [TOKEN OCULTO]').slice(0,320);
}
function cloudFailure(message,diagnostic){
  const error=new Error(message);
  error.diagnostic=Object.freeze(diagnostic);
  return error;
}
function diagnosticEndpoint(path){return String(path).split('?')[0];}

export function validateCloudConnection(raw){
  const url=String(raw?.url||'').trim().replace(/\/+$/,'');
  const key=String(raw?.key||'').trim();
  let parsed;
  try{parsed=new URL(url)}catch{throw new Error('Ingresa una URL válida de Supabase.');}
  if(parsed.protocol!=='https:'||!/^([a-z0-9-]+\.)+supabase\.co$/i.test(parsed.hostname)||parsed.pathname!=='/'||parsed.search||parsed.hash||parsed.username||parsed.password){
    throw new Error('Por seguridad, la URL debe ser https://TU-PROYECTO.supabase.co');
  }
  if(!key||key.startsWith('sb_secret_'))throw new Error('Utiliza únicamente la clave pública (publishable o anon), nunca la secret key.');
  if(key.startsWith('eyJ')){
    try{const claims=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(claims.role!=='anon')throw new Error('No se permite una clave service_role.');}
    catch(e){throw new Error(e.message==='No se permite una clave service_role.'?e.message:'La clave anon legacy no es válida.');}
  }else if(!key.startsWith('sb_publishable_'))throw new Error('Utiliza una clave publishable o una anon legacy.');
  return {url,key};
}
export class SupabaseSnapshotRepository{
  constructor(config,{fetchImpl=fetch,sessionStore=globalThis.sessionStorage}={}){
    this.config=validateCloudConnection(config);
    // window.fetch requiere el contexto de Window; llamarlo como método de esta clase
    // provocaba TypeError: Failed to execute fetch on Window: Illegal invocation.
    // El bind también respeta las funciones simuladas que inyectan las pruebas.
    this.fetchImpl=fetchImpl.bind(globalThis);
    this.sessionStore=sessionStore;
    this.session=null;
    try{const saved=JSON.parse(this.sessionStore?.getItem(CLOUD_SESSION_KEY)||'null');if(saved?.url===this.config.url&&saved?.key===this.config.key&&saved?.user?.id&&saved?.refresh_token)this.session=saved;}catch{}
  }
  get email(){return this.session?.user?.email||'';}
  get authenticated(){return Boolean(this.session?.refresh_token);}
  saveSession(raw){
    const next={url:this.config.url,key:this.config.key,access_token:raw.access_token,refresh_token:raw.refresh_token,
      expires_at:Date.now()+Math.max(60,Number(raw.expires_in)||3600)*1000,user:raw.user||this.session?.user};
    if(!next.access_token||!next.refresh_token||!next.user?.id)throw new Error('Supabase no devolvió una sesión completa.');
    this.session=next;
    this.sessionStore?.setItem(CLOUD_SESSION_KEY,JSON.stringify(next));
    return next;
  }
  async request(path,{method='GET',body,authorized=false,headers={}}={}){
    const token=authorized?await this.accessToken():null;
    const endpoint=diagnosticEndpoint(path);
    let response;
    try{
      response=await this.fetchImpl(this.config.url+path,{method,headers:{apikey:this.config.key,'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{}) ,...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
    }catch(cause){
      const browserError=safeDiagnostic(`${cause?.name||'Error'}: ${cause?.message||'No se recibió respuesta.'}`,this.config.key);
      throw cloudFailure('No se obtuvo respuesta de Supabase. Abre «Ver detalle técnico» para identificar el fallo de red.',{
        category:'NETWORK',method,endpoint,browserError,
        recommendation:'Verifica la URL en config.js y abre la pestaña Red/Network de las herramientas de desarrollo. Revisa DNS, CORS, certificado HTTPS, bloqueadores y estado del proyecto. La solicitud no recibió respuesta HTTP.'
      });
    }
    let payload=null;
    try{
      const raw=await response.text();
      payload=raw?JSON.parse(raw):null;
    }catch(cause){
      throw cloudFailure(`Supabase respondió HTTP ${response.status}, pero la respuesta no es JSON válido.`,{
        category:'UNREADABLE_RESPONSE',method,endpoint,httpStatus:response.status,
        browserError:`${cause?.name||'Error'}: respuesta JSON inválida (el contenido no se muestra por seguridad).`,
        recommendation:'Revisa la solicitud en Red/Network. Una respuesta HTML puede indicar una página de error, proxy o incidencia del servidor.'
      });
    }
    if(!response.ok){
      const detail=safeDiagnostic(payload?.message||payload?.msg||payload?.error_description||payload?.error||'Operación rechazada.',this.config.key);
      const code=safeDiagnostic(payload?.error_code||payload?.code||'',this.config.key);
      if(detail.includes('CONFLICTO_REVISION'))throw new Error('CONFLICTO_REVISION: alguien cambió los datos en la nube. Descarga la versión actual y revisa las diferencias antes de subir.');
      let recommendation='Consulta la sección Authentication → Logs de Supabase y la solicitud en Red/Network.';
      if(response.status===400&&(code==='invalid_credentials'||/invalid login credentials/i.test(detail)))recommendation='Comprueba que el usuario exista en Authentication → Users, que la contraseña corresponda a Auth y que la cuenta esté habilitada.';
      else if(code==='email_not_confirmed'||/email not confirmed/i.test(detail))recommendation='Confirma el correo del usuario en Supabase Auth antes de iniciar sesión.';
      else if(response.status===401||response.status===403)recommendation='Revisa la clave pública en config.js, los permisos y la autenticación; nunca utilices una clave secreta en el navegador.';
      else if(response.status===404)recommendation='Revisa la URL del proyecto, el endpoint y el estado de Supabase.';
      else if(response.status>=500)recommendation='La respuesta indica un fallo del servidor. Revisa Supabase Status y los registros de Auth del proyecto.';
      throw cloudFailure(`Supabase respondió HTTP ${response.status}: ${detail}${code?` (código: ${code})`:''}`,{
        category:'HTTP',method,endpoint,httpStatus:response.status,errorCode:code||'No proporcionado',serverMessage:detail,recommendation
      });
    }
    return payload;
  }
  async login(email,password){
    const user=String(email||'').trim();
    if(!user||!password)throw new Error('Captura correo y contraseña.');
    // No persiste la contraseña: solo se envía por HTTPS al proyecto Supabase indicado.
    const response=await this.request('/auth/v1/token?grant_type=password',{method:'POST',body:{email:user,password}});
    return this.saveSession(response);
  }
  async accessToken(){
    if(!this.session)throw new Error('Inicia sesión antes de acceder a la base de datos.');
    if(this.session.expires_at-Date.now()>60000)return this.session.access_token;
    try{
      const refresh=await this.request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:this.session.refresh_token}});
      return this.saveSession(refresh).access_token;
    }catch(error){this.logout();throw new Error(`La sesión caducó: ${error.message}`);}
  }
  async getSnapshot(){
    const owner=this.session?.user?.id;
    if(!owner)throw new Error('Inicia sesión para consultar la nube.');
    const query=`/rest/v1/suite_snapshots?owner_id=eq.${encodeURIComponent(owner)}&select=revision,payload,updated_at&limit=1`;
    const records=await this.request(query,{authorized:true});
    return Array.isArray(records)&&records.length?{revision:Number(records[0].revision),payload:records[0].payload,updatedAt:records[0].updated_at}:null;
  }
  async saveSnapshot(payload,expectedRevision){
    if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw new Error('Debes descargar primero el respaldo remoto antes de reemplazarlo.');
    const rows=await this.request('/rest/v1/rpc/write_suite_snapshot',{method:'POST',authorized:true,
      body:{p_expected_revision:expectedRevision,p_payload:payload}});
    const row=Array.isArray(rows)?rows[0]:rows;
    if(!row||!Number.isSafeInteger(Number(row.revision)))throw new Error('La base de datos no confirmó el guardado.');
    return {revision:Number(row.revision),updatedAt:row.updated_at};
  }
  logout(){this.session=null;this.sessionStore?.removeItem(CLOUD_SESSION_KEY)}
}
