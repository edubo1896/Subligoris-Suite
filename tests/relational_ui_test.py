"""Ejecutar con: python tests/relational_ui_test.py (requiere Playwright + Chromium)."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
remote={
 'Productos':[{'ID':7,'Descripcion':'Llavero Rex','TipoProductoID':1,'Precio':80,'TemporadaID':None,'Observaciones':'Prueba remota','EstaActivo':True}],
 'TipoProducto':[{'ID':1,'Descripcion':'Llaveros'},{'ID':2,'Descripcion':'Figuras y Otros'}],
 'Temporada':[{'ID':1,'Descripcion':'Navidad'},{'ID':2,'Descripcion':'Halloween'},{'ID':3,'Descripcion':'Graduación'},{'ID':4,'Descripcion':'Día de Muertos'},{'ID':5,'Descripcion':'Año Nuevo'}],
 'TipoMercancia':[{'ID':1,'Descripcion':'Producto 3D'},{'ID':2,'Descripcion':'Papelería (Cricut)'},{'ID':3,'Descripcion':'Sublimación'}],
 'Insumos':[{'ID':1,'Descripcion':'Argolla simple','TipoMercanciaID':1,'EsEntrega':False,'CostoPaquete':100,'UnidadesPaquete':200}],
 'Configuracion':[{'ID':1,'Descripcion':'Filamento PLA','Valor':300},{'ID':5,'Descripcion':'Reserva por Fallos','Valor':15}]
}
with sync_playwright() as pw:
 browser=pw.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for mobile in [False,True]:
  context=browser.new_context(viewport={'width':400,'height':850} if mobile else {'width':1200,'height':900},accept_downloads=True)
  page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  # Sin credenciales reales: mock HTTPS Supabase para verificar la interfaz y el mapeo.
  def route_api(route):
   req=route.request
   path=req.url.split('/rest/v1/')[-1].split('?')[0]
   if '/auth/v1/token?' in req.url:
    payload={'access_token':'jwt-test','refresh_token':'refresh-test','expires_in':3600,'user':{'id':'aaa-bbb','email':'owner@example.com'}}
    return route.fulfill(status=200,body=json.dumps(payload),headers={'Content-Type':'application/json'})
   if req.method=='GET':data=remote.get(path,[])
   elif req.method=='PATCH':
    data=json.loads(req.post_data)
    target_id=int(req.url.split('ID=eq.')[1].split('&')[0]);row=next(x for x in remote[path] if x['ID']==target_id)
    row.update(data);data=[row]
   elif req.method=='POST':
    data=json.loads(req.post_data);data={'ID':max([r['ID'] for r in remote.get(path,[])] or [0])+1,**data}
    remote[path].append(data);data=[data]
   else:data=[]
   return route.fulfill(status=200,body=json.dumps(data),headers={'Content-Type':'application/json'})
  page.route('https://demo-project.supabase.co/**',route_api)
  page.evaluate("""() => {let store={};for(const name of ['localStorage','sessionStorage']) Object.defineProperty(window,name,{configurable:true,value:{getItem:k=>store[name+':'+k]??null,setItem:(k,v)=>{store[name+':'+k]=String(v)},removeItem:k=>{delete store[name+':'+k]}}});}""")
  page.evaluate("""(remote) => {
    window.fetch=async (url,options={})=>{
      const target=new URL(String(url));const method=options.method||'GET';let result=[];
      if(target.pathname.includes('/auth/v1/token'))result={access_token:'mock-token',refresh_token:'mock-refresh',expires_in:3600,user:{id:'owner-id',email:'owner@example.com'}};
      else {
        const table=target.pathname.split('/').pop();
        if(method==='GET')result=remote[table]||[];
        else if(method==='PATCH'){
          const id=Number(target.searchParams.get('ID').replace('eq.',''));
          const row=remote[table].find(x=>x.ID===id);Object.assign(row,JSON.parse(options.body));result=[row];
        }else if(method==='POST'){
          const payload=JSON.parse(options.body);const id=Math.max(0,...(remote[table]||[]).map(x=>x.ID))+1;
          const row={ID:id,...payload};remote[table].push(row);result=[row];
        }
      }
      return {ok:true,status:200,text:async()=>JSON.stringify(result)};
    };
  }""",remote)
  html=Path('/mnt/data/SubliGoris_Suite_v0_8_3_PUBLICA.html').read_text().replace("url: '', //","url: 'https://demo-project.supabase.co', //",1).replace("publishableKey: '', //","publishableKey: 'sb_publishable_mock_123', //",1)
  page.set_content(html,wait_until='load')
  page.locator('[data-tab="ajustes"]').first.click()
  assert page.locator('#relational-panel').is_visible()
  assert page.locator('#cloud-url').count()==0
  assert 'demo-project.supabase.co' in page.locator('#cloud-config-status').inner_text()
  page.locator('#cloud-email').fill('owner@example.com')
  page.locator('#cloud-password').fill('mockpassword')
  page.locator('#cloud-login').click()
  try: page.wait_for_function("document.querySelector('#cloud-identity').textContent.includes('owner@example.com')",timeout=5000)
  except Exception as e:
   print('CLOUD ERROR:',page.locator('#cloud-message').text_content(), 'JS',errors);raise
  page.locator('#rel-check').click();page.wait_for_function("document.querySelector('#rel-message').textContent.includes('Conexión correcta')")
  page.on('dialog',lambda d:d.accept())
  with page.expect_download() as download:
   page.locator('#rel-import').click()
  page.wait_for_function("document.querySelector('#rel-message').textContent.includes('Importación completada')")
  assert page.locator('#reserve').input_value()=='15'
  data=page.evaluate("JSON.parse(localStorage.getItem('sg_suite_3d_05'))")
  assert any(x.get('remoteId')==7 for x in data['products'])
  assert page.locator('#rel-plan').is_visible()
  # Editar un producto de la base, revisar y publicar el precio nuevo.
  page.locator('[data-tab="catalogo"]').click()
  page.locator('[data-action="edit-product"]').first.click()
  page.locator('#productprice').fill('91')
  page.locator('#productform').evaluate('(form)=>form.requestSubmit()')
  page.locator('[data-tab="ajustes"]').click()
  page.locator('#rel-plan').click()
  page.wait_for_function("document.querySelector('#rel-message').textContent.includes('1 productos modificados')")
  page.locator('#rel-publish').click()
  page.wait_for_function("document.querySelector('#rel-message').textContent.includes('Se guardaron 1 cambios')")
  assert not errors,(mobile,errors)
  print('UI OK', 'mobile' if mobile else 'desktop','products',len(data['products']))
  context.close()
 # Standalone builds must have no duplicate top-level identifiers.
 for path in ['/mnt/data/SubliGoris_Suite_v0_8_3_PUBLICA.html','/mnt/data/SubliGoris_Suite_v0_8_3.html']:
  context=browser.new_context();page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.evaluate("""() => {let store={};for(const name of ['localStorage','sessionStorage']) Object.defineProperty(window,name,{configurable:true,value:{getItem:k=>store[name+':'+k]??null,setItem:(k,v)=>{store[name+':'+k]=String(v)},removeItem:k=>{delete store[name+':'+k]}}});}""")
  page.set_content(Path(path).read_text(),wait_until='load')
  assert page.locator('[data-tab="ajustes"]').count()>0
  assert not errors,(path,errors)
  print('Standalone OK',Path(path).name)
  context.close()
 browser.close()
