import {normalizeName} from '../domain/text.js';
import {QUOTE_MERCHANDISE_ID} from '../data/defaults.js';
import {MONTH_NAMES,asMoney,computeSaleTotal,computeSaleCosts,saleTotal,saleProfit,saleBalance,salePaymentStatus,saleMonth,saleSummary} from '../domain/sales.js';
import {createSale,deactivateSale,reactivateSale,mergeHistoricalSales,normalizeSales} from '../application/sales-service.js';
import {loadSales,persistSales} from '../infrastructure/sales-storage.js';

// Esta capa solo conoce DOM y casos de uso. No contiene cálculos de negocio.
const s$=id=>document.getElementById(id);
const sHtml=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sMoney=v=>v===null||v===undefined||!Number.isFinite(Number(v))?'No disponible':new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(Number(v));
const PAYMENT_LABELS={paid:'Pagado',pending:'Pendiente',partial:'Parcial',courtesy:'Cortesía',review:'Por revisar'};
const STAGE_LABELS={registrado:'Registrado',elaboracion:'En elaboración',listo:'Listo para entregar',entregado:'Entregado',sin_dato:'Sin dato'};
let salesState=loadSales(),saleUiCtx=null,salesLineNo=0,saleViewingId=null,saleDeactivationId=null;
export function getSalesBackup(){return JSON.parse(JSON.stringify(salesState));}
export function restoreSalesBackup(payload){
  if(!payload||!Array.isArray(payload.records)||payload.records.some(x=>!x||typeof x.id!=='string'||typeof x.client!=='string'||!Array.isArray(x.lines)))throw new Error('El respaldo de ventas no tiene una estructura válida.');
  const incoming=normalizeSales(payload);
  persistSales(incoming);salesState=incoming;
  refreshSalesUI();
}
function sToast(msg){saleUiCtx.toast(msg)}
function saveSales(){try{persistSales(salesState);return true}catch{window.alert('No fue posible guardar la venta en este dispositivo. Exporta un respaldo y revisa el almacenamiento.');return false}}
function sCatalog(){return saleUiCtx.getCatalog()}
function sGo(tab){saleUiCtx.go(tab)}
function merchandiseName(id){return sCatalog().merchandise.find(m=>m.id===id)?.name||'Sin clasificar';}
function guessedMerchandise(line){
  if(line.merchandiseId)return line.merchandiseId;
  const compare=normalizeName(line.name||'');
  return sCatalog().products.some(p=>normalizeName(p.name)===compare)?QUOTE_MERCHANDISE_ID:'';
}
function matchesMerch(sale,id){
  return (sale.lines||[]).some(l=>id==='none'?!guessedMerchandise(l):guessedMerchandise(l)===id);
}
function sIsHistorical(sale){return sale.source==='google_sheet_pedidos'}
function sRecordedMonth(sale){return sale.date?new Intl.DateTimeFormat('es-MX',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(sale.date+'T12:00:00Z')):`${sale.period||'Sin mes'} · sin fecha exacta`}
function payBadge(sale){const code=salePaymentStatus(sale);return `<span class="sale-status ${sHtml(code)}">${sHtml(PAYMENT_LABELS[code]||'Por revisar')}</span>`}
function sRowProducts(sale){const items=sale.lines||[];return items.slice(0,2).map(l=>`${sHtml(l.name)} (${sHtml(l.quantity)})`).join(' · ')+(items.length>2?` · +${items.length-2} más`:'')}
function refreshSalesFilters(){
  const months=[...new Set(salesState.records.map(saleMonth))].filter(Boolean);
  months.sort((a,b)=>MONTH_NAMES.indexOf(a)-MONTH_NAMES.indexOf(b));
  const monthEl=s$('sales-period'),cur=monthEl.value;
  monthEl.innerHTML='<option value="">Todos los meses</option>'+months.map(m=>`<option value="${sHtml(m)}">${sHtml(m[0]+m.slice(1).toLowerCase())}</option>`).join('');
  monthEl.value=months.includes(cur)?cur:'';
  const merchEl=s$('sales-merch'),chosen=merchEl.value;
  merchEl.innerHTML='<option value="">Todas</option><option value="none">Sin clasificar</option>'+sCatalog().merchandise.map(m=>`<option value="${sHtml(m.id)}">${sHtml(m.name)}${m.active?'':' (inactiva)'}</option>`).join('');
  merchEl.value=[...merchEl.options].some(x=>x.value===chosen)?chosen:'';
}
function filterSales(){
  const q=normalizeName(s$('sales-search').value),month=s$('sales-period').value,payment=s$('sales-payment').value,merch=s$('sales-merch').value,stage=s$('sales-stage').value,act=s$('sales-active').value;
  return salesState.records.filter(sale=>{
    if(act==='active'&&sale.active===false||act==='inactive'&&sale.active!==false)return false;
    if(month&&saleMonth(sale)!==month)return false;
    if(payment&&salePaymentStatus(sale)!==payment)return false;
    if(stage&&sale.orderStatus!==stage)return false;
    if(merch&&!matchesMerch(sale,merch))return false;
    if(q&&!normalizeName([sale.client,...sale.lines.map(l=>l.name)].join(' ')).includes(q))return false;
    return true;
  }).sort((a,b)=>{
    const ad=a.date||'',bd=b.date||'';
    if(ad&&bd)return bd.localeCompare(ad);
    if(ad)return -1;if(bd)return 1;
    const ma=MONTH_NAMES.indexOf(saleMonth(a)),mb=MONTH_NAMES.indexOf(saleMonth(b));
    return mb-ma||Number(b.sourceRow||0)-Number(a.sourceRow||0);
  });
}
export function refreshSalesUI(){
  if(!saleUiCtx||!s$('sales-rows'))return;
  refreshSalesFilters();
  const stats=saleSummary(salesState.records);
  s$('sales-kpi-count').textContent=String(stats.count);
  s$('sales-kpi-amount').textContent=sMoney(stats.amount);
  s$('sales-kpi-paid').textContent=sMoney(stats.markedPaid);
  s$('sales-kpi-due').textContent=sMoney(stats.identifiedDue);
  s$('sales-kpi-profit').textContent=sMoney(stats.recordedProfit);
  const list=filterSales();
  s$('sales-count').textContent=`${list.length} registro(s) encontrados · ${stats.reviewCount} activo(s) con observaciones`;
  s$('sales-empty-note').hidden=list.length!==0;
  s$('sales-rows').innerHTML=list.map(sale=>{
    const total=saleTotal(sale),flag=(sale.flags||[]).length;
    return `<tr><td><strong>${sIsHistorical(sale)?`Excel · fila ${sale.sourceRow}`:sHtml(sale.id.slice(-8))}</strong><div class="hint">${sHtml(sRecordedMonth(sale))}</div></td><td>${sHtml(sale.client)}</td><td>${sRowProducts(sale)}</td><td class="num"><strong>${sMoney(total)}</strong></td><td>${payBadge(sale)}</td><td>${sHtml(STAGE_LABELS[sale.orderStatus]||'Sin dato')}</td><td>${flag?`<span class="sale-status review" title="${flag} observaciones">⚠ ${flag} pendiente(s)</span>`:'<span class="status">Sin alertas</span>'}</td><td class="num"><div class="row-actions"><button class="btn small" data-sale-action="view" data-sale-id="${sHtml(sale.id)}" type="button">Detalle</button>${sale.active===false?`<button class="btn small" data-sale-action="restore" data-sale-id="${sHtml(sale.id)}" type="button">Reactivar</button>`:`<button class="btn small" data-sale-action="deactivate" data-sale-id="${sHtml(sale.id)}" type="button">Baja</button>`}</div></td></tr>`;
  }).join('');
}
function detailFinance(sale){
  const total=saleTotal(sale),profit=saleProfit(sale);
  const material=asMoney(sale.lines.reduce((a,l)=>a+Number(l.materialCost||0),0));
  const labor=asMoney(sale.lines.reduce((a,l)=>a+Number(l.laborCost||0),0));
  const other=asMoney(sale.lines.reduce((a,l)=>a+Number(l.otherCost||0),0));
  const due=saleBalance(sale);
  return [['Total original de venta',total],['Material / MP',material],['Insumos y mano de obra / MO',labor],...(other?[['Otros costos',other]]:[]),[sIsHistorical(sale)?'Ganancia anotada en Excel':'Utilidad estimada',profit],['Saldo pendiente identificado',due]];
}
function showSaleDetail(id){
  const sale=salesState.records.find(x=>x.id===id);if(!sale)return;
  saleViewingId=id;
  const isOld=sIsHistorical(sale),status=salePaymentStatus(sale),due=saleBalance(sale);
  s$('sale-detail-summary').textContent=isOld?'Importado sin alterar valores desde PEDIDOS. Las fechas exactas no están disponibles en el origen.':'Registro creado dentro de SubliGoris Suite.';
  const meta=[['Cliente',sale.client],['Referencia',isOld?`PEDIDOS · fila ${sale.sourceRow}`:sale.id],['Fecha o período',sRecordedMonth(sale)],['Pago',PAYMENT_LABELS[status]||status],['Elaboración',STAGE_LABELS[sale.orderStatus]||'Sin dato'],['Estado de registro',sale.active===false?'Baja lógica':'Activo'],[isOld?'Estado original':'Pago recibido',isOld?(sale.paymentLabel||'Sin dato'):sMoney(sale.paymentReceived)],['Saldo pendiente',sMoney(due)]];
  const products=(sale.lines||[]).map(l=>`<tr><td>${sHtml(l.name)}<div class="hint">${sHtml(merchandiseName(guessedMerchandise(l)))}</div></td><td class="num">${sHtml(l.quantity)}</td><td class="num">${sMoney(l.unitPrice)}</td><td class="num">${sMoney(l.extraCharge)}</td><td class="num">${sIsHistorical(sale)?'Incluido en Excel':sMoney(l.discount)}</td><td class="num">${isOld?sMoney(sale.recordedTotal):sMoney(asMoney(l.quantity*l.unitPrice+l.extraCharge-l.discount))}</td></tr>`).join('');
  const flags=(sale.flags||[]).length?`<div class="note"><strong>Observaciones para revisar (${sale.flags.length})</strong><ul class="sale-warning-list">${sale.flags.map(x=>`<li>${sHtml(x)}</li>`).join('')}</ul>Se conservan los importes originales. Corrige el origen antes de conciliarlos manualmente.</div>`:'<p class="hint">No se identificaron discrepancias automáticas en este registro.</p>';
  const snapshot=sale.history?.length?`<div class="panel"><div class="panel-head"><h3>Historial del registro</h3></div><div class="scroll"><table class="table"><thead><tr><th>Movimiento</th><th>Fecha</th><th>Motivo</th></tr></thead><tbody>${sale.history.map(h=>`<tr><td>${sHtml(h.action)}</td><td>${sHtml(h.at||'')}</td><td>${sHtml(h.reason||'—')}</td></tr>`).join('')}</tbody></table></div></div>`:'';
  s$('sale-detail-content').innerHTML=`<div class="panel"><div class="panel-head"><h3>Información general</h3>${payBadge(sale)}</div><div class="sale-detail-grid">${meta.map(([a,b])=>`<div class="info"><small>${sHtml(a)}</small><strong>${sHtml(b)}</strong></div>`).join('')}</div>${sale.notes?`<div class="note"><strong>Observaciones:</strong> ${sHtml(sale.notes)}</div>`:''}${sale.deletionReason?`<div class="note"><strong>Motivo de baja:</strong> ${sHtml(sale.deletionReason)}</div>`:''}</div>
   <div class="panel"><div class="panel-head"><h3>Productos</h3><span class="hint">${sale.lines.length} partida(s)</span></div><div class="scroll"><table class="table sales-table"><thead><tr><th>Producto</th><th class="num">Cantidad</th><th class="num">Precio unitario</th><th class="num">Extra</th><th class="num">Descuento</th><th class="num">Importe</th></tr></thead><tbody>${products}</tbody></table></div></div>
   <div class="panel"><div class="panel-head"><h3>Desglose financiero</h3></div><div class="scroll"><table class="table sale-detail-finance"><thead><tr><th>Concepto</th><th class="num">Monto</th></tr></thead><tbody>${detailFinance(sale).map(([k,v])=>`<tr><td>${sHtml(k)}</td><td class="num">${sMoney(v)}</td></tr>`).join('')}</tbody></table></div>${flags}</div>${snapshot}`;
  sGo('detalleventa');
}
function salesNewRow(){
  const index=++salesLineNo,container=document.createElement('div');container.className='sale-line-card';container.dataset.saleLine=String(index);
  const available=sCatalog().products.filter(p=>p.active&&p.price!==null).sort((a,b)=>a.name.localeCompare(b.name,'es'));
  const list='<option value="">Personalizado / no registrado</option>'+available.map(p=>`<option value="${sHtml(p.id)}">${sHtml(p.name)} · ${sMoney(p.price)}</option>`).join('');
  const merch=sCatalog().merchandise.filter(m=>m.active).map(m=>`<option value="${sHtml(m.id)}">${sHtml(m.name)}</option>`).join('');
  container.innerHTML=`<div class="sale-line-head"><h4>Producto ${index}</h4><button type="button" class="btn small" data-sales-remove>Quitar</button></div><div class="formgrid">
    <div class="field span4"><label>Elegir del Catálogo 3D (opcional)</label><select data-sale-field="catalogProduct">${list}</select></div>
    <div class="field span2"><label>Nombre del producto *</label><input data-sale-field="name" maxlength="150" required placeholder="Ej. Llavero personalizado"></div>
    <div class="field span2"><label>Mercancía</label><select data-sale-field="merchandiseId"><option value="">Sin clasificar</option>${merch}</select></div>
    <div class="field"><label>Cantidad *</label><input data-sale-field="quantity" type="number" min="1" step="1" value="1" required></div>
    <div class="field"><label>Precio unitario (MXN) *</label><input data-sale-field="unitPrice" type="number" min="0" step=".01" value="0" required></div>
    <div class="field"><label>Cargo extra total</label><input data-sale-field="extraCharge" type="number" min="0" step=".01" value="0"></div>
    <div class="field"><label>Descuento total</label><input data-sale-field="discount" type="number" min="0" step=".01" value="0"></div>
    <div class="field"><label>Materiales (total)</label><input data-sale-field="materialCost" type="number" min="0" step=".01" value="0"></div>
    <div class="field"><label>Mano de obra (total)</label><input data-sale-field="laborCost" type="number" min="0" step=".01" value="0"></div>
    <div class="field span2"><label>Otros gastos de esta partida</label><input data-sale-field="otherCost" type="number" min="0" step=".01" value="0"></div>
  </div><div class="sale-line-total">Importe de la partida: <strong data-sale-row-total>$0.00</strong></div>`;
  s$('sale-lines').append(container);updateSalePreview();
}
function sLineField(node,k){return node.querySelector(`[data-sale-field="${k}"]`)}
function sReadLines(preview=false){
  return [...s$('sale-lines').querySelectorAll('[data-sale-line]')].map(node=>{
    const get=k=>sLineField(node,k).value;
    return {productId:get('catalogProduct')||null,name:get('name'),merchandiseId:get('merchandiseId')||null,quantity:preview?Number(get('quantity'))||0:get('quantity'),
      unitPrice:preview?Number(get('unitPrice'))||0:get('unitPrice'),extraCharge:preview?Number(get('extraCharge'))||0:get('extraCharge'),discount:preview?Number(get('discount'))||0:get('discount'),
      materialCost:preview?Number(get('materialCost'))||0:get('materialCost'),laborCost:preview?Number(get('laborCost'))||0:get('laborCost'),otherCost:preview?Number(get('otherCost'))||0:get('otherCost')};
  });
}
function updateSalePreview(){
  const rows=sReadLines(true),sum=computeSaleTotal(rows),cost=computeSaleCosts(rows),received=Number(s$('sale-initial-paid').value)||0,courtesy=s$('sale-courtesy').checked;
  s$('sale-preview-total').textContent=sMoney(sum);
  s$('sale-preview-cost').textContent=sMoney(cost);
  s$('sale-preview-profit').textContent=sMoney(courtesy?-cost:asMoney(sum-cost));
  s$('sale-preview-balance').textContent=sMoney(courtesy?0:asMoney(Math.max(0,sum-received)));
  s$('sale-preview-warning').textContent=courtesy?'Esta venta será una cortesía; el importe comercial no se considerará cobrado y sus costos seguirán siendo gasto.':'La utilidad es una estimación basada en los costos de cada partida. Un pedido pendiente no equivale a dinero cobrado.';
  s$('sale-lines').querySelectorAll('[data-sale-line]').forEach((card,i)=>{const line=rows[i];card.querySelector('[data-sale-row-total]').textContent=sMoney(asMoney((line.quantity||0)*(line.unitPrice||0)+(line.extraCharge||0)-(line.discount||0)))});
}
function sResetForm(){
  s$('sales-form').reset();s$('sale-lines').innerHTML='';salesLineNo=0;
  const now=new Date(),localDay=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  s$('sale-date').value=localDay;s$('sale-initial-paid').disabled=false;salesNewRow();
}
function sHandleProductChange(node){
  const productId=sLineField(node,'catalogProduct').value;
  const product=sCatalog().products.find(p=>p.id===productId);
  if(product){
    sLineField(node,'name').value=product.name;sLineField(node,'merchandiseId').value=QUOTE_MERCHANDISE_ID;sLineField(node,'unitPrice').value=product.price;
    node.dataset.materialUnit=String(product.supplyAmount??0);node.dataset.laborUnit=String(product.laborAmount??0);
    node.dataset.materialAuto='true';node.dataset.laborAuto='true';sSyncCatalogCosts(node);
  } else {node.dataset.materialAuto='false';node.dataset.laborAuto='false';}
  updateSalePreview();
}
function sSyncCatalogCosts(node){
  const qty=Math.max(0,Number(sLineField(node,'quantity').value)||0);
  if(node.dataset.materialAuto==='true')sLineField(node,'materialCost').value=asMoney(qty*Number(node.dataset.materialUnit||0));
  if(node.dataset.laborAuto==='true')sLineField(node,'laborCost').value=asMoney(qty*Number(node.dataset.laborUnit||0));
}
function sSaveForm(e){e.preventDefault();
  const values={client:s$('sale-client').value,date:s$('sale-date').value,orderStatus:s$('sale-stage').value,courtesy:s$('sale-courtesy').checked,paymentReceived:s$('sale-initial-paid').value,
    notes:s$('sale-notes').value,lines:sReadLines()};
  try{const created=createSale(salesState,values);if(!saveSales()){salesState.records=salesState.records.filter(x=>x.id!==created.id);return;}
    refreshSalesUI();sToast('Venta registrada y guardada.');showSaleDetail(created.id);
  }catch(err){sToast(err.message)}
}
function sOpenDeactivation(id){saleDeactivationId=id;s$('sale-deactivate-reason').value='';s$('sale-deactivate-overlay').hidden=false;document.body.style.overflow='hidden';s$('sale-deactivate-reason').focus()}
function sCloseDeactivation(){saleDeactivationId=null;s$('sale-deactivate-overlay').hidden=true;document.body.style.overflow=''}
function sExportCSV(){
  const cell=value=>{let text=String(value??'');if(/^[=+\-@\t\r]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"'};
  const rows=[['ID','Origen','Fila Excel','Mes','Fecha','Cliente','Productos','Estado pago','Estado elaboración','Importe','Utilidad','Saldo','Activo','Observaciones revisión','Motivo baja']];
  salesState.records.forEach(s=>rows.push([s.id,s.source,s.sourceRow||'',saleMonth(s),s.date||'',s.client,s.lines.map(l=>`${l.name} x${l.quantity}`).join(' | '),PAYMENT_LABELS[salePaymentStatus(s)],STAGE_LABELS[s.orderStatus],saleTotal(s)??'',saleProfit(s)??'',saleBalance(s)??'',s.active!==false?'Sí':'No',(s.flags||[]).join(' / '),s.deletionReason||'']));
  const blob=new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='SubliGoris_Ventas_v0_6_Privado.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);sToast('CSV de ventas exportado. Contiene información privada de clientes.');
}
export function initSalesUI({getCatalog,go,toast}){
  saleUiCtx={getCatalog,go,toast};
  document.addEventListener('subligoris:tab',e=>{if(e.detail==='ventas')refreshSalesUI();if(e.detail==='nuevaventa')sResetForm();});
  ['sales-search','sales-period','sales-payment','sales-merch','sales-stage','sales-active'].forEach(id=>s$(id).addEventListener(id==='sales-search'?'input':'change',refreshSalesUI));
  s$('sales-clear').addEventListener('click',()=>{['sales-search','sales-period','sales-payment','sales-merch','sales-stage'].forEach(id=>s$(id).value='');s$('sales-active').value='active';refreshSalesUI()});
  s$('sales-rows').addEventListener('click',e=>{const btn=e.target.closest('[data-sale-action]');if(!btn)return;const id=btn.dataset.saleId;
    if(btn.dataset.saleAction==='view')showSaleDetail(id);
    if(btn.dataset.saleAction==='deactivate')sOpenDeactivation(id);
    if(btn.dataset.saleAction==='restore'&&window.confirm('¿Reactivar esta venta? Se conservará su historial.')){try{reactivateSale(salesState,id);if(saveSales()){refreshSalesUI();sToast('Venta reactivada.')}}catch(err){sToast(err.message)}}
  });
  s$('sale-add-line').onclick=salesNewRow;
  s$('sale-lines').addEventListener('click',e=>{if(!e.target.closest('[data-sales-remove]'))return;const card=e.target.closest('[data-sale-line]');if(s$('sale-lines').children.length===1){sToast('Una venta necesita al menos un producto.');return}card.remove();updateSalePreview()});
  s$('sale-lines').addEventListener('change',e=>{const card=e.target.closest('[data-sale-line]');if(card&&e.target.dataset.saleField==='catalogProduct')sHandleProductChange(card);else updateSalePreview()});
  s$('sale-lines').addEventListener('input',e=>{
    const node=e.target.closest('[data-sale-line]');
    if(node){
      if(e.target.dataset.saleField==='quantity')sSyncCatalogCosts(node);
      if(e.target.dataset.saleField==='materialCost')node.dataset.materialAuto='false';
      if(e.target.dataset.saleField==='laborCost')node.dataset.laborAuto='false';
    }
    updateSalePreview();
  });
  ['sale-initial-paid'].forEach(id=>s$(id).addEventListener('input',updateSalePreview));
  s$('sale-courtesy').addEventListener('change',()=>{const bool=s$('sale-courtesy').checked;s$('sale-initial-paid').disabled=bool;if(bool)s$('sale-initial-paid').value='0';updateSalePreview()});
  s$('sales-form').addEventListener('submit',sSaveForm);
  s$('sales-export-csv').onclick=sExportCSV;
  s$('sale-deactivate-close').onclick=s$('sale-deactivate-cancel').onclick=sCloseDeactivation;
  s$('sale-deactivate-overlay').addEventListener('click',e=>{if(e.target===s$('sale-deactivate-overlay'))sCloseDeactivation()});
  s$('sale-deactivate-form').addEventListener('submit',e=>{e.preventDefault();try{deactivateSale(salesState,saleDeactivationId,s$('sale-deactivate-reason').value);if(saveSales()){sCloseDeactivation();refreshSalesUI();sToast('Baja lógica registrada con motivo.')}}catch(err){sToast(err.message)}});
  s$('sales-import-json').addEventListener('change',async e=>{
    const file=e.target.files[0];if(!file)return;
    try{const payload=JSON.parse(await file.text());const rows=payload.sales?.records||payload.records;
      if(!Array.isArray(rows)||rows.some(x=>!x||x.source!=='google_sheet_pedidos'||typeof x.id!=='string'||!Array.isArray(x.lines)))throw new Error('Selecciona el archivo privado de historial PEDIDOS.');
      if(!window.confirm(`¿Agregar los ${rows.length} registros del historial? Los IDs ya presentes no se duplicarán.`))return;
      const n=mergeHistoricalSales(salesState,rows);if(saveSales()){refreshSalesUI();sToast(`${n} registros históricos importados; ${rows.length-n} ya existían.`)}
    }catch(err){window.alert('No se pudo importar el historial: '+err.message)}finally{e.target.value=''}
  });
  refreshSalesUI();
}
