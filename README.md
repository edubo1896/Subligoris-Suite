# SubliGoris Suite — Historial y módulos (versión actual: 0.8.3)

## Nuevo en esta versión

- **Ajustes → Base de datos:** configuración de Supabase, inicio/cierre de sesión, consulta de estado remoto, carga y descarga manual de un respaldo completo.
- **PostgreSQL con Supabase Auth y Row Level Security (RLS):** una fila JSONB privada por cuenta autenticada, resguardando catálogo, ajustes, ventas y programa de lealtad.
- **Concurrencia segura:** el servidor actualiza únicamente cuando la revisión coincide, rechazando sobrescrituras de otro dispositivo.
- **Protección local:** antes de descargar/reemplazar desde la nube, genera un JSON de seguridad del navegador.
- **Sin secretos en GitHub:** se aceptan solo la clave pública publishable o anon legacy. La contraseña nunca se guarda; la sesión vive en sessionStorage.
- **Sin sincronización automática por ahora:** las operaciones siguen funcionando localmente. Esta es la primera etapa de una migración gradual, no una base de datos de tablas relacionales para cada entidad.

**Manual de configuración de Supabase y SQL:** [`database/README.md`](database/README.md) y [`database/001_cloud_snapshots.sql`](database/001_cloud_snapshots.sql).

### Arquitectura de la integración

| Capa | Archivos nuevos | Responsabilidad |
|---|---|---|
| Domain | `src/domain/cloud-snapshot.js` | Valida el contenido y la versión de un respaldo remoto. |
| Application | `src/application/cloud-sync-service.js` | Orquesta subida/descarga, protege la revisión y ejecuta copia local preventiva. |
| Infrastructure | `src/infrastructure/supabase-rest.js` | Supabase Auth y REST/PostgREST, acceso y actualización con control optimista. |
| Presentation | `src/presentation/cloud-ui.js` | Interfaz de configuración y transferencias en Ajustes. |
| Database | `database/001_cloud_snapshots.sql` | PostgreSQL/RLS y escritura transaccional por revisión. |
| Tests | `tests/cloud-sync.test.mjs` | Pruebas de permisos/configuración, flujo, validación y conflictos. |

### Actualización desde v0.7.1

Los datos anteriores siguen intactos: `sg_suite_3d_05`, `sg_suite_costs_05`, `sg_suite_sales_06` y `sg_suite_loyalty_07`. Desde v0.8.2, la URL y clave pública se leen de `config.js`; la sesión temporal permanece en `sg_suite_cloud_session_08` de sessionStorage. Los archivos JSON exportados no incluyen tokens ni credenciales.

**Archivos modificados:** `index.html`, `assets/styles.css`, `src/presentation/app.js`, `scripts/build-standalone.mjs`, `package.json`, `README.md`.

**Archivos nuevos:** `src/domain/cloud-snapshot.js`, `src/application/cloud-sync-service.js`, `src/infrastructure/supabase-rest.js`, `src/presentation/cloud-ui.js`, `database/001_cloud_snapshots.sql`, `database/README.md`, `tests/cloud-sync.test.mjs`.

---

# SubliGoris Suite v0.7.1 — Programa de Lealtad

## Novedades de esta versión

**Actualización de integración v0.7.1:** el Programa de Lealtad ahora consulta las ventas registradas y acumula automáticamente los sellos cuando se guarda una venta nueva elegible. La administración de regalos se trasladó al Catálogo 3D. Se conserva la identidad visual y el diseño móvil.

### Reglas del programa

