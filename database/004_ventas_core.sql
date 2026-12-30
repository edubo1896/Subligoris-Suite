-- SubliGoris v0.8.7: funciones transaccionales para las tablas existentes.
-- Respeta negocio."Cliente", negocio."Venta", negocio."PartidasVenta" y catálogos sistema.*.
-- Ejecutar DESPUÉS de confirmar que existen las tablas tal como se muestran en el DER.
-- No elimina ni renombra columnas/tablas preexistentes.
BEGIN;

-- Un folio como V-1 debe repetirse en 2027 aunque V-1 haya existido en 2026.
-- El índice de unicidad debe considerar año + folio; si existe una UNIQUE(Folio)
-- aislada, retirarla manualmente antes de permitir el reinicio anual.
DO $$
BEGIN
 IF to_regclass('negocio."Venta"') IS NULL OR to_regclass('negocio."Cliente"') IS NULL OR
    to_regclass('negocio."PartidasVenta"') IS NULL OR to_regclass('catalogo."Productos"') IS NULL OR
    to_regclass('sistema."EstatusPago"') IS NULL OR to_regclass('sistema."EstatusVenta"') IS NULL THEN
   RAISE EXCEPTION 'No se encontraron todas las tablas del diagrama. Se requieren negocio.Cliente, negocio.Venta, negocio.PartidasVenta, catalogo.Productos, sistema.EstatusPago y sistema.EstatusVenta.';
 END IF;
 IF EXISTS (
   SELECT 1 FROM pg_constraint c
   JOIN pg_class t ON t.oid=c.conrelid
   JOIN pg_namespace n ON n.oid=t.relnamespace
   WHERE n.nspname='negocio' AND t.relname='Venta' AND c.contype='u'
     AND (SELECT array_agg(a.attname::text ORDER BY k.ordinality)
          FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum,ordinality)
          JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=k.attnum) = ARRAY['Folio']::text[]
 ) THEN RAISE EXCEPTION 'Existe UNIQUE(Folio) global. Para reiniciar V-1 cada año, sustituye esa restricción por unicidad de (año de FechaRegistro,Folio) tras revisar tus datos.';
 END IF;
 -- También pueden existir índices UNIQUE(Folio) creados fuera de una constraint.
 IF EXISTS (
   SELECT 1 FROM pg_index i JOIN pg_class t ON i.indrelid=t.oid
     JOIN pg_namespace n ON t.relnamespace=n.oid
   WHERE n.nspname='negocio' AND t.relname='Venta' AND i.indisunique
     AND i.indnkeyatts=1 AND pg_get_indexdef(i.indexrelid) ~ '\\(\"Folio\"\\)'
 ) THEN
   RAISE NOTICE 'Revisa los índices UNIQUE sobre Folio en negocio.Venta: el reinicio anual requiere unicidad por año.';
 END IF;
END $$;

-- Solo aplica a filas de mismo año. FechaRegistro es TIMESTAMP (sin zona)
-- según el DER actual.
CREATE UNIQUE INDEX IF NOT EXISTS venta_folio_anio_uq
  ON negocio."Venta" ((EXTRACT(YEAR FROM "FechaRegistro")), "Folio")
  WHERE "Folio" IS NOT NULL;

CREATE OR REPLACE FUNCTION negocio.generar_folio_venta()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE n integer; anio integer;
BEGIN
  IF NEW."FechaRegistro" IS NULL THEN
    NEW."FechaRegistro" := CURRENT_TIMESTAMP AT TIME ZONE 'America/Mexico_City';
  END IF;
  IF NEW."Folio" IS NOT NULL AND btrim(NEW."Folio")<>'' THEN
    RETURN NEW; -- Importaciones H-PEDIDOS-* y folios explícitos ya existentes.
  END IF;
  -- La función genera consecutivos según la fecha de registro de la operación.
  anio := EXTRACT(YEAR FROM NEW."FechaRegistro")::integer;
  PERFORM pg_catalog.pg_advisory_xact_lock(493287, anio);
  SELECT COALESCE(MAX(substring(v."Folio" FROM 3)::integer),0)+1 INTO n
  FROM negocio."Venta" v
  WHERE EXTRACT(YEAR FROM v."FechaRegistro")=anio
    AND v."Folio" ~ '^V-[1-9][0-9]*$';
  NEW."Folio" := 'V-' || n;
  RETURN NEW;
END;$$;
DROP TRIGGER IF EXISTS venta_auto_folio ON negocio."Venta";
CREATE TRIGGER venta_auto_folio BEFORE INSERT ON negocio."Venta"
 FOR EACH ROW EXECUTE FUNCTION negocio.generar_folio_venta();

