# SubliGoris Suite v0.8.7 — GitHub Clean Architecture

Versión modular para GitHub Pages: Catálogo 3D, Cotizador 3D, Ventas y Pedidos, Lealtad y Ajustes.

## Cambios v0.8.7

- Se eliminan botones **Eliminar** en Tipo de producto, Temporada y Mercancía.
- Se integra negocio.Cliente, negocio.Venta y negocio.PartidasVenta en PostgreSQL.
- La base genera el folio anual V-1, V-2, ... mediante trigger bajo bloqueo transaccional.
- CRUD de ventas: alta, consulta, edición de cliente/teléfono/total/partidas, edición de estatus. Eliminar venta queda excluido según solicitud anterior.
- SQL auxiliar para migrar 192 renglones desde PEDIDOS, con staging de errores y folios históricos independientes. Los datos privados no se incluyen en este repositorio.
- Acceso a nuevas tablas mediante esquemas configurables en `config.js` y RLS.

**Empieza con [GUIA_VENTAS_SUPABASE_v0_8_7.md](GUIA_VENTAS_SUPABASE_v0_8_7.md)** antes de ejecutar SQL.

### Instalación

1. Completa la URL y clave **pública** de Supabase en `config.js`.
2. Ejecuta los scripts SQL de negocio y permisos conforme a la guía.
3. Publica el proyecto en GitHub Pages o prueba el HTML independiente.
4. Ejecuta `npm test` y `npm run build` para validar/build.

La aplicación no contiene registros de clientes ni precios internos precargados en el ZIP público. La conexión de **Ventas** requiere las funciones PostgreSQL y políticas RLS; sin ellas, el Catálogo podrá seguir disponible pero Ventas mostrará un error de acceso.

**No publiques los archivos privados de importación SQL de clientes o PEDIDOS.** Los datos de la lealtad aún son locales.
[Uploading README.md…]()
