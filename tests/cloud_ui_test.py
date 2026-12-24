"""Prueba de interfaz sin credenciales: usa Supabase HTTP simulado en memoria."""
from playwright.sync_api import sync_playwright
from pathlib import Path

HTML = Path('/mnt/data/SubliGoris_Suite_v0_8_2_PUBLICA.html').read_text().replace("url: '', //","url: 'https://demo-project.supabase.co', //",1).replace("publishableKey: '', //","publishableKey: 'sb_publishable_test-demo', //",1)
JS_SETUP = r'''
window.__mocks = { local:new Map(),session:new Map(),remote:null };
function storage(map){return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};}
Object.defineProperty(window,'localStorage',{configurable:true,value:storage(window.__mocks.local)});
Object.defineProperty(window,'sessionStorage',{configurable:true,value:storage(window.__mocks.session)});
window.confirm = () => true;
window.fetch = async (raw,opts={})=>{
  const url=String(raw);
  let payload;
  if(url.includes('/auth/v1/token?'))payload={access_token:'jwt-demo',refresh_token:'refresh-demo',expires_in:3600,user:{id:'11111111-1111-4111-8111-111111111111',email:'test@subligoris.mx'}};
  else if(url.includes('/rest/v1/suite_snapshots?'))payload=window.__mocks.remote?[window.__mocks.remote]:[];
  else if(url.includes('/rest/v1/rpc/write_suite_snapshot')){
    const body=JSON.parse(opts.body),previous=window.__mocks.remote?.revision||0;
    if(body.p_expected_revision!==previous)return new Response(JSON.stringify({message:'CONFLICTO_REVISION'}),{status:409,headers:{'Content-Type':'application/json'}});
    window.__mocks.remote={revision:previous+1,payload:body.p_payload,updated_at:'2026-12-23T16:00:00Z'};
    payload=[{revision:previous+1,updated_at:'2026-12-23T16:00:00Z'}];
  }else throw new Error('URL no simulada: '+url);
  return new Response(JSON.stringify(payload),{status:200,headers:{'Content-Type':'application/json'}});
};
void 0;
'''
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for viewport in ({'width':1200,'height':800},{'width':390,'height':820}):
        page=browser.new_page(viewport=viewport,accept_downloads=True)
        problems=[]
        page.on('pageerror',lambda err:problems.append(str(err)))
        page.evaluate(JS_SETUP)
        page.set_content(HTML,wait_until='load')
        page.locator('[data-tab="ajustes"]').click()
        assert '#cloud-url' not in page.content()
        assert 'demo-project.supabase.co' in page.locator('#cloud-config-status').inner_text()
        page.locator('#cloud-email').fill('test@subligoris.mx')
        page.locator('#cloud-password').fill('contrasena-de-pruebas')
        page.locator('#cloud-login').click()
        page.wait_for_function('document.querySelector("#cloud-identity").textContent.includes("test@subligoris.mx")')
        page.locator('#cloud-check').click()
        page.wait_for_function('document.querySelector("#cloud-message").textContent.includes("No existe respaldo remoto")')
        page.locator('#cloud-upload').click()
        page.wait_for_function('document.querySelector("#cloud-message").textContent.includes("Revisión 1")')
        assert page.evaluate('Boolean(window.__mocks.remote?.payload?.backup?.sales?.records)')
        with page.expect_download() as downloaded:
            page.locator('#cloud-download').click()
        assert downloaded.value.suggested_filename.endswith('_PRIVADO.json')
        page.wait_for_function('document.querySelector("#cloud-message").textContent.includes("Datos restaurados")')
        assert not problems,problems
        page.close()
    browser.close()
print('Pruebas UI PostgreSQL: OK (1200px y 390px, login, subida, restauración, sin errores JS).')
