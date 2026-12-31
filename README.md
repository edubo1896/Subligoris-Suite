# SubliGoris Suite v0.8.9 — GitHub Clean Architecture

Suite web modular: Catálogo 3D, Cotizador 3D, Ventas y Pedidos, Lealtad (en mantenimiento) y Ajustes.

## Cambios v0.8.9

- **Identidad SubliGoris:** paleta pastel oficial con ocho colores, encabezado, login, navegación, formularios, cotizador, ventas y estados visuales unificados.
- **Logo original:** incorporado en el login, encabezado y favicon a partir de `assets/subli-logo.webp` (sin alterar su arte).
- **Mantenibilidad:** los estilos del rediseño se encuentran en `assets/theme-subligoris.css`; no se modificaron los módulos de dominio, servicios ni la integración con PostgreSQL.
- **HTML independiente:** incluye CSS del tema y logo embebidos para funcionar sin carpeta `assets`.
- **Supabase:** conserva tu `config.js` real al actualizar. Nunca subas claves secretas o datos privados a GitHub.

## Cambios funcionales conservados de v0.8.8

- **Comentarios**: captura y edición de `negocio."Venta"."Comentarios"` y visualización en Detalle de venta.
- **Partidas de ventas**: el producto de una partida existente es ineditable; es posible agregar o quitar partidas, cambiar cantidades y estatus.
- **LOGIN**: conserva Supabase Auth. Nuevo script para otorgar permisos CRUD/RLS a la **cuenta ya registrada** (no hay contraseña en el SQL).
- **Lealtad**: pantalla informativa temporal «Estamos trabajando en ello». La información local previa permanece, pero no es un módulo relacional.
- Mantiene folios y fechas históricas, catálogos maestros sin botones Eliminar y autenticación obligatoria de la v0.8.7.

**Lee primero [GUIA_VENTAS_COMENTARIOS_PERMISOS_v0_8_8.md](GUIA_VENTAS_COMENTARIOS_PERMISOS_v0_8_8.md)**.

### Instalación

1. Respalda tus datos.
2. Ejecuta `database/006_ventas_comentarios.sql` en Supabase SQL Editor.
3. Sustituye `owner_email` en `database/007_permisos_login_crud.sql`, ejecútalo y revisa las políticas.
4. Conserva tu `config.js` real al publicar en GitHub Pages. El ZIP público usa valores vacíos.
5. Ejecuta `npm test` para pruebas de dominio/aplicación y `npm run build` para crear el HTML independiente.

No publiques los scripts privados de importación de clientes, ventas ni respaldos. Este ZIP no incluye esos datos.
[Uploading README.md…]()
