import {SUPPLY_ITEMS} from '../data/defaults.js';
import {NUMERIC_CONFIG_KEYS,normalizeConfiguration,buildConfiguration} from '../application/configuration-service.js';
import {supplyUnitCost,parseSupplyEntry} from '../domain/supplies.js';
import {initTooltips} from './tooltips.js';
import {normalizeName} from '../domain/text.js';
import {normalizeData,productSeasonId,typeAssociationCount,assertTypeCanDeactivate,assertPrice} from '../domain/catalog.js';
import {saveProduct,upsertMaster,deactivate,reactivate,setSeasonForProducts} from '../application/catalog-service.js';
import {calculateQuote} from '../domain/quote.js';
import {loadCatalog,persistCatalog,loadConfig,persistConfig} from '../infrastructure/local-storage.js';

// Presentación: eventos, DOM y feedback al usuario. Las reglas del negocio viven fuera.
const $ = id=>document.getElementById(id);
const money = n => n===null || n===undefined || !Number.isFinite(Number(n)) ? 'Pendiente' : new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(Number(n));
const html = s => String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const shortDate = iso => {if(!iso)return '';const d=new Date(iso);return Number.isNaN(+d)?'':d.toLocaleString('es-MX',{dateStyle:'short',timeStyle:'short'})};
let data = loadCatalog();
let config=loadConfig();
let editingProduct=null, editingType=null, editingSeason=null, pendingDeactivation=null, currentMaster='types';
let selectedIds=new Set(), filteredIds=[];
let toastTimer;
function toast(message){const box=$('toast');box.textContent=message;box.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.hidden=true,3500)}
function save(){try{persistCatalog(data);return true}catch{toast('No fue posible guardar: exporta un respaldo desde Ajustes.');return false}}
function saveConfig(){
  const numeric=Object.fromEntries(NUMERIC_CONFIG_KEYS.map(key=>[key,$(key).value]));
  const supplies=Object.fromEntries(SUPPLY_ITEMS.map(item=>[item.id,{
    packageCost:$(`supply-${item.id}-cost`).value,units:$(`supply-${item.id}-units`).value
  }]));
  try{
    const updated=buildConfiguration(numeric,supplies);
    persistConfig(updated);config=updated;calc();
    toast('Configuración e insumos guardados.');
  }catch(error){toast(error.message);}
}
function typeById(id){return data.types.find(t=>t.id===id)}
function seasonById(id){return data.seasons.find(s=>s.id===id)}
function go(tab){document.querySelectorAll('main > section').forEach(s=>s.hidden=s.id!==tab);document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));if(tab==='catalogo')renderProducts();if(tab==='catalogos')renderMasters();if(tab==='nuevo'){if(editingProduct===null)resetProductForm();else fillProductForm();}if(tab==='inicio')renderHome();window.scrollTo(0,0)}
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.tab==='nuevo')editingProduct=null;go(b.dataset.tab)}));
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.go==='nuevo')editingProduct=null;go(b.dataset.go)}));
function renderHome(){$('homeactive').textContent=data.products.filter(p=>p.active).length;$('homeinactive').textContent=data.products.filter(p=>!p.active).length;$('homeseasons').textContent=data.seasons.filter(s=>s.active).length}
function refillSelect(el,options,chosen,placeholder){el.innerHTML=(placeholder===undefined?'':`<option value="">${html(placeholder)}</option>`)+options.map(x=>`<option value="${html(x.id)}">${html(x.name)}${x.active?'':' (inactivo)'}</option>`).join('');if(chosen!==undefined&&chosen!==null&&[...el.options].some(o=>o.value===chosen))el.value=chosen}
function refreshSelectors(){
  const catValue=$('category').value,seasonValue=$('seasonfilter').value,productValue=$('productcat').value,bulkValue=$('bulkseason').value,formSeasonValue=$('productseason').value;
  refillSelect($('category'),data.types,catValue,'Todos los tipos');refillSelect($('seasonfilter'),data.seasons,seasonValue,'Todas las temporadas');
  const avail=data.types.filter(t=>t.active||t.id===productValue);refillSelect($('productcat'),avail,productValue,'Selecciona un tipo');
  refillSelect($('bulkseason'),data.seasons.filter(s=>s.active),bulkValue,'Elegir temporada');
  refillSelect($('productseason'),data.seasons.filter(s=>s.active||s.id===formSeasonValue),formSeasonValue,'Sin temporada');
}
function getFiltered(){const q=normalizeName($('search').value),type=$('category').value,season=$('seasonfilter').value,status=$('statusfilter').value;
  const matches=data.products.filter(p=>{
    if(q&&!normalizeName(p.name).includes(q))return false;
    if(type&&p.typeId!==type)return false;
    if(season&&productSeasonId(p)!==season)return false;
    if(status==='active'&&!p.active||status==='inactive'&&p.active)return false;
    return true;
  });
  const sorter=$('sort').value;
  matches.sort((a,b)=>sorter==='priceAsc'?(a.price??Infinity)-(b.price??Infinity):sorter==='priceDesc'?(b.price??-Infinity)-(a.price??-Infinity):sorter==='gainDesc'?(b.gain??-Infinity)-(a.gain??-Infinity):a.name.localeCompare(b.name,'es'));
  return matches;
}
function renderProducts(){refreshSelectors();const list=getFiltered();filteredIds=list.filter(p=>p.active).map(p=>p.id);selectedIds=new Set([...selectedIds].filter(id=>filteredIds.includes(id)));
  $('count').textContent=list.length;

  $('products').innerHTML=list.map(p=>{
    const type=typeById(p.typeId),seasons=[seasonById(productSeasonId(p))].filter(Boolean);
    const tags=seasons.map(s=>`<span class="season-pill ${s.active?'':'off'}">${html(s.name)}</span>`).join('')||'<span class="muted">Sin temporada</span>';
    const reason=p.active?'':`<div class="hint"><strong>Motivo:</strong> ${html(p.deletionReason||'No indicado')}<br>${html(shortDate(p.deletedAt))}</div>`;
    return `<tr class="${p.active?'':'row-inactive'}">
    <td><input class="check-product" type="checkbox" data-select="${html(p.id)}" ${selectedIds.has(p.id)?'checked':''} ${p.active?'':'disabled'} aria-label="Seleccionar ${html(p.name)}"></td>
    <td><strong>${html(p.name)}</strong>${p.notes?`<button class="product-note-icon" type="button" data-product-note="${html(p.id)}" aria-label="Ver observaciones de ${html(p.name)}" aria-describedby="suite-tooltip" aria-expanded="false">ⓘ</button>`:''}${reason}</td>
    <td><span class="pill ${type?.active===false?'off':''}">${html(type?.name||'Sin tipo')}</span></td><td>${tags}</td>
    <td class="num">${p.price===null?'<span class="pending">Pendiente</span>':money(p.price)}</td>
    <td class="num">${p.gain===null?'<span class="pending">Pendiente</span>':`<span class="gain">${money(p.gain)}</span>`}</td>
    <td><span class="status ${p.active?'':'off'}">${p.active?'Activo':'Baja lógica'}</span></td>
    <td class="num"><div class="row-actions"><button type="button" class="btn small" data-action="edit-product" data-id="${html(p.id)}">Editar</button>${p.active?`<button type="button" class="btn small danger" data-action="deactivate-product" data-id="${html(p.id)}">Dar de baja</button>`:`<button type="button" class="btn small" data-action="restore-product" data-id="${html(p.id)}">Reactivar</button>`}</div></td></tr>`
  }).join('')||'<tr><td colspan="8" class="muted" style="text-align:center;padding:30px">No se encontraron productos con estos filtros.</td></tr>';
  updateBulkInfo();
}
function updateBulkInfo(){$('selectedcount').textContent=`${selectedIds.size} seleccionado${selectedIds.size===1?'':'s'}`;$('selectall').checked=filteredIds.length>0&&filteredIds.every(id=>selectedIds.has(id));$('selectall').indeterminate=selectedIds.size>0&&!$('selectall').checked;$('bulkapply').disabled=!selectedIds.size||!$('bulkseason').value}
['search','category','seasonfilter','statusfilter','sort'].forEach(id=>$(id).addEventListener('input',renderProducts));
$('resetfilters').addEventListener('click',()=>{['search','category','seasonfilter'].forEach(id=>$(id).value='');$('statusfilter').value='active';$('sort').value='name';selectedIds.clear();renderProducts()});
$('producttable').addEventListener('change',e=>{const c=e.target.closest('[data-select]');if(!c)return;c.checked?selectedIds.add(c.dataset.select):selectedIds.delete(c.dataset.select);updateBulkInfo()});
$('producttable').addEventListener('click',e=>{const btn=e.target.closest('button[data-action]');if(!btn)return;const p=data.products.find(x=>x.id===btn.dataset.id);if(!p)return;if(btn.dataset.action==='edit-product')editProduct(p.id);if(btn.dataset.action==='deactivate-product')openDeactivation('product',p);if(btn.dataset.action==='restore-product')restore('product',p.id)});
$('selectall').addEventListener('change',e=>{selectedIds=e.target.checked?new Set(filteredIds):new Set();renderProducts()});$('bulkseason').addEventListener('change',updateBulkInfo);
$('bulkapply').addEventListener('click',()=>{
  try{const sid=$('bulkseason').value;const season=seasonById(sid);
    const count=setSeasonForProducts(data,selectedIds,sid);
    save();selectedIds.clear();renderProducts();toast(`${count} producto(s) asignado(s) a ${season.name}.`);
  }catch(e){toast(e.message)}
});
function resetProductForm(){
  editingProduct=null;$('formtitle').textContent='Agregar producto';$('productform').reset();refreshSelectors();
  $('productcat').value='';$('productseason').value='';$('productnotes').value='';previewPrice();
}
function fillProductForm(){
  const p=data.products.find(x=>x.id===editingProduct);
  if(!p){resetProductForm();return}
  $('formtitle').textContent=`Editar producto: ${p.name}`;$('productname').value=p.name;
  refreshSelectors();
  if(![...$('productcat').options].some(o=>o.value===p.typeId)){
    const t=typeById(p.typeId);if(t)$('productcat').add(new Option(`${t.name} (inactivo)`,t.id));
  }
  $('productcat').value=p.typeId;$('productprice').value=p.price??'';
  const sid=productSeasonId(p);
  if(sid&&![...$('productseason').options].some(o=>o.value===sid)){
    const archived=seasonById(sid);if(archived)$('productseason').add(new Option(`${archived.name} (inactiva)`,sid));
  }
  $('productseason').value=sid;$('productnotes').value=p.notes||'';previewPrice();
}
function editProduct(id){editingProduct=id;go('nuevo')}
function previewPrice(){const raw=$('productprice').value,price=raw===''?null:Number(raw);const amount=price===null?0:Math.max(0,price);$('previewgain').textContent=price===null||price<=0?'—':money(amount*.5);$('previewinsumos').textContent=price===null||price<=0?'—':money(amount*.25);$('previewlabor').textContent=price===null||price<=0?'—':money(amount*.25)}
$('productprice').addEventListener('input',previewPrice);
$('cancel').onclick=$('cancelbottom').onclick=()=>{editingProduct=null;go('catalogo')};
$('productform').addEventListener('submit',e=>{
  e.preventDefault();
  try{
    // Validación independiente del HTML: tampoco permite guardar 0 al editar un producto.
    const price=assertPrice($('productprice').value);
    saveProduct(data,{
      id:editingProduct,name:$('productname').value,typeId:$('productcat').value,
      price,seasonId:$('productseason').value,notes:$('productnotes').value
    });
    if(!save())return;
    const edited=Boolean(editingProduct);editingProduct=null;selectedIds.clear();go('catalogo');
    toast(edited?'Producto actualizado.':'Producto registrado.');
  }catch(err){toast(err.message);if(/precio/i.test(err.message))$('productprice').focus()}
});
function renderMasters(){document.querySelectorAll('[data-master]').forEach(b=>b.classList.toggle('active',b.dataset.master===currentMaster));$('typespanel').hidden=currentMaster!=='types';$('seasonspanel').hidden=currentMaster!=='seasons';renderTypes();renderSeasons();refreshSelectors()}
function setMaster(which){currentMaster=which;renderMasters()}
document.querySelectorAll('[data-master]').forEach(b=>b.addEventListener('click',()=>setMaster(b.dataset.master)));
function masterRows(kind){const items=kind==='type'?data.types:data.seasons,show=$('showinactive'+(kind==='type'?'types':'seasons')).checked;
  return items.filter(x=>show||x.active).map(item=>{
    const count=kind==='type'?typeAssociationCount(data,item.id):data.products.filter(p=>productSeasonId(p)===item.id).length;
    const status=`<span class="status ${item.active?'':'off'}">${item.active?'Activo':'Baja lógica'}</span>`;
    return `<tr><td><strong>${html(item.name)}</strong>${item.active?'':`<div class="hint">Motivo: ${html(item.deletionReason||'No indicado')} · ${html(shortDate(item.deletedAt))}</div>`}</td><td>${count}${kind==='type'&&count>0?'<div class="hint">Baja bloqueada por asociación</div>':''}</td><td>${status}</td><td class="num"><div class="row-actions"><button class="btn small" data-master-action="edit-${kind}" data-id="${html(item.id)}" type="button">Editar</button>${item.active?`<button class="btn small danger" data-master-action="deactivate-${kind}" data-id="${html(item.id)}" type="button" ${kind==='type'&&count>0?'disabled title="Reasigna primero los productos asociados"':''}>Dar de baja</button>`:`<button class="btn small" data-master-action="restore-${kind}" data-id="${html(item.id)}" type="button">Reactivar</button>`}</div></td></tr>`
  }).join('')||'<tr><td colspan="4" style="padding:28px;text-align:center">No hay registros.</td></tr>';
}
function renderTypes(){$('typetable').innerHTML=masterRows('type')}
function renderSeasons(){$('seasontable').innerHTML=masterRows('season')}
function resetMasterForm(kind){if(kind==='type'){editingType=null;$('typeform').reset();$('typeformheading').textContent='Nuevo tipo de producto';$('typeformsubmit').textContent='Crear tipo';$('typecancel').hidden=true}else{editingSeason=null;$('seasonform').reset();$('seasonformheading').textContent='Nueva temporada';$('seasonformsubmit').textContent='Crear temporada';$('seasoncancel').hidden=true}}
$('typecancel').onclick=()=>resetMasterForm('type');$('seasoncancel').onclick=()=>resetMasterForm('season');
function startEditMaster(kind,id){const item=(kind==='type'?data.types:data.seasons).find(x=>x.id===id);if(!item)return;currentMaster=kind==='type'?'types':'seasons';renderMasters();if(kind==='type'){editingType=item.id;$('typename').value=item.name;$('typeformheading').textContent='Editar tipo de producto';$('typeformsubmit').textContent='Guardar cambios';$('typecancel').hidden=false;$('typename').focus()}else{editingSeason=item.id;$('seasonname').value=item.name;$('seasonformheading').textContent='Editar temporada';$('seasonformsubmit').textContent='Guardar cambios';$('seasoncancel').hidden=false;$('seasonname').focus()}}
function saveMaster(kind){
  const isType=kind==='type',id=isType?editingType:editingSeason,input=$(isType?'typename':'seasonname');
  try{
    saveMasterUseCase(kind,id,input.value);
    if(!save())return;
    resetMasterForm(kind);renderMasters();renderProducts();renderHome();toast(id?'Registro actualizado.':'Registro creado.');
  }catch(err){toast(err.message);input.focus()}
}
function saveMasterUseCase(kind,id,name){return upsertMaster(data,kind,{id,name})}
$('typeform').addEventListener('submit',e=>{e.preventDefault();saveMaster('type')});$('seasonform').addEventListener('submit',e=>{e.preventDefault();saveMaster('season')});
function clickMaster(e){const btn=e.target.closest('[data-master-action]');if(!btn)return;const [action,kind]=btn.dataset.masterAction.split('-');const entry=(kind==='type'?data.types:data.seasons).find(x=>x.id===btn.dataset.id);if(!entry)return;if(action==='edit')startEditMaster(kind,entry.id);if(action==='deactivate')openDeactivation(kind,entry);if(action==='restore')restore(kind,entry.id)}
$('typetable').addEventListener('click',clickMaster);$('seasontable').addEventListener('click',clickMaster);
$('showinactivetypes').addEventListener('change',renderTypes);$('showinactiveseasons').addEventListener('change',renderSeasons);
function recordFor(kind,id){return (kind==='product'?data.products:kind==='type'?data.types:data.seasons).find(r=>r.id===id)}
function openDeactivation(kind,record){if(!record.active)return;
  if(kind==='type'){try{assertTypeCanDeactivate(data,record.id)}catch(err){toast(err.message);return}}
  pendingDeactivation={kind,id:record.id};const label=kind==='product'?'producto':kind==='type'?'tipo de producto':'temporada';const affected=kind==='type'?data.products.filter(p=>p.typeId===record.id).length:kind==='season'?data.products.filter(p=>productSeasonId(p)===record.id).length:0;
  $('deactivationtitle').textContent=`Dar de baja ${label}`;
  $('deactivationdesc').textContent=`Vas a dar de baja «${record.name}». ${affected?`${affected} producto(s) mantendrán esta asociación histórica. `:''}No se eliminará físicamente. Para continuar, escribe el motivo de la baja y confirma.`;
  $('deactivationreason').value='';$('deactivationoverlay').hidden=false;document.body.style.overflow='hidden';$('deactivationreason').focus();
}
function closeDeactivation(){pendingDeactivation=null;$('deactivationoverlay').hidden=true;document.body.style.overflow=''}
$('closemodal').onclick=$('canceldeactivation').onclick=closeDeactivation;
$('deactivationoverlay').addEventListener('click',e=>{if(e.target===$('deactivationoverlay'))closeDeactivation()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('deactivationoverlay').hidden)closeDeactivation()});
$('deactivationform').addEventListener('submit',e=>{e.preventDefault();if(!pendingDeactivation)return;const reason=$('deactivationreason').value.trim();if(reason.length<5){$('deactivationreason').setCustomValidity('Escribe al menos cinco caracteres.');$('deactivationreason').reportValidity();$('deactivationreason').setCustomValidity('');return}
  const {kind,id}=pendingDeactivation;try{deactivate(data,kind,id,reason);selectedIds.delete(id);if(!save())return;closeDeactivation();refreshSelectors();renderProducts();renderMasters();renderHome();toast('Baja lógica registrada. El historial fue conservado.')}catch(err){toast(err.message);if(kind==='type')closeDeactivation()}
});
function restore(kind,id){const item=recordFor(kind,id);if(!item||item.active)return;if(!confirm(`¿Reactivar «${item.name}»? Su historial de bajas se conservará.`))return;try{reactivate(data,kind,id);if(!save())return;refreshSelectors();renderProducts();renderMasters();renderHome();toast('Registro reactivado.')}catch(err){toast(err.message)}}
// Cotizador: se conserva la lógica y los parámetros de la versión 0.1.
function val(id){return Math.max(0,Number($(id).value)||0)}
function calc(){
  if(!$('grams'))return;
  const advanced=$('advanced').checked;
  document.querySelectorAll('.detail').forEach(x=>x.classList.toggle('hide',!advanced));
  const inputs=Object.fromEntries(['grams','factor','supports','purge','hours','plates','pieces','modeling','packaging'].map(id=>[id,val(id)]));
  const result=calculateQuote({...inputs,advanced},config);
  $('cost').textContent=money(result.cost);$('unitcost').textContent=money(result.unit);
  $('sale').textContent=money(result.sale);$('profit').textContent=money(result.profit);
  $('details').textContent=`Material estimado: ${result.grams.toFixed(1)} g · ${result.plates} placa(s) · ${result.pieces} pieza(s) · ${val('colors')} color(es). Precio orientativo; el modo rápido no identifica automáticamente soportes ni purga.`;
}
document.querySelectorAll('#cotizador input,#cotizador select').forEach(x=>x.addEventListener('input',calc));
const CONFIG_UI = [
  {id:'filament',label:'Filamento PLA ($/kg)',step:'.01',help:'Costo total de 1 kilogramo de filamento PLA, en pesos mexicanos. Ejemplo: si la bobina de 1 kg te costó $300, escribe 300.'},
  {id:'electricity',label:'Electricidad ($/h)',step:'.01',help:'Costo estimado de electricidad por cada hora de impresión, en MXN. Ejemplo: 0.50 representa cincuenta centavos por hora. No ingreses el importe total de la factura de luz.'},
  {id:'wear',label:'Desgaste impresora ($/h)',step:'.01',help:'Monto que apartas por cada hora de uso de la impresora para mantenimiento y desgaste, en pesos mexicanos. Ejemplo: 2 significa $2 por hora.'},
  {id:'prep',label:'Preparación ($/placa)',step:'.01',help:'Costo de preparar cada placa de impresión, en MXN: limpieza, adhesivos u otros consumibles. Ejemplo: 5 representa $5 por placa.'},
  {id:'reserve',label:'Reserva por fallos (%)',step:'.01',max:'100',help:'Porcentaje adicional para cubrir fallos de impresión y desperdicio. Escribe solo el número, sin el signo %. Ejemplo: 10 equivale al 10 % del costo estimado.'},
  {id:'laborrate',label:'Mano de obra ($/h activa)',step:'.01',help:'Valor en pesos de una hora de trabajo MANUAL, como limpieza, retiro de soportes o ensamblaje. Ejemplo: 80 significa $80 por hora de trabajo activo.'},
  {id:'activehours',label:'Horas activas de trabajo por lote',step:'.25',help:'Tiempo total de trabajo manual invertido en todo el lote, expresado en horas decimales; excluye el tiempo en que la impresora trabaja sola. Ejemplo: 0.5 = 30 minutos.'},
  {id:'margin',label:'Margen de venta (%)',step:'.01',max:'95',help:'Porcentaje de margen que deseas obtener sobre el precio de venta, NO recargo sobre el costo. Escribe solo el número. Ejemplo: 50 significa vender al doble del costo estimado.'}
];
function helpControl(text,label){return `<button class="help-icon" type="button" data-help="${html(text)}" aria-label="Ayuda: ${html(label)}" aria-describedby="suite-tooltip" aria-expanded="false">ⓘ</button>`}
function initializeConfigFields(){
  $('baseconfigfields').innerHTML=CONFIG_UI.map(entry=>`<div class="field"><div class="label-with-help"><label for="${entry.id}">${html(entry.label)}</label>${helpControl(entry.help,entry.label)}</div><input type="number" inputmode="decimal" id="${entry.id}" min="0" ${entry.max?`max="${entry.max}"`:''} step="${entry.step}" required></div>`).join('');
  $('supplyfields').innerHTML=SUPPLY_ITEMS.map(item=>{
    const cost=`supply-${item.id}-cost`,units=`supply-${item.id}-units`;
    const costLabel=`Costo del paquete de ${item.name}`,unitsLabel='Unidades que contiene el paquete';
    const costHelp=`Ingresa el precio TOTAL pagado por un paquete de ${item.name}, en pesos mexicanos. Ejemplo: si el paquete completo costó $189, escribe 189; no el precio de una unidad.`;
    const unitsHelp=`Escribe la cantidad TOTAL de unidades que contiene un paquete de ${item.name}, usando un número entero positivo. Ejemplo: si el paquete trae 200 piezas, escribe 200. El costo unitario será costo del paquete ÷ unidades.`;
    return `<div class="supply-card" data-supply-card="${html(item.id)}"><h4>${html(item.name)}</h4><div class="formgrid"><div class="field"><div class="label-with-help"><label for="${cost}">${html(costLabel)}</label>${helpControl(costHelp,costLabel)}</div><input id="${cost}" type="number" inputmode="decimal" min="0" step=".01" placeholder="Ej. 189" data-supply-input="${html(item.id)}"></div><div class="field"><div class="label-with-help"><label for="${units}">${html(unitsLabel)}</label>${helpControl(unitsHelp,unitsLabel)}</div><input id="${units}" type="number" inputmode="numeric" min="1" step="1" placeholder="Ej. 200" data-supply-input="${html(item.id)}"></div></div><div class="supply-cost">Costo por unidad: <strong id="supply-${item.id}-unit">Pendiente</strong></div></div>`;
  }).join('');
  $('supplyfields').addEventListener('input',event=>{const id=event.target.dataset.supplyInput;if(id)showUnitCost(id)});
  fillConfigurationFields();
}
function showUnitCost(id){
  const c=$(`supply-${id}-cost`).value.trim(),u=$(`supply-${id}-units`).value.trim(),label=$(`supply-${id}-unit`);
  if(!c&&!u){label.textContent='Pendiente';return}
  try{
    const unit=supplyUnitCost(parseSupplyEntry(c,u,SUPPLY_ITEMS.find(x=>x.id===id)?.name||'insumo'));
    label.textContent=unit===null?'Pendiente':`${new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',minimumFractionDigits:2,maximumFractionDigits:4}).format(unit)} / unidad`;
  }catch{label.textContent='Completa o corrige ambos campos'}
}
function fillConfigurationFields(){
  NUMERIC_CONFIG_KEYS.forEach(k=>{$(k).value=config[k]});
  SUPPLY_ITEMS.forEach(item=>{
    const entry=config.supplies?.[item.id]||{};
    $(`supply-${item.id}-cost`).value=entry.packageCost??'';
    $(`supply-${item.id}-units`).value=entry.units??'';
    showUnitCost(item.id);
  });
}
initializeConfigFields();
initTooltips(id=>data.products.find(p=>p.id===id)?.notes||'');
$('saveconfig').onclick=saveConfig;
function download(filename,content,mime){const url=URL.createObjectURL(new Blob([content],{type:mime}));const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('csv').onclick=()=>{const csvSafe=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};const rows=[['ID','Producto','Tipo','Temporada','Precio','Ganancia','Observaciones','Estado','Motivo de baja','Fecha de baja'],...data.products.map(p=>[p.id,p.name,typeById(p.typeId)?.name||'',seasonById(productSeasonId(p))?.name||'',p.price??'',p.gain??'',p.notes||'',p.active?'Activo':'Baja lógica',p.deletionReason||'',p.deletedAt||''])];download('SubliGoris_Catalogo_3D_v0_4.csv','\ufeff'+rows.map(r=>r.map(csvSafe).join(',')).join('\r\n'),'text/csv;charset=utf-8');toast('CSV exportado, incluyendo los productos inactivos.')};
$('exportjson').onclick=()=>download('SubliGoris_Respaldo_Suite_v0_4.json',JSON.stringify({...data,config,exportedAt:new Date().toISOString()},null,2),'application/json');
$('importjson').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{const parsed=JSON.parse(await file.text());if(!parsed||!Array.isArray(parsed.products)||parsed.products.some(p=>!p||typeof p.name!=='string'))throw new Error('El archivo no contiene un catálogo válido.');if(!confirm('¿Reemplazar el catálogo, tipos y temporadas por el respaldo seleccionado? Se conservarán los datos que tenga el respaldo.'))return;const incoming=normalizeData(parsed);data=incoming;const newConfig=parsed.config&&typeof parsed.config==='object'?parsed.config:null;if(newConfig){config=normalizeConfiguration(newConfig);fillConfigurationFields();try{persistConfig(config)}catch{}}
  selectedIds.clear();editingProduct=null;resetMasterForm('type');resetMasterForm('season');save();refreshSelectors();renderProducts();renderMasters();renderHome();calc();toast('Respaldo importado correctamente.')
}catch(error){alert('No se pudo importar: '+error.message)}finally{e.target.value=''}});
refreshSelectors();renderHome();renderProducts();renderMasters();previewPrice();calc();
