"""Prueba integral opcional: python tests/loyalty_sales_ui_test.py"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json
ROOT=Path(__file__).resolve().parents[2]
PAGE='SubliGoris_Suite_v0_7_1_PUBLICA.html'
HTML=(ROOT/PAGE).read_text()
PUBLIC=(ROOT/'SubliGoris_Suite_v0_7_1_PUBLICA.html').read_text()
STORAGE_JS="""(saved) => {
  window.__store={...saved};
  Object.defineProperty(window,'localStorage',{configurable:true,value:{
    getItem(k){return Object.prototype.hasOwnProperty.call(window.__store,k)?window.__store[k]:null},
    setItem(k,v){window.__store[k]=String(v)},removeItem(k){delete window.__store[k]}
  }});
}"""

def load_app(page,source=HTML,saved=None):
    page.evaluate(STORAGE_JS,saved or {})
    page.set_content(source,wait_until='load')

def new_sale(page,customer,qty,discount=0,contact='',courtesy=False):
    page.locator('[data-tab="ventas"]').click()
    page.locator('[data-go="nuevaventa"]').click()
    assert page.locator('#sale-stage').is_disabled()
    assert page.locator('#sale-stage').input_value()=='registrado'
    assert page.locator('#nuevaventa #sale-courtesy').count()==1
    assert page.locator('#nuevaventa .sale-finance-controls #sale-courtesy').count()==1
    page.locator('#sale-client').fill(customer)
    page.locator('#sale-phone').fill(contact)
    page.locator('[data-sale-field="catalogProduct"]').first.select_option(label='Llavero Ham · $80.00')
    page.locator('[data-sale-field="quantity"]').first.fill(str(qty))
    page.locator('[data-sale-field="discount"]').first.fill(str(discount))
    if courtesy:
        page.locator('#sale-courtesy').check()
        assert page.locator('#sale-initial-paid').is_disabled()
    page.locator('#sales-form button[type="submit"]').click()
    page.locator('#detalleventa').wait_for(state='visible')
    return page.evaluate('''() => JSON.parse(localStorage.getItem('sg_suite_loyalty_07'))''')

with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
        context=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1)
        page=context.new_page()
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        fixture={'products':[{'id':'qa_p1','name':'Llavero Ham','price':80,'gain':40,'cat':'Llaveros','active':True}]}
        load_app(page,saved={'sg_suite_3d_05':json.dumps(fixture)})
        assert page.locator('#homeactive').inner_text()=='1',page.locator('#homeactive').inner_text()
        assert page.locator('#loyalty-purchase-form').count()==0
        page.locator('[data-tab="catalogo"]').click()
        assert page.locator('#catalogo #loyalty-reward-form').count()==1
        assert page.locator('#lealtad #loyalty-reward-form').count()==0
        # add a reward
        page.locator('#loyalty-reward-name').fill('Llavero de regalo')
        page.locator('#loyalty-reward-form button[type="submit"]').click()
        assert 'Llavero de regalo' in page.locator('#loyalty-rewards-list').inner_text()
        customer='Prueba lealtad 071'
        state=new_sale(page,customer,1,contact='+52 55 1234 5678')
        assert '55 1234 5678' in page.locator('#sale-detail-content').inner_text()
        assert len(state['movements'])==1 and state['customers'][0]['stamps']==0
        assert state['customers'][0]['balanceCents']==8000
        state=new_sale(page,customer,3,discount=20)
        assert len(state['movements'])==2
        assert state['customers'][0]['stamps']==3 and state['customers'][0]['balanceCents']==0
        state=new_sale(page,customer,1,courtesy=True)
        assert len(state['movements'])==2
        state=new_sale(page,customer,10)
        assert state['customers'][0]['stamps']==8 and state['customers'][0]['balanceCents']==30000
        page.locator('[data-tab="lealtad"]').click()
        page.locator('#loyalty-client').fill(customer)
        page.locator('#loyalty-client').dispatch_event('change')
        assert page.locator('#loyalty-count').inner_text()=='8 / 8'
        assert page.locator('.loyalty-redemption-wide').count()==1
        assert page.locator('#loyalty-gift-choice option').count()==2
        page.locator('#loyalty-gift-choice').select_option(label='Llavero de regalo')
        page.once('dialog',lambda d:d.accept())
        page.locator('#loyalty-redeem-button').click()
        assert page.locator('#loyalty-count').inner_text()=='0 / 8'
        assert page.locator('#loyalty-balance').inner_text().endswith('300.00')
        state=page.evaluate("() => JSON.parse(localStorage.getItem('sg_suite_loyalty_07'))")
        assert len(state['movements'])==4
        saved=page.evaluate('() => ({...window.__store})')
        page=context.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)))
        load_app(page,saved=saved)
        state=page.evaluate("() => JSON.parse(localStorage.getItem('sg_suite_loyalty_07'))")
        assert len(state['movements'])==4,'reloading should not duplicate loyalty movements'
        assert not errors,errors
        print('PASS: public HTML with isolated test product; sale->loyalty->redeem; no JS errors')
        # check public privacy
        public=context.new_page()
        load_app(public,PUBLIC)
        # shared context localStorage will be populated: inspect literal HTML source separately in package QA
        assert not public.locator('#loyalty-purchase-form').count()
        print('PASS: public HTML loads')
        browser.close()
