/* SubliGoris Suite v0.8.2 · Configuración de conexión (edita este archivo).
 * PUBLICABLE en GitHub Pages SOLO con la clave sb_publishable_ o anon.
 * Nunca escribas contraseñas, sb_secret_ ni service_role aquí.
 * La seguridad de datos depende de Supabase Auth + RLS.
 */
window.SUBLIGORIS_CONFIG = Object.freeze({
  supabase: Object.freeze({
    url: '', // Ejemplo: 'https://tu-proyecto.supabase.co'
    publishableKey: '', // Clave 'sb_publishable_...' o anon (NO secreta)
    productsSchema: 'catalogo' // 'catalogo', 'public' o 'sistema'
  })
});
