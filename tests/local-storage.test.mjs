import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCatalog,persistCatalog,loadConfig,persistConfig} from '../src/infrastructure/local-storage.js';
import {STORAGE_KEY,PREVIOUS_KEYS,CONFIG_KEY,PREVIOUS_CONFIG_KEY} from '../src/data/defaults.js';

test('lee los almacenamientos 0.4, 0.3, 0.2 y 0.1 sin colisión de variables',()=>{
  const prior=globalThis.localStorage;
  const values=new Map();
  globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,val)=>values.set(key,val)};
  const product=(name)=>({products:[{id:'test',name,cat:'Llaveros',price:99,gain:49.5}]});
  try{
    values.set(PREVIOUS_KEYS[3],JSON.stringify([product('De 0.1').products[0]]));
    assert.equal(loadCatalog().products[0].name,'De 0.1');
    values.set(PREVIOUS_KEYS[2],JSON.stringify(product('De 0.2')));
    assert.equal(loadCatalog().products[0].name,'De 0.2');
    values.set(PREVIOUS_KEYS[1],JSON.stringify(product('De 0.3')));
    assert.equal(loadCatalog().products[0].name,'De 0.3');
    values.set(PREVIOUS_KEYS[0],JSON.stringify(product('De 0.4')));
    assert.equal(loadCatalog().products[0].name,'De 0.4');
    values.set(STORAGE_KEY,JSON.stringify(product('De 0.5')));
    assert.equal(loadCatalog().products[0].name,'De 0.5');
    const catalog=loadCatalog();
    persistCatalog(catalog);
    assert.equal(JSON.parse(values.get(STORAGE_KEY)).products[0].name,'De 0.5');
    values.set(PREVIOUS_CONFIG_KEY,JSON.stringify({filament:299,margin:50}));
    assert.equal(loadConfig().filament,299);
    persistConfig({filament:301,margin:50});
    assert.equal(JSON.parse(values.get(CONFIG_KEY)).filament,301);
  }finally{
    if(prior===undefined)delete globalThis.localStorage;
    else globalThis.localStorage=prior;
  }
});
