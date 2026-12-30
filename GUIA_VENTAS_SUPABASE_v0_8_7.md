# SubliGoris Suite v0.8.7 — Clientes, ventas y PEDIDOS

## Antes de instalar

**No se ejecutó ningún SQL sobre tu proyecto Supabase.** El paquete contiene código y migraciones para ejecutar manualmente. Conserva un respaldo de las tablas actuales antes de continuar.

Este desarrollo utiliza **exactamente** estos objetos existentes (mayúsculas entre comillas):

- `negocio."Cliente"`: `"ID"` bigint, `"Nombre"` varchar, `"NumeroCelular"` bigint nullable.
- `negocio."Venta"`: `"ID"` bigint, `"Folio"` varchar, `"ClienteID"` bigint, `"EstatusPagoID"` int4, `"Total"` numeric, `"FechaRegistro"` timestamp.
- `negocio."PartidasVenta"`: `"ID"` bigint, `"VentaID"` bigint, `"ProductoID"` bigint, `"Cantidad"` int4, `"EstatusVentaID"` int4.
- `catalogo."Productos"`, `sistema."EstatusPago"`, `sistema."EstatusVenta"`.

Los ID de `Cliente`, `Venta` y `PartidasVenta` deben contar con generación automática (IDENTITY o DEFAULT nextval). Si no es así, configura las secuencias en Supabase primero. Revisa que las FK sean compatibles con los nombres y esquemas anteriores.

## Instalación — orden sugerido

1. Guarda una copia de seguridad de tu base de datos. Antes de modificar datos, verifica que los registros actuales sean los esperados.
2. En SQL Editor ejecuta `database/004_ventas_core.sql`. Crea el trigger de folios y tres funciones RPC transaccionales.
3. Ejecuta el archivo privado `SubliGoris_Clientes_DESDE_PEDIDOS_PRIVADO.sql` para importar el catálogo de clientes (el origen no contiene teléfonos).
4. Ejecuta el archivo privado `SubliGoris_PEDIDOS_Etapa_PRIVADO.sql` para conservar íntegros los 192 renglones y sus periodos en `negocio."ImportacionPedidos"`.
5. Abre `database/005_ventas_access.sql`, reemplaza **todas** las apariciones del UUID de ejemplo `00000000-0000-0000-0000-000000000000` con el **ID del usuario en Authentication → Users**. Ejecuta el script tras revisar las políticas RLS existentes; las nuevas políticas no anulan otras políticas permisivas.
6. Ejecuta `SubliGoris_PEDIDOS_Migracion_Segura.sql`. Solo convierte a ventas los renglones con Total válido, cliente con coincidencia única y ProductoID con coincidencia única; el resto permanece en la tabla de revisión.
7. Revisa en SQL Editor los resultados de `SELECT ... FROM negocio."ImportacionPedidos" WHERE "MigradoVentaID" IS NULL`. Para resolver un producto faltante, agrégalo correctamente al catálogo y/o define `"ProductoIDAsignado"` en esa fila; vuelve a ejecutar la fase 6.
8. En **Project Settings → Data API → Exposed schemas** verifica `catalogo`, `sistema` y `negocio`. Las políticas RLS deben permitir las operaciones al usuario autenticado; no utilices `service_role` en `config.js`.
9. En `config.js` agrega `cliente`, `venta`, `partidasVenta`, `estatusPago`, `estatusVenta` con los valores `negocio` y `sistema`. Conserva URL y clave **publishable** configuradas previamente.
10. Publica los archivos modulares de GitHub. Ingresa con tu usuario de Supabase. Ventas y Pedidos consultará automáticamente clientes, folios, partidas y estatus.

**Importante: los tres scripts de datos privados NO están incluidos en el ZIP público para GitHub.** Descárgalos por separado y ejecútalos desde SQL Editor; nunca los publiques ni los compartas.

## Qué conserva la migración

