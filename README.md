# SubliGoris Suite 3D · v0.4

Suite de catálogo y cotizador 3D. Conserva la estética del Catálogo de Precios 3D y organiza el proyecto en capas basadas en **Clean Architecture**. No requiere base de datos y guarda los datos en `localStorage` por origen del navegador.

## Mejoras incorporadas en v0.4

- Cada producto permite **observaciones/dimensiones opcionales** (hasta 1,500 caracteres). Se guardan al crear o editar y se consultan mediante un **ícono ⓘ** al lado del nombre en el listado. Al pasar el cursor, enfocar con teclado o tocar en el celular, se muestra el texto en un tooltip. El CSV también incluye esta información.
- La sección **Configuración** incorpora íconos ⓘ explicativos para cada parámetro del cotizador, con unidades de medida, instrucciones y ejemplos.
- Se añadieron **13 bloques de insumos**: Imanes, Bolsa simple, Bolsa mediana, Bolsa grande, Argolla simple, Argolla de color, Switch, Vela, Caja chica, Caja mediana, Bolsa para playeras, Papel opalina y Papel fotográfico.
- Cada bloque tiene dos campos: **costo total del paquete** (MXN) y **unidades incluidas** (entero positivo), además de un costo unitario calculado como `costo total / unidades`.
- Los valores de insumos son opcionales. Para guardar, ambos campos de un insumo deben estar completos o ambos vacíos. El costo del paquete puede ser 0; la cantidad de unidades debe ser positiva si se capturó el paquete.
- Los insumos se conservan en la configuración guardada y en los respaldos JSON, pero **todavía no se incluyen automáticamente en las cotizaciones** (se integrarán cuando exista selección de insumos por pieza/lote).
- Se corrigió la comparación del filtro de temporada para que coincida exactamente con la seleccionada.
- Conserva las reglas previas: precio de venta > 0, temporada opcional única, capitalización de productos, bloqueo de bajas de tipos con productos asociados, bajas lógicas con historial y motivo.

## Estructura por capas

```text
index.html                          # Entrada web para GitHub Pages
assets/styles.css                   # Diseño compartido de SubliGoris
src/main.js                         # Bootstrap de presentación
src/data/defaults.js                # Catálogos por defecto, IDs estables de insumos y claves
src/data/seed-products.js           # Catálogo inicial de 140 registros
src/domain/text.js                  # Capitalización y normalización
src/domain/catalog.js               # Contratos/migración de productos y validaciones
src/domain/quote.js                 # Cálculo puro del cotizador
src/domain/supplies.js              # Costo unitario y validación de insumos
src/application/catalog-service.js  # Casos de uso del catálogo
src/application/configuration-service.js # Validación y armado de configuración
src/infrastructure/local-storage.js # Persistencia y migración local
src/presentation/app.js             # UI, DOM, formularios y eventos
src/presentation/tooltips.js        # Tooltips de teclado, ratón y toque
scripts/build-standalone.mjs        # Compilación a HTML portable
package.json                        # Comandos de desarrollo
tests/catalog.test.mjs              # Pruebas automatizadas del negocio
```

Las dependencias de reglas de negocio no conocen DOM, eventos ni `localStorage`; el acoplamiento al navegador está en presentación e infraestructura. El estado y la migración se organizan para cambiar el almacenamiento por una base de datos después.

## Para abrir la aplicación

- **Archivo HTML independiente:** utiliza el archivo `SubliGoris_Suite_3D_v0_4.html` entregado por separado; es el recomendado para abrir directamente en Chrome desde el móvil.
- **Proyecto modular en GitHub Pages:** descomprime este ZIP en la raíz de tu repositorio y activa GitHub Pages en **Settings → Pages → Deploy from a branch → main / root**.
- **Desarrollo local:** usa un servidor HTTP, por ejemplo `python -m http.server 8000`, y abre `http://localhost:8000`. El proyecto modular usa ES Modules y no debe abrirse directamente mediante `file://`.

## Respaldos y migración

- Clave v0.4 del catálogo: `sg_suite_3d_04`. Al no encontrarla, la aplicación busca automáticamente v0.3 (`sg_suite_3d_03`), v0.2 (`sg_suite_3d_02`) y v0.1 (`sg_suite_3d_01`), **si están dentro del mismo origen web**.
- Configuración: sigue usando `sg_suite_costs_01`, con un nuevo objeto `supplies` de identificadores estables; los costos anteriores se preservan.
- Si la nueva versión se abre desde un archivo local diferente, dominio distinto o navegador distinto, puede no acceder al almacenamiento de la versión previa. **Exporta un respaldo JSON desde la versión antigua e impórtalo en v0.4**.
- La importación JSON **reemplaza** el catálogo de ese navegador y, cuando el respaldo trae configuración, también la configuración. Genera un respaldo previo para evitar pérdida de datos.
- Las observaciones anteriores se mantienen si estaban como `notes`, `comments`, `comentarios` u `observaciones`; si no existían, quedan vacías.
- No se realizan cambios en Google Sheets ni hay sincronización entre dispositivos.

## Pruebas y compilación

Con Node.js 20 o superior:

```bash
npm test
npm run build
```

`npm test` cubre las reglas de catálogo y cotizador, las observaciones, validación de los 13 insumos, migraciones y costo unitario. `npm run build` genera `../SubliGoris_Suite_3D_v0_4.html` con los estilos y scripts integrados.
