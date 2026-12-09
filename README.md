# SubliGoris Suite 3D · v0.5.2

Aplicación web estática, móvil y sin servidor para el catálogo de productos y la cotización de impresión 3D. Conserva el sistema visual de la versión 0.4.1, con separación por capas inspirada en **Clean Architecture**. Almacena información en `localStorage` y permite exportar/importar JSON.

## Nuevas funciones v0.5

### Cotizador 3D: datos por placa

- **Tiempo de impresión por placa (h)** × **número de placas** = horas totales de máquina.
- **Piezas por placa** × **número de placas** = piezas producidas en el lote.
- **Gramaje estimado** = **total del lote** (no se multiplica por placas); soportes extra y purga se capturan también por lote en modo detallado.
- Si las placas no son homogéneas (distintos tiempos o cantidades de piezas), cotízalas por separado.

### Catálogo maestro «Mercancía»

Por defecto existen tres opciones con identificadores estables:

- `mer_3d`: Producto 3D
- `mer_cricut`: Papelería (Cricut)
- `mer_sublim`: Sublimación

La pantalla Catálogos admite crear, renombrar, dar de baja lógicamente y reactivar mercancías. No permite dar de baja una mercancía si tiene insumos configurados, aun cuando el costo del insumo no se haya registrado. Para desactivarla, reasigna primero todos sus insumos en **Ajustes** y guarda la configuración.

### Insumos por mercancía e insumos de entrega

Los 13 insumos existentes conservan costo del paquete y unidades por paquete y añaden:

- `merchandiseId`: mercancía a la que pertenecen, únicamente cuando **no** son de entrega. Los insumos de versiones antiguas se asignan a `mer_3d` si son opcionales.
- `isDelivery`: **Sí** = aparece en Entrega de cualquier cotizador; solo se cobra si el usuario lo marca y guarda `merchandiseId: null`. En Ajustes bloquea Mercancía. **No** = habilita Mercancía y ofrece el insumo como Extra opcional solo en ese cotizador.

En **Cotizador 3D → Extras y Entrega**:

- Los insumos de **Producto 3D** que no sean de entrega se pueden seleccionar opcionalmente y se indica la **cantidad utilizada por pieza** (inicialmente 1). Su importe es `costo unitario × cantidad por pieza × número de piezas`.
- Los insumos de **entrega** aparecen en una sección independiente y tienen **casilla de selección y unidades por lote**. Si no se seleccionan, se calculan 0 unidades y $0. Si se seleccionan, el costo es `costo unitario × unidades por lote`; nunca se duplican como Extras.
- Los opcionales sin costo de paquete configurado se pueden marcar, pero la aplicación suspende el precio final y solicita configurar el costo en Ajustes. Si seleccionas un insumo de entrega sin costo configurado, la app avisa que la cotización está incompleta y **no muestra precios finales**; los no seleccionados no bloquean la cotización.
- La reserva por fallos se calcula sobre producción (filamento, energía, desgaste, preparación, trabajo manual y costos detallados), **antes de sumar Extras y entrega**.

### Tres propuestas de venta

El porcentaje guardado en **Ajustes → Margen de venta** corresponde al **margen Recomendado** (utilidad / precio de venta), no a un recargo sobre el costo:

- **Económico**: margen recomendado − 15 puntos porcentuales, con mínimo 0%.
- **Recomendado**: margen configurado.
- **Premium**: margen recomendado + 15 puntos porcentuales, con máximo 95%.

Cada tarjeta muestra precio sugerido por pieza (redondeado hacia arriba al centavo), **utilidad por pieza** y **margen real aproximado**. No calcula impuestos, comisiones de venta ni envíos por separado: intégralos a los costos correspondientes antes de usar el resultado como cotización definitiva.

## Estructura por capas

```text
index.html                             Entrada principal GitHub Pages
assets/styles.css                      Sistema visual compartido
src/main.js                            Punto de entrada de UI
src/data/defaults.js                   Catálogos de fábrica, insumos e IDs de almacenamiento
src/data/seed-products.js              Catálogo inicial
src/domain/text.js                     Capitalización/normalización
src/domain/catalog.js                  Entidades de producto, migraciones y validaciones
src/domain/merchandise.js              Normalización y restricciones de mercancía [NUEVO]
src/domain/supplies.js                 Validación y costo unitario de insumos
src/domain/supply-catalog.js           [NUEVO] Definiciones y alta de insumos personalizados
src/domain/quote.js                    Cálculos puros y propuestas de precio
src/application/catalog-service.js     Alta, edición y baja de productos, tipos y temporadas
src/application/merchandise-service.js Casos de uso de mercancía [NUEVO]
src/application/quote-service.js       Selección y clasificación de extras [NUEVO]
src/application/configuration-service.js Configuración e insumos
src/infrastructure/local-storage.js    Persistencia y compatibilidad con versiones previas
src/presentation/app.js                Componentes, eventos, formularios y resultados
src/presentation/tooltips.js           Tooltips accesibles
scripts/build-standalone.mjs           Generador HTML autónomo
package.json                           Scripts npm
tests/catalog.test.mjs                 Pruebas funcionales del dominio
tests/local-storage.test.mjs          Pruebas de persistencia y migración
README.md                              Guía y decisiones de negocio
```

`domain` y `application` no utilizan el DOM ni dependen de `localStorage`; la persistencia se concentra en `infrastructure` y los eventos/formularios en `presentation`. Es una estructura basada en los principios de Clean Architecture preparada para separar backend y frontend más adelante.

