import {QUOTE_MERCHANDISE_ID} from '../data/defaults.js';
import {supplyCatalog,createCustomSupply} from '../domain/supply-catalog.js';
import {merchandiseAssociationCount,assertMerchandiseCanDeactivate} from '../domain/merchandise.js';
import {upsertMerchandise} from '../application/merchandise-service.js';
import {quoteExtraLines,saveQuotedProduct} from '../application/quote-service.js';
import {NUMERIC_CONFIG_KEYS,normalizeConfiguration,buildConfiguration} from '../application/configuration-service.js';
import {supplyUnitCost,parseSupplyEntry} from '../domain/supplies.js';
import {initTooltips} from './tooltips.js';
import {normalizeName} from '../domain/text.js';
import {normalizeData,productSeasonId,typeAssociationCount,assertTypeCanDeactivate,assertPrice} from '../domain/catalog.js';
import {saveProduct,upsertMaster} from '../application/catalog-service.js';
import {calculateQuote,selectQuoteOffer} from '../domain/quote.js';
import {loadCatalog,persistCatalog,loadConfig,persistConfig} from '../infrastructure/local-storage.js';
import {initSalesUI,getSalesBackup,restoreSalesBackup,refreshSalesUI,bindLiveSales,unbindLiveSales} from './sales-ui.js';
import {createLiveSalesService} from '../application/live-sales-service.js';
import {SupabaseSalesRepository} from '../infrastructure/supabase-sales-rest.js';
import {getConfiguredSchemas} from '../infrastructure/connection-config.js';
import {initCloudUI} from './cloud-ui.js';
import {initAuthUI} from './auth-ui.js';
import {createLiveCatalogService} from '../application/live-catalog-service.js';
import {normalizeLoyalty} from '../domain/loyalty.js';
import {initLoyaltyUI,getLoyaltyBackup,restoreLoyaltyBackup,syncLoyaltySales,refreshLoyaltyUI} from './loyalty-ui.js';

