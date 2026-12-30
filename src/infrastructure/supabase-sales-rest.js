// Infraestructura: CRUD transaccional de ventas por RPC y lectura por tablas existentes.
export class SupabaseSalesRepository {
  constructor(operationalRepository,schemas){this.operational=operationalRepository;this.schemas=schemas;}
  async readAll(){
    if(!this.operational.authenticated)throw new Error('Inicia sesión en Supabase para consultar ventas.');
    const [clients,sales,parts,paymentStatuses,orderStatuses]=await Promise.all([
      this.operational.list(this.schemas.cliente,'Cliente'),
      this.operational.list(this.schemas.venta,'Venta'),
      this.operational.list(this.schemas.partidasVenta,'PartidasVenta'),
      this.operational.list(this.schemas.estatusPago,'EstatusPago'),
      this.operational.list(this.schemas.estatusVenta,'EstatusVenta')
    ]);
    // La tabla de migración es opcional. Nunca impide operar si aún no se instaló.
    let importRows=[];
    try{importRows=await this.operational.list(this.schemas.venta,'ImportacionPedidos');}catch{}
    return {clients,sales,parts,paymentStatuses,orderStatuses,importRows};
  }
  async rpc(name,params){
    if(!['registrar_venta','actualizar_venta','actualizar_estatus_venta'].includes(name))throw new Error('Operación no autorizada.');
    const rows=await this.operational.client.request(`/rest/v1/rpc/${name}`,{
      method:'POST',authorized:true,body:params,
      headers:{'Content-Profile':this.schemas.venta,'Accept-Profile':this.schemas.venta}
    });
    const result=Array.isArray(rows)?rows[0]:rows;
    if(!result?.ID||!result?.Folio)throw new Error('PostgreSQL no confirmó el ID y folio de la venta.');
    return result;
  }
  create(payload){return this.rpc('registrar_venta',{p_data:payload});}
  update(payload){return this.rpc('actualizar_venta',{p_data:payload});}
  changeStatuses(id,paymentId,stageId){return this.rpc('actualizar_estatus_venta',{
    p_venta_id:id,p_estatus_pago:paymentId,p_estatus_venta:stageId
  });}
}
