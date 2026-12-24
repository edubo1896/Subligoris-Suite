// Casos de uso sin navegador: importar sin borrar lo local y publicar cambios
// explícitos con comprobación previa de conflictos entre dispositivos.
import {assertRelationalData,mergeRelationalIntoLocal,CONFIG_IDS,productDbPayload,supplyDbPayload,settingDbPayload,getLocalSupplyId} from '../domain/relational-mapper.js';
import {normalizeConfiguration} from './configuration-service.js';
const sortStr=o=>JSON.stringify(o,Object.keys(o).sort());
const same=(a,b)=>sortStr(a)===sortStr(b);
const productView=p=>({Descripcion:String(p.Descripcion||'').trim(),TipoProductoID:Number(p.TipoProductoID),Precio:Number(p.Precio),
  TemporadaID:p.TemporadaID==null?null:Number(p.TemporadaID),Observaciones:String(p.Observaciones||'').trim()||null,EstaActivo:p.EstaActivo!==false});
const supplyView=s=>({Descripcion:String(s.Descripcion||'').trim(),TipoMercanciaID:s.TipoMercanciaID==null?null:Number(s.TipoMercanciaID),
  EsEntrega:s.EsEntrega===true,CostoPaquete:s.CostoPaquete==null?null:Number(s.CostoPaquete),UnidadesPaquete:s.UnidadesPaquete==null?null:Number(s.UnidadesPaquete)});
const settingView=s=>({Valor:Number(s.Valor)});
const mapIds=a=>new Map(a.map(x=>[Number(x.ID),x]));
function assertUnchanged(old,now){
  for(const [key,view] of [['products',productView],['supplies',supplyView],['settings',settingView]]){
    const fresh=mapIds(now[key]);
    if(fresh.size!==old[key].length)throw new Error('CONFLICTO: cambiaron las filas remotas. Vuelve a importar para evitar sobrescribir datos.');
    for(const row of old[key])if(!fresh.has(Number(row.ID))||!same(view(row),view(fresh.get(Number(row.ID)))))
      throw new Error(`CONFLICTO: la tabla ${key} cambió en Supabase. Vuelve a importar antes de guardar.`);
  }
}
export function createRelationalSyncService(repository,{getLocal,applyImported,saveSafetyBackup}){
  let baseline=null,initialProductIds=null,initialSupplyIds=null;
  return {
    get loaded(){return Boolean(baseline);},
    async inspect(){const remote=assertRelationalData(await repository.readAll());return {products:remote.products.length,types:remote.types.length,
      seasons:remote.seasons.length,merchandise:remote.merchandise.length,supplies:remote.supplies.length,settings:remote.settings.length};},
    async importFromDatabase(){
      const remote=assertRelationalData(await repository.readAll());
      const local=getLocal();
      const result=mergeRelationalIntoLocal(local.data,local.config,remote);
      result.config=normalizeConfiguration(result.config,result.data.merchandise);
      await saveSafetyBackup();
      await applyImported(result);
      baseline=remote;
      initialProductIds=new Set(result.data.products.map(x=>x.id));
      initialSupplyIds=new Set(Object.keys(result.config.supplies));
      return result.stats;
    },
    plan(){
      if(!baseline)throw new Error('Primero importa la información desde las tablas de Supabase.');
      const {data,config}=getLocal();
      const linked=mapIds(baseline.products),supplies=mapIds(baseline.supplies);
      const productsUpdated=[],productsCreated=[],suppliesUpdated=[],suppliesCreated=[],settingsUpdated=[];
      for(const p of data.products){
        if(Number.isSafeInteger(Number(p.remoteId))&&linked.has(Number(p.remoteId))){
          const row=linked.get(Number(p.remoteId)),payload=productDbPayload(p);
          if(!same(payload,productView(row)))productsUpdated.push({row,payload});
        }else if(!initialProductIds.has(p.id)&&p.active!==false){
          const payload=productDbPayload(p);
          if(baseline.products.some(row=>String(row.Descripcion).trim().toLocaleLowerCase('es-MX')===payload.Descripcion.toLocaleLowerCase('es-MX')))
            throw new Error(`«${p.name}» ya existe en Supabase. Descarga datos antes de crear duplicados.`);
          productsCreated.push({product:p,payload});
        }
      }
      for(const row of baseline.supplies){
        const id=getLocalSupplyId(row.Descripcion,row.ID),payload=supplyDbPayload({id},config);
        // El nombre registrado en Supabase se respeta: esta pantalla no edita
        // descripciones de insumos y no debe cambiar su ortografía al sincronizar.
        payload.Descripcion=row.Descripcion;
        if(!same(payload,supplyView(row)))suppliesUpdated.push({row,payload});
      }
      for(const row of baseline.settings){
        if(!CONFIG_IDS[row.ID])continue;
        const payload=settingDbPayload(row,config);
        if(!same(payload,settingView(row)))settingsUpdated.push({row,payload});
      }
      for(const item of config.customSupplies||[]){
        if(initialSupplyIds.has(item.id))continue;
        const payload=supplyDbPayload({id:item.id},config);
        if(baseline.supplies.some(x=>String(x.Descripcion).trim().toLocaleLowerCase('es-MX')===item.name.toLocaleLowerCase('es-MX')))
          throw new Error(`El insumo «${item.name}» ya existe en la nube.`);
        suppliesCreated.push({item,payload});
      }
      return {productsUpdated,productsCreated,suppliesUpdated,suppliesCreated,settingsUpdated,
        count:productsUpdated.length+productsCreated.length+suppliesUpdated.length+suppliesCreated.length+settingsUpdated.length};
    },
    async publish(){
      const changes=this.plan();
      if(!changes.count)return {count:0,products:0,supplies:0,settings:0};
      const current=assertRelationalData(await repository.readAll());
      assertUnchanged(baseline,current);
      const counts={count:0,products:0,supplies:0,settings:0};
      // Cada petición escribe una sola fila; ante un error se exige reimportar
      // antes de continuar, porque las operaciones previas pudieron concluir.
      baseline=null;
      for(const {row,payload} of changes.productsUpdated){
        await repository.update(repository.productSchema,'Productos',row.ID,payload,{Precio:row.Precio,EstaActivo:row.EstaActivo});counts.count++;counts.products++;
      }
      for(const {product,payload} of changes.productsCreated){
        const result=await repository.create(repository.productSchema,'Productos',payload);
        product.remoteId=Number(result.ID);counts.count++;counts.products++;
      }
      for(const {row,payload} of changes.suppliesUpdated){
        await repository.update('catalogo','Insumos',row.ID,payload,{Descripcion:row.Descripcion});counts.count++;counts.supplies++;
      }
      for(const {item,payload} of changes.suppliesCreated){
        await repository.create('catalogo','Insumos',payload);counts.count++;counts.supplies++;
      }
      for(const {row,payload} of changes.settingsUpdated){
        await repository.update('sistema','Configuracion',row.ID,payload,{Valor:row.Valor});counts.count++;counts.settings++;
      }
      // El estado local ya contiene los valores aprobados. Una nueva importación
      // reconcilia IDs nuevos y establece la siguiente línea base.
      return counts;
    }
  };
}
