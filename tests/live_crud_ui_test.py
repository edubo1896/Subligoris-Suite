"""Prueba aislada de login, catálogos y CRUD. No conecta con Supabase real."""
import json, threading, os, time, urllib.parse
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(__file__))
BASE='https://subligoris-suite.example'
TABLES={
 'Productos':[dict(ID=7,Descripcion='Llavero Rex',TipoProductoID=1,Precio=80,TemporadaID=None,Observaciones='Una observación',EstaActivo=True)],
 'TipoProducto':[dict(ID=1,Descripcion='Llaveros'),dict(ID=2,Descripcion='Figuras y Otros')],
 'Temporada':[dict(ID=1,Descripcion='Navidad')],
 'TipoMercancia':[dict(ID=1,Descripcion='Producto 3D')],
 'Insumos':[dict(ID=2,Descripcion='Bolsa simple',TipoMercanciaID=1,EsEntrega=False,CostoPaquete=100,UnidadesPaquete=200)],
 'Configuracion':[dict(ID=1,Descripcion='Filamento PLA',Valor=300),dict(ID=8,Descripcion='Margen de Venta',Valor=50)]
}
REQUESTS=[]
with sync_playwright() as playwright:
    browser=playwright.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':1280,'height':850})
    def handler(route):
        req=route.request; method=req.method
        parsed=urllib.parse.urlsplit(req.url);table=urllib.parse.unquote(parsed.path.split('/')[-1]);query=urllib.parse.parse_qs(parsed.query)
        cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','access-control-allow-headers':'*'}
        def reply(body,status=200):route.fulfill(status=status,content_type='application/json',headers=cors,body=json.dumps(body))
        if method=='OPTIONS':route.fulfill(status=204,headers=cors);return
        REQUESTS.append((method,parsed.path,table))
        if parsed.path.endswith('/auth/v1/token'):
            body=json.loads(req.post_data or '{}')
            if body.get('password')=='bad':reply({'code':'invalid_credentials','message':'Invalid login credentials'},400)
            else:reply({'access_token':'token','refresh_token':'refresh','expires_in':3600,'user':{'id':'user1','email':'test@example.com'}})
            return
        if parsed.path.startswith('/rest/v1/'):
            rows=TABLES.get(table,[])
            if method=='GET':
                offset=int(query.get('offset',['0'])[0]);limit=int(query.get('limit',['500'])[0]);reply(rows[offset:offset+limit]);return
            data=json.loads(req.post_data or '{}')
            if method=='POST':
                row={'ID':max([x['ID'] for x in rows]or[0])+1,**data};rows.append(row);reply([row]);return
            chosen=[x for x in rows if str(x['ID'])==query.get('ID',[''])[0].replace('eq.','')]
            if method=='PATCH':
                for x in chosen:x.update(data)
                reply(chosen);return
            if method=='DELETE':
                for x in chosen:rows.remove(x)
                reply(chosen);return
        reply({})
    context.route('https://sample.supabase.co/**',handler)
    page=context.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    html=(Path('/mnt/data/SubliGoris_Suite_v0_8_6_PUBLICA.html').read_text())
    html=html.replace("url: '', //", "url: 'https://sample.supabase.co', //",1).replace("publishableKey: '', //", "publishableKey: 'sb_publishable_testing', //",1)
    page.evaluate("""for(const name of ['localStorage','sessionStorage']){const state=new Map();Object.defineProperty(window,name,{configurable:true,value:{getItem:k=>state.get(k)||null,setItem:(k,v)=>state.set(k,String(v)),removeItem:k=>state.delete(k)}})}""")
    page.set_content(html,wait_until='load')
    assert page.locator('body').get_attribute('data-auth')=='locked'
    assert page.locator('#auth-screen').is_visible()
    page.locator('#auth-email').fill('test@example.com')
    page.locator('#auth-password').fill('bad')
    page.locator('#auth-submit').click()
    page.wait_for_timeout(200)
    assert page.locator('body').get_attribute('data-auth')=='locked'
    assert 'HTTP 400' in page.locator('#auth-message').inner_text()
    page.locator('#auth-password').fill('good')
    page.locator('#auth-submit').click()
    page.wait_for_function("document.body.dataset.auth==='ready'",timeout=15000)
    assert page.locator('#homeactive').inner_text()=='1'
    assert not errors,errors
    page.locator('button[data-tab="catalogo"]').click()
    assert 'Llavero Rex' in page.locator('#products').inner_text()
    # Alta de producto 3D.
    page.locator('button[data-tab="nuevo"]').click()
    page.locator('#productname').fill('Llavero Buzz')
    page.locator('#productcat').select_option('type_1')
    page.locator('#productprice').fill('119')
    page.locator('#productform button[type="submit"]').click()
    page.wait_for_function("document.querySelector('#catalogo').hidden===false && document.querySelector('#products').textContent.includes('Llavero Buzz')",timeout=15000)
    assert any(r['Descripcion']=='Llavero Buzz' for r in TABLES['Productos'])
    # Editar precio directamente en la tabla remota.
    page.locator('#products tr',has_text='Llavero Buzz').locator('[data-action="edit-product"]').click()
    page.locator('#productprice').fill('129')
    page.locator('#productform button[type="submit"]').click()
    page.wait_for_function("document.querySelector('#products').textContent.includes('Llavero Buzz')",timeout=15000)
    assert next(x for x in TABLES['Productos'] if x['Descripcion']=='Llavero Buzz')['Precio']==129
    page.locator('#products tr',has_text='Llavero Buzz').locator('[data-action="deactivate-product"]').click()
    page.locator('#deactivationreason').fill('Prueba de baja en el catálogo')
    page.locator('#deactivationform button[type="submit"]').click()
    page.wait_for_function("document.querySelector('#deactivationoverlay').hidden",timeout=15000)
    assert next(x for x in TABLES['Productos'] if x['Descripcion']=='Llavero Buzz')['EstaActivo'] is False
    page.locator('#statusfilter').select_option('all')
    page.on('dialog',lambda d:d.accept())
    page.locator('#products tr',has_text='Llavero Buzz').locator('[data-action="restore-product"]').click()
    page.wait_for_function("document.querySelector('#statusfilter').value==='all' && document.querySelector('#products').textContent.includes('Llavero Buzz')",timeout=15000)
    assert next(x for x in TABLES['Productos'] if x['Descripcion']=='Llavero Buzz')['EstaActivo'] is True
    page.locator('button[data-tab="catalogos"]').click()
    page.locator('#typename').fill('Tarjeteros')
    page.locator('#typeformsubmit').click()
    page.wait_for_function("document.querySelector('#typetable').textContent.includes('Tarjeteros')",timeout=15000)
    assert any(r['Descripcion']=='Tarjeteros' for r in TABLES['TipoProducto'])
    page.locator('#typetable tr',has_text='Tarjeteros').locator('[data-master-action="edit-type"]').click()
    page.locator('#typename').fill('Tarjeteros especiales')
    page.locator('#typeformsubmit').click()
    page.wait_for_function("document.querySelector('#typetable').textContent.toLowerCase().includes('tarjeteros especiales')",timeout=15000)
    assert any(r['Descripcion'].lower()=='tarjeteros especiales' for r in TABLES['TipoProducto'])
    page.locator('#typetable tr',has_text='Tarjeteros Especiales').locator('[data-master-action="delete-type"]').click()
    page.wait_for_function("!document.querySelector('#typetable').textContent.toLowerCase().includes('tarjeteros especiales')",timeout=15000)
    assert not any(r['Descripcion'].lower()=='tarjeteros especiales' for r in TABLES['TipoProducto'])
    page.locator('button[data-tab="ajustes"]').click()
    assert page.locator('#rel-message').inner_text().startswith('Conectado')
    page.locator('#new-supply-name').fill('Bolsa especial')
    page.locator('#add-supply-form button[type="submit"]').click()
    page.wait_for_function("document.querySelector('#supplyfields').textContent.includes('Bolsa especial')",timeout=15000)
    assert any(r['Descripcion']=='Bolsa especial' for r in TABLES['Insumos'])
    page.locator('#filament').fill('320')
    page.locator('#saveconfig').click()
    page.wait_for_function("document.querySelector('#filament').value==='320' && document.querySelector('#toast').textContent.includes('PostgreSQL')",timeout=15000)
    assert TABLES['Configuracion'][0]['Valor']==320
    # Vista móvil y sesión activa.
    page.set_viewport_size({'width':390,'height':820})
    assert page.locator('#auth-logout').is_visible()
    assert page.locator('body').get_attribute('data-auth')=='ready'
    # Regresar y salir.
    page.locator('#auth-logout').click()
    assert page.locator('body').get_attribute('data-auth')=='locked'
    assert not errors,errors
    os.makedirs('/mnt/data',exist_ok=True)
    page.screenshot(path='/mnt/data/SubliGoris_v0_8_6_Login.png',full_page=True)
    print('OK: bloqueo inicial, error HTTP, login, catálogo automático, CRUD Producto/Tipo/Insumo/Config, logout')
    print('Solicitudes remotas:',len(REQUESTS))
    browser.close()