La hoja `PEDIDOS` fue consultada el 29-dic-2026 y tiene **192 renglones de ventas**: 180 Pagado, 10 Pendiente, 1 «Falta 149» y 1 Regalo. Hay 69 nombres de cliente distintos tras normalizar espacios y mayúsculas. La migración conserva los textos originales, meses, cantidades, importes y costos de Excel en `negocio."ImportacionPedidos"`.

El Excel **no tiene la fecha exacta de cada venta ni un folio confiable**. Por ello los renglones históricos migrados se identifican con `H-PEDIDOS-{fila}` y `FechaRegistro` indica la fecha de carga, **no** la fecha original de compra. Los meses originales se consultan desde la tabla auxiliar. La aplicación muestra el periodo cuando esta tabla es legible por RLS.

El modelo actual exige `ProductoID`. Los productos que no existan en `catalogo."Productos"` no se inventan ni se asocian por similitud. Los importes `#N/A` de las filas 107 y 131 se conservan para revisión y no se convierten en 0.

Cada renglón se considera una venta histórica individual porque el Excel no proporciona una referencia que permita agrupar inequívocamente las partidas de un mismo pedido. No se acreditan sellos retroactivamente.

## Folio anual

`negocio.generar_folio_venta()` se ejecuta al insertar una venta con `Folio` vacío o NULL. Genera `V-1`, `V-2`, etc. por año de **FechaRegistro** en hora de Ciudad de México; usa un bloqueo de transacción para evitar colisiones entre ventas simultáneas.

Para una venta registrada el **1 de enero de 2027**, el folio empieza en `V-1` aun si existen folios `V-*` de 2026. No configures `UNIQUE("Folio")` global, porque impediría repetir el mismo folio en años distintos: la migración crea un índice único de `(año de FechaRegistro, Folio)`.

## Altas y modificaciones desde la interfaz

- **Registrar:** guarda Cliente, NumeroCelular, Venta, Folio anual, EstatusPagoID, Total y PartidasVenta en una función atómica (`registrar_venta`).
- **Consultar:** lista ventas desde Supabase, muestra folios, estatus, totales y partidas; permite filtrar por cliente, producto, periodo y estado.
- **Editar venta:** permite actualizar nombre/vínculo de cliente, celular, total, estado de pago y partidas. La actualización se ejecuta en una transacción (`actualizar_venta`).
- **Editar estatus:** modifica EstatusPagoID en Venta y EstatusVentaID en todas sus partidas (`actualizar_estatus_venta`).
- **Eliminar venta:** no se ofrece porque anteriormente solicitaste retirar la baja/eliminación del historial; las ventas históricas se preservan.

En **Catálogos maestros** solo aparecen acciones de edición para Tipos de producto, Temporada y Mercancía.

## Límites del DER actual (no deben omitirse)

`negocio."Venta"` NO tiene campos para fecha real de compra separada, abonos recibidos, descuentos o notas. `PartidasVenta` NO registra precio unitario original, descuento, extras, costos ni un historial de cambios. La suite conserva el `Total` y los estados de venta/pago; no atribuye precios o pagos históricos que no estén en PostgreSQL. El formulario advierte de esa limitación.

`Cliente.NumeroCelular` es `BIGINT`, por lo que descarta ceros iniciales y no acepta el signo `+`. Recomiendo cambiarlo a `varchar(25)` cuando avances con WhatsApp, pero **esta versión respeta tu tipo actual**.

El programa de lealtad sigue en almacenamiento local: aunque las ventas ya son remotas, los sellos y canjes **aún no están sincronizados entre dispositivos**. No se ejecutó una migración de lealtad. Asimismo, la seguridad efectiva depende de revisar todos los permisos y políticas RLS existentes; una política permisiva previa puede permitir más acceso que la nueva.

## Seguridad

Mantén el archivo `config.js` únicamente con URL y clave pública `sb_publishable_...`. Usa Supabase Auth y políticas RLS restrictivas; no incorpores contraseña, `service_role` ni `sb_secret_` en HTML, repositorio o aplicaciones móviles. Consulta la documentación oficial de Supabase para esquemas expuestos y RLS.