// Presentación: eventos, DOM y feedback al usuario. Las reglas del negocio viven fuera.
const $ = id=>document.getElementById(id);
const money = n => n===null || n===undefined || !Number.isFinite(Number(n)) ? 'Pendiente' : new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(Number(n));
const html = s => String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const shortDate = iso => {if(!iso)return '';const d=new Date(iso);return Number.isNaN(+d)?'':d.toLocaleString('es-MX',{dateStyle:'short',timeStyle:'short'})};
let data = loadCatalog();
let config=loadConfig(data.merchandise);
let editingProduct=null, editingType=null, editingSeason=null, editingMerchandise=null, pendingDeactivation=null, currentMaster='types';
let selectedIds=new Set(), filteredIds=[];
let toastTimer;
let liveService=null;
function online(){if(!liveService)throw new Error('Debes iniciar sesión y cargar los catálogos desde Supabase.');return liveService;}
function applyLive(result){
  data=result.data;config=result.config;
  editingProduct=null;selectedIds.clear();
  resetMasterForm('type');resetMasterForm('season');resetMerchForm();
  initializeConfigFields();refreshSelectors();refreshSupplyMerchSelectors();
  renderProducts();renderMasters();renderHome();renderExtras();previewPrice();calc();
  refreshSalesUI();refreshLoyaltyUI();
  $('rel-message').textContent=`Conectado · ${data.products.length} productos, ${data.types.length} tipos, ${data.seasons.length} temporadas, ${data.merchandise.length} mercancías.`;
}
async function commitLive(work,message){
  const result=await work();if(result&&result.data&&result.config)applyLive(result);
  if(message)toast(message);return result;
}
function toast(message){const box=$('toast');box.textContent=message;box.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.hidden=true,3500)}
async function saveConfig(){
  try{
    const numeric=Object.fromEntries(NUMERIC_CONFIG_KEYS.map(key=>[key,$(key).value]));
    const supplies=Object.fromEntries(supplyCatalog(config).map(item=>[item.id,{
      packageCost:$(`supply-${item.id}-cost`).value,units:$(`supply-${item.id}-units`).value,
      merchandiseId:$(`supply-${item.id}-merchandise`).value,isDelivery:$(`supply-${item.id}-delivery`).value==='si'
    }]));
    const updated=buildConfiguration(numeric,supplies,data.merchandise,config.customSupplies);
    const amount=await online().saveSettings(updated);
    applyLive(online().getView());toast(`${amount} cambio(s) de configuración e insumos guardados en PostgreSQL.`);
  }catch(error){toast(`No se guardó todo: ${error.message}. Usa «Actualizar desde Supabase» para conciliar.`);}
}
function typeById(id){return data.types.find(t=>t.id===id)}
function seasonById(id){return data.seasons.find(s=>s.id===id)}
function go(tab){document.querySelectorAll('main > section').forEach(s=>s.hidden=s.id!==tab);document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));if(tab==='catalogo')renderProducts();if(tab==='catalogos')renderMasters();if(tab==='nuevo'){if(editingProduct===null)resetProductForm();else fillProductForm();}if(tab==='inicio')renderHome();document.dispatchEvent(new CustomEvent('subligoris:tab',{detail:tab}));window.scrollTo(0,0)}
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.tab==='nuevo')editingProduct=null;go(b.dataset.tab)}));
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.go==='nuevo')editingProduct=null;go(b.dataset.go)}));
function renderHome(){$('homeactive').textContent=data.products.filter(p=>p.active).length;$('homeinactive').textContent=data.products.filter(p=>!p.active).length;$('homeseasons').textContent=data.seasons.filter(s=>s.active).length}
function refillSelect(el,options,chosen,placeholder){el.innerHTML=(placeholder===undefined?'':`<option value="">${html(placeholder)}</option>`)+options.map(x=>`<option value="${html(x.id)}">${html(x.name)}${x.active?'':' (inactivo)'}</option>`).join('');if(chosen!==undefined&&chosen!==null&&[...el.options].some(o=>o.value===chosen))el.value=chosen}
function refreshSelectors(){
  const catValue=$('category').value,seasonValue=$('seasonfilter').value,productValue=$('productcat').value,bulkValue=$('bulkseason').value,formSeasonValue=$('productseason').value;
  const quoteType=$('quote-type').value,quoteSeason=$('quote-season').value;
  refillSelect($('quote-type'),data.types.filter(t=>t.active),quoteType,'Selecciona un tipo');
  refillSelect($('quote-season'),data.seasons.filter(t=>t.active),quoteSeason,'Sin temporada');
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
    const reason=p.active?'':p.deletionReason?`<div class="hint"><strong>Motivo local:</strong> ${html(p.deletionReason)}</div>`:'';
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
$('bulkapply').addEventListener('click',async()=>{
  const sid=$('bulkseason').value,ids=[...selectedIds].map(id=>data.products.find(p=>p.id===id)?.remoteId).filter(Boolean);
  if(!ids.length)return;
  if(!confirm(`¿Asignar temporada a ${ids.length} producto(s) en Supabase?`))return;
  $('bulkapply').disabled=true;
  try{const count=await online().assignSeason(ids,sid);applyLive(online().getView());toast(`${count} producto(s) actualizados en Supabase.`);}
  catch(error){applyLive(online().getView());toast(`Operación parcial o fallida: ${error.message}`)}
  finally{$('bulkapply').disabled=false;}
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
$('productform').addEventListener('submit',async e=>{
  e.preventDefault();const button=$('productform').querySelector('[type="submit"]');button.disabled=true;
  try{
    const price=assertPrice($('productprice').value);
    const next=structuredClone(data);
    const product=saveProduct(next,{id:editingProduct,name:$('productname').value,typeId:$('productcat').value,
      price,seasonId:$('productseason').value,notes:$('productnotes').value});
    const wasEdit=Boolean(editingProduct);
    await commitLive(()=>online().saveProduct(product),wasEdit?'Producto actualizado en Supabase.':'Producto registrado en Supabase.');
    go('catalogo');
  }catch(err){toast(err.message);if(/precio/i.test(err.message))$('productprice').focus()}
  finally{button.disabled=false;}
});
function renderMasters(){document.querySelectorAll('[data-master]').forEach(b=>b.classList.toggle('active',b.dataset.master===currentMaster));$('typespanel').hidden=currentMaster!=='types';$('seasonspanel').hidden=currentMaster!=='seasons';$('merchandisepanel').hidden=currentMaster!=='merchandise';renderTypes();renderSeasons();renderMerchandise();refreshSelectors()}
function setMaster(which){currentMaster=which;renderMasters()}
document.querySelectorAll('[data-master]').forEach(b=>b.addEventListener('click',()=>setMaster(b.dataset.master)));
function masterRows(kind){const items=kind==='type'?data.types:data.seasons,show=$('showinactive'+(kind==='type'?'types':'seasons')).checked;
  return items.filter(x=>show||x.active).map(item=>{
    const count=kind==='type'?typeAssociationCount(data,item.id):data.products.filter(p=>productSeasonId(p)===item.id).length;
    const status=`<span class="status ${item.active?'':'off'}">${item.active?'Activo':'Baja lógica'}</span>`;
    return `<tr><td><strong>${html(item.name)}</strong></td><td>${count}</td><td>${status}</td><td class="num"><div class="row-actions"><button class="btn small" data-master-action="edit-${kind}" data-id="${html(item.id)}" type="button">Editar</button></div></td></tr>`;
  }).join('')||'<tr><td colspan="4" style="padding:28px;text-align:center">No hay registros.</td></tr>';
}
function renderTypes(){$('typetable').innerHTML=masterRows('type')}
function renderSeasons(){$('seasontable').innerHTML=masterRows('season')}
function renderMerchandise(){
  const show=$('showinactivemerchandise').checked;
  $('merchtable').innerHTML=data.merchandise.filter(m=>m.active||show).map(m=>{
    const count=liveService?.remote?.supplies.filter(x=>Number(x.TipoMercanciaID)===Number(m.remoteId)).length ?? merchandiseAssociationCount(config,m.id);
    const status=`<span class="status ${m.active?'':'off'}">${m.active?'Activo':'Baja lógica'}</span>`;
    return `<tr><td><strong>${html(m.name)}</strong></td><td>${count}</td><td>${status}</td><td class="num"><div class="row-actions"><button class="btn small" type="button" data-merch-action="edit" data-id="${html(m.id)}">Editar</button></div></td></tr>`;
  }).join('')||'<tr><td colspan="4" class="muted">No hay registros.</td></tr>';
}
function resetMerchForm(){editingMerchandise=null;$('merchform').reset();$('merchformheading').textContent='Nueva mercancía';$('merchformsubmit').textContent='Crear mercancía';$('merchcancel').hidden=true}
$('merchcancel').onclick=resetMerchForm;
$('showinactivemerchandise').addEventListener('change',renderMerchandise);
$('merchform').addEventListener('submit',async event=>{
  event.preventDefault();const button=$('merchformsubmit');button.disabled=true;
  try{
    const next=structuredClone(data),previous=editingMerchandise;
    const item=upsertMerchandise(next,{id:previous,name:$('merchname').value});
    await commitLive(()=>online().saveMaster('merchandise',item.name,previous?data.merchandise.find(x=>x.id===previous)?.remoteId:null),previous?'Mercancía actualizada.':'Mercancía creada.');
  }catch(error){toast(error.message)}finally{button.disabled=false;}
});
$('merchtable').addEventListener('click',event=>{
  const button=event.target.closest('[data-merch-action]');if(!button)return;
  const item=data.merchandise.find(x=>x.id===button.dataset.id);if(!item)return;
  if(button.dataset.merchAction==='edit'){
    editingMerchandise=item.id;$('merchname').value=item.name;$('merchformheading').textContent='Editar mercancía';$('merchformsubmit').textContent='Guardar cambios';$('merchcancel').hidden=false;$('merchname').focus();
  }
});

function resetMasterForm(kind){if(kind==='type'){editingType=null;$('typeform').reset();$('typeformheading').textContent='Nuevo tipo de producto';$('typeformsubmit').textContent='Crear tipo';$('typecancel').hidden=true}else{editingSeason=null;$('seasonform').reset();$('seasonformheading').textContent='Nueva temporada';$('seasonformsubmit').textContent='Crear temporada';$('seasoncancel').hidden=true}}
$('typecancel').onclick=()=>resetMasterForm('type');$('seasoncancel').onclick=()=>resetMasterForm('season');
function startEditMaster(kind,id){const item=(kind==='type'?data.types:data.seasons).find(x=>x.id===id);if(!item)return;currentMaster=kind==='type'?'types':'seasons';renderMasters();if(kind==='type'){editingType=item.id;$('typename').value=item.name;$('typeformheading').textContent='Editar tipo de producto';$('typeformsubmit').textContent='Guardar cambios';$('typecancel').hidden=false;$('typename').focus()}else{editingSeason=item.id;$('seasonname').value=item.name;$('seasonformheading').textContent='Editar temporada';$('seasonformsubmit').textContent='Guardar cambios';$('seasoncancel').hidden=false;$('seasonname').focus()}}
async function saveMaster(kind){
  const isType=kind==='type',id=isType?editingType:editingSeason,input=$(isType?'typename':'seasonname');
  const button=$(isType?'typeformsubmit':'seasonformsubmit');button.disabled=true;
  try{
    const draft=structuredClone(data),item=upsertMaster(draft,kind,{id,name:input.value});
    await commitLive(()=>online().saveMaster(kind,item.name,id?Number(id.replace(/^(type_|season_)/,'')):null),id?'Catálogo actualizado.':'Registro creado en Supabase.');
  }catch(err){toast(err.message);input.focus()}finally{button.disabled=false;}
}
$('typeform').addEventListener('submit',e=>{e.preventDefault();saveMaster('type')});$('seasonform').addEventListener('submit',e=>{e.preventDefault();saveMaster('season')});
async function deleteMasterRemote(kind,entry){
  if(!confirm(`¿Eliminar definitivamente «${entry.name}» de PostgreSQL? Esta tabla NO tiene campo EstaActivo; no existe baja lógica para este catálogo.`))return;
  try{
    const remoteId=Number(entry.remoteId);
    await commitLive(()=>online().deleteMaster(kind,remoteId),'Registro eliminado de PostgreSQL.');
  }catch(error){toast(error.message);}
}
function clickMaster(e){const btn=e.target.closest('[data-master-action]');if(!btn)return;const [action,kind]=btn.dataset.masterAction.split('-');const entry=(kind==='type'?data.types:data.seasons).find(x=>x.id===btn.dataset.id);if(!entry)return;if(action==='edit')startEditMaster(kind,entry.id);}
$('typetable').addEventListener('click',clickMaster);$('seasontable').addEventListener('click',clickMaster);
$('showinactivetypes').addEventListener('change',renderTypes);$('showinactiveseasons').addEventListener('change',renderSeasons);
function recordFor(kind,id){return (kind==='product'?data.products:kind==='type'?data.types:kind==='season'?data.seasons:data.merchandise).find(r=>r.id===id)}
function openDeactivation(kind,record){if(!record.active)return;
  if(kind==='type'||kind==='merchandise'){try{if(kind==='type')assertTypeCanDeactivate(data,record.id);else assertMerchandiseCanDeactivate(config,record.id)}catch(err){toast(err.message);return}}
  pendingDeactivation={kind,id:record.id};const label=kind==='product'?'producto':kind==='type'?'tipo de producto':kind==='merchandise'?'mercancía':'temporada';const affected=kind==='type'?data.products.filter(p=>p.typeId===record.id).length:kind==='season'?data.products.filter(p=>productSeasonId(p)===record.id).length:0;
  $('deactivationtitle').textContent=`Dar de baja ${label}`;
  $('deactivationdesc').textContent=`Vas a desactivar «${record.name}» en PostgreSQL. No se eliminará físicamente. IMPORTANTE: tu tabla Productos no tiene columna para guardar el motivo; este texto no se conservará en la base de datos.`;
  $('deactivationreason').value='';$('deactivationoverlay').hidden=false;document.body.style.overflow='hidden';$('deactivationreason').focus();
}
function closeDeactivation(){pendingDeactivation=null;$('deactivationoverlay').hidden=true;document.body.style.overflow=''}
$('closemodal').onclick=$('canceldeactivation').onclick=closeDeactivation;
$('deactivationoverlay').addEventListener('click',e=>{if(e.target===$('deactivationoverlay'))closeDeactivation()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('deactivationoverlay').hidden)closeDeactivation()});
$('deactivationform').addEventListener('submit',async e=>{
  e.preventDefault();if(!pendingDeactivation)return;
  const reason=$('deactivationreason').value.trim();if(reason.length<5){$('deactivationreason').reportValidity();return;}
  const {kind,id}=pendingDeactivation;
  if(kind!=='product'){toast('Los catálogos maestros se eliminan desde su tabla; no tienen campo EstaActivo.');return;}
  try{
    const p=data.products.find(x=>x.id===id);
    await commitLive(()=>online().setProductActive(p.remoteId,false),'Producto desactivado en PostgreSQL. El motivo no se guarda en la tabla actual.');
    closeDeactivation();
  }catch(error){toast(error.message)}
});
async function restore(kind,id){
  const item=recordFor(kind,id);if(!item||item.active||kind!=='product')return;
  if(!confirm(`¿Reactivar «${item.name}» en PostgreSQL?`))return;
  try{await commitLive(()=>online().setProductActive(item.remoteId,true),'Producto reactivado.');}
  catch(error){toast(error.message)}
}
// Cotizador 3D: Extras por pieza y Entrega por lote, ambos seleccionables.
function val(id){return Math.max(0,Number($(id)?.value)||0)}
function currentExtraSelections(){
  const selections={};
  document.querySelectorAll('[data-extra-select]').forEach(box=>{
    const id=box.dataset.extraSelect;
    const quantity=val(`extra-qty-${id}`);
    selections[id]={selected:box.checked,
      quantityPerPiece:box.checked?quantity:0,quantityPerLot:box.checked?quantity:0};
  });
  return selections;
}
function renderExtras(){
  const current=currentExtraSelections();
  const {lines}=quoteExtraLines(config,current,QUOTE_MERCHANDISE_ID);
  const renderCard=(x,delivery)=>{
    const checked=current[x.id]?.selected===true;
    const hasCost=x.unitCost!==null;
    const quantity=checked?(delivery?current[x.id].quantityPerLot:current[x.id].quantityPerPiece)||1:0;
    const label=delivery?'Unidades por lote':'Unidades por pieza';
    return `<div class="extra-card"><div class="extra-info"><label class="extra-check"><input type="checkbox" data-extra-select="${html(x.id)}" ${checked?'checked':''}> <strong>${html(x.name)}</strong></label><div class="hint">${hasCost?`Costo unitario: ${money(x.unitCost)}`:'Costo pendiente · Captúralo en Ajustes antes de cotizar con este insumo.'}</div></div><div class="field"><label for="extra-qty-${html(x.id)}">${label}</label><input id="extra-qty-${html(x.id)}" type="number" min="0" step="1" inputmode="numeric" value="${quantity}" ${checked?'':'disabled'}></div><div class="extra-total" id="extra-total-${html(x.id)}" aria-live="polite">${checked?(hasCost?'Seleccionado · calculando':'Costo pendiente'):'No seleccionado · 0 unidades'}</div></div>`;
  };
  $('optionalextras').innerHTML=lines.filter(x=>!x.delivery).map(x=>renderCard(x,false)).join('')||'<p class="hint">No hay insumos asociados con Producto 3D. Asígnalos en Ajustes.</p>';
  $('deliveryextras').innerHTML=lines.filter(x=>x.delivery).map(x=>renderCard(x,true)).join('')||'<p class="hint">No hay insumos clasificados como insumos para entrega.</p>';
  $('extraswarning').textContent='Solo se incluirán en el costo los Extras y los insumos de Entrega que marques. Los campos no seleccionados permanecen en 0.';
}
function breakdownRow(label,number,strong=false){return `<tr ${strong?'class="breakdown-total"':''}><td>${html(label)}</td><td class="num">${money(number)}</td></tr>`}
// Presentación: se recalcula solo la proyección comercial al cambiar la opción.
// El desglose de producción mantiene sus costos; la venta y utilidad varían.
function renderQuoteSelection(result,costsValid){
  const tier=document.querySelector('input[name="quote-tier"]:checked')?.value||'recommended';
  const selected=result.offers[tier];
  const chosen=costsValid&&selected?.price>0?selectQuoteOffer(result,tier):null;
  latestQuoteIsValid=!!chosen;
  const tierLabel={economic:'Económico',recommended:'Recomendado',premium:'Premium'}[tier];
  $('quote-result-label').textContent=`Venta estimada del lote · Costo ${tierLabel}`;
  $('result-lot-sale').textContent=chosen?money(chosen.lotTotal):'—';
  $('result-lot-profit').textContent=chosen?money(chosen.lotProfit):'—';
  $('result-margin').textContent=chosen?`${chosen.margin.toFixed(1)}%`:'—';
  $('selected-quote-price').textContent=chosen?money(chosen.price):'—';
  $('selected-quote-total').textContent=chosen?money(chosen.lotTotal):'—';
  $('selected-quote-profit').textContent=chosen?money(chosen.lotProfit):'—';
  document.querySelectorAll('[data-quote-offer]').forEach(el=>el.classList.toggle('selected',el.dataset.quoteOffer===tier));
  $('quote-save-help').textContent=!costsValid?'Completa los costos pendientes para poder guardar esta cotización.':!chosen?'El costo calculado es cero: revisa los datos y los costos antes de guardar.':'El precio y la utilidad se guardarán según la opción seleccionada. Los costos calculados quedan registrados como referencia.';
  const b=result.breakdown;
  const rows=[
    ['Filamento (incluye gramaje adicional)',b.materialCost],
    ['Electricidad',b.electricityCost],['Desgaste de impresora',b.wearCost],
    ['Preparación de placas',b.preparationCost],['Mano de obra activa',b.laborCost],
    ['Reserva para fallos (solo producción)',b.reserveCost]
  ];
  const priceText=chosen?money(chosen.price):'—';
  const revenueText=chosen?money(chosen.lotTotal):'—';
  const profitText=chosen?money(chosen.lotProfit):'—';
  const marginText=chosen?`${chosen.margin.toFixed(1)}%`:'—';
  $('quotebreakdown').innerHTML=rows.map(([label,amount])=>breakdownRow(label,amount)).join('')+
    result.pricedExtras.filter(x=>x.units>0).map(x=>breakdownRow(`${x.delivery?'Entrega':'Extra'}: ${x.name} · ${x.units} × ${x.unitCost===null?'pendiente':money(x.unitCost)}`,x.total)).join('')+
    breakdownRow('Total de costos del lote',costsValid?result.cost:null,true)+
    `<tr class="quote-sales-row"><td>Precio por pieza · ${html(tierLabel)}</td><td class="num" id="quote-breakdown-price">${priceText}</td></tr>`+
    `<tr class="quote-sales-row quote-sales-highlight"><td>Venta total del lote · ${html(tierLabel)}</td><td class="num" id="quote-breakdown-sale">${revenueText}</td></tr>`+
    `<tr class="quote-profit-row"><td>Utilidad estimada del lote</td><td class="num" id="quote-breakdown-profit">${profitText}</td></tr>`+
    `<tr class="quote-profit-row"><td>Margen seleccionado</td><td class="num" id="quote-breakdown-margin">${marginText}</td></tr>`;
}
let latestQuote=null,latestQuoteIsValid=false,latestQuoteCostsValid=false;
function calc(){
  const keys=['grams','factor','hoursPerPlate','plates','piecesPerPlate'];
  const inputs=Object.fromEntries(keys.map(id=>[id,val(id)]));
  const {lines,missingDelivery}=quoteExtraLines(config,currentExtraSelections(),QUOTE_MERCHANDISE_ID);
  const result=calculateQuote(inputs,config,lines);
  latestQuote=result;
  const missingOptional=result.pricedExtras.filter(x=>x.selected&&!x.delivery&&x.unitCost===null).map(x=>x.name);
  const missing=[...missingDelivery,...missingOptional];
  const valid=missing.length===0;
  latestQuoteCostsValid=valid;
  $('productionsummary').textContent=`${result.plates} placa(s) × ${val('hoursPerPlate')} h = ${result.totalHours.toFixed(2)} h totales  ·  ${result.plates} placa(s) × ${result.piecesPerPlate} pieza(s) = ${result.pieces} piezas`;
  $('totaltime').textContent=`${result.totalHours.toFixed(2)} h`;
  $('totalpieces').textContent=String(result.pieces);
  $('cost').textContent=valid?money(result.cost):'Pendiente';
  $('unitcost').textContent=valid?money(result.unit):'Pendiente';
  $('quoteproblem').hidden=valid;
  $('quoteproblem').textContent=valid?'':`No se pueden mostrar precios finales: falta configurar el costo de ${missing.join(', ')}. Ve a Ajustes y guarda el costo del paquete y las unidades.`;
  for(const key of ['economic','recommended','premium']){
    const item=result.offers[key];
    $(`sale-${key}`).textContent=valid?money(item.price):'—';
    $(`profit-${key}`).textContent=valid?`Utilidad por pieza: ${money(item.profit)}`:'—';
    $(`margin-${key}`).textContent=valid?`Margen de utilidad: ${item.margin.toFixed(1)}%`:'Margen pendiente';
  }
  renderQuoteSelection(result,valid);
  result.pricedExtras.forEach(x=>{const node=$(`extra-total-${x.id}`);if(node)node.textContent=x.units>0?`${x.units} unidad(es) · ${x.total===null?'Pendiente':money(x.total)}`:'No seleccionado · 0 unidades'});
  $('details').textContent=`Material estimado (incluye soportes y purga capturados en el gramaje): ${result.grams.toFixed(1)} g · ${result.plates} placa(s) · ${result.pieces} pieza(s) · ${val('colors')} color(es). La reserva se aplica a producción; los extras se agregan después.`;
}
$('save-quote-product').addEventListener('click',async()=>{
  const button=$('save-quote-product');button.disabled=true;
  try{
    if(!latestQuoteIsValid)throw new Error('Faltan costos de insumos para guardar la cotización.');
    const tier=document.querySelector('input[name="quote-tier"]:checked')?.value||'recommended';
    const draft=structuredClone(data);
    const p=saveQuotedProduct(draft,{name:$('quotename').value,typeId:$('quote-type').value,seasonId:$('quote-season').value},latestQuote,tier);
    await commitLive(()=>online().saveProduct(p),`Producto guardado en Supabase: ${money(p.price)} (${tier}).`);
    $('search').value=p.name;$('category').value='';$('seasonfilter').value='';$('statusfilter').value='active';go('catalogo');
  }catch(error){toast(error.message)}finally{button.disabled=false;}
});
// Delegación: los Extras se generan dinámicamente y deben responder a cambios
// del checkbox tanto en Chrome de escritorio como en navegadores móviles.
$('cotizador').addEventListener('change',event=>{
  if(event.target.matches('input[name="quote-tier"]')){
    // El precio seleccionado actualiza ambos bloques sin recalcular producción.
    if(latestQuote)renderQuoteSelection(latestQuote,latestQuoteCostsValid);
    return;
  }
  if(event.target.matches('[data-extra-select]')){
    const quantity=$(`extra-qty-${event.target.dataset.extraSelect}`);
    if(quantity){quantity.disabled=!event.target.checked;quantity.value=event.target.checked?'1':'0';}
  }
  calc();
});
$('cotizador').addEventListener('input',event=>{
  if(event.target.matches('[data-extra-select]'))return; // change controla las casillas.
  if(event.target.id?.startsWith('extra-qty-')&&!event.target.disabled){
    if(event.target.value!==''&&(!Number.isSafeInteger(Number(event.target.value))||Number(event.target.value)<1))event.target.value='1';
  }
  calc();
});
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
function syncSupplyDeliveryState(itemId){
  const delivery=$(`supply-${itemId}-delivery`).value==='si';
  const merchandise=$(`supply-${itemId}-merchandise`);
  if(!merchandise)return;
  if(delivery){
    if(merchandise.value)merchandise.dataset.lastMerchandise=merchandise.value;
    if(![...merchandise.options].some(opt=>opt.value==='')){
      merchandise.add(new Option('No aplica · entrega global',''),0);
    }
    merchandise.value='';
    merchandise.disabled=true;
    merchandise.title='Este insumo se añadirá a todos los cotizadores. No necesita mercancía.';
  }else{
    merchandise.disabled=false;
    const restore=merchandise.dataset.lastMerchandise||QUOTE_MERCHANDISE_ID;
    const placeholder=[...merchandise.options].find(opt=>opt.value==='');
    if(!merchandise.value&&[...merchandise.options].some(opt=>opt.value===restore))merchandise.value=restore;
    else if(!merchandise.value)merchandise.value=QUOTE_MERCHANDISE_ID;
    placeholder?.remove();
    merchandise.title='Selecciona el cotizador al que pertenece este Extra opcional.';
  }
}
function refreshSupplyMerchSelectors(){
  for(const item of supplyCatalog(config)){
    const element=$(`supply-${item.id}-merchandise`);
    if(!element)continue;
    const current=element.value||element.dataset.lastMerchandise||config.supplies?.[item.id]?.merchandiseId||QUOTE_MERCHANDISE_ID;
    const list=data.merchandise.filter(m=>m.active||m.id===current);
    element.innerHTML=list.map(m=>`<option value="${html(m.id)}">${html(m.name)}${m.active?'':' (inactiva)'}</option>`).join('');
    if([...element.options].some(o=>o.value===current))element.value=current;
    syncSupplyDeliveryState(item.id);
  }
  refreshSupplyFilter();
  regroupSupplyCards();
}
function refreshSupplyFilter(){
  const field=$('supplyfilter');if(!field)return;
  const old=field.value||'all';
  field.innerHTML='<option value="all">Todas las mercancías e insumos</option><option value="entrega">Insumos de entrega</option>'+data.merchandise.map(m=>`<option value="${html(m.id)}">${html(m.name)}${m.active?'':' (inactiva)'}</option>`).join('');
  field.value=[...field.options].some(o=>o.value===old)?old:'all';
}
function regroupSupplyCards(){
  const groups=$('supplyfields');
  const globalId='entrega';
  const sections=[{id:globalId,name:'Insumos para entrega · Todos los cotizadores',active:true},...data.merchandise];
  for(const m of sections){
    let section=$(`supply-group-${m.id}`);
    if(!section){
      section=document.createElement('section');section.className='supply-group';section.id=`supply-group-${m.id}`;
      section.innerHTML=`<h4></h4><div class="supply-grid" data-supply-grid="${html(m.id)}"></div>`;
      groups.append(section);
    }
    section.querySelector('h4').textContent=m.name+(m.active?'':' (inactiva)');
  }
  for(const item of supplyCatalog(config)){
    const delivery=$(`supply-${item.id}-delivery`).value==='si';
    const id=delivery?globalId:$(`supply-${item.id}-merchandise`).value;
    const grid=Array.from(groups.querySelectorAll('[data-supply-grid]')).find(x=>x.dataset.supplyGrid===id);
    const card=groups.querySelector(`[data-supply-card="${item.id}"]`);
    if(grid&&card&&card.parentElement!==grid)grid.append(card);
  }
  groups.querySelectorAll('.supply-group').forEach(group=>{
    const grid=group.querySelector('.supply-grid');
    const filter=$('supplyfilter')?.value||'all';
    group.hidden=!grid||grid.children.length===0||(filter!=='all'&&group.id!==`supply-group-${filter}`);
  });
}
let supplyEventsRegistered=false;
function initializeConfigFields(){
  $('baseconfigfields').innerHTML=CONFIG_UI.map(entry=>`<div class="field"><div class="label-with-help"><label for="${entry.id}">${html(entry.label)}</label>${helpControl(entry.help,entry.label)}</div><input type="number" inputmode="decimal" id="${entry.id}" min="0" ${entry.max?`max="${entry.max}"`:''} step="${entry.step}" required></div>`).join('');
  $('supplyfields').innerHTML=supplyCatalog(config).map(item=>{
    const cost=`supply-${item.id}-cost`,units=`supply-${item.id}-units`,merch=`supply-${item.id}-merchandise`,delivery=`supply-${item.id}-delivery`;
    const costLabel=`Costo del paquete de ${item.name}`,unitsLabel='Unidades que contiene el paquete';
    const costHelp=`Ingresa el precio TOTAL pagado por un paquete de ${item.name}, en pesos mexicanos. Ejemplo: si el paquete completo costó $189, escribe 189; no el precio de una unidad.`;
    const unitsHelp=`Escribe la cantidad TOTAL de unidades que contiene un paquete de ${item.name}, usando un número entero positivo. Ejemplo: si el paquete trae 200 piezas, escribe 200. El costo unitario será costo del paquete ÷ unidades.`;
    return `<div class="supply-card" data-supply-card="${html(item.id)}"><h4>${html(item.name)}</h4>${config.supplies?.[item.id]?.remoteId?`<div class="row-actions"><button type="button" class="btn small" data-supply-rename="${html(item.id)}">Renombrar</button><button type="button" class="btn small danger" data-supply-delete="${html(item.id)}">Eliminar</button></div>`:''}<div class="formgrid">
      <div class="field"><div class="label-with-help"><label for="${delivery}">¿Es insumo para entrega?</label>${helpControl('Sí: aparece en la sección Entrega de TODOS los cotizadores, pero solo se cobra si lo seleccionas al cotizar. No: elige la Mercancía donde será un Extra opcional.', '¿Es insumo para entrega?')}</div><select id="${delivery}" data-supply-delivery="${html(item.id)}"><option value="no">No</option><option value="si">Sí</option></select></div>
      <div class="field"><div class="label-with-help"><label for="${merch}">Mercancía</label>${helpControl('Solo se habilita cuando ¿Es insumo para entrega? está en No. Selecciona el cotizador que ofrecerá este insumo como Extra opcional.', 'Mercancía')}</div><select id="${merch}" data-supply-merchandise="${html(item.id)}"></select></div>
      <div class="field"><div class="label-with-help"><label for="${cost}">${html(costLabel)}</label>${helpControl(costHelp,costLabel)}</div><input id="${cost}" type="number" inputmode="decimal" min="0" step=".01" placeholder="Ej. 189" data-supply-input="${html(item.id)}"></div>
      <div class="field"><div class="label-with-help"><label for="${units}">${html(unitsLabel)}</label>${helpControl(unitsHelp,unitsLabel)}</div><input id="${units}" type="number" inputmode="numeric" min="1" step="1" placeholder="Ej. 200" data-supply-input="${html(item.id)}"></div>
      </div><div class="supply-cost">Costo por unidad: <strong id="supply-${item.id}-unit">Pendiente</strong></div></div>`;
  }).join('');
  if(!supplyEventsRegistered){
  supplyEventsRegistered=true;
  $('supplyfields').addEventListener('input',event=>{const id=event.target.dataset.supplyInput;if(id)showUnitCost(id)});
  $('supplyfields').addEventListener('click',async event=>{
    const rename=event.target.closest('[data-supply-rename]'),remove=event.target.closest('[data-supply-delete]');
    const id=(rename||remove)?.dataset.supplyRename||(remove?.dataset.supplyDelete);if(!id)return;
    const item=supplyCatalog(config).find(x=>x.id===id),remoteId=config.supplies?.[id]?.remoteId;
    if(!item||!remoteId)return;
    try{
      if(rename){const name=prompt('Nuevo nombre del insumo',item.name);if(name===null||name===item.name)return;
        await commitLive(()=>online().renameSupply(remoteId,name),'Insumo renombrado en Supabase.');}
      else if(confirm(`¿Eliminar definitivamente el insumo «${item.name}» de Supabase?`))
        await commitLive(()=>online().deleteSupply(remoteId),'Insumo eliminado de PostgreSQL.');
    }catch(error){toast(error.message)}
  });
  $('supplyfields').addEventListener('change',event=>{
    if(event.target.dataset.supplyDelivery){
      syncSupplyDeliveryState(event.target.dataset.supplyDelivery);
      regroupSupplyCards();
    }else if(event.target.dataset.supplyMerchandise){
      regroupSupplyCards();
    }
  });
  }
  refreshSupplyMerchSelectors();
  fillConfigurationFields();
}
function showUnitCost(id){
  const c=$(`supply-${id}-cost`).value.trim(),u=$(`supply-${id}-units`).value.trim(),label=$(`supply-${id}-unit`);
  if(!c&&!u){label.textContent='Pendiente';return}
  try{
    const unit=supplyUnitCost(parseSupplyEntry(c,u,supplyCatalog(config).find(x=>x.id===id)?.name||'insumo'));
    label.textContent=unit===null?'Pendiente':`${new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',minimumFractionDigits:2,maximumFractionDigits:4}).format(unit)} / unidad`;
  }catch{label.textContent='Completa o corrige ambos campos'}
}
function fillConfigurationFields(){
  NUMERIC_CONFIG_KEYS.forEach(k=>{$(k).value=config[k]});
  supplyCatalog(config).forEach(item=>{
    const entry=config.supplies?.[item.id]||{};
    $(`supply-${item.id}-cost`).value=entry.packageCost??'';
    $(`supply-${item.id}-units`).value=entry.units??'';
    // Primero restaura la mercancía histórica y después aplica la regla
    // de bloqueo según ¿Es insumo para entrega?.
    const merchandise=$(`supply-${item.id}-merchandise`);
    merchandise.dataset.lastMerchandise=entry.merchandiseId||QUOTE_MERCHANDISE_ID;
    merchandise.disabled=false;
    merchandise.value=entry.merchandiseId||QUOTE_MERCHANDISE_ID;
    $(`supply-${item.id}-delivery`).value=entry.isDelivery?'si':'no';
    syncSupplyDeliveryState(item.id);
    showUnitCost(item.id);
  });
  regroupSupplyCards();
}
initializeConfigFields();

$('supplyfilter').addEventListener('change',regroupSupplyCards);
$('add-supply-form').addEventListener('submit',async event=>{
  event.preventDefault();const button=$('add-supply-form').querySelector('[type="submit"]');button.disabled=true;
  try{
    await commitLive(()=>online().createSupply($('new-supply-name').value),'Insumo creado en PostgreSQL. Ahora puedes configurar su costo.');
    $('new-supply-name').value='';
  }catch(error){toast(error.message)}finally{button.disabled=false;}
});
renderExtras();
initTooltips(id=>data.products.find(p=>p.id===id)?.notes||'');
$('saveconfig').onclick=saveConfig;
function download(filename,content,mime){const url=URL.createObjectURL(new Blob([content],{type:mime}));const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('csv').onclick=()=>{const csvSafe=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};const rows=[['ID','Producto','Tipo','Temporada','Precio','Ganancia','Observaciones','Estado','Motivo de baja','Fecha de baja'],...data.products.map(p=>[p.id,p.name,typeById(p.typeId)?.name||'',seasonById(productSeasonId(p))?.name||'',p.price??'',p.gain??'',p.notes||'',p.active?'Activo':'Baja lógica',p.deletionReason||'',p.deletedAt||''])];download('SubliGoris_Catalogo_3D_v0_6.csv','\ufeff'+rows.map(r=>r.map(csvSafe).join(',')).join('\r\n'),'text/csv;charset=utf-8');toast('CSV exportado, incluyendo los productos inactivos.')};
function makeSuiteBackup(){
  return {...data,config,sales:getSalesBackup(),loyalty:getLoyaltyBackup(),exportedAt:new Date().toISOString()};
}
function restoreSuiteBackup(parsed){
  if(!parsed||!Array.isArray(parsed.products)||parsed.products.some(p=>!p||typeof p.name!=='string'))throw new Error('El respaldo no contiene un catálogo válido.');
  if(parsed.sales&&(!Array.isArray(parsed.sales.records)||parsed.sales.records.some(x=>!x||typeof x.id!=='string'||typeof x.client!=='string'||!Array.isArray(x.lines))))throw new Error('El respaldo contiene ventas no válidas.');
  if(parsed.loyalty!==undefined)normalizeLoyalty(parsed.loyalty);
  const incoming=normalizeData(parsed);
  const nextConfig=parsed.config&&typeof parsed.config==='object'?normalizeConfiguration(parsed.config,incoming.merchandise):null;
  data=incoming;
  if(nextConfig){config=nextConfig;persistConfig(config);initializeConfigFields();}
  if(parsed.sales)restoreSalesBackup(parsed.sales);
  if(parsed.loyalty!==undefined)restoreLoyaltyBackup(parsed.loyalty);
  if(parsed.sales)syncLoyaltySales(getSalesBackup().records);
  selectedIds.clear();editingProduct=null;
  resetMasterForm('type');resetMasterForm('season');resetMerchForm();
  persistCatalog(data);
  refreshSelectors();refreshSupplyMerchSelectors();renderProducts();renderMasters();renderHome();renderExtras();calc();
  refreshLoyaltyUI();
}
$('exportjson').onclick=()=>download('SubliGoris_Respaldo_Suite_v0_8_0_PRIVADO.json',JSON.stringify(makeSuiteBackup(),null,2),'application/json');
$('importjson').addEventListener('change',async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    const parsed=JSON.parse(await file.text());
    if(!confirm('¿Reemplazar los datos locales por el respaldo seleccionado? Exporta primero tu respaldo actual.'))return;
    restoreSuiteBackup(parsed);
    if(liveService)applyLive(await liveService.load());
    toast('Respaldo importado. Los catálogos operativos se actualizaron desde Supabase.');
  }catch(error){alert('No se pudo importar: '+error.message)}
  finally{e.target.value=''}
});
refreshSelectors();renderHome();renderProducts();renderMasters();previewPrice();calc();
initSalesUI({getCatalog:()=>data,toast,go,onSaleCreated:sale=>{
  const count=syncLoyaltySales([sale]);if(count)refreshLoyaltyUI();return count;
}});
initLoyaltyUI({getSales:()=>getSalesBackup().records,toast});
try{const count=syncLoyaltySales(getSalesBackup().records);if(count)refreshLoyaltyUI();}
catch{toast('Hay ventas guardadas pendientes de acumular sellos. Exporta un respaldo y revisa el almacenamiento.');}

