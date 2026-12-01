// Retorna configuração pública do Supabase para o painel /admin
import { getSupabaseEnv } from './_supabase.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const { url, anonKey, configured } = getSupabaseEnv();
  return res.status(200).json({
    configured,
    supabaseUrl: url,
    supabaseAnonKey: anonKey
  });
}
