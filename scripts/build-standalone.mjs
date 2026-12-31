import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const load=rel=>readFile(path.join(root,rel),'utf8');
const ordered=[
 'src/data/seed-products.js',
 'src/data/seed-sales.js',
 'src/data/defaults.js',
 'src/domain/text.js',
 'src/domain/merchandise.js',
 'src/domain/catalog.js',
 'src/domain/quote.js',
 'src/domain/sales.js',
 'src/domain/sales-relational.js',
 'src/domain/loyalty.js',
 'src/domain/cloud-snapshot.js',
 'src/domain/relational-mapper.js',
 'src/domain/supply-catalog.js',
 'src/domain/supplies.js',
 'src/application/catalog-service.js',
 'src/application/sales-service.js',
 'src/application/live-sales-service.js',
 'src/application/loyalty-service.js',
 'src/application/loyalty-sales-service.js',
 'src/application/merchandise-service.js',
 'src/application/quote-service.js',
 'src/application/configuration-service.js',
 'src/infrastructure/supabase-rest.js',
 'src/infrastructure/connection-config.js',
 'src/application/cloud-sync-service.js',
 'src/infrastructure/supabase-relational-rest.js',
 'src/infrastructure/supabase-sales-rest.js',
 'src/application/relational-sync-service.js',
 'src/application/live-catalog-service.js',
 'src/infrastructure/local-storage.js',
 'src/infrastructure/sales-storage.js',
 'src/infrastructure/loyalty-storage.js',
 'src/presentation/tooltips.js',
 'src/presentation/sales-ui.js',
 'src/presentation/loyalty-ui.js',
 'src/presentation/cloud-ui.js',
 'src/presentation/auth-ui.js',
 'src/presentation/relational-ui.js',
 'src/presentation/app.js'
];
const parts=[];
for(const file of ordered){
  let source=await load(file);
  // Dependencias internas ya están concatenadas en orden topológico.
  source=source.replace(/^import\s+[^\n;]+;\s*$/gm,'').replace(/^export\s+/gm,'');
  if(/^\s*import\s+/m.test(source)||/^\s*export\s+/m.test(source))throw new Error(`Importación/exportación inesperada en ${file}`);
  parts.push(`// ==== ${file} ====\n${source}`);
}
const styles=await load('assets/styles.css');
const theme=await load('assets/theme-subligoris.css');
const logoDataUri='data:image/webp;base64,'+(await readFile(path.join(root,'assets/subli-logo.webp'))).toString('base64');
const page=await load('index.html');
const externalConfig=await load('config.js');
const script=(externalConfig+'\n\n'+parts.join('\n\n')).replace(/<\/script/gi,'<\\/script');
const combined=page
  .replace('<link rel="stylesheet" href="assets/styles.css">',`<style>\n${styles}\n</style>`)
  .replace('<link rel="stylesheet" href="assets/theme-subligoris.css">',`<style>\n${theme}\n</style>`)
  .replaceAll('assets/subli-logo.webp',logoDataUri)
  .replace('<script src="config.js"></script>','')
  .replace('<script type="module" src="src/main.js"></script>',`<script>\n${script}\n</script>`);
if(combined.includes('src/main.js')||combined.includes('href="assets/styles.css"'))throw new Error('Faltan recursos por incrustar');
const output=path.resolve(root,'..','SubliGoris_Suite_v0_8_9_PUBLICA.html');
await writeFile(output,combined,'utf8');
console.log(`HTML único generado: ${output} (${Buffer.byteLength(combined)} bytes)`);
