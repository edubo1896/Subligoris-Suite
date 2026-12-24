-- SubliGoris v0.8.1 · Acceso a tus tablas existentes para la aplicación web.
-- NO CREA NI ELIMINA PRODUCTOS, INSUMOS O CONFIGURACIONES.
-- ANTES DE EJECUTAR: cambia el correo del propietario en owner_email.
-- Exponer 'catalogo' y 'sistema' en Supabase → Settings → Data API → Exposed schemas.
-- En el cliente, seleccionar catalogo.Productos o public.Productos según donde realmente esté.
-- SOLO ese usuario autenticado podrá leer/escribir mediante la API.
-- Importante: se añaden políticas RESTRICTIVE además de una política permisiva
-- para que otras políticas permisivas anteriores no amplíen el acceso por error.

BEGIN;
DO $setup$
DECLARE
  owner_email text := 'CAMBIAR_POR_TU_CORREO_DE_SUPABASE@ejemplo.com';
  owner_id uuid;
  product_schema text;
  table_schema text;
  table_name text;
  seq_name text;
  owner_condition text;
BEGIN
  IF owner_email LIKE 'CAMBIAR_POR_%' THEN
    RAISE EXCEPTION 'Edita owner_email con el correo de tu usuario de Supabase Auth antes de ejecutar.';
  END IF;
  SELECT id INTO owner_id FROM auth.users WHERE lower(email)=lower(owner_email) LIMIT 1;
  IF owner_id IS NULL THEN
    RAISE EXCEPTION 'No existe el usuario % en Authentication → Users.', owner_email;
  END IF;
  IF (CASE WHEN to_regclass('catalogo."Productos"') IS NOT NULL THEN 1 ELSE 0 END
     +CASE WHEN to_regclass('public."Productos"') IS NOT NULL THEN 1 ELSE 0 END
     +CASE WHEN to_regclass('sistema."Productos"') IS NOT NULL THEN 1 ELSE 0 END)>1 THEN
    RAISE EXCEPTION 'Existen tablas Productos en más de un esquema. Ajusta el script para usar solo el esquema elegido.';
  END IF;
  product_schema := CASE WHEN to_regclass('catalogo."Productos"') IS NOT NULL THEN 'catalogo'
                         WHEN to_regclass('public."Productos"') IS NOT NULL THEN 'public'
                         WHEN to_regclass('sistema."Productos"') IS NOT NULL THEN 'sistema' ELSE NULL END;
  IF product_schema IS NULL THEN RAISE EXCEPTION 'No encontré Productos en catalogo, public ni sistema.'; END IF;
  IF to_regclass('catalogo."Insumos"') IS NULL OR
     to_regclass('sistema."Configuracion"') IS NULL OR
     to_regclass('sistema."TipoProducto"') IS NULL OR
     to_regclass('sistema."TipoMercancia"') IS NULL OR
     to_regclass('sistema."Temporada"') IS NULL THEN
    RAISE EXCEPTION 'Falta una tabla. Revisa que los esquemas y nombres coincidan exactamente con las capturas.';
  END IF;
  owner_condition := format('auth.uid() = %L::uuid',owner_id::text);
  EXECUTE 'REVOKE ALL ON SCHEMA catalogo FROM anon';
  EXECUTE 'REVOKE ALL ON SCHEMA sistema FROM anon';
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO authenticated', product_schema);
  EXECUTE 'GRANT USAGE ON SCHEMA catalogo, sistema TO authenticated';

  FOR table_schema,table_name IN
    SELECT product_schema,'Productos'
    UNION ALL SELECT 'catalogo','Insumos'
    UNION ALL SELECT 'sistema','Configuracion'
    UNION ALL SELECT 'sistema','TipoProducto'
    UNION ALL SELECT 'sistema','TipoMercancia'
    UNION ALL SELECT 'sistema','Temporada'
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',table_schema,table_name);
    EXECUTE format('REVOKE ALL ON %I.%I FROM PUBLIC',table_schema,table_name);
    EXECUTE format('REVOKE ALL ON %I.%I FROM anon',table_schema,table_name);
    EXECUTE format('REVOKE ALL ON %I.%I FROM authenticated',table_schema,table_name);
    IF table_name IN ('Productos','Insumos') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I.%I TO authenticated',table_schema,table_name);
    ELSIF table_name='Configuracion' THEN
      EXECUTE format('GRANT SELECT, UPDATE ON %I.%I TO authenticated',table_schema,table_name);
    ELSE
      EXECUTE format('GRANT SELECT ON %I.%I TO authenticated',table_schema,table_name);
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS sg_suite_owner_allowed ON %I.%I',table_schema,table_name);
    EXECUTE format('DROP POLICY IF EXISTS sg_suite_owner_guard ON %I.%I',table_schema,table_name);
    EXECUTE format('CREATE POLICY sg_suite_owner_allowed ON %I.%I AS PERMISSIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',
      table_schema,table_name,owner_condition,owner_condition);
    EXECUTE format('CREATE POLICY sg_suite_owner_guard ON %I.%I AS RESTRICTIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',
      table_schema,table_name,owner_condition,owner_condition);
  END LOOP;

  FOR table_schema,table_name IN
    SELECT product_schema,'Productos' UNION ALL SELECT 'catalogo','Insumos'
  LOOP
    seq_name := pg_get_serial_sequence(format('%I.%I',table_schema,table_name),'ID');
    IF seq_name IS NOT NULL THEN
      EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO authenticated',seq_name);
    END IF;
  END LOOP;
  RAISE NOTICE 'Acceso API de SubliGoris configurado para %, esquema Productos=%', owner_email, product_schema;
END;
$setup$;
COMMIT;

-- Revisión recomendada (solo lectura) de políticas preexistentes:
SELECT schemaname, tablename, policyname, permissive, roles, cmd
FROM pg_policies WHERE (schemaname='catalogo' AND tablename IN ('Productos','Insumos'))
  OR (schemaname='public' AND tablename='Productos')
  OR (schemaname='sistema' AND tablename='Productos')
  OR (schemaname='sistema' AND tablename IN ('Configuracion','TipoProducto','TipoMercancia','Temporada'))
ORDER BY schemaname,tablename,policyname;
