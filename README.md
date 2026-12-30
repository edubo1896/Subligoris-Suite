# SubliGoris Suite v0.8.8 — GitHub Clean Architecture

Suite web modular: Catálogo 3D, Cotizador 3D, Ventas y Pedidos, Lealtad (en mantenimiento) y Ajustes.

## Cambios v0.8.8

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
[README.md](https://github.com/user-attachments/files/37025972/README.md)
