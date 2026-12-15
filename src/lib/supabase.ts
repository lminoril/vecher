import { createClient } from '@supabase/supabase-js';

// Publishable key можно держать в клиенте: доступ ограничен RLS-политиками.
// Значения можно переопределить переменными окружения при сборке.
export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL ?? 'https://iigasvvolrzsrfnsygat.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  'sb_publishable_9loYTSMaZ1jVbIj6RxpnMg_p0OMQDQK';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
