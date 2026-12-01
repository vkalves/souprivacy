// Endpoints exclusivos para Administradores (aprovar usuários e ver métricas globais)
import { getSupabaseEnv, getUserFromToken, sbFetch } from './_supabase.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const { configured, serviceKey } = getSupabaseEnv();
  if (!configured || !serviceKey) {
    return res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY não configurada.' });
  }

  const user = await getUserFromToken(req.headers.authorization);
  if (!user) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }

  // Verifica se o usuário é admin (ou SUPER_ADMIN_EMAIL)
  const superEmail = String(process.env.SUPER_ADMIN_EMAIL || '').toLowerCase();
  const { ok: pOk, data: pData } = await sbFetch(
    `/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=id,email,role,status&limit=1`,
    { useServiceRole: true }
  );
  const profile = pOk && Array.isArray(pData) ? pData[0] : null;
  const isSuperByEmail = superEmail && String(user.email || '').toLowerCase() === superEmail;

  if (!profile || (profile.role !== 'admin' && !isSuperByEmail)) {
    return res.status(403).json({ error: 'Acesso restrito a administradores.' });
  }

  if (req.method === 'GET') {
    try {
      const [usersRes, sitesRes, eventsRes] = await Promise.all([
        sbFetch('/rest/v1/profiles?select=*&order=created_at.desc', { useServiceRole: true }),
        sbFetch('/rest/v1/sites?select=id,user_id,slug,is_published,created_at', { useServiceRole: true }),
        sbFetch('/rest/v1/analytics_events?select=user_id,event_type,amount&limit=10000', { useServiceRole: true })
      ]);

      const users = Array.isArray(usersRes.data) ? usersRes.data : [];
      const sites = Array.isArray(sitesRes.data) ? sitesRes.data : [];
      const events = Array.isArray(eventsRes.data) ? eventsRes.data : [];

      const metricsByUser = {};
      users.forEach((u) => {
        metricsByUser[u.id] = { sites: 0, pageviews: 0, clicks: 0, pix_generated: 0, pix_paid: 0, revenue: 0 };
      });
      sites.forEach((s) => {
        if (metricsByUser[s.user_id]) metricsByUser[s.user_id].sites += 1;
      });
      events.forEach((ev) => {
        const m = metricsByUser[ev.user_id];
        if (!m) return;
        if (ev.event_type === 'pageview') m.pageviews += 1;
        else if (ev.event_type === 'click') m.clicks += 1;
        else if (ev.event_type === 'pix_generated') m.pix_generated += 1;
        else if (ev.event_type === 'pix_paid') {
          m.pix_paid += 1;
          m.revenue += Number(ev.amount || 0);
        }
      });

      return res.status(200).json({ users, metricsByUser });
    } catch (err) {
      return res.status(500).json({ error: 'Erro ao carregar dados administrativos.' });
    }
  }

  if (req.method === 'POST') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const targetId = String(body.user_id || '').trim();
      const status = String(body.status || '').trim();
      const role = body.role ? String(body.role).trim() : undefined;

      if (!targetId || !['approved', 'rejected', 'pending'].includes(status)) {
        return res.status(400).json({ error: 'Parâmetros inválidos.' });
      }

      const patch = { status };
      if (role && ['admin', 'user'].includes(role)) patch.role = role;

      const { ok, data } = await sbFetch(
        `/rest/v1/profiles?id=eq.${encodeURIComponent(targetId)}`,
        {
          method: 'PATCH',
          useServiceRole: true,
          headers: { Prefer: 'return=representation' },
          body: patch
        }
      );

      if (!ok) return res.status(500).json({ error: 'Falha ao atualizar usuário.' });
      return res.status(200).json({ user: Array.isArray(data) ? data[0] : data });
    } catch (err) {
      return res.status(500).json({ error: 'Erro interno.' });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