## Ejecutar

### Sin instalar nada

Descarga el archivo independiente `SubliGoris_Suite_3D_v0_5_2.html` y ábrelo con **Google Chrome**. Esta es la opción recomendada para probar desde un celular. No necesita internet ni archivos externos.

### Proyecto modular en GitHub Pages

Descomprime el ZIP y publica su contenido desde la raíz de un repositorio en GitHub Pages. Sus recursos usan rutas relativas. Para desarrollo local se necesita un servidor HTTP, por ejemplo:

```bash
python -m http.server 8000
```

Para ejecutar pruebas y compilar la versión independiente:

```bash
npm test
npm run build
```

Requiere Node.js 20 o superior. El generador crea `../SubliGoris_Suite_3D_v0_5_2.html` a partir de `index.html`, CSS y módulos JavaScript.

## Persistencia y migración de datos

- Nuevo catálogo: `sg_suite_3d_05`; búsqueda automática de `sg_suite_3d_04`, `sg_suite_3d_03`, `sg_suite_3d_02` y `sg_suite_3d_01`.
- Configuración: `sg_suite_costs_05`; si todavía no existe, se lee `sg_suite_costs_01`.
- Los registros anteriores, bajas lógicas, motivos, temporadas, observaciones, categorías y costos se conservan durante la normalización. Los nuevos campos de insumos se inicializan con mercancía `Producto 3D` y entrega `No`. Los insumos personalizados se conservan en `config.customSupplies` en el mismo JSON.
- **Antes de importar o actualizar:** exporta un respaldo JSON de tu versión anterior. Archivos `file://` diferentes, dominios/navegadores distintos y perfiles de Chrome pueden no compartir los mismos datos. No hay sincronización con Google Sheets ni con GitHub.
- Importar un JSON de respaldo sustituye los productos, tipos, temporadas y mercancías actuales. Si el archivo también trae configuración, la sustituye. Haz un respaldo antes para no perder tus cambios.
- Los insumos no se agregan al catálogo de productos ni se convierten en pedidos; afectan únicamente la estimación del cotizador.

## Verificaciones

Ejecuta `npm test` para revisar migraciones, catálogo, bajas lógicas, insumos, costos y propuestas de precios. También se revisó la interfaz HTML independiente en Chromium usando una página de pruebas con almacenamiento local simulado, con navegación y escritura/lectura de la configuración y de mercancías.

La base de datos aún no se ha conectado. A la fecha de esta versión, todo el almacenamiento es local y los precios de venta son estimaciones ajustables.

## Cambios v0.5.2

- **Cotizador 3D:** «Extras» y «Entrega» son paneles independientes. Ambos grupos tienen casillas de selección y contador de unidades; sin seleccionar se muestran 0 unidades, y al desmarcar se restablece 0. Al marcar, comienza en 1. En Extras la cantidad es *por pieza*; en Entrega es *por lote*.
- **Cotización:** únicamente se suman insumos marcados. Si se selecciona un insumo que todavía no tiene precio por paquete y unidades configuradas, los resultados finales quedan «Pendientes» hasta que se configuren. Un insumo de entrega sin marcar no bloquea la cotización.
- **Ajustes:** filtro «Todas», «Insumos de entrega» o mercancía específica. Al cambiar «¿Es insumo para entrega?», el insumo se reorganiza en pantalla; presiona Guardar configuración para mantener la clasificación.
- **Alta de insumos:** escribe el nombre y toca «Agregar insumo». La aplicación valida duplicados, agrega el bloque, guarda la definición personalizada y ofrece los mismos campos de configuración que los insumos iniciales. El costo del paquete y unidades se pueden guardar después.
- **Arquitectura:** módulo `src/domain/supply-catalog.js` desacopla las definiciones de insumos de la interfaz; `configuration-service.js` normaliza y valida los insumos agregados; `quote-service.js` solo entrega líneas cotizables según la mercancía o entrega. La persistencia sigue en `sg_suite_costs_05` para compatibilidad.
- **Respaldo:** exporta JSON antes de cambiar de versión, particularmente si cambias de archivo o de navegador. Se conserva la estructura Clean Architecture y no se actualiza Google Sheets.

## Correcciones v0.5.1

- **Ajustes:** cada grupo de insumos y cada tarjeta ocupa el ancho completo del formulario; los campos internos se adaptan a escritorio y móvil.
- **Entrega primero:** «¿Es insumo para entrega?» aparece antes de Mercancía. Al marcar «Sí», Mercancía se inhabilita y la tarjeta pasa al grupo «Insumos para entrega · Todos los cotizadores». Al volver a «No», se habilita la mercancía para asignar el Extra opcional.
- **Datos coherentes:** los insumos de entrega guardan `merchandiseId: null`; no bloquean la baja de una mercancía. La normalización conserva la compatibilidad con respaldos antiguos en los que la entrega tenía mercancía asignada.
- **Cotizador:** las casillas de Extras siempre responden. Los Extras sin costo son seleccionables y se marca la cotización como pendiente hasta capturar costo/unidades en Ajustes. Las cantidades por pieza se activan al marcar la casilla y el costo se recalcula al instante.
- **Persistencia:** se mantienen las claves `sg_suite_3d_05` y `sg_suite_costs_05` para no descartar los datos existentes. Exporta un JSON de respaldo antes de cambiar de versión o de origen web.
[Uploading README.md…]()
