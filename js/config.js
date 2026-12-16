/* ============================================================================
   stock — configuration
   Fill in the two values from Supabase → Project Settings → API.
   Use ONLY the anon (public) key. Never put the service_role key here.
   While both values are empty the app runs in demo mode with local data.
   ========================================================================== */

window.STOCK_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',

  /* Optional display defaults used before settings load */
  STORE_NAME: 'stock',
  CURRENCY: 'د.م.',

  /* Demo admin password (demo mode only, never used with Supabase) */
  DEMO_ADMIN_EMAIL: 'admin@stock.ma',
  DEMO_ADMIN_PASSWORD: 'admin123',
};
