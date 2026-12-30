-- SubliGoris Suite v0.8.6 · CRUD directo con sesión Auth.
-- Requiere las seis tablas existentes y una cuenta en Supabase Authentication.
-- No crea ni altera columnas. Elimina solo permisos / políticas antiguas sg_suite_owner_* del mismo script.
-- ATENCIÓN: reemplaza owner_email; revisa esquemas antes de ejecutar.
BEGIN;
DO $sql$
DECLARE
 owner_email text := 'CAMBIAR_POR_TU_CORREO_DE_SUPABASE@ejemplo.com';
 owner_id uuid;
 tab record;
 owner_check text;
 seq text;
BEGIN
 IF owner_email LIKE 'CAMBIAR_POR_%' THEN RAISE EXCEPTION 'Configura owner_email antes de ejecutar.'; END IF;
 SELECT id INTO owner_id FROM auth.users WHERE lower(email)=lower(owner_email) LIMIT 1;
 IF owner_id IS NULL THEN RAISE EXCEPTION 'No existe el usuario % en Supabase Auth.',owner_email; END IF;
 owner_check := format('auth.uid() = %L::uuid',owner_id::text);
 -- AJUSTA únicamente los nombres de esquema de estas filas si moviste alguna tabla.
 FOR tab IN SELECT * FROM (VALUES
  ('catalogo','Productos'),('catalogo','Insumos'),
  ('sistema','TipoProducto'),('sistema','TipoMercancia'),('sistema','Temporada'),
  ('sistema','Configuracion')
 ) AS t(schema_name,table_name)
 LOOP
   IF to_regclass(format('%I.%I',tab.schema_name,tab.table_name)) IS NULL THEN
     RAISE EXCEPTION 'No existe la tabla %.%. Revisa config.js y este script.',tab.schema_name,tab.table_name;
   END IF;
   EXECUTE format('GRANT USAGE ON SCHEMA %I TO authenticated',tab.schema_name);
   EXECUTE format('REVOKE ALL ON %I.%I FROM anon',tab.schema_name,tab.table_name);
   EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',tab.schema_name,tab.table_name);
   -- Un único dueño, incluso si hay otras políticas permisivas. Nunca retirar este guard.
   EXECUTE format('DROP POLICY IF EXISTS sg_suite_owner_allowed ON %I.%I',tab.schema_name,tab.table_name);
   EXECUTE format('DROP POLICY IF EXISTS sg_suite_owner_guard ON %I.%I',tab.schema_name,tab.table_name);
   EXECUTE format('CREATE POLICY sg_suite_owner_allowed ON %I.%I AS PERMISSIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',tab.schema_name,tab.table_name,owner_check,owner_check);
   EXECUTE format('CREATE POLICY sg_suite_owner_guard ON %I.%I AS RESTRICTIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',tab.schema_name,tab.table_name,owner_check,owner_check);
   IF tab.table_name='Productos' THEN
     EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I.%I TO authenticated',tab.schema_name,tab.table_name);
     -- Productos tienen EstaActivo, por lo que la UI no necesita DELETE físico.
   ELSIF tab.table_name='Configuracion' THEN
     EXECUTE format('GRANT SELECT, UPDATE ON %I.%I TO authenticated',tab.schema_name,tab.table_name);
   ELSE
     EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I.%I TO authenticated',tab.schema_name,tab.table_name);
   END IF;
   seq:=pg_get_serial_sequence(format('%I.%I',tab.schema_name,tab.table_name),'ID');
   IF seq IS NOT NULL THEN EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO authenticated',seq); END IF;
 END LOOP;
 RAISE NOTICE 'CRUD de SubliGoris habilitado para el usuario %; otras cuentas no tienen acceso por RLS.', owner_email;
END;
$sql$;
COMMIT;
