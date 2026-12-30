import {saleTotal} from '../domain/sales.js';
import {registerLoyaltyPurchase} from './loyalty-service.js';

// Interacción entre módulos: solo ventas nuevas marcadas por este release.
// El ID de venta identifica de forma unívoca cada acreditación y evita duplicados.
export function accrueLoyaltyForSale(loyaltyState,sale,at=new Date().toISOString()){
  if(!sale||!['suite_v06','postgres_sale'].includes(sale.source)||sale.loyaltyAutoAccrue!==true)return null;
  if(loyaltyState.movements.some(m=>m.type==='purchase'&&(m.saleId===sale.id||m.reference===`Venta ${sale.id}`)))return null;
  if(sale.courtesy)return null;
  const total=saleTotal(sale);
  if(!Number.isFinite(total)||total<=0)return null;
  return registerLoyaltyPurchase(loyaltyState,{
    clientName:sale.client,amount:total,reference:`Venta ${sale.id}`,saleId:sale.id,
    notes:'Acumulación automática al registrar la venta.'
  },at);
}
