import {SEED_SALES} from '../data/seed-sales.js';
import {normalizeSales} from '../application/sales-service.js';
export const SALES_STORAGE_KEY='sg_suite_sales_06';
export function loadSales(){
  try {const raw=localStorage.getItem(SALES_STORAGE_KEY); if(raw!==null)return normalizeSales(JSON.parse(raw));}catch{}
  return normalizeSales({records:SEED_SALES});
}
export function persistSales(state){localStorage.setItem(SALES_STORAGE_KEY,JSON.stringify(normalizeSales(state)));}
