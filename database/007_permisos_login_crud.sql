-- SubliGoris Suite v0.8.8 · Acceso para la cuenta EXISTENTE en Supabase Auth.
-- Ejecutar con SQL Editor (rol propietario/postgres), DESPUÉS de 006_ventas_comentarios.sql.
-- Solo sustituye el correo del bloque owner_email; NO pongas contraseñas ni claves secretas.
-- El LOGIN de la Suite continúa usando Supabase Auth. Las políticas comparan auth.uid().
-- Este archivo no crea usuarios, no modifica contraseñas ni borra registros.
BEGIN;
DO $security$
DECLARE
  owner_email text := 'REEMPLAZA_CON_CORREO_DE_AUTH@ejemplo.com';
  owner_id uuid;
  t record;
  predicado text;
  seq text;
  permisos text;
BEGIN
 IF owner_email='REEMPLAZA_CON_CORREO_DE_AUTH@ejemplo.com' THEN
   RAISE EXCEPTION 'Sustituye owner_email por el correo del usuario existente en Authentication > Users.';
 END IF;
 SELECT id INTO owner_id FROM auth.users WHERE lower(email)=lower(btrim(owner_email));
 IF owner_id IS NULL THEN
   RAISE EXCEPTION 'No existe esa cuenta en Supabase Authentication: %',owner_email;
 END IF;
 predicado := format('(select auth.uid()) = %L::uuid',owner_id::text);
 -- Esquemas y tablas existentes en la v0.8.8; ajusta estos esquemas si los cambiaste en config.js.
 FOR t IN SELECT * FROM (VALUES
   ('catalogo','Productos','write'),
   ('catalogo','Insumos','write'),
   ('sistema','TipoProducto','write'),
   ('sistema','TipoMercancia','write'),
   ('sistema','Temporada','write'),
   ('sistema','Configuracion','write'),
   ('sistema','EstatusPago','read'),
   ('sistema','EstatusVenta','read'),
   ('negocio','Cliente','write'),
   ('negocio','Venta','write'),
   ('negocio','PartidasVenta','parts')
 ) AS d(esquema,tabla,modo)
 LOOP
   IF to_regclass(format('%I.%I',t.esquema,t.tabla)) IS NULL THEN
     RAISE EXCEPTION 'No existe %.%. Revisa los esquemas de config.js.',t.esquema,t.tabla;
   END IF;
   EXECUTE format('GRANT USAGE ON SCHEMA %I TO authenticated',t.esquema);
   EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM anon',t.esquema,t.tabla);
   EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',t.esquema,t.tabla);
   -- Limita acceso a esta cuenta aunque existan políticas permisivas antiguas.
   -- Limpia únicamente políticas SubliGoris anteriores que podrían estar ligadas a otra cuenta.
   EXECUTE format('DROP POLICY IF EXISTS sg_suite_owner_allowed ON %I.%I',t.esquema,t.tabla);
   EXECUTE format('DROP POLICY IF EXISTS sg_suite_owner_guard ON %I.%I',t.esquema,t.tabla);
   EXECUTE format('DROP POLICY IF EXISTS subli_sales_admin ON %I.%I',t.esquema,t.tabla);
   EXECUTE format('DROP POLICY IF EXISTS subli_status_read ON %I.%I',t.esquema,t.tabla);
   EXECUTE format('DROP POLICY IF EXISTS sg_v088_owner_permit ON %I.%I',t.esquema,t.tabla);
   EXECUTE format('DROP POLICY IF EXISTS sg_v088_owner_restrict ON %I.%I',t.esquema,t.tabla);
   EXECUTE format('CREATE POLICY sg_v088_owner_permit ON %I.%I AS PERMISSIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',t.esquema,t.tabla,predicado,predicado);
   EXECUTE format('CREATE POLICY sg_v088_owner_restrict ON %I.%I AS RESTRICTIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',t.esquema,t.tabla,predicado,predicado);
   IF t.modo='parts' THEN
     permisos := 'SELECT, INSERT, UPDATE, DELETE';
   ELSIF t.modo='read' THEN
     permisos := 'SELECT';
   ELSE
     permisos := 'SELECT, INSERT, UPDATE';
   END IF;
   EXECUTE format('GRANT %s ON TABLE %I.%I TO authenticated',permisos,t.esquema,t.tabla);
   seq := pg_get_serial_sequence(format('%I.%I',t.esquema,t.tabla),'ID');
   IF seq IS NOT NULL THEN EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO authenticated',seq); END IF;
 END LOOP;
 -- ImportacionPedidos es opcional, y solo se consulta para mostrar periodos históricos.
 IF to_regclass('negocio."ImportacionPedidos"') IS NOT NULL THEN
   EXECUTE 'REVOKE ALL ON TABLE negocio."ImportacionPedidos" FROM anon';
   EXECUTE 'GRANT SELECT ON TABLE negocio."ImportacionPedidos" TO authenticated';
   EXECUTE 'ALTER TABLE negocio."ImportacionPedidos" ENABLE ROW LEVEL SECURITY';
   EXECUTE 'DROP POLICY IF EXISTS subli_import_read ON negocio."ImportacionPedidos"';
   EXECUTE 'DROP POLICY IF EXISTS sg_v088_owner_permit ON negocio."ImportacionPedidos"';
   EXECUTE 'DROP POLICY IF EXISTS sg_v088_owner_restrict ON negocio."ImportacionPedidos"';
   EXECUTE format('CREATE POLICY sg_v088_owner_permit ON negocio."ImportacionPedidos" AS PERMISSIVE FOR SELECT TO authenticated USING (%s)',predicado);
   EXECUTE format('CREATE POLICY sg_v088_owner_restrict ON negocio."ImportacionPedidos" AS RESTRICTIVE FOR SELECT TO authenticated USING (%s)',predicado);
 END IF;
 -- Los RPC se invocan con el token de la cuenta autenticada.
 REVOKE ALL ON FUNCTION negocio.registrar_venta(jsonb) FROM PUBLIC, anon;
 REVOKE ALL ON FUNCTION negocio.actualizar_venta(jsonb) FROM PUBLIC, anon;
 REVOKE ALL ON FUNCTION negocio.actualizar_estatus_venta(bigint,integer,integer) FROM PUBLIC, anon;
 GRANT EXECUTE ON FUNCTION negocio.registrar_venta(jsonb) TO authenticated;
 GRANT EXECUTE ON FUNCTION negocio.actualizar_venta(jsonb) TO authenticated;
 GRANT EXECUTE ON FUNCTION negocio.actualizar_estatus_venta(bigint,integer,integer) TO authenticated;
 RAISE NOTICE 'SubliGoris: permisos configurados para auth.uid()=% (cuenta %).', owner_id, owner_email;
END;
$security$;
COMMIT;

-- Validación sin exponer datos privados: ejecuta ESTA consulta desde la Suite autenticada,
-- no desde SQL Editor donde auth.uid() suele ser NULL:
-- SELECT auth.uid();
-- Nota: las claves sb_publishable_ son públicas; nunca coloques service_role en config.js.
