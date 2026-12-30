/* SubliGoris Suite v0.8.3 · conexión mediante archivo para GitHub Pages.
 * Sólo admite claves PÚBLICAS (sb_publishable_ o anon). Nunca uses aquí
 * service_role, sb_secret_, contraseñas ni cadenas privadas PostgreSQL.
 * Los esquemas deben estar expuestos en Supabase Data API y protegidos con RLS.
 */
window.SUBLIGORIS_CONFIG = Object.freeze({
  supabase: Object.freeze({
    url: 'https://gruypwmbvnzachgbaflr.supabase.co', // Ejemplo: 'https://tu-proyecto.supabase.co'
    publishableKey: 'sb_publishable_TnEEN1Qr5samTdMgjTLj0A__xpIpbK_', // Clave pública, no secreta
     schemas: Object.freeze({
      productos: 'catalogo',
      insumos: 'catalogo',
      tipoProducto: 'sistema',
      tipoMercancia: 'sistema',
      temporada: 'sistema',
      configuracion: 'sistema',
      cliente: 'negocio',
      venta: 'negocio',
      partidasVenta: 'negocio',
      estatusPago: 'sistema',
      estatusVenta: 'sistema'
    })
  })
});