- **8 sellos** para completar la tarjeta y reclamar **1 regalo** de la lista de productos de regalo activos.
- **1 sello por cada $100 MXN acumulados**. Los centavos se almacenan como números enteros, no se redondean prematuramente.
- Una compra de $80 produce 0 sellos y deja $80 de saldo; otra de $220 acumula un total de $300, entrega **3 sellos** y deja saldo $0.
- Una compra de $350 entrega **3 sellos** y deja **$50** a favor de la siguiente compra.
- Al completar los 8 sellos se habilita el canje. Se confirma el regalo; se guardan cliente, nombre del regalo y fecha en el historial; los sellos regresan a **0/8** y se **conserva el saldo pendiente**.
- Si una compra supera los $100 necesarios para completar el octavo sello, se acumula el dinero sobrante como saldo reservado y no se pierden esos importes. Después del canje, una siguiente compra aplica ese saldo y genera los sellos correspondientes al nuevo ciclo. Por ejemplo: 7 sellos + $50 + $350 => 8 sellos + $300 reservados. Al canjear queda 0/8 + $300 reservados; con la siguiente compra de $100 se otorgan 4 sellos.
- Las **ventas nuevas** registradas dentro de la Suite suman sellos automáticamente sobre el total final del pedido, aunque el anticipo sea cero. Las cortesías y las ventas con importe cero no suman. Los registros antiguos e importaciones históricas no se re-acreditan.

### Funcionalidades

- Consultar clientes existentes en Ventas y Pedidos mediante sugerencias; se unifican nombres iguales sin distinción de mayúsculas o acentos. Los nuevos clientes se generan al registrar su primera venta elegible.
- Panel con 8 sellos visuales, barra de progreso, saldo pendiente y monto para el próximo sello.
- El formulario manual de compra se eliminó de Lealtad. Cada venta nueva guarda el ID único del pedido como referencia de acreditación; los reintentos al cargar la aplicación no duplican sellos.
- Administración del catálogo de regalos **dentro de la pantalla Catálogo 3D**: agregar, editar, activar o desactivar; los regalos inicialmente están **vacíos**. El historial mantiene la fotografía del nombre del regalo, aunque luego sea modificado.
- Canje con confirmación, requisito estricto de 8 sellos y regalo activo; historial cronológico de compras y canjes, sin edición retroactiva.
- **Ajustes → Exportar respaldo** incluye `loyalty`. **Ajustes → Importar respaldo** lo recupera. Un respaldo antiguo que no trae `loyalty` conserva los datos de lealtad existentes y no los elimina.

### Almacenamiento y privacidad

- `localStorage` independiente: `sg_suite_loyalty_07`. Las claves anteriores `sg_suite_3d_05`, `sg_suite_costs_05` y `sg_suite_sales_06` permanecen intactas.
- Los datos viven en el navegador/origen donde se registran; **no se sincronizan automáticamente** con Google Sheets ni entre dispositivos.
- El archivo **HTML PRIVADO** distribuido aparte incluye los productos y las ventas históricos precargados y nunca debe publicarse.
- Este **ZIP para GitHub Pages** tiene `src/data/seed-products.js` y `src/data/seed-sales.js` vacíos, sin datos de clientes o precios internos. La lista de regalos parte vacía en todos los casos. Para recuperar tus datos en GitHub Pages, importa un respaldo JSON privado desde Ajustes.
- No publiques archivos JSON de respaldo ni el HTML privado; contienen información personal de clientes y valores financieros.

### Arquitectura Clean Architecture

| Capa | Implementación |
| --- | --- |
| **Domain** | `src/domain/loyalty.js`: validación de importes, progreso de sellos, remanentes, integridad del respaldo. |
| **Application** | `src/application/loyalty-service.js`: alta/edición/activación de regalos y canjes; `src/application/loyalty-sales-service.js`: acreditación automática e idempotente desde Ventas. |
| **Infrastructure** | `src/infrastructure/loyalty-storage.js`: `localStorage` y lectura/escritura de estado. |
| **Presentation** | `src/presentation/loyalty-ui.js`: interfaz, eventos y renderizado. |
| **Integración** | `src/presentation/app.js`, `index.html`, `assets/styles.css`, `scripts/build-standalone.mjs`. |

### Archivos iniciales del módulo de lealtad (v0.7.0)

- `src/domain/loyalty.js`
- `src/application/loyalty-service.js`
- `src/infrastructure/loyalty-storage.js`
- `src/presentation/loyalty-ui.js`
- `tests/loyalty.test.mjs`
- `tests/loyalty_ui_test.py`

### Archivos inicialmente modificados en v0.7.0

- `index.html`
- `assets/styles.css`
- `src/presentation/app.js`
- `scripts/build-standalone.mjs`
- `package.json`
- `README.md`

