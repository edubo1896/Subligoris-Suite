"""Prueba de navegador de la conexión por config.js (sin acceder a Supabase real)."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json

ROOT = Path('/mnt/data')
html = (ROOT / 'SubliGoris_Suite_v0_8_3_PUBLICA.html').read_text(encoding='utf-8')
assert "url: '', //" in html and "publishableKey: '', //" in html
configured = html.replace("url: '', //", "url: 'https://test-project.supabase.co', //", 1).replace("publishableKey: '', //", "publishableKey: 'sb_publishable_mock_123', //", 1).replace("productos: 'catalogo'", "productos: 'sistema'", 1)

def setup(page):
    page.evaluate("""() => {let store={};for(const name of ['localStorage','sessionStorage']) Object.defineProperty(window,name,{configurable:true,value:{getItem:k=>store[name+':'+k]??null,setItem:(k,v)=>{store[name+':'+k]=String(v)},removeItem:k=>{delete store[name+':'+k]}}}); localStorage.setItem('sg_suite_cloud_config_08',JSON.stringify({url:'https://old.supabase.co',key:'sb_publishable_old_key'})); }""")
    page.evaluate("""() => {window.fetch=async (url,options={})=>{
      let payload=null;
      const path=String(url);
      if(path.includes('/auth/v1/token')) payload={access_token:'mock_access',refresh_token:'mock_refresh',expires_in:3600,user:{id:'uuid_mock_1',email:'admin@ejemplo.com'}};
      else {
        const table=path.split('/rest/v1/')[1]?.split('?')[0];
        const results={Productos:[{ID:1,Descripcion:'Llavero Demo',TipoProductoID:1,Precio:80,TemporadaID:null,Observaciones:'',EstaActivo:true}],TipoProducto:[{ID:1,Descripcion:'Llaveros'}],Temporada:[],TipoMercancia:[{ID:1,Descripcion:'Producto 3D'}],Insumos:[],Configuracion:[]};
        payload=results[table]||[];
      }
      return {ok:true,status:200,text:async()=>JSON.stringify(payload)};
    }}""")

with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for mobile in (False,True):
        ctx=browser.new_context(viewport={'width':400,'height':820} if mobile else {'width':1150,'height':900})
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        setup(page)
        page.set_content(html,wait_until='load')
        page.locator('[data-tab="ajustes"]').first.click()
        assert page.locator('#cloud-url').count()==0
        assert page.locator('#cloud-key').count()==0
        assert page.locator('#cloud-save-config').count()==0
        assert page.locator('#rel-products-schema').evaluate('e=>e.tagName') == 'STRONG'
        assert 'config.js' in page.locator('#cloud-message').inner_text()
        assert page.locator('#cloud-login').is_disabled()
        assert not errors, errors
        assert not errors,errors
        page.close()
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        setup(page)
        page.set_content(configured,wait_until='load')
        page.locator('[data-tab="ajustes"]').first.click()
        assert 'test-project.supabase.co' in page.locator('#cloud-config-status').inner_text()
        assert page.locator('#rel-products-schema').inner_text()=='sistema'
        assert 'Insumos: catalogo' in page.locator('#rel-schemas-summary').inner_text()
        assert 'Configuración: sistema' in page.locator('#rel-schemas-summary').inner_text()
        assert page.locator('#cloud-login').is_enabled()
        page.locator('#cloud-email').fill('admin@ejemplo.com')
        page.locator('#cloud-password').fill('123456789')
        page.locator('#cloud-login').click()
        page.wait_for_function("document.querySelector('#cloud-identity').textContent.includes('admin@ejemplo.com')")
        page.locator('#rel-check').click()
        page.wait_for_function("document.querySelector('#rel-message').textContent.includes('Conexión correcta')")
        assert 'Clave' not in page.locator('#cloud-config-status').inner_text()
        assert 'old.supabase.co' not in page.locator('#cloud-config-status').inner_text()
        assert not errors,(mobile,errors)
        print('OK:', 'móvil' if mobile else 'escritorio','conexión desde archivo, login y acceso relacional')
        ctx.close()
    browser.close()
