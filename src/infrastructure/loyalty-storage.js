import {emptyLoyalty,normalizeLoyalty} from '../domain/loyalty.js';
export const LOYALTY_STORAGE_KEY='sg_suite_loyalty_07';
export function loadLoyalty(){
  try{const raw=localStorage.getItem(LOYALTY_STORAGE_KEY);if(raw!==null)return normalizeLoyalty(JSON.parse(raw));}catch{}
  return emptyLoyalty();
}
export function persistLoyalty(state){localStorage.setItem(LOYALTY_STORAGE_KEY,JSON.stringify(normalizeLoyalty(state)));}