**En v0.7.1 se incorporó la integración entre Ventas y Lealtad sin alterar las reglas del Cotizador 3D.**

### Pruebas y despliegue

```bash
npm test          # 54 pruebas unitarias
npm run build     # Produce un HTML público único en el directorio padre
python tests/loyalty_sales_ui_test.py  # Prueba de interfaz actual: lealtad y ventas
```

En GitHub Pages descomprime el ZIP en la raíz del repositorio y publica la carpeta raíz; `index.html` carga `src/main.js` con `type="module"`. Para pruebas locales con Chrome se recomienda el HTML único público o privado. No se necesita backend.

---

# SubliGoris Suite v0.6.4 — Resultado financiero sincronizado

## Corrección v0.6.4

- En **Resultado estimado**, el importe principal ahora es la **venta estimada del lote** con el nivel elegido. Se actualizan al instante la utilidad del lote y el margen; los costos reales del lote, el costo por pieza, el tiempo y las piezas permanecen visibles.
- En **Desglose de costos del lote**, los renglones de producción no cambian al seleccionar un nivel, porque no varían por el precio de venta. Sí cambian **Precio por pieza**, **Venta total del lote**, **Utilidad estimada del lote** y **Margen seleccionado** en función de Económico, Recomendado o Premium.
- La capa **Domain** sigue calculando los tres precios y la capa **Presentation** solo representa el nivel activo; se reutiliza la cotización calculada al cambiar de opción. Guardar en catálogo toma el mismo nivel seleccionado.
- Se añadieron pruebas de interfaz para validar los tres cambios y la invariabilidad de costos.


## Cambios frente a v0.6.2

- **Cotizador 3D:** las tarjetas de Costo Económico, Costo Recomendado y Costo Premium son seleccionables. Se actualizan el precio por pieza, venta total del lote y utilidad estimada del lote. Los costos reales de producción no cambian al elegir el nivel de precio.
- **Guardar producto en Catálogo 3D:** escribe nombre, selecciona un tipo de producto (y temporada opcional), elige el precio y pulsa **Guardar producto en el Catálogo 3D**. Se conserva el nivel de precio, un resumen y la fotografía de costos del lote; se usa la utilidad real derivada de esta cotización, en lugar de aplicar el reparto 50/25/25 del registro manual. Se evita crear un duplicado activo con el mismo nombre y tipo. La aplicación no permite guardar con costos de insumos seleccionados sin configurar.
- **Campos retirados:** Modo detallado, Soportes extra, Purga + torre extra, Modelado adicional y Empaque adicional. Captura en Gramaje estimado del lote completo el material real, incluidos soportes y purga, o usa el factor de estimación móvil.
- **Registrar venta:** el campo Cliente muestra hasta ocho coincidencias de las ventas guardadas conforme escribes, con selección táctil y teclado; puedes escribir nombres nuevos libremente.
- **Persistencia:** sin cambios en las claves `sg_suite_3d_05`, `sg_suite_costs_05` y `sg_suite_sales_06`, compatibles con tus respaldos anteriores. El ZIP público contiene semillas privadas vacías.

## Archivos modificados desde v0.6.2

- `index.html`
- `assets/styles.css`
- `src/domain/quote.js`
- `src/application/quote-service.js`
- `src/presentation/app.js`
- `src/presentation/sales-ui.js`
- `tests/catalog.test.mjs`
- `scripts/build-standalone.mjs`
- `package.json`
- `README.md`

Ningún archivo nuevo. Los demás archivos no cambian.

## Pruebas

`npm test` y `npm run build`. Publica en GitHub Pages solo el ZIP público. Nunca subas el HTML privado que contiene los nombres de clientes y los precios del catálogo.

---

# SubliGoris Suite v0.6.2 — Edición de estados y simplificación de ventas

## Cambios desde v0.6.1

