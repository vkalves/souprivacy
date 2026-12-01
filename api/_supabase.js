// Helper leve para Supabase REST/Auth API sem dependências externas

export function getSupabaseEnv() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const anonKey = process.env.SUPABASE_ANON_KEY || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  return { url, anonKey, serviceKey, configured: Boolean(url && anonKey) };
}

export async function sbFetch(path, { method = 'GET', body, headers = {}, useServiceRole = false } = {}) {
  const { url, anonKey, serviceKey } = getSupabaseEnv();
  if (!url || (!anonKey && !serviceKey)) {
    throw new Error('Supabase não configurado nas variáveis de ambiente.');
  }
  const key = useServiceRole ? (serviceKey || anonKey) : anonKey;
  const res = await fetch(`${url}${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

export async function getUserFromToken(authHeader) {
  const token = String(authHeader || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const { url, anonKey } = getSupabaseEnv();
  if (!url || !anonKey) return null;
  const res = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` }
  });
  if (!res.ok) return null;
  return res.json().catch(() => null);
}
