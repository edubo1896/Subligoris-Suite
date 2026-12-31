"""Validación visual y accesibilidad básica del tema v0.8.9 (Supabase simulado)."""
from pathlib import Path
import json,urllib.parse
from playwright.sync_api import sync_playwright

HTML=Path('/mnt/data/SubliGoris_Suite_v0_8_9_PUBLICA.html').read_text()
HTML=HTML.replace("url: '', //", "url: 'https://sample.supabase.co', //", 1).replace("publishableKey: '', //", "publishableKey: 'sb_publishable_test', //", 1)
DB={'Productos':[dict(ID=7,Descripcion='Llavero Rex',TipoProductoID=1,Precio=80,TemporadaID=None,Observaciones=None,EstaActivo=True)],
    'TipoProducto':[dict(ID=1,Descripcion='Llaveros')], 'TipoMercancia':[dict(ID=1,Descripcion='Producto 3D')],
    'Temporada':[dict(ID=1,Descripcion='Navidad')], 'Insumos':[],
    'Configuracion':[dict(ID=1,Descripcion='Filamento PLA',Valor=300),dict(ID=8,Descripcion='Margen de Venta',Valor=50)],
    'Cliente':[], 'Venta':[], 'PartidasVenta':[],
    'EstatusPago':[dict(ID=i,Descripcion=x) for i,x in [(1,'Pagado'),(2,'Parcial'),(3,'Pendiente'),(4,'Cortesía')]],
    'EstatusVenta':[dict(ID=i,Descripcion=x) for i,x in [(1,'Registrado'),(2,'En Elaboración'),(3,'Pendiente'),(4,'Listo para Entregar'),(5,'Entregado')]]}

with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for mobile in (False,True):
        context=browser.new_context(viewport={'width':390,'height':844} if mobile else {'width':1280,'height':900},device_scale_factor=1)
        page=context.new_page()
        errors=[]
        page.on('pageerror',lambda ex:errors.append(str(ex)))
        def handle(route):
            req=route.request; url=urllib.parse.urlparse(req.url)
            table=urllib.parse.unquote(url.path.split('/')[-1])
            headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'}
            if req.method=='OPTIONS': route.fulfill(status=204,headers=headers); return
            if url.path.startswith('/auth/v1/token'):
                data={'access_token':'test-access','refresh_token':'refresh','expires_in':3600,'user':{'id':'brand-user','email':'test@ejemplo.com'}}
            else:data=DB.get(table,[])
            route.fulfill(status=200,content_type='application/json',headers=headers,body=json.dumps(data))
        page.route('https://sample.supabase.co/**',handle)
        page.evaluate("""() => {const store = new Map(); for (const key of ['localStorage','sessionStorage']) Object.defineProperty(window,key,{configurable:true,value:{getItem:k=>store.get(key+k)||null,setItem:(k,v)=>store.set(key+k,String(v)),removeItem:k=>store.delete(key+k)}})}""")
        page.set_content(HTML,wait_until='load')
        assert page.locator('#auth-screen').is_visible()
        assert page.locator('.auth-logo').is_visible()
        assert page.locator('.auth-logo').evaluate('(img)=>img.complete && img.naturalWidth > 0')
        assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--sg-primary').trim()")=='#D0A6EF'
        assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--sg-contrast').trim()")=='#55346B'
        page.screenshot(path='/mnt/data/SubliGoris_v0_8_9_Login_'+('Movil' if mobile else 'Escritorio')+'.png',full_page=True)
        page.locator('#auth-email').fill('test@ejemplo.com');page.locator('#auth-password').fill('clave-de-prueba')
        page.locator('#auth-submit').click()
        page.wait_for_function("document.body.dataset.auth==='ready'",timeout=12000)
        assert page.locator('.brand-logo').is_visible()
        assert page.locator('.brand-logo').evaluate('(img)=>img.complete && img.naturalWidth > 0')
        assert page.locator('.version').inner_text()=='Suite · v0.8.9'
        assert page.locator('button[data-tab="catalogo"]').is_visible()
        page.screenshot(path='/mnt/data/SubliGoris_v0_8_9_Inicio_'+('Movil' if mobile else 'Escritorio')+'.png',full_page=True)
        page.locator('button[data-tab="catalogo"]').click()
        assert 'Llavero Rex' in page.locator('#products').inner_text()
        if not mobile:page.screenshot(path='/mnt/data/SubliGoris_v0_8_9_Catalogo_Escritorio.png',full_page=True)
        page.locator('button[data-tab="cotizador"]').click()
        assert page.locator('#cotizador').is_visible()
        if not mobile:page.screenshot(path='/mnt/data/SubliGoris_v0_8_9_Cotizador_Escritorio.png',full_page=True)
        page.locator('button[data-tab="ventas"]').click()
        assert page.locator('#ventas').is_visible()
        if not mobile:page.screenshot(path='/mnt/data/SubliGoris_v0_8_9_Ventas_Escritorio.png',full_page=True)
        page.locator('button[data-tab="lealtad"]').click()
        assert page.locator('#loyalty-coming-title').is_visible()
        page.locator('button[data-tab="ajustes"]').click()
        assert page.locator('#ajustes').is_visible()
        assert not errors,errors
        print(('Móvil' if mobile else 'Escritorio')+': login, logo, identidad, navegación y módulos OK')
        context.close()
    browser.close()
