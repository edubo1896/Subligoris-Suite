# SubliGoris Suite v0.8.6 · Login único y catálogos en PostgreSQL

Aplicación estática modular (HTML, CSS, JavaScript) para GitHub Pages.

## Instalación

1. Descomprime el proyecto completo.
2. Conserva o edita `config.js` con la URL, la clave **pública** y los esquemas
   de tus tablas Supabase. Nunca guardes una clave privada en el proyecto.
3. En SQL Editor ejecuta `database/003_live_crud_access.sql` **después de**
   configurar el correo real del usuario autorizado y revisar los esquemas.
4. Publica todos los archivos. No publiques respaldos JSON ni HTML privado.
5. Abre SubliGoris: aparece la pantalla de LOGIN y, tras autenticar, el sistema
   consulta automáticamente las seis tablas de Supabase.

Consulta [GUIA_LOGIN_CRUD_SUPABASE_v0_8_6.md](GUIA_LOGIN_CRUD_SUPABASE_v0_8_6.md)
para permisos, operaciones, limitaciones y pruebas.

## Tablas operativas

- `catalogo.Productos`: CRUD; eliminación lógica mediante `EstaActivo`.
- `catalogo.Insumos`: CRUD; eliminación física.
- `sistema.TipoProducto`: CRUD; eliminación física sin referencias.
- `sistema.TipoMercancia`: CRUD; eliminación física sin referencias.
- `sistema.Temporada`: CRUD; eliminación física sin referencias.
- `sistema.Configuracion`: lectura/actualización de los ocho IDs existentes.

Todos los esquemas se pueden configurar individualmente en `config.js`.
Al iniciar sesión se leen los datos desde la nube. Las altas, ediciones y bajas
se escriben al confirmar cada formulario. El refresco manual es solo opcional
para obtener cambios externos; ya no existen los botones Importar/Publicar.

## Arquitectura

- `src/domain`: entidades, reglas y mapeo de datos.
- `src/application`: casos de uso; `live-catalog-service.js` es el adaptador de
  operación de catálogos en línea, independiente del DOM y REST.
- `src/infrastructure`: configuración de conexión, sesión Supabase REST,
  repositorio CRUD PostgreSQL y almacenamiento local de ventas/lealtad.
- `src/presentation`: pantalla LOGIN, navegación, formularios y estado visual.
- `database`: scripts SQL seguros para las tablas existentes.
- `tests`: pruebas unitarias y simulación de interfaz en Chromium.

## Datos aún locales

**Ventas y Pedidos**, **Programa de Lealtad** y los respaldos de ambos siguen
almacenándose en este navegador. El login no equivale a sincronizarlos:
necesitarán tablas relacionales e integración posterior.

El esquema `Productos` carece de campos de costos detallados del cotizador y
motivos de baja; únicamente guarda los campos existentes en Supabase.

## Ejecutar

```bash
npm test
npm run build
```

El build genera `../SubliGoris_Suite_v0_8_6_PUBLICA.html` con `config.js`
incrustado. Si cambias `config.js`, recompila el HTML único.
El proyecto modular de GitHub Pages lee `config.js` en tiempo de ejecución:
para actualizar la conexión basta con actualizar ese archivo.
[README.md](https://github.com/user-attachments/files/36947605/README.md)
