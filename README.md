# SubliGoris Suite · v0.6 — Ventas y Pedidos

Aplicación **local-first** y modular, compatible con GitHub Pages y el HTML único para Chrome. Conserva Catálogo 3D, Catálogos maestros, Cotizador 3D y Ajustes de v0.5.2, y agrega **Ventas y Pedidos**.

## Funciones nuevas

- Historial de renglones de la pestaña **PEDIDOS** (Google Sheets): 179 registros iniciales, mayo–noviembre, preservando importes y estado de pago de origen. No se inventan fechas exactas, abonos o agrupaciones de pedidos.
- Filtros por cliente/producto, mes, pago, mercancía, elaboración y bajas lógicas.
- Alta de ventas con múltiples partidas: artículo del catálogo 3D o captura manual, cantidad, precio, cargo extra, descuento, materiales, mano de obra y otros costos.
- Fotografía de importes y costos por venta (los precios históricos NO se reescriben al cambiar el catálogo).
- Importe de pago inicial en nuevas ventas, saldo pendiente estimado, cortesías y estados de elaboración.
- Detalle financiero, advertencias de inconsistencias del origen, baja lógica con motivo y reactivación.
- Respaldos JSON globales ahora incluyen ventas, y el historial puede importarse de forma privada sin duplicar IDs.

## Privacidad: dos entregas distintas

**1. HTML local privado:** `SubliGoris_Suite_v0_6.html` contiene los 179 registros con nombres de clientes. **No se debe publicar ni compartir**.

**2. Código modular para GitHub Pages:** el ZIP publicable sustituye `src/data/seed-sales.js` y `src/data/seed-products.js` por listas vacías: **no incluye clientes, ventas históricas ni precios internos iniciales**. Publica solo ese ZIP. Una vez abierta la web en tu navegador, usa **Ajustes → Importar respaldo** con un respaldo JSON integral exportado desde el HTML privado para restaurar el catálogo, los ajustes y las ventas. Alternativamente, en **Ventas y pedidos → Importar historial** puedes cargar únicamente `SubliGoris_Historial_PEDIDOS_PRIVADO.json`, que se entrega por separado. El JSON privado no se debe subir al repositorio.

Esta es una aplicación sin cuentas ni permisos: los registros importados quedan en `localStorage` del navegador utilizado, no en una base de datos. Si compartes acceso al mismo navegador/perfil, otras personas podrían verlos. No hay sincronización automática con Google Sheets.

## Cómo abrir

- En Android/Chrome: abre el **HTML local privado** directamente para probar el historial cargado.
- En GitHub Pages: sube el **ZIP público descomprimido** (el `index.html` debe quedar en la raíz), habilita Pages y abre la URL HTTPS. Importa el respaldo completo privado en esa misma instalación (o solo el JSON de ventas si ya tienes el catálogo en ese navegador).
- Los módulos `.js` usan `type="module"` y no suelen abrirse correctamente desde `file://` directamente; utiliza Pages o un servidor local para el proyecto modular.

## Exportación y migración

El catálogo 3D sigue bajo `sg_suite_3d_05` y sus ajustes bajo `sg_suite_costs_05`. Las ventas usan `sg_suite_sales_06` por separado. No cambies ni borres el almacenamiento de Chrome sin hacer respaldo.

En **Ajustes → Exportar respaldo** se exportan el catálogo, ajustes **y las ventas**. Si importas un respaldo anterior sin ventas, las ventas actuales no se borran. Si importas un respaldo v0.6 con ventas, se restaura el conjunto indicado. Importar historial PEDIDOS desde la pantalla Ventas **fusiona sin duplicados**, no reemplaza las ventas nuevas.

Los archivos de respaldo y el CSV de ventas contienen datos personales y costos internos. No los publiques.

## Arquitectura

```text
index.html
assets/styles.css
src/
  data/seed-products.js, seed-sales.js, defaults.js
  domain/catalog.js, quote.js, sales.js, merchandise.js, supplies.js, supply-catalog.js, text.js
  application/catalog-service.js, sales-service.js, quote-service.js, configuration-service.js, merchandise-service.js
  infrastructure/local-storage.js, sales-storage.js
  presentation/app.js, sales-ui.js, tooltips.js
  main.js
tests/catalog.test.mjs, local-storage.test.mjs, sales.test.mjs
scripts/build-standalone.mjs
```

- **Domain**: validaciones y reglas puras de importes, saldo y estados.
- **Application**: registro, fusión de histórico, baja lógica y reactivación.
- **Infrastructure**: datos de partida y `localStorage`.
- **Presentation**: filtros, formularios, detalle y confirmación.

## Límites explícitos de la v0.6

- La pestaña de origen conserva datos históricos con diferencias de total y utilidades. Se muestran advertencias, pero **no se corrigen ni reemplazan valores automáticamente**.
- Un renglón importado es un registro independiente; no se agrupan filas por cliente ni se infieren fechas exactas. Mercancía histórica se infiere visualmente solo cuando coincide el nombre exacto con el Catálogo 3D; la fuente no contiene columna Mercancía.
- No hay edición de pedidos históricos ni registro de abonos posteriores; estos flujos están previstos para una versión siguiente.
- Los totales de registros pendientes o cortesías no equivalen a ingresos recibidos. El indicador «marcado pagado» procede de la etiqueta histórica y no de comprobantes bancarios.

## Pruebas

```bash
npm test
npm run build
```

El proyecto publicable no contiene nombres de clientes, ventas históricas ni productos con precios internos. La versión privada de HTML y el archivo de historial se generan y distribuyen **separados del repositorio**.
[Uploading README.md…]()
