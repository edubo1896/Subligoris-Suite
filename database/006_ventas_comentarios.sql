-- SubliGoris Suite v0.8.8 · Guarda Comentarios en negocio."Venta" y protege ProductoID.
-- Se ejecuta DESPUÉS de database/004_ventas_core.sql.
-- Conserva tablas, registros, folios, fechas, índices, triggers y estatus existentes.
-- Las funciones actualizadas conservan SECURITY INVOKER (RLS del usuario autenticado).
BEGIN;

ALTER TABLE negocio."Venta" ADD COLUMN IF NOT EXISTS "Comentarios" text;

-- No modifica el tipo de una columna preexistente; valida el tipo admitido.
DO $$
DECLARE col_type text;
BEGIN
 SELECT data_type INTO col_type FROM information_schema.columns
 WHERE table_schema='negocio' AND table_name='Venta' AND column_name='Comentarios';
 IF col_type IS NULL OR col_type NOT IN ('text','character varying','character') THEN
  RAISE EXCEPTION 'negocio.Venta.Comentarios debe ser text o varchar. Tipo actual: %',col_type;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION negocio.registrar_venta(p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
 v_nombre text := btrim(p_data->>'Cliente');
 v_telefono text := btrim(COALESCE(p_data->>'NumeroCelular',''));
 v_cliente bigint; v_venta bigint; v_folio text;
 v_pago integer := (p_data->>'EstatusPagoID')::integer;
 v_total numeric := (p_data->>'Total')::numeric;
 v_item jsonb; v_producto bigint; v_cantidad integer; v_n integer := 0;
 v_comentarios text := NULLIF(btrim(COALESCE(p_data->>'Comentarios','')),'');
BEGIN
 IF length(v_nombre)<2 OR length(v_nombre)>150 THEN RAISE EXCEPTION 'Nombre de cliente inválido.'; END IF;
 IF v_telefono<>'' AND v_telefono !~ '^[0-9]{7,15}$' THEN
   RAISE EXCEPTION 'NumeroCelular debe contener de 7 a 15 dígitos sin signos ni espacios (la columna actual es bigint).';
 END IF;
 IF v_total IS NULL OR v_total<0 THEN RAISE EXCEPTION 'Total inválido.'; END IF;
 IF length(COALESCE(v_comentarios,''))>1500 THEN RAISE EXCEPTION 'Comentarios excede 1500 caracteres.'; END IF;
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
 INSERT INTO negocio."Venta"("Folio","ClienteID","EstatusPagoID","Total","FechaRegistro","Comentarios")
 VALUES(NULL,v_cliente,v_pago,v_total,CURRENT_TIMESTAMP AT TIME ZONE 'America/Mexico_City',v_comentarios)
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
 v_partid bigint; v_seen bigint[] := ARRAY[]::bigint[];
 v_comentarios text := NULLIF(btrim(COALESCE(p_data->>'Comentarios','')),'');
BEGIN
 SELECT "Folio" INTO v_folio FROM negocio."Venta" WHERE "ID"=v_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Venta no encontrada o sin acceso.'; END IF;
 IF v_folio<>p_data->>'FolioOriginal' THEN RAISE EXCEPTION 'Conflicto: el folio de la venta cambió.'; END IF;
 IF v_total IS NULL OR v_total<0 OR NOT EXISTS(SELECT 1 FROM sistema."EstatusPago" WHERE "ID"=v_pago) THEN
   RAISE EXCEPTION 'Total o EstatusPagoID inválido.';
 END IF;
 IF length(v_nombre)<2 OR length(v_nombre)>150 THEN RAISE EXCEPTION 'Cliente inválido.'; END IF;
 IF length(COALESCE(v_comentarios,''))>1500 THEN RAISE EXCEPTION 'Comentarios excede 1500 caracteres.'; END IF;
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
 UPDATE negocio."Venta" SET "ClienteID"=v_ncliente,"EstatusPagoID"=v_pago,"Total"=v_total,
 "Comentarios"=CASE WHEN p_data ? 'Comentarios' THEN v_comentarios ELSE "Comentarios" END
 WHERE "ID"=v_id;
 IF p_data ? 'Partidas' THEN
   IF jsonb_typeof(p_data->'Partidas')<>'array' OR jsonb_array_length(p_data->'Partidas')<1 THEN
     RAISE EXCEPTION 'La venta requiere al menos una partida.';
   END IF;
   -- Verifica productos originales antes de reconstruir partidas.
   FOR v_item IN SELECT value FROM jsonb_array_elements(p_data->'Partidas') LOOP
     v_partid := NULLIF(v_item->>'PartidaID','')::bigint;
     IF v_partid IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM negocio."PartidasVenta" WHERE "ID"=v_partid AND "VentaID"=v_id
         AND "ProductoID"=(v_item->>'ProductoID')::bigint
     ) THEN
       RAISE EXCEPTION 'No se puede cambiar el producto de una partida existente.';
     END IF;
   END LOOP;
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
     -- Para partidas existentes, protege la identidad del producto original.
     -- Quitar una partida y añadir otra sigue permitido.
     v_partid := NULLIF(v_item->>'PartidaID','')::bigint;
     IF v_partid IS NOT NULL THEN
       IF v_partid = ANY(v_seen) THEN RAISE EXCEPTION 'PartidaID repetido.'; END IF;
       v_seen := array_append(v_seen,v_partid);
     END IF;
     INSERT INTO negocio."PartidasVenta"("VentaID","ProductoID","Cantidad","EstatusVentaID")
     VALUES(v_id,v_pr,v_q,v_est);
   END LOOP;
 END IF;
 RETURN jsonb_build_object('ID',v_id,'Folio',v_folio);
END;$$;

-- Los RPC no deben estar disponibles para usuarios anónimos.
REVOKE ALL ON FUNCTION negocio.registrar_venta(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION negocio.actualizar_venta(jsonb) FROM PUBLIC, anon;
COMMIT;
