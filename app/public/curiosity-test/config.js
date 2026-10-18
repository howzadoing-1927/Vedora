// Public client config for the Curiosity Test. The anon key is a public, RLS-restricted key
// (Supabase → Project Settings → API → "anon public"). Responses are insert-only for anon.
window.CURIOSITY_TEST_CONFIG = {
  supabaseUrl: "https://sseonhytdjpnknvzcrov.supabase.co",
  supabaseAnonKey: "",
  table: "curiosity_test_responses",
};
