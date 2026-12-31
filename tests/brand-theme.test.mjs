import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const load = (file) => readFile(new URL(file,root),'utf8');

test('paleta corporativa de ocho colores en la capa visual',async()=>{
 const theme=await load('assets/theme-subligoris.css');
 for(const hex of ['#D0A6EF','#EAA2E8','#BACBF4','#55346B','#FCE8C1','#CFF0E5','#FEEDF8','#FEFEFE'])
   assert.ok(theme.includes(hex),`Falta el color ${hex}`);
 assert.match(theme,/\.auth-screen\s*\{/);
 assert.match(theme,/\.app-header\s*\{/);
 assert.match(theme,/\.offer/);
 assert.match(theme,/\.sale-status/);
});

test('logo original y tema se cargan en login, cabecera y favicon',async()=>{
 const html=await load('index.html');
 assert.match(html,/<img class="auth-logo"[^>]+src="assets\/subli-logo\.webp"/);
 assert.match(html,/<img class="brand-logo"[^>]+src="assets\/subli-logo\.webp"/);
 assert.match(html,/<link rel="icon" href="assets\/subli-logo\.webp"/);
 assert.match(html,/<link rel="stylesheet" href="assets\/theme-subligoris\.css"/);
 const img=await stat(new URL('assets/subli-logo.webp',root));
 assert.ok(img.size>1000);
});