- **Detalle de venta**: botón **Editar estatus**, con campos **Estatus de Venta** y **Estatus de Pago**. Permite cambios en ventas nuevas e históricas. La capa de aplicación valida los estados y guarda un movimiento `update_status` con valores previos y nuevos en `history`. La edición no cambia precios, partidas ni importes originalmente importados de Excel.
- **Registrar venta**: primero se muestra el bloque de **Cortesía / regalo** con una casilla alineada a la izquierda y su explicación, seguido por **Pago recibido en esta venta (MXN)**. Marcar cortesía lo deshabilita y restablece a cero. El resumen contiene únicamente **Total de la venta** (muestra cero si es cortesía).
- **Productos de la venta**: solo se permiten productos vigentes del Catálogo 3D. Ya no existe la opción «Personalizado / no registrado». Los campos Nombre, Mercancía y Precio unitario son informativos y están bloqueados. Se retiraron Materiales (total), Mano de obra (total) y Otros gastos de esta partida. El sistema conserva automáticamente una fotografía del precio del catálogo y sus costos registrados/estimados para cada partida; estos últimos no se capturan manualmente.
- **Compatibilidad**: se conserva la clave `sg_suite_sales_06`, el historial de 179 renglones en la versión HTML privada y la importación de respaldos anteriores. No se cambia Google Sheets ni los otros módulos.
- **Aclaración sobre pagos**: cambiar manualmente el Estatus de Pago **no crea un movimiento de cobro ni cambia el monto recibido originalmente**. Los indicadores «Marcado pagado» y «Saldo pendiente» reflejan el estado manual, pero el pago inicial no representa abonos posteriores. El control de pagos detallado se desarrollará en una etapa futura.
- **Privacidad**: el ZIP publicable incluye `src/data/seed-sales.js` y `src/data/seed-products.js` vacíos. El HTML privado con clientes y precios se distribuye solo fuera del repositorio.

## Estructura de capas

- `src/domain/sales.js`: consulta de estados, saldos y cálculos.
- `src/application/sales-service.js`: actualización de estatus con auditoría y fotografía de producto.
- `src/infrastructure/sales-storage.js`: persistencia `localStorage`, sin cambios.
- `src/presentation/sales-ui.js`: controles del formulario y del detalle.
- `index.html`, `assets/styles.css`: interfaz y estilos responsivos.

## Archivos modificados frente al paquete v0.6.1

- `index.html`
- `assets/styles.css`
- `src/domain/sales.js`
- `src/application/sales-service.js`
- `src/presentation/sales-ui.js`
- `tests/sales.test.mjs`
- `scripts/build-standalone.mjs`
- `package.json`
- `README.md`

**Sin nuevos archivos.** Los demás archivos del proyecto modular conservan los mismos bytes de v0.6.1.

## Pruebas

Ejecuta `npm test` y `npm run build`. Para GitHub Pages, publica solo los archivos descomprimidos del ZIP público. Para probar con el historial de Excel, usa el HTML privado v0.6.2; nunca publiques el HTML privado ni el JSON de PEDIDOS.

---

# Historial de cambios: v0.6.1

- Filtros independientes por Cliente y Producto (desplegables derivados de los registros cargados), combinables con Mes, Estatus de Pago, Mercancía y Estatus de Venta.
- Los cuatro indicadores monetarios y el contador se recalculan únicamente con los registros que coinciden con los filtros.
- Historial con Fecha / periodo sin referencias técnicas, Cantidad separada de Productos y botón Detalle como única acción.
- Se retira de la interfaz el control de bajas/reactivaciones de ventas; se conservan los campos históricos en respaldos anteriores sin perder datos.
- El módulo de Catálogo conserva sus propias bajas lógicas, sin cambios.
- La clave de almacenamiento de ventas no cambia (`sg_suite_sales_06`).
- El ZIP público no incorpora clientes ni productos internos. La versión HTML PRIVADA se genera por separado.

# Funcionalidades base de Ventas y Pedidos (v0.6)

Aplicación **local-first** y modular, compatible con GitHub Pages y el HTML único para Chrome. Conserva Catálogo 3D, Catálogos maestros, Cotizador 3D y Ajustes de v0.5.2, y agrega **Ventas y Pedidos**.

## Funciones base v0.6.1

