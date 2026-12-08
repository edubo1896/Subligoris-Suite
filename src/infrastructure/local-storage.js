import {SEED} from '../data/seed-products.js';
import {STORAGE_KEY,PREVIOUS_KEY,OLDER_KEY,LEGACY_KEY,CONFIG_KEY} from '../data/defaults.js';
import {normalizeConfiguration} from '../application/configuration-service.js';
import {normalizeData} from '../domain/catalog.js';

const read=(key,fallback)=>{try{const text=localStorage.getItem(key);return text===null?fallback:JSON.parse(text)}catch{return fallback}};
export function loadCatalog(){
  const v03=read(STORAGE_KEY,null);
  if(v03!==null)return normalizeData(v03,SEED);
  const v02=read(PREVIOUS_KEY,null);
  if(v02!==null)return normalizeData(v02,SEED);
  const v02Legacy=read(OLDER_KEY,null);
  if(v02!==null)return normalizeData(v02,SEED);
  const v01=read(LEGACY_KEY,SEED);
  return normalizeData(Array.isArray(v01)?{products:v01}:v01,SEED);
}
export function persistCatalog(data){localStorage.setItem(STORAGE_KEY,JSON.stringify(data))}
export function loadConfig(){return normalizeConfiguration(read(CONFIG_KEY,{}))}
export function persistConfig(config){localStorage.setItem(CONFIG_KEY,JSON.stringify(config))}
