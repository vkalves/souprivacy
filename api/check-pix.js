// Vercel Serverless Function — Consulta o status do pagamento PIX (memória + Supabase)
import { getSupabaseEnv, sbFetch } from './_supabase.js';
import { forwardToAwsIfSet } from './_awsProxy.js';

global.__wiinpayPayments = global.__wiinpayPayments || new Map();

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (await forwardToAwsIfSet(req, res)) return;

  const id = String(req.query?.id || '').trim();
  if (!id) return res.status(400).json({ error: 'Missing id' });

  const record = global.__wiinpayPayments.get(id);
  if (record?.status === 'paid') {
    return res.status(200).json({ transaction_id: id, status: 'paid' });
  }

  // Fallback para Supabase caso o webhook tenha caído em outra instância serverless
  const { configured, serviceKey } = getSupabaseEnv();
  if (configured && serviceKey) {
    try {
      const paidRes = await sbFetch(
        `/rest/v1/analytics_events?tx_id=eq.${encodeURIComponent(id)}&event_type=eq.pix_paid&select=id&limit=1`,
        { useServiceRole: true }
      );
      if (paidRes.ok && Array.isArray(paidRes.data) && paidRes.data.length > 0) {
        return res.status(200).json({ transaction_id: id, status: 'paid' });
      }
    } catch {}
  }

  return res.status(200).json({
    transaction_id: id,
    status: record?.status || 'pending'
  });
}
