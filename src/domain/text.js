// Reglas puras de normalización. No dependen de DOM ni de localStorage.
export const normalizeName = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase('es-MX');
const CONNECTORS = new Set(['a','al','ante','bajo','cabe','con','contra','de','del','desde','durante','e','el','en','entre','hacia','hasta','la','las','lo','los','mediante','o','of','on','para','por','según','sin','so','sobre','the','tras','u','versus','via','y','and']);
const ACRONYMS = {iphone:'iPhone',ipad:'iPad',ios:'iOS',macbook:'MacBook','3d':'3D','2d':'2D',f1:'F1',ps5:'PS5',ps4:'PS4',psp:'PSP',usb:'USB','usb-c':'USB-C',led:'LED',dtf:'DTF',pla:'PLA',petg:'PETG',ams:'AMS',lego:'LEGO',unam:'UNAM',nfc:'NFC',qr:'QR'};
export function titleCase(text){
  return String(text ?? '').trim().replace(/\s+/g,' ').split(' ').map((word,i)=>{
    const low=word.toLocaleLowerCase('es-MX');
    if(Object.hasOwn(ACRONYMS,low))return ACRONYMS[low];
    if(i>0 && CONNECTORS.has(low))return low;
    return low.charAt(0).toLocaleUpperCase('es-MX')+low.slice(1);
  }).join(' ');
}
export const numberOrNull = v => v===null||v===undefined||v===''?null:(Number.isFinite(Number(v))?Number(v):null);
export const uid = prefix => prefix+(globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2,10)}`);
