-- SubliGoris v0.8.7. Ejecuta primero 004_ventas_core.sql.
-- REEMPLAZAR el UUID de auth.users por tu usuario ANTES de ejecutar.
-- Este SQL NO concede permisos a usuarios anónimos. No elimina políticas anteriores;
-- revísalas si ya existían para asegurar que no concedan acceso más amplio.
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id='858c6d82-c74d-4bb1-967a-4b5c8367affc'::uuid) THEN
   RAISE EXCEPTION 'Reemplaza el UUID de ejemplo por el ID de Authentication > Users antes de ejecutar.';
 END IF;
END $$;
GRANT USAGE ON SCHEMA negocio,sistema,catalogo TO authenticated;
GRANT SELECT,INSERT,UPDATE ON negocio."Cliente",negocio."Venta",negocio."PartidasVenta" TO authenticated;
GRANT DELETE ON negocio."PartidasVenta" TO authenticated;
GRANT SELECT ON sistema."EstatusPago",sistema."EstatusVenta" TO authenticated;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA negocio TO authenticated;
GRANT EXECUTE ON FUNCTION negocio.registrar_venta(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION negocio.actualizar_venta(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION negocio.actualizar_estatus_venta(bigint,integer,integer) TO authenticated;
REVOKE ALL ON FUNCTION negocio.registrar_venta(jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION negocio.actualizar_venta(jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION negocio.actualizar_estatus_venta(bigint,integer,integer) FROM PUBLIC,anon;
ALTER TABLE negocio."Cliente" ENABLE ROW LEVEL SECURITY;
ALTER TABLE negocio."Venta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE negocio."PartidasVenta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE sistema."EstatusPago" ENABLE ROW LEVEL SECURITY;
ALTER TABLE sistema."EstatusVenta" ENABLE ROW LEVEL SECURITY;
-- La cláusula 'to authenticated' no sirve por sí sola para aislar datos.
-- Adaptar ID UUID; operación repetible por DROP POLICY IF EXISTS.
DROP POLICY IF EXISTS subli_sales_admin ON negocio."Cliente";
CREATE POLICY subli_sales_admin ON negocio."Cliente" FOR ALL TO authenticated
 USING ((select auth.uid())='858c6d82-c74d-4bb1-967a-4b5c8367affc'::uuid)
 WITH CHECK ((select auth.uid())='858c6d82-c74d-4bb1-967a-4b5c8367affc'::uuid);
DROP POLICY IF EXISTS subli_sales_admin ON negocio."Venta";
CREATE POLICY subli_sales_admin ON negocio."Venta" FOR ALL TO authenticated
 USING ((select auth.uid())='858c6d82-c74d-4bb1-967a-4b5c8367affc'::uuid)
 WITH CHECK ((select auth.uid())='858c6d82-c74d-4bb1-967a-4b5c8367affc'::uuid);
DROP POLICY IF EXISTS subli_sales_admin ON negocio."PartidasVenta";
CREATE POLICY subli_sales_admin ON negocio."PartidasVenta" FOR ALL TO authenticated
 USING ((select auth.uid())='858c6d82-c74d-4bb1-967a-4b5c8367affc'::uuid)
 WITH CHECK ((select auth.uid())='858c6d82-c74d-4bb1-967a-4b5c8367affc'::uuid);
DROP POLICY IF EXISTS subli_status_read ON sistema."EstatusPago";
CREATE POLICY subli_status_read ON sistema."EstatusPago" FOR SELECT TO authenticated
 USING ((select auth.uid())='858c6d82-c74d-4bb1-967a-4b5c8367affc'::uuid);
DROP POLICY IF EXISTS subli_status_read ON sistema."EstatusVenta";
CREATE POLICY subli_status_read ON sistema."EstatusVenta" FOR SELECT TO authenticated
 USING ((select auth.uid())='858c6d82-c74d-4bb1-967a-4b5c8367affc'::uuid);
-- NOTA: se necesitan SELECT en catalogo.Productos y sus RLS existentes.
-- En Settings > Data API > Exposed schemas incluir negocio, catalogo, sistema.

-- OPCIONAL: ejecutar nuevamente después de instalar PEDIDOS_Etapa_PRIVADO.sql
-- si deseas consultar los periodos originales en la interfaz de Ventas.
DO $$ BEGIN
 IF to_regclass('negocio."ImportacionPedidos"') IS NOT NULL THEN
   EXECUTE 'GRANT SELECT ON negocio."ImportacionPedidos" TO authenticated';
   EXECUTE 'ALTER TABLE negocio."ImportacionPedidos" ENABLE ROW LEVEL SECURITY';
   EXECUTE 'DROP POLICY IF EXISTS subli_import_read ON negocio."ImportacionPedidos"';
   EXECUTE 'CREATE POLICY subli_import_read ON negocio."ImportacionPedidos" FOR SELECT TO authenticated USING ((select auth.uid()) = ''858c6d82-c74d-4bb1-967a-4b5c8367affc''::uuid)';
 END IF;
END $$;
