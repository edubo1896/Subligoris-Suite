import {SEED} from '../data/seed-products.js';
import {STORAGE_KEY,PREVIOUS_KEYS,CONFIG_KEY,PREVIOUS_CONFIG_KEY} from '../data/defaults.js';
import {normalizeConfiguration} from '../application/configuration-service.js';
import {normalizeData} from '../domain/catalog.js';

const read=(key,fallback)=>{try{const text=localStorage.getItem(key);return text===null?fallback:JSON.parse(text)}catch{return fallback}};
export function loadCatalog(){
  for(const key of [STORAGE_KEY,...PREVIOUS_KEYS]){
    const content=read(key,null);
    if(content!==null)return normalizeData(Array.isArray(content)?{products:content}:content,SEED);
  }
  return normalizeData({products:SEED},SEED);
}
export function persistCatalog(data){localStorage.setItem(STORAGE_KEY,JSON.stringify(data))}
export function loadConfig(merchandise){
  const stored=read(CONFIG_KEY,null);
  const legacy=stored===null?read(PREVIOUS_CONFIG_KEY,{}):stored;
  return normalizeConfiguration(legacy,merchandise);
}
export function persistConfig(config){localStorage.setItem(CONFIG_KEY,JSON.stringify(config))}
