// Registra eventos de métricas em tempo real (pageview, click)
import { getSupabaseEnv, sbFetch } from './_supabase.js';
import { forwardToAwsIfSet } from './_awsProxy.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (await forwardToAwsIfSet(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { configured } = getSupabaseEnv();
  if (!configured) return res.status(200).json({ ok: true, skipped: true });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const eventType = String(body.event_type || '').trim();
    if (!['pageview', 'click'].includes(eventType)) {
      return res.status(400).json({ error: 'Tipo de evento inválido.' });
    }

    let siteId = body.site_id || null;
    let userId = body.user_id || null;
    const slug = String(body.slug || '').trim().toLowerCase();

    if ((!siteId || !userId) && slug) {
      const { ok, data } = await sbFetch(
        `/rest/v1/sites?slug=eq.${encodeURIComponent(slug)}&select=id,user_id&limit=1`,
        { useServiceRole: true }
      );
      if (ok && Array.isArray(data) && data[0]) {
        siteId = data[0].id;
        userId = data[0].user_id;
      }
    }

    if (!siteId || !userId) {
      return res.status(200).json({ ok: true, skipped: true });
    }

    await sbFetch('/rest/v1/analytics_events', {
      method: 'POST',
      useServiceRole: true,
      body: {
        site_id: siteId,
        user_id: userId,
        event_type: eventType,
        plan_key: body.plan_key || null,
        amount: body.amount ? Number(body.amount) : null,
        meta: body.meta || {}
      }
    });

    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao registrar evento.' });
  }
}
