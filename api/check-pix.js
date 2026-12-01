// Vercel Serverless Function — Consulta o status do pagamento PIX

global.__wiinpayPayments = global.__wiinpayPayments || new Map();

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const id = String(req.query?.id || '').trim();
  if (!id) {
    return res.status(400).json({ error: 'Missing id' });
  }

  const record = global.__wiinpayPayments.get(id);
  return res.status(200).json({
    transaction_id: id,
    status: record?.status || 'pending'
  });
}
