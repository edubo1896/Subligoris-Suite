> **Nota de compatibilidad:** esta guía describe la v0.8.1. Desde v0.8.3, cada tabla puede configurarse con un esquema individual en `config.js`; consulta `CONFIGURACION_SUPABASE_v0_8_3.md` y adapta RLS si los esquemas difieren.

> **Nota histórica:** Desde la v0.8.2, la URL, la clave pública y el esquema de Productos se configuran únicamente en `config.js`, no en Ajustes. Consulta `CONFIGURACION_SUPABASE_v0_8_2.md` en la raíz del proyecto.

# SubliGoris v0.8.1 · Tablas existentes de Supabase

## Importante

Esta versión **NO crea tablas nuevas** ni modifica la estructura del modelo del usuario.
Usa las tablas que aparecen en las capturas:

| Tabla | Columnas utilizadas | Operación de la suite |
|---|---|---|
| `catalogo.Productos`, `public.Productos` o `sistema.Productos` | ID, Descripcion, TipoProductoID, Precio, TemporadaID, Observaciones, EstaActivo | Lectura, alta y actualización |
| `catalogo.Insumos` | ID, Descripcion, TipoMercanciaID, EsEntrega, CostoPaquete, UnidadesPaquete | Lectura, alta y actualización |
| `sistema.Configuracion` | ID, Descripcion, Valor | Lectura y actualización de Valor |
| `sistema.TipoProducto` | ID, Descripcion | Lectura |
| `sistema.Temporada` | ID, Descripcion | Lectura |
| `sistema.TipoMercancia` | ID, Descripcion | Lectura |

El esquema de `Productos` puede elegirse en Ajustes entre `catalogo`, `public` o `sistema`.
Si `Insumos` NO está en `catalogo` o las tablas tienen nombres distintos, consulta el diagnóstico SQL antes de activar el acceso.

## Pasos en Supabase

1. En **Authentication → Users** crea o identifica el correo con el que entrarás en la Suite.
2. Abre `database/002_operational_access.sql`, sustituye `CAMBIAR_POR_TU_CORREO_DE_SUPABASE@ejemplo.com` con ese correo y ejecútalo en **SQL Editor**. El script no cambia filas de negocio; habilita RLS, concede privilegios mínimos y restringe acceso al usuario indicado.
3. En **Settings → Data API → Exposed schemas** agrega `catalogo` y `sistema` (mantén `public` si ya lo utilizas). Sin estos esquemas, el navegador recibe errores `PGRST106` o de esquema.
4. Si tus `ID` no se autogeneran (Identity/default), las nuevas altas pueden fallar. Configúralos como columnas identidad mediante una migración controlada, o limita el uso a lecturas/ediciones.
5. Abre la Suite y entra a **Ajustes → Base de datos**. Captura la URL `https://....supabase.co` y la clave **publishable** (o la antigua anon), inicia sesión con Supabase Auth.
6. En la nueva sección **Tablas operativas**, elige dónde está `Productos`, pulsa **Probar acceso a tablas** y después **Importar tablas**. Se descarga un JSON de seguridad antes de incorporar datos remotos.
7. Modifica productos o costos en la Suite. Pulsa **Revisar cambios** y, tras confirmar, **Publicar cambios**. Se comprueba antes que los datos remotos no hayan cambiado desde tu última importación. Después de publicar, vuelve a importar para actualizar IDs.

**No uses la clave `sb_secret_` ni la `service_role` en HTML o GitHub.** La clave pública no sustituye a RLS.

## Reglas y limitaciones de esta etapa

- Se importan los registros remotos y se conservan los productos exclusivos del navegador. No se borran filas remotas.
- Se publican cambios en productos vinculados a IDs remotos, productos creados **después** de la importación, insumos vinculados/nuevos y los ocho valores de Configuración conocidos.
- `TipoProducto`, `TipoMercancia` y `Temporada` se consultan como catálogos de referencia. Altas/ediciones de esos catálogos hechas desde la Suite siguen siendo **locales**; para persistirlas remotamente, edítalas en Supabase (luego vuelve a importar).
- Las seis tablas NO contienen todavía clientes, ventas, pagos ni movimientos de sellos. Esos módulos siguen en el navegador. El respaldo JSONB de v0.8.0 sigue disponible de forma independiente.
- La publicación manual no es una transacción global; puede haber cambios parciales si falla una petición. En ese caso vuelve a importar y reconcilia antes de continuar.
- Los precios y los nombres de los productos importados se consideran valores de la base de datos. Los detalles internos del cotizador que no tienen columnas equivalentes (ganancia, gramos, purga, etc.) se conservan solo localmente.
- La seguridad es para **un usuario autorizado**. Para varios empleados se necesitarán roles o membresías sin ampliar indiscriminadamente las políticas.

## Diagnóstico SQL (solo lectura)

```sql
SELECT table_schema,table_name,column_name,data_type,column_default,is_nullable
FROM information_schema.columns
WHERE (table_schema='catalogo' AND table_name IN ('Productos','Insumos'))
   OR (table_schema='public' AND table_name='Productos')
   OR (table_schema='sistema' AND table_name='Productos')
   OR (table_schema='sistema' AND table_name IN ('Configuracion','TipoProducto','TipoMercancia','Temporada'))
ORDER BY table_schema,table_name,ordinal_position;
```
[Uploading README_OPERACIONAL_081.md…]()