// PostgreSQL es la fuente de verdad para catálogos y configuración.
// Se conserva la información local histórica de Ventas y Lealtad sin mezclarla
// con Productos remotos ni subirlos automáticamente.
const cloudUI=initCloudUI({
  getLocalBackup:makeSuiteBackup,
  applyRemoteBackup:async backup=>restoreSuiteBackup(backup),
  saveSafetyBackup:async()=>download('SubliGoris_ANTES_RESTAURAR_NUBE_PRIVADO.json',JSON.stringify(makeSuiteBackup(),null,2),'application/json'),
  toast,
  afterRestore:async()=>{if(liveService)applyLive(await liveService.load())}
});
$('rel-refresh').addEventListener('click',async()=>{
  const button=$('rel-refresh');button.disabled=true;
  try{applyLive(await online().load());toast('Catálogos actualizados desde Supabase.');}
  catch(error){$('rel-message').textContent=`Error: ${error.message}`;toast(error.message);}
  finally{button.disabled=false;}
});
initAuthUI({
  onReady:async repository=>{
    const service=createLiveCatalogService(repository);
    const loaded=await service.load();
    liveService=service;applyLive(loaded);
    try{
      const salesService=createLiveSalesService(new SupabaseSalesRepository(repository,getConfiguredSchemas()),()=>data.products);
      await bindLiveSales(salesService);
    }catch(error){
      $('sales-live-indicator').textContent=`Ventas aún no disponibles en PostgreSQL: ${error.message}`;
      toast(`Catálogos conectados, pero falló Ventas: ${error.message}`);
    }
    cloudUI.refreshSession();return loaded;
  },
  onLogout:()=>{liveService=null;unbindLiveSales();cloudUI.refreshSession();}
});