- Historial de renglones de la pestaña **PEDIDOS** (Google Sheets): 179 registros iniciales, mayo–noviembre, preservando importes y estado de pago de origen. No se inventan fechas exactas, abonos o agrupaciones de pedidos.
- Filtros desplegables por cliente y producto, mes, estatus de pago, mercancía y estatus de venta.
- Alta de ventas con múltiples partidas: productos vigentes del catálogo 3D, cantidad, cargo extra y descuento. El precio se obtiene del catálogo; materiales y mano de obra se registran automáticamente como parte de la fotografía del producto.
- Fotografía de importes y costos por venta (los precios históricos NO se reescriben al cambiar el catálogo).
- Importe de pago inicial en nuevas ventas, saldo pendiente estimado, cortesías y estados de elaboración.
- Detalle financiero y advertencias de inconsistencias del origen. Desde v0.6.1 no se ofrecen bajas ni reactivaciones de ventas en la interfaz.
- Respaldos JSON globales ahora incluyen ventas, y el historial puede importarse de forma privada sin duplicar IDs.

## Privacidad: dos entregas distintas

**1. HTML local privado:** `SubliGoris_Suite_v0_6_1.html` contiene los 179 registros con nombres de clientes. **No se debe publicar ni compartir**.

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
- **Application**: registro y fusión de histórico. Las funciones anteriores de baja y reactivación permanecen internamente por compatibilidad con respaldos, pero no están disponibles en la interfaz.
- **Infrastructure**: datos de partida y `localStorage`.
- **Presentation**: filtros, formularios y detalle.

## Límites explícitos de la v0.6.1

- La pestaña de origen conserva datos históricos con diferencias de total y utilidades. Se muestran advertencias, pero **no se corrigen ni reemplazan valores automáticamente**.
- Un renglón importado es un registro independiente; no se agrupan filas por cliente ni se infieren fechas exactas. Mercancía histórica se infiere visualmente solo cuando coincide el nombre exacto con el Catálogo 3D; la fuente no contiene columna Mercancía.
- Los estatus de pedidos históricos sí pueden actualizarse desde el detalle, sin cambiar los valores de Excel. Aún no hay edición de partidas, modificación de importes originales ni control de abonos posteriores.
- Los totales de registros pendientes o cortesías no equivalen a ingresos recibidos. El indicador «marcado pagado» procede de la etiqueta histórica y no de comprobantes bancarios.

## Pruebas

```bash
npm test
npm run build
```

El proyecto publicable no contiene nombres de clientes, ventas históricas ni productos con precios internos. La versión privada de HTML y el archivo de historial se generan y distribuyen **separados del repositorio**.

### Verificación de esta actualización

Se ejecutaron 35 pruebas de Node.js y pruebas de interfaz en Chromium con almacenamiento simulado para filtros combinados, recálculo de indicadores y captura de ventas con múltiples partidas. No se alteró el esquema de `localStorage`.


## v0.7.1 · Lealtad automática desde Ventas y Pedidos

- Las ventas creadas desde esta versión, con importe mayor a cero y sin cortesía, generan sellos automáticamente a partir del **total de la venta** (independientemente del anticipo recibido). Los descuentos ya forman parte del total.
- Cada venta registra su ID en el movimiento de lealtad para prevenir duplicidades. Al reiniciar la suite se concilian únicamente las ventas marcadas para acumulación automática que aún no tengan movimiento.
- No se acumulan ventas históricas importadas, ni ventas anteriores a esta funcionalidad: evitar doble registro con compras manuales antiguas.
- Se retiró el formulario manual de compras del Programa de Lealtad. El catálogo de regalos ahora está dentro del Catálogo 3D; el canje se muestra a todo el ancho.
- Registrar Venta incorpora **Número de contacto (opcional)**; solo se almacena en el registro y se muestra en detalle y CSV. No existe envío de WhatsApp ni SMS. El estatus inicial se fuerza a **Registrado** y se modifica posteriormente en Detalle de Venta. Los controles Cortesía y Pago recibido están en el Resumen financiero.
- Los datos continúan guardados en `localStorage`. Exporta un respaldo privado antes de reemplazar la versión. Nunca subas los datos de clientes a GitHub.

