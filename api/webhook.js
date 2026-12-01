// Vercel Serverless Function — Webhook da WiinPay para atualização de status PIX
import { getSupabaseEnv, sbFetch } from './_supabase.js';
import { forwardToAwsIfSet } from './_awsProxy.js';

global.__wiinpayPayments = global.__wiinpayPayments || new Map();

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (await forwardToAwsIfSet(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const paymentId = String(
      body.paymentId || body.payment_id || body.id || body.data?.paymentId || body.data?.id || ''
    ).trim();
    const rawStatus = String(body.status || body.data?.status || body.event || '').toLowerCase();

    const isPaid =
      rawStatus === 'paid' ||
      rawStatus === 'approved' ||
      rawStatus === 'completed' ||
      rawStatus === 'pago' ||
      rawStatus === 'aprovado' ||
      rawStatus === 'payment.paid' ||
      rawStatus === 'pix.paid' ||
      body.paid === true;

    if (paymentId) {
      const existing = global.__wiinpayPayments.get(paymentId) || {};
      global.__wiinpayPayments.set(paymentId, {
        ...existing,
        status: isPaid ? 'paid' : (rawStatus || existing.status || 'pending'),
        updatedAt: Date.now()
      });

      const { configured, serviceKey } = getSupabaseEnv();
      if (isPaid && configured && serviceKey) {
        // Busca o evento pix_generated original para recuperar site_id, user_id e amount
        const genRes = await sbFetch(
          `/rest/v1/analytics_events?tx_id=eq.${encodeURIComponent(paymentId)}&event_type=eq.pix_generated&select=site_id,user_id,plan_key,amount&limit=1`,
          { useServiceRole: true }
        );
        const gen = genRes.ok && Array.isArray(genRes.data) ? genRes.data[0] : null;
        if (gen) {
          // Evita duplicar pix_paid
          const paidCheck = await sbFetch(
            `/rest/v1/analytics_events?tx_id=eq.${encodeURIComponent(paymentId)}&event_type=eq.pix_paid&select=id&limit=1`,
            { useServiceRole: true }
          );
          if (!paidCheck.data || paidCheck.data.length === 0) {
            await sbFetch('/rest/v1/analytics_events', {
              method: 'POST',
              useServiceRole: true,
              body: {
                site_id: gen.site_id,
                user_id: gen.user_id,
                event_type: 'pix_paid',
                plan_key: gen.plan_key,
                amount: gen.amount,
                tx_id: paymentId
              }
            });
          }
        }
      }
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    return res.status(400).json({ error: 'Invalid webhook payload' });
  }
}
