"""Comprobación opcional de interfaz en Chromium/Playwright.
Ejecutar: python tests/quote_ui_test.py
Requiere playwright y un navegador Chromium instalado.
"""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html_path = root.parent / 'SubliGoris_Suite_v0_7_1_PUBLICA.html'
html = html_path.read_text(encoding='utf-8')


def load(context):
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.evaluate("""() => {
      let d={};Object.defineProperty(window,'localStorage',{configurable:true,value:{
        getItem:k=>d[k]??null,setItem:(k,v)=>{d[k]=v},removeItem:k=>delete d[k],
        clear:()=>{d={}},key:i=>Object.keys(d)[i]||null,
        get length(){return Object.keys(d).length}
      }});
    }""")
    page.set_content(html, wait_until='domcontentloaded')
    page.locator('button[data-tab="cotizador"]').click()
    assert page.locator('#cotizador').is_visible()
    return page, errors

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'), args=['--no-sandbox'])
    for width in (400, 1200):
        context = browser.new_context(viewport={'width': width, 'height': 900}, locale='es-MX')
        page, errors = load(context)
        cost = page.locator('#cost').inner_text()
        unit = page.locator('#unitcost').inner_text()
        price_by_tier = {}
        total_by_tier = {}
        profit_by_tier = {}
        for tier, label in (('economic', 'Económico'), ('recommended', 'Recomendado'), ('premium', 'Premium')):
            page.locator(f'input[name="quote-tier"][value="{tier}"]').check()
            assert page.locator('#quote-result-label').inner_text() == f'Venta estimada del lote · Costo {label}'
            assert page.locator('#cost').inner_text() == cost, 'Un precio no debe modificar los costos de producción'
            assert page.locator('#unitcost').inner_text() == unit
            assert page.locator(f'[data-quote-offer="{tier}"]').get_attribute('class').find('selected') >= 0
            price_by_tier[tier] = page.locator('#quote-breakdown-price').inner_text()
            total_by_tier[tier] = page.locator('#result-lot-sale').inner_text()
            profit_by_tier[tier] = page.locator('#result-lot-profit').inner_text()
            assert page.locator('#selected-quote-price').inner_text() == price_by_tier[tier]
            assert page.locator('#quote-breakdown-sale').inner_text() == total_by_tier[tier]
            assert page.locator('#selected-quote-total').inner_text() == total_by_tier[tier]
            assert page.locator('#quote-breakdown-profit').inner_text() == profit_by_tier[tier]
            assert page.locator('#selected-quote-profit').inner_text() == profit_by_tier[tier]
            assert page.locator('#quote-breakdown-margin').inner_text() == page.locator('#result-margin').inner_text()
            assert label in page.locator('#quotebreakdown').inner_text()
        assert len(set(price_by_tier.values())) == 3, price_by_tier
        assert len(set(total_by_tier.values())) == 3, total_by_tier
        assert len(set(profit_by_tier.values())) == 3, profit_by_tier
        # El nivel activo debe persistir mientras se cambia un dato de impresión.
        page.locator('input[name="quote-tier"][value="premium"]').check()
        old_total = page.locator('#result-lot-sale').inner_text()
        page.locator('#grams').fill('300')
        assert page.locator('#result-lot-sale').inner_text() != old_total
        assert 'Premium' in page.locator('#quote-result-label').inner_text()
        assert page.locator('#quote-breakdown-sale').inner_text() == page.locator('#result-lot-sale').inner_text()
        # El precio guardado en catálogo debe ser el precio premium seleccionado.
        premium_unit_price = page.locator('#selected-quote-price').inner_text()
        page.locator('#quotename').fill('Pieza prueba de desglose 064')
        page.locator('#quote-type').select_option(label='Soportes')
        page.locator('#save-quote-product').click()
        assert page.locator('#catalogo').is_visible()
        row = page.locator('#products tr').filter(has_text='Pieza Prueba de Desglose 064')
        assert row.count() == 1
        assert premium_unit_price in row.inner_text()
        assert not errors, errors
        print(f'PASS: {width}px; costo fijo {cost}; niveles {price_by_tier}; venta {total_by_tier}')
        context.close()
    browser.close()