---

## v0.8.1 · Conexión con tablas reales de SubliGoris

**Etapa 2, sin nuevas tablas:** conectamos `Productos`, `Insumos` y `Configuracion` a Supabase por REST utilizando la misma sesión Auth de v0.8.0; `TipoProducto`, `Temporada` y `TipoMercancia` se consultan como catálogos de referencia. No se modifican ventas ni lealtad.

- Interfaz en Ajustes: Probar acceso, Importar tablas (con copia preventiva), Revisar cambios, Publicar cambios (con confirmación y detección de conflictos).
- Importación aditiva: conserva los productos locales y sus IDs, sin modificar las referencias en ventas previas; la información importada aparece en Catálogo y Cotizador.
- Publicación explícita de productos vinculados y productos creados después de importar, insumos y ajustes. No se publican artículos previos exclusivos del navegador ni se eliminan registros.
- Ajusta el esquema de Productos según la ubicación real de la tabla: `catalogo`, `public` o `sistema`.
- Script de RLS: [`database/002_operational_access.sql`](database/002_operational_access.sql). Manual detallado: [`database/README_OPERACIONAL_081.md`](database/README_OPERACIONAL_081.md).
- **Persistencia todavía mixta:** la app mantiene su almacenamiento local y la publicación a SQL requiere pulsar «Publicar cambios». El respaldo de snapshots continúa separado. Una futura fase podrá incorporar operaciones CRUD automáticas y tablas para ventas, pagos y sellos.

### Arquitectura

| Capa | Archivo nuevo | Función |
|---|---|---|
| Domain | `src/domain/relational-mapper.js` | Conversión de columnas y equivalencias ID sin depender de la red. |
| Application | `src/application/relational-sync-service.js` | Importación aditiva, plan de cambios y control de conflictos. |
| Infrastructure | `src/infrastructure/supabase-relational-rest.js` | Acceso PostgREST con sesión Auth y esquemas `catalogo`/`sistema`. |
| Presentation | `src/presentation/relational-ui.js` | Controles visuales de carga, prueba y publicación. |
| Database | `database/002_operational_access.sql` | Privilegios mínimos y RLS para un usuario autorizado. |
| Tests | `tests/relational.test.mjs` | Validación de mapeos, autenticación y cambios. |

**Archivos modificados respecto de v0.8.0:** `index.html`, `assets/styles.css`, `src/presentation/app.js`, `scripts/build-standalone.mjs`, `package.json`, `README.md`.

---

## v0.8.2 · Conexión por archivo, sin captura de configuración en interfaz

- **Nuevo archivo de raíz** `config.js`: `supabase.url`, `supabase.publishableKey`, `supabase.productsSchema`. Editarlo es suficiente para configurar la aplicación modular de GitHub Pages; no necesitas tocar Ajustes ni volver a compilar el proyecto modular.
- La URL y clave pública **ya no se solicitan ni se guardan desde Ajustes**. Se conserva únicamente el login de usuario de Supabase Auth y los controles operativos de importación/publicación.
- La pantalla muestra proyecto y esquema como **datos de solo lectura**; **no muestra la clave**.
- `src/infrastructure/connection-config.js` concentra lectura/validación del archivo. Los módulos de infraestructura de Supabase obtienen la conexión desde ese adaptador. Nada se lee de la configuración histórica en `localStorage`.
- La construcción HTML de un solo archivo incrusta el `config.js` vigente; si cambias este archivo después, vuelve a ejecutar `npm run build` para regenerar el HTML.
- No subas secretos de Supabase (`sb_secret_`, `service_role`) ni contraseñas al repositorio. La clave pública **no da seguridad por sí sola**: configura Auth y RLS.
- Guía completa: [`CONFIGURACION_SUPABASE_v0_8_2.md`](CONFIGURACION_SUPABASE_v0_8_2.md).
- Esta actualización **no cambia la estructura de PostgreSQL ni implementa sincronización automática de ventas y lealtad**.

---

## v0.8.3 · Esquemas por tabla en `config.js`

