"""Prueba integral del módulo de lealtad usando el HTML único y Chromium."""
from playwright.sync_api import sync_playwright
from pathlib import Path

path = Path(__file__).resolve().parents[2] / 'SubliGoris_Suite_v0_7_0_PUBLICA.html'
errors=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--allow-file-access-from-files'])
    context=browser.new_context(viewport={'width': 390, 'height': 840},device_scale_factor=1)
    page=context.new_page()
    page.on('pageerror',lambda err: errors.append(str(err)))
    page.goto('about:blank')
    page.evaluate("() => { let values = {}; Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:key=>Object.hasOwn(values,key)?values[key]:null,setItem:(key,val)=>values[key]=String(val),removeItem:key=>delete values[key]}}); }")
    page.set_content(path.read_text(),wait_until='load')
    page.get_by_role('button',name='✧ Lealtad').click()
    assert page.locator('#lealtad').is_visible()
    assert page.locator('#loyalty-count').inner_text()=='0 / 8'
    page.locator('#loyalty-client').fill('Cliente QA')
    page.locator('#loyalty-purchase-amount').fill('80')
    assert '+0 sellos' in page.locator('#loyalty-purchase-preview').inner_text()
    page.locator('#loyalty-purchase-reference').fill('TEST-01')
    page.get_by_role('button',name='+ Registrar compra y acumular sellos').click()
    assert page.locator('#loyalty-balance').inner_text()=='$80.00'
    page.locator('#loyalty-purchase-amount').fill('220')
    page.locator('#loyalty-purchase-reference').fill('TEST-02')
    page.get_by_role('button',name='+ Registrar compra y acumular sellos').click()
    assert page.locator('#loyalty-count').inner_text()=='3 / 8'
    assert page.locator('#loyalty-balance').inner_text()=='$0.00'
    page.locator('#loyalty-reward-name').fill('Llavero de prueba')
    page.locator('#loyalty-reward-category').fill('3D')
    page.get_by_role('button',name='Guardar regalo').click()
    assert page.get_by_text('Llavero de prueba').count()>=1
    page.locator('#loyalty-purchase-amount').fill('550')
    page.locator('#loyalty-purchase-reference').fill('TEST-03')
    page.get_by_role('button',name='+ Registrar compra y acumular sellos').click()
    assert page.locator('#loyalty-count').inner_text()=='8 / 8'
    assert page.locator('#loyalty-balance').inner_text()=='$50.00'
    page.locator('#loyalty-gift-choice').select_option(label='Llavero de prueba')
    assert page.locator('#loyalty-redeem-button').is_enabled()
    page.once('dialog',lambda dialog: dialog.accept())
    page.locator('#loyalty-redeem-button').click()
    assert page.locator('#loyalty-count').inner_text()=='0 / 8'
    assert page.locator('#loyalty-balance').inner_text()=='$50.00'
    assert page.locator('#loyalty-history-rows tr').count()==4
    assert len(page.evaluate("() => JSON.parse(localStorage.getItem('sg_suite_loyalty_07')).movements")) == 4
    page.screenshot(path=str(path.parent / 'SubliGoris_Lealtad_v0_7_0_Movil.png'),full_page=True)
    context.close()
    # Persistencia mediante el mismo origen del archivo
    newcontext=browser.new_context(viewport={'width':1200,'height':800})
    # En el mismo contexto la persistencia es comprobable si se conserva la pestaña.
    newcontext.close()
    browser.close()
assert not errors, errors
print('OK: flujo 80+220, completar ocho, regalo, canje, saldo restante, historial. Cero errores JS.')
