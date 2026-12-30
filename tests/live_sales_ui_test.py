"""Interfaz v0.8.8: mock SQL RPC, sin acceder ni escribir en Supabase real."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,urllib.parse
HTML=Path('/mnt/data/SubliGoris_Suite_v0_8_8_PUBLICA.html').read_text()
HTML=HTML.replace("url: '', //", "url: 'https://sample.supabase.co', //",1).replace("publishableKey: '', //", "publishableKey: 'sb_publishable_test', //",1)
def mock():
 return {'Productos':[dict(ID=7,Descripcion='Llavero Rex',TipoProductoID=1,Precio=80,TemporadaID=None,Observaciones=None,EstaActivo=True)],
  'TipoProducto':[dict(ID=1,Descripcion='Llaveros')], 'TipoMercancia':[dict(ID=1,Descripcion='Producto 3D')], 'Temporada':[dict(ID=1,Descripcion='Navidad')],
  'Insumos':[], 'Configuracion':[dict(ID=1,Descripcion='Filamento PLA',Valor=300),dict(ID=8,Descripcion='Margen de Venta',Valor=50)],
  'Cliente':[], 'Venta':[], 'PartidasVenta':[],
  'EstatusPago':[dict(ID=i,Descripcion=x) for i,x in [(1,'Pagado'),(2,'Parcial'),(3,'Pendiente'),(4,'Cortesía')]],
  'EstatusVenta':[dict(ID=i,Descripcion=x) for i,x in [(1,'Registrado'),(2,'En Elaboración'),(3,'Pendiente'),(4,'Listo para Entregar'),(5,'Entregado')]]}
with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
  for mobile in (False,True):
    db=mock();requests=[]
    ctx=browser.new_context(viewport={'width':400,'height':880} if mobile else {'width':1300,'height':920})
    page=ctx.new_page();errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def handle(route):
      req=route.request; url=urllib.parse.urlparse(req.url);table=urllib.parse.unquote(url.path.split('/')[-1]);method=req.method
      def reply(value,status=200):route.fulfill(status=status,content_type='application/json',headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS'},body=json.dumps(value))
      if method=='OPTIONS':route.fulfill(status=204,headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS'});return
      requests.append((method,table,req.headers.get('content-profile'),req.headers.get('accept-profile')))
      if url.path.startswith('/auth/v1/token'):reply({'access_token':'test-access','refresh_token':'refresh','expires_in':3600,'user':{'id':'user','email':'test@ejemplo.com'}});return
      if '/rpc/' in url.path:
        payload=json.loads(req.post_data or '{}');
        if table=='registrar_venta':
          d=payload['p_data'];client=next((c for c in db['Cliente'] if c['Nombre']==d['Cliente']),None)
          if not client:
            client={'ID':len(db['Cliente'])+1,'Nombre':d['Cliente'],'NumeroCelular':int(d['NumeroCelular']) if d['NumeroCelular'] else None};db['Cliente'].append(client)
          sale={'ID':len(db['Venta'])+1,'Folio':'V-'+str(len(db['Venta'])+1),'ClienteID':client['ID'],'EstatusPagoID':d['EstatusPagoID'],'Total':d['Total'],'FechaRegistro':'2026-12-29T14:00:00','Comentarios':d.get('Comentarios')}
          db['Venta'].append(sale)
          for p in d['Partidas']:db['PartidasVenta'].append({'ID':len(db['PartidasVenta'])+1,'VentaID':sale['ID'],**p})
          reply({'ID':sale['ID'],'Folio':sale['Folio']});return
        if table=='actualizar_estatus_venta':
          for row in db['Venta']:
            if row['ID']==payload['p_venta_id']:row['EstatusPagoID']=payload['p_estatus_pago'];r=row
          for row in db['PartidasVenta']:
            if row['VentaID']==payload['p_venta_id']:row['EstatusVentaID']=payload['p_estatus_venta']
          reply({'ID':r['ID'],'Folio':r['Folio']});return
        if table=='actualizar_venta':
          d=payload['p_data'];r=next(x for x in db['Venta'] if x['ID']==d['ID']);r['Total']=d['Total'];r['EstatusPagoID']=d['EstatusPagoID'];r['Comentarios']=d.get('Comentarios')
          c=next(x for x in db['Cliente'] if x['ID']==r['ClienteID']);c['Nombre']=d['Cliente'];c['NumeroCelular']=int(d['NumeroCelular']) if d['NumeroCelular'] else None
          db['PartidasVenta']=[x for x in db['PartidasVenta'] if x['VentaID']!=r['ID']]
          for p in d['Partidas']:db['PartidasVenta'].append({'ID':len(db['PartidasVenta'])+1,'VentaID':r['ID'],**p})
          reply({'ID':r['ID'],'Folio':r['Folio']});return
      if url.path.startswith('/rest/v1/'):
        if method=='GET':
          query=urllib.parse.parse_qs(url.query)
          offset=int(query.get('offset',['0'])[0]);limit=int(query.get('limit',['500'])[0]);reply(db.get(table,[])[offset:offset+limit]);return
      reply([],404)
    page.route('https://sample.supabase.co/**',handle)
    page.evaluate("""() => {const store = new Map(); for (const key of ['localStorage','sessionStorage']) Object.defineProperty(window,key,{configurable:true,value:{getItem:k=>store.get(key+k)||null,setItem:(k,v)=>store.set(key+k,String(v)),removeItem:k=>store.delete(key+k)}})}""")
    page.set_content(HTML,wait_until='load')
    assert page.locator('body').get_attribute('data-auth')=='locked'
    page.locator('#auth-email').fill('test@ejemplo.com')
    page.locator('#auth-password').fill('testpass')
    print('AUTH STATUS',page.locator('#auth-message').inner_text(), page.locator('#auth-submit').is_disabled());page.locator('#auth-submit').click()
    page.wait_for_function("document.body.dataset.auth==='ready'",timeout=10000)
    assert 'PostgreSQL' in page.locator('#sales-live-indicator').inner_text()
    page.locator('button[data-tab="catalogos"]').click()
    assert page.locator('[data-master-action^="delete"]').count()==0
    assert page.locator('[data-merch-action="delete"]').count()==0
    page.locator('button[data-tab="ventas"]').click()
    page.locator('button[data-go="nuevaventa"]').click()
    page.locator('#sale-client').fill('Cliente de Prueba')
    page.locator('#sale-phone').fill('5512345678')
    page.locator('[data-sale-field="catalogProduct"]').first.select_option('prod_db_7')
    page.locator('[data-sale-field="quantity"]').first.fill('2')
    page.locator('#sale-initial-paid').fill('80')
    page.locator('#sale-notes').fill('Llevar en caja especial')
    page.locator('#sales-form button[type="submit"]').click()
    page.wait_for_function("document.querySelector('#detalleventa').hidden===false",timeout=10000)
    assert len(db['Venta'])==1
    assert db['Venta'][0]['Folio']=='V-1'
    assert db['PartidasVenta'][0]['Cantidad']==2
    assert db['Venta'][0]['Comentarios']=='Llevar en caja especial'
    assert 'Comentarios:' in page.locator('#sale-detail-content').inner_text()
    assert 'V-1' in page.locator('#sale-detail-content').inner_text()
    page.locator('#sale-edit-status').click()
    page.locator('#sale-edit-stage').select_option('entregado')
    page.locator('#sale-edit-payment').select_option('paid')
    page.locator('#sale-status-form button[type="submit"]').click()
    page.wait_for_function("document.querySelector('#sale-status-form').hidden===true",timeout=10000)
    assert db['Venta'][0]['EstatusPagoID']==1 and db['PartidasVenta'][0]['EstatusVentaID']==5
    page.locator('#sale-edit-full').click()
    assert page.locator('#sale-edit-parts [data-edit-product]').first.is_disabled()
    page.locator('#sale-edit-total').fill('200')
    page.locator('#sale-edit-comments').fill('  Recoger al mediodía  ')
    page.locator('#sale-edit-add-part').click()
    assert not page.locator('#sale-edit-parts [data-edit-product]').last.is_disabled()
    page.locator('#sale-edit-parts [data-edit-product]').last.select_option('prod_db_7')
    page.locator('#sale-edit-parts [data-edit-qty]').last.fill('2')
    page.locator('#sale-edit-add-part').click()
    assert page.locator('#sale-edit-parts [data-edit-part]').count()==3
    page.locator('#sale-edit-parts [data-edit-part-remove]').last.click()
    assert page.locator('#sale-edit-parts [data-edit-part]').count()==2
    page.locator('#sale-edit-parts [data-edit-qty]').first.fill('3')
    page.locator('#sale-full-edit-form button[type="submit"]').click()
    page.wait_for_function("document.querySelector('#sale-full-edit-form').hidden===true",timeout=10000)
    assert db['Venta'][0]['Total']==200
    assert db['PartidasVenta'][0]['Cantidad']==3
    assert len(db['PartidasVenta'])==2
    assert db['Venta'][0]['Comentarios']=='Recoger al mediodía'
    assert 'Recoger al mediodía' in page.locator('#sale-detail-content').inner_text()
    page.locator('button[data-tab="lealtad"]').click()
    assert page.locator('#loyalty-coming-title').is_visible()
    assert 'Estamos trabajando en ello' in page.locator('#loyalty-coming-title').inner_text()
    assert not page.locator('#loyalty-client').is_visible()
    assert any(x[1]=='registrar_venta' and x[2]=='negocio' for x in requests)
    assert not errors,(mobile,errors)
    print('OK mobile' if mobile else 'OK desktop','ventas, login, maestros sin eliminar, alta, lectura y edición')
    ctx.close()
  browser.close()
