// Busca configuração pública de um site pelo slug (ex: souprivacy.com/seunome)
import { getSupabaseEnv, sbFetch } from './_supabase.js';
import { forwardToAwsIfSet } from './_awsProxy.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=30');
  if (await forwardToAwsIfSet(req, res)) return;

  const slug = String(req.query?.slug || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
  if (!slug) {
    return res.status(400).json({ error: 'Slug inválido.' });
  }

  const { configured } = getSupabaseEnv();
  if (!configured) {
    return res.status(503).json({ error: 'Banco de dados ainda não configurado.' });
  }

  try {
    const q = `/rest/v1/sites?slug=eq.${encodeURIComponent(slug)}&is_published=eq.true&select=id,user_id,slug,config,updated_at&limit=1`;
    const { ok, data } = await sbFetch(q, { useServiceRole: true });
    if (!ok || !Array.isArray(data) || data.length === 0) {
      return res.status(404).json({ error: 'Site não encontrado.' });
    }
    return res.status(200).json(data[0]);
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao carregar site.' });
  }
}