- Define `supabase.schemas` con seis propiedades: `productos`, `insumos`, `tipoProducto`, `tipoMercancia`, `temporada` y `configuracion`. Cada propiedad se configura **sin comas**, con un solo esquema.
- `src/infrastructure/connection-config.js` valida las propiedades y el nombre de cada esquema, con valores predeterminados que coinciden con tu estructura actual. Conserva compatibilidad con `productsSchema` de v0.8.2.
- `src/infrastructure/supabase-relational-rest.js` utiliza las propiedades correspondientes en `Accept-Profile` (consultas) y `Content-Profile` (altas/actualizaciones). Incluye métodos específicos para que **Application no dependa de nombres de esquemas**.
- Ajustes solo muestra la configuración vigente, sin permitir editarla desde la interfaz; se mantiene el inicio de sesión y el flujo de importación/publicación.
- No hay cambios de SQL ni migración de datos. Para esquemas distintos a `catalogo`/`sistema`, adapta las políticas RLS, permisos y esquemas expuestos en Supabase.
- **Documentación principal:** [`CONFIGURACION_SUPABASE_v0_8_3.md`](CONFIGURACION_SUPABASE_v0_8_3.md).

**Archivos nuevos:** `CONFIGURACION_SUPABASE_v0_8_3.md`.

**Archivos modificados:** `config.js`, `index.html`, `src/infrastructure/connection-config.js`, `src/infrastructure/supabase-relational-rest.js`, `src/application/relational-sync-service.js`, `src/presentation/relational-ui.js`, `src/presentation/cloud-ui.js`, `scripts/build-standalone.mjs`, `package.json`, `README.md`, `CONFIGURACION_SUPABASE_v0_8_2.md`, `tests/connection-config.test.mjs`, `tests/relational.test.mjs`, `tests/connection_ui_test.py`, `tests/relational_ui_test.py`, `tests/cloud_ui_test.py`, `database/README_OPERACIONAL_081.md`.


## v0.8.4 — Diagnóstico de errores Supabase Auth

- En **Ajustes → Base de datos**, los errores muestran un enlace **Ver detalle técnico del error**.
- Las fallas de `fetch` incluyen categoría `NETWORK`, método/ruta y mensaje nativo del navegador (por ejemplo `TypeError: Failed to fetch`); no se inventa una causa concreta de DNS/CORS/certificado cuando el navegador no la proporciona.
- Los errores HTTP muestran código de estado, `error_code` y mensaje de Supabase cuando estén disponibles.
- Las claves públicas, tokens de sesión y contraseñas se omiten de los diagnósticos.
- Un error `NETWORK` sucede antes de recibir respuesta HTTP. Un error `HTTP 400 invalid_credentials` significa que Supabase sí respondió y rechazó el acceso.
- No se modificó la configuración por archivo, ni la estructura de tablas, ni las reglas de negocio.


## v0.8.5 — Corrección del inicio de sesión con Supabase en el navegador

- **Causa corregida:** en `src/infrastructure/supabase-rest.js` se almacenaba la función nativa `fetch` como propiedad de una clase y se llamaba mediante `this.fetchImpl(...)`. En Chromium, `window.fetch` requiere el contexto global de `Window` y la llamada arrojaba `TypeError: Failed to execute 'fetch' on 'Window': Illegal invocation` antes de enviar la solicitud a Supabase.
- **Solución:** se vincula la función inyectada a `globalThis` al construir el repositorio. No cambia las credenciales, los endpoints ni las políticas RLS, y aplica tanto a autenticación y respaldos como al acceso relacional que comparte el repositorio.
- **Diagnóstico:** sigue disponible «Ver detalle técnico del error» para identificar posibles errores posteriores (por ejemplo, correo sin confirmar o credenciales inválidas).
- **Pruebas:** se añadió una regresión que simula un `fetch` que exige el contexto global.
- **Seguridad:** los archivos públicos conservan semillas vacías y `config.js` sin credenciales; al actualizar en GitHub Pages conserva los valores públicos de conexión de tu `config.js` existente. Nunca coloques claves secretas o contraseñas en el repositorio.
[README.md](https://github.com/user-attachments/files/36942242/README.md)
