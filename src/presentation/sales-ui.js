import {normalizeName} from '../domain/text.js';
import {QUOTE_MERCHANDISE_ID} from '../data/defaults.js';
import {MONTH_NAMES,asMoney,computeSaleTotal,computeSaleCosts,saleTotal,saleProfit,saleBalance,salePaymentStatus,saleMonth,saleSummary} from '../domain/sales.js';
import {createSale,mergeHistoricalSales,normalizeSales,updateSaleStatuses,saleLineFromCatalog} from '../application/sales-service.js';
import {loadSales,persistSales} from '../infrastructure/sales-storage.js';

// Esta capa solo conoce DOM y casos de uso. No contiene cálculos de negocio.
const s$=id=>document.getElementById(id);
const sHtml=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sMoney=v=>v===null||v===undefined||!Number.isFinite(Number(v))?'No disponible':new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(Number(v));
const PAYMENT_LABELS={paid:'Pagado',pending:'Pendiente',partial:'Parcial',courtesy:'Cortesía',review:'Por revisar'};
const STAGE_LABELS={registrado:'Registrado',elaboracion:'En elaboración',pendiente:'Pendiente',listo:'Listo para entregar',entregado:'Entregado',sin_dato:'Sin dato'};
let salesState=loadSales(),saleUiCtx=null,salesLineNo=0,saleViewingId=null,remoteSalesService=null;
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
function sIsHistorical(sale){return sale.source==='google_sheet_pedidos'||String(sale.folio||'').startsWith('H-PEDIDOS-')}
function sIsRemote(sale){return sale.source==='postgres_sale'}
function sRecordedMonth(sale){return (sale.period&&sIsHistorical(sale))?sale.period:sale.date?new Intl.DateTimeFormat('es-MX',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(sale.date+'T12:00:00Z')):`${sale.period||'Sin periodo'}`}
function payBadge(sale){const code=salePaymentStatus(sale);return `<span class="sale-status ${sHtml(code)}">${sHtml(PAYMENT_LABELS[code]||'Por revisar')}</span>`}
function sRowProducts(sale){const items=sale.lines||[];return items.slice(0,2).map(l=>sHtml(l.name)).join(' · ')+(items.length>2?` · +${items.length-2} más`:'')}
function saleUnits(sale){return (sale.lines||[]).reduce((sum,line)=>sum+(Number(line.quantity)||0),0)}
// Los filtros usan valores de los registros, no un catálogo artificial de clientes/productos.
// Se normalizan las diferencias de espacios, acentos y mayúsculas sin alterar los nombres visibles.
function sPopulateDropdown(id,labels,placeholder){
  const element=s$(id),previous=element.value,unique=new Map();
  for(const raw of labels){const label=String(raw??'').trim();const key=normalizeName(label);if(key&&!unique.has(key))unique.set(key,label)}
  const entries=[...unique.entries()].sort((a,b)=>a[1].localeCompare(b[1],'es',{sensitivity:'base'}));
  element.innerHTML=`<option value="">${placeholder}</option>`+entries.map(([key,label])=>`<option value="${sHtml(key)}">${sHtml(label)}</option>`).join('');
  element.value=unique.has(previous)?previous:'';
}
function refreshSalesFilters(){
  sPopulateDropdown('sales-client',salesState.records.map(s=>s.client),'Todos los clientes');
  sPopulateDropdown('sales-product',salesState.records.flatMap(s=>(s.lines||[]).map(l=>l.name)),'Todos los productos');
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
  const client=s$('sales-client').value,product=s$('sales-product').value,month=s$('sales-period').value,payment=s$('sales-payment').value,merch=s$('sales-merch').value,stage=s$('sales-stage').value;
  return salesState.records.filter(sale=>{
    if(client&&normalizeName(sale.client)!==client)return false;
    if(product&&!(sale.lines||[]).some(l=>normalizeName(l.name)===product))return false;
    if(month&&saleMonth(sale)!==month)return false;
    if(payment&&salePaymentStatus(sale)!==payment)return false;
    if(stage&&sale.orderStatus!==stage)return false;
    if(merch&&!matchesMerch(sale,merch))return false;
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
  const list=filterSales();
  const stats=saleSummary(list);
  s$('sales-kpi-amount').textContent=sMoney(stats.amount);
  s$('sales-kpi-paid').textContent=sMoney(stats.markedPaid);
  s$('sales-kpi-due').textContent=sMoney(stats.identifiedDue);
  s$('sales-kpi-profit').textContent=sMoney(stats.recordedProfit);
  s$('sales-count').textContent=`${list.length} registro(s) encontrados · ${stats.reviewCount} con observaciones`;
  s$('sales-empty-note').hidden=list.length!==0;
  s$('sales-rows').innerHTML=list.map(sale=>{
    const total=saleTotal(sale),flag=(sale.flags||[]).length;
    return `<tr><td><strong>${sHtml(sRecordedMonth(sale))}</strong></td><td>${sHtml(sale.client)}</td><td title="${sHtml((sale.lines||[]).map(l=>l.name).join(' · '))}">${sRowProducts(sale)}</td><td class="num">${saleUnits(sale)}</td><td class="num"><strong>${sMoney(total)}</strong></td><td>${payBadge(sale)}</td><td>${sHtml(STAGE_LABELS[sale.orderStatus]||'Sin dato')}</td><td>${flag?`<span class="sale-status review" title="${flag} observaciones">⚠ ${flag} pendiente(s)</span>`:'<span class="status">Sin alertas</span>'}</td><td class="num"><div class="row-actions"><button class="btn small" data-sale-action="view" data-sale-id="${sHtml(sale.id)}" type="button">Detalle</button></div></td></tr>`;
  }).join('');
}
function detailFinance(sale){
  const total=saleTotal(sale),profit=saleProfit(sale);
  if(sIsRemote(sale))return [['Total almacenado en PostgreSQL',total],['Saldo identificable según el estatus',saleBalance(sale)]];
  const material=asMoney(sale.lines.reduce((a,l)=>a+Number(l.materialCost||0),0));
  const labor=asMoney(sale.lines.reduce((a,l)=>a+Number(l.laborCost||0),0));
  const other=asMoney(sale.lines.reduce((a,l)=>a+Number(l.otherCost||0),0));
  const due=saleBalance(sale);
  return [['Total original de venta',total],['Material / MP',material],['Insumos y mano de obra / MO',labor],...(other?[['Otros costos',other]]:[]),[sIsHistorical(sale)?'Ganancia anotada en Excel':'Utilidad estimada',profit],['Saldo pendiente identificado',due]];
}
function showSaleDetail(id){
  const sale=salesState.records.find(x=>x.id===id);if(!sale)return;
  saleViewingId=id;
  s$('sale-status-form').hidden=true;
  s$('sale-full-edit-form').hidden=true;
  const isOld=sIsHistorical(sale),status=salePaymentStatus(sale),due=saleBalance(sale);
  s$('sale-detail-summary').textContent=sIsRemote(sale)?'Datos consultados desde PostgreSQL. FechaRegistro es la fecha de registro, no necesariamente la fecha histórica del pedido. Los precios y abonos por partida no existen en el esquema actual.':isOld?'Importado sin alterar valores desde PEDIDOS. Las fechas exactas no están disponibles en el origen.':'Registro creado dentro de SubliGoris Suite.';
  const meta=[['Cliente',sale.client],['Contacto',sale.contactPhone||'No registrado'],['Referencia',sale.folio|| (isOld?`PEDIDOS · fila ${sale.sourceRow}`:sale.id)],['Fecha o período',sRecordedMonth(sale)],['Estatus de Pago',PAYMENT_LABELS[status]||status],['Estatus de Venta',STAGE_LABELS[sale.orderStatus]||'Sin dato'],[sIsRemote(sale)?'Abono recibido (no disponible en tabla)':isOld?'Estado original en Excel':'Pago inicial registrado',sIsRemote(sale)?'No registrado en el modelo':isOld?(sale.paymentLabel||'Sin dato'):sMoney(sale.paymentReceived)],['Saldo pendiente',sMoney(due)]];
  const products=(sale.lines||[]).map(l=>`<tr><td>${sHtml(l.name)}<div class="hint">${sHtml(merchandiseName(guessedMerchandise(l)))}</div></td><td class="num">${sHtml(l.quantity)}</td><td class="num">${sMoney(l.unitPrice)}</td><td class="num">${sMoney(l.extraCharge)}</td><td class="num">${sIsHistorical(sale)?'Incluido en Excel':sMoney(l.discount)}</td><td class="num">${sIsRemote(sale)?'No disponible':isOld?sMoney(sale.recordedTotal):sMoney(asMoney(l.quantity*l.unitPrice+l.extraCharge-l.discount))}</td></tr>`).join('');
  const flags=(sale.flags||[]).length?`<div class="note"><strong>Observaciones para revisar (${sale.flags.length})</strong><ul class="sale-warning-list">${sale.flags.map(x=>`<li>${sHtml(x)}</li>`).join('')}</ul>Los importes originales se conservan. Revisa las discrepancias antes de conciliarlas.</div>`:'<p class="hint">No se identificaron discrepancias automáticas en este registro.</p>';
  const snapshot=sale.history?.length?`<div class="panel"><div class="panel-head"><h3>Historial del registro</h3></div><div class="scroll"><table class="table"><thead><tr><th>Movimiento</th><th>Fecha</th><th>Motivo</th></tr></thead><tbody>${sale.history.map(h=>`<tr><td>${sHtml(h.action)}</td><td>${sHtml(h.at||'')}</td><td>${sHtml(h.action==='update_status'?`${STAGE_LABELS[h.fromOrderStatus]||'Sin dato'} → ${STAGE_LABELS[h.toOrderStatus]||'Sin dato'} · ${PAYMENT_LABELS[h.fromPaymentStatus]||'Por revisar'} → ${PAYMENT_LABELS[h.toPaymentStatus]||'Por revisar'}`:(h.reason||'—'))}</td></tr>`).join('')}</tbody></table></div></div>`:'';
  s$('sale-detail-content').innerHTML=`<div class="panel"><div class="panel-head"><h3>Información general</h3>${payBadge(sale)}</div><div class="sale-detail-grid">${meta.map(([a,b])=>`<div class="info"><small>${sHtml(a)}</small><strong>${sHtml(b)}</strong></div>`).join('')}</div>${sale.notes?`<div class="note"><strong>Comentarios:</strong> ${sHtml(sale.notes)}</div>`:''}${sale.deletionReason?`<div class="note"><strong>Motivo de baja:</strong> ${sHtml(sale.deletionReason)}</div>`:''}</div>
   <div class="panel"><div class="panel-head"><h3>Productos</h3><span class="hint">${sale.lines.length} partida(s)</span></div><div class="scroll"><table class="table sales-table"><thead><tr><th>Producto</th><th class="num">Cantidad</th><th class="num">Precio unitario</th><th class="num">Extra</th><th class="num">Descuento</th><th class="num">Importe</th></tr></thead><tbody>${products}</tbody></table></div></div>
   <div class="panel"><div class="panel-head"><h3>Desglose financiero</h3></div><div class="scroll"><table class="table sale-detail-finance"><thead><tr><th>Concepto</th><th class="num">Monto</th></tr></thead><tbody>${detailFinance(sale).map(([k,v])=>`<tr><td>${sHtml(k)}</td><td class="num">${sMoney(v)}</td></tr>`).join('')}</tbody></table></div>${flags}</div>${snapshot}`;
  s$('sale-edit-full').hidden=!remoteSalesService;
  sGo('detalleventa');
}
function salesNewRow(){
  const index=++salesLineNo,container=document.createElement('div');container.className='sale-line-card';container.dataset.saleLine=String(index);
  const available=sCatalog().products.filter(p=>p.active&&p.price!==null&&Number(p.price)>0).sort((a,b)=>a.name.localeCompare(b.name,'es'));
  const list='<option value="">Selecciona un producto</option>'+available.map(p=>`<option value="${sHtml(p.id)}">${sHtml(p.name)} · ${sMoney(p.price)}</option>`).join('');
  container.innerHTML=`<div class="sale-line-head"><h4>Producto ${index}</h4><button type="button" class="btn small" data-sales-remove>Quitar</button></div><div class="formgrid">
    <div class="field span4"><label>Elegir del Catálogo 3D *</label><select data-sale-field="catalogProduct" required>${list}</select></div>
    <div class="field span2"><label>Nombre del producto</label><input data-sale-field="name" maxlength="150" readonly placeholder="Se completa al seleccionar"></div>
    <div class="field span2"><label>Mercancía</label><select data-sale-field="merchandiseId" disabled><option value="mer_3d">Producto 3D</option></select></div>
    <div class="field"><label>Cantidad *</label><input data-sale-field="quantity" type="number" min="1" step="1" value="1" required></div>
    <div class="field"><label>Precio unitario (MXN)</label><input data-sale-field="unitPrice" type="number" min="0" step=".01" value="0" readonly></div>
    <div class="field"><label>Cargo extra total</label><input data-sale-field="extraCharge" type="number" min="0" step=".01" value="0"></div>
    <div class="field"><label>Descuento total</label><input data-sale-field="discount" type="number" min="0" step=".01" value="0"></div>
  </div><div class="sale-line-total">Importe de la partida: <strong data-sale-row-total>$0.00</strong></div>`;
  s$('sale-lines').append(container);updateSalePreview();
}
function sLineField(node,k){return node.querySelector(`[data-sale-field="${k}"]`)}
function sReadLines(preview=false){
  return [...s$('sale-lines').querySelectorAll('[data-sale-line]')].map(node=>{
    const get=k=>sLineField(node,k).value;
    const product=sCatalog().products.find(p=>p.id===get('catalogProduct')&&p.active&&Number(p.price)>0);
    if(!product)return {productId:null,name:'',merchandiseId:null,quantity:Number(get('quantity'))||0,unitPrice:0,extraCharge:Number(get('extraCharge'))||0,discount:Number(get('discount'))||0,materialCost:0,laborCost:0,otherCost:0};
    return saleLineFromCatalog(product,get('quantity'),get('extraCharge'),get('discount'));
  });
}
function updateSalePreview(){
  const rows=sReadLines(true),sum=computeSaleTotal(rows),courtesy=s$('sale-courtesy').checked;
  s$('sale-preview-total').textContent=sMoney(courtesy?0:sum);
  s$('sale-lines').querySelectorAll('[data-sale-line]').forEach((card,i)=>{const line=rows[i];card.querySelector('[data-sale-row-total]').textContent=sMoney(asMoney((line.quantity||0)*(line.unitPrice||0)+(line.extraCharge||0)-(line.discount||0)))});
}
// Coincidencias obtenidas del historial real: permite seleccionar o escribir un cliente nuevo.
let clientSuggestionIndex=-1;
function sClientMatches(query){
  const normalized=normalizeName(query),unique=new Map();
  if(!normalized)return [];
  const known=[...salesState.records.map(s=>s.client),...(remoteSalesService?.snapshot?.clients||[]).map(c=>c.Nombre)];
  for(const candidate of known){
    const name=String(candidate||'').trim(),key=normalizeName(name);
    if(key&&key.includes(normalized)&&!unique.has(key))unique.set(key,name);
  }
  return [...unique.values()].sort((a,b)=>{
    const prefixA=normalizeName(a).startsWith(normalized)?0:1;
    const prefixB=normalizeName(b).startsWith(normalized)?0:1;
    return prefixA-prefixB||a.localeCompare(b,'es',{sensitivity:'base'});
  }).slice(0,8);
}
function sHideClientSuggestions(){
  s$('sale-client-suggestions').hidden=true;
  s$('sale-client').setAttribute('aria-expanded','false');
  s$('sale-client').removeAttribute('aria-activedescendant');
  clientSuggestionIndex=-1;
}
function sShowClientSuggestions(){
  const matches=sClientMatches(s$('sale-client').value),box=s$('sale-client-suggestions');
  box.innerHTML=matches.map((name,i)=>`<button type="button" role="option" id="sale-client-option-${i}" aria-selected="false" data-client-suggestion="${sHtml(name)}">${sHtml(name)}</button>`).join('');
  box.hidden=matches.length===0;
  s$('sale-client').setAttribute('aria-expanded',String(matches.length>0));
  clientSuggestionIndex=-1;
}
function sCommitClientSuggestion(button){
  s$('sale-client').value=button.dataset.clientSuggestion;
  sHideClientSuggestions();s$('sale-client').focus();
}
function sHandleClientKeys(e){
  const box=s$('sale-client-suggestions');
  if(e.key==='Escape'){sHideClientSuggestions();return;}
  if(box.hidden)return;
  const buttons=[...box.querySelectorAll('[data-client-suggestion]')];
  if(!buttons.length)return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();clientSuggestionIndex=(clientSuggestionIndex+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
    buttons.forEach((b,i)=>b.setAttribute('aria-selected',String(i===clientSuggestionIndex)));
    s$('sale-client').setAttribute('aria-activedescendant',buttons[clientSuggestionIndex].id);
  }else if(e.key==='Enter'&&clientSuggestionIndex>=0){e.preventDefault();sCommitClientSuggestion(buttons[clientSuggestionIndex]);}
}
function sResetForm(){
  s$('sales-form').reset();sHideClientSuggestions();s$('sale-lines').innerHTML='';salesLineNo=0;
  const now=new Date(),localDay=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  s$('sale-date').value=localDay;s$('sale-stage').value='registrado';s$('sale-initial-paid').disabled=false;s$('sale-courtesy').closest('.sale-gift-option').classList.remove('selected');salesNewRow();
}
function sHandleProductChange(node){
  const productId=sLineField(node,'catalogProduct').value;
  const product=sCatalog().products.find(p=>p.id===productId&&p.active);
  sLineField(node,'name').value=product?.name||'';
  sLineField(node,'merchandiseId').value=QUOTE_MERCHANDISE_ID;
  sLineField(node,'unitPrice').value=product?.price??0;
  updateSalePreview();
}
async function reloadRemoteSales(){
  if(!remoteSalesService)return;
  const records=await remoteSalesService.load();
  salesState={schemaVersion:2,records};
  refreshSalesUI();
  s$('sales-live-indicator').textContent=`PostgreSQL · ${records.length} ventas · folios y estatus consultados en línea`;
}
export async function bindLiveSales(service){
  remoteSalesService=service;
  await reloadRemoteSales();
  s$('sales-import-json').disabled=true;
}
export function unbindLiveSales(){
  remoteSalesService=null;
  salesState=loadSales();
  s$('sales-import-json').disabled=false;
  s$('sales-live-indicator').textContent='No hay sesión remota. Las ventas anteriores permanecen en una copia local.';
  refreshSalesUI();
}
async function sSaveForm(e){e.preventDefault();
  const values={client:s$('sale-client').value,contactPhone:s$('sale-phone').value,date:s$('sale-date').value,orderStatus:'registrado',courtesy:s$('sale-courtesy').checked,paymentReceived:s$('sale-initial-paid').value,
    notes:s$('sale-notes').value,lines:sReadLines()};
  const button=s$('sales-form').querySelector('button[type="submit"]');button.disabled=true;
  try{
    if(!remoteSalesService)throw new Error('Inicia sesión y verifica el acceso a negocio.Venta antes de registrar.');
    if(values.lines.some(line=>!line.productId))throw new Error('Selecciona un producto de PostgreSQL para cada partida.');
    const result=await remoteSalesService.create(values);
    await reloadRemoteSales();
    const saved=salesState.records.find(x=>x.remoteId===Number(result.ID));
    if(saved){showSaleDetail(saved.id);try{const count=saleUiCtx.onSaleCreated?.({...saved,loyaltyAutoAccrue:true});sToast(count?'Venta guardada en PostgreSQL. Sellos locales acreditados.':'Venta guardada en PostgreSQL con folio '+result.Folio);}catch{ sToast('Venta guardada en PostgreSQL, pero falló la lealtad local.'); }}
    else{sGo('ventas');sToast('Venta '+result.Folio+' guardada en PostgreSQL.');}
  }catch(err){sToast(err.message)}finally{button.disabled=false;}
}
function sEditPartRow(line){
  const products=sCatalog().products.filter(p=>p.remoteId).sort((a,b)=>a.name.localeCompare(b.name,'es'));
  const existing=Boolean(line?.remoteId);
  const select='<option value="">Selecciona</option>'+products.map(p=>`<option value="${sHtml(p.id)}" ${line?.productId===p.id?'selected':''}>${sHtml(p.name)}</option>`).join('')+(existing&&!products.some(p=>p.id===line.productId)?`<option value="${sHtml(line.productId)}" selected>Producto no disponible · ID ${sHtml(line.productId)}</option>`:'');
  const row=document.createElement('div');row.className='formgrid sale-live-edit-part';row.dataset.editPart='true';if(existing)row.dataset.partId=String(line.remoteId);
  row.innerHTML=`<div class="field span4"><label>Producto</label><select data-edit-product required ${existing?'disabled title="Producto bloqueado para esta partida"':''}>${select}</select>${existing?'<span class="hint">Producto bloqueado. Puedes quitar la partida y agregar otra.</span>':''}</div><div class="field"><label>Cantidad</label><input type="number" min="1" step="1" value="${Number(line?.quantity)||1}" data-edit-qty required></div><div class="field span2"><label>Estatus de Venta</label><select data-edit-stage>${Object.entries(STAGE_LABELS).filter(([k])=>k!=='sin_dato').map(([k,label])=>`<option value="${sHtml(k)}" ${k===(line?.stage||'registrado')?'selected':''}>${sHtml(label)}</option>`).join('')}</select></div><div class="field"><label>Acción</label><button class="btn small" type="button" data-edit-part-remove>Quitar partida</button></div>`;
  s$('sale-edit-parts').append(row);
}
function sEditFullSale(){
  if(!remoteSalesService){sToast('Conecta PostgreSQL para editar.');return;}
  const sale=salesState.records.find(x=>x.id===saleViewingId);
  if(!sale||!sIsRemote(sale))return;
  s$('sale-status-form').hidden=true;
  s$('sale-full-edit-form').hidden=false;
  s$('sale-edit-client').value=sale.client;
  s$('sale-edit-phone').value=sale.contactPhone||'';
  s$('sale-edit-total').value=saleTotal(sale)??0;
  s$('sale-edit-comments').value=sale.notes||'';
  s$('sale-edit-full-payment').value=salePaymentStatus(sale)==='review'?'pending':salePaymentStatus(sale);
  s$('sale-edit-parts').innerHTML='';
  for(const item of sale.lines)sEditPartRow({...item,stage:({1:'registrado',2:'elaboracion',3:'pendiente',4:'listo',5:'entregado'}[item.remoteStageId]||'registrado')});
  s$('sale-edit-client').focus();
}
async function sSaveFullEdit(e){
  e.preventDefault();const sale=salesState.records.find(x=>x.id===saleViewingId);
  if(!sale||!remoteSalesService)return;
  const btn=s$('sale-full-edit-form').querySelector('[type="submit"]');btn.disabled=true;
  try{
    const values={client:s$('sale-edit-client').value,phone:s$('sale-edit-phone').value,total:s$('sale-edit-total').value,paymentStatus:s$('sale-edit-full-payment').value,comments:s$('sale-edit-comments').value,
      lines:[...s$('sale-edit-parts').querySelectorAll('[data-edit-part]')].map(row=>({partId:row.dataset.partId?`partida_pg_${row.dataset.partId}`:null,productId:row.querySelector('[data-edit-product]').value,quantity:row.querySelector('[data-edit-qty]').value,stageId:({registrado:1,elaboracion:2,pendiente:3,listo:4,entregado:5})[row.querySelector('[data-edit-stage]').value]}))};
    await remoteSalesService.updateDetails(sale.id,values);await reloadRemoteSales();showSaleDetail(sale.id);sToast('Venta actualizada en PostgreSQL.');
  }catch(err){sToast(err.message)}finally{btn.disabled=false;}
}
function sExportCSV(){
  const cell=value=>{let text=String(value??'');if(/^[=+\-@\t\r]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"'};
  const rows=[['ID','Origen','Fila Excel','Mes','Fecha','Cliente','Teléfono de contacto','Productos','Estado pago','Estado elaboración','Importe','Utilidad','Saldo','Activo','Observaciones revisión','Comentarios','Motivo baja']];
  salesState.records.forEach(s=>rows.push([s.id,s.source,s.sourceRow||'',saleMonth(s),s.date||'',s.client,s.contactPhone||'',s.lines.map(l=>`${l.name} x${l.quantity}`).join(' | '),PAYMENT_LABELS[salePaymentStatus(s)],STAGE_LABELS[s.orderStatus],saleTotal(s)??'',saleProfit(s)??'',saleBalance(s)??'',s.active!==false?'Sí':'No',(s.flags||[]).join(' / '),s.notes||'',s.deletionReason||'']));
  const blob=new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='SubliGoris_Ventas_v0_7_1_Privado.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);sToast('CSV de ventas exportado. Contiene información privada de clientes.');
}
export function initSalesUI({getCatalog,go,toast,onSaleCreated}){
  saleUiCtx={getCatalog,go,toast,onSaleCreated};
  document.addEventListener('subligoris:tab',e=>{if(e.detail==='ventas')refreshSalesUI();if(e.detail==='nuevaventa')sResetForm();});
  ['sales-client','sales-product','sales-period','sales-payment','sales-merch','sales-stage'].forEach(id=>s$(id).addEventListener('change',refreshSalesUI));
  s$('sales-clear').addEventListener('click',()=>{['sales-client','sales-product','sales-period','sales-payment','sales-merch','sales-stage'].forEach(id=>s$(id).value='');refreshSalesUI()});
  s$('sales-rows').addEventListener('click',e=>{const btn=e.target.closest('[data-sale-action]');if(!btn)return;const id=btn.dataset.saleId;
    if(btn.dataset.saleAction==='view')showSaleDetail(id);
  });
  s$('sale-client').addEventListener('input',sShowClientSuggestions);
  s$('sale-client').addEventListener('focus',sShowClientSuggestions);
  s$('sale-client').addEventListener('keydown',sHandleClientKeys);
  s$('sale-client-suggestions').addEventListener('pointerdown',e=>{if(e.target.closest('[data-client-suggestion]'))e.preventDefault()});
  s$('sale-client-suggestions').addEventListener('click',e=>{const b=e.target.closest('[data-client-suggestion]');if(b)sCommitClientSuggestion(b)});
  document.addEventListener('click',e=>{if(!e.target.closest('.client-autocomplete'))sHideClientSuggestions()});
  s$('sale-add-line').onclick=salesNewRow;
  s$('sale-lines').addEventListener('click',e=>{if(!e.target.closest('[data-sales-remove]'))return;const card=e.target.closest('[data-sale-line]');if(s$('sale-lines').children.length===1){sToast('Una venta necesita al menos un producto.');return}card.remove();updateSalePreview()});
  s$('sale-lines').addEventListener('change',e=>{const card=e.target.closest('[data-sale-line]');if(card&&e.target.dataset.saleField==='catalogProduct')sHandleProductChange(card);else updateSalePreview()});
  s$('sale-lines').addEventListener('input',updateSalePreview);
  ['sale-initial-paid'].forEach(id=>s$(id).addEventListener('input',updateSalePreview));
  s$('sale-courtesy').addEventListener('change',()=>{const bool=s$('sale-courtesy').checked;s$('sale-initial-paid').disabled=bool;if(bool)s$('sale-initial-paid').value='0';s$('sale-courtesy').closest('.sale-gift-option').classList.toggle('selected',bool);updateSalePreview()});
  s$('sale-edit-status').addEventListener('click',()=>{
    const sale=salesState.records.find(x=>x.id===saleViewingId);if(!sale)return;
    s$('sale-full-edit-form').hidden=true;
    s$('sale-edit-stage').value=sale.orderStatus||'sin_dato';
    s$('sale-edit-payment').value=salePaymentStatus(sale);
    s$('sale-status-form').hidden=false;
    s$('sale-edit-stage').focus();
  });
  s$('sale-cancel-status').addEventListener('click',()=>s$('sale-status-form').hidden=true);
  s$('sale-status-form').addEventListener('submit',async e=>{
    e.preventDefault();const sale=salesState.records.find(x=>x.id===saleViewingId);if(!sale)return;
    const button=s$('sale-status-form').querySelector('[type="submit"]');button.disabled=true;
    try{
      if(!remoteSalesService)throw new Error('Inicia sesión para actualizar la venta.');
      await remoteSalesService.updateStatuses(sale.id,{orderStatus:s$('sale-edit-stage').value,paymentStatus:s$('sale-edit-payment').value});
      await reloadRemoteSales();showSaleDetail(sale.id);sToast('Estatus actualizado en PostgreSQL.');
    }catch(err){sToast(err.message)}finally{button.disabled=false;}
  });
  s$('sale-edit-full').addEventListener('click',sEditFullSale);
  s$('sale-edit-add-part').addEventListener('click',()=>sEditPartRow());
  s$('sale-edit-parts').addEventListener('click',event=>{
    const btn=event.target.closest('[data-edit-part-remove]');if(!btn)return;
    if(s$('sale-edit-parts').children.length<=1){sToast('Una venta necesita al menos una partida.');return;}
    btn.closest('[data-edit-part]').remove();
  });
  s$('sale-edit-full-cancel').addEventListener('click',()=>s$('sale-full-edit-form').hidden=true);
  s$('sale-full-edit-form').addEventListener('submit',sSaveFullEdit);
  s$('sales-form').addEventListener('submit',sSaveForm);
  s$('sales-export-csv').onclick=sExportCSV;
  s$('sales-refresh-live').addEventListener('click',async()=>{
    if(!remoteSalesService){sToast('Inicia sesión para consultar PostgreSQL.');return;}
    const button=s$('sales-refresh-live');button.disabled=true;
    try{await reloadRemoteSales();sToast('Ventas actualizadas desde PostgreSQL.');}
    catch(error){sToast('No se pudieron actualizar las ventas: '+error.message);}
    finally{button.disabled=false;}
  });
  s$('sales-import-json').addEventListener('change',async e=>{
    if(remoteSalesService){window.alert('La importación histórica se realiza mediante el SQL de migración. Los datos de PostgreSQL no se reemplazan mediante JSON local.');e.target.value='';return;}
    const file=e.target.files[0];if(!file)return;
    try{const payload=JSON.parse(await file.text());const rows=payload.sales?.records||payload.records;
      if(!Array.isArray(rows)||rows.some(x=>!x||x.source!=='google_sheet_pedidos'||typeof x.id!=='string'||!Array.isArray(x.lines)))throw new Error('Selecciona el archivo privado de historial PEDIDOS.');
      if(!window.confirm(`¿Agregar los ${rows.length} registros del historial? Los IDs ya presentes no se duplicarán.`))return;
      const n=mergeHistoricalSales(salesState,rows);if(saveSales()){refreshSalesUI();sToast(`${n} registros históricos importados; ${rows.length-n} ya existían.`)}
    }catch(err){window.alert('No se pudo importar el historial: '+err.message)}finally{e.target.value=''}
  });
  refreshSalesUI();
}
