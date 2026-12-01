// Vercel Serverless Function — Webhook da WiinPay para atualização de status PIX

global.__wiinpayPayments = global.__wiinpayPayments || new Map();

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const paymentId = body.paymentId || body.payment_id || body.id || body.data?.paymentId || body.data?.id;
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
      const existing = global.__wiinpayPayments.get(String(paymentId)) || {};
      global.__wiinpayPayments.set(String(paymentId), {
        ...existing,
        status: isPaid ? 'paid' : (rawStatus || existing.status || 'pending'),
        updatedAt: Date.now()
      });
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    return res.status(400).json({ error: 'Invalid webhook payload' });
  }
}
