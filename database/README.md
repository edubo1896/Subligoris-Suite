# Conectar SubliGoris a PostgreSQL con Supabase — etapa 1 (v0.8.0)

Esta etapa implementa un **respaldo completo por usuario** en una tabla PostgreSQL con JSONB. No es todavía una migración de todas las operaciones a tablas relacionales ni una sincronización automática. La Suite **sigue trabajando con `localStorage`** y cada transferencia se solicita explícitamente. Esto protege el historial actual mientras se integra la base de datos.

## Configuración paso a paso

1. Crea un proyecto en https://supabase.com/dashboard (elige una contraseña fuerte para el proyecto y guarda tus datos de acceso).
2. En el proyecto, abre **SQL Editor**. Copia y ejecuta el contenido de [`001_cloud_snapshots.sql`](001_cloud_snapshots.sql). Se crearán `public.suite_snapshots` y la función `public.write_suite_snapshot`.
3. En **Authentication → Users**, crea/invita un usuario con correo y contraseña. Si utilizas invitaciones o confirmación por email, completa ese proceso antes de iniciar sesión. Para un negocio privado, considera desactivar el registro público en Authentication → Providers.
4. En **Project Settings / API Keys**, copia **Project URL** (`https://xxxx.supabase.co`) y la **publishable key** (`sb_publishable_...`). Si tu proyecto solo muestra una clave `anon` legacy, también se admite. **Nunca uses `service_role`, `sb_secret_...`, ni la contraseña del proyecto.**
5. Abre la Suite desde **GitHub Pages (HTTPS)**, entra en **Ajustes → Base de datos**, captura la URL y clave pública, y pulsa **Guardar conexión**.
6. Inicia sesión con tu usuario de **Supabase Auth**. No es el usuario de GitHub ni necesariamente el del dashboard de Supabase.
7. En el navegador que tiene tus datos actuales, exporta primero un **Respaldo JSON local**. Después, en la sección de base de datos, usa **Consultar nube** y **Subir respaldo** para hacer la primera copia remota.
8. En otro navegador, abre la misma Suite, configura la conexión, inicia sesión con **la misma cuenta** y usa **Descargar y reemplazar local**. Se generará un archivo de seguridad de los datos locales antes de restaurar.
9. Cuando hagas cambios después de descargar, pulsa **Subir respaldo** para actualizar la nube. **No hay sincronización automática en esta etapa.**

## Seguridad de los datos

- La tabla activa **Row Level Security (RLS)**: cada usuario autenticado solo puede consultar, insertar o actualizar **su propia fila**. Ni los visitantes anónimos ni otras cuentas acceden a esos respaldos.
- La clave pública de Supabase puede aparecer en HTML; las restricciones importantes están en **RLS** y en Supabase Auth. **Las claves secretas nunca van en el frontend ni en GitHub.**
- La contraseña de acceso no se almacena. La sesión (access/refresh tokens) se guarda **solo en `sessionStorage`**; la URL y clave pública, en `localStorage`. **Evita extensiones de navegador no confiables y protege la cuenta del dispositivo.**
- Los datos respaldados contienen nombres, teléfonos, ventas y costos. No compartas el JSON privado ni el HTML con datos precargados.
- Un respaldo remoto es una **fotografía de todos los módulos**: catálogo, configuración, ventas y lealtad. **La descarga reemplaza los datos locales** del navegador actual. El sistema solicita confirmación y descarga primero un archivo JSON local de seguridad.
- La función SQL requiere **revisión coincidente** para actualizar. Si otro dispositivo subió un respaldo más reciente, PostgreSQL rechaza una escritura conflictiva en lugar de sobrescribirlo. **No existe combinación automática de cambios entre dispositivos.**
- Los datos de **dos cuentas de Supabase diferentes no se comparten** en esta etapa. No utilices la misma cuenta para distintos empleados cuando implementemos roles y organización.

## Etapas siguientes propuestas

**Etapa 2:** modelado relacional real de `products`, `customers`, `sales`, `sale_lines`, `payments`, `loyalty_movements`, `rewards` y tablas de configuración con claves foráneas, auditoría y migración validada desde los JSON actuales.

**Etapa 3:** sincronización automática por transacción, gestión de usuarios y roles, un espacio de trabajo compartido de SubliGoris, resolución de conflictos, respaldo y recuperación administrativa. La acumulación de sellos debería confirmarse junto con la venta en una sola transacción de servidor.

## Comprobación técnica

Ejecuta `npm test` para validar 64 pruebas, incluidas seguridad de credenciales, formato de datos, idempotencia de la migración inicial y control de revisiones. El cliente REST usa HTTPS, Supabase Auth y PostgREST sin dependencias externas.