-- Validación de IDs del diagrama; retorna JSON con id y folio reales.
-- Eliminar y reinsertar las partidas al EDITAR es atómico dentro de una sola transacción.
CREATE OR REPLACE FUNCTION negocio.registrar_venta(p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
 v_nombre text := btrim(p_data->>'Cliente');
 v_telefono text := btrim(COALESCE(p_data->>'NumeroCelular',''));
 v_cliente bigint; v_venta bigint; v_folio text;
 v_pago integer := (p_data->>'EstatusPagoID')::integer;
 v_total numeric := (p_data->>'Total')::numeric;
 v_item jsonb; v_producto bigint; v_cantidad integer; v_n integer := 0;
BEGIN
 IF length(v_nombre)<2 OR length(v_nombre)>150 THEN RAISE EXCEPTION 'Nombre de cliente inválido.'; END IF;
 IF v_telefono<>'' AND v_telefono !~ '^[0-9]{7,15}$' THEN
   RAISE EXCEPTION 'NumeroCelular debe contener de 7 a 15 dígitos sin signos ni espacios (la columna actual es bigint).';
 END IF;
 IF v_total IS NULL OR v_total<0 THEN RAISE EXCEPTION 'Total inválido.'; END IF;
 IF NOT EXISTS (SELECT 1 FROM sistema."EstatusPago" WHERE "ID"=v_pago) THEN RAISE EXCEPTION 'EstatusPagoID inexistente.'; END IF;
 IF jsonb_typeof(p_data->'Partidas')<>'array' OR jsonb_array_length(p_data->'Partidas')=0 THEN RAISE EXCEPTION 'La venta necesita partidas.'; END IF;
 -- Unifica por nombre normalizado; si ya hay clientes duplicados solicita depuración.
 SELECT min("ID") INTO v_cliente FROM negocio."Cliente"
 WHERE lower(regexp_replace(btrim("Nombre"),'[[:space:]]+',' ','g'))=lower(regexp_replace(v_nombre,'[[:space:]]+',' ','g'));
 IF (SELECT count(*) FROM negocio."Cliente" WHERE lower(regexp_replace(btrim("Nombre"),'[[:space:]]+',' ','g'))=lower(regexp_replace(v_nombre,'[[:space:]]+',' ','g')))>1 THEN
   RAISE EXCEPTION 'Hay clientes duplicados con ese nombre. Revisa negocio.Cliente antes de continuar.';
 END IF;
 IF v_cliente IS NULL THEN
   INSERT INTO negocio."Cliente"("Nombre","NumeroCelular")
   VALUES(v_nombre, NULLIF(v_telefono,'')::bigint) RETURNING "ID" INTO v_cliente;
 ELSIF v_telefono<>'' THEN
   UPDATE negocio."Cliente" SET "NumeroCelular"=v_telefono::bigint WHERE "ID"=v_cliente;
 END IF;
 INSERT INTO negocio."Venta"("Folio","ClienteID","EstatusPagoID","Total","FechaRegistro")
 VALUES(NULL,v_cliente,v_pago,v_total,CURRENT_TIMESTAMP AT TIME ZONE 'America/Mexico_City')
 RETURNING "ID","Folio" INTO v_venta,v_folio;
 FOR v_item IN SELECT value FROM jsonb_array_elements(p_data->'Partidas') LOOP
   v_producto := (v_item->>'ProductoID')::bigint;
   v_cantidad := (v_item->>'Cantidad')::integer;
   IF v_cantidad IS NULL OR v_cantidad<1 OR v_cantidad>100000 THEN RAISE EXCEPTION 'Cantidad inválida.'; END IF;
   IF NOT EXISTS(SELECT 1 FROM catalogo."Productos" WHERE "ID"=v_producto AND "EstaActivo"=true) THEN
     RAISE EXCEPTION 'ProductoID % no existe o está inactivo.',v_producto;
   END IF;
   INSERT INTO negocio."PartidasVenta"("VentaID","ProductoID","Cantidad","EstatusVentaID")
   VALUES(v_venta,v_producto,v_cantidad,1); -- 1 Registrado
   v_n:=v_n+1;
 END LOOP;
 RETURN jsonb_build_object('ID',v_venta,'Folio',v_folio,'Partidas',v_n);
END;$$;

CREATE OR REPLACE FUNCTION negocio.actualizar_venta(p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
 v_id bigint := (p_data->>'ID')::bigint; v_folio text; v_ncliente bigint; v_matches int;
 v_cliente bigint := (p_data->>'ClienteID')::bigint;
 v_nombre text := btrim(COALESCE(p_data->>'Cliente',''));
 v_tel text := btrim(COALESCE(p_data->>'NumeroCelular',''));
 v_pago integer := (p_data->>'EstatusPagoID')::integer;
 v_total numeric := (p_data->>'Total')::numeric;
 v_item jsonb; v_pr bigint; v_q integer; v_est integer;
BEGIN
 SELECT "Folio" INTO v_folio FROM negocio."Venta" WHERE "ID"=v_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Venta no encontrada o sin acceso.'; END IF;
 IF v_folio<>p_data->>'FolioOriginal' THEN RAISE EXCEPTION 'Conflicto: el folio de la venta cambió.'; END IF;
 IF v_total IS NULL OR v_total<0 OR NOT EXISTS(SELECT 1 FROM sistema."EstatusPago" WHERE "ID"=v_pago) THEN
   RAISE EXCEPTION 'Total o EstatusPagoID inválido.';
 END IF;
 IF length(v_nombre)<2 OR length(v_nombre)>150 THEN RAISE EXCEPTION 'Cliente inválido.'; END IF;
 IF v_tel<>'' AND v_tel !~ '^[0-9]{7,15}$' THEN RAISE EXCEPTION 'Número de celular inválido para bigint.'; END IF;
 IF v_cliente IS NULL OR NOT EXISTS(SELECT 1 FROM negocio."Cliente" WHERE "ID"=v_cliente) THEN
   RAISE EXCEPTION 'ClienteID no existe.';
 END IF;
 -- No renombrar al cliente anterior: podría afectar OTRAS ventas.
 -- Si se elige otro nombre, vincular a otro cliente o crear uno nuevo.
 SELECT count(*),min("ID") INTO v_matches,v_ncliente FROM negocio."Cliente"
 WHERE lower(regexp_replace(btrim("Nombre"),'[[:space:]]+',' ','g')) =
       lower(regexp_replace(btrim(v_nombre),'[[:space:]]+',' ','g'));
 IF v_matches>1 THEN RAISE EXCEPTION 'Hay nombres de cliente duplicados. Depúralos antes de editar.'; END IF;
 IF v_ncliente IS NULL THEN
   INSERT INTO negocio."Cliente"("Nombre","NumeroCelular") VALUES(v_nombre,NULLIF(v_tel,'')::bigint)
   RETURNING "ID" INTO v_ncliente;
 ELSIF v_tel<>'' THEN
   UPDATE negocio."Cliente" SET "NumeroCelular"=v_tel::bigint WHERE "ID"=v_ncliente;
 END IF;
 UPDATE negocio."Venta" SET "ClienteID"=v_ncliente,"EstatusPagoID"=v_pago,"Total"=v_total WHERE "ID"=v_id;
 IF p_data ? 'Partidas' THEN
   IF jsonb_typeof(p_data->'Partidas')<>'array' OR jsonb_array_length(p_data->'Partidas')<1 THEN
     RAISE EXCEPTION 'La venta requiere al menos una partida.';
   END IF;
   DELETE FROM negocio."PartidasVenta" WHERE "VentaID"=v_id;
   FOR v_item IN SELECT value FROM jsonb_array_elements(p_data->'Partidas') LOOP
     v_pr := (v_item->>'ProductoID')::bigint;
     v_q := (v_item->>'Cantidad')::integer;
     v_est := COALESCE((v_item->>'EstatusVentaID')::integer,1);
     IF v_q IS NULL OR v_q<1 OR v_q>100000 OR
       NOT EXISTS(SELECT 1 FROM catalogo."Productos" WHERE "ID"=v_pr) OR
       NOT EXISTS(SELECT 1 FROM sistema."EstatusVenta" WHERE "ID"=v_est) THEN
       RAISE EXCEPTION 'Partida inválida (producto, cantidad o estatus).';
     END IF;
     INSERT INTO negocio."PartidasVenta"("VentaID","ProductoID","Cantidad","EstatusVentaID")
     VALUES(v_id,v_pr,v_q,v_est);
   END LOOP;
 END IF;
 RETURN jsonb_build_object('ID',v_id,'Folio',v_folio);
END;$$;

CREATE OR REPLACE FUNCTION negocio.actualizar_estatus_venta(p_venta_id bigint,p_estatus_pago integer,p_estatus_venta integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_folio text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM sistema."EstatusPago" WHERE "ID"=p_estatus_pago) OR
    NOT EXISTS(SELECT 1 FROM sistema."EstatusVenta" WHERE "ID"=p_estatus_venta) THEN
   RAISE EXCEPTION 'Estatus no válido en los catálogos maestros.';
 END IF;
 UPDATE negocio."Venta" SET "EstatusPagoID"=p_estatus_pago WHERE "ID"=p_venta_id
 RETURNING "Folio" INTO v_folio;
 IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró la venta.'; END IF;
 UPDATE negocio."PartidasVenta" SET "EstatusVentaID"=p_estatus_venta WHERE "VentaID"=p_venta_id;
 RETURN jsonb_build_object('ID',p_venta_id,'Folio',v_folio);
END;$$;
-- Seguridad durante instalación: ninguna función RPC es pública por defecto.
REVOKE ALL ON FUNCTION negocio.registrar_venta(jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION negocio.actualizar_venta(jsonb) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION negocio.actualizar_estatus_venta(bigint,integer,integer) FROM PUBLIC,anon;
COMMIT;
