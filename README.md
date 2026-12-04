# SubliGoris Suite 3D · v0.3

Aplicación web para gestionar el catálogo y cotizador 3D. Conserva la estética de la v0.2, incorpora validaciones de negocio y una organización inspirada en **Clean Architecture**. Funciona sin backend y usa `localStorage` por origen del navegador.

## Cambios v0.3

- El catálogo solo muestra el número de productos encontrados; se retiraron el promedio de precios, el total de ganancias unitarias y su advertencia, así como los filtros de precio mínimo y máximo.
- «Limpiar filtros» tiene un estilo gris azulado diferenciado del botón verde azulado «Agregar producto».
- Precio **obligatorio y mayor a cero** al crear o editar. Los productos importados que ya tenían precio nulo o cero **se conservan como historial**, pero no se pueden guardar de nuevo sin corregir el precio.
- Temporada **opcional y única** por producto, en lista desplegable, sin selección múltiple. «Temporada» reemplaza «Tipo de temporada».
- Nombre capitalizado automáticamente al guardar, respetando conectores (de, la, los, con, a, para, etc.) y siglas habituales (3D, iPhone, F1, PS5, LEGO).
- Una categoría/tipo de producto con **cualquier producto asociado** no se puede dar de baja, aunque ese producto esté inactivo. Es necesario reasignar los productos antes; la validación existe tanto en interfaz como en los casos de uso.
- La asignación masiva de temporada **sustituye** la anterior y no agrega más de una.
- Bajas lógicas conservan motivo, fecha e historial; siguen disponibles filtros de inactivos, reactivación, CSV y JSON.

## Arquitectura

```text
index.html                     # entrada web (GitHub Pages)
assets/styles.css              # estilo común de la suite
src/main.js                    # punto de entrada
src/data/seed-products.js      # 140 productos iniciales
src/data/defaults.js           # tipos y temporadas por defecto, claves
src/domain/text.js            # capitalización y normalización pura
src/domain/catalog.js         # entidades, migración y reglas de negocio
src/domain/quote.js           # algoritmo puro del cotizador
src/application/catalog-service.js # casos de uso y validaciones
src/infrastructure/local-storage.js # persistencia local y migración
src/presentation/app.js       # interfaz y eventos del navegador
tests/catalog.test.mjs        # pruebas automáticas
scripts/build-standalone.mjs  # genera un HTML sin archivos externos
```

Las dependencias van desde **presentación → aplicación → dominio**. La infraestructura se limita a lectura/escritura y no contiene decisiones de interfaz. El módulo `main.js` enlaza el arranque. Se conserva una copia HTML autosuficiente para usar en Chrome sin levantar un servidor.

## Abrir en GitHub Pages

1. Descomprimir el ZIP y subir **todo su contenido**, conservando carpetas, a un repositorio.
2. En GitHub, **Settings → Pages → Deploy from a branch → main → / (root)**.
3. Abrir la URL de GitHub Pages. Las importaciones ES Modules requieren servidor HTTP(S): el `index.html` modular no está pensado para abrirse directamente como archivo local.

**Para usar en Chrome sin servidor:** abre el archivo independiente `SubliGoris_Suite_3D_v0_3.html`, entregado aparte.

## Migración y respaldos

- Nueva clave del catálogo: `sg_suite_3d_03`; configuración cotizador: `sg_suite_costs_01`.
- Bajo el **mismo origen** del navegador, si todavía no hay datos v0.3, intenta recuperar automáticamente `sg_suite_3d_02` y luego `sg_suite_3d_01`.
- **Si cambias de URL, navegador o HTML local**, esta migración automática puede no acceder al almacenamiento anterior. Exporta primero **Ajustes → Exportar respaldo** en la versión previa, luego importa ese JSON desde v0.3.
- La importación reemplaza los registros existentes en este navegador; haz una copia de seguridad antes.
- Si un producto tenía **múltiples temporadas** en v0.2, solo la **primera** queda como temporada actual en v0.3 y la lista anterior se conserva en el campo `legacySeasonIds` para auditoría; no se pierden los demás valores del respaldo.
- No se realizan cambios en tu hoja de Google Sheets. No hay sincronización entre dispositivos ni base de datos remota.

## Desarrollo y pruebas

Con Node.js 20+:

```bash
npm test     # reglas de negocio y casos de uso
npm run build  # genera ../SubliGoris_Suite_3D_v0_3.html
```

Para revisar el proyecto modular localmente se necesita servir la carpeta desde HTTP, por ejemplo `python -m http.server 8000` y abrir `http://localhost:8000`.
